import { createContext } from 'react';

/** How the staff screens make an internal link: `({ to, className, children }) => element`. The router lives only in src/app, so the route supplies it; without one (a test of a single piece) a plain anchor is used. */
export const StaffLinkContext = createContext(null);
