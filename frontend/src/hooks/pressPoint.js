/** Where the last press was, so that what it opens grows from there: the pointer, or the middle of the control that a key pressed. */
let press = null;
const FRESH_MS = 1000; // later than this, what appears was not opened by that press

const remember = (x, y) => { press = { x, y, at: performance.now() }; };

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (event) => remember(event.clientX, event.clientY), { capture: true, passive: true });
  window.addEventListener('keydown', (event) => {
    if (!/^(Enter| |Arrow)/.test(event.key) || document.activeElement === document.body) return;
    const box = document.activeElement.getBoundingClientRect();
    remember(box.left + box.width / 2, box.top + box.height / 2);
  }, { capture: true, passive: true });
}

/** @returns {{ x: number, y: number } | null} in the window; null when nothing was pressed just now (the browser's back button, an answer that came by itself) */
export const pressPoint = () => (press !== null && performance.now() - press.at < FRESH_MS ? press : null);

/** The `ref` of a surface that comes in with a scale (styles/motion.css): it grows out of what was pressed. Without a press the origin of its class stays. */
export function growFromPress(node) {
  const point = node ? pressPoint() : null;
  if (point === null) return;
  const box = node.getBoundingClientRect();
  node.style.transformOrigin = `${Math.round(point.x - box.left)}px ${Math.round(point.y - box.top)}px`;
}
