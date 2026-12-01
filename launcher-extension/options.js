import { getSettings, saveSettings, getStatus, getBoot, ext } from "./lib/store.js";
import { KINDS, normalizeApi, DEFAULT_LOCAL } from "./lib/servers.js";
import { normalizeFrontend } from "./lib/urls.js";

const $ = id => document.getElementById(id);
const msg = text => { $("msg").textContent = text; };
let settings, health = new Map();
$("version").textContent = `v${ext.runtime.getManifest().version}`;

function row(sv, i) {
  const el = document.createElement("div");
  el.className = "srv"; el.dataset.i = i;
  el.innerHTML = `<input type="checkbox" data-f="enabled" aria-label="Enabled">
    <input type="text" data-f="name" placeholder="Name" aria-label="Name">
    <input type="text" data-f="url" placeholder="https://my-server.onrender.com" spellcheck="false" aria-label="URL">
    <select data-f="kind" aria-label="Service">${KINDS.map(k => `<option value="${k}">${k}</option>`).join("")}</select>
    <input type="text" data-f="priority" inputmode="numeric" aria-label="Priority">
    <span class="status ${health.get(sv.url)?.ok ? "up" : health.has(sv.url) ? "down" : ""}"></span>
    <button type="button" data-del aria-label="Remove server">Remove</button>`;
  el.querySelector('[data-f="enabled"]').checked = sv.enabled;
  el.querySelector('[data-f="name"]').value = sv.name;
  el.querySelector('[data-f="url"]').value = sv.url;
  el.querySelector('[data-f="kind"]').value = sv.kind;
  el.querySelector('[data-f="priority"]').value = sv.priority;
  const h = health.get(sv.url);
  el.querySelector(".status").textContent = h ? (h.ok ? `up ${h.ms} ms` : "down") : "";
  el.querySelector("[data-del]").onclick = () => { collect(); settings.servers.splice(i, 1); draw(); };
  return el;
}

function draw() {
  $("mode").value = settings.mode; $("strategy").value = settings.strategy; $("localUrl").value = settings.localUrl;
  $("syncBoot").checked = settings.syncBoot; $("frontend").value = settings.frontend;
  $("pinned").innerHTML = `<option value="">—</option>` + settings.servers.map(s => `<option value="${s.id}">${s.name.replace(/[<&]/g, "")}</option>`).join("");
  $("pinned").value = settings.pinned;
  const list = $("list"); list.replaceChildren(...settings.servers.map(row));
  if (!settings.servers.length) list.innerHTML = `<p class="hint">No extra servers. Add Render, Fly.io, Railway, Koyeb or your own server.</p>`;
}

function collect() {
  settings.mode = $("mode").value; settings.strategy = $("strategy").value; settings.pinned = $("pinned").value;
  settings.localUrl = $("localUrl").value.trim() || DEFAULT_LOCAL; settings.syncBoot = $("syncBoot").checked;
  settings.frontend = $("frontend").value.trim();
  document.querySelectorAll(".srv").forEach(el => {
    const sv = settings.servers[Number(el.dataset.i)]; if (!sv) return;
    el.querySelectorAll("[data-f]").forEach(f => {
      const k = f.dataset.f;
      sv[k] = k === "enabled" ? f.checked : k === "priority" ? Number(f.value) : f.value.trim();
    });
  });
}

/** Custom domains need a runtime host permission, the same way Chrome extensions request access. */
async function ensureHostAccess(urls) {
  const origins = [...new Set(urls.map(u => { try { return `${new URL(u).origin}/*`; } catch { return ""; } }).filter(Boolean))];
  if (!origins.length || !ext.permissions) return true;
  if (await ext.permissions.contains({ origins })) return true;
  return ext.permissions.request({ origins });
}

$("add").onclick = () => { collect(); settings.servers.push({ id: `srv-${Date.now().toString(36)}`, name: "New server", url: "", kind: "render", enabled: true, priority: (settings.servers.length + 1) * 10 }); draw(); };

$("check").onclick = async () => {
  collect(); msg("Checking…");
  const urls = [...settings.servers.map(s => s.url), settings.localUrl].map(normalizeApi).filter(Boolean);
  if (!(await ensureHostAccess(urls))) { msg("Permission denied for one of these servers."); return; }
  const results = await ext.runtime.sendMessage({ type: "probe", urls }).catch(() => null) || {};
  urls.forEach(u => health.set(u, results[u] || { ok: false, error: "No answer" }));
  draw(); msg("");
};

$("save").onclick = async () => {
  collect();
  const bad = settings.servers.find(s => !normalizeApi(s.url));
  if (bad) { msg(`"${bad.name}" needs a valid https:// URL.`); return; }
  if (settings.frontend && !normalizeFrontend(settings.frontend)) { msg("The web app URL must start with https://"); return; }
  if (!(await ensureHostAccess(settings.servers.map(s => s.url)))) { msg("Permission denied. The server was saved but cannot be health-checked."); }
  settings.frontend = normalizeFrontend(settings.frontend);
  settings = await saveSettings(settings); draw(); msg("Saved.");
  const status = await ext.runtime.sendMessage({ type: "refresh", boot: true }).catch(() => null);
  showActive(status);
};

function showActive(status) {
  $("active-line").textContent = status?.active ? `Active server: ${status.active}` : status ? "No server is reachable right now." : "";
}

(async () => {
  settings = await getSettings();
  const status = await getStatus();
  status?.results?.forEach(r => health.set(r.url, r));
  draw(); showActive(status);
  const boot = await getBoot();
  if (settings.syncBoot && boot) $("active-line").textContent += `${$("active-line").textContent ? " · " : ""}Published by Veyra: ${[boot.apiBase, ...boot.apiFallbacks].length} server(s)`;
})();
