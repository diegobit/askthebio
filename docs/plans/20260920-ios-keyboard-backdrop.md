# Plan: Estensione Sfondo / Colore Inferiore su iOS all'Apertura della Tastiera

## 1. Diagnosi e Root Cause (Consulto Claude)

Nel comportamento attuale su iOS Safari, quando si tocca l'input della chat e la tastiera virtuale si alza insieme alla barra accessori (`askthebio.diegobit.com`, frecce `^ v`, fine):
1. **Il colore di fallback del canvas è la cima del gradiente (azzurro cielo):**
   In `gui/src/index.css`, `html { background-color: hsl(var(--background)) }` usa `--background: 206deg 59% 81%`, che corrisponde al primo stop del gradiente (azzurro cielo). Il colore di sfondo dell'elemento root si propaga al **canvas** del browser (che copre l'intera area di rendering, inclusi overscroll, letterbox e spazio sotto il layout viewport). Poiché il gradiente termina in basso con una tonalità calda sabbia/pesca (`hsl(35deg 88% 85%)`), ogni pixel esposto sotto la pagina ricade sull'azzurro cielo.
2. **`position: fixed` su iOS è ancorato al Layout Viewport, non al Visual Viewport:**
   Quando si apre la tastiera virtuale, iOS Safari rimpicciolisce solo il *visual viewport* e fa scorrere la pagina verso l'alto per mantenere l'input visibile. Tutti gli strati `position: fixed` (il `body::before` di `index.css` e il `<div className="fixed inset-0 ...">` di `ChatView.tsx`) traslano verso l'alto insieme al layout viewport, esponendo sotto il composer una striscia di altezza pari allo spostamento del viewport, dipinta solo dal canvas root (azzurro).
3. **Il fallback `inset: -50dvh` in `index.css` è controproducente:**
   Usa `background-size: cover` su un box alto 2× il viewport, allungando il gradiente su un'altezza doppia; inoltre `ChatView` ridisegna sopra con `inset: 0`, rendendo il fallback inconsistente.

---

## 2. Strategia di Risoluzione 90/10 (Zero JS)

La soluzione raccomandata da Claude non richiede script JS pesanti né listener su `visualViewport`, ma sfrutta un modello a livello CSS solido e universale:

### Unit 1: Token per inizio e fine gradiente (`gui/src/index.css`)
Definire esplicitamente i colori di inizio e fine gradiente per tema chiaro e scuro:
- Light mode:
  - `--gradient-start: 208 80% 85%` (azzurro cielo)
  - `--gradient-end: 35 88% 85%` (pesca / sabbia caldo)
- Dark mode:
  - `--gradient-start: 24deg 52% 53%` (arancio ruggine)
  - `--gradient-end: 231deg 30% 34%` (blu notte / indaco scuro)
- Impostare il canvas root (`html`) con il colore di fondo inferiore:
  ```css
  html {
    background-color: hsl(var(--gradient-end));
    min-height: 100%;
  }
  ```
  In questo modo qualsiasi overscroll o spazio inferiore rivela seamlessmente il colore caldo (o indaco in dark mode).

### Unit 2: Backdrop esteso unificato (`.app-backdrop`)
Eliminare la regola speciale iOS `@supports (-webkit-touch-callout: none)` e `background-attachment: fixed` (che causano bug su Safari) in favore di una singola classe universale `.app-backdrop`:
```css
.app-backdrop {
  position: fixed;
  left: 0; right: 0;
  top: -100vh;    /* margine per rubber-band superiore */
  bottom: -100vh; /* margine abbondante per sollevamento tastiera e overscroll inferiore */
  pointer-events: none;
  background-color: hsl(var(--gradient-end));
  background-image:
    linear-gradient(hsl(var(--gradient-start)) 0 100%),
    var(--gradient-overlay);
  background-repeat: no-repeat;
  background-position: 0 0, 0 100vh;
  background-size: 100% 100vh, 100% 100svh;
}
```
- Il gradiente principale parte esattamente alla coordinata `100vh` (il top del viewport visibile) e termina a `100svh` (il viewport visibile più compatto).
- Tutto lo spazio sottostante (fino a ulteriori `100vh`) è riempito dal `background-color: hsl(var(--gradient-end))`. Quando la tastiera si apre o la pagina scorre, sotto il composer c'è un'estensione continua di colore pesca/sabbia.

### Unit 3: Componente dedicato `<AppBackdrop />`
Estrarre in `gui/src/components/AppBackdrop.tsx` il markup dello sfondo e del grain vintage:
```tsx
export const AppBackdrop = () => (
  <div className="app-backdrop isolate" aria-hidden="true">
    <div className="vintage-grain-layer" />
  </div>
);
```
Sostituire il codice duplicato in `ChatView.tsx` e in `Privacy.tsx`.

### Unit 4: Supporto Notch e Safe Area (`gui/index.html` e padding)
Aggiornare il meta viewport in `gui/index.html`:
```html
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content" />
```
- `viewport-fit=cover`: permette allo sfondo di estendersi fino ai bordi dello schermo dell'iPhone senza barre bianche o letterbox.
- `interactive-widget=resizes-content`: consente ai browser che lo supportano (Chrome Android) di ridimensionare nativamente il viewport.
- Aggiungere il padding safe-area per notch e home indicator su `ChatView.tsx`:
  - `pt-[calc(3rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]`
  - Sticky composer: `bottom-[calc(1.5rem+env(safe-area-inset-bottom))]`.

---

## 3. File Interessati

1. `gui/src/index.css`: nuovi token `--gradient-start`/`--gradient-end`, `html` fallback, definizione `.app-backdrop`, rimozione `@supports (-webkit-touch-callout: none)`.
2. `gui/src/components/AppBackdrop.tsx`: nuovo componente riutilizzabile.
3. `gui/src/components/ChatView.tsx`: utilizzo di `<AppBackdrop />`, padding safe-area.
4. `gui/src/pages/Privacy.tsx`: utilizzo di `<AppBackdrop />`, padding safe-area.
5. `gui/index.html`: meta tag viewport con `viewport-fit=cover`.

---

## 4. Verifica Prevista
1. `cd gui && pnpm test`: suite di test inalterata.
2. `pnpm build`: build Vite pulita.
3. Test su iPhone (iOS Safari, tema chiaro e scuro):
   - All'apertura della tastiera, l'area sotto il composer e dietro la barra accessori di Safari mostra il colore pesca/sabbia caldo, senza bande azzurre.
   - In tema scuro, l'estensione inferiore è il blu notte/indaco profondo, non l'arancio.
   - L'overscroll verso il basso estende il colore inferiore in modo naturale.

---

## 5. Follow-up: Tinta Barra Superiore vs Barra Inferiore su iOS Safari

Il fix di cui sopra risolveva la striscia sotto il composer ma lasciava la status bar
colorata di pesca. I due tentativi successivi hanno chiarito il meccanismo reale.

### Cosa fa davvero Safari

1. `<meta name="theme-color">` su iOS 15–18.6 colora **sia** la status bar **sia** la
   barra inferiore con lo stesso valore: non permette due colori diversi. Da Safari 26
   il tag viene ignorato del tutto. In entrambi i casi è inutilizzabile qui, quindi è
   stato rimosso.
2. Senza `theme-color`, Safari campiona con questa precedenza, **in modo indipendente
   per il bordo superiore e per quello inferiore**:
   `elemento fixed/sticky a filo del bordo` → `background-color` del `<body>` →
   `background-color` dell'`<html>` (canvas) → default di sistema.
3. Per qualificarsi, l'elemento `fixed`/`sticky` deve essere a filo del bordo
   (≈4px dal top, ≈3px dal bottom su iOS), largo ≥80% del viewport e alto ≥3px, con un
   `background-color` opaco. Gli elementi `position: absolute`, gli pseudo-elementi e
   i figli assoluti dentro un fixed vengono ignorati.

Questo spiega i due tentativi falliti:
`.app-backdrop` parte a `top: -100vh`, quindi **non** è mai a filo del bordo e non viene
mai campionato — per questo il colore delle barre seguiva sempre il canvas `html`,
qualunque cosa dipingesse il backdrop.

### Soluzione adottata

- **Barra inferiore + gap tastiera**: `html { background-color: hsl(var(--gradient-end)) }`.
  Il canvas è l'ultimo fallback del campionamento *e* riempie lo spazio che iOS apre sotto
  il layout viewport quando sale la barra accessori: un solo valore risolve entrambi.
- **Barra superiore**: `.app-tint-top`, una striscia `position: fixed` di 4px a filo del
  top con `background-color: hsl(var(--gradient-start))`. Ha priorità sul canvas solo per
  il bordo superiore. È invisibile perché in quel punto il gradiente è già esattamente il
  colore di partenza, e il `.vintage-grain-layer` le viene dipinto sopra, quindi non
  produce nemmeno una discontinuità di texture.
- Nessun JS, nessun listener su `visualViewport`.

### Compromesso noto

Senza `theme-color`, Chrome su Android non tinge più la sua barra degli indirizzi (torna
al grigio di sistema). Era così anche prima del 20/09/2026; non esiste un modo di tenere
il tag senza ridipingere di azzurro la barra inferiore di iOS.

---

## 6. Follow-up (30/12/2026): cielo animato

Il gradiente ora è un canvas WebGL (`gui/src/lib/sky.ts`, `gui/src/lib/sky-renderer.ts`) e i
suoi due colori estremi cambiano nel tempo. Il meccanismo del punto 5 resta lo stesso, ma i
valori li scrive `AppBackdrop` via JS, solo quando cambiano (qualche volta al secondo): `html` riceve il colore
inferiore, `.app-tint-top` e `.app-sky-above` quello superiore. I token `--gradient-*` valgono
solo finché il canvas non ha disegnato, o se WebGL non è disponibile. `.app-tint-top` è
nascosta con il mouse, perché lì la luce del sole arriva fino al bordo.

---

## 7. Follow-up (30/12/2026): la status bar prendeva il colore di fondo

Su un iPhone vero la status bar era del colore **inferiore** del cielo: Safari ignorava
`.app-tint-top` e ripiegava su `html`. I criteri del punto 5 erano sbagliati; questi vengono dal
sorgente di WebKit (`LocalFrameView::fixedContainerEdges`, `Page::updateFixedContainerEdges`,
ramo `main` di fine 2026):

- Conta solo l'elemento **più in primo piano** nel punto a metà del bordo, **4px all'interno**.
  La striscia era alta 4px, quindi il punto cadeva appena sotto, e aveva comunque davanti il
  contenuto della pagina e il contenitore (vuoto) dei toast, `z-[100]`.
- Lo sfondo di un elemento largo o alto **10px o meno** non viene letto.
- Il colore viene riletto quando un elemento fixed/sticky **viene aggiunto o rimosso**, non
  quando cambia colore.

Ora la striscia è `.status-bar-tint` (`gui/src/lib/status-bar.ts`): 12px, ultima nel `body`,
`z-index` massimo, sostituita con un elemento nuovo quando il colore cambia (al più 4 volte al
secondo). Sui telefoni il cielo parte piatto sotto quei 12px, quindi non si vede. I toast, mai
usati, sono stati rimossi. `html` resta il colore inferiore, per la barra in basso e la tastiera.

Per non romperlo: niente elementi fixed davanti alla striscia, e ricontrollare su un iPhone.
