/**
 * The Windows relay download has to be real: the pages link to a ZIP that
 * exists, the ZIP actually contains the installer and launcher, and the
 * launcher keeps the two promises the button makes — it runs the official
 * relay script and it starts at sign-in. These checks stay offline.
 */

import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const rootDownload = readFileSync(new URL("../downloads/index.html", import.meta.url), "utf8");
const webDownload = readFileSync(new URL("../web/downloads/index.html", import.meta.url), "utf8");
const launcher = readFileSync(new URL("../relay-windows/veyra_relay_windows.py", import.meta.url), "utf8");
const relayCommand = readFileSync(new URL("../web/src/relay-command.js", import.meta.url), "utf8");
const settings = readFileSync(new URL("../web/src/settings.js", import.meta.url), "utf8");
const readme = readFileSync(new URL("../relay-windows/README.txt", import.meta.url), "utf8");
const relayBridge = readFileSync(new URL("../web/src/relay-bridge.js", import.meta.url), "utf8");
const appSource = readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const appIndex = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");

// The primary download is now the app, published by the VeyraServer build job to
// one release tag. The installer, the portable build and the update manifest are
// written by the same job, so a download and the version it updates to cannot
// come from different builds. The Python launcher ZIP stays as a fallback for a
// machine that cannot run the app.
const RELAY_APP_RELEASE = "https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-latest";
const RELAY_MAC_RELEASE = "https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-macos-latest";
const RELAY_ANDROID_RELEASE = "https://github.com/HomekidChud/VeyraServer/releases/download/relay-app-android-latest";
for (const [name, page] of [["root", rootDownload], ["web", webDownload]]) {
  assert.match(page, /id="veyra-relay"/, `${name} download page has the Windows relay card`);
  assert.ok(page.includes(`href="${RELAY_APP_RELEASE}/Veyra-Setup.exe"`), `${name} page downloads the installer`);
  assert.ok(page.includes(`href="${RELAY_APP_RELEASE}/Veyra.exe"`), `${name} page offers the portable build`);
  assert.ok(page.includes(RELAY_APP_RELEASE + "/latest.json"), `${name} page links the version it will update to`);
  assert.match(page, /href="\.\/VeyraRelay-Windows\.zip"/, `${name} page still offers the ZIP launcher`);
  assert.match(page, />Installer /, `${name} page labels the Windows download`);
  assert.match(page, /Updates itself/, `${name} page says the app updates itself`);
  // The relay is not a Windows program: a Mac and a phone get the build for the
  // machine they are, under the tag that platform publishes to.
  assert.ok(page.includes(`${RELAY_MAC_RELEASE}/Veyra-arm64.dmg`), `${name} page has the Apple silicon build`);
  assert.ok(page.includes(`${RELAY_MAC_RELEASE}/Veyra-x64.dmg`), `${name} page has the Intel build`);
  assert.ok(page.includes(`${RELAY_ANDROID_RELEASE}/Veyra-Android.apk`), `${name} page has the phone app`);
  assert.match(page, /Windows, macOS and Android/, `${name} page says which machines it is for`);
}

for (const location of ["../downloads/VeyraRelay-Windows.zip", "../web/downloads/VeyraRelay-Windows.zip"]) {
  const url = new URL(location, import.meta.url);
  assert.ok(statSync(url).size > 2048, `${location} is a real download`);
  const zip = readFileSync(url);
  assert.equal(zip.slice(0, 2).toString("latin1"), "PK", `${location} is a ZIP archive`);
  for (const member of ["veyra_relay_windows.py", "VeyraRelay-Setup.bat", "README.txt"]) {
    assert.ok(zip.includes(Buffer.from(member)), `${location} contains ${member}`);
  }
}

// The launcher runs the relay Veyra ships rather than a second implementation.
assert.match(launcher, /raw\.githubusercontent\.com\/HomekidChud\/VeyraServer\/main\/relay\/veyra-relay\.js/);
assert.match(launcher, /--code/, "passes the pairing code through");
assert.match(launcher, /--secret/, "passes the pairing secret through");
// It starts at sign-in through the Startup folder, not a hidden service.
assert.match(launcher, /Start Menu", "Programs", "Startup"|Start Menu.*Startup/);
assert.match(launcher, /def install_autostart/, "installs a sign-in entry");
assert.match(launcher, /pythonw/, "uses pythonw so no console window appears at sign-in");
// Credentials are validated before they ever reach a command line.
assert.match(launcher, /\[A-Za-z0-9_-\]\{8,80\}/);
// The relay prints the share/pairing link to its console, so the launcher has
// to surface it rather than leaving it buried in a log file.
assert.match(launcher, /def find_share_link/, "reads the share link the relay prints");

// A running relay has to be replaceable: the user needs to stop the old one and
// start a fresh one without hunting for node.exe in Task Manager. The launcher
// records the process it started, stops it, and offers stop and restart.
assert.match(launcher, /def stop_relay/, "can stop the relay it started");
assert.match(launcher, /def process_alive/, "checks the recorded process before acting");
assert.match(launcher, /taskkill/, "stops the process tree on Windows");
assert.match(launcher, /relay\.pid/, "records which process it started");
assert.match(launcher, /--stop/, "offers a stop command");
assert.match(launcher, /--restart/, "offers a restart command");
assert.match(launcher, /def do_restart/, "starts a fresh relay after stopping the old one");
assert.match(launcher, /replaced = stop_relay\(\)/, "installing again replaces the previous relay");
assert.match(launcher, /VeyraRelay-Stop\.cmd/, "creates a clickable stop file");
assert.match(launcher, /VeyraRelay-Restart\.cmd/, "creates a clickable restart file");
assert.match(launcher, /Running now/, "status says whether a relay is running");

// Pairing by pasting a code is the step people skip, so the launcher asks the
// browser for the session's relay instead. It listens only on this computer and
// only accepts a request carrying the token it just generated.
assert.match(launcher, /def pair_with_browser/, "gets the relay from the browser");
assert.match(launcher, /127\.0\.0\.1/, "listens only on this computer");
assert.match(launcher, /Access-Control-Allow-Private-Network/, "answers Chrome's local-network preflight");
assert.match(launcher, /veyra-relay-bridge/, "opens the page with the handoff parameters");
assert.match(readme, /nothing to copy/, "the README says there is nothing to copy");

// Stop is a clean slate: it ends the relay and clears what described it, so a
// stale code, log or share link cannot outlive it.
assert.match(launcher, /def clear_saved_state/, "can delete the saved relay state");
assert.match(launcher, /removed = clear_saved_state\(\)/, "--stop clears the saved state");
assert.match(readme, /--stop deletes config\.json/, "the README says what stop deletes");

// The page half of the handoff: it posts to loopback only when the URL carries
// the token from that launch, and the CSP has to allow a loopback port.
assert.match(relayBridge, /http:\/\/127\.0\.0\.1:/, "posts only to this computer");
assert.match(relayBridge, /TOKEN_RE/, "requires the per-launch token");
assert.match(appSource, /relay-bridge\.js/, "the app loads the bridge module");
assert.match(appSource, /shareRelayWithLocalBridge/, "the app can hand the relay to the launcher");
assert.match(appIndex, /connect-src[^;]*http:\/\/127\.0\.0\.1:\*/, "the page may reach a loopback port");
assert.match(readme, /Stop or restart the relay/, "the README explains stop and restart");
assert.match(readme, /--restart/, "the README shows the restart command");
assert.match(launcher, /def capture_share_link/, "captures the share link at startup");
assert.match(launcher, /--share/, "offers a way to print the share link again");
assert.match(launcher, /share-link\.txt/, "saves the share link next to the config");

// A downloaded ZIP goes stale. The saved launcher and relay script are what run
// at sign-in, so every start refreshes both from the project: a fix reaches an
// installed relay without anyone downloading the ZIP again, and a failed download
// keeps the saved copy so an offline start still works.
assert.match(launcher, /LAUNCHER_URL = "https:\/\/raw\.githubusercontent\.com\/HomekidChud\/VeyraBrowser\/main\/relay-windows\/veyra_relay_windows\.py"/,
  "the launcher knows where its own latest copy lives");
assert.match(launcher, /def refresh_launcher\(\):/, "the launcher can refresh itself");
assert.match(launcher, /"Veyra Relay for Windows" not in text/, "a downloaded launcher is checked before it replaces the saved one");
assert.match(launcher, /"function supervise\(" not in text/, "a downloaded relay script is checked before it replaces the saved one");
assert.match(launcher, /if refresh_launcher\(\):/, "the sign-in path runs the refreshed launcher");
const runBody = launcher.slice(launcher.indexOf("def do_run(args):"));
assert.match(runBody, /ensure_relay_script\(force=True\)/, "the sign-in path refreshes the relay script too");
const refreshScriptBody = launcher.slice(launcher.indexOf("def ensure_relay_script("), launcher.indexOf("def refresh_launcher("));
assert.match(refreshScriptBody, /if script\.exists\(\) and script\.stat\(\)\.st_size >= 1024:/,
  "a failed script download keeps the saved copy");
assert.match(readme, /never need to download this ZIP again/, "the README promises the ZIP does not need replacing");
assert.match(readme, /reloads into it without dropping your session/, "the README says the running relay reloads itself");

// Settings → Veyra VPN → Veyra Relay offers the app, and points at the same
// tagged files the download page does — one build, three names.
assert.match(relayCommand, /export const RELAY_WINDOWS_URL = "https:\/\/github\.com\/HomekidChud\/VeyraServer\/releases\/download\/relay-app-latest\/Veyra-Setup\.exe"/);
assert.match(relayCommand, /export const RELAY_APP_PORTABLE_URL = "https:\/\/github\.com\/HomekidChud\/VeyraServer\/releases\/download\/relay-app-latest\/Veyra\.exe"/);
assert.match(relayCommand, /export const RELAY_APP_MANIFEST_URL = .*relay-app-latest\/latest\.json"/);
assert.match(settings, /function relayAppCard\(/, "the relay card builds the app download block");
assert.match(settings, /relayAppCard\(\)\}/, "and shows it whether or not a relay is paired");
assert.match(settings, /relayAppCard\(\)\}`;/, "and shows it under the command when one is paired");
assert.match(settings, /data-act="relayAppNotes"/, "the card explains what the app adds");
assert.match(settings, /function showRelayAppGuide\(/, "and that explanation exists");
assert.match(settings, /Installer<\/a>/, "the relay card offers the Windows installer");
assert.match(settings, /Portable \.exe/, "the relay card offers the portable build");
assert.match(settings, /RELAY_APP_PORTABLE_URL/, "from the shared download constants");
// The same card, on the other two platforms. Each is a link to that platform's
// own release tag and its own file name, so a Mac is never handed an .exe.
assert.match(relayCommand, /export const RELAY_APP_MAC_ARM_URL = "https:\/\/github\.com\/HomekidChud\/VeyraServer\/releases\/download\/relay-app-macos-latest\/Veyra-arm64\.dmg"/);
assert.match(relayCommand, /export const RELAY_APP_MAC_INTEL_URL = ".*relay-app-macos-latest\/Veyra-x64\.dmg"/);
assert.match(relayCommand, /export const RELAY_APP_ANDROID_URL = ".*relay-app-android-latest\/Veyra-Android\.apk"/);
assert.match(settings, /relayAppCard\(\)[\s\S]*RELAY_APP_MAC_ARM_URL[\s\S]*RELAY_APP_MAC_INTEL_URL[\s\S]*RELAY_APP_ANDROID_URL/,
  "the card links every platform the app is built for");
assert.match(settings, /macOS 11 or newer[^<]*not notarised/, "and says what a first launch on a Mac asks");
assert.match(settings, /Android 7\.0 or newer/, "and what installing the APK asks");
assert.match(settings, /data-act="copyRelayShareLink"/, "the relay card can copy the share link");
assert.match(settings, /\/relay#code=/, "the share link uses the relay pairing route");
// A cached relay code can be dead on the server while the session still holds
// it, and a link built from it is refused as "not live" the moment it opens.
// The card and the share action must refresh from the server before handing a
// code out, and must not fall back to a dead code for a gone session.
assert.match(settings, /relayCredentials\(\{ fresh: true \}\)/, "the relay card refreshes credentials before showing them");
assert.match(settings, /if \(fresh && \(e\?\.status === 404 \|\| e\?\.status === 410\)\) return null;/, "a gone session does not hand back a dead cached code");

console.log("relay-windows-package: download, autostart and wiring checks passed");
