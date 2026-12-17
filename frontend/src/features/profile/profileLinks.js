import { createContext } from 'react';

/** How the profile screens make an internal link: `({ to, className, children }) => element`. The router lives only in src/app, so the route or layout supplies it; without one a plain anchor is used. */
export const ProfileLinkContext = createContext(null);

export const MY_PROFILE_PATH = '/app/profile';
export const EDIT_PROFILE_PATH = '/app/profile?edit=1';
export const profilePath = (handle) => `/app/community/profiles/${handle}`;
export const COMMUNITY_PATH = '/app/community';
export const postPath = (postId) => `/app/community/posts/${postId}`;
export const editPostPath = (postId) => `${postPath(postId)}?edit=1`;
