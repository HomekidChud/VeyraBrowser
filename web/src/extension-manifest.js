const str = (v, max) => String(v ?? "").trim().slice(0, max);
const arr = v => Array.isArray(v) ? v : [];

import { prepareScript, buildExtensionPage, parseServerList } from "./extension-bundle.js?v=8.48.0-ext-panel";

export const RUN_AT_VALUES = ["document_start", "document_end", "document_idle"];

export const SUPPORTED_PERMISSIONS = new Set(["storage", "unlimitedStorage", "alarms", "contextMenus", "activeTab", "tabs", "scripting", "sidePanel"]);

export const DENIED_PERMISSIONS = new Set([
  "nativeMessaging", "cookies", "webRequest", "webRequestBlocking", "webRequestAuthProvider",
  "debugger", "management", "proxy", "privacy", "downloads", "downloads.ui", "identity",
  "platformKeys", "documentScan", "certificateProvider", "fileBrowserHandler", "mediaRouter",
  "tts", "ttsEngine", "usb", "serial", "bluetooth", "bluetoothLowEnergy", "declarativeNetRequest"
]);

export function classifyPermissions(list) {
  const granted = [], denied = [], unsupported = [];
  for (const raw of arr(list)) {
    const p = String(raw);
    if (SUPPORTED_PERMISSIONS.has(p)) granted.push(p);
    else if (DENIED_PERMISSIONS.has(p)) denied.push(p);
    else unsupported.push(p);
  }
  return { granted, denied, unsupported };
}

export const FOLDER_LIMITS = { maxFiles: 50000, maxFileKb: 512 * 1024, maxBinaryKb: 64 * 1024, maxTotalKb: 4 * 1024 * 1024 };

// A single packaged bundle (one JSON file holding a manifest plus every file)
// has to be read into memory before it can be parsed, so it gets its own cap.
// 16 MB covers Tampermonkey-class extensions (~6 MB) while still refusing
// pathological uploads; the unpacked-folder path is governed by FOLDER_LIMITS.
export const PACKAGE_LIMITS = { maxBytes: 16 * 1024 * 1024 };
// Package files can legitimately contain the string "==UserScript==" (for
// example Tampermonkey ships the marker in its own source). Sniffing the whole
// file therefore misread a JSON extension bundle as a userscript and rejected
// it for exceeding the userscript size cap. Trust a .user.js name, and only
// content-sniff when the payload is clearly not JSON.
export function isUserscriptUpload(name, text) {
  if (/\.user\.js$/i.test(String(name || ""))) return true;
  if (/^\s*[\[{]/.test(String(text || ""))) return false;
  return /==UserScript==/i.test(String(text || ""));
}
export function packageSizeError(size) {
  if (!(size > PACKAGE_LIMITS.maxBytes)) return "";
  return `That package is too large (${Math.round(PACKAGE_LIMITS.maxBytes / 1048576)} MB max).`;
}

const JUNK_FOLDER = /(^|\/)(\.git|__MACOSX|node_modules|\.DS_Store|\.idea|\.vscode)(\/|$)/i;

export function isBinaryPath(p) {
  return /\.(?:png|jpe?g|gif|webp|bmp|ico|avif|woff2?|ttf|otf|eot|mp3|wav|ogg|mp4|webm)$/i.test(String(p || ""));
}

export function readExtensionFolder(entries) {
  const clean = [];
  for (const e of arr(entries)) {
    const p = String(e?.path || "").replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
    if (!p || JUNK_FOLDER.test(p) || /\.(?:zip|crx|apk)$/i.test(p)) continue;
    const content = typeof e?.dataUrl === "string" && e.dataUrl.startsWith("data:")
      ? e.dataUrl
      : typeof e?.text === "string" ? e.text : null;
    if (content == null) continue;
    clean.push({ path: p, content });
  }
  if (!clean.length) throw new Error("The folder doesn't contain any readable files.");
  if (clean.length > FOLDER_LIMITS.maxFiles) throw new Error(`Too many files (${clean.length}); Veyra reads at most ${FOLDER_LIMITS.maxFiles} files per extension.`);

  let root = "";
  if (!clean.some(e => e.path === "manifest.json")) {
    const cands = [...new Set(clean
      .filter(e => /(^|\/)manifest\.json$/.test(e.path) && (e.path.match(/\//g) || []).length <= 2)
      .map(e => e.path.slice(0, e.path.length - "manifest.json".length)))];
    if (cands.length === 1) root = cands[0];
    else if (cands.length > 1) throw new Error("The folder contains more than one manifest.json — pick the extension's own folder.");
    else throw new Error("No manifest.json found in that folder.");
  }

  const files = {};
  const skipped = [];
  let total = 0;
  for (const e of clean) {
    if (root && !e.path.startsWith(root)) continue;
    const rel = root ? e.path.slice(root.length) : e.path;
    const binary = e.content.startsWith("data:");
    if (binary && e.content.length > FOLDER_LIMITS.maxBinaryKb * 1024 && rel !== "manifest.json") { skipped.push(rel); continue; }
    if (e.content.length > FOLDER_LIMITS.maxFileKb * 1024) {
      // Oversized images/fonts/media are optional extras: drop them instead of refusing the whole extension.
      if (binary && rel !== "manifest.json") { skipped.push(rel); continue; }
      throw new Error(`File "${e.path}" is larger than ${FOLDER_LIMITS.maxFileKb} KB.`);
    }
    total += e.content.length;
    files[rel] = e.content;
  }
  if (total > FOLDER_LIMITS.maxTotalKb * 1024) throw new Error(`The unpacked extension is too large (${Math.round(total / 1024)} KB; ${FOLDER_LIMITS.maxTotalKb} KB max).`);

  let manifest = null;
  try { manifest = JSON.parse(files["manifest.json"]); } catch { throw new Error("manifest.json is not valid JSON."); }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw new Error("manifest.json must contain a JSON object.");
  return { manifest, files, rootPath: root, skipped };
}

function expandPlaceholders(message, placeholders) {
  if (!placeholders || typeof placeholders !== "object") return message;
  const table = {};
  for (const [name, def] of Object.entries(placeholders)) if (def && typeof def.content === "string") table[name.toLowerCase()] = def.content;
  return message.replace(/\$([A-Za-z0-9_@]+)\$/g, (whole, name) => Object.prototype.hasOwnProperty.call(table, name.toLowerCase()) ? table[name.toLowerCase()] : whole);
}

function loadLocaleMessages(files, locale) {
  const raw = files[`_locales/${locale}/messages.json`];
  if (typeof raw !== "string") return null;
  try {
    const m = JSON.parse(raw);
    if (!m || typeof m !== "object" || Array.isArray(m)) return null;
    const out = {};
    for (const [k, v] of Object.entries(m)) if (v && typeof v === "object" && typeof v.message === "string") out[k] = expandPlaceholders(v.message, v.placeholders);
    return out;
  } catch { return null; }
}

function substituteMessages(value, messages) {
  return String(value ?? "").replace(/__MSG_([A-Za-z0-9_@]+)__/g, (whole, k) =>
    messages && Object.prototype.hasOwnProperty.call(messages, k) ? messages[k] : whole);
}

function resolveLocaleMessages(files, defaultLocale) {
  if (!defaultLocale) return null;
  return loadLocaleMessages(files, defaultLocale)
    || loadLocaleMessages(files, defaultLocale.split(/[-_]/)[0])
    || loadLocaleMessages(files, "en")
    || loadLocaleMessages(files, "en_US");
}

export function isHostPattern(p) {
  const v = String(p || "");
  return v === "<all_urls>" || v.includes("://") || v.includes("/") || v.startsWith("*.");
}

export function patternMatchesUrl(rawPattern, rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { return false; }
  const pattern = String(rawPattern || "").trim().toLowerCase();
  if (pattern === "<all_urls>" || pattern === "*") return /^https?:$/.test(url.protocol);
  const parsed = pattern.match(/^(?:(\*|https?):\/\/)?([^/]+)(\/.*)?$/);
  if (!parsed) return false;
  const [, scheme = "*", host = "", path = "/*"] = parsed;
  if (scheme !== "*" && url.protocol !== `${scheme}:`) return false;
  const hostname = url.hostname.toLowerCase();
  const hostOk = host === "*" ? true
    : host.startsWith("*.") ? hostname === host.slice(2) || hostname.endsWith(`.${host.slice(2)}`)
    : hostname === host || hostname === `www.${host}`;
  if (!hostOk) return false;
  const re = new RegExp(`^${path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
  return re.test(url.pathname + url.search);
}

export function matchesUrl(patterns, rawUrl, excludes = []) {
  const list = arr(patterns).length ? arr(patterns) : ["<all_urls>"];
  if (excludes.some(x => patternMatchesUrl(x, rawUrl))) return false;
  return list.some(p => patternMatchesUrl(p, rawUrl));
}

function manifestId(name, version) {
  const seed = `${name}:${version}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`;
  let h1 = 0x811c9dc5, h2 = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h1 = (h1 ^ seed.charCodeAt(i)) * 16777619 % 0x100000000;
    h2 = (h2 + seed.charCodeAt(i) * 31) % 0x100000000;
  }
  const rand = Math.random().toString(36).slice(2, 10).replace(/[^a-z]/g, "");
  return "chrome-" + (h1.toString(36) + h2.toString(36)).replace(/[^a-z0-9]/g, "").slice(0, 24).padEnd(20, "0") + rand.slice(0, 6);
}

function readFiles(files, paths, what, strict) {
  const out = [];
  for (const p of arr(paths)) {
    const code = files[String(p)];
    if (typeof code !== "string") {
      if (strict) throw new Error(`Missing ${what}: ${p}`);
      return null;
    }
    out.push(code);
  }
  return out;
}

/**
 * Parse a Chrome MV2/MV3 manifest into a Veyra extension record.
 * Throws for fatal problems (bad manifest shape, missing content script or
 * background files, remote dependencies). Collects recoverable issues in
 * `warnings` (dangerous permissions, unsupported metadata, etc.) — the caller
 * shows those as a badge instead of blocking install.
 */
export function parseChromeManifest(manifest, files = {}) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw new Error("The extension manifest must be a JSON object.");
  const mv = Number(manifest.manifest_version);
  if (mv !== 2 && mv !== 3) {
    if (mv === 1) throw new Error("Manifest version 1 is obsolete; Veyra supports Chrome MV2 and MV3 extensions.");
    throw new Error(`Unsupported manifest_version ${str(manifest.manifest_version, 20) || "(missing)"}; Veyra supports Chrome MV2 and MV3 extensions.`);
  }
  const warnings = [];

  const defaultLocale = str(manifest.default_locale, 40);
  let messages = null;
  if (defaultLocale) {
    messages = resolveLocaleMessages(files, defaultLocale);
    if (!messages) warnings.push(`No _locales messages found for default_locale "${defaultLocale}"; __MSG_ keys stay literal.`);
  }
  const name = substituteMessages(str(manifest.name, 80), messages);
  if (!name) throw new Error("The extension manifest is missing a name.");
  const version = str(manifest.version, 20);
  if (!version) warnings.push("Manifest has no version; defaulting to 1.0.0.");

  const icons = {};
  const iconData = {};
  for (const [size, path] of Object.entries(manifest.icons && typeof manifest.icons === "object" ? manifest.icons : {})) {
    icons[size] = String(path);
    const content = files[String(path)];
    if (typeof content !== "string") { warnings.push(`Icon file "${path}" is missing from the bundle.`); continue; }
    if (content.startsWith("data:")) iconData[size] = content;
    else if (/\.svg$/i.test(String(path))) iconData[size] = "data:image/svg+xml," + encodeURIComponent(content.slice(0, 65536));
  }

  const contentScripts = [];
  const matchSet = new Set(), excludeSet = new Set(), cssParts = [], jsParts = [];
  for (const group of arr(manifest.content_scripts)) {
    if (!group || typeof group !== "object") continue;
    const matches = arr(group.matches).map(String).slice(0, 30);
    const excludeMatches = arr(group.exclude_matches).map(String).slice(0, 30);
    const js = readFiles(files, group.js, "content script", true);
    const css = readFiles(files, group.css, "stylesheet", true);
    let runAt = "document_idle";
    if (group.run_at != null) {
      if (RUN_AT_VALUES.includes(group.run_at)) runAt = group.run_at;
      else warnings.push(`Unsupported run_at "${group.run_at}"; using document_idle.`);
    }
    const allFrames = !!group.all_frames;
    if (allFrames) warnings.push("all_frames is requested, but Veyra injects content scripts into the top frame only.");
    if (group.match_about_blank) warnings.push("match_about_blank is not supported; about:blank frames are not injected.");
    contentScripts.push({ matches, excludeMatches, js, css, runAt, allFrames, matchAboutBlank: !!group.match_about_blank });
    matches.forEach(m => matchSet.add(m));
    excludeMatches.forEach(m => excludeSet.add(m));
    cssParts.push(...css);
    jsParts.push(...js);
  }

  let background = null;
  const bg = manifest.background;
  if (bg && typeof bg === "object") {
    if (mv === 3 && bg.service_worker) {
      const code = readFiles(files, [bg.service_worker], "background service worker", true)[0];
      let bundled = code;
      try { bundled = prepareScript(files, String(bg.service_worker)); } catch (e) { warnings.push(`Service worker could not be bundled: ${e.message}`); }
      background = { kind: "service_worker", serviceWorker: String(bg.service_worker), type: String(bg.type || "classic"), scripts: [bundled] };
      if (/\bimportScripts\s*\(\s*["']/.test(code)) warnings.push("importScripts() calls were inlined into the background worker.");
    } else if (arr(bg.scripts).length) {
      if (mv === 3) warnings.push("MV3 manifests should use background.service_worker; treating background.scripts as classic scripts.");
      const scripts = readFiles(files, bg.scripts, "background script", true);
      background = { kind: "scripts", serviceWorker: null, type: "classic", scripts };
      if (bg.page) warnings.push("background.page is not supported; background scripts run in a sandboxed worker instead.");
      if (bg.persistent === false) warnings.push("MV2 event pages (persistent: false) run like normal background workers in Veyra.");
    } else if (bg.page) {
      throw new Error("background.page is not supported; provide background.scripts or a service_worker instead.");
    }
  }

  const actionPopup = (manifest.action || manifest.browser_action)?.default_popup;
  const optionsPath = manifest.options_ui?.page || manifest.options_page || null;
  // MV3 side_panel (and the Firefox-shaped sidebar_action) is a full-height
  // docked surface, not a popup: same build, different slot in the host.
  const sidePanelPath = manifest.side_panel?.default_path || manifest.sidebar_action?.default_panel || null;
  const pageSources = {};
  const pages = {};
  for (const [slot, spec] of [["popup", actionPopup], ["options", optionsPath], ["sidepanel", sidePanelPath]]) {
    if (!spec) continue;
    // Manifest paths may carry a query (?view=settings) or hash; the file is
    // resolved without it, and the rest is replayed into location.
    const [path, ...rest] = String(spec).split(/[?#]/);
    const query = String(spec).includes("?") ? rest.join("?") : "";
    const built = buildExtensionPage(files, path);
    if (!built) { warnings.push(`The ${slot} page "${spec}" is missing from the bundle.`); continue; }
    warnings.push(...built.warnings);
    pages[slot] = { path, query, html: built.html, css: built.css, scripts: built.scripts, assets: built.assets };
  }
  const serverFile = Object.keys(files).find(k => /(^|\/)veyra-servers\.json$/.test(k));
  const servers = serverFile ? parseServerList(files[serverFile]) : [];
  if (!contentScripts.length && !background && !Object.keys(pages).length && !manifest.action && !manifest.browser_action) throw new Error("This manifest has no supported content scripts, styles, or background code.");


  const permList = arr(manifest.permissions).map(String);
  const optionalList = arr(manifest.optional_permissions).map(String);
  const hostPatterns = permList.filter(isHostPattern);
  const apiPerms = permList.filter(p => !isHostPattern(p));
  const hosts = [...new Set([...arr(mv === 3 ? manifest.host_permissions : []).map(String), ...hostPatterns])].slice(0, 30);
  const classified = classifyPermissions(apiPerms);
  const optionalClassified = classifyPermissions(optionalList);
  for (const p of classified.denied) warnings.push(`Permission "${p}" is disabled: this API is dangerous or impossible inside Veyra, so the extension installs without it.`);
  for (const p of [...new Set([...classified.unsupported, ...optionalClassified.unsupported])]) warnings.push(`Permission "${p}" has no Veyra implementation; calls to that API throw a helpful error.`);
  const denied = [...new Set([...classified.denied, ...optionalClassified.denied])];

  const war = arr(manifest.web_accessible_resources).map(r => r && typeof r === "object"
    ? { resources: arr(r.resources).map(String), matches: arr(r.matches).map(String) }
    : String(r));
  const warPaths = [];
  for (const r of war) {
    if (typeof r === "string") warPaths.push(r);
    else for (const res of r.resources) warPaths.push(res);
  }
  const resources = {};
  let resBytes = 0;
  for (const p of [...new Set(warPaths)].slice(0, 40)) {
    const content = files[p];
    if (typeof content !== "string") { if (p !== "") warnings.push(`Web-accessible resource "${p}" is missing from the bundle.`); continue; }
    if (resBytes + content.length > 250000) { warnings.push("Too many web-accessible resources to embed; some runtime.getURL() paths will not resolve."); break; }
    resources[p] = content;
    resBytes += content.length;
  }

  const actionMeta = manifest.action || manifest.browser_action || null;
  const actionIcons = typeof actionMeta?.default_icon === "string" ? { 16: actionMeta.default_icon } : actionMeta?.default_icon;
  const actionIconData = {};
  for (const [size, path] of Object.entries(actionIcons && typeof actionIcons === "object" ? actionIcons : {})) {
    if (!/^[1-9]\d{0,3}$/.test(size) || typeof path !== "string" || !Object.hasOwn(files, path)) continue;
    const content = files[path];
    if (typeof content !== "string") continue;
    if (content.startsWith("data:")) actionIconData[size] = content;
    else if (/\.svg$/i.test(path)) actionIconData[size] = "data:image/svg+xml," + encodeURIComponent(content.slice(0, 65536));
  }
  const action = actionMeta && typeof actionMeta === "object" ? {
    defaultTitle: substituteMessages(str(actionMeta.default_title, 100), messages),
    defaultIcon: typeof actionIcons === "object" ? actionIcons : null,
    iconData: actionIconData,
    defaultPopup: actionMeta.default_popup ? String(actionMeta.default_popup) : null
  } : null;
  if (action?.defaultPopup && !pages.popup) warnings.push("The action popup could not be loaded.");

  if (manifest.devtools_page) warnings.push("devtools_page is not supported.");
  const commands = {};
  for (const [cname, c] of Object.entries(manifest.commands && typeof manifest.commands === "object" ? manifest.commands : {}).slice(0, 20)) {
    const key = c?.suggested_key;
    const suggested = typeof key === "string" ? key : (key?.default || key?.windows || key?.linux || "");
    commands[cname] = { description: substituteMessages(str(c?.description, 120), messages), suggestedKey: String(suggested || "") };
  }
  const omnibox = manifest.omnibox?.keyword ? { keyword: str(manifest.omnibox.keyword, 30) } : null;
  if (manifest.externally_connectable) warnings.push("externally_connectable is not supported.");

  const minimumChromeVersion = str(manifest.minimum_chrome_version, 12);
  const minVer = parseInt(minimumChromeVersion, 10);
  if (Number.isFinite(minVer) && minVer > 120) warnings.push(`The extension requires Chrome >= ${minVer}; some APIs it uses may be missing from the Veyra shim.`);

  return {
    id: manifestId(name, version),
    kind: "chrome",
    manifestVersion: mv,
    name,
    version: version || "1.0.0",
    description: substituteMessages(str(manifest.description, 300), messages) || `Imported Chrome MV${mv} extension`,
    pages, commands, omnibox, servers,
    icons, iconData,
    contentScripts,
    css: cssParts.join("\n"),
    script: jsParts.join("\n\n"),
    matches: [...matchSet].slice(0, 30),
    excludeMatches: [...excludeSet].slice(0, 30),
    background,
    permissions: {
      granted: classified.granted,
      denied,
      unsupported: [...new Set([...classified.unsupported, ...optionalClassified.unsupported])],
      optional: optionalList
    },
    hostPermissions: hosts,
    webAccessibleResources: war,
    resources,
    i18n: { defaultLocale: defaultLocale || "en", messages: messages || {} },
    action,
    minimumChromeVersion,
    warnings,
    enabled: true,
    installedAt: Date.now(),
    source: "browser-manifest",
    verified: false,
    publisher: "Local import",
    author: str(manifest.author, 100)
  };
}

export function buildContentScriptShim(ext) {
  const manifest = {
    manifest_version: ext.manifestVersion,
    name: ext.name,
    version: ext.version,
    description: ext.description,
    permissions: [...(ext.permissions?.granted || []), ...(ext.permissions?.unsupported || [])],
    host_permissions: ext.hostPermissions || []
  };
  return `var chrome = (function () {
  var EXT_ID = ${JSON.stringify(ext.id)};
  var MANIFEST = ${JSON.stringify(manifest)};
  var RESOURCES = ${JSON.stringify(ext.resources || {})};
  var MESSAGES = ${JSON.stringify(ext.i18n?.messages || {})};
  var NS = "veyra-ext:" + EXT_ID + ":";
  var here = function () { return typeof location !== "undefined" ? location.href : ""; };

  // ---- storage backend: page-localStorage, namespaced per extension ----
  var ls = null;
  try { ls = globalThis.localStorage; ls.getItem(NS + "local"); } catch (e) { ls = null; }
  var mem = { local: {}, sync: {} };
  function readStore(area) {
    if (ls) { try { var raw = ls.getItem(NS + area); var v = raw ? JSON.parse(raw) : null; if (v && typeof v === "object") return v; } catch (e) {} }
    return mem[area];
  }
  function writeStore(area, value) {
    mem[area] = value;
    if (ls) { try { ls.setItem(NS + area, JSON.stringify(value)); } catch (e) {} }
  }
  function bytesOf(value) { try { return JSON.stringify(value).length; } catch (e) { return 0; } }
  function storageArea(area, quota) {
    return {
      get: function (keys, cb) {
        var store = readStore(area), out = {};
        if (keys == null) { out = {}; for (var k in store) out[k] = store[k]; }
        else if (typeof keys === "string") { if (Object.prototype.hasOwnProperty.call(store, keys)) out[keys] = store[keys]; }
        else if (Array.isArray(keys)) { for (var i = 0; i < keys.length; i++) if (Object.prototype.hasOwnProperty.call(store, keys[i])) out[keys[i]] = store[keys[i]]; }
        else if (typeof keys === "object") { out = {}; for (var k2 in keys) out[k2] = keys[k2]; for (var k3 in store) if (k3 in out) out[k3] = store[k3]; }
        if (typeof cb === "function") { cb(out); return undefined; }
        return Promise.resolve(out);
      },
      set: function (items, cb) {
        var store = readStore(area);
        for (var k in items) store[k] = items[k];
        if (area === "sync" && bytesOf(store) > quota) throw new Error("chrome.storage.sync quota exceeded (" + quota + " bytes max in Veyra).");
        writeStore(area, store);
        if (typeof cb === "function") cb();
        return undefined;
      },
      remove: function (keys, cb) {
        var store = readStore(area);
        (Array.isArray(keys) ? keys : [keys]).forEach(function (k) { delete store[k]; });
        writeStore(area, store);
        if (typeof cb === "function") cb();
        return undefined;
      },
      clear: function (cb) {
        writeStore(area, {});
        if (typeof cb === "function") cb();
        return undefined;
      },
      getBytesInUse: function (keys, cb) {
        var store = readStore(area), total = 0;
        if (keys == null) total = bytesOf(store);
        else (Array.isArray(keys) ? keys : [keys]).forEach(function (k) { total += bytesOf(store[k] == null ? null : store[k]); });
        if (typeof cb === "function") { cb(total); return undefined; }
        return Promise.resolve(total);
      }
    };
  }

  // ---- runtime messaging (same-page listeners; remote pages cannot reach
  //      Veyra's background worker, so sendMessage behaves like Chrome with
  //      no other end connected) ----
  var listeners = new Set();
  var lastError = null;
  // Content scripts inside the proxy frame can reach the extension background
  // worker through the Veyra host: post to the parent, host forwards to the
  // worker's runtime.onMessage, host injects the reply back here.
  var CS = (globalThis.__veyraCS = globalThis.__veyraCS || { seq: 0, pending: {} });
  if (!CS.reply) CS.reply = function (seq, res) { var p = CS.pending[seq]; if (!p) return; delete CS.pending[seq]; p(res || {}); };
  var canBridge = false;
  try { canBridge = typeof window !== "undefined" && !!window.parent && window.parent !== window; } catch (e) { canBridge = false; }
  function hostSend(seq, msg) {
    try { window.parent.postMessage({ type: "veyra:dt-event", event: "ext.contentMessage", data: { ext: EXT_ID, seq: seq, message: msg, url: here() } }, "*"); return true; } catch (e) { return false; }
  }
  var BUS = "__veyraChromeExtBus";
  var bus = (globalThis[BUS] = globalThis[BUS] || new Map());
  var pageListeners = bus.get(EXT_ID) || new Set();
  bus.set(EXT_ID, pageListeners);
  function onMessageRegistry(set) {
    return {
      addListener: function (fn) { if (typeof fn === "function") set.add(fn); },
      removeListener: function (fn) { set.delete(fn); },
      hasListener: function (fn) { return set.has(fn); }
    };
  }
  var runtime = {
    id: EXT_ID,
    get lastError() { return lastError; },
    getManifest: function () { return JSON.parse(JSON.stringify(MANIFEST)); },
    getURL: function (path) {
      var p = String(path || "").replace(/^\\/+/, "");
      if (Object.prototype.hasOwnProperty.call(RESOURCES, p)) {
        var c = RESOURCES[p];
        if (/^data:/.test(c)) return c;
        try {
          var mime = /\\.html?$/i.test(p) ? "text/html" : /\\.js$/i.test(p) ? "text/javascript" : /\\.css$/i.test(p) ? "text/css" : "text/plain";
          return URL.createObjectURL(new Blob([c], { type: mime }));
        } catch (e) {}
      }
      return "chrome-extension://" + EXT_ID + "/" + p;
    },
    sendMessage: function () {
      var args = Array.prototype.slice.call(arguments);
      var msg = args[0], cb = null;
      if (args.length > 1 && typeof args[0] === "string" && args[0] !== EXT_ID) {
        if (typeof args[args.length - 1] === "function") args[args.length - 1]();
        return;
      }
      for (var i = args.length - 1; i >= 1; i--) if (typeof args[i] === "function") { cb = args[i]; break; }
      lastError = null;
      if (canBridge) {
        var seq = ++CS.seq;
        var pending = new Promise(function (resolve) { CS.pending[seq] = resolve; });
        if (!hostSend(seq, msg)) delete CS.pending[seq];
        else {
          var settle = function (res) {
            if (res && res.noReceiver) {
              lastError = { message: "Could not establish connection. Receiving end does not exist." };
              return undefined;
            }
            return res ? res.response : undefined;
          };
          if (cb) { pending.then(function (res) { try { cb(settle(res)); } catch (e) {} }); return undefined; }
          return pending.then(settle);
        }
      }
      var targets = Array.from(pageListeners);
      if (!targets.length) {
        lastError = { message: "Could not establish connection. Receiving end does not exist." };
        if (cb) cb();
        else if (typeof Promise !== "undefined") return Promise.resolve();
        return;
      }
      var responded = false;
      var respond = function (v) { if (!responded && cb) { responded = true; cb(v); } };
      var async = false;
      var sender = { id: EXT_ID, url: here(), tab: null };
      targets.forEach(function (fn) {
        try { if (fn(msg, sender, respond) === true) async = true; }
        catch (e) { try { console.error("[chrome shim " + EXT_ID + "] onMessage listener failed:", e); } catch (e2) {} }
      });
      if (!async) respond(undefined);
    },
    onMessage: onMessageRegistry(pageListeners),
    onInstalled: { addListener: function () {}, removeListener: function () {}, hasListener: function () { return false; } }
  };

  // ---- unsupported APIs: callable-looking stubs that throw ----
  function unsupported(path) {
    var fn = function () { throw new Error("chrome." + path + " is not available in Veyra Browser extensions."); };
    try { fn.toString = function () { return "function () { [chrome shim: " + path + " unsupported] }"; } } catch (e) {}
    return new Proxy(fn, {
      get: function (target, key) {
        if (key === Symbol.toPrimitive || key === "then" || key === "toJSON") return undefined;
        return typeof key === "string" ? unsupported(path + "." + key) : undefined;
      },
      apply: function () { throw new Error("chrome." + path + " is not available in Veyra Browser extensions."); }
    });
  }
  var PASSTHRU = { then: 1, toJSON: 1, constructor: 1, valueOf: 1, toString: 1 };
  var base = {
    runtime: runtime,
    i18n: {
      getMessage: function (msgName, substitutions) {
        var k = String(msgName || "");
        var m = Object.prototype.hasOwnProperty.call(MESSAGES, k) ? MESSAGES[k] : "";
        if (!m) return "";
        if (substitutions != null) {
          var subs = Array.isArray(substitutions) ? substitutions : [substitutions];
          m = m.replace(/\\$([1-9])/g, function (_, n) { var v = subs[Number(n) - 1]; return v == null ? "" : String(v); });
        }
        return m;
      },
      getUILanguage: function () { return String((typeof navigator !== "undefined" && navigator.language) || "en").replace(/-/g, "_"); },
      getAcceptLanguages: function (cb) { var l = [String(navigator.language || "en")]; if (cb) cb(l); return undefined; }
    },
    storage: {
      local: storageArea("local", 5 * 1024 * 1024),
      sync: storageArea("sync", 8192),
      onChanged: { addListener: function () {}, removeListener: function () {}, hasListener: function () { return false; } }
    }
  };
  return new Proxy(base, {
    get: function (target, key) {
      if (typeof key !== "string") return target[key];
      if (key in target) return target[key];
      if (PASSTHRU[key]) return undefined;
      return unsupported(String(key));
    },
    has: function () { return true; }
  });
})();`;
}

/**
 * Build the full source injected into a page for a Chrome extension:
 * shim + GM_addStyle(css) + every content_scripts entry wrapped so run_at
 * (document_start/document_end/document_idle) is respected whenever the
 * DevTools-bridge injection point allows it.
 */
function contentScriptRunner(ext, code, runAt) {
  return `(async function () {
  var runAt = ${JSON.stringify(runAt || "document_idle")};
  await new Promise(function (resolve) {
    var state = document.readyState;
    if (runAt === "document_start" || state === "interactive" || state === "complete") return resolve();
    if (runAt === "document_end") return document.addEventListener("DOMContentLoaded", function () { resolve(); }, { once: true });
    var done = false;
    var finish = function () { if (!done) { done = true; resolve(); } };
    document.addEventListener("load", finish, { once: true });
    setTimeout(finish, 400);
  });
  try {
${code}
  } catch (e) { try { console.error('[chrome shim ${JSON.stringify(ext.id)}] content script failed:', e); } catch (e2) {} }
})();`;
}

export function buildContentScriptSource(ext) {
  const css = String(ext.css || "");
  const parts = [buildContentScriptShim(ext)];
  if (css.trim()) parts.push(`GM_addStyle(${JSON.stringify(css)});`);
  for (const entry of arr(ext.contentScripts)) {
    const code = arr(entry.js).join("\n;\n");
    if (!code.trim()) continue;
    parts.push(contentScriptRunner(ext, code, entry.runAt));
  }
  return parts.join("\n\n");
}

/** Source for one dynamically registered chrome.scripting content script. */
export function buildRegisteredContentScriptSource(ext, code, runAt) {
  return `${buildContentScriptShim(ext)}\n\n${contentScriptRunner(ext, String(code || ""), runAt)}`;
}

export function buildExtensionShim(ext) {
  const manifest = {
    manifest_version: ext.manifestVersion,
    name: ext.name,
    version: ext.version,
    description: ext.description,
    permissions: [...(ext.permissions?.granted || []), ...(ext.permissions?.unsupported || [])],
    host_permissions: ext.hostPermissions || [],
    commands: ext.commands || {},
    omnibox: ext.omnibox || undefined,
    options_page: ext.pages?.options ? ext.pages.options.path : undefined,
    action: ext.action ? { default_title: ext.action.defaultTitle, default_popup: ext.pages?.popup ? ext.pages.popup.path : undefined } : undefined
  };
  return `self.chrome = (function () {
  var EXT_ID = ${JSON.stringify(ext.id)};
  var MANIFEST = ${JSON.stringify(manifest)};
  var RESOURCES = ${JSON.stringify(ext.resources || {})};
  var MESSAGES = ${JSON.stringify(ext.i18n?.messages || {})};
  var NS = "veyra-ext:" + EXT_ID + ":";
  var seq = 0;
  var pending = new Map();
  function rpc(kind, payload) {
    return new Promise(function (resolve, reject) {
      var id = ++seq;
      pending.set(id, { resolve: resolve, reject: reject });
      self.postMessage({ __veyraRpc: id, ext: EXT_ID, kind: kind, payload: payload });
      setTimeout(function () {
        if (pending.has(id)) { pending.delete(id); reject(new Error("Veyra extension host did not respond in time.")); }
      }, 15000);
    });
  }
  var listeners = new Set();
  var installed = new Set();
  var lastError = null;
  var runtime = {
    id: EXT_ID,
    get lastError() { return lastError; },
    getManifest: function () { return JSON.parse(JSON.stringify(MANIFEST)); },
    getURL: function (path) {
      var p = String(path || "").replace(/^\\/+/, "");
      if (Object.prototype.hasOwnProperty.call(RESOURCES, p)) {
        var c = RESOURCES[p];
        if (/^data:/.test(c)) return c;
        try {
          var mime = /\\.html?$/i.test(p) ? "text/html" : /\\.js$/i.test(p) ? "text/javascript" : /\\.css$/i.test(p) ? "text/css" : "text/plain";
          return URL.createObjectURL(new Blob([c], { type: mime }));
        } catch (e) {}
      }
      return "chrome-extension://" + EXT_ID + "/" + p;
    },
    sendMessage: function (msg, cb) {
      lastError = null;
      var pr = rpc("sendMessage", msg).then(function (r) {
        if (cb) { lastError = r && r.lastError ? r.lastError : null; cb(r ? r.response : undefined); try { return undefined; } finally { lastError = null; } }
        if (r && r.lastError) throw new Error(r.lastError.message || "Could not establish connection. Receiving end does not exist.");
        return r ? r.response : undefined;
      }, function (e) {
        if (cb) { lastError = { message: e.message }; cb(); lastError = null; return undefined; }
        throw e;
      });
      return cb ? undefined : pr;
    },
    onMessage: {
      addListener: function (fn) { if (typeof fn === "function") listeners.add(fn); },
      removeListener: function (fn) { listeners.delete(fn); },
      hasListener: function (fn) { return listeners.has(fn); }
    },
    onInstalled: {
      addListener: function (fn) { if (typeof fn === "function") installed.add(fn); },
      removeListener: function (fn) { installed.delete(fn); },
      hasListener: function (fn) { return installed.has(fn); }
    }
  };
  function deliver(area) {
    return {
      get: function (keys, cb) {
        return rpc("storage." + area + ".get").then(function (store) {
          var out = {};
          if (keys == null) { out = {}; for (var k in store) out[k] = store[k]; }
          else if (typeof keys === "string") { if (Object.prototype.hasOwnProperty.call(store, keys)) out[keys] = store[keys]; }
          else if (Array.isArray(keys)) { for (var i = 0; i < keys.length; i++) if (Object.prototype.hasOwnProperty.call(store, keys[i])) out[keys[i]] = store[keys[i]]; }
          else if (typeof keys === "object") { out = {}; for (var k2 in keys) out[k2] = keys[k2]; for (var k3 in store) if (k3 in out) out[k3] = store[k3]; }
          if (typeof cb === "function") { cb(out); return undefined; }
          return out;
        });
      },
      set: function (items, cb) { return rpc("storage." + area + ".set", items).then(function () { if (typeof cb === "function") cb(); }); },
      remove: function (keys, cb) { return rpc("storage." + area + ".remove", Array.isArray(keys) ? keys : [keys]).then(function () { if (typeof cb === "function") cb(); }); },
      clear: function (cb) { return rpc("storage." + area + ".clear").then(function () { if (typeof cb === "function") cb(); }); }
    };
  }
  // Namespaces that big extensions probe at startup. They accept every call and never fire, so the
  // extension boots instead of crashing; features that need real browser internals stay inactive.
  var LENIENT = { webRequest: 1, webNavigation: 1, idle: 1, notifications: 1, debugger: 1, devtools: 1, declarativeNetRequest: 1, offscreen: 1, cookies: 1, windows: 1, downloads: 1, management: 1, browsingData: 1, history: 1, bookmarks: 1, topSites: 1, tts: 1, power: 1, system: 1, runtimeExtra: 1, extension: 1, declarativeContent: 1, proxy: 1, privacy: 1, search: 1, sessions: 1, fontSettings: 1, identity: 1, gcm: 1, instanceID: 1 };
  function lenientEvent() {
    var set = new Set();
    return { addListener: function (fn) { if (typeof fn === "function") set.add(fn); }, removeListener: function (fn) { set.delete(fn); }, hasListener: function (fn) { return set.has(fn); }, hasListeners: function () { return set.size > 0; }, addRules: function () {}, removeRules: function () {}, getRules: function (a, cb) { var f = typeof a === "function" ? a : cb; if (f) f([]); } };
  }
  function lenient(path) {
    var fn = function () {
      var a = Array.prototype.slice.call(arguments), cb = a.length && typeof a[a.length - 1] === "function" ? a[a.length - 1] : null;
      if (cb) { try { cb(); } catch (e) { console.error(e); } return undefined; }
      return Promise.resolve(undefined);
    };
    return new Proxy(fn, {
      get: function (t, k) {
        if (typeof k !== "string") return undefined;
        if (k === "then" || k === "toJSON") return undefined;
        if (k in Function.prototype || k in Object.prototype) return Reflect.get(t, k);
        if (/^on[A-Z]/.test(k)) return lenientEvent();
        return lenient(path + "." + k);
      },
      has: function () { return true; }
    });
  }
  function unsupported(path) {
    if (LENIENT[String(path).split(".")[0]]) return lenient(path);
    var fn = function () { throw new Error("chrome." + path + " is not available in Veyra Browser extensions."); };
    try { fn.toString = function () { return "function () { [chrome shim: " + path + " unsupported] }"; } } catch (e) {}
    return new Proxy(fn, {
      get: function (target, key) {
        if (key === Symbol.toPrimitive || key === "then" || key === "toJSON") return undefined;
        return typeof key === "string" ? unsupported(path + "." + key) : undefined;
      },
      apply: function () { throw new Error("chrome." + path + " is not available in Veyra Browser extensions."); }
    });
  }
  var PASSTHRU = { then: 1, toJSON: 1, constructor: 1, valueOf: 1, toString: 1 };
  var actionListeners = new Set();
  var action = {
    onClicked: {
      addListener: function (fn) { if (typeof fn === "function") actionListeners.add(fn); },
      removeListener: function (fn) { actionListeners.delete(fn); },
      hasListener: function (fn) { return actionListeners.has(fn); }
    },
    setBadgeText: function (details, cb) { return actionRpc("action.setBadgeText", details, cb); },
    getBadgeText: function (details, cb) { return actionRpc("action.getBadgeText", details, cb); },
    getUserSettings: function (cb) { return actionRpc("action.getUserSettings", null, cb); }
  };
  function actionRpc(kind, data, cb) {
    if (typeof cb !== "function") return rpc(kind, data);
    return rpc(kind, data).then(function (value) { cb(value); }, function (e) {
      lastError = { message: e.message };
      try { cb(); } finally { lastError = null; }
    });
  }
  var tabs = {
    query: function (q, cb) {
      return rpc("tabs.query", q || {}).then(function (ts) { if (cb) { cb(ts); return undefined; } return ts; }, function (e) { if (cb) { lastError = { message: e.message }; cb([]); } });
    },
    get: function (tabId, cb) {
      return rpc("tabs.get", tabId).then(function (t) { if (cb) { cb(t); return undefined; } return t; }, function (e) { if (cb) { lastError = { message: e.message }; cb(); } });
    },
    create: function (props, cb) {
      return rpc("tabs.create", props || {}).then(function (t) { if (cb) { cb(t); return undefined; } return t; }, function (e) { if (cb) { lastError = { message: e.message }; cb(); } });
    },
    sendMessage: function (tabId, msg, cb) {
      return rpc("tabs.sendMessage", { tabId: tabId, message: msg }).then(function (r) { if (cb) { lastError = r && r.lastError ? r.lastError : null; cb(r ? r.response : undefined); } }, function (e) { if (cb) { lastError = { message: e.message }; cb(); } });
    },
    onUpdated: { addListener: function () {}, removeListener: function () {}, hasListener: function () { return false; } },
    onActivated: { addListener: function () {}, removeListener: function () {}, hasListener: function () { return false; } },
    onRemoved: { addListener: function () {}, removeListener: function () {}, hasListener: function () { return false; } }
  };
  var scripting = {
    executeScript: function (details, cb) {
      return rpc("scripting.executeScript", details || {}).then(function (r) { if (cb) { cb(r || []); return undefined; } return r || []; }, function (e) { if (cb) { lastError = { message: e.message }; cb([]); } });
    }
  };
  // side_panel is real here: open() docks the extension's panel page, and the
  // options are remembered per extension so getOptions() answers truthfully.
  var sidePanel = {
    open: function (options, cb) {
      return rpc("sidePanel.open", options || {}).then(function (v) { if (typeof cb === "function") cb(v); return v; }, function (e) { if (typeof cb === "function") { lastError = { message: e.message }; cb(); } });
    },
    setOptions: function (options, cb) { return rpc("sidePanel.setOptions", options || {}).then(function (v) { if (typeof cb === "function") cb(v); return v; }); },
    getOptions: function (options, cb) { return rpc("sidePanel.getOptions", options || {}).then(function (v) { if (typeof cb === "function") cb(v); return v; }); },
    setPanelBehavior: function (behavior, cb) { return settle(Promise.resolve(), typeof behavior === "function" ? behavior : cb); },
    getPanelBehavior: function (cb) { return settle(Promise.resolve({ openPanelOnActionClick: false }), cb); }
  };
  var base = {
    runtime: runtime,
    tabs: tabs,
    scripting: scripting,
    sidePanel: sidePanel,
    action: action,
    browserAction: action,
    i18n: {
      getMessage: function (msgName, substitutions) {
        var k = String(msgName || "");
        var m = Object.prototype.hasOwnProperty.call(MESSAGES, k) ? MESSAGES[k] : "";
        if (!m) return "";
        if (substitutions != null) {
          var subs = Array.isArray(substitutions) ? substitutions : [substitutions];
          m = m.replace(/\\$([1-9])/g, function (_, n) { var v = subs[Number(n) - 1]; return v == null ? "" : String(v); });
        }
        return m;
      },
      getUILanguage: function () { return String((typeof navigator !== "undefined" && navigator.language) || "en").replace(/-/g, "_"); },
      getAcceptLanguages: function (cb) { var l = [String(navigator.language || "en")]; if (cb) cb(l); return undefined; }
    },
    storage: {
      local: deliver("local"),
      sync: deliver("sync"),
      onChanged: { addListener: function () {}, removeListener: function () {}, hasListener: function () { return false; } }
    }
  };
  var events = {};
  function evt(name) {
    var set = events[name] = events[name] || new Set();
    return {
      addListener: function (fn) { if (typeof fn === "function") set.add(fn); },
      removeListener: function (fn) { set.delete(fn); },
      hasListener: function (fn) { return set.has(fn); },
      hasListeners: function () { return set.size > 0; }
    };
  }
  function settle(promise, cb) {
    if (typeof cb !== "function") return promise;
    promise.then(function (v) { lastError = null; cb(v); }, function (e) {
      lastError = { message: e.message };
      try { cb(); } finally { lastError = null; }
    });
    return undefined;
  }
  runtime.onStartup = evt("runtime.onStartup");
  runtime.openOptionsPage = function (cb) { return settle(rpc("runtime.openOptionsPage"), cb); };
  runtime.reload = function () { rpc("runtime.reload").catch(function () {}); };
  runtime.getPlatformInfo = function (cb) { return settle(Promise.resolve({ os: "linux", arch: "x86-64", nacl_arch: "x86-64" }), cb); };
  runtime.getBackgroundPage = function (cb) { return settle(Promise.resolve(self), cb); };
  tabs.update = function (tabId, props, cb) {
    if (tabId && typeof tabId === "object") { cb = props; props = tabId; tabId = undefined; }
    return settle(rpc("tabs.update", { tabId: tabId, props: props || {} }), cb);
  };
  tabs.onCreated = evt("tabs.onCreated");
  tabs.onUpdated = evt("tabs.onUpdated");
  tabs.onActivated = evt("tabs.onActivated");
  tabs.onRemoved = evt("tabs.onRemoved");
  var alarmTimers = {};
  var alarmInfo = {};
  function fireAlarm(name) {
    var a = alarmInfo[name]; if (!a) return;
    var out = { name: name, scheduledTime: Date.now(), periodInMinutes: a.periodInMinutes };
    if (!a.periodInMinutes) { delete alarmInfo[name]; delete alarmTimers[name]; }
    var set = events["alarms.onAlarm"];
    if (set) set.forEach(function (fn) { try { fn(out); } catch (e) {} });
  }
  function clearAlarm(name) {
    var t = alarmTimers[name];
    if (t) { clearTimeout(t.first); clearInterval(t.repeat); }
    var had = !!alarmInfo[name];
    delete alarmTimers[name]; delete alarmInfo[name];
    return had;
  }
  var base_alarms = {
    create: function (name, info) {
      if (name && typeof name === "object") { info = name; name = ""; }
      name = String(name || ""); info = info || {};
      clearAlarm(name);
      var periodMs = info.periodInMinutes > 0 ? Math.max(info.periodInMinutes, 0.1) * 60000 : 0;
      var delayMs = info.when ? Math.max(0, info.when - Date.now()) : info.delayInMinutes != null ? Math.max(0, info.delayInMinutes * 60000) : periodMs;
      if (!periodMs && info.when == null && info.delayInMinutes == null) throw new Error("alarms.create needs when, delayInMinutes or periodInMinutes.");
      alarmInfo[name] = { name: name, scheduledTime: Date.now() + delayMs, periodInMinutes: periodMs ? periodMs / 60000 : undefined };
      var t = alarmTimers[name] = {};
      t.first = setTimeout(function () {
        fireAlarm(name);
        if (periodMs && alarmInfo[name]) t.repeat = setInterval(function () { fireAlarm(name); }, periodMs);
      }, delayMs);
    },
    get: function (name, cb) { if (typeof name === "function") { cb = name; name = ""; } return settle(Promise.resolve(alarmInfo[String(name || "")]), cb); },
    getAll: function (cb) { return settle(Promise.resolve(Object.keys(alarmInfo).map(function (k) { return alarmInfo[k]; })), cb); },
    clear: function (name, cb) { if (typeof name === "function") { cb = name; name = ""; } return settle(Promise.resolve(clearAlarm(String(name || ""))), cb); },
    clearAll: function (cb) { var any = Object.keys(alarmInfo).length > 0; Object.keys(alarmInfo).forEach(clearAlarm); return settle(Promise.resolve(any), cb); },
    onAlarm: evt("alarms.onAlarm")
  };
  var menuItems = {};
  var menuSeq = 0;
  function syncMenus() { rpc("contextMenus.sync", Object.keys(menuItems).map(function (k) { return menuItems[k]; })).catch(function () {}); }
  var base_contextMenus = {
    create: function (props, cb) {
      props = props || {};
      var id = props.id != null ? props.id : "menu-" + (++menuSeq);
      menuItems[id] = { id: id, title: String(props.title || ""), type: props.type || "normal", parentId: props.parentId, contexts: props.contexts || ["page"] };
      syncMenus();
      if (typeof cb === "function") Promise.resolve().then(function () { cb(); });
      return id;
    },
    update: function (id, props, cb) { if (menuItems[id]) { for (var k in props) menuItems[id][k] = props[k]; syncMenus(); } return settle(Promise.resolve(), cb); },
    remove: function (id, cb) { delete menuItems[id]; syncMenus(); return settle(Promise.resolve(), cb); },
    removeAll: function (cb) { menuItems = {}; syncMenus(); return settle(Promise.resolve(), cb); },
    onClicked: evt("contextMenus.onClicked")
  };
  var base_omnibox = {
    setDefaultSuggestion: function (s) { rpc("omnibox.setDefaultSuggestion", s || {}).catch(function () {}); },
    onInputStarted: evt("omnibox.onInputStarted"),
    onInputChanged: evt("omnibox.onInputChanged"),
    onInputEntered: evt("omnibox.onInputEntered"),
    onInputCancelled: evt("omnibox.onInputCancelled")
  };
  var base_commands = {
    getAll: function (cb) {
      var c = MANIFEST.commands || {};
      return settle(Promise.resolve(Object.keys(c).map(function (k) { return { name: k, description: c[k].description || "", shortcut: c[k].suggestedKey || "" }; })), cb);
    },
    onCommand: evt("commands.onCommand")
  };
  var base_permissions = {
    contains: function (q, cb) { return settle(rpc("permissions.contains", q || {}), cb); },
    getAll: function (cb) { return settle(rpc("permissions.getAll"), cb); },
    request: function (q, cb) { return settle(rpc("permissions.request", q || {}), cb); },
    remove: function (q, cb) { return settle(rpc("permissions.remove", q || {}), cb); },
    onAdded: evt("permissions.onAdded"),
    onRemoved: evt("permissions.onRemoved")
  };
  action.setTitle = function (d, cb) { return actionRpc("action.setTitle", d, cb); };
  action.getTitle = function (d, cb) { return actionRpc("action.getTitle", d, cb); };
  action.setPopup = function (d, cb) { return actionRpc("action.setPopup", d, cb); };
  action.setIcon = function (d, cb) { return actionRpc("action.setIcon", { path: d && typeof d.path === "string" ? d.path : undefined }, cb); };
  action.setBadgeBackgroundColor = function (d, cb) { return actionRpc("action.setBadgeBackgroundColor", d, cb); };
  action.setBadgeTextColor = function (d, cb) { return actionRpc("action.setBadgeTextColor", d, cb); };
  action.openPopup = function (d, cb) { return actionRpc("action.openPopup", d, cb); };
  action.enable = function (t, cb) { return settle(Promise.resolve(), typeof t === "function" ? t : cb); };
  action.disable = action.enable;
  // ---- user-script world, windows, network rules and friends (used by userscript managers) ----
  ["onConnect", "onConnectExternal", "onMessageExternal", "onSuspend", "onSuspendCanceled", "onUpdateAvailable", "onRestartRequired", "onUserScriptMessage", "onUserScriptConnect"].forEach(function (n) { if (!runtime[n]) runtime[n] = evt("runtime." + n); });
  runtime.connect = function () {
    var noop = { addListener: function () {}, removeListener: function () {}, hasListener: function () { return false; } };
    return { name: "", postMessage: function () {}, disconnect: function () {}, onMessage: noop, onDisconnect: noop };
  };
  runtime.getContexts = function (f, cb) { return settle(Promise.resolve([]), typeof f === "function" ? f : cb); };
  runtime.setUninstallURL = function (u, cb) { return settle(Promise.resolve(), cb); };
  runtime.requestUpdateCheck = function (cb) { return settle(Promise.resolve(["no_update", {}]), cb); };
  base.userScripts = {
    register: function (list, cb) { return settle(rpc("userScripts.register", list), cb); },
    update: function (list, cb) { return settle(rpc("userScripts.update", list), cb); },
    unregister: function (filter, cb) { if (typeof filter === "function") { cb = filter; filter = undefined; } return settle(rpc("userScripts.unregister", filter || {}), cb); },
    getScripts: function (filter, cb) { if (typeof filter === "function") { cb = filter; filter = undefined; } return settle(rpc("userScripts.getScripts", filter || {}), cb); },
    configureWorld: function (props, cb) { return settle(rpc("userScripts.configureWorld", props || {}), cb); },
    resetWorldConfiguration: function (cb) { return settle(Promise.resolve(), cb); },
    getWorldConfigurations: function (cb) { return settle(rpc("userScripts.getWorldConfigurations", {}), cb); }
  };
  scripting.registerContentScripts = function (list, cb) { return settle(rpc("scripting.registerContentScripts", list), cb); };
  scripting.updateContentScripts = scripting.registerContentScripts;
  scripting.unregisterContentScripts = function (filter, cb) { if (typeof filter === "function") { cb = filter; filter = undefined; } return settle(rpc("scripting.unregisterContentScripts", filter || {}), cb); };
  scripting.getRegisteredContentScripts = function (filter, cb) { if (typeof filter === "function") { cb = filter; filter = undefined; } return settle(rpc("scripting.getRegisteredContentScripts", filter || {}), cb); };
  scripting.insertCSS = function (d, cb) { return settle(Promise.resolve(), cb); };
  scripting.removeCSS = scripting.insertCSS;
  tabs.TAB_ID_NONE = -1;
  tabs.remove = function (ids, cb) { return settle(rpc("tabs.remove", ids), cb); };
  // Real Chrome hides the whole namespace when the permission was not granted;
  // Veyra drops denied permissions, so probing extensions must see undefined
  // behaviour rather than a hard crash. These settle with lastError instead.
  tabs.captureVisibleTab = function (windowId, options, cb) {
    if (typeof windowId === "object") { cb = options; options = windowId; windowId = undefined; }
    if (typeof options === "function") { cb = options; options = undefined; }
    return settle(rpc("tabs.captureVisibleTab", { windowId: windowId, options: options || {} }), cb);
  };
  tabs.reload = function (tabId, props, cb) {
    if (typeof tabId === "object") { cb = props; props = tabId; tabId = undefined; }
    if (typeof props === "function") { cb = props; props = undefined; }
    return settle(rpc("tabs.reload", { tabId: tabId, props: props || {} }), cb);
  };
  tabs.goBack = function (tabId, cb) { return settle(rpc("tabs.goBack", { tabId: tabId }), cb); };
  tabs.goForward = function (tabId, cb) { return settle(rpc("tabs.goForward", { tabId: tabId }), cb); };
  tabs.setZoom = function (tabId, factor, cb) { return settle(Promise.resolve(), typeof tabId === "function" ? tabId : cb); };
  tabs.getZoom = function (tabId, cb) { if (typeof tabId === "function") cb = tabId; return settle(Promise.resolve(1), cb); };
  tabs.getZoomSettings = function (tabId, cb) { if (typeof tabId === "function") cb = tabId; return settle(Promise.resolve({ mode: "automatic", scope: "per-tab" }), cb); };
  tabs.discard = function (ids, cb) { return settle(Promise.resolve(), cb); };
  tabs.highlight = function (info, cb) { return settle(rpc("tabs.highlight", info || {}), cb); };
  tabs.executeScript = function (id, details, cb) { if (typeof id === "object") { cb = details; details = id; } return settle(Promise.resolve([]), cb); };
  tabs.getCurrent = function (cb) { return settle(Promise.resolve(undefined), cb); };
  tabs.onReplaced = evt("tabs.onReplaced");
  tabs.onMoved = evt("tabs.onMoved");
  tabs.onAttached = evt("tabs.onAttached");
  tabs.onDetached = evt("tabs.onDetached");
  tabs.onHighlighted = evt("tabs.onHighlighted");
  base.windows = {
    WINDOW_ID_NONE: -1, WINDOW_ID_CURRENT: -2,
    getAll: function (info, cb) { if (typeof info === "function") cb = info; return settle(Promise.resolve([{ id: 1, focused: true, state: "normal", type: "normal", incognito: false, tabs: [] }]), cb); },
    getCurrent: function (info, cb) { if (typeof info === "function") cb = info; return settle(Promise.resolve({ id: 1, focused: true, state: "normal", type: "normal", incognito: false }), cb); },
    getLastFocused: function (info, cb) { if (typeof info === "function") cb = info; return settle(Promise.resolve({ id: 1, focused: true, state: "normal", type: "normal", incognito: false }), cb); },
    get: function (id, info, cb) { if (typeof info === "function") cb = info; return settle(Promise.resolve({ id: 1, focused: true, state: "normal", type: "normal", incognito: false }), cb); },
    update: function (id, info, cb) { return settle(Promise.resolve({ id: 1, focused: true }), cb); },
    create: function (info, cb) { var u = info && (Array.isArray(info.url) ? info.url[0] : info.url); return settle((u ? rpc("tabs.create", { url: u }) : Promise.resolve({})).then(function () { return { id: 1, focused: true, tabs: [] }; }), cb); },
    onCreated: evt("windows.onCreated"), onRemoved: evt("windows.onRemoved"), onFocusChanged: evt("windows.onFocusChanged")
  };
  base.declarativeNetRequest = {
    MAX_NUMBER_OF_DYNAMIC_RULES: 5000, MAX_NUMBER_OF_SESSION_RULES: 5000,
    getSessionRules: function (cb) { return settle(Promise.resolve([]), cb); },
    getDynamicRules: function (cb) { return settle(Promise.resolve([]), cb); },
    updateSessionRules: function (o, cb) { return settle(Promise.resolve(), cb); },
    updateDynamicRules: function (o, cb) { return settle(Promise.resolve(), cb); },
    getEnabledRulesets: function (cb) { return settle(Promise.resolve([]), cb); },
    updateEnabledRulesets: function (o, cb) { return settle(Promise.resolve(), cb); }
  };
  base.cookies = {
    getAll: function (d, cb) { return settle(Promise.resolve([]), cb); },
    get: function (d, cb) { return settle(Promise.resolve(null), cb); },
    set: function (d, cb) { return settle(Promise.resolve(null), cb); },
    remove: function (d, cb) { return settle(Promise.resolve(null), cb); },
    getAllCookieStores: function (cb) { return settle(Promise.resolve([{ id: "0", tabIds: [] }]), cb); },
    onChanged: evt("cookies.onChanged")
  };
  base.offscreen = {
    createDocument: function (o, cb) { return settle(Promise.resolve(), cb); },
    closeDocument: function (cb) { return settle(Promise.resolve(), cb); },
    hasDocument: function (cb) { return settle(Promise.resolve(false), cb); }
  };
  base.storage.managed = { get: function (k, cb) { if (typeof k === "function") cb = k; return settle(Promise.resolve({}), cb); }, getBytesInUse: function (k, cb) { return settle(Promise.resolve(0), typeof k === "function" ? k : cb); } };
  ["local", "sync"].forEach(function (a) {
    var area = base.storage[a];
    if (area) { area.getBytesInUse = function (k, cb) { return settle(Promise.resolve(0), typeof k === "function" ? k : cb); }; area.setAccessLevel = function (o, cb) { return settle(Promise.resolve(), cb); }; }
  });
  base.alarms = base_alarms; base.contextMenus = base_contextMenus; base.omnibox = base_omnibox;
  base.commands = base_commands; base.permissions = base_permissions;
  base.storage.onChanged = evt("storage.onChanged");
  base.storage.session = deliver("session");
  base.storage.session.setAccessLevel = function (o, cb) { return settle(Promise.resolve(), cb); };
  base.storage.session.getBytesInUse = function (k, cb) { return settle(Promise.resolve(0), typeof k === "function" ? k : cb); };
  base.extension = { getURL: runtime.getURL, getBackgroundPage: runtime.getBackgroundPage, inIncognitoContext: false };
  self.onmessage = function (ev) {
    var m = ev.data;
    if (!m) return;
    if (m.__veyraRpcReply) {
      var p = pending.get(m.__veyraRpcReply);
      if (p) {
        pending.delete(m.__veyraRpcReply);
        if (m.error) p.reject(new Error(m.error));
        else p.resolve(m.result);
      }
      return;
    }
    if (m.__veyraEvent) {
      var evs = events[m.__veyraEvent];
      if (evs) evs.forEach(function (fn) { try { fn.apply(null, m.args || []); } catch (e) {} });
      return;
    }
    if (m.__veyraMessage) {
      var answered = false, waiting = false;
      var respond = function (response) { if (answered) return; answered = true; self.postMessage({ __veyraSendResponse: m.__veyraMessage, response: response }); };
      listeners.forEach(function (fn) {
        try {
          var ret = fn(m.message, m.sender || { id: EXT_ID }, respond);
          if (ret === true) waiting = true;
          else if (ret && typeof ret.then === "function") { waiting = true; ret.then(respond, function () { respond(undefined); }); }
        } catch (e) {}
      });
      if (!answered && !waiting) { answered = true; self.postMessage({ __veyraSendResponse: m.__veyraMessage, response: undefined, noReceiver: listeners.size === 0 }); }
    }
    if (m.__veyraUSMessage) {
      var usAnswered = false, usWaiting = false;
      var usRespond = function (response) { if (usAnswered) return; usAnswered = true; self.postMessage({ __veyraSendResponse: m.__veyraUSMessage, response: response }); };
      var usSet = events["runtime.onUserScriptMessage"];
      if (usSet) usSet.forEach(function (fn) {
        try {
          var ret = fn(m.message, m.sender || { id: EXT_ID }, usRespond);
          if (ret === true) usWaiting = true;
          else if (ret && typeof ret.then === "function") { usWaiting = true; ret.then(usRespond, function () { usRespond(undefined); }); }
        } catch (e) { try { console.error(e); } catch (e2) {} }
      });
      if (!usAnswered && !usWaiting) usRespond(undefined);
      return;
    }
    if (m.__veyraActionClick) {
      actionListeners.forEach(function (fn) {
        try { fn(m.tab || {}); } catch (e) {}
      });
    }
  };
  var chromeObj = new Proxy(base, {
    get: function (target, key) {
      if (typeof key !== "string") return target[key];
      if (key in target) return target[key];
      if (PASSTHRU[key]) return undefined;
      return unsupported(String(key));
    },
    has: function () { return true; }
  });
  if (!self.__veyraPage) queueMicrotask(function () {
    var startup = ${JSON.stringify(ext.startReason === "startup")};
    if (startup) { var ss = events["runtime.onStartup"]; if (ss) ss.forEach(function (fn) { try { fn(); } catch (e) {} }); }
    else installed.forEach(function (fn) { try { fn({ reason: "install" }); } catch (e) {} });
  });
  return chromeObj;
})();`;
}

export function buildBackgroundWorkerSource(ext) {
  const code = arr(ext.background?.scripts).join("\n;\n");
  return `${buildExtensionShim(ext)}\n\n${code}`;
}

/**
 * Source for one registered chrome.userScripts script. It runs in the browsed page with a small
 * `chrome.runtime` whose sendMessage() travels page -> Veyra host -> extension background worker
 * (runtime.onUserScriptMessage) and back, which is how userscript managers talk to their runtime.
 */
export function buildUserScriptSource(extId, scriptId, code, world = {}) {
  return `(function () {
  var EXT = ${JSON.stringify(String(extId))}, SID = ${JSON.stringify(String(scriptId))};
  var US = window.__veyraUS || (window.__veyraUS = { seq: 0, pending: {} });
  if (!US.reply) US.reply = function (seq, response) { var p = US.pending[seq]; if (!p) return; delete US.pending[seq]; p(response); };
  var BUS = window.__veyraChromeExtBus || (window.__veyraChromeExtBus = new Map());
  var set = BUS.get(EXT); if (!set) { set = new Set(); BUS.set(EXT, set); }
  function post(data) { try { window.parent.postMessage({ type: "veyra:dt-event", event: "ext.userscript", data: data }, "*"); } catch (e) {} }
  var runtime = {
    id: EXT, lastError: null,
    getURL: function (p) { return "chrome-extension://" + EXT + "/" + String(p || "").replace(/^\\/+/, ""); },
    getManifest: function () { return {}; },
    getPlatformInfo: function (cb) { var r = { os: "linux", arch: "x86-64", nacl_arch: "x86-64" }; if (cb) { cb(r); return undefined; } return Promise.resolve(r); },
    sendMessage: function () {
      var a = Array.prototype.slice.call(arguments);
      if (a.length > 1 && typeof a[0] === "string" && typeof a[1] === "object") a.shift();
      var msg = a[0], cb = typeof a[a.length - 1] === "function" ? a[a.length - 1] : null;
      var n = ++US.seq;
      var pr = new Promise(function (resolve) { US.pending[n] = resolve; });
      post({ ext: EXT, seq: n, message: msg, script: SID, url: location.href });
      if (cb) { pr.then(function (r) { try { cb(r); } catch (e) { console.error(e); } }); return undefined; }
      return pr;
    },
    onMessage: { addListener: function (fn) { if (typeof fn === "function") set.add(fn); }, removeListener: function (fn) { set.delete(fn); }, hasListener: function (fn) { return set.has(fn); } },
    connect: function () { var n = { addListener: function () {}, removeListener: function () {} }; return { name: "", postMessage: function () {}, disconnect: function () {}, onMessage: n, onDisconnect: n }; }
  };
  var chromeObj = { runtime: runtime, i18n: { getMessage: function () { return ""; }, getUILanguage: function () { return "en"; } }, extension: { getURL: runtime.getURL, inIncognitoContext: false }, offscreen: undefined };
  try {
    var run = new Function("chrome", "browser", ${JSON.stringify(String(code))} + "\\n//# sourceURL=veyra-userscript-" + SID.replace(/[^\\w-]/g, "") + ".js");
    // Many extensions read globalThis.chrome while they start, so expose the extension API for the synchronous start-up only.
    var hadChrome = Object.prototype.hasOwnProperty.call(window, "chrome"), prevChrome = window.chrome, hadBrowser = Object.prototype.hasOwnProperty.call(window, "browser"), prevBrowser = window.browser;
    try { Object.defineProperty(window, "chrome", { value: chromeObj, configurable: true, writable: true }); Object.defineProperty(window, "browser", { value: chromeObj, configurable: true, writable: true }); } catch (e) {}
    try { run.call(window, chromeObj, chromeObj); }
    finally { try { if (hadChrome) window.chrome = prevChrome; else delete window.chrome; if (hadBrowser) window.browser = prevBrowser; else delete window.browser; } catch (e) {} }
  } catch (e) { try { console.error("[veyra userscript " + SID + "]", e); } catch (e2) {} }
})();`;
}
