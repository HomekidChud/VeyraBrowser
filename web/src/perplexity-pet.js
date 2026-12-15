// The Perplexity pet lives inside Veyra and only exists while a Perplexity
// link is saved. It polls the link for chat messages and commands, shows the
// conversation, runs browser actions through the app, and reports results.
import { api, API, hooks, toast } from "./core.js?v=8.56.2-fast-stop";

const STORE = "veyra:perplexity-link";
const CURSOR_STORE = "veyra:perplexity-cursor:";
const POLL_MS = 2500;
let token = "";
let cursor = null;
let timer = 0;
let connected = false;
let messages = [];
let started = false;
let panel = null;
let sendChain = Promise.resolve();

function readToken() {
  try { return String(localStorage.getItem(STORE) || ""); } catch { return ""; }
}
function writeToken(value) {
  try { value ? localStorage.setItem(STORE, value) : localStorage.removeItem(STORE); } catch {}
}
function readCursor(value) {
  if (!value) return null;
  try {
    const raw = localStorage.getItem(`${CURSOR_STORE}${value}`);
    const n = Number(raw);
    return raw !== null && Number.isFinite(n) && n >= 0 ? n : null;
  } catch { return null; }
}
function writeCursor(value, n) {
  if (!value) return;
  try { localStorage.setItem(`${CURSOR_STORE}${value}`, String(Math.max(0, Number(n) || 0))); } catch {}
}
function clearCursor(value) {
  if (!value) return;
  try { localStorage.removeItem(`${CURSOR_STORE}${value}`); } catch {}
}

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function statusEls() {
  return {
    label: document.getElementById("ppStatus"),
    link: document.getElementById("ppLink"),
    create: document.getElementById("ppCreate"),
    disconnect: document.getElementById("ppDisconnect")
  };
}

function renderSettings() {
  const el = statusEls();
  if (!el.label) return;
  el.label.textContent = !token ? "Not connected" : connected ? "Connected" : "Waiting for the pet to connect";
  el.label.style.color = token ? "var(--ok)" : "";
  if (el.link) {
    el.link.hidden = !token;
    el.link.textContent = token ? `${String(API).replace(/\/$/, "")}/api/perplexity/link/${token}` : "";
  }
  if (el.create) el.create.hidden = !!token;
  if (el.disconnect) el.disconnect.hidden = !token;
}

function bubble() {
  if (panel) return panel;
  const wrap = document.createElement("div");
  wrap.id = "perplexityPet";
  wrap.innerHTML = `<style>
    #perplexityPet{position:fixed;right:18px;bottom:64px;z-index:2147483000;font:13px/1.4 system-ui,sans-serif;color:#e9edf5}
    #ppBubble{width:48px;height:48px;border-radius:50%;border:1px solid #3d4656;background:#151a24;color:#9ad;display:grid;place-items:center;font-size:20px;cursor:pointer;box-shadow:0 8px 24px #0008}
    #ppBubble.on{border-color:#5ad;box-shadow:0 0 0 3px #5ad3}
    #ppPanel{position:absolute;right:0;bottom:58px;width:320px;max-height:60vh;display:flex;flex-direction:column;background:#10141c;border:1px solid #2c3442;border-radius:12px;box-shadow:0 18px 50px #000b;overflow:hidden}
    #ppPanel[hidden]{display:none}
    #ppHead{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid #232b38;font-weight:600}
    #ppDot{width:8px;height:8px;border-radius:50%;background:#666;display:inline-block;margin-right:6px}
    #ppDot.on{background:#5d5}
    #ppLog{flex:1;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:8px;min-height:120px}
    .ppMsg{max-width:85%;padding:7px 9px;border-radius:9px;background:#1b2230;white-space:pre-wrap;word-break:break-word}
    .ppMsg.pet{align-self:flex-end;background:#22405c}
    .ppMsg.sys{background:transparent;color:#8b93a3;font-style:italic}
    #ppForm{display:flex;gap:6px;padding:8px;border-top:1px solid #232b38}
    #ppInput{flex:1;background:#0b0f16;border:1px solid #2c3442;border-radius:8px;color:#e9edf5;padding:7px 8px;font:inherit}
    #ppSend{background:#2b6cb0;border:0;border-radius:8px;color:#fff;padding:7px 10px;cursor:pointer}
  </style>
  <button id="ppBubble" type="button" title="Perplexity pet" aria-label="Perplexity pet">P</button>
  <div id="ppPanel" hidden>
    <div id="ppHead"><span><span id="ppDot"></span>Perplexity pet</span><button id="ppClose" type="button" class="linkish" style="background:none;border:0;color:#8b93a3;cursor:pointer">Close</button></div>
    <div id="ppLog" role="log"></div>
    <form id="ppForm"><input id="ppInput" placeholder="Ask the pet or give it a task" autocomplete="off"><button id="ppSend" type="submit">Send</button></form>
  </div>`;
  document.body.appendChild(wrap);
  panel = wrap;
  wrap.querySelector("#ppBubble").onclick = () => {
    const p = wrap.querySelector("#ppPanel");
    p.hidden = !p.hidden;
    if (!p.hidden) renderLog();
  };
  wrap.querySelector("#ppClose").onclick = () => { wrap.querySelector("#ppPanel").hidden = true; };
  wrap.querySelector("#ppForm").onsubmit = async e => {
    e.preventDefault();
    const input = wrap.querySelector("#ppInput");
    const value = input.value.trim();
    if (!value || !token) return;
    input.value = "";
    messages.push({ from: "pet", text: value, local: true });
    renderLog();
    // Serialize sends so a quick burst arrives in the order it was typed.
    sendChain = sendChain.then(async () => {
      try { await api(`/api/perplexity/link/${encodeURIComponent(token)}/message`, { json: { from: "pet", text: value }, timeoutMs: 12000 }); }
      catch { addMessage({ from: "system", text: "Message could not be sent." }); }
    });
  };
  return wrap;
}

function renderLog() {
  if (!panel) return;
  const log = panel.querySelector("#ppLog");
  if (!log) return;
  log.innerHTML = messages.slice(-80).map(m => `<div class="ppMsg ${m.from === "pet" ? "pet" : m.from === "system" ? "sys" : ""}">${esc(m.text)}</div>`).join("") || `<div class="ppMsg sys">Connected. Ask Perplexity to do something in Veyra.</div>`;
  log.scrollTop = log.scrollHeight;
}

function addMessage(m) {
  messages.push({ from: m.from || "perplexity", text: String(m.text || "") });
  renderLog();
}

function snapshotState(B) {
  const tabs = B.state.tabs.map(t => ({
    id: t.id,
    title: t.title || "",
    url: t.url || "",
    view: t.view || "",
    active: B.activeTab() === t,
    loading: !!t.loading,
    error: t.errorCode || ""
  }));
  return { at: new Date().toISOString(), active: tabs.find(t => t.active) || null, tabs };
}

async function runCommand(event) {
  const B = hooks.B;
  const args = event.args || {};
  let result;
  let reloadAfterResult = false;
  try {
    switch (event.action) {
      case "navigate":
        if (!args.url) throw new Error("navigate needs args.url");
        await B.go(String(args.url));
        result = { navigated: String(args.url) };
        break;
      case "new_tab":
        B.newTab({ url: args.url ? String(args.url) : "" });
        result = { opened: args.url ? String(args.url) : "new tab" };
        break;
      case "search":
        if (!args.query) throw new Error("search needs args.query");
        B.showSearch(String(args.query));
        result = { searched: String(args.query) };
        break;
      case "list_tabs":
        result = { tabs: B.state.tabs.map(t => ({ id: t.id, title: t.title, url: t.url, view: t.view, active: B.activeTab() === t })) };
        break;
      case "switch_tab":
        B.switchTab(String(args.id));
        result = { switched: String(args.id) };
        break;
      case "close_tab":
        B.closeTab(String(args.id));
        result = { closed: String(args.id) };
        break;
      case "snapshot":
        result = { snapshot: snapshotState(B) };
        break;
      case "update":
      case "reload":
        result = { reloading: true };
        reloadAfterResult = true;
        break;
      default:
        throw new Error(`Unknown action: ${event.action}`);
    }
    if (!result.snapshot) result = { ...result, snapshot: snapshotState(B) };
    addMessage({ from: "system", text: `${event.action}: done` });
    await api(`/api/perplexity/link/${encodeURIComponent(token)}/result`, { json: { command_id: event.id, ok: true, result }, timeoutMs: 12000 });
    if (reloadAfterResult) setTimeout(() => location.reload(), 500);
  } catch (e) {
    addMessage({ from: "system", text: `${event.action}: ${e.message}` });
    try { await api(`/api/perplexity/link/${encodeURIComponent(token)}/result`, { json: { command_id: event.id, ok: false, result: e.message }, timeoutMs: 12000 }); } catch {}
  }
}

async function poll() {
  if (!token) return;
  try {
    const data = await api(`/api/perplexity/link/${encodeURIComponent(token)}/events?pet=1&after=${cursor}`, { timeoutMs: 10000 });
    connected = !!data?.connected;
    const dot = panel?.querySelector("#ppDot");
    if (dot) dot.classList.toggle("on", connected);
    const bubbleEl = panel?.querySelector("#ppBubble");
    if (bubbleEl) bubbleEl.classList.toggle("on", connected);
    for (const event of data?.events || []) {
      cursor = Math.max(Number(cursor) || 0, Number(event.id) || 0);
      writeCursor(token, cursor);
      if (event.type === "message") {
        if (event.from === "pet") {
          const pending = messages.find(m => m.local && m.text === event.text);
          if (pending) pending.local = false;
          else addMessage({ from: "pet", text: event.text });
        } else addMessage({ from: event.from, text: event.text });
      }
      else if (event.type === "command") await runCommand(event);
    }
    renderSettings();
  } catch (e) {
    connected = false;
    if (e?.status === 404) { writeToken(""); token = ""; unmount(); toast("Perplexity link expired"); }
  }
  clearTimeout(timer);
  if (token) timer = setTimeout(poll, POLL_MS);
}

async function primeCursor() {
  if (!token) return;
  try {
    const data = await api(`/api/perplexity/link/${encodeURIComponent(token)}/events?pet=1&after=0`, { timeoutMs: 10000 });
    cursor = Math.max(0, Number(data?.cursor) || 0);
    writeCursor(token, cursor);
  } catch { cursor = 0; }
}

function mount() {
  if (!token || panel) return;
  bubble();
  if (cursor == null) primeCursor().finally(() => poll());
  else poll();
}
function unmount() {
  clearTimeout(timer);
  panel?.remove();
  panel = null;
  connected = false;
  messages = [];
  cursor = null;
  renderSettings();
}

async function createLink() {
  const btn = document.getElementById("ppCreate");
  if (btn) { btn.disabled = true; btn.textContent = "Creating…"; }
  try {
    const data = await api("/api/perplexity/link", { json: {}, timeoutMs: 15000 });
    if (!data?.token) throw new Error("No link token returned");
    token = data.token;
    cursor = 0;
    writeCursor(token, 0);
    messages = [{ from: "system", text: "Link created. Add it to Perplexity as a connector, then ask it to do something here." }];
    writeToken(token);
    mount();
    renderSettings();
    if (panel) { panel.querySelector("#ppPanel").hidden = false; renderLog(); }
  } catch (e) {
    toast(e?.message || "Could not create the Perplexity link");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Create connection link"; }
  }
}

function disconnect() {
  const old = token;
  writeToken("");
  clearCursor(old);
  token = "";
  unmount();
  toast("Perplexity disconnected");
}

export function initPerplexityPet() {
  if (started) return;
  started = true;
  document.addEventListener("click", e => {
    if (e.target.closest("#ppCreate")) { e.preventDefault(); void createLink(); }
    else if (e.target.closest("#ppDisconnect")) { e.preventDefault(); disconnect(); }
  });
  const start = () => {
    token = readToken();
    cursor = token ? readCursor(token) : null;
    renderSettings();
    if (token) mount();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
