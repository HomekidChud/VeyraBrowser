import { $, qsa, esc, api, rawFetch, API, APP_BASE, VERSION, hooks, settings, save, saveSettings, resetSettings, SEARCH_ENGINES, auth, setAuth, isAdmin, isMac, toast, confirmDialog, promptDialog, fmtClock, fmtBytes, copyText, debounce, getNeuralStats, CHROMIUM_TRY_DISABLED } from "./core.js?v=8.56.2-fast-stop";
import { openAuth, signOut, pushSync, COMMANDS, cmd, keysFor, prettyCombo, comboFromEvent } from "./ui.js?v=8.48.2-challenge";
import { changeStudioAppearance, studioMarkup, wireStudio } from "./studio.js?v=5";
import { performanceMarkup } from "./velocity.js?v=2";
import { STREAM_PRESETS, streamPreset, measureVeyraConnection } from "./remote-frames.js?v=1";
import { settingsPins, settingSearchTerms, settingTextMatches } from "./settings-model.js?v=1";
import { relayCommand, maskRelaySecret, relayStatusText, relayLifetimeText, RELAY_SCRIPT_URL, RELAY_WINDOWS_URL, RELAY_APP_PORTABLE_URL, RELAY_APP_MAC_ARM_URL, RELAY_APP_MAC_INTEL_URL, RELAY_APP_ANDROID_URL, RELAY_APP_MAC_INSTALL_COMMAND, veyraChromiumLink, launchVeyraChromium } from "./relay-command.js?v=7";
import { BINDING_KEY_GROUPS, assignableBinding, buildShortcutBinding, shortcutClashes, storeShortcutKeys } from "./shortcuts-model.js?v=2";
import { GUIDES } from "./settings-guides.js?v=2";
import { SEARCH_PRIVACY, searchPrivacy } from "./search-privacy.js?v=1";
import { normalizeApiUrl, probeApiEndpoint } from "./api-endpoints.js?v=8.48.2-challenge";

let B;
const SECTIONS = [
  { id: "account", label: "You and Veyra", desc: "Sign-in, sync and account security", icon: "i-user" },
  { id: "appearance", label: "Appearance", desc: "Customization Studio: themes, wallpaper, layout and sound", icon: "i-sliders" },
  { id: "search", label: "Search engine", desc: "Default search engine and web results", icon: "i-search" },
  { id: "startup", label: "On startup", desc: "What opens when Veyra starts", icon: "i-home" },
  { id: "newtab", label: "New tab page", desc: "Shortcuts, recent sites and clock", icon: "i-tab" },
  { id: "privacy", label: "Privacy and security", desc: "Tracker blocking, incognito and clearing data", icon: "i-shield" },
  { id: "sessions", label: "Sessions", desc: "Session timer, warnings and auto-restart", icon: "i-timer" },
  { id: "downloads", label: "Downloads and history", desc: "Download and history limits", icon: "i-download" },
  { id: "accessibility", label: "Accessibility", desc: "Motion, focus rings and link styles", icon: "i-zoom" },
  { id: "performance", label: "Performance", desc: "Boost, stream quality, connection timing and tab parking", icon: "i-gauge" },
  { id: "shortcuts", label: "Keyboard shortcuts", desc: "View and rebind keyboard shortcuts", icon: "i-keyboard" },
  { id: "guides", label: "Video guides", desc: "Short tutorials for Settings, shortcuts and performance", icon: "i-info" },
  { id: "perplexity", label: "Perplexity pet", desc: "Connect Perplexity to this Veyra session", icon: "i-sparkle" },
  { id: "extensions", label: "Extensions", desc: "Installed and published extensions", icon: "i-puzzle" },
  { id: "vpn", label: "Veyra VPN", desc: "Exit locations and auto-connect", icon: "i-vpn" },
  { id: "system", label: "System and engine", desc: "Page engine, Chromium and timeouts", icon: "i-bolt" },
  { id: "neural", label: "Neural crawler", desc: "Trainable AI crawler and search optimisation", icon: "i-bolt" },
  { id: "developer", label: "Developer", desc: "DevTools, logging and diagnostics", icon: "i-code" },
  { id: "admin", label: "Server config", desc: "Server plan and runtime config", icon: "i-layers", admin: true },
  { id: "reset", label: "Reset settings", desc: "Restore default settings", icon: "i-reload" },
  { id: "about", label: "About Veyra", desc: "Version, server health and backend", icon: "i-info" }
];
const SECTION_GROUPS = [
  ["Personalization", ["account", "appearance", "startup", "newtab", "accessibility"]],
  ["Search and privacy", ["search", "privacy", "sessions", "downloads"]],
  ["Veyra features", ["performance", "shortcuts", "perplexity", "extensions", "vpn", "system", "neural", "guides"]],
  ["Advanced", ["developer", "admin", "reset", "about"]]
];

const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const row = (label, desc, ctl, extra = "") => `<div class="s-row" ${extra}><div class="s-label"><b>${esc(label)}</b>${desc ? `<span>${esc(desc)}</span>` : ""}</div><div class="s-ctl">${ctl}</div></div>`;
const toggle = (key, label, desc) => row(label, desc, `<input type="checkbox" class="switch" data-set="${key}" ${settings[key] ? "checked" : ""} aria-label="${esc(label)}">`);
const select = (key, label, desc, opts, value = settings[key]) => row(label, desc, `<select class="input" data-set="${key}" aria-label="${esc(label)}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(value) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`);
const number = (key, label, desc, min, max, step = 1) => row(label, desc, `<input type="number" class="input" style="min-width:120px;width:120px" data-set="${key}" data-num min="${min}" max="${max}" step="${step}" value="${esc(settings[key])}" aria-label="${esc(label)}">`);
const text = (key, label, desc, ph = "", type = "text", value = settings[key]) => row(label, desc, `<input type="${type}" class="input" data-set="${key}" placeholder="${esc(ph)}" value="${esc(value || "")}" aria-label="${esc(label)}" autocomplete="off">`);
const button = (label, desc, act, btnLabel, cls = "btn") => row(label, desc, `<button class="${cls}" data-act="${act}">${esc(btnLabel)}</button>`);
const radios = (key, opts) => `<div class="radio-list">${opts.map(([v, l, s]) => `<label class="radio-row"><input type="radio" name="r-${key}" data-set="${key}" value="${esc(v)}" ${String(settings[key]) === String(v) ? "checked" : ""}><span>${esc(l)}${s ? `<small>${esc(s)}</small>` : ""}</span></label>`).join("")}</div>`;
const section = (id, title, desc, body) => `<section class="s-section" id="s-${id}" data-section="${id}"><h2>${esc(title)}</h2>${desc ? `<p class="muted">${esc(desc)}</p>` : ""}<div class="s-card">${body}</div></section>`;

function accountSection() {
  if (!auth.user) return section("account", "You and Veyra", "Guest settings, bookmarks, history and tabs stay on this browser. Sign in to sync them across devices.",
    row("Not signed in", "You are browsing as a guest. Everything stays in this browser.", `<button class="btn" data-act="signin">Sign in</button><button class="btn primary" data-act="signup">Create account</button>`)
    );
  const u = auth.user;
  return section("account", "You and Veyra", "", `
    <div class="about-card"><div class="avatar" style="width:52px;height:52px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);font:800 1.3rem var(--font-display)">${esc((u.name || u.email || "?")[0].toUpperCase())}</div><div><h3>${esc(u.name || "Veyra user")}</h3><div class="muted">${esc(u.email)}${isAdmin() ? " · Administrator" : ""}</div></div></div>
    ${row("Display name", "Shown on your profile and new tab page.", `<input class="input" id="accName" value="${esc(u.name || "")}" maxlength="60" aria-label="Display name"><button class="btn" data-act="saveName">Save</button>`)}
    ${button("Password", "Changing it signs out your other devices.", "changePassword", "Change password")}
    ${button("Sync now", "Pushes settings, bookmarks, extensions and notes to your account.", "syncNow", "Sync")}
    ${button("Sign out", "Your local data stays in this browser. Use the next option on a shared device.", "signOut", "Sign out")}
    ${button("Sign out and remove local account data", "Removes synced bookmarks, notes, extensions and shortcut tiles from this device.", "signOutLocal", "Sign out and remove data", "btn danger")}
    ${button("Sign out everywhere", "Revokes every token issued for this account.", "signOutAll", "Sign out everywhere")}
    ${button("Delete account", "Permanently removes your account and synced data.", "deleteAccount", "Delete account", "btn danger")}`);
}
const appearanceSection = () => studioMarkup({ row, toggle, select, number }, !!$("settingsSearch").value.trim());
function searchSection() {
  settings.searchPrivacy = searchPrivacy(settings.searchPrivacy);
  return section("search", "Search engine", "Used when you type something that isn't a URL in the address bar.", `
    ${radios("searchEngine", Object.entries(SEARCH_ENGINES).map(([k, e]) => [k, e.name, k === "veyra" ? "Built-in results through the Veyra crawler" : k === "relay" ? "Searches down the Veyra Relay running on your computer, so engines see your connection" : k === "custom" ? "Use your own URL with %s for the query" : ""]))}
    ${settings.searchEngine === "custom" ? text("customSearch", "Custom search URL", "Use %s where the query goes.", "https://example.com/search?q=%s") : ""}
    ${toggle("suggestions", "Show search and site suggestions", "Suggestions come from your history, bookmarks and tabs.")}
    <fieldset class="search-privacy-settings"><legend>Search privacy</legend>
      <p class="small muted">Applies to built-in search on this device. This is a content filter, not incognito or a browsing-site block.</p>
      ${radios("searchPrivacy", Object.entries(SEARCH_PRIVACY).map(([value, [label, desc]]) => [value, label, desc]))}
    </fieldset>`);
}
function startupSection() {
  return section("startup", "On startup", "", `
    ${radios("startup", [["newtab", "Open the New tab page"], ["continue", "Continue where you left off", "Reopens your last tabs (a new session is created)"], ["url", "Open a specific page"]])}
    ${settings.startup === "url" ? text("startupUrl", "Startup page", "", "https://example.com") : ""}
    ${text("homepage", "Home button page", "Leave empty to use the New tab page.", "https://example.com")}`);
}
function newtabSection() {
  return section("newtab", "New tab page", "", `
    ${toggle("ntpShortcuts", "Shortcut tiles", "Pinned sites you can edit on the New tab page.")}
    ${toggle("ntpRecent", "Recent sites", "Shows recently visited pages.")}
    ${toggle("ntpClock", "Clock and greeting", "")}
    ${button("Reset shortcut tiles", "Restores the default tiles.", "resetTiles", "Reset")}`);
}
function privacySection() {
  return section("privacy", "Privacy and security", "", `
    ${button("Clear browsing data", "History, downloads, cookies and engine cache.", "clearData", "Clear data")}
    ${button("Incognito window", "Hide the screen from the browser menu or by switching away. Device Cast is disabled. The web app can’t block external cameras or OS-level capture.", "incognito", "Open incognito window")}
    ${row("Session cache", "Signed-in, non-incognito sessions may keep eligible responses in server memory until the session ends. Guest and incognito sessions skip the cache.", `<span class="chip">Session-scoped</span>`)}
    ${row("Global cache", "Only eligible public static files may be shared. MongoDB is optional and is not used to save temporary session cookies or page snapshots.", `<span class="chip">Public assets</span>`)}
    ${toggle("challengeHandoff", "Hand security checks to real Chromium", "When a site shows a Cloudflare or captcha check, reopen it in Chromium so you can complete it yourself. Veyra never solves checks for you.")}
    ${toggle("blockTrackers", "Block trackers", "The server refuses requests to known ad and tracking hosts.")}
    ${toggle("doNotTrack", "Send a Do Not Track request", "Sends the preference to the active session. Veyra warns if the server does not acknowledge support.")}
    ${toggle("clearHistoryOnSessionEnd", "Clear local history when a session ends", "Server session cookies are always deleted when the session closes.")}
    ${toggle("warnBeforeClose", "Warn before closing with several tabs open", "")}`);
}
function sessionsSection() {
  const lim = B.state.serverLimitMs || B.state.session?.limitMs || 0;
  const s = B.state.session; const left = s ? Math.max(0, s.expiresAt - Date.now()) : 0;
  return section("sessions", "Sessions", "Each browsing session has a time limit so server resources are freed quickly.", `
    ${row("Session time limit", lim ? `Set by the server: sessions end after ${fmtClock(lim)} and are deleted.` : "The server did not report a limit.", `<span class="chip">${lim ? fmtClock(lim) : "—"}</span>`)}
    ${row("Current session", s ? `ID ${esc(s.id.slice(0, 8))}… · started ${new Date(s.startedAt).toLocaleTimeString()}` : "No active session. One starts when you open a page.", `<span class="chip" id="setSessLeft">${s ? Number.isFinite(left) ? fmtClock(left) + " left" : "No time limit" : "Idle"}</span>${s ? `<button class="btn danger" data-act="endSession">End session now</button>` : ""}`)}
    ${toggle("sessionWarnings", "Warn before a session ends", "Shows a warning 30 and 10 seconds before the limit.")}
    ${toggle("autoRestartSession", "Start a new session automatically", "When a session ends, reopen its tabs in a fresh session. Incognito tabs aren’t restored.")}
    ${row("Sessions and tabs", "Every tab keeps its own session. Reloading a tab reuses that tab’s session, and a second tab starts its own instead of offering to take over a session that is already open elsewhere. A session is only offered for reopening when the tab that started it has gone and nothing else is using it.", `<span class="chip">Per tab</span>`)}
    ${select("signinLane", "Sign-in pages", "Relay when connected sends the sign-in page through the relay on your own computer and is the default. Secure Chromium keeps sign-in inside the hosted Browser Lane and is still required whenever no relay is connected. Fast proxy only never waits for Chromium.", [["relay", "Relay when connected (recommended)"], ["browser", "Secure Chromium lane"], ["proxy", "Fast proxy only"]])}
    ${toggle("clearHistoryOnSessionEnd", "Clear local history when a session ends", "Server session cookies are always deleted when the session closes.")}`);
}
function downloadsSection() {
  return section("downloads", "Downloads and history", "", `
    ${toggle("downloadsOpenOnStart", "Show a notice when a download starts", "")}
    ${number("downloadsMax", "Downloads kept in the list", "", 10, 2000, 10)}
    ${number("historyMax", "History entries kept", "", 50, 10000, 50)}
    ${row("Downloads", `${B.state.downloads.length} items`, `<button class="btn" data-act="openDownloads">Open downloads</button>`)}
    ${row("History", `${B.state.history.length} entries`, `<button class="btn" data-act="openHistory">Open history</button>`)}`);
}
function a11ySection() {
  return section("accessibility", "Accessibility", "", `
    ${toggle("reduceMotion", "Reduce motion", "Turns off interface animations.")}
    ${toggle("focusRings", "Always show focus rings", "Makes keyboard focus visible everywhere.")}
    ${toggle("linkUnderline", "Underline links", "In Veyra pages.")}`);
}
const shortcutGroups = () => [...new Set(COMMANDS.map(c => c.group))];
const keyBadge = key => `<kbd>${esc(prettyCombo(key))}</kbd>`;
function shortcutRow(c) {
  const keys = keysFor(c.id), custom = Array.isArray(settings.shortcuts?.[c.id]);
  const status = custom ? keys.length ? "Custom" : "Disabled" : keys.length ? "" : "Not assigned";
  const label = `${c.label} ${c.group} ${c.keywords || ""} ${keys.map(prettyCombo).join(" ")} ${status}`.toLowerCase();
  return `<li class="s-row shortcut-row" data-shortcut-row="${c.id}" data-label="${esc(label)}"><div class="s-label"><b>${esc(c.label)}</b>${status ? `<span>${status}</span>` : ""}</div>
    <div class="shortcut-row-actions"><span class="shortcut-keys">${keys.map(keyBadge).join("")}</span><button type="button" class="btn ghost sm" data-rebind="${c.id}" aria-label="Edit ${esc(c.label)}">Edit</button></div></li>`;
}
function shortcutsSection() {
  const groups = shortcutGroups();
  return `<section class="s-section shortcuts-panel" id="s-shortcuts" data-section="shortcuts"><h2>Keyboard shortcuts</h2>
    <p class="muted">Set up to three key combinations per command, or leave a command unbound. You can edit by touch. To use a shortcut, connect a keyboard; system shortcuts and embedded players can take priority.</p>
    <div class="shortcut-toolbar"><input type="search" class="input" data-shortcut-filter aria-label="Find a command" placeholder="Find a command…">
    <select class="input" data-shortcut-category aria-label="Command category"><option value="">All categories</option>${groups.map(g => `<option>${esc(g)}</option>`).join("")}</select>
    <button type="button" class="btn ghost sm" data-act="resetShortcuts">Restore all defaults</button></div>
    <p class="shortcut-count muted" data-shortcut-count role="status">${COMMANDS.length} commands</p>
    <div class="shortcut-groups">${groups.map(g => `<section data-shortcut-group="${esc(g)}"><h3>${esc(g)}</h3><ul class="s-card">${COMMANDS.filter(c => c.group === g).map(shortcutRow).join("")}</ul></section>`).join("")}</div>
    </section>`;
}
function guidesSection() {
  return `<section class="s-section" id="s-guides" data-section="guides"><h2>Video guides</h2><p class="muted">Short, silent motion-graphics tutorials. Videos load only when you choose one.</p><div class="guide-list">${GUIDES.map((g, i) => `<article class="guide-card s-row" data-label="${esc(`${g.title} ${g.description}`)}"><div class="guide-meta"><span>Guide ${String(i + 1).padStart(2, "0")}</span><span>${g.time}</span></div><h3>${esc(g.title)}</h3><p>${esc(g.description)}</p><div class="guide-actions"><button type="button" class="btn" data-guide="${g.id}" aria-label="Watch ${esc(g.title)}">Watch video</button><button type="button" class="linkish" data-snav="${g.section}">${esc(g.link)}</button></div><details><summary>Read the steps</summary><ol>${g.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol></details></article>`).join("")}</div></section>`;
}
function perplexitySection() {
  return section("perplexity", "Perplexity pet", "Connect Perplexity to this Veyra session. The pet appears only while a connection link exists.", `
    <div class="s-row"><div class="s-label"><b>Connection</b><span id="ppStatus">Not connected</span></div><div class="s-ctl"><button type="button" class="btn" id="ppCreate">Create connection link</button><button type="button" class="btn ghost" id="ppDisconnect" hidden>Disconnect</button></div></div>
    <div class="s-row" style="display:block"><div class="s-label"><b>Connector link</b><span>Add this URL to Perplexity as a connector. Anyone with this link can chat with the pet and control this browser session, so keep it private.</span></div><code id="ppLink" hidden style="display:block;margin-top:8px;padding:10px;background:var(--bg2,#0b0f16);border:1px solid var(--line,#2c3442);border-radius:8px;font-size:12px;word-break:break-all"></code></div>
  `);
}
function extensionsSection() {
  return section("extensions", "Extensions", "", `
    ${row("Manage extensions", "Install CSS from the Veyra Store, review imported extensions, or pin compatible toolbar actions.", `<button class="btn" data-act="openExtensions">Open extensions</button>`)}
    ${toggle("extensionDeveloperMode", "Developer mode", "Load local CSS packages or compatible unpacked Chrome and Edge extensions.")}`);
}
function vpnSection() {
  return section("vpn", "Veyra VPN", "", `
    ${row("Status", B.state.vpn?.connected ? `Connected to ${B.state.vpn.profile?.name || "an exit"}` : "Not connected", `<button class="btn" data-act="openVpn">Open VPN</button>`)}
    ${row("Connect automatically", settings.vpnAutoProfile ? `New sessions use ${settings.vpnAutoProfile}.` : "Off. Choose an exit in the VPN page.", settings.vpnAutoProfile ? `<button class="btn" data-act="vpnAutoOff">Turn off</button>` : "")}
    <div class="s-row" style="display:block">
      <div class="s-label"><b>Veyra Relay</b><span>Fetch sites that refuse Veyra from your own connection. Install the relay app for your computer or phone below, or run the one-line command on a machine that already has Node 18+.</span></div>
      <div class="relay-card" id="relayCard"><span class="muted small">Loading…</span></div>
    </div>
    <div class="s-row" style="display:block">
      <div class="s-label"><b>Your VPN profiles</b><span>Add your own VPN provider, run a VeyraVPN Node at home, or import a WireGuard config. Profiles are saved to your account and sync across sessions.</span></div>
      <div class="custom-vpn-list" id="customVpnList"><span class="muted small">Loading…</span></div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" data-act="addCustomVpn">Add VPN provider</button>
        <button class="btn ghost" data-act="importVpnConfig">Import WireGuard config</button>
        <button class="btn ghost" data-act="importVeyraNodeCode">Paste Veyra Node code</button>
        <button class="btn ghost" data-act="runVeyraNode">Run VeyraVPN Node</button>
      </div>
    </div>`);
}
// The server choice is a draft until Apply succeeds. Choosing "Local
// VeyraServer" from the dropdown used to save straight away, so a reload with
// no server running never booted again and there was no way back into Settings.
const SERVER_KEYS = ["serverMode", "localServerUrl", "localBrowserUrl", "customServerUrl", "customBrowserUrl"];
let serverDraft = null;
function serverView() {
  const applied = {
    mode: settings.serverMode || "automatic",
    localServerUrl: settings.localServerUrl || "http://localhost:10000",
    localBrowserUrl: settings.localBrowserUrl || "",
    customServerUrl: settings.customServerUrl || "",
    customBrowserUrl: settings.customBrowserUrl || ""
  };
  return serverDraft ? { ...applied, ...serverDraft } : applied;
}
function systemSection() {
  const server = serverView();
  return section("system", "System and engine", "How Veyra loads pages.", `
    ${select("serverMode", "Veyra server", "Automatic uses hosted Veyra. Custom is for your own HTTPS Render/VeyraServer deployment. Local is for VeyraServer running on this computer. A choice takes effect only after Apply and reload, so Veyra keeps working if that server does not answer.", [["automatic", "Hosted Veyra (automatic)"], ["custom", "My Render / custom server"], ["local", "Local VeyraServer"]], server.mode)}
    ${server.mode === "custom" ? `${text("customServerUrl", "Custom server URL", "Enter the public origin only, without /api. HTTPS is required for public servers.", "https://my-veyra.onrender.com", "url", server.customServerUrl)}${text("customBrowserUrl", "Custom Chromium lane URL", "Optional. Leave empty when the same server has Chromium enabled; otherwise enter the separate browser-lane origin.", "https://my-veyra-browser.onrender.com", "url", server.customBrowserUrl)}` : ""}
    ${server.mode === "local" ? `${text("localServerUrl", "Local server URL", "Default VeyraServer development URL. Start VeyraServer before applying.", "http://localhost:10000", "url", server.localServerUrl)}${text("localBrowserUrl", "Local Chromium lane URL", "Optional. Leave empty to use the local server URL.", "http://localhost:10000", "url", server.localBrowserUrl)}` : ""}
    ${server.mode !== "automatic" || serverDraft ? button("Apply server connection", server.mode === "automatic" ? "Go back to hosted Veyra and reload." : "Checks that /health answers, then reloads Veyra using that server. Nothing is saved if it does not answer.", "applyServerConnection", server.mode === "automatic" ? "Use hosted Veyra" : "Apply and reload", "btn primary") : ""}
    ${serverDraft ? button("Discard server change", "Goes back to the server Veyra is using now.", "discardServerDraft", "Discard", "btn ghost") : ""}
    ${toggle("youtubeInline", "Inline YouTube player", "Use YouTube’s official player in the video area on eligible watch pages. The player connects directly to YouTube and is off with Veyra VPN or private browsing.")}
    ${select("pageEngine", "Page engine", "Which engine loads every page. The Relay engines send all traffic through the relay on your own computer, so sites see your home connection. Relay Proxy fetches every request there and opens a browser only when a site challenges it. Relay Chromium renders every page in the Chromium on your computer (needs the desktop app and an installed browser, not a phone). Relay Chromium + Relay Proxy does that and falls back to the proxy if rendering fails. Fast proxy is Veyra's lightweight renderer on Veyra's address. Chromium is the full hosted browser lane.", [["relay", "Relay Proxy (my computer)"], ["relay-chromium", "Relay Chromium (my computer)"], ["relay-both", "Relay Chromium + Relay Proxy (my computer)"], ["proxy", "Fast proxy"], ["browser", "Chromium (browser lane)"], ["auto", "Automatic"]])}
    ${select("runtime", "Page loading strategy", "How the chosen engine is driven. Fast proxy renders most sites quickly without a heavyweight browser. The crawler accelerates the current page only: the proxy paints first, critical assets start early, then bounded discovery warms additional required assets without crawling the whole site during your session. Relay and Chromium ignore this.", [["proxy", "Fast proxy (recommended)"], ["crawler", "Fast proxy + page accelerator"], ["combined", "All combined (fastest adaptive)"], ["auto", "Automatic"]])}
    ${toggle("searchViaRelay", "Search through my relay", "Sends web and category searches down the Veyra Relay running on your computer, so search engines see your connection instead of Veyra's address. Turn it off to keep pages on the relay and search on Veyra's engine.")}
    ${row("Relay overview", "Watch what your relay is doing right now: connection, queue, hosts and the most recent requests, with nothing from your cookies or request bodies.", `<button class="btn" data-act="openRelayOverview">Open relay overview</button>`)}
    ${CHROMIUM_TRY_DISABLED ? "" : toggle("browserFallback", "Allow Chromium fallback", "In Automatic and Proxy + crawler modes, use Chromium when the lightweight renderer cannot handle a site.")}
    ${toggle("autoStopPrevious", "Stop the previous crawl when navigating", "Saves server resources.")}
    ${toggle("confirmCloseWithCrawl", "Confirm before closing a tab that is still crawling", "")}
    ${number("requestTimeoutMs", "Request timeout (ms)", "", 3000, 120000, 1000)}`);
}
function neuralSection() {
  return section("neural", "Neural crawler", "The trainable AI crawler learns from your browsing to prioritise which pages to index, and re-ranks search results by predicted relevance.", `
    ${toggle("neuralCrawlerEnabled", "Enable neural crawler", "Turn on the trainable model that learns from your clicks and bookmarks.")}
    ${toggle("neuralCrawlerRetrainOnFeedback", "Retrain on feedback", "Send click and bookmark signals to the server to retrain the model in real time.")}
    ${toggle("helpTrainAi", "Help train the AI through my relay", "Sends the search query and the public result titles and snippets your search page already showed, from your computer. No cookies, pages or personal data. Off by default.")}
    ${toggle("neuralCrawlerParallelSearch", "Parallel search", "Query multiple search providers at once and merge the best results.")}
    ${toggle("neuralCrawlerQueryExpansion", "Query expansion", "Add spell corrections and related terms to improve search coverage.")}
    ${toggle("neuralCrawlerBlockTrackers", "Block trackers in Chromium", "Block ads, analytics and tracking scripts in Chromium pages for faster loads.")}
    ${toggle("neuralCrawlerPrewarm", "Pre-warm Chromium contexts", "Create browser contexts ahead of time for faster first navigation.")}
    ${toggle("neuralCrawlerProgressiveRender", "Progressive rendering", "Take an early screenshot after DOMContentLoaded instead of waiting for full load.")}
    <div class="s-row" style="display:block"><div class="s-label"><b>Neural model stats</b><span>Live training statistics from the server.</span></div><div id="neuralStats" class="muted" style="margin-top:8px" role="status">Select Refresh to load stats.</div></div>
    ${button("Refresh stats", "Fetch the latest neural model statistics from the server.", "refreshNeuralStats", "Refresh")}
    ${button("Reset neural model", "Clear all learned weights and start fresh.", "resetNeuralModel", "Reset model", "btn danger")}`);
}
function developerSection() {
  return section("developer", "Developer", "Options for the built-in developer tools.", `
    ${select("devtoolsDock", "Dock DevTools", "", [["bottom", "Bottom"], ["right", "Right"]])}
    ${toggle("preserveLog", "Preserve log on navigation", "Keeps console and network entries between pages.")}
    ${toggle("captureBodies", "Capture response bodies", "Needed for the Response tab in Network.")}
    ${select("consoleVerbosity", "Console verbosity", "", [["debug", "Verbose"], ["info", "Info"], ["warn", "Warnings"], ["error", "Errors only"]])}
    ${isAdmin() ? number("devRefreshMs", "Dev panel refresh (ms)", "", 500, 30000, 500) : ""}
    ${isAdmin() ? text("adminToken", "Admin token", "Sent as X-Veyra-Admin-Token. Stored only in this browser.", "", "password") : ""}`);
}
function adminSection() {
  return `<section class="s-section" id="s-admin" data-section="admin"><h2>Server config</h2><p class="muted">Visible to administrators only. Plan changes need edit access (localhost in development or the admin token).</p>
    <div class="s-card"><div class="s-row"><div class="s-label"><b>Render plan</b><span id="cfgPlanDesc">Loading…</span></div><div class="s-ctl"><select class="input" id="cfgPlan" disabled></select><button class="btn" data-act="applyPlan" id="cfgApply" disabled>Apply</button></div></div>
    <div class="s-row" style="display:block"><pre class="json-view" id="cfgView" style="max-height:340px;overflow:auto;margin:0">Loading…</pre></div></div></section>`;
}
function resetSection() {
  return section("reset", "Reset settings", "", button("Restore settings to their defaults", "Bookmarks, history and extensions are kept.", "reset", "Reset settings", "btn danger"));
}
function aboutSection() {
  return `<section class="s-section" id="s-about" data-section="about"><h2>About Veyra</h2><div class="s-card">
    <div class="about-card"><svg aria-label="Veyra"><use href="#logo"/></svg><div><h3>Veyra</h3><div class="muted">Version ${esc(VERSION)} · session browser</div></div></div>
    ${row("Backend", API, `<button class="btn" data-act="copyApi">Copy</button>`)}
    ${row("Server health", "", `<span class="chip" id="aboutHealth">Checking…</span>`)}
    ${row("Server details", "", `<span class="muted" id="aboutInfo" style="font-size:.87em;text-align:right"></span>`)}
  </div></section>`;
}

const PARTS = { account: accountSection, appearance: appearanceSection, search: searchSection, startup: startupSection, newtab: newtabSection, privacy: privacySection, sessions: sessionsSection, downloads: downloadsSection, accessibility: a11ySection, performance: () => performanceMarkup(B, settings, esc), shortcuts: shortcutsSection, guides: guidesSection, perplexity: perplexitySection, extensions: extensionsSection, vpn: vpnSection, system: systemSection, neural: neuralSection, developer: developerSection, admin: adminSection, reset: resetSection, about: aboutSection };
export function visibleSections() { return SECTIONS.filter(s => !s.admin || isAdmin()); }
export function sectionExists(id) { return visibleSections().some(s => s.id === id); }
let lastRendered = null;
let searchIndex = null;
let navStamp = "";
const curSection = () => { const t = B?.activeTab?.(); return t && t.view === "settings" ? t.section || "" : ""; };
const navItem = s => `<button type="button" class="snav" data-snav="${s.id}">${icon(s.icon)}<span>${esc(s.label)}</span></button>`;
const pinButton = (s, pinned) => `<button type="button" class="deck-pin" data-deck-pin="${s.id}" aria-pressed="${pinned}" aria-label="${pinned ? "Unpin" : "Pin"} ${esc(s.label)}">${icon("i-star")}</button>`;
const pinnedLink = s => `<button type="button" data-snav="${s.id}">${icon(s.icon)}${esc(s.label)}</button>`;
function syncPinnedButtons(root, pins, byId, markup) {
  const previous = new Map([...root.children].filter(node => node.dataset.snav).map(node => [node.dataset.snav, node]));
  for (const [id, node] of previous) if (!pins.includes(id)) node.remove();
  let prior = root.firstElementChild;
  for (const id of pins) {
    const node = previous.get(id);
    if (!node) prior.insertAdjacentHTML("afterend", markup(byId.get(id)));
    else if (prior.nextElementSibling !== node) prior.after(node);
    prior = prior.nextElementSibling;
  }
}
function syncPinLists(byId, pins) {
  const group = $("settingsNavPins");
  const tags = pins.join(" ");
  if (group && group.dataset.pins !== tags) {
    group.hidden = !pins.length;
    group.dataset.pins = tags;
    syncPinnedButtons(group, pins, byId, navItem);
  }
  const list = $("deckPinnedList");
  if (list && list.dataset.pins !== tags) {
    list.dataset.pins = tags;
    list.firstElementChild.hidden = !!pins.length;
    syncPinnedButtons(list, pins, byId, pinnedLink);
  }
}
function syncNavigation(byId, pins, current) {
  const nav = $("settingsNav");
  const stamp = [...byId.keys()].join(" ");
  if (stamp !== navStamp) {
    navStamp = stamp;
    nav.innerHTML = navItem({ id: "", label: "Overview", icon: "i-grid" }) + `<div class="snav-group" id="settingsNavPins" hidden><span class="snav-group-label">Pinned</span></div>`
      + SECTION_GROUPS.map(([group, ids]) => `<div class="snav-group"><span class="snav-group-label">${esc(group)}</span>${ids.filter(id => byId.has(id)).map(id => navItem(byId.get(id))).join("")}</div>`).join("");
  }
  syncPinLists(byId, pins);
  syncCurrentNav(nav, current);
}
function syncCurrentNav(nav, current) {
  const prev = nav.querySelector('[aria-current="page"]');
  const selector = `button[data-snav="${current}"]`;
  const next = current === null ? null : $("settingsNavPins").querySelector(selector) || nav.querySelector(selector);
  if (prev !== next) {
    prev?.classList.remove("on"); prev?.removeAttribute("aria-current");
    next?.classList.add("on"); next?.setAttribute("aria-current", "page");
    if (next && matchMedia("(max-width:840px)").matches) {
      const item = next.getBoundingClientRect(), rail = nav.getBoundingClientRect();
      nav.scrollLeft += Math.max(0, item.right - rail.right) || Math.min(0, item.left - rail.left);
    }
  }
}
function overview(byId, pins) {
  const card = s => `<div class="deck-directory-item"><button type="button" class="s-home-card" data-snav="${s.id}"><span class="s-home-ic">${icon(s.icon)}</span><span class="s-home-txt"><b>${esc(s.label)}</b><small>${esc(s.desc)}</small></span></button>${pinButton(s, pins.includes(s.id))}</div>`;
  return `<header class="deck-overview"><div><h1>Settings</h1><p>Find a control or pin a section for quick access.</p></div><button type="button" class="btn ghost" data-snav="guides">${icon("i-info")} Video guides</button></header>
    <section class="deck-pinned"><h2>Pinned sections</h2><div class="deck-pinned-list" id="deckPinnedList" data-pins="${pins.join(" ")}"><p ${pins.length ? "hidden" : ""}>No pins yet. Use a star in the directory below.</p>${pins.map(id => pinnedLink(byId.get(id))).join("")}</div></section>
    <div class="deck-directory">${SECTION_GROUPS.map(([group, ids]) => `<section class="deck-group"><h2>${esc(group)}</h2><div class="s-home-grid">${ids.filter(id => byId.has(id)).map(id => card(byId.get(id))).join("")}</div></section>`).join("")}</div>`;
}
function render(active, reuseSearch = false) {
  const body = $("settingsBody");
  const visible = visibleSections();
  const cur = visible.find(s => s.id === active) ? active : "";
  const q = $("settingsSearch").value.trim();
  if (q && reuseSearch && searchIndex && searchIndex.admin === isAdmin()) { filter(q); return; }
  searchIndex = null;
  const t = B?.activeTab?.();
  if (t && t.view === "settings" && active && !cur) t.section = "";
  const byId = new Map(visible.map(s => [s.id, s]));
  const pins = settingsPins(settings.deckPins, byId.keys());
  syncNavigation(byId, pins, q ? null : cur);
  if (q) {
    body.innerHTML = `<header class="deck-search-head"><h1>Search settings</h1><p id="settingsResultCount" role="status"></p></header><div id="settingsResults"></div><p class="muted s-empty" id="settingsEmpty" hidden>No settings match your search.</p>`;
    const view = document.createElement("template");
    view.innerHTML = visible.map(s => PARTS[s.id]()).join("");
    searchIndex = { admin: isAdmin(), entries: [...view.content.querySelectorAll(".s-section")].map(sec => {
      const s = byId.get(sec.dataset.section);
      if (s) sec.insertAdjacentHTML("afterbegin", `<button type="button" class="deck-search-open" data-snav="${s.id}">Open ${esc(s.label)} ${icon("i-forward")}</button>`);
      const rows = [...sec.querySelectorAll(".s-row,.radio-row,.studio-preset,.studio-wallpaper")].map(el => [
        el, (el.classList.contains("guide-card") ? el.dataset.label : `${el.textContent} ${el.dataset.label || ""}`).toLowerCase()
      ]);
      return { sec, rows, hits: [], text: `${s?.label || ""} ${s?.desc || ""} ${sec.querySelector("h2")?.textContent || ""}`.toLowerCase() };
    }) };
    filter(q);
  } else if (!cur) {
    body.innerHTML = overview(byId, pins);
  } else {
    const meta = visible.find(s => s.id === cur);
    body.innerHTML = `<div class="deck-section-bar"><nav class="s-crumbs" aria-label="Breadcrumb"><button class="linkish" data-snav="">Settings</button><span aria-hidden="true">›</span><span>${esc(meta.label)}</span></nav>${pinButton(meta, pins.includes(cur))}</div>` + PARTS[cur]();
  }
  hooks.updateStudioPreview?.();
  if (lastRendered !== `${cur}|${q}`) $("view-settings").scrollTop = 0;
  lastRendered = `${cur}|${q}`;
  if (!q && cur === "about") loadAbout();
  if (!q && cur === "neural") void loadNeuralStats();
  if (!q && cur === "vpn") renderVpnList();
  if (!q && cur === "vpn") void renderRelayCard();
  if (!q && cur === "admin" && isAdmin()) loadAdmin();
}

async function loadNeuralStats() {
  const el = $("neuralStats");
  if (!el) return;
  el.textContent = "Loading…";
  const { model, trainer } = (await getNeuralStats()) || {};
  if (!el.isConnected) return;
  const metrics = [["Training examples", model?.trainingExamples], ["Feedback signals", model?.feedbackCount], ["Queued", trainer?.queueSize]];
  const counts = metrics.filter(([, value]) => Number.isFinite(value)).map(([label, value]) => `${label}: ${value.toLocaleString()}`);
  el.textContent = counts.length ? counts.join(" · ") : "Stats are currently unavailable.";
}

async function loadAbout() {
  try {
    const r = await rawFetch(API + "/health", { credentials: "omit" }); const j = await r.json().catch(() => ({}));
    const el = $("aboutHealth"); if (!el) return;
    el.textContent = r.ok ? "Healthy" : `HTTP ${r.status}`; el.style.color = r.ok ? "var(--ok)" : "var(--err)";
    const info = []; if (j.version) info.push(`v${j.version}`); if (j.plan) info.push(`plan ${j.plan}`); if (j.uptimeSec != null) info.push(`up ${Math.round(j.uptimeSec / 60)} min`); if (j.sessions != null) info.push(`${j.sessions} sessions`); if (j.memoryLimitMb) info.push(`${fmtBytes(j.memoryLimitMb * 1048576)} memory`); if (j.sleeping) info.push("sleeping");
    $("aboutInfo").textContent = info.join(" · ");
  } catch (e) { const el = $("aboutHealth"); if (el) { el.textContent = "Unreachable"; el.style.color = "var(--err)"; } }
}
async function loadAdmin() {
  try {
    const [cfg, plans] = await Promise.all([api("/api/config"), api("/api/config/plans").catch(() => null)]);
    const v = $("cfgView"); if (!v) return;
    v.textContent = JSON.stringify({ config: cfg.config, runtime: cfg.runtime }, null, 2);
    const sel = $("cfgPlan");
    if (plans?.plans) { sel.innerHTML = plans.plans.map(p => `<option value="${esc(p.key)}" ${p.key === plans.current ? "selected" : ""}>${esc(p.label || p.key)} · ${p.ramMb} MB / ${p.cpu} CPU</option>`).join(""); }
    sel.disabled = !cfg.editable; $("cfgApply").disabled = !cfg.editable;
    $("cfgPlanDesc").textContent = cfg.editable ? `Current plan: ${plans?.current || "unknown"}. Changes are written to veyra.config.json.` : `Current plan: ${plans?.current || "unknown"}. Read-only here: change veyra.config.json and redeploy.`;
  } catch (e) { const v = $("cfgView"); if (v) v.textContent = `Could not load config: ${e.message}`; }
}

function filter(q) {
  const terms = settingSearchTerms(q);
  const result = $("settingsResults");
  const matches = [];
  for (const entry of searchIndex.entries) {
    const { sec, rows, text } = entry;
    const hits = rows.filter(([, label]) => settingTextMatches(label, terms)).map(([el]) => el);
    if (hits.length || settingTextMatches(text, terms)) {
      for (const el of entry.hits) if (!hits.includes(el)) el.classList.remove("hit");
      for (const el of hits) if (!entry.hits.includes(el)) el.classList.add("hit");
      entry.hits = hits;
      matches.push(sec);
    } else if (sec.parentElement === result) sec.remove();
  }
  matches.forEach((sec, i) => { if (result.children[i] !== sec) result.insertBefore(sec, result.children[i] || null); });
  const count = matches.length;
  $("settingsResultCount").textContent = `${count} matching ${count === 1 ? "section" : "sections"} for “${q}”`;
  $("settingsEmpty").hidden = !!count;
}

function setValue(el) {
  const key = el.dataset.set; let v;
  if (el.type === "checkbox") v = el.checked;
  else if (el.type === "radio") { if (!el.checked) return; v = el.value; }
  else if (el.dataset.num !== undefined || el.type === "number") { v = Number(el.value); const min = Number(el.min), max = Number(el.max); if (!Number.isFinite(v)) return; if (el.min) v = Math.max(min, v); if (el.max) v = Math.min(max, v); }
  else v = el.value;
  if (["fontScale", "zoomDefault"].includes(key)) v = Number(v);
  if (key === "customSearch" && v && !/%s/.test(v)) { toast("Custom search URL needs %s", { kind: "err" }); return; }
  if (el.closest(".studio")) {
    if (changeStudioAppearance({ [key]: v })) toast("Appearance updated", { ms: 1200 });
    return;
  }
  if (SERVER_KEYS.includes(key)) {
    const current = serverView();
    serverDraft = { ...current, ...(key === "serverMode" ? { mode: v } : { [key]: v }) };
    render(B.activeTab()?.section || "");
    return;
  }
  settings[key] = v; saveSettings();
  if (key === "youtubeInline" && v === false) hooks.disableInlineYouTube?.();
  if (key === "pageEngine") {
    // Push the choice to the session: the server uses it to decide whether the
    // relay is the only exit or simply the first one.
    hooks.updateSessionPreferences?.({ silent: true }).catch(e => toast(`Couldn't apply the page engine to this session: ${e.message}`, { kind: "err" }));
  }
  if (key === "blockTrackers" || key === "doNotTrack") {
    hooks.applyExtensionsToTab?.(B.activeTab());
    hooks.updateSessionPreferences?.().catch(e => toast(`Couldn't update active-session privacy controls: ${e.message}`, { kind: "err" }));
  }
  if (["searchEngine", "startup", "extensionDeveloperMode", "serverMode"].includes(key)) render(B.activeTab()?.section || "");
  else toast("Setting saved", { ms: 1200 });
}

async function act(a, el) {
  const nav = v => B.openInternal(v);
  switch (a) {
    case "signin": return openAuth("login");
    case "signup": return openAuth("signup");
    case "saveName": {
      const name = $("accName").value.trim(); if (!name) return toast("Name can't be empty", { kind: "err" });
      try { const r = await api("/api/auth/me", { method: "PATCH", json: { name } }); setAuth(r.token || auth.token, r.user); toast("Name updated"); render(curSection()); } catch (e) { toast(e.message, { kind: "err" }); } return;
    }
    case "changePassword": {
      const v = await promptDialog({ title: "Change password", ok: "Change password", fields: [{ name: "currentPassword", label: "Current password", type: "password" }, { name: "password", label: "New password (8+ characters)", type: "password" }] });
      if (!v) return; if (String(v.password || "").length < 8) return toast("New password must be at least 8 characters", { kind: "err" });
      try { const r = await api("/api/auth/me", { method: "PATCH", json: { password: v.password, currentPassword: v.currentPassword } }); setAuth(r.token, r.user); toast("Password changed. Other devices were signed out."); } catch (e) { toast(e.message, { kind: "err" }); } return;
    }
    case "syncNow": try { await pushSync(); toast("Synced"); } catch (e) { toast(e.message, { kind: "err" }); } return;
    case "incognito": hooks.openIncognitoWindow?.(); return;
    case "signOut": await signOut(); return render(curSection());
    case "signOutLocal": await signOut({ forgetLocal: true }); return render(curSection());
    case "signOutAll": if (await confirmDialog("Sign out everywhere?", "Every device using this account will be signed out.", "Sign out everywhere")) { await signOut({ everywhere: true }); render(curSection()); } return;
    case "deleteAccount": {
      const v = await promptDialog({ title: "Delete account", ok: "Delete forever", fields: [{ name: "password", label: "Confirm with your password", type: "password" }] });
      if (!v) return;
      try { await api("/api/auth/me", { method: "DELETE", json: { password: v.password } }); setAuth("", null); toast("Account deleted"); render(curSection()); } catch (e) { toast(e.message, { kind: "err" }); } return;
    }
    case "resetTiles": settings.ntpTiles = null; saveSettings(); return toast("Tiles restored");
    case "clearData": return hooks.openClearData?.();
    case "endSession": if (await confirmDialog("End session now?", "Your page tabs close and the server deletes the session.", "End session")) { await B.endSession("manual"); render(curSection()); } return;
    case "openDownloads": return nav("downloads");
    case "openHistory": return nav("history");
    case "openExtensions": return nav("extensions");
    case "openVpn": return nav("vpn");
    case "vpnAutoOff": settings.vpnAutoProfile = ""; saveSettings(); return render(curSection());
    case "addCustomVpn": {
      const r = await promptDialog({ title: "Add VPN provider", ok: "Add", fields: [
        { name: "name", label: "Name", value: "", placeholder: "My VPN", required: true },
        { name: "type", label: "Type", type: "select", value: "socks5", options: ["socks5", "http", "https", "wireguard"] },
        { name: "server", label: "Server address", value: "", placeholder: "host:port (e.g. 1.2.3.4:1080)" },
        { name: "username", label: "Username", value: "", placeholder: "Optional" },
        { name: "password", label: "Password", value: "", placeholder: "Optional", type: "password" },
        { name: "region", label: "Region", value: "", placeholder: "e.g. UK, US, DE" }
      ] });
      if (!r || !r.name) return;
      try {
        await api("/api/vpn/custom", { method: "POST", json: r });
        toast("VPN profile saved" + (r.type === "wireguard" ? " to server" : ""));
      } catch (e) { toast(`Failed: ${e.message}`, { kind: "err" }); }
      renderVpnList();
      return;
    }
    case "importVpnConfig": {
      const r = await promptDialog({ title: "Import WireGuard config", ok: "Import", fields: [
        { name: "name", label: "Name", value: "", placeholder: "My WireGuard VPN", required: true },
        { name: "config", label: "WireGuard config", type: "textarea", value: "", placeholder: "[Interface]\nPrivateKey = ...\n[Peer]\nPublicKey = ...\nEndpoint = host:port" }
      ] });
      if (!r || !r.config) return;
      try {
        await api("/api/vpn/custom", { method: "POST", json: { name: r.name, type: "wireguard", config: r.config } });
        toast("WireGuard config imported and saved to server");
      } catch (e) { toast(`Failed: ${e.message}`, { kind: "err" }); }
      renderVpnList();
      return;
    }
    case "importVeyraNodeCode": {
      const r = await promptDialog({ title: "Paste Veyra Node code", ok: "Add node", fields: [
        { name: "code", label: "Temporary node code", value: "", placeholder: "VNODE1.…", required: true }
      ] });
      if (!r?.code) return;
      try {
        const p = await decodeVeyraNodeCode(r.code);
        await api("/api/vpn/custom", { method: "POST", json: { name: p.name, type: "socks5", server: p.server, username: p.username, password: p.password, region: p.region, publicIp: p.publicIp, source: "node" } });
        toast(`${p.name || "Veyra Node"} added`);
      } catch (e) { toast(`Invalid or expired node code: ${e.message}`, { kind: "err" }); }
      renderVpnList();
      return;
    }
    case "runVeyraNode": {
      showVeyraNodeGuide();
      return;
    }
    case "refreshNeuralStats": return loadNeuralStats();
    case "resetNeuralModel": {
      if (!await confirmDialog("Reset neural model?", "This clears all learned weights and training data. The model will start learning from scratch.", "Reset model")) return;
      try { await api("/api/neural/reset", { method: "POST", json: {} }); toast("Neural model reset"); loadNeuralStats(); } catch (e) { toast(e.message, { kind: "err" }); } return;
    }
    case "resetShortcuts": {
      if (!await confirmDialog("Restore all shortcut defaults?", "Custom bindings and disabled commands will return to their defaults.", "Restore defaults")) return;
      applyShortcuts({});
      toast("Shortcuts restored");
      return $("settingsBody").querySelector("[data-act=resetShortcuts]")?.focus();
    }
    case "reset": if (await confirmDialog("Reset settings?", "All settings go back to their defaults. Bookmarks, history and extensions are kept.", "Reset")) { serverDraft = null; resetSettings(); toast("Settings reset"); render(curSection()); } return;
    case "copyApi": return copyText(API);
    case "copyRelayCommand": {
      const session = B.state.session;
      const command = relayCommand({ code: session?.relayCode, secret: session?.relaySecret, server: API });
      if (!command) return toast("Start a new session for a relay command", { kind: "err" });
      return copyText(command);
    }
    case "openVeyraChromium": {
      const session = B.state.session;
      const link = veyraChromiumLink({ code: session?.relayCode, secret: session?.relaySecret, server: API });
      if (!link) return toast("Start a new session first, then open Veyra Chromium", { kind: "err" });
      toast("Opening Veyra Chromium on this device…");
      if (await launchVeyraChromium(link)) return;
      toast("Veyra Chromium did not open. Install the app once and this button will start it automatically.", { kind: "warn", ms: 7000 });
      return $("settingsBody")?.querySelector(".relay-app-card, [data-relay-app]")?.scrollIntoView?.({ block: "center" });
    }
    case "revokeRelay": {
      const session = B.state.session;
      const code = String(session?.relayCode || "");
      const secret = String(session?.relaySecret || "");
      if (!code || !secret) return toast("Nothing to turn off", { kind: "err" });
      try {
        await api("/api/relay/revoke", { method: "POST", json: { code, secret }, timeoutMs: 10000 });
        session.relayCode = ""; session.relaySecret = ""; session.relayConnected = false;
        session.relayPermanent = false; session.relayExpiresAt = null;
        B.forgetStoredRelayCreds?.();
        toast("Relay turned off. The next command you copy will be a new one.");
        await renderRelayCard();
      } catch (e) { toast(e?.message || "Could not turn the relay off", { kind: "err" }); }
      return;
    }
    case "disconnectRelay": {
      // Disconnecting is a decision, not a lost connection: the session stops
      // using the relay, and it stays that way across sessions and reloads
      // until the visitor connects one again. The credentials are kept so
      // reconnecting is one click instead of a new command.
      const session = B.state.session;
      if (!session) return toast("Nothing to disconnect", { kind: "err" });
      try {
        await api(`/api/session/${encodeURIComponent(session.id)}/relay/unpair`, { method: "POST", json: {}, timeoutMs: 10000, noFailover: true });
      } catch (e) { toast(e?.message || "Could not disconnect the relay", { kind: "err" }); }
      for (const key of ["relayCode", "relaySecret"]) session[key] = "";
      session.relayConnected = false; session.relayPermanent = false; session.relayExpiresAt = null;
      B.pauseStoredRelayCreds?.(true);
      toast("Relay disconnected. It stays off until you connect it again.", { ms: 6000 });
      await renderRelayCard();
      return;
    }
    case "reconnectRelay": {
      const stored = B.storedRelayCreds?.();
      if (!stored?.code || !stored?.secret) return toast("No relay to reconnect. Copy a command to start one.", { kind: "err" });
      const session = B.state.session || await B.ensureSession();
      if (!session) return toast("Start a session first", { kind: "err" });
      try {
        const body = await api(`/api/session/${encodeURIComponent(session.id)}/relay/pair`, {
          json: { code: stored.code },
          headers: { "x-veyra-relay-secret": stored.secret },
          timeoutMs: 12000, noFailover: true
        });
        if (!body?.paired) throw new Error("The server did not accept this pairing.");
        session.relayCode = stored.code; session.relaySecret = stored.secret;
        session.relayConnected = true; session.relayPermanent = stored.permanent === true;
        B.pauseStoredRelayCreds?.(false);
        void B.primeRelayHealth?.(0);
        toast("Relay connected. This session browses through your computer again.");
        await renderRelayCard();
      } catch (e) { toast(e?.message || "Could not reconnect the relay", { kind: "err" }); }
      return;
    }
    case "copyRelayCommandWindows": {
      const session = B.state.session;
      const command = relayCommand({ code: session?.relayCode, secret: session?.relaySecret, platform: "win", server: API });
      if (!command) return toast("Start a new session for a relay command", { kind: "err" });
      return copyText(command);
    }
    case "copyRelayShareLink": {
      // The same share (pairing) link the relay prints: opening it on another
      // computer pairs a relay for this session without copying the code by hand.
      // Ask the server for the current code instead of trusting the one cached
      // on the session: a cached code can outlive the server's record of it, and
      // a link built from it is refused as "not live" the moment it is opened.
      const creds = await relayCredentials({ fresh: true });
      if (!creds?.code || !creds?.secret) return toast("This session's relay has ended. Start a new session for a share link.", { kind: "err" });
      const server = String(API).replace(/\/+$/, "");
      return copyText(`${server}/relay#code=${encodeURIComponent(creds.code)}&secret=${encodeURIComponent(creds.secret)}`);
    }
    case "copyRelayCommandTermux": {
      const session = B.state.session;
      const command = relayCommand({ code: session?.relayCode, secret: session?.relaySecret, platform: "termux", server: API });
      if (!command) return toast("Start a new session for a relay command", { kind: "err" });
      return copyText(command);
    }
    case "openRelayOverview": {
      // The overview needs the live code and secret, exactly like the relay
      // program does. Ask the server for the current pair rather than reusing a
      // cached one: a code that outlived its record answers "not live".
      const creds = await relayCredentials({ fresh: true });
      if (!creds?.code || !creds?.secret) return toast("Start a relay first. The overview shows the relay issued with this session.", { kind: "err" });
      hooks.openRelayOverview?.(creds.secret, creds.code);
      return;
    }
    case "relayAppNotes": {
      showRelayAppGuide();
      return;
    }
    case "applyServerConnection": {
      const view = serverView();
      const mode = view.mode;
      // Back to hosted: nothing to probe, and this must always be possible.
      if (mode === "automatic") {
        serverDraft = null;
        settings.serverMode = "automatic";
        saveSettings({ refresh: false });
        toast("Using hosted Veyra. Reloading…", { ms: 1400 });
        setTimeout(() => location.reload(), 250);
        return;
      }
      const api = normalizeApiUrl(mode === "local" ? (view.localServerUrl || "http://localhost:10000") : view.customServerUrl);
      const browser = normalizeApiUrl(mode === "local" ? (view.localBrowserUrl || api) : (view.customBrowserUrl || api));
      if (!api || !browser) return toast(mode === "local" ? "Enter a valid localhost server URL." : "Enter a valid custom server URL and optional browser lane URL.", { kind: "err" });
      const apiUrl = new URL(api), browserUrl = new URL(browser);
      if (mode === "custom" && (apiUrl.protocol !== "https:" || browserUrl.protocol !== "https:")) return toast("Public custom servers must use HTTPS.", { kind: "err" });
      const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
      if (mode === "local" && (!localHosts.has(apiUrl.hostname) || !localHosts.has(browserUrl.hostname))) return toast("Local mode only accepts localhost URLs.", { kind: "err" });
      // Check the server before switching. A saved server that cannot answer
      // used to leave the app on a recovery screen with Settings unreachable,
      // so a failed check saves nothing and reloads nothing.
      let healthy = false;
      try { healthy = await probeApiEndpoint(api, { timeoutMs: mode === "local" ? 4000 : 8000 }); } catch {}
      if (!healthy) {
        const proceed = await confirmDialog(
          "That server is not answering",
          `Veyra could not reach ${api}/health. Start VeyraServer and check the address and port, then apply again. Switching anyway leaves Veyra on the recovery screen until it answers; ?server=hosted always brings it back.`,
          "Switch anyway"
        );
        if (!proceed) { toast("Nothing changed. Veyra is still using its current server.", { kind: "err" }); return; }
      }
      settings.serverMode = mode;
      settings[mode === "local" ? "localServerUrl" : "customServerUrl"] = api;
      settings[mode === "local" ? "localBrowserUrl" : "customBrowserUrl"] = browser;
      serverDraft = null;
      saveSettings({ refresh: false });
      toast(healthy ? "Server answered. Reloading Veyra…" : "Server not answering. Reloading anyway…", { ms: 1800 });
      setTimeout(() => location.reload(), 250);
      return;
    }
    case "discardServerDraft": {
      serverDraft = null;
      render(curSection());
      return;
    }
    case "applyPlan": {
      const plan = $("cfgPlan").value;
      try { await api("/api/config", { method: "PUT", json: { plan } }); toast(`Plan set to ${plan}. Restart the server to apply every limit.`); loadAdmin(); } catch (e) { toast(e.message, { kind: "err" }); } return;
    }
  }
}

function filterShortcuts(panel) {
  const query = settingSearchTerms(panel.querySelector("[data-shortcut-filter]").value);
  const category = panel.querySelector("[data-shortcut-category]").value;
  let total = 0;
  for (const group of panel.querySelectorAll("[data-shortcut-group]")) {
    let matched = 0;
    const allowed = !category || group.dataset.shortcutGroup === category;
    for (const row of group.querySelectorAll("[data-shortcut-row]")) {
      row.hidden = !allowed || !settingTextMatches(row.dataset.label, query);
      matched += Number(!row.hidden);
    }
    group.hidden = !matched;
    total += matched;
  }
  panel.querySelector("[data-shortcut-count]").textContent = total ? `${total} ${total === 1 ? "command" : "commands"}` : "No matching commands";
}

function applyShortcuts(overrides) {
  const before = settings.shortcuts;
  settings.shortcuts = overrides;
  saveSettings({ refresh: false });
  if (searchIndex) return render(curSection());
  const panel = $("s-shortcuts");
  if (!panel) return;
  for (const id of new Set([...Object.keys(before || {}), ...Object.keys(overrides)])) {
    if (cmd(id) && before?.[id] !== overrides[id]) panel.querySelector(`[data-shortcut-row="${id}"]`).outerHTML = shortcutRow(cmd(id));
  }
  filterShortcuts(panel);
}

function startRebind(btn) {
  const command = cmd(btn.dataset.rebind);
  if (!command) return;
  const { id, label } = command;
  let draft = [...keysFor(id)], reset = false, clashState = "";
  const touch = matchMedia("(pointer: coarse)").matches;
  const modifiers = [["Mod", isMac ? "Command" : "Ctrl"], [isMac ? "Ctrl" : "Meta", isMac ? "Ctrl" : "Meta"], ["Alt", isMac ? "Option" : "Alt"], ["Shift", "Shift"]];
  const keyLabels = { PageUp: "Page Up", PageDown: "Page Down", Esc: "Escape" };
  const dialog = document.createElement("dialog");
  dialog.className = "modal shortcut-editor";
  dialog.setAttribute("aria-labelledby", "shortcutEditorTitle");
  dialog.innerHTML = `<form class="modal-card" method="dialog"><h2 id="shortcutEditorTitle" tabindex="-1" ${touch ? "autofocus" : ""}>${esc(label)}</h2>
    <p class="muted">Add up to three combinations by touch or with a keyboard.</p><ul class="shortcut-draft" aria-label="Current bindings"></ul>
    <fieldset class="shortcut-builder"><legend>Build a combination</legend>
      <div class="shortcut-modifiers">${modifiers.map(([value, name]) => `<label><input type="checkbox" value="${value}" data-shortcut-modifier> ${name}</label>`).join("")}</div>
      <div class="shortcut-builder-key"><label for="shortcutEditorKey">Key</label><select id="shortcutEditorKey" class="input">
        <option value="">Choose a key</option>${BINDING_KEY_GROUPS.map(([group, keys]) => `<optgroup label="${group}">${keys.map(key => `<option value="${esc(key)}">${esc(keyLabels[key] || key)}</option>`).join("")}</optgroup>`).join("")}
      </select><button class="btn" type="button" data-build-binding disabled>Add</button></div>
    </fieldset>
    <button class="btn shortcut-capture" type="button" data-capture ${touch ? "" : "autofocus"}>Press a key combination here</button>
    <p class="shortcut-message" role="status" data-recording-note></p>
    <label class="shortcut-move" hidden><input type="checkbox" data-move-binding><span></span></label>
    <div class="shortcut-editor-actions"><button type="button" class="btn ghost sm" data-clear-binding>Clear all</button>
    <button type="button" class="btn ghost sm" data-default-binding>Restore defaults</button></div>
    <div class="modal-actions"><button type="button" class="btn ghost" data-editor-cancel>Cancel</button><button type="submit" class="btn primary" data-editor-save>Save</button></div></form>`;
  const note = dialog.querySelector("[data-recording-note]"), capture = dialog.querySelector("[data-capture]");
  const move = dialog.querySelector("[data-move-binding]"), save = dialog.querySelector("[data-editor-save]");
  const key = dialog.querySelector("#shortcutEditorKey"), add = dialog.querySelector("[data-build-binding]");
  const refresh = () => {
    const clash = shortcutClashes(COMMANDS, settings.shortcuts, id, draft);
    const signature = clash.map(x => `${x.id}:${x.key}`).join("|");
    if (signature !== clashState) move.checked = false;
    clashState = signature;
    move.parentElement.hidden = !clash.length;
    move.nextElementSibling.textContent = clash.length ? `Move these bindings from ${[...new Set(clash.map(x => x.label))].join(", ")}.` : "";
    save.disabled = !!clash.length && !move.checked;
    dialog.querySelector(".shortcut-draft").innerHTML = draft.length ? draft.map((key, i) => `<li>${keyBadge(key)}<button type="button" class="icon-btn" data-remove-binding="${i}" aria-label="Remove ${esc(prettyCombo(key))}">${icon("i-x")}</button></li>`).join("") : `<li class="muted">No bindings</li>`;
  };
  const addBinding = combo => {
    if (!combo) return;
    if (!assignableBinding(combo)) { note.textContent = "Choose Ctrl, Command, Meta or Alt with another key, or choose a function key."; return; }
    if (draft.includes(combo)) { note.textContent = `${prettyCombo(combo)} is already listed.`; return; }
    if (draft.length >= 3) { note.textContent = "Remove a binding before adding another."; return; }
    draft.push(combo); reset = false;
    note.textContent = `${prettyCombo(combo)} added. Save to apply.`;
    refresh();
  };
  key.addEventListener("change", () => { add.disabled = !key.value; });
  add.addEventListener("click", () => {
    const mods = [...dialog.querySelectorAll("[data-shortcut-modifier]:checked")].map(el => el.value);
    addBinding(buildShortcutBinding(key.value, mods));
  });
  capture.addEventListener("keydown", e => {
    if (e.isComposing || e.getModifierState("AltGraph") || e.key === "Escape" || (e.key === "Tab" && !e.altKey && !e.ctrlKey && !e.metaKey)) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) addBinding(comboFromEvent(e));
  });
  move.addEventListener("change", () => { save.disabled = !!clashState && !move.checked; });
  dialog.addEventListener("click", e => {
    const remove = e.target.closest("[data-remove-binding]");
    if (remove) { draft.splice(Number(remove.dataset.removeBinding), 1); reset = false; note.textContent = "Binding removed from draft."; refresh(); (touch ? key : capture).focus({ preventScroll: true }); }
    if (e.target.closest("[data-clear-binding]")) { draft = []; reset = false; note.textContent = "Save to disable this shortcut."; refresh(); }
    if (e.target.closest("[data-default-binding]")) { draft = [...command.keys]; reset = true; note.textContent = "Default bindings restored in the draft."; refresh(); }
    if (e.target.closest("[data-editor-cancel]")) dialog.close();
  });
  dialog.addEventListener("submit", e => {
    e.preventDefault();
    const next = storeShortcutKeys(COMMANDS, settings.shortcuts, id, draft, { move: move.checked, reset });
    if (!next) { refresh(); return; }
    applyShortcuts(next);
    dialog.close();
    toast(draft.length ? "Shortcut saved" : "Shortcut disabled");
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    $("settingsBody").querySelector(`[data-rebind="${id}"]`)?.focus({ preventScroll: true });
  });
  document.body.append(dialog);
  refresh();
  dialog.showModal();
}

function openGuide(id, trigger) {
  const guide = GUIDES.find(g => g.id === id);
  if (!guide) return;
  const dialog = document.createElement("dialog");
  dialog.className = "modal guide-player";
  dialog.setAttribute("aria-labelledby", "guideTitle");
  dialog.innerHTML = `<div class="modal-card"><header><h2 id="guideTitle">${esc(guide.title)}</h2><button type="button" class="btn ghost sm" autofocus>Close</button></header>
    <video controls playsinline preload="none" width="960" height="540" aria-label="${esc(guide.title)}"></video>
    <p data-guide-error role="status" hidden>Video couldn’t load. The written steps are available below.</p>
    <p>${esc(guide.description)}</p><ol>${guide.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol></div>`;
  const video = dialog.querySelector("video");
  video.addEventListener("error", () => { if (dialog.open) dialog.querySelector("[data-guide-error]").hidden = false; });
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.addEventListener("close", () => { video.pause(); video.removeAttribute("src"); video.load(); dialog.remove(); trigger.focus(); });
  document.body.append(dialog);
  dialog.showModal();
  video.poster = `${APP_BASE}/assets/guides/${id}.jpg`;
  video.src = `${APP_BASE}/assets/guides/${id}.mp4`;
}

async function renderVpnList() {
  const el = $("customVpnList");
  if (!el) return;
  el.innerHTML = `<span class="muted small">Loading…</span>`;
  let profiles = [];
  try {
    const r = await api("/api/vpn/list", { timeoutMs: 8000 });
    profiles = r?.profiles || [];
  } catch (e) { el.innerHTML = `<span class="muted small">Failed to load: ${esc(e.message)}</span>`; return; }
  if (!profiles.length) {
    el.innerHTML = `<p class="muted small">No VPN profiles yet. Add a provider, import a WireGuard config, or run a VeyraVPN Node at home.</p>`;
    return;
  }
  el.innerHTML = profiles.map(p => `
    <div class="custom-vpn-card">
      <div class="vpn-info">
        <b>${esc(p.name || p.id)}</b>
        <span>${esc(p.server || "WireGuard config")} · ${esc(p.type || "proxy")} · ${esc(p.source === "env" ? "env var" : p.source === "db" ? "saved" : "")}</span>
      </div>
      <div class="vpn-actions">
        <button class="btn ghost sm" data-vpn-connect="${esc(p.id)}">Use</button>
        <button class="btn ghost sm" data-vpn-test="${esc(p.id)}">Test</button>
        ${p.source === "db" ? `<button class="btn danger sm" data-vpn-delete="${esc(p.id)}">Delete</button>` : ""}
      </div>
    </div>
  `).join("");
}

async function storedRelayStatus(stored) {
  // With no session there is no /api/session/:id/relay to ask, but the relay
  // itself answers for its own code: a permanent identity keeps working after
  // the session that issued it ends, and the panel has to show that instead of
  // claiming the relay went away.
  try {
    const status = await api(`/api/relay/status?code=${encodeURIComponent(stored.code)}`, {
      headers: { "x-veyra-relay-secret": stored.secret }, timeoutMs: 7000, noFailover: true
    });
    return {
      code: stored.code, secret: stored.secret,
      connected: status?.connected === true,
      permanent: status?.permanent === true || stored.permanent === true,
      expiresAt: status?.expiresAt || null
    };
  } catch (e) {
    if (e?.status === 401 || e?.status === 410) { B.forgetStoredRelayCreds?.(); return null; }
    return { code: stored.code, secret: stored.secret, connected: false, permanent: stored.permanent === true, expiresAt: null };
  }
}

async function relayCredentials({ fresh = false } = {}) {
  const session = B.state.session;
  if (!session?.id) {
    const stored = B.storedRelayCreds?.();
    return stored ? storedRelayStatus(stored) : null;
  }
  const cached = session.relayCode && session.relaySecret ? {
    code: String(session.relayCode),
    secret: String(session.relaySecret),
    connected: session.relayConnected === true,
    permanent: session.relayPermanent === true,
    expiresAt: session.relayExpiresAt || null
  } : null;
  // A cached relay code can outlive the server's record of it: the session it
  // belonged to idled out, the relay was revoked elsewhere, or the server
  // restarted and lost the identity. The relay command and share link must use
  // a code the server still accepts, so callers that are about to hand one out
  // pass `fresh` and take the server's answer over the cached values.
  if (cached && !fresh) { B.rememberRelayCreds?.(session); return cached; }
  try {
    const r = await api(`/api/session/${session.id}/relay`, { timeoutMs: 8000 });
    if (!r?.code || !r?.secret) return cached;
    session.relayCode = String(r.code);
    session.relaySecret = String(r.secret);
    session.relayConnected = r.connected === true;
    session.relayPermanent = r.permanent === true;
    session.relayExpiresAt = r.expiresAt || null;
    B.rememberRelayCreds?.(session);
    return { code: session.relayCode, secret: session.relaySecret, connected: session.relayConnected, permanent: session.relayPermanent, expiresAt: session.relayExpiresAt };
  } catch (e) {
    // A gone session cannot back a relay at all, and its cached code is dead:
    // report nothing rather than hand out a link that is refused on arrival.
    if (fresh && (e?.status === 404 || e?.status === 410)) return null;
    return cached;
  }
}

// The relay has two shapes: the one-line command above, and an app you install
// once that keeps itself running, updates itself, and shows what it is doing.
// The app exists for three platforms and each publishes under its own tag, so
// one list of links covers all of them instead of a card that says Windows and
// leaves a Mac or a phone guessing. Every link is the newest build of the
// platform it names: a Mac is not handed an installer it cannot run.
function relayAppCard() {
  return `
    <div class="relay-app">
      <div class="relay-app-head">
        <span class="relay-app-icon"><svg aria-hidden="true"><use href="#i-download"/></svg></span>
        <div class="relay-app-title"><b>Get the Veyra Relay app</b><span>The same relay as a program: it sits in the tray, starts when you sign in, and keeps working after a session ends — no Node, no terminal.</span></div>
        <span class="relay-app-tag">Install once</span>
      </div>
      <div class="relay-app-grid">
        <div class="relay-app-plat">
          <div class="relay-app-plat-head"><b>Windows</b><span>Windows 10 and 11 · 64-bit</span></div>
          <p class="relay-app-hint">Unsigned installer: if SmartScreen appears, choose More info, then Run anyway.</p>
          <div class="relay-app-actions">
            <a class="btn primary sm" href="${esc(RELAY_WINDOWS_URL)}" target="_blank" rel="noopener" download>Installer</a>
            <a class="btn ghost sm" href="${esc(RELAY_APP_PORTABLE_URL)}" target="_blank" rel="noopener" download>Portable .exe</a>
          </div>
        </div>
        <div class="relay-app-plat">
          <div class="relay-app-plat-head"><b>macOS</b><span>Apple silicon or Intel</span></div>
          <p class="relay-app-hint">macOS 11 or newer, not notarised. If macOS says Veyra is damaged or cannot be verified, paste this in Terminal instead of the disk image: <code>${esc(RELAY_APP_MAC_INSTALL_COMMAND)}</code></p>
          <div class="relay-app-actions">
            <a class="btn primary sm" href="${esc(RELAY_APP_MAC_ARM_URL)}" target="_blank" rel="noopener" download>Apple silicon</a>
            <a class="btn ghost sm" href="${esc(RELAY_APP_MAC_INTEL_URL)}" target="_blank" rel="noopener" download>Intel</a>
          </div>
        </div>
        <div class="relay-app-plat">
          <div class="relay-app-plat-head"><b>Android</b><span>Android 7.0 or newer</span></div>
          <p class="relay-app-hint">Open the APK, allow this one unknown source, then pair it with the code in this card.</p>
          <div class="relay-app-actions">
            <a class="btn primary sm" href="${esc(RELAY_APP_ANDROID_URL)}" target="_blank" rel="noopener" download>Download APK</a>
          </div>
        </div>
      </div>
      <div class="relay-app-foot">
        <span class="relay-app-foot-note">Every build pairs with the code above and updates itself.</span>
        <button class="btn ghost sm" data-act="relayAppNotes">What it does</button>
      </div>
    </div>`;
}

async function renderRelayCard() {
  const el = $("relayCard");
  if (!el) return;
  // Refresh before showing the command: the code on the session can be one the
  // server no longer knows, and this card is where commands and share links
  // come from. The server hands back the live code (minting one if the account's
  // identity was lost), so what the visitor copies is accepted.
  const creds = await relayCredentials({ fresh: true });
  const stored = B.storedRelayCreds?.() || null;
  if (!creds) {
    el.innerHTML = stored?.paused
      ? `<p class="muted small">Relay disconnected. It stays off across sessions and reloads until you connect it again — nothing switches back on by itself.</p>
         <div class="relay-actions"><button class="btn primary sm" data-act="reconnectRelay">Connect relay</button></div>`
      : `<p class="muted small">No relay is paired with this browser yet. Install the app below and pair it once, or start a session and copy the one-line command.</p>${relayAppCard()}`;
    return;
  }
  const command = relayCommand({ ...creds, server: API });
  if (!command) {
    el.innerHTML = `<p class="muted small">This session has no usable relay credentials. Reload the page, or sign in for a permanent relay.</p>`;
    return;
  }
  el.innerHTML = `
    <pre class="relay-command">${esc(maskRelaySecret(command))}</pre>
    <div class="relay-actions">
      <button class="btn primary sm" data-act="openVeyraChromium">Open in Veyra Chromium</button>
      <button class="btn ghost sm" data-act="copyRelayCommand">Copy command</button>
      <button class="btn ghost sm" data-act="openRelayOverview">Open relay overview</button>
      <button class="btn ghost sm" data-act="copyRelayCommandWindows">Copy for Windows</button>
      <button class="btn ghost sm" data-act="copyRelayCommandTermux">Copy for Android (Termux)</button>
      <button class="btn ghost sm" data-act="copyRelayShareLink">Copy share link</button>
      <a class="btn ghost sm" href="${esc(RELAY_SCRIPT_URL)}" target="_blank" rel="noopener" download>Download script</a>
      <a class="btn ghost sm" href="${esc(RELAY_WINDOWS_URL)}" target="_blank" rel="noopener" download>Download for Windows</a>
      <button class="btn ghost sm" data-act="disconnectRelay">Disconnect relay</button>
      ${creds.permanent ? `<button class="btn danger sm" data-act="revokeRelay">Turn off relay</button>` : ""}
    </div>
    <p class="muted small relay-note">${esc(relayStatusText(creds))} This relay stays connected across sessions and reloads, and only Disconnect relay ends it. Paste it in Terminal on the machine whose connection the site should see. On a phone, install Termux and use the Android command; it installs Node if needed and the relay holds its own wake lock. The secret is masked here and copied in full. ${esc(relayLifetimeText(creds))}</p>
    ${relayAppCard()}`;
}

// What the Windows app adds over the one-line command, in the same plain
// dialog style as the VPN node guide. Links point at the same release the card
// downloads from, so nothing here can drift from the files it describes.
function showRelayAppGuide() {
  const modal = document.createElement("dialog");
  modal.className = "vpn-node-guide relay-guide";
  modal.innerHTML = `
    <form method="dialog" class="relay-guide-form">
      <div class="relay-guide-head">
        <span class="relay-guide-icon"><svg aria-hidden="true"><use href="#i-download"/></svg></span>
        <div>
          <h2>Veyra Relay</h2>
          <p>The relay as a program instead of a command you keep running — for Windows, macOS and Android.</p>
        </div>
      </div>
      <div class="relay-guide-body">
        <section class="relay-guide-section">
          <h3>What it does</h3>
          <ul class="relay-guide-list">
            <li>Pairs once with this account, then starts when you sign in and waits in the tray — or, on a phone, as a notification you can see is running.</li>
            <li>Keeps running after the browsing session that paired it ends, so pages stay on your connection.</li>
            <li>Shows a status window: the tunnel, the computers on this relay code, and what each one is doing.</li>
            <li>Checks for updates itself, downloads the new build, and restarts into it when you press Restart and install.</li>
            <li>Relay VPN and downloads: files fetched through your relay land on your computer or phone, not in the browser.</li>
          </ul>
        </section>
        <section class="relay-guide-section">
          <h3>Which file</h3>
          <dl class="relay-guide-files">
            <div><dt>Windows</dt><dd><b>Installer</b> installs it for this user, adds it to Startup, and can be uninstalled from Windows settings. The <b>Portable</b> build is the same program as one file, for a USB stick or a machine you do not want to install to.</dd></div>
            <div><dt>macOS</dt><dd><b>Apple silicon or Intel</b> is a disk image: open it, drag Veyra into Applications, then right-click and Open the first time because the build is not notarised.</dd></div>
            <div><dt>Android</dt><dd><b>APK</b> installs the relay itself on the phone. It downloads to the phone, opens what it saved, and holds a session with no time limit while the phone is carrying it.</dd></div>
          </dl>
        </section>
      </div>
      <div class="relay-guide-actions">
        <a class="btn ghost" href="${esc(RELAY_APP_ANDROID_URL)}" target="_blank" rel="noopener" download>Android APK</a>
        <a class="btn ghost" href="${esc(RELAY_APP_MAC_ARM_URL)}" target="_blank" rel="noopener" download>macOS</a>
        <a class="btn ghost" href="${esc(RELAY_APP_PORTABLE_URL)}" target="_blank" rel="noopener" download>Portable .exe</a>
        <a class="btn" href="${esc(RELAY_WINDOWS_URL)}" target="_blank" rel="noopener" download>Windows installer</a>
        <button type="button" class="btn ghost" id="relayAppClose">Close</button>
      </div>
    </form>`;
  document.body.appendChild(modal);
  modal.querySelector("#relayAppClose")?.addEventListener("click", () => { modal.close(); modal.remove(); });
  modal.addEventListener("close", () => modal.remove());
  modal.showModal();
}

async function decodeVeyraNodeCode(input) {
  const parts = String(input || "").trim().split(".");
  if (parts.length !== 3 || parts[0] !== "VNODE1") throw new Error("unrecognised format");
  const body = parts[1], expected = parts[2].toLowerCase();
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  const actual = [...bytes].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 16);
  if (actual !== expected) throw new Error("checksum failed");
  let payload;
  try {
    const raw = atob(body.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - body.length % 4) % 4));
    payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0))));
  } catch { throw new Error("invalid payload"); }
  if (payload.v !== 1 || !payload.expiresAt || Date.now() >= Number(payload.expiresAt)) throw new Error("code expired");
  if (payload.type !== "socks5" || !/^socks5:\/\//i.test(String(payload.server || ""))) throw new Error("unsupported node profile");
  if (!payload.username || !payload.password) throw new Error("missing credentials");
  return payload;
}

function showVeyraNodeGuide() {
  const modal = document.createElement("dialog");
  modal.className = "vpn-node-guide";
  modal.innerHTML = `
    <form method="dialog" style="max-width:640px;padding:0">
      <div style="padding:28px 32px">
        <h2 style="margin:0 0 4px;font-size:20px">Run a VeyraVPN Node at home</h2>
        <p class="muted" style="margin:0 0 20px;font-size:14px">Route Veyra traffic through your own home/VPS IP instead of a datacenter. No VPN provider needed.</p>

        <div style="background:#1a1d24;border:1px solid #2a2e36;border-radius:12px;padding:20px;margin-bottom:16px">
          <h3 style="font-size:15px;margin:0 0 12px">Quick start</h3>
          <ol style="margin:0;padding-left:20px;line-height:1.8;font-size:13px;color:#aab5c4">
            <li>Install Node.js 18+ on any machine (home server, VPS, Raspberry Pi)</li>
            <li>Download <code style="background:#0d0f13;padding:2px 6px;border-radius:4px">veyra-node.js</code> from the <a href="https://github.com/HomekidChud/VeyraServer" target="_blank" rel="noopener" style="color:var(--accent)">VeyraServer repo</a></li>
            <li>Run: <code style="background:#0d0f13;padding:2px 6px;border-radius:4px">node veyra-node.js</code></li>
            <li>Copy the temporary <code style="background:#0d0f13;padding:2px 6px;border-radius:4px">VNODE1.…</code> code it prints</li>
            <li>Use <b>Paste Veyra Node code</b> below; it expires automatically</li>
          </ol>
        </div>

        <div style="background:#1a1d24;border:1px solid #2a2e36;border-radius:12px;padding:20px;margin-bottom:16px">
          <h3 style="font-size:15px;margin:0 0 8px">What it does</h3>
          <p style="margin:0;font-size:13px;color:#aab5c4;line-height:1.5">Runs a lightweight SOCKS5 proxy on your machine. Veyra routes proxy, crawler, and Chromium traffic through it. Your exit IP is your home/VPS IP, not Render's datacenter IP — which helps with sites that block cloud IPs.</p>
        </div>

        <div style="background:#1a1d24;border:1px solid #2a2e36;border-radius:12px;padding:20px;margin-bottom:16px">
          <h3 style="font-size:15px;margin:0 0 8px">Options</h3>
          <pre style="margin:0;font-size:12px;color:#aab5c4;white-space:pre-wrap">node veyra-node.js --port=1080 --user=veyra --name="Home Node" --region=UK
node veyra-node.js --print-json   # Print Veyra import JSON and exit</pre>
        </div>

        <div style="background:#1a1d24;border:1px solid #2a2e36;border-radius:12px;padding:20px;margin-bottom:20px">
          <h3 style="font-size:15px;margin:0 0 8px">Find your public IP</h3>
          <p style="margin:0;font-size:13px;color:#aab5c4;line-height:1.5">Open <a href="https://ifconfig.me" target="_blank" rel="noopener" style="color:#7cc4ff">ifconfig.me</a> in this machine's browser. No command is needed, so it works whether or not curl is installed.</p>
        </div>

        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="btn ghost" id="vpnNodeClose">Close</button>
          <a class="btn" href="https://github.com/HomekidChud/VeyraServer/raw/main/veyra-node.js" target="_blank" rel="noopener" download>Download veyra-node.js</a>
        </div>
      </div>
    </form>
  `;
  document.body.appendChild(modal);
  modal.querySelector("#vpnNodeClose").onclick = () => modal.close();
  modal.addEventListener("close", () => modal.remove());
  modal.showModal();
}

export function initSettings(b) {
  B = b;
  hooks.renderSettings = section => render(section || "");
  const nav = $("settingsNav"), body = $("settingsBody");
  const goSection = id => {
    const t = B.activeTab(); if (!t || t.view !== "settings") return;
    $("settingsSearch").value = "";

    B.openInternal("settings", { tab: t, section: id });
  };
  nav.addEventListener("click", e => { const s = e.target.closest("[data-snav]"); if (s) goSection(s.dataset.snav); });
  body.addEventListener("click", e => { const s = e.target.closest("[data-snav]"); if (s) { e.preventDefault(); goSection(s.dataset.snav); } }, true);
  body.addEventListener("click", e => {
    const pin = e.target.closest("[data-deck-pin]");
    if (!pin) return;
    const id = pin.dataset.deckPin;
    const byId = new Map(visibleSections().map(s => [s.id, s]));
    if (!byId.has(id)) return;
    const pins = settingsPins(settings.deckPins, byId.keys());
    const pressed = !pins.includes(id);
    settings.deckPins = pressed ? [...pins, id] : pins.filter(key => key !== id);
    saveSettings({ refresh: false });
    pin.setAttribute("aria-pressed", String(pressed));
    pin.setAttribute("aria-label", `${pressed ? "Unpin" : "Pin"} ${byId.get(id).label}`);
    syncPinLists(byId, settings.deckPins);
    syncCurrentNav(nav, searchIndex ? null : curSection());
  });
  body.addEventListener("change", e => {
    const el = e.target.closest("[data-set]");
    if (el && el.type !== "text" && el.type !== "password" && el.type !== "url") setValue(el);
    if (e.target.matches("[data-shortcut-category]")) filterShortcuts(e.target.closest(".shortcuts-panel"));
  });
  body.addEventListener("input", e => {
    if (e.target.matches("[data-shortcut-filter]")) filterShortcuts(e.target.closest(".shortcuts-panel"));
  });
  body.addEventListener("change", e => {
    const profile = e.target.closest("[data-performance-mode]");
    if (profile?.checked) B.setPerformanceMode(profile.value);
    const quality = e.target.closest("[data-stream-quality]");
    if (quality) {
      const preset = streamPreset(quality.value);
      settings.streamQuality = preset;
      save("veyra-settings", settings);
      quality.closest("[data-section]").querySelector("[data-stream-description]").textContent = STREAM_PRESETS[preset].description;
    }
  });
  body.addEventListener("input", debounce(e => { const el = e.target.closest("[data-set]"); if (el?.isConnected && ["text", "password", "url"].includes(el.type)) setValue(el); }, 450));
  wireStudio(body, () => { if (B.activeTab()?.view === "settings") render(curSection()); });
  body.addEventListener("click", async e => {
    const connection = e.target.closest("[data-test-connection]");
    if (connection) {
      const output = body.querySelector("[data-connection-result]");
      connection.disabled = true;
      output.textContent = "Testing Veyra connection…";
      const ctl = new AbortController();
      const observer = new MutationObserver(() => { if (!connection.isConnected) ctl.abort(); });
      observer.observe(body, { childList: true, subtree: true });
      try {
        const result = await measureVeyraConnection(API, { request: rawFetch, signal: ctl.signal });
        if (!connection.isConnected) return;
        const timing = result.median === null ? `Round trip unavailable (${result.samples}/3 checks answered).`
          : `Median ${result.median} ms · ${result.spread} ms spread across 3 checks.`;
        const mode = result.availability === false ? "Chromium is disabled on this server; Fast Proxy is unaffected."
          : result.availability === true ? "Chromium is enabled on this server." : "Chromium availability could not be checked.";
        output.textContent = `${timing} ${mode}`;
      } finally { observer.disconnect(); connection.disabled = false; }
      return;
    }
    const park = e.target.closest("[data-park-tab]");
    if (park) {
      const tab = B.activeTab();
      if (await B.parkTab(park.dataset.parkTab)) {
        if (B.activeTab() === tab && tab?.view === "settings" && body.contains(park)) {
          render(curSection()); body.querySelector("[data-performance-refresh]")?.focus();
        }
      }
      return;
    }
    const wake = e.target.closest("[data-wake-tab]");
    if (wake) { B.switchTab(wake.dataset.wakeTab); return; }
    if (e.target.closest("[data-performance-refresh]")) { render(curSection()); body.querySelector("[data-performance-refresh]")?.focus(); return; }
    const a = e.target.closest("[data-act]"); if (a) { e.preventDefault(); act(a.dataset.act, a); return; }
    const rb = e.target.closest("[data-rebind]"); if (rb) { startRebind(rb); return; }
    const guide = e.target.closest("[data-guide]"); if (guide) { openGuide(guide.dataset.guide, guide); return; }

    const vc = e.target.closest("[data-vpn-connect]"); if (vc) { const pid = vc.dataset.vpnConnect; try { await B.connectVpn(pid); toast("VPN connected"); } catch(err) { toast(err.message, { kind: "err" }); } renderVpnList(); return; }
    const vd = e.target.closest("[data-vpn-delete]"); if (vd) { const pid = vd.dataset.vpnDelete; try { await api(`/api/vpn/custom/${encodeURIComponent(pid)}`, { method: "DELETE" }); toast("VPN profile removed"); } catch(e) { toast(`Failed: ${e.message}`, { kind: "err" }); } renderVpnList(); return; }
    const vt = e.target.closest("[data-vpn-test]"); if (vt) { const pid = vt.dataset.vpnTest; try { const r = await api("/api/vpn/test", { method: "POST", json: { profileId: pid } }); toast(r.healthy ? `Healthy (${r.latencyMs}ms, IP: ${r.exitIp || "?"})` : `Failed: ${r.lastError || "unreachable"}`, { kind: r.healthy ? "ok" : "err" }); } catch(e) { toast(`Test failed: ${e.message}`, { kind: "err" }); } return; }
  });
  $("settingsSearch").addEventListener("input", debounce(() => { if (B.activeTab()?.view === "settings") render(curSection(), true); }, 75));
  $("settingsSearch").addEventListener("keydown", e => { if (e.key === "Escape" && e.target.value) { e.preventDefault(); e.target.value = ""; render(curSection()); } });
  hooks.onSessionTickSettings = clock => {
    if (document.hidden || B.activeTab()?.view !== "settings") return;
    const el = $("setSessLeft"), text = `${clock} left`;
    if (el && el.textContent !== text) el.textContent = text;
  };
}
