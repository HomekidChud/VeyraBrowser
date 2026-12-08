/**
 * Veyra error codes — every failure a tab can hit resolves to one code, the way
 * a real browser reports net::ERR_*. These checks pin the catalog, the status
 * and server-code mappings, and the fact that the code reaches the page a user
 * actually sees (with a copyable report).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { ERROR_CODES, describeError, errorReportText, normalizeErrorCode } from "../web/src/error-codes.js";
import { siteLoadErrorMarkup } from "../web/src/site-recovery.js";

const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const bootstrapSource = fs.readFileSync(new URL("../web/src/bootstrap.js", import.meta.url), "utf8");

// ---------- catalog ----------
const codes = Object.keys(ERROR_CODES);
assert.ok(codes.length >= 25, `the catalog should cover the common failures (got ${codes.length})`);
for (const code of codes) {
  assert.match(code, /^VEYRA_ERR_[A-Z0-9_]+$/, `${code} must be a VEYRA_ERR_* code`);
  const entry = ERROR_CODES[code];
  assert.ok(entry.title && entry.message && entry.hint, `${code} needs a title, message and hint`);
  assert.ok(entry.title.length <= 60, `${code} title must fit the error page`);
  assert.equal(typeof entry.retry, "boolean", `${code} must say whether retrying helps`);
}

// ---------- status mapping ----------
assert.equal(normalizeErrorCode({ status: 403 }), "VEYRA_ERR_FORBIDDEN");
assert.equal(normalizeErrorCode({ status: 404 }), "VEYRA_ERR_NOT_FOUND");
assert.equal(normalizeErrorCode({ status: 410 }), "VEYRA_ERR_GONE");
assert.equal(normalizeErrorCode({ status: 429 }), "VEYRA_ERR_RATE_LIMITED");
assert.equal(normalizeErrorCode({ status: 451 }), "VEYRA_ERR_LEGAL_BLOCK");
assert.equal(normalizeErrorCode({ status: 502 }), "VEYRA_ERR_BAD_GATEWAY");
assert.equal(normalizeErrorCode({ status: 508 }), "VEYRA_ERR_TOO_MANY_REDIRECTS");
assert.equal(normalizeErrorCode({ status: 521 }), "VEYRA_ERR_SERVER_ERROR");
assert.equal(normalizeErrorCode({ status: 418 }), "VEYRA_ERR_PROXY_REFUSED");

// ---------- server code mapping ----------
assert.equal(normalizeErrorCode({ code: "INVALID_URL" }), "VEYRA_ERR_INVALID_URL");
assert.equal(normalizeErrorCode({ code: "SESSION_EXPIRED" }), "VEYRA_ERR_SESSION_EXPIRED");
assert.equal(normalizeErrorCode({ code: "BROWSER_SESSION_NOT_FOUND" }), "VEYRA_ERR_LANE_SESSION_LOST");
assert.equal(normalizeErrorCode({ code: "BROWSER_SESSION_LIMIT" }), "VEYRA_ERR_LANE_BUSY");
assert.equal(normalizeErrorCode({ code: "BROWSER_ENGINE_UNAVAILABLE" }), "VEYRA_ERR_LANE_UNAVAILABLE");
assert.equal(normalizeErrorCode({ code: "browser_engine_unavailable" }), "VEYRA_ERR_LANE_UNAVAILABLE", "server codes match case-insensitively");
assert.equal(normalizeErrorCode({ code: "SOMETHING_NEW" }), "VEYRA_ERR_UNKNOWN");
assert.equal(normalizeErrorCode({ code: "VEYRA_ERR_NOT_FOUND" }), "VEYRA_ERR_NOT_FOUND", "client codes pass through");

// ---------- network failures ----------
assert.equal(normalizeErrorCode({ code: "PROXY_VIEW_ERROR", upstreamCode: "ENOTFOUND" }), "VEYRA_ERR_DNS_FAILURE");
assert.equal(normalizeErrorCode({ code: "PROXY_VIEW_ERROR", networkCode: "TLS_FAILURE" }), "VEYRA_ERR_TLS_FAILURE");
assert.equal(normalizeErrorCode({ code: "PROXY_VIEW_ERROR", upstreamCode: "ECONNREFUSED" }), "VEYRA_ERR_SITE_UNREACHABLE");
assert.equal(normalizeErrorCode({ code: "PROXY_VIEW_ERROR", upstreamCode: "UND_ERR_CONNECT_TIMEOUT" }), "VEYRA_ERR_TIMEOUT");
assert.equal(normalizeErrorCode({ code: "PROXY_VIEW_ERROR" }), "VEYRA_ERR_SITE_UNREACHABLE");
assert.equal(normalizeErrorCode({ kind: "network" }), "VEYRA_ERR_SITE_UNREACHABLE");

// ---------- failure kinds ----------
assert.equal(normalizeErrorCode({ kind: "server" }), "VEYRA_ERR_OFFLINE");
assert.equal(normalizeErrorCode({ kind: "invalid" }), "VEYRA_ERR_INVALID_URL");
assert.equal(normalizeErrorCode({ kind: "unsupported" }), "VEYRA_ERR_UNSUPPORTED_SCHEME");
assert.equal(normalizeErrorCode({ kind: "challenge" }), "VEYRA_ERR_SECURITY_CHECK");
assert.equal(normalizeErrorCode({ kind: "blocked" }), "VEYRA_ERR_SITE_BLOCKED");
assert.equal(normalizeErrorCode({ kind: "resource" }), "VEYRA_ERR_ASSET_BLOCKED");

// ---------- describe ----------
const forbidden = describeError({ status: 403, url: "https://poxel.io/" });
assert.equal(forbidden.code, "VEYRA_ERR_FORBIDDEN");
assert.equal(forbidden.retry, true);
assert.equal(forbidden.direct, true, "a refused site can still be opened directly");
assert.match(forbidden.message, /403/, "the status stays in the message");

const invalid = describeError({ kind: "invalid" });
assert.equal(invalid.retry, false, "an invalid address is not retryable");

const asset = describeError({ kind: "resource", url: "https://poxel.io/" });
assert.equal(asset.code, "VEYRA_ERR_ASSET_BLOCKED");
assert.match(asset.hint, /relay/i, "a blocked asset points at the relay, which fetches it from the visitor's own computer");
assert.match(asset.hint, /original site/, "the direct path stays an option");
assert.doesNotMatch(asset.message, /cannot finish/i,
  "a refused file is part of the page, not the whole page: the copy must not claim it cannot finish");

// ---------- report ----------
const report = errorReportText(forbidden, { app: "Veyra 8.36.0", at: new Date("2026-12-04T20:00:00Z") });
assert.match(report, /^Code: VEYRA_ERR_FORBIDDEN$/m);
assert.match(report, /URL: https:\/\/poxel\.io\//);
assert.match(report, /Version: Veyra 8\.36\.0/);
assert.match(report, /When: 2026-12-04T20:00:00\.000Z/);

// ---------- the code reaches the surface ----------
const html = siteLoadErrorMarkup("This site refused the request", {
  message: "The site answered with its own refusal instead of the page (HTTP 403).",
  hint: "Opening the original site in a new tab usually works.",
  code: "VEYRA_ERR_FORBIDDEN",
  report
}, "https://poxel.io/", {});
assert.match(html, /data-veyra-code="VEYRA_ERR_FORBIDDEN"/, "the error page carries the code");
assert.match(html, /Copy error details/, "the error page can copy a report");
assert.match(html, /Open original site/, "the error page offers the direct path");

assert.match(appSource, /describeError\(\{[\s\S]{0,260}url/, "renderError resolves one code per failure");
assert.match(appSource, /f\.setAttribute\("data-error-code", record\.code\)/, "the error frame exposes the code");
assert.match(appSource, /VEYRA_ERR_ASSET_BLOCKED/, "a blocked asset gets its own code");
assert.match(appSource, /getElementById\("veyra-copy-error"\)[\s\S]{0,600}copyText\(report\)/, "the copy action is wired from the app, not the page");
assert.match(appSource, /const wireErrorActions = \(\) => \{/, "the error actions are wired even if the load event was missed");
assert.match(appSource, /errorWiringTimer = setInterval/, "wiring retries instead of trusting one load event");
assert.match(appSource, /statusLeft"\)\.dataset\.copy/, "the status bar carries the same report");
assert.match(appSource, /normalizeErrorCode\(\{ status: d\.status \}\)/, "proxy statuses map to codes");
assert.match(appSource, /error-codes\.js\?v=\d+/, "the code module is loaded with a cache token");
assert.match(appSource, /d\.kind === "network"[\s\S]{0,700}renderError\(t, "network"/, "a failed navigation renders the coded error screen");

// ---------- shipped ----------
assert.match(bootstrapSource, /dist\/app\.js\?v=[a-f0-9]{16}/, "the shell requests the content-versioned production app bundle");
console.log("error-codes: ok");
