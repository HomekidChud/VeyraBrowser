// Session ownership across tabs.
//
// A signed-in account keeps one saved session id in localStorage, which every
// tab of that browser reads. Without ownership tracking a reload (or a second
// tab) treated the running session as a "previous" one and asked the user to
// revisit it — and adopting it in a second tab shared its cookies and browser
// lane, while "Start at home" closed the session the first tab was using.
//
// The owner record is written by whichever tab adopted the session and is
// refreshed on the session heartbeat, so a freshly closed tab ages out of the
// record instead of blocking the next visit.

export const SESSION_OWNER_TTL_MS = 45_000;

// "resume-silent": this tab owns it — reload, no question needed.
// "new-session":  another live tab owns it — start our own, never share.
// "prompt":       nobody is using it right now — ask as before.
export function sessionResumeAction({ savedId, owner, tabId, now = Date.now(), ttlMs = SESSION_OWNER_TTL_MS } = {}) {
  if (!savedId) return "new-session";
  if (!owner || owner.id !== savedId) return "prompt";
  const at = Number(owner.at) || 0;
  if (!at || now - at > ttlMs) return "prompt";
  if (owner.tabId && owner.tabId === tabId) return "resume-silent";
  return "new-session";
}
