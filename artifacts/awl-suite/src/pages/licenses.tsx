import { useMemo, useState, type ReactNode } from "react";
import { creditedSources, mathReferences, softwareNotice } from "../lib/reference-library";
import { libraryNotices, reactionDiffusionNotice } from "../lib/library-notices";

const categories = ["All topics", ...Array.from(new Set(mathReferences.map((reference) => reference.category)))];

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-amber-300 underline decoration-amber-500/40 underline-offset-4 transition-colors hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
    >
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export default function Licenses() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All topics");
  const downloadNotices = () => {
    const credits = creditedSources.map((source) =>
      `${source.title}\n${source.author}\n${source.license}\n${source.url}\n${source.use}`,
    ).join("\n\n");
    const text = [
      "AWL Creative Suite — reviewed third-party notices",
      "Selected reviewed sources and core libraries; not an exhaustive dependency or historical audit.",
      credits,
      "CC BY 4.0 terms: https://creativecommons.org/licenses/by/4.0/",
      softwareNotice,
      "Reaction Diffusion Playground — complete included license",
      reactionDiffusionNotice,
      ...libraryNotices.map((notice) => `${notice.name}\n${notice.text}`),
    ].join("\n\n" + "=".repeat(72) + "\n\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "AWL-third-party-notices.txt";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  const filteredReferences = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return mathReferences.filter((reference) => {
      const matchesCategory = category === "All topics" || reference.category === category;
      const searchable = [
        reference.title,
        reference.category,
        reference.apps,
        reference.idea,
        reference.hint,
        reference.caution ?? "",
        reference.sourceLabel,
      ].join(" ").toLocaleLowerCase();
      return matchesCategory && (!query || searchable.includes(query));
    });
  }, [search, category]);

  return (
    <main className="min-h-[100dvh] bg-[#10151b] text-slate-200 selection:bg-amber-300/30 selection:text-amber-50">
      <div className="pointer-events-none fixed inset-0 opacity-[0.12]" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_12%_0%,rgba(190,120,48,0.22),transparent_42%),radial-gradient(ellipse_at_90%_35%,rgba(82,108,120,0.16),transparent_45%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.018)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.018)_1px,transparent_1px)] bg-[size:48px_48px]" />
      </div>

      <div className="relative mx-auto max-w-6xl px-5 pb-16 pt-5 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between border-b border-slate-700/70 pb-5">
          <a href="/" className="inline-flex min-h-11 items-center gap-3 rounded-sm text-sm font-semibold tracking-wide text-slate-100 hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300">
            <span aria-hidden="true" className="grid h-8 w-8 place-items-center border border-amber-500/50 text-xs font-mono text-amber-300">AWL</span>
            <span>AWL Creative Suite</span>
          </a>
          <span className="hidden font-mono text-[11px] uppercase tracking-[0.2em] text-slate-500 sm:block">Studio notes / 01</span>
        </header>

        <section className="grid gap-8 pb-12 pt-12 md:grid-cols-[1fr_280px] md:items-end md:pb-16 md:pt-16">
          <div>
            <p className="mb-4 font-mono text-xs uppercase tracking-[0.24em] text-amber-400">A reference shelf for curious makers</p>
            <h1 className="max-w-3xl text-4xl font-semibold leading-[1.08] tracking-tight text-slate-50 sm:text-5xl md:text-6xl">
              Third-party licenses
              <span className="block font-normal text-slate-400">&amp; mathematical references</span>
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
              A plain-language guide to the software credited in the suite and the mathematical ideas that help make its images. Browse, follow a source, or head back to the studio.
            </p>
          </div>
          <aside className="border-l-2 border-amber-500/70 bg-slate-900/60 px-5 py-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-amber-300">How to read this page</p>
            <p className="mt-2 text-sm leading-6 text-slate-300">Software credits describe incorporated work. The reference shelf is educational context, not a list of software dependencies.</p>
          </aside>
        </section>

        <nav aria-label="Page sections" className="mb-12 grid gap-3 border-y border-slate-700/70 py-4 text-sm sm:grid-cols-3">
          <a href="#software" className="flex min-h-11 items-center gap-3 hover:text-amber-200"><span className="font-mono text-amber-400">01</span>Software credits and notices</a>
          <a href="#references" className="flex min-h-11 items-center gap-3 hover:text-amber-200"><span className="font-mono text-amber-400">02</span>Browse the math reference shelf</a>
          <a href="#scope" className="flex min-h-11 items-center gap-3 hover:text-amber-200"><span className="font-mono text-amber-400">03</span>Scope and source notes</a>
        </nav>

        <section id="software" aria-labelledby="software-heading" className="mb-16">
          <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-amber-400">01 / Software credits</p>
              <h2 id="software-heading" className="mt-2 text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Work used in the studio</h2>
            </div>
            <button
              type="button"
              onClick={downloadNotices}
              className="inline-flex min-h-11 items-center justify-center border border-amber-500/50 px-4 py-2 text-sm font-medium text-amber-200 transition-colors hover:bg-amber-400/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
            >
              Download reviewed notices
            </button>
          </div>
          <p className="mb-6 max-w-3xl text-sm leading-6 text-slate-400">
            Full notices for the reviewed sources and selected core libraries are included in this page’s build and downloadable below.
            This is not a complete inventory of all dependencies or a legal certification.
          </p>
          <aside className="mb-6 border-l-4 border-amber-500 bg-amber-950/30 p-4 text-sm leading-6 text-amber-100" aria-label="License restriction notice">
            <strong>Not every source is MIT.</strong> The included Reaction Diffusion Playground license is
            {" "}CC BY-NC-SA 4.0, with noncommercial and share-alike conditions.
            Review those terms and obtain any additional permissions needed before commercial reuse of that work.
            {" "}<ExternalLink href="https://creativecommons.org/licenses/by-nc-sa/4.0/">Read the license terms</ExternalLink>.
          </aside>

          <div className="divide-y divide-slate-700/70 border-y border-slate-700/70">
            {creditedSources.map((source, index) => (
              <article key={source.title} className="grid gap-3 py-6 sm:grid-cols-[48px_1fr] sm:gap-5">
                <span className="pt-1 font-mono text-xs text-slate-500">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h3 className="text-lg font-semibold text-slate-100">{source.title}</h3>
                    <span className="border border-slate-600 px-2 py-0.5 font-mono text-[11px] text-amber-200">{source.license}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-400">{source.author}</p>
                  <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-300">{source.use}</p>
                  <p className="mt-3 text-sm"><ExternalLink href={source.url}>Visit original source</ExternalLink></p>
                  {source.license === "CC BY 4.0" && (
                    <p className="mt-3 max-w-4xl border-l border-amber-500/50 pl-3 text-xs leading-5 text-slate-400">
                      Attribution and adaptation information is preserved above. The source is licensed under{" "}
                      <ExternalLink href="https://creativecommons.org/licenses/by/4.0/">Creative Commons Attribution 4.0 International</ExternalLink>.
                    </p>
                  )}
                </div>
              </article>
            ))}
          </div>

          <details className="group mt-6 border border-slate-700/80 bg-slate-900/50">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 text-sm font-medium text-slate-200 marker:content-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 sm:px-5 [&::-webkit-details-marker]:hidden">
              <span><span className="mr-3 font-mono text-amber-400">MIT</span>Read the complete software notice</span>
              <span aria-hidden="true" className="font-mono text-amber-300 group-open:rotate-45">+</span>
            </summary>
            <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words border-t border-slate-700/80 bg-[#0c1116] px-4 py-5 font-mono text-xs leading-6 text-slate-300 sm:px-6 sm:text-[13px]">{softwareNotice}</pre>
          </details>
          <details className="mt-4 border border-slate-700/80 bg-slate-900/50">
            <summary className="min-h-14 cursor-pointer px-5 py-4 text-sm font-medium text-slate-200">
              Reaction Diffusion Playground — complete CC BY-NC-SA 4.0 license
            </summary>
            <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words border-t border-slate-700 px-5 py-5 font-mono text-xs leading-6 text-slate-300">{reactionDiffusionNotice}</pre>
          </details>
          <div className="mt-7">
            <h3 className="text-lg font-semibold text-slate-100">Selected core library notices</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">Exact notice text from the installed packages. Some files include additional credits or multiple licenses.</p>
            <div className="mt-4 divide-y divide-slate-700 border-y border-slate-700">
              {libraryNotices.map((notice) => (
                <details key={notice.name}>
                  <summary className="min-h-12 cursor-pointer px-3 py-3 text-sm font-medium text-slate-200">{notice.name}</summary>
                  <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words bg-[#0c1116] px-4 py-5 font-mono text-xs leading-6 text-slate-300">{notice.text}</pre>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="references" aria-labelledby="references-heading" className="mb-16">
          <div className="mb-6">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-amber-400">02 / Math reference shelf</p>
            <h2 id="references-heading" className="mt-2 text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Ideas to explore, not legal credits</h2>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">Short explanations, practical starting points, and cautions for interpreting what you see in the apps.</p>
          </div>

          <div className="sticky top-0 z-10 -mx-5 mb-6 border-y border-slate-700/80 bg-[#10151b]/95 px-5 py-4 backdrop-blur sm:static sm:mx-0 sm:border sm:bg-slate-900/90 sm:px-4">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_230px]">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-slate-400">Search concepts, apps, or sources</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Try “tiling”, “noise”, or “pendulum”"
                  className="min-h-12 w-full rounded-none border border-slate-600 bg-[#0c1116] px-3 text-base text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-slate-400">Filter by topic</span>
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="min-h-12 w-full rounded-none border border-slate-600 bg-[#0c1116] px-3 text-base text-slate-100 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
                >
                  {categories.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            </div>
            <p className="mt-3 font-mono text-xs text-slate-500" aria-live="polite">
              Showing {filteredReferences.length} of {mathReferences.length} references
              {(search || category !== "All topics") && (
                <button type="button" onClick={() => { setSearch(""); setCategory("All topics"); }} className="ml-3 text-amber-300 underline underline-offset-4 hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">
                  Clear filters
                </button>
              )}
            </p>
          </div>

          {filteredReferences.length ? (
            <div className="divide-y divide-slate-700/70 border-y border-slate-700/70">
              {filteredReferences.map((reference, index) => (
                <article key={reference.title} className="grid gap-4 py-6 sm:grid-cols-[150px_1fr] sm:gap-7">
                  <div>
                    <span className="font-mono text-xs text-slate-500">SHELF {String(index + 1).padStart(2, "0")}</span>
                    <p className="mt-2 text-xs uppercase tracking-[0.12em] text-amber-300">{reference.category}</p>
                    <p className="mt-2 text-xs leading-5 text-slate-500">{reference.apps}</p>
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold text-slate-100">{reference.title}</h3>
                    <p className="mt-3 text-sm leading-6 text-slate-300">{reference.idea}</p>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      <div className="border-l-2 border-teal-700/70 bg-slate-900/60 px-4 py-3">
                        <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-teal-300">Try this</p>
                        <p className="mt-1 text-sm leading-6 text-slate-300">{reference.hint}</p>
                      </div>
                      {reference.caution && (
                        <div className="border-l-2 border-amber-700/70 bg-slate-900/60 px-4 py-3">
                          <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-amber-300">Keep in mind</p>
                          <p className="mt-1 text-sm leading-6 text-slate-300">{reference.caution}</p>
                        </div>
                      )}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                      <ExternalLink href={reference.sourceUrl}>{reference.sourceLabel}</ExternalLink>
                      <a href={reference.appPath} className="font-medium text-slate-300 underline decoration-slate-600 underline-offset-4 hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300">
                        {reference.appPath === "/" ? "Back to the studio" : `Open ${reference.apps.split(" · ")[0]}`}
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="border border-dashed border-slate-600 bg-slate-900/40 px-6 py-12 text-center">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-amber-300">No shelf entries match</p>
              <p className="mt-2 text-sm text-slate-400">Try another phrase or clear the topic filter.</p>
              <button type="button" onClick={() => { setSearch(""); setCategory("All topics"); }} className="mt-5 min-h-11 border border-slate-500 px-4 text-sm text-slate-200 hover:border-amber-400 hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">
                Show all references
              </button>
            </div>
          )}
        </section>

        <section id="scope" aria-labelledby="scope-heading" className="grid gap-6 border-t border-slate-700/80 pt-8 md:grid-cols-[1fr_280px]">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-amber-400">03 / Scope</p>
            <h2 id="scope-heading" className="mt-2 text-xl font-semibold text-slate-100">A starting collection, not the whole history</h2>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
              This page covers reviewed sources and a starting reference collection. It is not an exhaustive historical audit, and the educational references do not imply that their authors’ code is included in the suite.
            </p>
          </div>
          <div className="flex items-start md:justify-end">
            <a href="/" className="inline-flex min-h-11 items-center gap-2 border border-slate-600 px-4 text-sm font-medium text-slate-200 hover:border-amber-400/70 hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300">
              <span aria-hidden="true">←</span> Return to AWL Creative Suite
            </a>
          </div>
        </section>
        <footer className="mt-12 flex flex-col gap-2 border-t border-slate-800 pt-5 text-xs text-slate-500 sm:flex-row sm:justify-between">
          <span>AWL Creative Suite · Mathematical art studio</span>
          <span>Sources are linked for further reading.</span>
        </footer>
      </div>
    </main>
  );
}
