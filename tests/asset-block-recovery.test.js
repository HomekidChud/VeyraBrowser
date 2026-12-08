"use strict";
/**
 * Regression — "This site blocked its own files".
 *
 * poxel.io paints its page through the fast proxy and then its Unity payload
 * (Build/<hash>.data.br) is answered with a bot-protection page. The app used
 * to announce that the page "cannot finish loading here", which read like the
 * whole site had failed even though only one file was missing.
 *
 * Two things have to stay true:
 *   1. the notice says the page is open and part of it may be blank, so a
 *      refusal of one file never reads as a dead page;
 *   2. a visitor who already connected a relay gets that relay put back to work
 *      and the page reloaded once, because the file then leaves from their own
 *      computer — plus a button that does the same thing by hand.
 */
import assert from "node:assert/strict";
import fs from "node:fs";

const src = (name) => fs.readFileSync(new URL(`../web/src/${name}`, import.meta.url), "utf8");
const app = src("app.js");
const codes = src("error-codes.js");

// ---------- the notice describes a partial page, not a dead one ----------
assert.match(app, /title: "Some of this page's files were blocked"/,
  "the asset notice must not claim the whole site is blocked");
assert.doesNotMatch(app, /refused to send part of the page Veyra's proxy asked for, so it cannot finish loading here/,
  "the old, page-is-dead copy is gone");
assert.match(app, /The page is open, but \$\{host\} refused a file it needs/,
  "the notice says the page is open and only a file was refused");

// ---------- a connected relay is remembered and re-used ----------
assert.match(app, /if \(d\.resource && !isRemote\(t\)\) \{/,
  "the asset notice checks for a recovery path");
assert.match(app, /t\.assetRelayTried \|\|= new Set\(\);/,
  "recovery is attempted once per tab and page, not in a reload loop");
assert.match(app, /t\.assetRelayTried\.has\(assetKey\) && storedRelayCreds\(\)/,
  "recovery uses the relay the visitor already connected");
assert.match(app, /refused one of its own files; your relay fetched it instead/,
  "the recovery is logged so the visitor can see what happened");
assert.match(app, /void loadInTab\(t, u, \{ trackHistory: false \}\);/,
  "the page is reloaded through the relay instead of asking the visitor to leave");

// ---------- the notice offers the same recovery by hand ----------
assert.match(app, /id="challengeNoticeRelay">Fetch through my relay</,
  "the notice carries a relay button for the asset case");
assert.match(app, /\$\("challengeNoticeRelay"\)\.onclick = \(\) => \{/,
  "the relay button is wired");
assert.match(app, /relayBtn\.classList\.toggle\("hidden", !\(notice\.asset && storedRelayCreds\(\)\?\.code\)\)/,
  "the relay button only appears when there is a relay to use, and only for a refused file");
assert.match(app, /pauseStoredRelayCreds\(false\);/,
  "using the relay from the notice also clears an earlier Disconnect");

// ---------- the error code agrees ----------
assert.match(codes, /Some of this page's files were blocked/,
  "the error catalogue uses the same title");
assert.match(codes, /A Veyra Relay fetches those files from your own computer/,
  "the hint names the relay as the way through");
assert.doesNotMatch(codes, /refused to send part of what it needs, so it cannot finish/,
  "the catalogue no longer says the page cannot finish");

console.log("Asset block recovery checks passed");
