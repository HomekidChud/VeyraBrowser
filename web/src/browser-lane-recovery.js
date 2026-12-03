export function canRecoverExpiredBrowserLane(tab, primarySession, now = Date.now()) {
  if (!tab?.browserSessionId || !tab?.browserLaneSessionId || !primarySession?.id) return false;
  if (primarySession.expiresAt === Infinity) return true;
  const expiresAt = Number(primarySession.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt > now;
}
