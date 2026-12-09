/* Hover prefetch.
 *
 * Clicks felt slow because the proxy work (upstream fetch, HTML rewrite) only
 * started once the frame was given a URL. Prefetching on an early intent
 * signal — hovering a shortcut, pointing at a history row, pausing while
 * typing a URL — lets that work happen while the finger is still moving, so
 * the real navigation lands on a page the server already rendered.
 *
 * It asks the server to do the warming rather than fetching the page URL
 * itself. The rendered-page cache is keyed by the request shape the navigation
 * really sends (`Sec-Fetch-Dest: iframe`), and a `fetch()` from this page
 * carries `empty` — so a page-warmed entry was stored under a key no
 * navigation ever read. /api/prefetch replays the request server-side with the
 * right shape, through whichever exit the session uses (including the relay).
 *
 * Rules: only http(s), only when a session exists, one request in flight, a
 * short dedupe window, and nothing at all when the Save-Data hint is on.
 */
const seen = new Map();
let inFlight = 0;
const MAX_INFLIGHT = 1;
const DEDUPE_MS = 20000;
const ABORT_AFTER_MS = 9000;

function saveData() {
  try { return navigator.connection?.saveData === true; } catch { return false; }
}

export function prefetchPage(url, { sid = "", apiBase = "", from = "", dest = "iframe" } = {}) {
  try {
    if (!url || saveData()) return;
    if (!/^https?:\/\//i.test(url)) return;
    if (!apiBase || !sid) return;
    const key = `${sid}|${url}`;
    const at = seen.get(key);
    if (at && Date.now() - at < DEDUPE_MS) return;
    if (inFlight >= MAX_INFLIGHT) return;
    seen.set(key, Date.now());
    if (seen.size > 64) {
      const oldest = seen.keys().next();
      if (!oldest.done) seen.delete(oldest.value);
    }
    const target = `${String(apiBase).replace(/\/+$/, "")}/api/prefetch`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ABORT_AFTER_MS);
    inFlight += 1;
    fetch(target, {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sid, from, dest, urls: [url] }),
      signal: controller.signal
    })
      .then(r => r.text())
      .catch(() => {})
      .finally(() => { clearTimeout(timer); inFlight -= 1; });
  } catch {}
}

export function forgetPrefetch(url, sid = "") {
  try { if (url) seen.delete(`${sid}|${url}`); } catch {}
}
