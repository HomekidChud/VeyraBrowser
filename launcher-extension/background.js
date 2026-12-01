// Veyra Browser extension service worker (Manifest V3; works in Chrome, Edge, Brave, Opera, Vivaldi, Firefox 121+).
import { choose, probe } from "./lib/servers.js";
import { getSettings, getBoot, getFrontend, ext } from "./lib/store.js";
import { directSiteUrl, veyraLink } from "./lib/urls.js";

const HEALTH_ALARM = "veyra-health";
const t = key => ext.i18n.getMessage(key);

/** Probe every configured server, store the pick, and update the toolbar badge. */
export async function refreshStatus({ refreshBoot = false } = {}) {
  const [settings, boot] = await Promise.all([getSettings(), getBoot({ refresh: refreshBoot })]);
  const { status: prev } = await ext.storage.local.get("status");
  const { active, results } = await choose(settings, boot, { previous: prev?.active });
  const status = { active, results, mode: settings.mode, checkedAt: Date.now() };
  await ext.storage.local.set({ status });
  const action = ext.action;
  if (action?.setBadgeText) {
    await action.setBadgeText({ text: active ? "" : "!" });
    await action.setBadgeBackgroundColor?.({ color: "#d9534f" });
    await action.setTitle({ title: active ? `Veyra — ${new URL(active).host}` : "Veyra — all servers unreachable" });
  }
  return status;
}

function buildMenus() {
  ext.contextMenus.removeAll(() => {
    ext.contextMenus.create({ id: "page", title: t("menuPage"), contexts: ["page"] });
    ext.contextMenus.create({ id: "link", title: t("menuLink"), contexts: ["link"] });
    ext.contextMenus.create({ id: "direct", title: t("menuDirect"), contexts: ["link"] });
    ext.contextMenus.create({ id: "selection", title: t("menuSelection"), contexts: ["selection"] });
  });
}

async function open(url, tab, disposition = "newForegroundTab") {
  if (disposition === "currentTab" && tab?.id != null) return ext.tabs.update(tab.id, { url });
  return ext.tabs.create({ url, index: tab?.index != null ? tab.index + 1 : undefined, active: disposition !== "newBackgroundTab" });
}

ext.runtime.onInstalled.addListener(async details => {
  buildMenus();
  ext.alarms.create(HEALTH_ALARM, { periodInMinutes: 1 });
  refreshStatus({ refreshBoot: true }).catch(() => {});
  if (details.reason === "install") ext.runtime.openOptionsPage();
});
ext.runtime.onStartup.addListener(() => { ext.alarms.create(HEALTH_ALARM, { periodInMinutes: 1 }); refreshStatus({ refreshBoot: true }).catch(() => {}); });
ext.alarms.onAlarm.addListener(a => { if (a.name === HEALTH_ALARM) refreshStatus().catch(() => {}); });

ext.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.settings) refreshStatus({ refreshBoot: true }).catch(() => {});
});

ext.contextMenus.onClicked.addListener(async (info, tab) => {
  const frontend = await getFrontend();
  if (info.menuItemId === "page") open(veyraLink(info.pageUrl, frontend), tab);
  else if (info.menuItemId === "link") open(veyraLink(info.linkUrl, frontend), tab);
  else if (info.menuItemId === "direct") { const u = directSiteUrl(info.linkUrl); if (u) open(u, tab); }
  else if (info.menuItemId === "selection") open(veyraLink(info.selectionText, frontend), tab);
});

ext.commands.onCommand.addListener(async command => {
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return;
  if (command === "open-in-veyra") open(veyraLink(tab.url, await getFrontend()), tab);
  if (command === "open-direct") { const u = directSiteUrl(tab.url); if (u) open(u, tab); }
});

// Omnibox: type "veyra <url or search>".
ext.omnibox.setDefaultSuggestion({ description: "Open in Veyra: %s" });
ext.omnibox.onInputEntered.addListener(async (text, disposition) => {
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  open(veyraLink(text, await getFrontend()), tab, disposition);
});

// Popup / options ask the worker for fresh data.
ext.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== ext.runtime.id) return false;
  if (msg?.type === "refresh") { refreshStatus({ refreshBoot: !!msg.boot }).then(sendResponse, () => sendResponse(null)); return true; }
  if (msg?.type === "probe") {
    const urls = Array.isArray(msg.urls) ? msg.urls.slice(0, 60) : [];
    Promise.all(urls.map(async u => [u, await probe(u, { timeoutMs: 6000 })])).then(list => sendResponse(Object.fromEntries(list)), () => sendResponse({}));
    return true;
  }
  return false;
});
