import { StaffLink } from './StaffLink.jsx';

/**
 * One workspace of the staff landing page: what the page is for, what a person can do there (only what the page really does), a link to open it and, where the app has real routes for them, a few more links. NO figure, count or status is drawn
 * (no staff endpoint gives a summary). `wide` (the only card on the page) lays the description and the list of what can be done side by side on a wide screen, so one card does not sit small on an empty canvas.
 * @param {{ card: { page: string, title: string, about: string, does: string[], cta: string, to: string, links?: { label: string, to: string }[] }, wide: boolean }} props
 */
export function WorkspaceCard({ card, wide }) {
  const headingId = `staff-card-${card.page}`;
  return (
    <li aria-labelledby={headingId} className={`flex min-w-0 flex-col gap-4 rounded-card bg-panel p-5 shadow-card sm:p-6 ${wide ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-x-10 lg:p-8' : ''}`}>
      <div className="flex min-w-0 flex-col gap-2">
        <h2 id={headingId} className="break-words text-section font-bold text-ink">{card.title}</h2>
        <p className="text-body text-ink-2">{card.about}</p>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <p className="text-caption font-bold text-ink-2">Yang dapat Anda lakukan</p>
          <ul className="list-disc pl-5 text-label text-ink">{card.does.map((line) => <li key={line} className="min-w-0 break-words">{line}</li>)}</ul>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-1">
          <StaffLink to={card.to}>{card.cta}<span aria-hidden="true" className="ml-1.5">→</span></StaffLink>
          {(card.links ?? []).map((link) => <StaffLink key={link.to} to={link.to}>{link.label}</StaffLink>)}
        </div>
      </div>
    </li>
  );
}
