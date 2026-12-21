/**
 * A staff page whose feature the server does not offer to this console (FigCraft s63 "Log audit"). It says so plainly, shows no record, no filter and no action, and fetches nothing.
 * @param {{ title: string, subtitle: string, heading: string, children: import('react').ReactNode }} props
 */
export function StaffUnavailablePage({ title, subtitle, heading, children }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-page font-bold text-ink">{title}</h1>
        <p className="mt-1 text-body text-ink-2">{subtitle}</p>
      </div>
      <section aria-labelledby="belum-tersedia" className="max-w-2xl rounded-card bg-panel p-5 shadow-card sm:p-8">
        <p className="inline-flex rounded-sm bg-bg px-2 py-1 text-caption text-ink-2">Belum tersedia</p>
        <h2 id="belum-tersedia" className="mt-2 text-section text-ink">{heading}</h2>
        <div className="mt-1 flex flex-col gap-3 text-body text-ink-2">{children}</div>
      </section>
    </div>
  );
}
