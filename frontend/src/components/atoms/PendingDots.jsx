const OFFSETS = ['0ms', '90ms', '180ms'];

/** Three dots beside a status verb ("Mengirim order…"): they rise in turn, three times, then rest (motion guide M14). Decorative: the verb says what is happening for as long as it happens. */
export function PendingDots() {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-1 text-primary">
      {OFFSETS.map((offset) => <span key={offset} className="mo-dot" style={{ '--mo-offset': offset }} />)}
    </span>
  );
}
