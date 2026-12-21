import { createContext } from 'react';

/** How the notification screens make an internal link: `({ to, className, children }) => element`. The router lives only in src/app, so the route or the layout supplies it; without one a plain anchor is used. */
export const NotificationLinkContext = createContext(null);
