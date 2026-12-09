export default function AdminLoading() {
  return (
    <div className="min-h-screen flex flex-col">
      <div className="pa-brand">
        <div>
          <h1>Pashu Ayurveda Prabodhana</h1>
          <p className="pa-subtitle">पशु आयुर्वेद प्रबोधन</p>
        </div>
        <div className="pa-strip">
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/logo-moe.svg"
              alt="Ministry of Education, Government of India"
            />
            <figcaption>Ministry of Education</figcaption>
          </figure>
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/logo-iks.jpg" alt="Indian Knowledge Systems" />
            <figcaption>Indian Knowledge Systems</figcaption>
          </figure>
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/logo-sdm.jpg"
              alt="SDM College of Ayurveda, Udupi"
            />
            <figcaption>SDM College of Ayurveda, Udupi</figcaption>
          </figure>
        </div>
      </div>

      <header className="pa-toolbar">
        <div className="flex items-center justify-between gap-2 w-full">
          <div className="h-9 flex-1 max-w-md rounded-full bg-[var(--paper-subtle)] animate-pulse" />
          <div className="flex items-center gap-2">
            <div className="h-8 w-24 rounded-full bg-[var(--paper-subtle)] animate-pulse" />
            <div className="h-8 w-28 rounded-full bg-[var(--paper-subtle)] animate-pulse" />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-6">
        <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 sm:p-6 space-y-4">
          <div className="space-y-2">
            <div className="h-3 w-40 rounded bg-[var(--paper-subtle)] animate-pulse" />
            <div className="h-8 w-80 max-w-full rounded bg-[var(--paper-subtle)] animate-pulse" />
            <div className="h-4 w-96 max-w-full rounded bg-[var(--paper-subtle)]/70 animate-pulse" />
          </div>
          <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--line)]">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-8 w-28 rounded-full bg-[var(--paper-subtle)] animate-pulse"
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 space-y-3"
            >
              <div className="h-3 w-28 rounded bg-[var(--paper-subtle)] animate-pulse" />
              <div className="h-8 w-16 rounded bg-[var(--paper-subtle)] animate-pulse" />
              <div className="h-3 w-32 rounded bg-[var(--paper-subtle)]/70 animate-pulse" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
