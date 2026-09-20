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
