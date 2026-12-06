import { directSiteUrl, settingsUrl, veyraLink } from "./lib/urls.js";
import { getFrontend, getStatus, getSettings, ext } from "./lib/store.js";

const $ = id => document.getElementById(id);
const err = $("site-error"), input = $("site-address");
let currentTab = null;

$("version").textContent = `v${ext.runtime.getManifest().version}`;

const openTab = async url => { await ext.tabs.create({ url }); window.close(); };
const frontend = getFrontend();

function renderStatus(status, settings) {
  const dot = $("server-dot"), text = $("server-text");
  if (!status) { dot.className = "dot wait"; text.textContent = "Checking servers…"; return; }
  if (status.active) {
    const local = settings?.mode === "local" ? " (local)" : "";
    const up = status.results.filter(r => r.ok).length;
    dot.className = "dot up"; text.textContent = `${new URL(status.active).host}${local} · ${up}/${status.results.length} up`;
  } else { dot.className = "dot down"; text.textContent = "All servers unreachable"; }
}

async function recheck() {
  renderStatus(null);
  const status = await ext.runtime.sendMessage({ type: "refresh", boot: true }).catch(() => null);
  renderStatus(status ?? await getStatus(), await getSettings());
}
$("server").addEventListener("click", recheck);
Promise.all([getStatus(), getSettings()]).then(([s, set]) => { renderStatus(s, set); if (!s || Date.now() - s.checkedAt > 60000) recheck(); });

ext.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  currentTab = tab;
  if (tab?.url && /^https?:/i.test(tab.url)) {
    $("current").hidden = false;
    $("current-url").textContent = new URL(tab.url).host;
    $("open-direct").disabled = !directSiteUrl(tab.url);
  }
});
$("open-veyra").addEventListener("click", async () => openTab(veyraLink(currentTab.url, await frontend)));
$("open-direct").addEventListener("click", () => { const u = directSiteUrl(currentTab?.url); if (u) openTab(u); });

input.addEventListener("input", () => { input.removeAttribute("aria-invalid"); err.textContent = ""; });
$("open-site").addEventListener("submit", async e => { e.preventDefault(); openTab(veyraLink(input.value, await frontend)); });
$("direct-btn").addEventListener("click", () => {
  const raw = input.value.trim();
  const target = directSiteUrl(/^https:\/\//i.test(raw) ? raw : `https://${raw}`);
  if (!raw || !target) {
    input.setAttribute("aria-invalid", "true");
    err.textContent = "Enter a site address like example.com (https only, no username or password).";
    input.focus(); return;
  }
  openTab(target);
});
$("open-app").addEventListener("click", async e => { e.preventDefault(); openTab(await frontend); });
// The relay is permanent now, so the command is copied (and turned off) in
// Settings rather than on the page that happened to be refused.
$("open-relay").addEventListener("click", async e => { e.preventDefault(); openTab(settingsUrl(await frontend)); });
$("open-options").addEventListener("click", e => { e.preventDefault(); ext.runtime.openOptionsPage(); window.close(); });
