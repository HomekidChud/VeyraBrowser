// Session ownership across tabs.
//
// A signed-in account keeps one saved session id in localStorage, which every
// tab of that browser reads. Without ownership tracking a reload (or a second
// tab) treated the running session as a "previous" one and asked the user to
// revisit it — and adopting it in a second tab shared its cookies and browser
// lane, while "Start at home" closed the session the first tab was using.
//
// Ownership is recorded per session id, not as a single "latest tab" slot, so
// two tabs with two sessions never overwrite each other's claim. The record is
// written by whichever tab adopted the session and refreshed on the session
// heartbeat, so a freshly closed tab ages out instead of blocking the next visit.

export const SESSION_OWNER_TTL_MS = 45_000;
const MAX_OWNER_RECORDS = 12;

// "resume-silent": this tab owns it — reload, no question needed.
// "new-session":  another live tab owns it — start our own, never share.
// "prompt":       nobody is using it right now — ask as before.
export function sessionResumeAction({ savedId, owners, tabId, now = Date.now(), ttlMs = SESSION_OWNER_TTL_MS } = {}) {
  if (!savedId) return "new-session";
  const entry = owners && typeof owners === "object" ? owners[savedId] : null;
  if (!entry || typeof entry !== "object") return "prompt";
  const at = Number(entry.at) || 0;
  if (!at || now - at > ttlMs) return "prompt";
  if (entry.tabId && entry.tabId === tabId) return "resume-silent";
  return "new-session";
}

// Claims a session for this tab, dropping records that have already expired so
// the stored map cannot grow without bound.
export function claimSessionOwnerRecord(owners, sessionId, tabId, { now = Date.now(), ttlMs = SESSION_OWNER_TTL_MS } = {}) {
  const next = {};
  const source = owners && typeof owners === "object" ? owners : {};
  for (const [id, entry] of Object.entries(source)) {
    if (!entry || typeof entry !== "object") continue;
    const at = Number(entry.at) || 0;
    if (!at || now - at > ttlMs) continue;
    next[id] = { tabId: String(entry.tabId || ""), at };
  }
  if (sessionId) next[sessionId] = { tabId: String(tabId || ""), at: now };
  const ids = Object.keys(next);
  if (ids.length > MAX_OWNER_RECORDS) {
    ids.sort((a, b) => next[a].at - next[b].at).slice(0, ids.length - MAX_OWNER_RECORDS).forEach(id => { delete next[id]; });
  }
  return next;
}
