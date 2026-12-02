/* Hover prefetch.
 *
 * Clicks felt slow because the proxy work (upstream fetch, HTML rewrite) only
 * started once the frame was given a URL. Prefetching on an early intent
 * signal — hovering a shortcut, pointing at a history row, pausing while
 * typing a URL — lets that work happen while the finger is still moving, so
 * the real navigation lands on a page the server already rendered.
 *
 * Rules: only http(s), only when a session exists, one request in flight, a
 * short dedupe window, a hard abort so a hover never costs a long download,
 * and nothing at all when the Save-Data hint is on.
 */
const seen = new Map();
let inFlight = 0;
const MAX_INFLIGHT = 1;
const DEDUPE_MS = 20000;
const ABORT_AFTER_MS = 9000;

function saveData() {
  try { return navigator.connection?.saveData === true; } catch { return false; }
}

export function prefetchPage(url, { sid = "", buildUrl = null } = {}) {
  try {
    if (!url || saveData()) return;
    if (!/^https?:\/\//i.test(url)) return;
    if (!buildUrl || !sid) return;
    const key = `${sid}|${url}`;
    const at = seen.get(key);
    if (at && Date.now() - at < DEDUPE_MS) return;
    if (inFlight >= MAX_INFLIGHT) return;
    seen.set(key, Date.now());
    if (seen.size > 64) {
      const oldest = seen.keys().next();
      if (!oldest.done) seen.delete(oldest.value);
    }
    const target = buildUrl(url, "view", sid);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ABORT_AFTER_MS);
    inFlight += 1;
    fetch(target, { credentials: "include", signal: controller.signal, cache: "no-store" })
      // Reading the body is what makes the server finish the rewrite and keep
      // it; dropping it early would cancel the work we just paid for.
      .then(r => r.body ? r.arrayBuffer() : null)
      .catch(() => {})
      .finally(() => { clearTimeout(timer); inFlight -= 1; });
  } catch {}
}

export function forgetPrefetch(url, sid = "") {
  try { if (url) seen.delete(`${sid}|${url}`); } catch {}
}
