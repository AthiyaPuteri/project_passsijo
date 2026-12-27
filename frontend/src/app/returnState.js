/** The history state of another view of the same page (a version, a page of replies): the list it was opened from is one step further back (see ReturnLink.jsx). */
export const oneDeeper = (state) => (state?.list ? { ...state, steps: (state.steps ?? 1) + 1 } : undefined);
