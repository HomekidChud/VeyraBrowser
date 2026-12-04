import assert from "node:assert/strict";
import {
  createGoogleAuthFlow,
  advanceGoogleAuthFlow,
  googleAuthRedirectComplete,
  isGoogleAccountsUrl,
  GOOGLE_AUTH_PHASES
} from "../web/src/google-auth-flow.js";

assert.equal(isGoogleAccountsUrl("https://accounts.google.com/v3/signin/identifier"), true);
assert.equal(isGoogleAccountsUrl("https://accounts.google.com.evil.test/"), false);
assert.equal(googleAuthRedirectComplete("https://accounts.google.com/", "https://example.test"), false);
assert.equal(googleAuthRedirectComplete("https://example.test/oauth/callback?code=redacted", "https://example.test"), true);
assert.equal(googleAuthRedirectComplete("https://other.test/oauth/callback", "https://example.test"), false);

let flow = createGoogleAuthFlow({ startUrl: "https://accounts.google.com/", returnOrigin: "https://example.test" });
assert.equal(flow.phase, GOOGLE_AUTH_PHASES.CHROMIUM_SIGN_IN);
flow = advanceGoogleAuthFlow(flow, { url: "https://accounts.google.com/", browserStatus: "NORMAL" });
assert.equal(flow.phase, GOOGLE_AUTH_PHASES.CHROMIUM_SIGN_IN, "an Accounts page is not success");
flow = advanceGoogleAuthFlow(flow, { url: "https://example.test/oauth/callback", browserStatus: "NORMAL" });
assert.equal(flow.phase, GOOGLE_AUTH_PHASES.FAST_PROXY_HANDOFF);
flow = advanceGoogleAuthFlow(flow, { url: "https://example.test/oauth/callback" });
assert.equal(flow.phase, GOOGLE_AUTH_PHASES.CHROMIUM_VALIDATION);
flow = advanceGoogleAuthFlow(flow, { url: "https://example.test/oauth/callback", browserStatus: "NORMAL" });
assert.equal(flow.phase, GOOGLE_AUTH_PHASES.FAST_PROXY);
assert.equal(flow.handoffs, 1);
assert.equal(flow.validationAttempts, 1);
console.log("Google Chromium/proxy authentication state-machine tests passed");
