import { cx } from '../../utils/cx.js';

/** Text of several lines, in the look of TextInput. Controlled by the caller; the label and the message live in FormField. */
export function TextArea({ invalid = false, rows = 4, className, ...rest }) {
  return (
    <div className={cx('mo-tint flex w-full rounded-md border bg-panel', invalid ? 'border-loss outline-2 -outline-offset-2 outline-loss focus-ring-within' : 'border-ink-3 focus-box', className)}>
      <textarea rows={rows} aria-invalid={invalid ? 'true' : undefined} className="min-w-0 flex-1 resize-y rounded-md bg-transparent px-4 py-3 text-body text-ink outline-none placeholder:text-ink-3" {...rest} />
    </div>
  );
}
