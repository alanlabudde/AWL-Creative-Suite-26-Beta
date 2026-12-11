/** Browser-local unlock shared by the homepage, live views and image exports. */
export const INSIDER_KEY = "awl_insider";
export const INSIDER_CHANGE_EVENT = "awl-insider-change";

export function insiderUnlocked(): boolean {
  try { return localStorage.getItem(INSIDER_KEY) === "1"; } catch { return false; }
}

export function rememberInsiderUnlock(): void {
  try { localStorage.setItem(INSIDER_KEY, "1"); } catch { /* Storage unavailable: remain locked. */ }
  window.dispatchEvent(new Event(INSIDER_CHANGE_EVENT));
}
