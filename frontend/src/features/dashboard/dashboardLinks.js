import { createContext } from 'react';

/**
 * How the dashboard makes an internal link: a function `({ to, className, children }) => element`. The router lives only in
 * src/app, so the page that mounts the dashboard supplies it; without one (tests of a single card) a plain anchor is used.
 */
export const DashboardLinkContext = createContext(null);
