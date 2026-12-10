const STORAGE_PREFIX = "re_garage_session_v1:";

export function saveGarageSnapshot<T>(sessionId: string, snapshot: T): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${STORAGE_PREFIX}${sessionId}`,
      JSON.stringify(snapshot)
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadGarageSnapshot<T>(sessionId: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${sessionId}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearGarageSnapshot(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(`${STORAGE_PREFIX}${sessionId}`);
  } catch {
    // Ignore
  }
}
