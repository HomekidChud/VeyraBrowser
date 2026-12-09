import assert from "node:assert/strict";
import fs from "node:fs";
import { readServerFile } from "./server-source.js";

// A relay-rendered page is a document Veyra can read but not drive: a consent
// wall's button, a cookie banner, a sign-up form all act on the tab on the
// visitor's computer, so a click in the copy on screen does nothing. These
// checks pin the two halves of the answer: the page reports the press instead
// of swallowing it, and the app sends that press to the relay that carries the
// session rather than to Veyra's engine.
const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const uiSource = fs.readFileSync(new URL("../web/src/ui.js", import.meta.url), "utf8");
const relaySource = readServerFile("relay/veyra-relay.js");
const serverSource = readServerFile("src/server.js");

assert.match(appSource, /function relayCanPress\(\) \{\n  return relayOnlyActive\(\) && \(relayHealth\.caps \|\| \[\]\)\.includes\("act"\);/,
  "the app reads the press capability the relay advertises");
assert.match(appSource, /type: "veyra:relay-act-mode", on: true/,
  "arming the page is what lets a click be handed to the relay");
assert.match(appSource, /api\("\/api\/relay\/act", \{[\s\S]*?proxySessionId: sid/,
  "the press is made with the session's own credentials");
assert.match(appSource, /const fromTabFrame = frameFor\(t\)\?\.contentWindow === e\.source;/,
  "the tab's own frame is the first source a press is accepted from");
assert.match(appSource, /const insideTab = !!d\.sessionId && d\.sessionId === String\(t\.sessionId \|\| state\.session\?\.id \|\| ""\) &&/,
  "a press from a consent frame inside the tab is accepted when it names that tab's session");
assert.match(appSource, /if \(!fromTabFrame && !insideTab\) return;/,
  "any other source is still ignored");
assert.match(appSource, /void loadInTab\(t, canonical\(answer\?\.finalUrl \|\| ""\) \|\| url, \{ loadFrame: true \}\);/,
  "after the press the copy on screen is re-fetched from the relay");
assert.match(uiSource, /id="popPress">Press on my computer</,
  "the site panel offers the press where the dead button is");
assert.match(relaySource, /if \(job && job\.kind === "act"\) return actPage\(job\);/,
  "the relay program knows how to act on a page");
assert.match(relaySource, /Input\.dispatchMouseEvent[\s\S]*?mousePressed/,
  "a press is a real mouse event in the visitor's browser");
assert.match(serverSource, /type:'veyra:relay-act',url:CANONICAL/,
  "the page reports the press to the app instead of performing it");
assert.match(serverSource, /document\.addEventListener\('click',onArmedClick,true\);/,
  "the reported click is captured before the page's own handler sees it");

// A visitor should never have to know about any of this. neal.fun's consent
// button looked broken because the wall was never armed before they pressed it,
// so the page now says the wall is there and the app arms it on sight.
// The server half of these checks needs the server change that reports the
// wall, and this repository's fallback copy is the published one: assert it
// when it is there so the pair is pinned, and say so when it is not, instead of
// failing a browser-only checkout for a server file it never carried.
if (/veyra:consent-wall/.test(serverSource)) {
  assert.match(serverSource, /type:'veyra:consent-wall'/,
    "a page reports a consent wall it cannot answer");
  assert.match(serverSource, /'iframe\[src\*="fundingchoicesmessages"\]'/,
    "Google Funding Choices is one of the walls the page recognises");
  assert.match(serverSource, /#onetrust-banner-sdk/,
    "so is OneTrust");
  assert.match(serverSource, /if\(armedConsent\)\{/,
    "an armed consent wall only takes presses on the wall itself");
} else {
  console.log("note: the published server copy predates the consent-wall report; server-half checks skipped");
}
assert.match(appSource, /if \(d\.type === "veyra:consent-wall" && d\.url\)/,
  "the app hears the wall before the visitor presses anything");
assert.match(appSource, /type: "veyra:relay-act-mode", on: true, consent: true/,
  "the wall is armed for one press without being asked");
assert.match(appSource, /const first = !consentWallsSeen\.has\(key\);/,
  "each wall is announced once per tab");
assert.match(appSource, /} else if \(relayIntoFrame\(t, \{ type: "veyra:relay-act-mode", on: true, consent: true \}\)\) \{\s*if \(first\)/,
  "the wall stays armed on every report, so a second dialog still takes clicks");

console.log("Relay press checks passed");

// A page opened from a tab that has no page bank (pageLoad undefined) met
// `pendingProxyNotice?.load === t.pageLoad`, which is true when both sides are
// undefined, and then read `.reason` off a null notice: the fatal overlay
// covered the page. Guard the object, not just the property.
assert.ok(!/pendingProxyNotice\?\.load === t\.pageLoad\) \{/.test(appSource),
  "a missing page-bank notice may not reach .reason");
assert.match(appSource, /t\.pendingProxyNotice && t\.pendingProxyNotice\.load === t\.pageLoad/,
  "the notice is checked before it is read");

// The consent toast sits exactly where a cookie wall puts its Accept button.
// A card that takes the pointer swallowed the press the visitor aimed at the
// page, so the wall looked broken. The card must be see-through to clicks.
{
  const css = fs.readFileSync(new URL("../web/styles/style.css", import.meta.url), "utf8");
  assert.match(css, /\.toast\{--notice-color:var\(--accent\);pointer-events:none;/, "a notice may not take a press meant for the page");
  assert.match(css, /\.toast :is\(button,a,input,select,label\)\{pointer-events:auto\}/, "the notice's own controls stay clickable");
}
