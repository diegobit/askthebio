import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { AppBackdrop } from "@/components/AppBackdrop";

const Privacy = () => {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <AppBackdrop />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-3xl flex-col px-4 sm:px-6 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(4rem+env(safe-area-inset-bottom))] space-y-3">
        <Link to="/" className="-ml-1 inline-flex h-11 items-center gap-2 self-start rounded-full px-3 text-base text-ink hover:bg-night/10">
          <ArrowLeft className="h-5 w-5" /> Back to the chat
        </Link>
        <div className="glass rounded-[1.8rem] px-6 py-8 sm:px-10 sm:py-10">
          <h1 className="font-cursive text-5xl font-semibold text-ink">Privacy</h1>
          <p className="mt-5 rounded-2xl bg-night/10 px-5 py-3.5 text-base text-ink">
            Please avoid sharing personal or sensitive info.
          </p>

          <div className="mt-6 space-y-4 text-base text-ink leading-relaxed">
            <section>
              <h2 className="text-xl font-semibold text-ink">Data controller</h2>
              <p className="mt-1">
                This site is operated by <strong>Diego Giorgini</strong>.
              </p>
              <p>
                Contact:{" "}
                <a
                  href="mailto:privacy@diegobit.com"
                  className="text-primary underline underline-offset-4"
                >
                  email me
                </a>
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-ink">What data is processed</h2>
              <ul className="mt-2 list-disc space-y-2 pl-5">
                <li>
                  The <strong>text you type</strong> into the input box (both to send it to the AI model and for
                  short-term logging).
                </li>
                <li>
                  For follow-up questions, earlier messages in this browser tab are included so the model understands the conversation context.
                </li>
                <li>
                  <strong>Technical data</strong> needed to run and protect the service, such as IP address,
                  date/time, requested URL and basic browser info (User-Agent).
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-ink">How your data is used</h2>
              <ul className="mt-2 list-disc space-y-2 pl-5">
                <li>
                  To send your message to <strong>OpenAI</strong> and return an answer.
                </li>
                <li>
                  To protect the service from abuse and manage costs (e.g. rate limiting based on IP and request
                  frequency).
                </li>
                <li>
                  To keep a <strong>temporary log</strong> of requests (stored for up to 3&nbsp;months in Cloudflare KV)
                  so I can debug issues, monitor reliability and detect abuse.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-ink">Legal basis (GDPR)</h2>
              <ul className="mt-2 list-disc space-y-2 pl-5">
                <li>
                  Providing the AI answers:{" "}
                  <strong>performance of a contract / pre-contractual steps</strong> (Art. 6(1)(b) GDPR).
                </li>
                <li>
                  Security, abuse prevention, cost control and debugging:{" "}
                  <strong>legitimate interest</strong> (Art. 6(1)(f) GDPR).
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-ink">Providers</h2>
              <ul className="mt-2 list-disc space-y-2 pl-5">
                <li>
                  <strong>OpenAI</strong> processes your messages to generate answers and may keep them for up to 30&nbsp;days to
                  monitor abuse.
                </li>
                <li>
                  <strong>Cloudflare</strong> (Pages, Workers, KV storage, security features) processes IP, request
                  metadata and the temporary KV logs needed to deliver, store and protect the site.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-ink">Cookies and tracking</h2>
              <ul className="mt-2 list-disc space-y-2 pl-5">
                <li>
                  No <strong>analytics or advertising cookies</strong> and no third-party tracking are used.
                </li>
                <li>
                  Cloudflare may use <strong>strictly necessary technical cookies</strong> only for security and
                  performance.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-ink">Logs and retention</h2>
              <ul className="mt-2 list-disc space-y-2 pl-5">
                <li>
                  Your message and related technical metadata are stored in an application log in{" "}
                  <strong>Cloudflare KV</strong> for up to <strong>3&nbsp;months</strong>, then routinely deleted.
                </li>
                <li>
                  Separately, Cloudflare may retain minimal technical logs (IP, request metadata, error information) for
                  security and performance according to their default retention.
                </li>
                <li>
                  I do not build long-term profiles from your usage and I do not sell or share your logs with third
                  parties for marketing.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-ink">Your rights</h2>
              <p className="mt-2">
                If you are in the EU/EEA, you can request access, correction, deletion or restriction of your personal
                data, and object to processing based on legitimate interest.
              </p>
              <p>
                To exercise your rights,{" "}
                <a
                  href="mailto:privacy@diegobit.com"
                  className="text-primary underline underline-offset-4"
                >
                  send an email
                </a>
                .
              </p>
            </section>
          </div>
        </div>

      </div>
    </main>
  );
};

export default Privacy;
