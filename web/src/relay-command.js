// Builds the one-line Veyra Relay command shown in Settings → Veyra VPN.
//
// The code and secret are base64url, so anything else is refused rather than
// pasted into a shell command. A signed-in visitor's relay identity is durable
// (it is not tied to one browsing session), so the same command keeps working
// until the relay is stopped or turned off.
export const RELAY_SCRIPT_URL = "https://raw.githubusercontent.com/HomekidChud/VeyraServer/main/relay/veyra-relay.js";

// Windows package that runs the relay at sign-in. It wraps the same script
// above, so the link points at the one build the download pages hand out.
export const RELAY_WINDOWS_URL = "https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-latest/Veyra-Setup.exe";

// The relay as a program rather than a script: one installer, lives in the
// tray, starts with Windows and updates itself. The build publishes these three
// files to the same release tag, so a download and the version it updates to
// can never come from different builds.
export const RELAY_APP_INSTALLER_URL = RELAY_WINDOWS_URL;
export const RELAY_APP_PORTABLE_URL = "https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-latest/Veyra.exe";
export const RELAY_APP_MANIFEST_URL = "https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-latest/latest.json";

// The same app on the other two platforms. Each platform publishes under its own
// tag with one file name, so a link is "the newest Mac build" the way the
// Windows one is, and the app can ask for the file it is — a Mac must not be
// handed an .exe, and a phone gets the APK rather than a package it cannot run.
export const RELAY_APP_MAC_ARM_URL = "https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-macos-latest/Veyra-arm64.dmg";
export const RELAY_APP_MAC_INTEL_URL = "https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-macos-latest/Veyra-x64.dmg";
// Installs the Mac app from Terminal. A browser marks everything it downloads,
// and macOS refuses a marked app that is not notarised with "Veyra is damaged".
// curl does not mark its downloads, so this opens first time.
export const RELAY_APP_MAC_INSTALL_COMMAND = "curl -fsSL https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-macos-latest/install-mac.sh | bash";
export const RELAY_APP_ANDROID_URL = "https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-android-latest/Veyra-Android.apk";

// The relay polls whichever server its command names, and the script falls back
// to the hosted one. A visitor running their own VeyraServer therefore got a
// command that paired nothing: it asked the hosted server about a code that
// server had never issued. Name the origin the app is actually talking to.
const DEFAULT_SERVER = "https://veyraserver-xscy.onrender.com";
export function relayServerFlag(server) {
  try {
    const u = new URL(String(server || ""));
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) return "";
    const origin = u.origin;
    if (!origin || origin === DEFAULT_SERVER) return "";
    return ` --server ${origin}`;
  } catch { return ""; }
}

const CREDENTIAL = /^[A-Za-z0-9_-]{8,80}$/;
const MASK = "•";

export function relayCredential(value) {
  const text = String(value || "");
  return CREDENTIAL.test(text) ? text : "";
}

export function relayCommand({ code, secret, scriptUrl = RELAY_SCRIPT_URL, platform = "unix", server = "" } = {}) {
  const safeCode = relayCredential(code);
  const safeSecret = relayCredential(secret);
  if (!safeCode || !safeSecret) return "";
  const serverFlag = relayServerFlag(server);
  if (platform === "win") {
    // curl.exe only ships with recent Windows builds and is not guaranteed to be
    // on PATH, so a Windows visitor who copied this hit "curl is not recognized".
    // PowerShell is present on every supported Windows, and its built-in
    // downloader needs nothing installed. Quoting stays simple because the URL
    // has no single quote and the credentials are base64url.
    return `powershell -NoProfile -Command "Invoke-WebRequest -UseBasicParsing '${scriptUrl}' -OutFile veyra-relay.js; node veyra-relay.js --code ${safeCode} --secret ${safeSecret}${serverFlag}"`;
  }
  // Termux is the only shell an Android phone offers, and it starts without
  // Node. The script holds its own wake lock, so nothing else is needed; the
  // saved copy means a second run does not download it again.
  if (platform === "termux") {
    return `command -v node >/dev/null || pkg install -y nodejs; curl -fsSL ${scriptUrl} -o ~/veyra-relay.js && node ~/veyra-relay.js --code ${safeCode} --secret ${safeSecret}${serverFlag}`;
  }
  return `curl -fsSL ${scriptUrl} | node - --code ${safeCode} --secret ${safeSecret}${serverFlag}`;
}

// Settings shows the command with the secret masked so a screenshot of the
// panel does not hand over a live session, while Copy still yields the whole
// line.
export function maskRelaySecret(command) {
  return String(command || "").replace(/(--secret\s+)(\S+)/, (_, flag, secret) => `${flag}${MASK.repeat(Math.min(12, secret.length))}`);
}

export function relayStatusText({ code, connected, permanent } = {}) {
  if (!relayCredential(code)) return "";
  // A running relay is not a side channel any more: it is the session's only
  // exit, so the panel says so instead of implying Veyra still fetches and the
  // relay only helps when a site refuses.
  if (connected) {
    const carried = "every page, file and API call is fetched by that machine, not by Veyra";
    return permanent ? `A relay is running; it stays paired until you stop it, and ${carried}.` : `A relay is running for this session, and ${carried}.`;
  }
  return permanent ? "No relay is running yet. This command keeps working until you stop it." : "No relay is running for this session yet.";
}

/**
 * One line explaining how long this command lasts, so the panel never promises
 * a lifetime the server does not honour.
 */
export function relayLifetimeText({ permanent, expiresAt } = {}) {
  if (permanent) return "This relay has no session limit: it keeps working while the program runs and stops the moment you stop it or press Turn off.";
  if (!expiresAt) return "This relay belongs to the current session and stops when that session ends.";
  const when = new Date(expiresAt);
  if (Number.isNaN(when.getTime())) return "This relay belongs to the current session and stops when that session ends.";
  return `This relay belongs to the current session and stops when that session ends (${when.toLocaleString()}). Sign in to keep one permanently.`;
}

// veyra:// link that makes the installed Veyra app open itself, pair with this
// session and (optionally) load a page in Chromium on that computer. Pages
// cannot start programs, but the operating system routes this scheme to the
// app, so it works from GitHub Pages, a phone browser or any other origin.
export function veyraChromiumLink({ code, secret, server, url } = {}) {
  const safeCode = relayCredential(code);
  const safeSecret = relayCredential(secret);
  if (!safeCode || !safeSecret) return "";
  const params = new URLSearchParams({ code: safeCode, secret: safeSecret });
  try {
    const origin = new URL(String(server || "")).origin;
    if (/^https:\/\//.test(origin)) params.set("server", origin);
  } catch {}
  try {
    const target = new URL(String(url || ""));
    if (/^https?:$/.test(target.protocol)) params.set("url", target.toString());
  } catch {}
  return `veyra://open?${params}`;
}

// Opens the link and reports whether the app answered. A browser gives no
// direct signal, so a launch counts as handled when the page loses focus or is
// hidden shortly after; otherwise the caller offers the installer instead of
// leaving the visitor on a silent page.
export function launchVeyraChromium(link, { doc = globalThis.document, win = globalThis.window, waitMs = 1800 } = {}) {
  return new Promise(resolve => {
    if (!link || !doc || !win) return resolve(false);
    let done = false;
    const finish = value => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      win.removeEventListener("blur", onAway);
      doc.removeEventListener("visibilitychange", onHide);
      resolve(value);
    };
    const onAway = () => finish(true);
    const onHide = () => { if (doc.hidden) finish(true); };
    const timer = setTimeout(() => finish(false), waitMs);
    win.addEventListener("blur", onAway);
    doc.addEventListener("visibilitychange", onHide);
    const frame = doc.createElement("iframe");
    frame.style.display = "none";
    frame.src = link;
    doc.body.appendChild(frame);
    setTimeout(() => frame.remove(), waitMs + 500);
  });
}
