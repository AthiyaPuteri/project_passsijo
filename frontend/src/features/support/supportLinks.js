import { createContext } from 'react';

/** How the Support screens make an internal link: `({ to, className, children }) => element`. The router lives only in src/app, so the route supplies it; without one a plain anchor is used. */
export const SupportLinkContext = createContext(null);
