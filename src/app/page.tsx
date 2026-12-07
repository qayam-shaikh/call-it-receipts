export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[460px] flex-col px-5 py-10">
      <header className="flex items-center justify-between">
        <span className="font-display text-2xl font-extrabold tracking-tight">
          CALL-IT
        </span>
        <span className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-xs text-muted">
          IQ 100
        </span>
      </header>

      <section className="mt-10 rounded-app border border-line bg-surface p-6 shadow-app">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">
          Stage 0 · scaffold &amp; data
        </p>
        <h1 className="mt-3 font-display text-4xl leading-[1.05] font-bold">
          The receipt printer is warming up.
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Next.js, Tailwind, fonts and the match feed are being wired. The live
          replay lands in Stage 3.
        </p>
      </section>

      <footer className="mt-auto pt-10 text-center font-mono text-[10px] leading-5 text-muted">
        <p>Just for fun. No money, no prizes.</p>
        <p>Match data from Cricsheet · ODC-By 1.0</p>
      </footer>
    </main>
  );
}
