/**
 * A page whose feature is built in a later batch. It says so plainly and offers nothing to do.
 * @param {object} props
 * @param {string} props.title page heading
 * @param {string} [props.description]
 * @param {React.ReactNode} [props.children] extra, information-only content (for example a ComingSoon card)
 */
export function PlaceholderPage({ title, description = 'Halaman ini sedang disiapkan.', children }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-page font-bold text-ink">{title}</h1>
        <p className="mt-1 text-body text-ink-2">{description}</p>
      </div>
      {children}
    </div>
  );
}
