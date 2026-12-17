import { useId } from 'react';
import { Button } from '../../components/index.js';

/**
 * A control the FigCraft frame draws but whose behaviour belongs to a later batch (molecule: the shared Button, disabled, plus the reason). The reason is read out with the control
 * (`aria-describedby`) and is also the `title`; the button has no handler, sends nothing and opens nothing.
 *
 * @param {object} props
 * @param {string} props.children visible label
 * @param {string} props.reason why it is not available yet
 * @param {'primary' | 'secondary' | 'link'} [props.variant='secondary']
 * @param {string} [props.className]
 */
export function DeferredAction({ children, reason, variant = 'secondary', className }) {
  const id = useId();
  return (
    <>
      <Button variant={variant} disabled aria-describedby={id} title={reason} className={className}>{children}</Button>
      <span id={id} className="sr-only">{reason}</span>
    </>
  );
}
