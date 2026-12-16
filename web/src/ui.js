import {
  API, $, qsa, esc, hostOf, displayUrl, uid, fmtClock, timeAgo, letterIcon, debounce, isMac, settings, saveSettings, load, save,
  api, auth, setAuth, isAdmin, hooks, toast, promptDialog, openFloating, closeFloating, ctxMenu, engineName, addLog, copyText, VERSION, migrateSettings, INCOGNITO, APP_BASE
} from "./core.js?v=8.56.2-fast-stop";
import { initExtensions } from "./extensions.js?v=8.48.0-ext-panel";
import { initSettings } from "./settings.js?v=8.48.2-challenge";
import { originalSiteUrl } from "./site-recovery.js?v=1";
import { accountDestination } from "./account-navigation.js?v=3";
import { WORKSPACE_PRESETS, validColour, tabLayout, clampNumber } from "./workspace.js?v=3";
import { DEVICE_APPEARANCE_KEYS } from "./studio-model.js?v=3";
import { applyStudioVisuals, playStudioSound } from "./studio.js?v=5";
import { openLauncher, openQuickTools } from "./velocity.js?v=2";
import { performanceMode } from "./velocity-model.js?v=2";
import { assignableBinding, shortcutKeys, shortcutMap } from "./shortcuts-model.js?v=2";
import { openQrScanner } from "./qr-open.js?v=1";
import { prefetchPage } from "./prefetch.js?v=2";

let B;

function initPrivacyCover() {
  if (!INCOGNITO) return;
  const cover = document.createElement("dialog");
  cover.className = "privacy-cover";
  cover.setAttribute("aria-labelledby", "privacyCoverTitle");
  cover.innerHTML = `<div class="privacy-cover-content"><svg aria-hidden="true"><use href="#i-shield"/></svg><h2 id="privacyCoverTitle">Incognito screen hidden</h2><p>Reveal the screen only when it’s safe to view. This cover can’t block operating-system capture or an external camera while the screen is visible.</p><button class="btn primary" autofocus>Reveal screen</button></div>`;
  document.body.append(cover);
  const lock = () => {
    if (cover.open) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    cover.showModal();
  };
  cover.addEventListener("cancel", event => event.preventDefault());
  cover.querySelector("button").onclick = () => { if (!document.hidden) cover.close(); };
  hooks.lockPrivacyCover = lock;
  hooks.privacyCoverOpen = () => cover.open;
  document.addEventListener("visibilitychange", () => { if (document.hidden) lock(); });
  window.addEventListener("blur", () => {
    setTimeout(() => { if (!document.hasFocus()) lock(); }, 0);
  });
  window.addEventListener("pagehide", lock);
  if (document.hidden) lock();
}

export function applyTheme() {
  let t = settings.theme || "dark"; if (t === "system") t = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  const root = document.documentElement; root.dataset.theme = t;
  const preset = Object.hasOwn(WORKSPACE_PRESETS, settings.workspacePreset) ? WORKSPACE_PRESETS[settings.workspacePreset] : WORKSPACE_PRESETS.glacier;
  root.style.setProperty("--accent", validColour(settings.accent) ? settings.accent : preset.accent);
  const neutral = t === "light" ? "#f4f6fa" : "#10151c";
  const tint = validColour(settings.chromeTint) ? `color-mix(in srgb, ${neutral}, ${settings.chromeTint} ${clampNumber(settings.chromeTintStrength, 0, 60, 22)}%)` :
    preset.mode === t ? preset.palette : neutral;
  root.style.setProperty("--workspace-tint", tint);
  root.style.setProperty("--ui-scale", settings.fontScale || 1);
  document.body.classList.toggle("compact", !!settings.compact || !!load("veyra-extensions", {}).compact);
  document.body.classList.toggle("reduce-motion", !!settings.reduceMotion);
  document.body.classList.toggle("focus-rings", !!settings.focusRings);
  document.body.classList.toggle("game-focus", !!settings.gameFocus);
  document.body.classList.toggle("velocity-boost", performanceMode(settings.performanceMode) === "boost");
  document.body.classList.toggle("velocity-ultra-slow", performanceMode(settings.performanceMode) === "ultraSlow");
  const app = $("app"), strip = $("tabsList").parentElement;
  app.dataset.tabLayout = tabLayout(settings.tabLayout);
  app.dataset.railCompact = String(!!settings.tabRailCompact);
  app.dataset.shape = ["soft", "sharp", "round"].includes(settings.chromeShape) ? settings.chromeShape : "soft";
  app.dataset.backdrop = ["glow", "grid", "plain"].includes(settings.newTabBackdrop) ? settings.newTabBackdrop : "glow";
  app.style.setProperty("--tab-rail-width", `${clampNumber(settings.tabRailWidth, 160, 320, 212)}px`);
  const top = app.querySelector(".chrome");
  const parent = app.dataset.tabLayout === "top" ? top : app;
  if (strip.parentElement !== parent) parent.prepend(strip);
  $("tabsList").setAttribute("aria-orientation", parent === top ? "horizontal" : "vertical");
  document.body.classList.toggle("link-underline", !!settings.linkUnderline);
  $("bookmarksBar").classList.toggle("hidden", !settings.showBookmarksBar);
  $("homeBtn").classList.toggle("hidden", !settings.showHomeButton);
  applyStudioVisuals(app, root);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#f6f7f9" : "#0d0f13");
}
hooks.updateStudioPreview = () => applyStudioVisuals($("app"), document.documentElement);
hooks.applyStudioTheme = applyTheme;
matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", () => settings.theme === "system" && applyTheme());

export function openIncognitoWindow() {
  const w = window.open(`${APP_BASE}/browse?incognito=1`, "_blank", "noopener");
  if (!w) toast("Your browser blocked the incognito window. Allow pop-ups for Veyra, or open /incognito", { kind: "warn", ms: 6000 });
}
export function exitIncognito() {
  try { sessionStorage.removeItem("veyra-incognito"); } catch {}
  B.endSession?.("manual").catch?.(() => {});
  window.close();

  setTimeout(() => location.replace(`${APP_BASE}/browse?incognito=0`), 150);
}
hooks.openIncognitoWindow = () => openIncognitoWindow();
export const COMMANDS = [
  { id: "newTab", label: "New tab", group: "Tabs", keys: ["Mod+T", "Alt+T"], run: () => B.newTab() },
  { id: "newIncognito", label: "New incognito window", group: "Tabs", keys: ["Mod+Shift+N", "Alt+Shift+N"], run: () => openIncognitoWindow() },
  { id: "closeTab", label: "Close tab", group: "Tabs", keys: ["Mod+W", "Alt+W"], run: () => B.closeTab(B.state.activeId) },
  { id: "reopenTab", label: "Reopen closed tab", group: "Tabs", keys: ["Mod+Shift+T"], run: () => B.reopenClosedTab() },
  { id: "nextTab", label: "Next tab", group: "Tabs", keys: ["Mod+Tab", "Mod+PageDown"], run: () => B.cycleTab(1) },
  { id: "prevTab", label: "Previous tab", group: "Tabs", keys: ["Mod+Shift+Tab", "Mod+PageUp"], run: () => B.cycleTab(-1) },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ id: "tab" + n, label: `Go to tab ${n}`, group: "Tabs", keys: [`Mod+${n}`], run: () => B.selectTabIndex(n), hidden: n > 1 })),
  { id: "lastTab", label: "Go to last tab", group: "Tabs", keys: ["Mod+9"], run: () => B.selectTabIndex(9) },
  { id: "address", label: "Focus address bar", group: "Navigation", keys: ["Mod+L", "Alt+D", "F6"], run: focusAddress },
  { id: "reload", label: "Reload", group: "Navigation", keys: ["Mod+R", "F5"], run: () => B.reload() },
  { id: "hardReload", label: "Hard reload", group: "Navigation", keys: ["Mod+Shift+R"], run: () => B.reload({ hard: true }) },
  { id: "back", label: "Back", group: "Navigation", keys: ["Alt+Left"], run: () => B.back() },
  { id: "forward", label: "Forward", group: "Navigation", keys: ["Alt+Right"], run: () => B.forward() },
  { id: "home", label: "Home", group: "Navigation", keys: ["Alt+Home"], run: () => B.goHome() },
  { id: "stop", label: "Stop loading", group: "Navigation", keys: ["Esc"], run: () => B.stopLoad() },
  { id: "find", label: "Find in page", group: "Page", keys: ["Mod+F"], run: () => B.openFind() },
  { id: "print", label: "Print page", group: "Page", keys: ["Mod+P"], run: () => B.printPage() },
  { id: "bookmark", label: "Bookmark this tab", group: "Page", keys: ["Mod+D"], run: () => B.toggleBookmark() },
  { id: "zoomIn", label: "Zoom in", group: "Page", keys: ["Mod+=", "Mod+Shift+="], run: () => B.zoomStep(1) },
  { id: "zoomOut", label: "Zoom out", group: "Page", keys: ["Mod+-"], run: () => B.zoomStep(-1) },
  { id: "zoomReset", label: "Reset zoom", group: "Page", keys: ["Mod+0"], run: () => B.zoomStep(0) },
  { id: "downloads", label: "Downloads", group: "Veyra", keys: ["Mod+J"], run: () => B.openInternal("downloads") },
  { id: "history", label: "History", group: "Veyra", keys: ["Mod+H"], run: () => B.openInternal("history") },
  { id: "bookmarksBar", label: "Show bookmarks bar", group: "Veyra", keys: ["Mod+Shift+B"], run: () => { settings.showBookmarksBar = !settings.showBookmarksBar; saveSettings(); } },
  { id: "search", label: "Veyra Search", group: "Veyra", keys: ["Mod+K"], run: () => B.showSearch("") },
  { id: "commandPalette", label: "Command palette", group: "Veyra", keys: ["F2", "Mod+Shift+P"], run: () => openCommandPalette() },
  { id: "vpn", label: "Veyra VPN", group: "Veyra", keys: ["Mod+Shift+V"], run: () => B.openInternal("vpn") },
  { id: "settings", label: "Settings", group: "Veyra", keys: ["Mod+,"], run: () => B.openInternal("settings") },
  { id: "clearData", label: "Clear browsing data", group: "Veyra", keys: ["Mod+Shift+Delete"], run: () => openClearData() },
  { id: "devtools", label: "Developer tools", group: "Developer", keys: ["Mod+Shift+I", "F12"], run: () => hooks.dt?.toggle() },
  { id: "console", label: "DevTools console", group: "Developer", keys: ["Mod+Shift+J"], run: () => hooks.dt?.open("console") },
  { id: "picker", label: "Inspect element", group: "Developer", keys: ["Mod+Shift+C"], run: () => hooks.dt?.inspect() },
  { id: "viewSource", label: "View source resources", group: "Developer", keys: ["Mod+U"], run: () => B.openInternal("resources") },
  { id: "findTab", label: "Find open tab", group: "Quick access", keys: ["Alt+Shift+T"], run: () => openCommandPalette("tab") },
  { id: "performance", label: "Performance", group: "Quick access", keywords: "velocity boost anti lag parking", keys: ["Alt+Shift+P"], run: () => B.openInternal("settings", { section: "performance" }) },
  { id: "quickTools", label: "Quick Tools", group: "Quick access", keywords: "unit converter json text word counter", keys: ["Alt+Shift+U"], run: () => openQuickTools({ browser: B, copyText }) },
  { id: "studio", label: "Customization Studio", group: "Quick access", keywords: "appearance theme wallpaper", keys: ["Alt+Shift+A"], run: () => B.openInternal("settings", { section: "appearance" }) },
  { id: "split", label: "Toggle split screen", group: "Quick access", keys: ["Alt+Shift+S"], run: () => B.toggleSplitScreen() },
  { id: "group", label: "Create tab group", group: "Quick access", keys: ["Alt+Shift+G"], run: () => B.groupActiveTab() },
  { id: "calculator", label: "Open Calculator", group: "Quick access", keys: ["Alt+Shift+C"], run: () => B.openInternal("calculator") },
  { id: "shortcutSettings", label: "Keyboard shortcuts", group: "Quick access", keys: ["Alt+Shift+K"], run: () => B.openInternal("settings", { section: "shortcuts" }) },
  { id: "extensions", label: "Extensions", group: "Quick access", keys: ["Alt+Shift+E"], run: () => B.openInternal("extensions") },
  { id: "gameFocus", label: "Toggle Game Focus", group: "Quick access", keys: ["Alt+Shift+F"], run: toggleGameFocus },
  { id: "duplicateTab", label: "Duplicate current tab", group: "Quick access", keys: ["Alt+Shift+D"], run: () => { const t = B.activeTab(); if (t) B.duplicateTab(t); } },
  { id: "copyPageAddress", label: "Copy page address", group: "Quick access", keys: [], available: () => !INCOGNITO && !!B.activeTab()?.url, run: () => copyText(B.activeTab().url) },
  { id: "copyPageTitle", label: "Copy page title", group: "Page", keys: [], available: () => !INCOGNITO && !!B.activeTab()?.url, run: () => copyText(B.activeTab().title) },
  { id: "findNext", label: "Find next match", group: "Page", keys: [], run: () => { if ($("findBar").classList.contains("hidden")) B.openFind(); else $("findNext").click(); } },
  { id: "findPrevious", label: "Find previous match", group: "Page", keys: [], run: () => { if ($("findBar").classList.contains("hidden")) B.openFind(); else $("findPrev").click(); } },
  { id: "pinTab", label: "Pin or unpin tab", group: "Tabs", keys: ["Alt+Shift+Y"], run: () => B.toggleTabPin() },
  { id: "moveTabEarlier", label: "Move tab earlier", group: "Tabs", keys: [], run: () => B.shiftActiveTab(-1) },
  { id: "moveTabLater", label: "Move tab later", group: "Tabs", keys: [], run: () => B.shiftActiveTab(1) },
  { id: "newTabNext", label: "New tab beside current", group: "Tabs", keys: [], run: () => B.newTab({ index: B.state.tabs.indexOf(B.activeTab()) + 1 }) },
  { id: "settingsSearch", label: "Search Settings", group: "Quick access", keys: ["Alt+Shift+O"], run: () => {
    if (B.activeTab()?.view !== "settings") B.openInternal("settings");
    $("settingsSearch").focus(); $("settingsSearch").select();
  } },
  ...[["privacySettings","Privacy and security","privacy"],["systemSettings","System and engine","system"],
    ["accessibilitySettings","Accessibility","accessibility"],["sessionsSettings","Session settings","sessions"],
    ["videoGuides","Video guides","guides"]].map(([id, label, section]) => ({
    id, label, group: "Quick access", keys: [], run: () => B.openInternal("settings", { section })
  })),
  ...[["standard", "Standard"], ["balanced", "Balanced"], ["boost", "Boost"], ["ultraSlow", "Ultra slow"]].map(([mode, label]) => ({
    id: `profile-${mode}`, label: `Performance profile: ${label}`, group: "Performance", keys: [],
    run: () => { B.setPerformanceMode(mode); if (B.activeTab()?.section === "performance") B.renderActive({ push: false }); toast(`Performance profile: ${label}`); }
  }))
];
const commandsById = new Map(COMMANDS.map(command => [command.id, command]));
export const cmd = id => commandsById.get(id);
export function keysFor(id) { return shortcutKeys(cmd(id), settings.shortcuts); }
export function prettyCombo(c) { return String(c).replace(/Mod/g, isMac ? "⌘" : "Ctrl").replace(/Alt/g, isMac ? "⌥" : "Alt").replace(/Shift\+=/, "Shift+=").replace(/\+(?=.)/g, isMac ? "" : "+").replace(/^⌘(.)/, "⌘$1"); }
export const kbdFor = id => { const k = keysFor(id)[0]; return k ? prettyCombo(k) : ""; };
const CODE_KEYS = { Equal: "=", NumpadAdd: "=", Minus: "-", NumpadSubtract: "-", Comma: ",", Period: ".", Slash: "/", Backslash: "\\", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backquote: "`", ArrowLeft: "Left", ArrowRight: "Right", ArrowUp: "Up", ArrowDown: "Down", Escape: "Esc", Numpad0: "0" };
export function comboFromEvent(e) {
  const code = e.code || ""; let key;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^Digit\d$/.test(code)) key = code.slice(5);
  else if (/^Numpad\d$/.test(code)) key = code.slice(6);
  else if (CODE_KEYS[code]) key = CODE_KEYS[code];
  else if (/^(F\d{1,2}|Tab|PageUp|PageDown|Home|End|Delete|Backspace|Enter|Space|Insert)$/.test(code)) key = code;
  else { const k = String(e.key || ""); key = k.length === 1 ? k.toUpperCase() : ({ Escape: "Esc", ArrowLeft: "Left", ArrowRight: "Right", ArrowUp: "Up", ArrowDown: "Down", "+": "=" }[k] || k); }
  if (["Control", "Meta", "Shift", "Alt", "ControlLeft", "ShiftLeft", "AltLeft", "MetaLeft", "ControlRight", "ShiftRight", "AltRight", "MetaRight", "OS"].includes(key) || !key) return "";
  const mod = isMac ? e.metaKey : e.ctrlKey; const parts = [];
  if (mod) parts.push("Mod"); if (isMac && e.ctrlKey) parts.push("Ctrl"); if (!isMac && e.metaKey) parts.push("Meta");
  if (e.altKey) parts.push("Alt"); if (e.shiftKey) parts.push("Shift"); parts.push(key);
  return parts.join("+");
}
let bindingsSource, bindingsMap;
function activeBindings() {
  if (!bindingsMap || bindingsSource !== settings.shortcuts) {
    bindingsSource = settings.shortcuts;
    bindingsMap = shortcutMap(COMMANDS, bindingsSource);
  }
  return bindingsMap;
}
function isEditable(el) { return el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)); }
const repeatableCommands = new Set(["nextTab", "prevTab", "back", "forward", "zoomIn", "zoomOut", "findNext", "findPrevious"]);
function runCombo(combo, { fromPage = false, editable = false, repeat = false } = {}) {
  if (combo !== "Esc" && !assignableBinding(combo)) return false;
  const c = activeBindings().get(combo);
  if (!c || hooks.privacyCoverOpen?.() || document.querySelector("dialog[open]") || !$("landing").classList.contains("hidden") || c.available?.() === false) return false;
  if (repeat && !repeatableCommands.has(c.id)) return true;
  if (editable && ["back", "forward"].includes(c.id)) return false;
  if (c.id === "stop" && editable && !fromPage) return false;
  try { c.run(); } catch (err) { addLog("error", `Shortcut ${c.id} failed: ${err.message}`); }
  return true;
}
function onKeyDown(e) {
  if (e.defaultPrevented || e.isComposing || e.getModifierState("AltGraph")) return;
  if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key !== "Escape" && !/^F\d{1,2}$/.test(e.key)) return;
  const combo = comboFromEvent(e);
  if (combo === "Esc") {
    if (!hooks.privacyCoverOpen?.() && !document.querySelector("dialog[open]") && escape()) e.preventDefault();
    return;
  }
  if (runCombo(combo, { editable: isEditable(e.target), repeat: e.repeat })) { e.preventDefault(); e.stopPropagation(); }
}
function escape() {
  if (!$("mainMenu").classList.contains("hidden") || !$("popover").classList.contains("hidden") || !$("ctxMenu").classList.contains("hidden")) { closeFloating(); return true; }
  if (!$("omniPop").classList.contains("hidden")) { hideOmni(); B.updateIdentity(); return true; }
  if (hooks.dt?.cancelPicking?.()) return true;
  if (!$("findBar").classList.contains("hidden")) { B.closeFind(); return true; }
  if ($("reloadBtn").dataset.loading === "1" && activeBindings().get("Esc")?.id === "stop") { B.stopLoad(); return true; }
  const t = B.activeTab(); if (t?.readerOpen) { hooks.closeReader?.(); return true; }
  return false;
}
function toggleGameFocus() {
  settings.gameFocus = !settings.gameFocus; saveSettings();
  toast(settings.gameFocus ? "Game Focus on. Background diagnostics are paused." : "Game Focus off.");
}
function openCommandPalette(scope = "all") {
  closeFloating();
  openLauncher({ isPrivate: INCOGNITO, scope, esc, rows: () => [
    ...COMMANDS.filter(c => !c.hidden && !["commandPalette", "findTab", "stop"].includes(c.id) && c.available?.() !== false)
      .map(c => ({ kind: "command", label: c.label, detail: c.group, keywords: c.keywords, key: kbdFor(c.id), run: c.run, priority: c.group === "Quick access" ? 6 : 0 })),
    ...B.state.tabs.map(t => ({ kind: "tab", label: t.title || "New tab", detail: INCOGNITO ? "Open tab" : hostOf(t.url) || "Open tab", keywords: INCOGNITO ? "" : t.url,
      priority: t.id === B.state.activeId ? 2 : 10, run: () => B.switchTab(t.id) })),
    ...(!INCOGNITO ? [
      ...B.state.bookmarks.slice(0, 300).map(b => ({ kind: "bookmark", label: b.title || hostOf(b.url) || "Bookmark", detail: hostOf(b.url), keywords: b.url, run: () => openBookmark(b, true) })),
      ...B.state.history.slice(0, 300).filter(h => /^https?:\/\//i.test(h.url)).map(h => ({ kind: "history", label: h.title || hostOf(h.url), detail: hostOf(h.url), keywords: h.url, run: () => B.go(h.url, { newTab: true }) }))
    ] : [])
  ] });
}
hooks.handleForwardedShortcut = d => { const combo = comboFromEvent(d); runCombo(combo, { fromPage: true, repeat: !!d.repeat, editable: !!d.editable }); };
hooks.forwardableCombos = () => [...activeBindings().keys()];
function focusAddress() { const a = $("address"); if (B.activeTab()?.view === "newtab" && document.activeElement !== a) { $("ntpInput")?.focus(); return; } a.focus(); a.select(); }

const EXPLORE = [
  { url: "https://en.wikipedia.org/wiki/Cardiff", title: "Wikipedia", sub: "The free encyclopedia, fully rewritten through the proxy.", cat: "Reference" },
  { url: "https://news.ycombinator.com", title: "Hacker News", sub: "Tech news and discussion, with working logins and votes.", cat: "News" },
  { url: "https://www.bbc.co.uk/news", title: "BBC News", sub: "Headlines from the UK and around the world.", cat: "News" },
  { url: "https://github.com/trending", title: "GitHub Trending", sub: "Repositories developers are starring today.", cat: "Developer" },
  { url: "https://developer.mozilla.org/en-US/", title: "MDN Web Docs", sub: "Try the DevTools on the docs that explain them.", cat: "Developer" },
  { url: "https://www.youtube.com", title: "YouTube", sub: "Opens in a streamed Chromium tab for full app support.", cat: "Video" },
  { url: "https://www.reddit.com", title: "Reddit", sub: "Communities and threads, in a session that forgets you.", cat: "Social" },
  { url: "https://archive.org", title: "Internet Archive", sub: "Books, films and the Wayback Machine.", cat: "Reference" }
];
const FAQ = [
  ["What is Veyra?", "Veyra is a browser that runs on a server. When you open a site, Veyra's server fetches it, rewrites it so every link and request stays inside Veyra, and shows it to you. Heavy web apps get a real Chromium tab that's streamed to your screen."],
  ["Why do sessions only last two minutes?", "Short sessions keep the server light and keep your traffic disposable. When the timer reaches 0:00, the server deletes the session's cookies, crawl jobs, Chromium context and VPN tunnel. You can start a new one straight away."],
  ["Do I need an account?", "No. Guests can browse freely. An account syncs your settings, bookmarks, shortcuts, new tab tiles and extensions between devices."],
  ["Is Veyra a VPN?", "Veyra VPN sends a session's traffic through WireGuard, SOCKS5 or HTTP exits that the server operator configures. It has region pools, automatic failover and a kill switch. Your own device's connection isn't changed, only what Veyra fetches for you."],
  ["Which sites don't work?", "Most sites work in the fast proxy. Some apps need the Chromium engine, which Veyra picks automatically. Video services that check for residential IP addresses may still refuse playback from a data centre."],
  ["Can I use developer tools?", "Yes. Press F12 or Ctrl+Shift+I for Elements, Console, Sources, Network, Application and Performance panels that work against the proxied page. You can edit CSS and DOM live, run JavaScript and inspect requests."],
  ["What data do you keep?", "Session data is deleted when the session ends. History and downloads live in your own browser's storage and can be cleared at any time. If you sign in, synced settings are stored on the server until you delete your account."]
];
function renderLanding() {
  const exploreGrid = $("exploreGrid");
  if (exploreGrid) exploreGrid.innerHTML = EXPLORE.map(x => { const li = letterIcon(x.url); return `<button class="explore-card" data-explore="${esc(x.url)}"><span class="ico" style="background:${li.color}">${esc(li.letter)}</span><b>${esc(x.title)}</b><span>${esc(x.sub)}</span><span class="cat">${esc(x.cat)}</span></button>`; }).join("");
  const faqList = $("faqList");
  if (faqList) faqList.innerHTML = FAQ.map(([q, a], i) => `<details class="faq-item" ${i === 0 ? "open" : ""}><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
  renderLandActions();
}
hooks.renderLanding = renderLanding;
function renderLandActions() {
  const box = $("landActions");
  box.innerHTML = auth.user
    ? `<span class="acct-chip"><span class="avatar signed" style="width:28px;height:28px">${esc(initials())}</span>${esc(auth.user.name || auth.user.email)}</span><button class="btn primary" data-go="/browse">Open browser</button>`
    : `<button class="btn ghost" data-auth="login">Sign in</button><button class="btn primary" data-auth="signup">Create account</button>`;
}
const initials = () => { const n = auth.user?.name || auth.user?.email || ""; return (n.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(s => s[0]).join("") || "?").toUpperCase(); };

let authMode = "login";
let authPending = false;
function updateAuthPolicy() {
  const signup = authMode === "signup";
  const closed = signup && auth.config?.signupEnabled === false;
  $("authSignupKeyRow").classList.toggle("hidden", !signup || auth.config?.signupKeyRequired !== true);
  $("authSubmit").disabled = authPending || closed;
  if (closed && !authPending) $("authError").textContent = "Sign-ups are turned off on this server.";
}
export function openAuth(mode = "login") {
  if (authPending) return;
  authMode = mode; const dlg = $("authDialog"); const f = $("authForm");
  qsa(".seg button", f).forEach(b => b.classList.toggle("on", b.dataset.mode === mode));
  $("authTitle").textContent = mode === "signup" ? "Create your Veyra account" : "Welcome back";
  $("authSub").textContent = mode === "signup" ? "Sync settings, bookmarks, shortcuts and extensions across devices." : "Sign in to sync your Veyra settings.";
  $("authNameRow").classList.toggle("hidden", mode !== "signup");
  $("authSubmit").textContent = mode === "signup" ? "Create account" : "Sign in";
  f.password.autocomplete = mode === "signup" ? "new-password" : "current-password";
  $("authError").textContent = "";
  updateAuthPolicy();
  if (!dlg.open) dlg.showModal(); setTimeout(() => (mode === "signup" ? f.name : f.email).focus(), 30);
}
async function submitAuth(e) {
  e.preventDefault(); const f = $("authForm"); const err = $("authError");
  const mode = authMode;
  if (authPending || (mode === "signup" && auth.config?.signupEnabled === false)) return;
  const email = f.email.value.trim(), password = f.password.value, name = f.name.value.trim(), signupKey = f.signupKey.value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "Enter a valid email address."; f.email.focus(); return; }
  if (mode === "signup" && !(password.length >= 8 && /[a-z]/i.test(password) && /\d/.test(password))) { err.textContent = "Use at least 8 characters with a letter and a number."; f.password.focus(); return; }
  if (!password) { err.textContent = "Enter your password."; f.password.focus(); return; }
  if (mode === "signup" && auth.config?.signupKeyRequired && !signupKey.trim()) { err.textContent = "Enter the signup key provided by your server owner."; f.signupKey.focus(); return; }
  const btn = $("authSubmit");
  authPending = true;
  f.setAttribute("aria-busy", "true");
  qsa("button", f).forEach(button => { button.disabled = true; });
  btn.textContent = mode === "signup" ? "Creating account…" : "Signing in…"; err.textContent = "";
  try {
    const r = await api(`/api/auth/${mode}`, { json: mode === "signup" ? { email, password, name, signupKey } : { email, password } });
    setAuth(r.token, r.user);
    f.reset(); $("authDialog").close();
    toast(mode === "signup" ? `Welcome to Veyra, ${r.user.name || r.user.email}` : `Signed in as ${r.user.email}`);
    if (!$("landing").classList.contains("hidden")) B.goRoute("/browse");
    if (mode === "signup") void pushSync().catch(() => toast("Account created, but your settings haven’t synced yet.", { kind: "warn" }));
    else void pullSync();
  } catch (ex) {
    if (ex.code === "AUTH_SIGNUP_KEY_REQUIRED" || ex.code === "AUTH_SIGNUP_DISABLED") {
      auth.config = { ...auth.config, ...(ex.code === "AUTH_SIGNUP_KEY_REQUIRED" ? { signupKeyRequired: true } : { signupEnabled: false }) };
      updateAuthPolicy();
      if (ex.code === "AUTH_SIGNUP_KEY_REQUIRED") f.signupKey.focus();
    }
    err.textContent = ex.message;
  } finally {
    authPending = false; f.removeAttribute("aria-busy");
    qsa("button", f).forEach(button => { button.disabled = false; });
    btn.textContent = mode === "signup" ? "Create account" : "Sign in";
    updateAuthPolicy();
  }
}
export async function signOut({ everywhere = false, forgetLocal = false } = {}) {
  const revoke = api("/api/auth/logout", { json: { everywhere } }).then(() => true, e => {
    addLog("warn", `Remote sign-out was not confirmed: ${e.message}`);
    return false;
  });
  if (forgetLocal) B.clearLocalAccountData?.();
  setAuth("", null);
  const v = B.activeTab()?.view; if (v === "dev" || v === "console") B.goHome();
  const remoteSignedOut = await revoke;
  toast(remoteSignedOut ? (forgetLocal ? "Signed out and local account data removed" : "Signed out") : "Signed out locally. Server sign-out was not confirmed.", { kind: remoteSignedOut ? "" : "warn", ms: 5000 });
}
function onAuthChanged() {
  B.syncAdminAccess();
  B.syncSearchAuth();
  updateAuthPolicy();
  const a = $("profileBtn"); a.classList.toggle("signed", !!auth.user && !INCOGNITO); a.classList.toggle("incog", INCOGNITO);
  $("avatarText").innerHTML = INCOGNITO ? `<svg><use href="#i-incognito"/></svg><span class="incog-label">Incognito</span>` : auth.user ? esc(initials()) : `<svg><use href="#i-user"/></svg>`;
  a.title = INCOGNITO ? "You're incognito" : auth.user ? `${auth.user.name || ""} ${auth.user.email}`.trim() : "Sign in";
  renderLandActions(); B.updateIdentity();
  if (B.activeTab()?.view === "settings") hooks.renderSettings?.(B.activeTab().section);
  if (B.activeTab()?.view === "newtab") renderNewTab();
}
hooks.onAuthChanged = onAuthChanged;

let syncing = false;
function syncPayload() {
  const s = { ...settings };
  for (const key of [...DEVICE_APPEARANCE_KEYS, "performanceMode", "streamQuality", "searchPrivacy"]) delete s[key];
  for (const key of ["adminToken", "wifiPass", "wifiSsid", "wifiFreq", "cellApn", "cellCarrier", "cellType", "customProxy", "customDns", "customGateway", "bridgeInterface", "bridgeFrom", "internetProfile"]) delete s[key];
  return {
    v: 3, settings: s, bookmarks: B.state.bookmarks.slice(0, 300),
    history: B.state.history.slice(0, settings.historyMax || 1000),
    downloads: B.state.downloads.slice(0, settings.downloadsMax || 200),
    tabGroups: B.state.tabGroups.slice(0, 100),
    lastTabs: load("veyra-last-tabs", []).filter(u => /^https?:/.test(u)).slice(0, 100),
    extensions: load("veyra-extensions", {}), devExtensions: load("veyra-dev-extensions", []).slice(0, 20), notes: load("veyra-notes", {}), savedAt: Date.now()
  };
}
export async function pushSync() {
  if (!auth.token || INCOGNITO) return false;
  try {
    const body = syncPayload();
    if (JSON.stringify(body).length > 480000) throw new Error("Sync data is over the 480 KB limit. Nothing was uploaded; reduce notes or extensions and try again.");
    await api("/api/auth/data", { method: "PUT", json: { data: body } }); hooks.lastSync = Date.now(); return true;
  } catch (e) { addLog("warn", `Sync failed: ${e.message}`); throw e; }
}
hooks.flushSync = () => (auth.token && !INCOGNITO ? pushSync() : Promise.resolve(false));
const pushSoon = debounce(() => { void pushSync().catch(e => addLog("warn", `Background sync pending: ${e.message}`)); }, 1500);
hooks.scheduleSync = () => { if (auth.token && !syncing) pushSoon(); };
export async function pullSync() {
  if (!auth.token) return;
  const token = auth.token;
  try {
    const r = await api("/api/auth/data"); const d = r.data; if (auth.token !== token || !d || typeof d !== "object") return;
    syncing = true;
    if (d.settings) {
      const keep = settings.adminToken, remote = migrateSettings({ ...d.settings });
      for (const key of [...DEVICE_APPEARANCE_KEYS, "performanceMode", "streamQuality", "searchPrivacy"]) delete remote[key];
      for (const key of ["wifiPass", "wifiSsid", "wifiFreq", "cellApn", "cellCarrier", "cellType", "customProxy", "customDns", "customGateway", "bridgeInterface", "bridgeFrom", "internetProfile"]) delete remote[key];
      Object.assign(settings, remote, { adminToken: keep }); delete settings.wifiPass; save("veyra-settings", settings);
    }
    if (Array.isArray(d.bookmarks)) { B.state.bookmarks = d.bookmarks.filter(b => b?.url); save("veyra-bookmarks", B.state.bookmarks); }
    if (Array.isArray(d.history)) { B.state.history = d.history.filter(x => x && typeof x === "object"); save("veyra-history", B.state.history); }
    if (Array.isArray(d.downloads)) { B.state.downloads = d.downloads.filter(x => x && typeof x === "object"); save("veyra-downloads", B.state.downloads); }
    if (Array.isArray(d.tabGroups)) { B.state.tabGroups = d.tabGroups; save("veyra-tab-groups", B.state.tabGroups); }
    if (Array.isArray(d.lastTabs)) save("veyra-last-tabs", d.lastTabs.filter(u => /^https?:/.test(u)));
    if (d.extensions) save("veyra-extensions", d.extensions);
    if (Array.isArray(d.devExtensions)) save("veyra-dev-extensions", d.devExtensions);
    if (d.notes) save("veyra-notes", d.notes);
    applyTheme(); renderBookmarksBar(); B.renderActive({ push: false }); hooks.lastSync = Date.now();
  } catch (e) { addLog("warn", `Couldn't load synced data: ${e.message}`); }
  finally { syncing = false; }
}
async function verifyAuth() {
  const token = auth.token;
  if (!token) return false;
  try {
    const r = await api("/api/auth/me");
    if (auth.token !== token) return false;
    setAuth(token, r.user);
    return true;
  } catch (e) {
    if (e.status === 401 && auth.token === token) setAuth("", null);
    return false;
  }
}

const DEFAULT_TILES = [
  { url: "https://en.wikipedia.org", title: "Wikipedia" }, { url: "https://news.ycombinator.com", title: "Hacker News" },
  { url: "https://github.com", title: "GitHub" }, { url: "https://www.bbc.co.uk/news", title: "BBC News" },
  { url: "https://developer.mozilla.org", title: "MDN" }, { url: "https://www.youtube.com", title: "YouTube" }
];
const tiles = () => Array.isArray(settings.ntpTiles) ? settings.ntpTiles : DEFAULT_TILES;
function renderNewTab() {
  const now = new Date(); const h = now.getHours();
  const incog = $("ntpIncognito");
  if (incog) incog.classList.toggle("hidden", !INCOGNITO);
  $("ntpClock").textContent = settings.ntpClock ? now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const name = auth.user?.name ? `, ${auth.user.name.split(" ")[0]}` : "";
  $("ntpGreeting").textContent = settings.ntpClock ? `${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}${name}` : "";
  $("ntpEngine").textContent = engineName();
  const list = tiles();
  $("ntpTiles").classList.toggle("hidden", !settings.ntpShortcuts);
  $("ntpTiles").innerHTML = list.map((t, i) => { const li = letterIcon(t.url); return `<div class="tile" role="link" tabindex="0" data-i="${i}" title="${esc(t.url)}"><span class="tile-ico" style="background:${li.color};color:#fff">${esc(li.letter)}</span><span>${esc(t.title || hostOf(t.url))}</span><button class="icon-btn sm tile-edit" data-edit="${i}" title="Edit shortcut" aria-label="Edit shortcut"><svg><use href="#i-menu"/></svg></button></div>`; }).join("")
    + (list.length < 12 ? `<button class="tile add" id="tileAdd"><span class="tile-ico"><svg><use href="#i-plus"/></svg></span><span>Add shortcut</span></button>` : "");
  $("ntpTiles").onclick = e => {
    const ed = e.target.closest("[data-edit]"); if (ed) { e.stopPropagation(); editTile(Number(ed.dataset.edit), ed); return; }
    if (e.target.closest("#tileAdd")) { editTile(-1); return; }
    const t = e.target.closest(".tile[data-i]"); if (t) B.go(list[Number(t.dataset.i)].url, { newTab: e.ctrlKey || e.metaKey });
  };
  $("ntpTiles").onkeydown = e => { const t = e.target.closest(".tile[data-i]"); if (t && e.key === "Enter") B.go(list[Number(t.dataset.i)].url); };
  $("ntpRecentCard").classList.toggle("hidden", !settings.ntpRecent);
  const recent = B.state.history.filter(x => x.kind === "page").filter((x, i, a) => a.findIndex(y => hostOf(y.url) === hostOf(x.url)) === i).slice(0, 6);
  $("ntpRecent").innerHTML = recent.map(r => { const li = letterIcon(r.url); return `<button class="recent-row" data-url="${esc(r.url)}"><b style="display:grid;place-items:center;width:18px;height:18px;border-radius:5px;background:${li.color};color:#fff;font-size:10px;flex:none">${esc(li.letter)}</b><span class="t">${esc(r.title || hostOf(r.url))}</span><time>${esc(timeAgo(r.time))}</time></button>`; }).join("") || `<p class="muted" style="margin:6px 8px">Sites you visit will show up here.</p>`;
  $("ntpRecent").onclick = e => { const b = e.target.closest("[data-url]"); if (b) B.go(b.dataset.url); };
  // Warm the proxy the moment intent is visible, not on click. The server
  // renders and caches the page, so the tab opens against a ready response.
  const warmIntent = e => {
    const tile = e.target.closest(".tile[data-i]");
    const row = e.target.closest("[data-url]");
    const url = row ? row.dataset.url : tile ? list[Number(tile.dataset.i)]?.url : "";
    if (url) prefetchPage(url, { sid: B.state.session?.id || "", apiBase: API, from: B.activeTab()?.url || "" });
  };
  $("ntpTiles").onpointerover = warmIntent;
  $("ntpTiles").onfocusin = warmIntent;
  $("ntpTiles").onpointerdown = warmIntent;
  $("ntpRecent").onpointerover = warmIntent;
  $("ntpRecent").onfocusin = warmIntent;
  $("ntpRecent").onpointerdown = warmIntent;
  // Idle warm: the first shortcuts are the most likely first click, so render
  // them into the cache while the user is still reading the new tab.
  const idleWarm = () => {
    const sid = B.state.session?.id;
    if (!sid) return;
    if (navigator.connection?.saveData) return;
    list.slice(0, 2).forEach(t => t?.url && prefetchPage(t.url, { sid, apiBase: API }));
  };
  (window.requestIdleCallback || (fn => setTimeout(fn, 1200)))(idleWarm, { timeout: 2500 });
  renderNtpSession();
}
hooks.renderNewTab = renderNewTab;
function renderNtpSession(left = B?.sessionRemaining()) {
  const box = $("ntpSession"); if (!box || B.activeTab()?.view !== "newtab") return;
  const s = B.state.session, limit = s?.limitMs || B.state.serverLimitMs;
  if (!limit) { box.innerHTML = `<p class="muted">Sessions on this server don't expire.</p>`; return; }
  const quick = $("ntpSessionQuick");
  if (quick) {
    quick.innerHTML = s ? `<span class="ntp-quick-live"><span class="pulse-dot"></span>Session active · ${fmtClock(left)}</span>` : `<button class="btn primary sm" id="ntpQuickStart">Start a session · ${fmtClock(limit)}</button>`;
    quick.querySelector("#ntpQuickStart")?.addEventListener("click", async () => { try { await B.ensureSession(); toast("Session started"); } catch (e) { toast(e.message, { kind: "err" }); } });
  }
  const frac = s ? left / limit : 1; const off = (125.6 * (1 - frac)).toFixed(1);
  const vpn = B.state.vpn.connected ? `VPN · ${esc(B.state.vpn.profile?.name || "on")}` : "VPN off";
  if (!box.querySelector(".timer-ring") || box.dataset.state !== (s ? "live" : "idle")) {
    box.dataset.state = s ? "live" : "idle";
    box.innerHTML = `<div style="display:flex;gap:16px;align-items:center"><div class="timer-ring"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/></svg><span></span></div><div><b class="ntp-s-title"></b><p class="muted ntp-s-sub" style="margin:2px 0 8px"></p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary sm" id="ntpStart">Start a session</button><button class="btn ghost sm" id="ntpEnd">End session now</button><button class="btn ghost sm" data-go="/vpn">${vpn}</button></div></div></div>`;
    $("ntpStart").onclick = async () => { try { await B.ensureSession(); toast("Session started"); } catch (e) { toast(e.message, { kind: "err" }); } };
    $("ntpEnd").onclick = () => B.endSession("manual");
  }
  const ring = box.querySelector(".timer-ring"); ring.style.setProperty("--off", off); ring.querySelector("span").textContent = fmtClock(s ? left : limit);
  ring.querySelector("circle").style.stroke = s && left <= 10000 ? "var(--err)" : s && left <= 30000 ? "var(--warn)" : "";
  box.querySelector(".ntp-s-title").textContent = s ? "Session running" : "No session yet";
  // This said "deleted at 0:00" on a session that was running, which reads as
  // if the browser had just thrown the session away. Say what is true: how long
  // is left.
  box.querySelector(".ntp-s-sub").textContent = s ? `ID ${s.id.slice(0, 8)} · ends in ${fmtClock(left)}` : `A ${fmtClock(limit)} session starts when you open a site.`;
  box.querySelector("#ntpStart").classList.toggle("hidden", !!s);
  $("ntpEnd").classList.toggle("hidden", !s);
}
hooks.onSessionTick = left => renderNtpSession(left);
hooks.onSessionChanged = () => { if (B.activeTab()?.view === "newtab") renderNewTab(); B.refreshVpnStatus?.().catch(() => {}); };
async function editTile(i, anchor) {
  const list = [...tiles()]; const cur = list[i] || { url: "", title: "" };
  const r = await promptDialog({ title: i < 0 ? "Add shortcut" : "Edit shortcut", ok: i < 0 ? "Add" : "Save", fields: [{ name: "title", label: "Name", value: cur.title }, { name: "url", label: "URL", value: cur.url, placeholder: "https://example.com", required: true }] });
  if (!r) return;
  let url = r.url.trim(); if (!url) return; if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  try { new URL(url); } catch { toast("That URL isn't valid", { kind: "err" }); return; }
  const tile = { url, title: r.title.trim() || hostOf(url) };
  if (i < 0) list.push(tile); else list[i] = tile;
  settings.ntpTiles = list; saveSettings(); renderNewTab();
  if (i >= 0) toast("Shortcut saved", { action: async () => { const L = [...tiles()]; L.splice(i, 1); settings.ntpTiles = L; saveSettings(); renderNewTab(); }, actionLabel: "Remove it" });
}

let omniItems = [], omniSel = -1, omniSeq = 0;
function hideOmni() { $("omniPop").classList.add("hidden"); omniItems = []; omniSel = -1; }
async function updateOmni(q) {
  const seq = ++omniSeq; q = q.trim(); if (!q) return hideOmni();
  const low = q.toLowerCase(); const items = [];
  const r = B.classify(q);
  if (r?.kind === "url") items.push({ icon: "i-globe", t: r.url, u: "Open address", v: r.url });
  else if (r?.kind === "calc") { try { items.push({ icon: "i-calc", t: `= ${B.evaluate(q)}`, u: "Calculator", v: q }); } catch {} }
  items.push({ icon: "i-search", t: q, u: `${engineName()} search`, v: q, search: true });
  for (const b of B.state.bookmarks) if ((b.title + b.url).toLowerCase().includes(low) && items.length < 7) items.push({ icon: "i-star", t: b.title, u: displayUrl(b.url), v: b.url });
  const seen = new Set(items.map(i => i.v));
  for (const h of B.state.history) if (h.kind === "page" && !seen.has(h.url) && (h.title + h.url).toLowerCase().includes(low) && items.length < 9) { seen.add(h.url); items.push({ icon: "i-history", t: h.title, u: displayUrl(h.url), v: h.url }); }
  renderOmni(items);
  const sug = await B.omniSuggest(q); if (seq !== omniSeq) return;
  for (const s of sug) if (!seen.has(s) && s.toLowerCase() !== low && items.length < 12) items.push({ icon: "i-search", t: s, u: "Suggestion", v: s, search: true });
  renderOmni(items);
}
function renderOmni(items) {
  omniItems = items; const pop = $("omniPop"); if (!items.length || document.activeElement !== $("address")) return hideOmni();
  pop.innerHTML = items.map((it, i) => `<div class="omni-item ${i === omniSel ? "on" : ""}" role="option" data-i="${i}"><svg><use href="#${it.icon}"/></svg><span class="t">${esc(it.t)}</span><span class="u">${esc(it.u)}</span></div>`).join("");
  pop.classList.remove("hidden");
}
function wireOmnibox() {
  const a = $("address");
  a.addEventListener("focus", () => { a.select(); $("omnibox").classList.add("focus"); });
  a.addEventListener("blur", () => { $("omnibox").classList.remove("focus"); setTimeout(hideOmni, 150); });
  a.addEventListener("input", () => { omniSel = -1; updateOmni(a.value); });
  a.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!omniItems.length) return; e.preventDefault(); omniSel = (omniSel + (e.key === "ArrowDown" ? 1 : -1) + omniItems.length + 1) % (omniItems.length + 1) - (0); if (omniSel >= omniItems.length) omniSel = -1; renderOmni(omniItems); if (omniSel >= 0) a.value = omniItems[omniSel].search ? omniItems[omniSel].v : omniItems[omniSel].v; return; }
    if (e.key === "Enter") { e.preventDefault(); const it = omniItems[omniSel]; const v = it ? it.v : a.value; if (hooks.extOmnibox?.(a.value)) { hideOmni(); a.blur(); a.value = ""; B.updateIdentity(); return; } hideOmni(); a.blur(); if (e.altKey || e.metaKey && !isMac) B.go(v, { newTab: true }); else B.go(v); return; }
    if (e.key === "Escape") { e.preventDefault(); hideOmni(); a.value = ""; B.updateIdentity(); B.renderActive({ push: false }); a.select(); }
  });
  $("omniPop").addEventListener("mousedown", e => { const el = e.target.closest("[data-i]"); if (!el) return; e.preventDefault(); const it = omniItems[Number(el.dataset.i)]; hideOmni(); a.blur(); B.go(it.v); });
  $("ntpForm").onsubmit = e => { e.preventDefault(); const v = $("ntpInput").value.trim(); if (v) { $("ntpInput").value = ""; B.go(v); } };
  $("heroForm").onsubmit = e => { e.preventDefault(); const v = $("heroInput").value.trim(); B.goRoute(v ? `/browse?q=${encodeURIComponent(v)}` : "/browse"); };
}

function openBookmark(bookmark, newTab = false, background = false) {
  if (!bookmark) return;
  const account = accountDestination(bookmark.url);
  if (account) { window.open(account.url, "_blank", "noopener,noreferrer"); return; }
  if (background) B.newTab({ url: bookmark.url, background: true });
  else B.go(bookmark.url, { newTab });
}

function renderBookmarksBar() {
  const bar = $("bookmarksBar"); if (!settings.showBookmarksBar) { bar.classList.add("hidden"); return; }
  const adminShortcut = !INCOGNITO && B.canOpenAdminPanel();
  const bookmarks = B.state.bookmarks.map((b, i) => ({ b, i })).filter(({ b }) => !/^veyra:\/\/admin(?:[/?#]|$)/i.test(b.url));
  const openAdmin = (newTab, background = false) => {
    if (!B.canOpenAdminPanel()) return;
    if (newTab) B.newTab({ view: "admin", background });
    else B.openInternal("admin");
  };
  bar.classList.remove("hidden");
  bar.classList.toggle("empty", !adminShortcut && !bookmarks.length);
  bar.innerHTML = adminShortcut || bookmarks.length ? `${adminShortcut ? '<button type="button" class="bm" data-admin-bookmark title="Admin panel"><svg aria-hidden="true"><use href="#i-shield"/></svg><span>Admin panel</span></button>' : ""}${bookmarks.map(({ b, i }) => { const li = letterIcon(b.url); return `<button class="bm" data-i="${i}" title="${esc(b.title)}\n${esc(b.url)}"><b style="display:grid;place-items:center;width:14px;height:14px;border-radius:4px;background:${li.color};color:#fff;font-size:9px">${esc(li.letter)}</b><span>${esc(b.title || hostOf(b.url))}</span></button>`; }).join("")}`
    : `<span class="muted" style="font-size:.84em;padding:0 10px">Bookmark pages with ${esc(kbdFor("bookmark"))} and they'll appear here.</span>`;
  bar.onclick = e => {
    if (e.target.closest("[data-admin-bookmark]")) return openAdmin(e.ctrlKey || e.metaKey);
    const b = e.target.closest("[data-i]"); if (b) openBookmark(B.state.bookmarks[Number(b.dataset.i)], e.ctrlKey || e.metaKey);
  };
  bar.onauxclick = e => {
    if (e.button !== 1) return;
    if (e.target.closest("[data-admin-bookmark]")) return openAdmin(true, true);
    const b = e.target.closest("[data-i]"); if (b) openBookmark(B.state.bookmarks[Number(b.dataset.i)], true, true);
  };
  bar.oncontextmenu = e => {
    if (e.target.closest("[data-admin-bookmark]")) {
      e.preventDefault();
      return ctxMenu(e.clientX, e.clientY, [{ label: "Open in new tab", action: () => openAdmin(true) }]);
    }
    const el = e.target.closest("[data-i]"); if (!el) return; e.preventDefault(); const i = Number(el.dataset.i), bm = B.state.bookmarks[i];
    ctxMenu(e.clientX, e.clientY, [
      { label: "Open in new tab", action: () => openBookmark(bm, true) },
      { label: "Edit…", action: async () => { const r = await promptDialog({ title: "Edit bookmark", fields: [{ name: "title", label: "Name", value: bm.title }, { name: "url", label: "URL", value: bm.url }] }); if (r) { bm.title = r.title; bm.url = r.url; B.saveBookmarks(); renderBookmarksBar(); } } },
      { label: "Copy link", action: () => copyText(bm.url) }, "-",
      { label: "Delete", action: () => { B.state.bookmarks.splice(i, 1); B.saveBookmarks(); renderBookmarksBar(); B.updateIdentity(); } }]); };
}
hooks.renderBookmarksBar = renderBookmarksBar;

function menuItem(icon, label, id, action, { kbd = "", badge = "", disabled = false } = {}) { return { icon, label, id, action, kbd: kbd || (id ? kbdFor(id) : ""), badge, disabled }; }
function openMainMenu() {
  const t = B.activeTab(); const m = $("mainMenu"); const onPage = t?.view === "page" && !!t.url;
  const zoom = onPage ? t.zoom : settings.fontScale || 1;
  const items = [
    menuItem("i-tab", "New tab", "newTab", () => B.newTab()),
    menuItem("i-incognito", "New incognito window", "newIncognito", () => openIncognitoWindow()),
    ...(onPage && originalSiteUrl(t.url) ? [menuItem("i-external", "Site not working?", "", () => B.showSiteRecovery(t))] : []),
    ...(INCOGNITO ? [menuItem("i-shield", "Hide incognito screen", "", () => hooks.lockPrivacyCover?.()), menuItem("i-x", "Exit incognito", "", () => exitIncognito())] : []),
    menuItem("i-search", "New Veyra tab", "search", () => B.newTab({ view: "search" }), { kbd: " " }),
    menuItem("i-qr", "Scan QR code", "", () => openQrScanner({ openLink: url => B.go(url), returnFocus: $("menuBtn") })),
    menuItem("i-layers", "Split screen", "", () => B.toggleSplitScreen?.(), { badge: B.state.splitScreen?.active ? "ON" : "" }),
    menuItem("i-grid", "Create tab group…", "", () => B.groupActiveTab()),
    menuItem("i-sliders", "Customization Studio", "", () => B.openInternal("settings", { section: "appearance" })),
    menuItem("i-bolt", settings.gameFocus ? "Turn off Game Focus" : "Turn on Game Focus", "gameFocus", toggleGameFocus, { badge: settings.gameFocus ? "ON" : "" }),
    menuItem("i-keyboard", "Command palette", "commandPalette", () => openCommandPalette()),
    menuItem("i-gauge", "Performance", "performance", () => cmd("performance").run()),
    menuItem("i-calc", "Quick Tools", "quickTools", () => cmd("quickTools").run()),
    "-",
    menuItem("i-history", "History", "history", () => B.openInternal("history")),
    menuItem("i-download", "Downloads", "downloads", () => B.openInternal("downloads")),
    menuItem("i-star", settings.showBookmarksBar ? "Hide bookmarks bar" : "Show bookmarks bar", "bookmarksBar", () => { settings.showBookmarksBar = !settings.showBookmarksBar; saveSettings(); }),
    "zoom",
    menuItem("i-printer", "Print page", "print", () => B.printPage()),
    menuItem("i-download", "Download this page", "", () => B.startDownload(t.url, ""), { disabled: !onPage }),
    menuItem("i-find", "Find in page", "find", () => B.openFind(), { disabled: !onPage || t?.browserMode === "BROWSER_ENGINE" }),
    "-",
    menuItem("i-vpn", "Veyra VPN", "vpn", () => B.openInternal("vpn"), { badge: B.state.vpn.connected ? "ON" : "" }),
    menuItem("i-link", "Sign in with Google in Chromium", "", () => B.showAccountOptions()),
    menuItem("i-puzzle", "Extensions", "", () => B.openInternal("extensions")),
    menuItem("i-puzzle", "Extension actions", "", () => hooks.openExtensionActions?.()),
    menuItem("i-calc", "Open Calculator", "", () => B.openInternal("calculator")),
    menuItem("i-search", "Open Veyra Search", "", () => B.showSearch("")),
    ...(!INCOGNITO ? [menuItem("i-globe", "Cast a Device", "", () => B.openInternal("cast"))] : []),
    menuItem("i-vpn", "Internet Connection", "", () => B.openInternal("internet")),
    "-",
    menuItem("i-inspect", "Inspect element", "picker", () => hooks.dt?.inspect(), { disabled: !onPage }),
    menuItem("i-code", "Developer tools", "devtools", () => hooks.dt?.toggle()),
    menuItem("i-file", "View source resources", "viewSource", () => B.openInternal("resources"), { disabled: !onPage }),
    menuItem("i-link", "View all links", "", () => B.openInternal("links"), { disabled: !onPage }),
    menuItem("i-platform", "Developer platform", "", () => B.openInternal("platform")),
    ...(isAdmin() ? ["-", menuItem("i-terminal", "Console Lab", "", () => B.go("veyra://console-lab", { newTab: true }), { badge: "ADMIN" }), menuItem("i-shield", "Admin panel", "", () => B.openInternal("admin"), { badge: "ADMIN" }), menuItem("i-terminal", "Open #console", "", () => B.openInternal("console"), { badge: "ADMIN" }), menuItem("i-gauge", "Open /dev", "", () => B.openInternal("dev"), { badge: "ADMIN" })] : []),
    "-",
    menuItem("i-settings", "Settings", "settings", () => B.openInternal("settings")),
    menuItem("i-user", auth.user ? "Sign out" : "Sign in", "", () => auth.user ? signOut() : openAuth("login")),
    menuItem("i-home", "Veyra homepage", "", () => B.goRoute("/"))
  ];
  m.innerHTML = (auth.user ? `<div class="menu-head"><span class="avatar signed">${esc(initials())}</span><div><b>${esc(auth.user.name || "Veyra user")}</b><span>${esc(auth.user.email)}${isAdmin() ? " · admin" : ""}</span></div></div><div class="menu-sep"></div>` : "")
    + items.map((it, i) => it === "-" ? `<div class="menu-sep"></div>` : it === "zoom" ? `<div class="menu-zoom"><span class="lbl">${onPage ? "Zoom" : "Interface size"}</span><button data-z="-1" title="Zoom out (${esc(kbdFor("zoomOut"))})">−</button><output>${Math.round(zoom * 100)}%</output><button data-z="1" title="Zoom in (${esc(kbdFor("zoomIn"))})">+</button><button data-z="0" title="Reset (${esc(kbdFor("zoomReset"))})">⟲</button></div>`
      : `<button class="menu-item" role="menuitem" data-i="${i}" ${it.disabled ? "disabled" : ""}><svg><use href="#${it.icon}"/></svg><span class="lbl">${esc(it.label)}</span>${it.badge ? `<span class="badge">${esc(it.badge)}</span>` : ""}${it.kbd.trim() ? `<kbd>${esc(it.kbd)}</kbd>` : ""}</button>`).join("");
  m.onclick = e => {
    const z = e.target.closest("[data-z]"); if (z) { B.zoomStep(Number(z.dataset.z)); const t2 = B.activeTab(); m.querySelector("output").textContent = Math.round((t2?.view === "page" && t2.url ? t2.zoom : settings.fontScale || 1) * 100) + "%"; return; }
    const b = e.target.closest("[data-i]"); if (!b) return; closeFloating(); items[Number(b.dataset.i)].action();
  };
  openFloating(m, $("menuBtn"));
  m.querySelector(".menu-item")?.focus();
}
function menuKeys(e) {
  const m = e.currentTarget; const btns = [...m.querySelectorAll(".menu-item:not(:disabled)")]; const i = btns.indexOf(document.activeElement);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); btns[(i + (e.key === "ArrowDown" ? 1 : -1) + btns.length) % btns.length]?.focus(); }
}

// The sentence under the Engine row: which engine submits a sign-in form. Kept
// next to the label so a panel that corrects its engine also corrects this.
function signInNote(relayLane) {
  return relayLane
    ? "Sign-in pages stay on your Veyra Relay: the form is submitted from your computer, never through Veyra's engine."
    : "Sign-in pages open in secure Chromium. Veyra does not submit sign-in forms through Fast Proxy; if Chromium is unavailable, sign-in is blocked until the Browser Lane is available.";
}

// The Engine row: a pill so a relay names itself in green instead of blending
// into the value column like another kind of proxy.
function engineMarkup(engine) {
  return `<span class="pill ${engine.tone || ""}">${esc(engine.label)}</span>${engine.note ? ` <span class="muted small">${esc(engine.note)}</span>` : ""}`;
}

function pop(html, anchor, wire) { const p = $("popover"); p.innerHTML = html; openFloating(p, anchor, { align: anchor.getBoundingClientRect().left < innerWidth / 2 ? "left" : "right" }); wire?.(p); }

async function openSiteInfo() {
  const t = B.activeTab(); const anchor = $("siteChip");
  if (!(t?.view === "page" && t.url)) { pop(`<h4>${esc(B.INTERNAL[t?.view]?.title || "New tab")}</h4><p class="pop-sub">This is a built-in Veyra page. Nothing on it is sent to other sites.</p>`, anchor); return; }
  if (t.localPage) {
    const note = t.localPage === "youtube" ? "The official YouTube player connects directly, outside Veyra’s proxy and VPN."
      : t.localPage === "tiktok" ? "The TikTok panel is local. If you choose to connect to TikTok, it connects directly outside Veyra’s proxy and VPN."
      : "The launch panel is local. Opening now.gg starts a separate browser tab outside Veyra’s proxy and VPN.";
    pop(`<h4>${esc(hostOf(t.url))}</h4><p class="pop-sub">${note}</p><button class="btn ghost sm" id="popDirect">Site options</button>`, anchor, p => {
      p.querySelector("#popDirect").onclick = () => { closeFloating(); B.showSiteRecovery(t); };
    });
    return;
  }
  const host = hostOf(t.url); const s = B.state.session; const secure = /^https:/.test(t.url);
  // Name the engine that actually carried this page. A connected relay fetches
  // every document on the session, so calling that tab "Fast proxy" was wrong
  // and made it look as if the relay had been ignored.
  const engine = B.engineForTab?.(t) || { label: "Fast proxy", tone: "", note: "" };
  const relayLane = engine.label === "Veyra Relay";
  pop(`<h4>${esc(host)}</h4><p class="pop-sub">${secure ? "Connection between Veyra and this site is encrypted." : "This site doesn't use HTTPS. Don't enter passwords."}</p>
    <dl class="kv"><dt>Engine</dt><dd id="popEngine">${engineMarkup(engine)}</dd><dt>Session</dt><dd>${s ? `${esc(s.id.slice(0, 8))} · ${fmtClock(B.sessionRemaining())} left` : "none"}</dd><dt>VPN</dt><dd>${B.state.vpn.connected ? esc(B.state.vpn.profile?.name || "connected") : "off"}</dd><dt>Cookies</dt><dd id="popCookies">…</dd></dl>
    <div class="s-card" style="margin-top:12px"><div class="s-row" style="padding:10px 12px;min-height:0"><div class="s-label"><b>Block trackers</b><span>For this session</span></div><div class="s-ctl"><input type="checkbox" class="switch" id="popTrackers" ${settings.blockTrackers ? "checked" : ""}></div></div></div>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">${relayLane ? `<button class="btn ghost sm" id="popRelayView">Open relay overview</button>` : ""}${B.relayCanPress?.() ? `<button class="btn ghost sm" id="popPress">Press on my computer</button>` : ""}<button class="btn ghost sm" id="popClear">Clear cookies</button>${originalSiteUrl(t.url) ? `<button class="btn ghost sm" id="popDirect">Site options</button>` : ""}<button class="btn ghost sm" id="popCopy">Copy URL</button></div>
    <p class="pop-sub" id="popSigninNote" style="margin-top:10px">${signInNote(relayLane)}${B.relayCanPress?.() ? " Buttons that do nothing here (a consent wall, a sign-up form) can be pressed on your own computer: choose Press on my computer, then click the button." : ""}</p>`, anchor, p => {
    p.querySelector("#popTrackers").onchange = async e => { settings.blockTrackers = e.target.checked; saveSettings(); try { await hooks.updateSessionPreferences?.(); hooks.applyExtensionsToTab?.(t); toast(e.target.checked ? "Trackers blocked. Reload to apply" : "Tracker blocking off", { action: () => B.reload(), actionLabel: "Reload" }); } catch (err) { e.target.checked = !e.target.checked; settings.blockTrackers = e.target.checked; saveSettings(); toast(`Couldn't change tracker blocking: ${err.message}`, { kind: "err" }); } };
    p.querySelector("#popRelayView")?.addEventListener("click", () => { closeFloating(); B.openRelayView?.(); });
    p.querySelector("#popPress")?.addEventListener("click", () => { closeFloating(); B.armRelayPress?.(t); });
    p.querySelector("#popClear").onclick = async () => { if (!s) return; try { const first = await api(`/api/session/${s.id}/cookies?domain=${encodeURIComponent(host.replace(/^www\./, ""))}`, { method: "DELETE" }); const second = host === host.replace(/^www\./, "") ? { deleted: 0 } : await api(`/api/session/${s.id}/cookies?domain=${encodeURIComponent(host)}`, { method: "DELETE" }); toast(`Cleared ${(first?.deleted || 0) + (second?.deleted || 0)} cookies`); closeFloating(); } catch (err) { toast(`Couldn't clear cookies: ${err.message}`, { kind: "err" }); } };
    p.querySelector("#popDirect")?.addEventListener("click", () => { closeFloating(); B.showSiteRecovery(t); });
    p.querySelector("#popCopy").onclick = () => { copyText(t.url); closeFloating(); };
    // The relay status is one round trip that the panel refuses to wait for. It
    // opens at once, and replaces "Checking relay…" with the real answer.
    if (engine.pending) {
      const refresh = () => {
        if (!p.isConnected) return;
        const now = B.engineForTab?.(t) || engine;
        const el = p.querySelector("#popEngine");
        if (el) el.innerHTML = engineMarkup(now);
        // The sign-in sentence follows the same answer: it said Chromium while
        // the relay was unknown, and has to say the relay once it turns out to
        // be carrying this page.
        const note = p.querySelector("#popSigninNote");
        if (note) note.textContent = signInNote(now.label === "Veyra Relay");
      };
      // Wait for the real answer rather than the short budget a navigation uses;
      // a timer repeats the check once in case that call was already in flight.
      void Promise.resolve(B.primeRelayHealth?.(0)).then(refresh).catch(() => {});
      setTimeout(refresh, 4000);
    }
    if (s) api(`/api/session/${s.id}/cookies?host=${encodeURIComponent(host)}`).then(r => { const el = p.querySelector("#popCookies"); if (el) el.textContent = `${r.cookies.length} in use`; }).catch(() => { const el = p.querySelector("#popCookies"); if (el) el.textContent = "—"; });
    else p.querySelector("#popCookies").textContent = "0";
  });
}
function openSessionPop() {
  const s = B.state.session; const limit = s?.limitMs || B.state.serverLimitMs;
  pop(`<h4>${s ? "Session running" : "No active session"}</h4><p class="pop-sub">${limit ? `Sessions last ${fmtClock(limit)}. At 0:00 the server deletes cookies, tabs, Chromium context and the VPN tunnel.` : "Sessions on this server don't have a time limit."}</p>
    ${s ? `<dl class="kv"><dt>ID</dt><dd class="mono">${esc(s.id.slice(0, 12))}…</dd><dt>Time left</dt><dd id="popLeft">${fmtClock(B.sessionRemaining())}</dd><dt>Tabs open</dt><dd>${B.state.tabs.filter(t => t.view === "page").length}</dd><dt>VPN</dt><dd>${B.state.vpn.connected ? esc(B.state.vpn.profile?.name || "on") : "off"}</dd></dl>` : ""}
    <div style="display:flex;gap:8px;margin-top:12px">${s ? `<button class="btn danger sm" id="popEnd">End and delete now</button>` : `<button class="btn primary sm" id="popStart">Start a session</button>`}${s ? `<button class="btn ghost sm" id="popRenew">Watch ad to extend</button>` : ""}<button class="btn ghost sm" data-go="/settings/sessions">Session settings</button></div>`, $("sessionPill"), p => {
    p.querySelector("#popEnd")?.addEventListener("click", () => { closeFloating(); B.endSession("manual"); });
    p.querySelector("#popRenew")?.addEventListener("click", () => { closeFloating(); hooks.openRenewFlow?.(); });
    p.querySelector("#popStart")?.addEventListener("click", async () => { closeFloating(); try { await B.ensureSession(); toast("Session started"); } catch (e) { toast(e.message, { kind: "err" }); } });
    const iv = setInterval(() => { const el = p.querySelector("#popLeft"); if (!el || p.classList.contains("hidden")) return clearInterval(iv); el.textContent = fmtClock(B.sessionRemaining()); }, 500);
    p.querySelector("[data-go]")?.addEventListener("click", closeFloating);
  });
}
async function openVpnPop() {
  pop(`<div id="vpnPopoverContent"><h4>Veyra VPN</h4><p class="pop-sub">Loading exits…</p></div>`, $("vpnBtn"));
  const outer = $("popover"), p = $("vpnPopoverContent");
  const render = v => {
  if (!p.isConnected || outer.classList.contains("hidden")) return;
  const st = v.status;
  const profiles = st?.profiles || [];
  p.innerHTML = `<h4>Veyra VPN${v.sessionError ? "" : v.connected ? " · On" : " · Off"}</h4><p class="pop-sub">${!st || v.error ? esc(v.error || "Unavailable") : v.connected ? `Using ${esc(v.profile?.name || "")}${v.profile?.region ? ` (${esc(v.profile.region)})` : ""}` : st.enabled === false ? "VPN is disabled on this server." : v.sessionError ? esc(v.sessionError) : profiles.length ? "Pick an exit for this session." : "No exits configured on the server."}</p>
    <div class="vpn-list">${profiles.slice(0, 6).map(x => `<div class="ext-pop-row"><span class="pill ${x.health?.healthy === false ? "err" : x.health?.healthy ? "ok" : ""}">${esc(x.protocol || x.type || "")}</span><div class="n"><b>${esc(x.name)}</b><small>${esc(x.region || x.country || "")}${x.health?.latencyMs ? ` · ${x.health.latencyMs} ms` : ""}</small></div>${v.profile?.id === x.id ? `<button class="btn ghost sm" data-off>Disconnect</button>` : `<button class="btn ghost sm" data-c="${esc(x.id)}" ${st.enabled !== false && x.health?.healthy !== false ? "" : "disabled"}>Connect</button>`}</div>`).join("")}</div>
    <div style="margin-top:10px"><button class="btn ghost sm block" data-go="/vpn">Open VPN page</button></div>`;
  p.onclick = async e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.go) { closeFloating(); return; } b.disabled = true; try { if (b.dataset.c) await B.connectVpn(b.dataset.c); else if ("off" in b.dataset) await B.disconnectVpn(); closeFloating(); } catch (err) { toast(err.message, { kind: "err" }); b.disabled = false; } };
  };
  render(await B.refreshVpnStatus(render));
}
function openProfilePop() {
  if (INCOGNITO) {
    pop(`<h4>You're incognito</h4><p class="pop-sub">Veyra doesn’t keep a browsing history or cache pages for this session. Device Cast is off. The screen hides when this window loses focus.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary sm" id="ppHideIncog">Hide screen</button><button class="btn ghost sm" id="ppExitIncog">Exit incognito</button></div>`, $("profileBtn"), p => { p.querySelector("#ppHideIncog").onclick = () => { closeFloating(); hooks.lockPrivacyCover?.(); }; p.querySelector("#ppExitIncog").onclick = () => { closeFloating(); exitIncognito(); }; });
    return;
  }
  if (!auth.user) {
  pop(`<h4>You're browsing as a guest</h4><p class="pop-sub">This guest profile keeps its settings, bookmarks, history and tabs on this browser. Sign in to sync them across devices.</p><div style="display:flex;gap:8px"><button class="btn primary sm" id="ppIn">Sign in</button><button class="btn ghost sm" id="ppUp">Create account</button></div>`, $("profileBtn"), p => { p.querySelector("#ppIn").onclick = () => { closeFloating(); openAuth("login"); }; p.querySelector("#ppUp").onclick = () => { closeFloating(); openAuth("signup"); }; });
    return;
  }
  pop(`<div class="menu-head" style="padding:0 0 10px"><span class="avatar signed">${esc(initials())}</span><div><b>${esc(auth.user.name || "Veyra user")}</b><span>${esc(auth.user.email)}${isAdmin() ? " · admin" : ""}</span></div></div>
    <p class="pop-sub">Sync is on. ${hooks.lastSync ? `Last synced ${esc(timeAgo(hooks.lastSync))}.` : ""}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost sm" id="ppSync">Sync now</button><button class="btn ghost sm" data-go="/settings/account">Manage account</button><button class="btn ghost sm" id="ppOut">Sign out</button></div>`, $("profileBtn"), p => {
    p.querySelector("#ppSync").onclick = async () => { try { await pushSync(); toast("Synced"); closeFloating(); } catch (e) { toast(`Sync failed: ${e.message}`, { kind: "err" }); } };
    p.querySelector("#ppOut").onclick = () => { closeFloating(); signOut(); };
    p.querySelector("[data-go]").addEventListener("click", closeFloating);
  });
}
hooks.openVpnPopover = openVpnPop; hooks.openSessionPopover = openSessionPop;

export async function openClearData() {
  const dlg = $("promptDialog"); $("promptTitle").textContent = "Clear browsing data"; $("promptOk").textContent = "Clear data";
  $("promptFields").innerHTML = `<label class="field"><span>Time range</span><select class="input" name="range"><option value="3600000">Last hour</option><option value="86400000">Last 24 hours</option><option value="604800000">Last 7 days</option><option value="0" selected>All time</option></select></label>
    <label class="switch-row" style="justify-content:space-between;margin:10px 0"><span>Browsing history</span><input type="checkbox" class="switch" name="history" checked></label>
    <label class="switch-row" style="justify-content:space-between;margin:10px 0"><span>Download list</span><input type="checkbox" class="switch" name="downloads"></label>
    <label class="switch-row" style="justify-content:space-between;margin:10px 0"><span>Cookies in the current session</span><input type="checkbox" class="switch" name="cookies" checked></label>
    <label class="switch-row" style="justify-content:space-between;margin:10px 0"><span>Renderer capability decisions</span><input type="checkbox" class="switch" name="cache" checked></label>`;
  dlg.returnValue = ""; dlg.showModal();
  dlg.addEventListener("close", function done() { dlg.removeEventListener("close", done); if (dlg.returnValue !== "ok") return; const f = n => dlg.querySelector(`[name=${n}]`);
    B.clearBrowsingData({ history: f("history").checked, downloads: f("downloads").checked, cookies: f("cookies").checked, cache: f("cache").checked, since: Number(f("range").value) }); toast("Browsing data cleared"); });
}
hooks.openClearData = openClearData;

export function initUI(b) {
  B = b;
  applyTheme(); hooks.onSettingsChanged = () => {
    if (B.syncSearchPrivacy()) { omniSeq++; hideOmni(); }
    applyTheme(); B.syncBackgroundDiagnostics(); B.syncAdminAccess(); renderBookmarksBar();
  };
  hooks.playStudioSound = playStudioSound;
  for (const id of ["studioBtn", "ntpStudioBtn"]) $(id).onclick = () => B.openInternal("settings", { section: "appearance" });
  $("ntpVelocityBtn").onclick = () => openCommandPalette();
  document.addEventListener("keydown", onKeyDown, true);
  wireOmnibox();
  $("menuBtn").onclick = () => $("mainMenu").classList.contains("hidden") ? openMainMenu() : closeFloating();
  $("menuBtn").dataset.floatingAnchor = "";
  $("mainMenu").addEventListener("keydown", menuKeys);
  $("siteChip").onclick = openSiteInfo; $("profileBtn").onclick = openProfilePop;
  $("authForm").addEventListener("submit", submitAuth);
  $("authForm").querySelector('button[value="cancel"]').onclick = () => $("authDialog").close();
  $("authDialog").addEventListener("cancel", e => { if (authPending) e.preventDefault(); });
  qsa("#authForm .seg button").forEach(b => b.onclick = () => openAuth(b.dataset.mode));
  document.addEventListener("click", e => { const a = e.target.closest("[data-auth]"); if (a) { e.preventDefault(); openAuth(a.dataset.auth); } const x = e.target.closest("[data-explore]"); if (x) B.goRoute(`/browse?url=${encodeURIComponent(x.dataset.explore)}`); });
  const updateNtpClock = () => {
    if (document.hidden || B.activeTab()?.view !== "newtab" || !settings.ntpClock) return;
    const clock = $("ntpClock"), text = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (clock.textContent !== text) clock.textContent = text;
  };
  setInterval(updateNtpClock, 10000);
  document.addEventListener("visibilitychange", updateNtpClock);
  window.addEventListener("beforeunload", e => { if (settings.warnBeforeClose && B.state.tabs.filter(t => t.view === "page").length > 1) { e.preventDefault(); e.returnValue = ""; } });
  if (INCOGNITO) { document.body.classList.add("incognito"); document.title = "Incognito — Veyra"; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#1a1622"); }
  initPrivacyCover();
  initExtensions(B); initSettings(B);
  onAuthChanged(); verifyAuth().then(verified => verified && pullSync());
  addLog("debug", `UI ready (${COMMANDS.length} commands)`);
}
export { B as browser };
