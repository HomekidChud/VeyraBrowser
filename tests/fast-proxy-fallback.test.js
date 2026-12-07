import assert from "node:assert/strict";
import fs from "node:fs";
import { isXnxxVideoPage } from "../web/src/video-routing.js";

const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const coreSource = fs.readFileSync(new URL("../web/src/core.js", import.meta.url), "utf8");
const bootSource = fs.readFileSync(new URL("../web/config/boot.json", import.meta.url), "utf8");
const chromiumSource = fs.readFileSync(new URL("../web/src/chromium-capability.js", import.meta.url), "utf8");
const swSource = fs.readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
assert.equal(isXnxxVideoPage("https://www.xnxx.com/video-1b2y81b7/title"), true);
assert.equal(isXnxxVideoPage("https://xnxx.com/video-ab12/path"), true);
assert.equal(isXnxxVideoPage("https://www.xnxx.com/"), false);
assert.equal(isXnxxVideoPage("https://example.com/video-1b2y81b7/title"), false);
assert.equal(isXnxxVideoPage("not a URL"), false);
assert.match(appSource, /if \(isXnxxVideoPage\(url\)\) return true;/, "only matching XNXX watch pages enter the real-browser host policy");
// A verified page must stay on the surface that rendered it: handing poxel.io
// back to Fast Proxy after Chromium cleared the check threw away the only copy
// that had loaded and re-hit the challenge.
assert.doesNotMatch(appSource, /CHECK_COMPLETE_PROXY/, "a verified page is not handed back to Fast Proxy after Chromium");
assert.match(appSource, /s\.status === "NORMAL"[\s\S]{0,400}t\.errorCode = ""/, "a settled browser-lane page clears the stale challenge error and banner");
assert.match(appSource, /hostNeedsRealBrowser\(url\) && browserFallbackAllowed\(\)/, "site-specific Chromium routing remains governed by user fallback settings");
assert.match(appSource, /async function serverChromiumAvailable\(\)/, "the client checks the side lane's advertised Chromium capability");
assert.match(coreSource, /const DEFAULT_API = "https:\/\/veyraserver-xscy\.onrender\.com"/, "VeyraServer is the default API origin");
assert.match(coreSource, /path\.startsWith\("\/api\/browser\/"\) \? BROWSER_API : API/, "browser-engine endpoints use the dedicated side lane while regular APIs use the primary");
assert.match(coreSource, /const isolatedBrowserLane = apiBase === BROWSER_API && BROWSER_API !== API/, "browser lane requests are isolated from primary-service credentials");
assert.match(coreSource, /if \(requestToken && !isolatedBrowserLane\)/, "primary login credentials are not sent to the browser lane");
assert.match(appSource, /if \(primary\?\.cloudflareChallenge === true \|\| primary\?\.challenge === "security-verification"\)/, "Chromium side-lane capability is consulted only after the primary positively confirms a Cloudflare challenge");
assert.match(appSource, /else if \(primary\?\.mode === "BROWSER_ENGINE"\)[\s\S]{0,180}mode: "FAST_PROXY"/, "broad heavy-page browser hints cannot move clean sites off the primary Fast Proxy");
assert.match(appSource, /d\.provider !== "cloudflare"/, "generic challenge messages cannot automatically escalate to Chromium");
assert.match(appSource, /\["cloudflare", "turnstile"\]\.includes\(notice\.kind\)/, "manual Chromium verification is shown only for Cloudflare challenge notices");
assert.match(bootSource, /"apiBase": "https:\/\/veyraserver-xscy\.onrender\.com"/, "deployment boot config selects VeyraServer as primary");
assert.match(chromiumSource, /status\?\.chromiumEnabled === true/, "missing or disabled Chromium must be treated as unavailable");
assert.match(chromiumSource, /age < ttl/, "server Chromium capability results must expire instead of remaining stale for a whole tab session");
assert.match(appSource, /setProxyFrame\(f, tabProxyUrl\(t, url, "view", session\.id/, "normal page loads use the upstream page proxy in the browser frame");
assert.match(appSource, /await ensureBrowserLaneSession\(t, url\)/, "challenge browser sessions use a proxy session owned by the browser lane");
assert.match(appSource, /remoteFrames\?\.start\(id, t\.browserLaneSessionId \|\| t\.sessionId/, "remote frame streaming uses the same session owner as the browser lane");
assert.match(appSource, /laneOwnsTab[\s\S]{0,300}BROWSER_API : API/, "verified challenge tabs return to the owning lane's Fast Proxy");
assert.match(coreSource, /export function proxyUrl\(url, mode = "view", sid = "", from = "", apiBase = API, opts = \{\}\)/, "proxy URL generation supports an explicit API origin for lane-owned sessions");
assert.doesNotMatch(appSource, /if \(strategy\.forceBrowserHost && !\(await serverChromiumAvailable\(\)\)\)/, "special SPA hosts must not block the first Fast Proxy paint on a Chromium capability preflight");
assert.match(appSource, /async function routeBrowserRequired\(t, url, key, reason\)/, "browser-required events use the capability-aware fallback");
assert.match(appSource, /keeping the FAST_PROXY page/, "when Chromium is unavailable the proxy frame is retained");
assert.match(appSource, /t\.requiresBrowser = false/, "a failed or unavailable browser attempt must not prevent proxy fallback");
assert.doesNotMatch(appSource, /showHttpReaderFallback|httpReaderFallback|\/api\/reader|HTTP Reader/, "the browser UI no longer replaces the upstream page with an extracted-text reader");
assert.match(appSource, /youtubeAllowed && inlineYouTubeAllowed\(\) && youtubeEmbedUrl\(url\)/, "supported video routes use the standalone recovery desk");
assert.match(appSource, /openProxy: \(\) => \{ if \(current\(\)\) void loadInTab\(t, url, \{ trackHistory: false, useMediaProxy: true \}\)/, "the recovery desk can retry the original document through Fast Proxy");
assert.match(appSource, /if \(isYouTubeUrl\(url\)\) \{\s*return \{ key: "browser", proxy: false, crawler: false, browser: true, race: false, forceBrowserHost: true \};/, "YouTube home and non-video pages retain the previous routing");
assert.match(appSource, /url = normalizeYouTubeUrl\(url\)/, "m.youtube.com URLs are normalized before they are loaded");
assert.match(appSource, /frame\.srcdoc = youtubeFallbackHtml\(url\);[\s\S]{0,470}return;[\s\S]{0,400}await ensureSession\(\)/, "direct pages are visible before a new proxy session starts");
assert.match(appSource, /target !== t\.url && isVeyraFrameOrigin\(e\.origin\) && frameFor\(t\)\?\.contentWindow === e\.source && \(localPageKind\(target, !keepYouTubeProxy\) \|\| watchChanged\)/, "only a trusted root frame can restart a video navigation");
assert.match(appSource, /mediaDirectAllowed\(\) && settings\.youtubeInline !== false/);
assert.match(appSource, /!INCOGNITO && !state\.vpn\.connected && !pendingVpnConnections && !settings\.vpnAutoProfile/, "private and VPN sessions stay on regular routes");
assert.match(appSource, /if \(!current\(\) \|\| result\?\.stale\) return;/, "stale Chromium starts may not replace the direct page");

assert.match(appSource, /state\.challengeNotice\?\.tabId === t\.id &&[\s\S]{0,520}dismissChallengeNotice\(t\.id\)/, "a real page title dismisses a check notice the tab has moved past (poxel.io kept claiming it was still verifying)");

assert.match(swSource, /cache\.put\(request, response\.clone\(\)\)\.catch\(\(\) => \{\}\)/, "cache writes must be failure-safe");
assert.match(swSource, /return cached \|\| Response\.error\(\);/, "a network failure with no cached copy must return a network-error response");
assert.doesNotMatch(swSource, /url\.searchParams\.has\("v"\)\) return cached;/, "the shell cache must never pin code that a deploy replaced");
assert.ok(swSource.includes("const isCode = /^(?:src|styles|dist)"), "scripts and styles are revalidated unless their bundle names are immutable");
assert.match(swSource, /if \(immutableBundle && cached\) return cached;/, "content-versioned bundles and hashed chunks may use the verified cache immediately");
assert.match(swSource, /return \(await cache\.match\(request, \{ ignoreSearch: true \}\)\) \|\| \(await cache\.match\("\.\/index\.html"\)\) \|\| Response\.error\(\);/, "offline shell cache misses still return a response");

console.log("VeyraBrowser FAST_PROXY fallback checks passed");
