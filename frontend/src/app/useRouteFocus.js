import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

/**
 * After a navigation inside the app, move keyboard and screen-reader focus to the main content, so the new page is
 * announced and the next Tab starts at its top. Nothing happens on the first render (the browser already handles it).
 * @returns {React.RefObject<HTMLElement | null>} attach to the <main> element (it needs tabIndex={-1})
 */
export function useRouteFocus() {
  const ref = useRef(null);
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    ref.current?.focus();
  }, [pathname]);
  return ref;
}
