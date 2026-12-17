import { cx } from '../../utils/cx.js';
import { warnUnknownOption } from '../warn.js';

const times = (count) => Array.from({ length: count }, (_, index) => index);

/** One row of a table: the first column is wider, the others are right aligned; a phone shows three of them (the real table scrolls there). */
function TableRows({ rows, columns }) {
  return times(rows).map((row) => (
    <div key={row} className="flex min-h-14 items-center gap-4 border-b border-line last:border-b-0">
      {times(columns).map((column) => (
        <span key={column} className={cx('min-w-0', column === 0 ? 'flex-[1.6]' : 'flex-1', column > 2 && 'hidden sm:block')}>
          <span className={cx('mo-bone h-3', column === 0 ? 'w-4/5' : 'ml-auto w-3/4')} />
        </span>
      ))}
    </div>
  ));
}

/** A name on the left and its figure on the right (a definition list). */
function FactRows({ rows }) {
  return times(rows).map((row) => (
    <div key={row} className="flex min-h-8 items-center justify-between gap-4">
      <span className="mo-bone h-3 w-2/5" />
      <span className="mo-bone h-3 w-1/4" />
    </div>
  ));
}

/** A title and the line under it. */
function TextRows({ rows }) {
  return times(rows).map((row) => (
    <div key={row} className="flex min-h-16 flex-col justify-center gap-2 border-b border-line last:border-b-0">
      <span className="mo-bone h-3 w-4/5" />
      <span className="mo-bone h-3 w-2/5" />
    </div>
  ));
}

function BigFigure() {
  return (
    <div className="mb-4 flex flex-col gap-3">
      <span className="mo-bone h-9 w-3/5" />
      <span className="mo-bone h-3 w-2/5" />
    </div>
  );
}

const SHAPES = {
  table: TableRows,
  facts: FactRows,
  text: TextRows,
  figure: ({ rows }) => <><BigFigure /><FactRows rows={rows} /></>,
  chart: () => <span className="mo-bone min-h-24 flex-1" />,
};

/**
 * Placeholder bars in the places of the content that is being read (motion guide A16, M13, O03). Decorative as a whole: the caller says in words what is loading, once (LoadingState does).
 * The light over the bars runs twice and stops; the bars stay for as long as the read takes.
 *
 * @param {object} props
 * @param {'table' | 'facts' | 'text' | 'figure' | 'chart'} [props.shape='facts'] what the finished content looks like
 * @param {number} [props.rows=3]
 * @param {number} [props.columns=3] of a table
 * @param {string} [props.className]
 */
export function Skeleton({ shape = 'facts', rows = 3, columns = 3, className }) {
  let Shape = SHAPES[shape];
  if (!Shape) {
    warnUnknownOption('Skeleton', 'shape', shape, 'facts');
    Shape = SHAPES.facts;
  }
  return (
    <div aria-hidden="true" data-skeleton={shape} className={cx('flex min-w-0 flex-col', className)}>
      <Shape rows={rows} columns={columns} />
    </div>
  );
}
