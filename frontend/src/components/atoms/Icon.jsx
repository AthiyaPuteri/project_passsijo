import { useState } from 'react';
import { cx } from '../../utils/cx.js';
import { iconUrl } from './icons.js';

/**
 * Renders an original FigCraft SVG icon. The SVG file is used as a CSS mask over
 * `currentColor`, so the icon follows the text colour without editing the SVG.
 * Decorative by default (aria-hidden); pass `label` when the icon carries meaning.
 * `forced-color-adjust: none` keeps the icon visible in forced-colors (high contrast) mode,
 * where the browser would otherwise replace the background colour that the mask paints with.
 * In that mode `currentColor` is the system text colour, so the icon stays readable.
 * An icon that becomes another one (a star that is filled, an eye that closes) turns into it (`mo-swap`); the first one is simply there.
 *
 * @param {object} props
 * @param {string} props.name a name of the registry in icons.js
 * @param {number} [props.size=24] width and height in px
 * @param {string} [props.label] accessible name; omit for decorative icons
 * @param {string} [props.className]
 */
export function Icon({ name, size = 24, label, className }) {
  const [seen, setSeen] = useState({ name, changed: false });
  if (seen.name !== name) setSeen({ name, changed: true });
  const url = iconUrl(name);
  if (!url) {
    // There is no safe fallback icon, so nothing is rendered and the developer is told.
    if (import.meta.env.DEV) console.error(`Icon: unknown icon "${String(name)}"`);
    return null;
  }
  const mask = `url("${url}")`;
  const accessibility = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };

  return (
    <span
      key={name}
      data-icon={name}
      {...accessibility}
      className={cx(seen.changed && 'mo-swap', 'inline-block shrink-0 bg-current forced-color-adjust-none', className)}
      style={{
        width: size,
        height: size,
        WebkitMaskImage: mask,
        maskImage: mask,
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
      }}
    />
  );
}
