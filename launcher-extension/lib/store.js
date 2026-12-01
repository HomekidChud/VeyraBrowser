import { sanitize, defaultSettings, DEFAULT_API } from "./servers.js";
import { FRONTEND_DEFAULT, normalizeFrontend } from "./urls.js";

export const ext = globalThis.browser ?? globalThis.chrome;

export async function getSettings() {
  const { settings } = await ext.storage.sync.get("settings");
  return sanitize(settings ?? defaultSettings());
}
export async function saveSettings(settings) {
  const clean = sanitize(settings);
  await ext.storage.sync.set({ settings: clean });
  return clean;
}
export async function getFrontend() {
  const s = await getSettings();
  return normalizeFrontend(s.frontend) || FRONTEND_DEFAULT;
}
/** Boot config published next to the web app; keeps the extension's server list in step with the site. */
export async function getBoot({ refresh = false } = {}) {
  const { boot, bootAt } = await ext.storage.local.get(["boot", "bootAt"]);
  const fresh = boot && Date.now() - (bootAt || 0) < 10 * 60 * 1000;
  const settings = await getSettings();
  if (!settings.syncBoot) return { apiBase: DEFAULT_API, apiFallbacks: [] };
  if (fresh && !refresh) return boot;
  try {
    const url = new URL("../config/boot.json", await getFrontend()).href;
    const r = await fetch(url, { cache: "no-store" });
    if (r.ok) {
      const data = await r.json();
      const value = { apiBase: data.apiBase || DEFAULT_API, apiFallbacks: Array.isArray(data.apiFallbacks) ? data.apiFallbacks : [] };
      await ext.storage.local.set({ boot: value, bootAt: Date.now() });
      return value;
    }
  } catch {}
  return boot || { apiBase: DEFAULT_API, apiFallbacks: [] };
}
export async function getStatus() {
  const { status } = await ext.storage.local.get("status");
  return status || null;
}
