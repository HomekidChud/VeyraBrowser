export const FRONTEND_DEFAULT = "https://homekidchud.github.io/VeyraBrowser/web/browse/";

/** Strict https:// address without credentials, or "". */
export function directSiteUrl(raw) {
  const value = String(raw ?? "").trim();
  if (!/^https:\/\/[^/?#]+/i.test(value) || /[\s\\\x00-\x1f\x7f]/u.test(value)) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

/** Turn omnibox / popup text into a Veyra Browser link (URL -> ?url=, anything else -> ?q=). */
export function veyraLink(input, frontend = FRONTEND_DEFAULT) {
  const text = String(input ?? "").trim();
  if (!text) return frontend;
  const u = new URL(frontend);
  const guess = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) && !/\s/.test(text) ? `https://${text}` : "");
  const target = directSiteUrl(guess) || (/^http:\/\//i.test(guess) ? guess : "");
  if (target) u.searchParams.set("url", target); else u.searchParams.set("q", text);
  return u.href;
}

export function normalizeFrontend(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (u.protocol !== "https:" || u.username || u.password) return "";
    u.hash = ""; u.search = "";
    return u.href;
  } catch { return ""; }
}
