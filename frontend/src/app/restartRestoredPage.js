/**
 * The browser may keep a page it left in memory and show it again with Back, exactly as it was: also after signing
 * out, with the old balances still on it. Such a page is hidden at once and started again, so the session is checked first.
 * @param {HTMLElement} root where the app is drawn
 * @param {() => void} [reload]
 */
export function restartRestoredPage(root, reload = () => window.location.reload()) {
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    root.hidden = true;
    // "Leave this page?" (LeaveGuard.jsx) was answered when the page was left. Cancelling it now would leave a blank page.
    window.addEventListener('beforeunload', (leave) => leave.stopImmediatePropagation(), { capture: true });
    reload();
  });
}
