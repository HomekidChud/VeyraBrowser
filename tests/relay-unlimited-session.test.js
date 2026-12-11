import assert from "node:assert/strict";
import fs from "node:fs";
import { readServerFile } from "./server-source.js";

// A session carried by the visitor's own relay is not spending the plan's
// minutes: the page is fetched, the file is written and the browser runs on
// their computer. So it has no countdown and no expiry while that relay is
// held, and the limit comes back the moment the relay stops answering.
const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const serverSource = readServerFile("src/server.js");
const managerSource = readServerFile("src/core/session-manager.js");

assert.match(managerSource, /if \(rec && limit && !this\.relayHeld\(rec\) && this\.now\(\) - rec\.createdAt >= limit/,
  "the plan's time limit does not end a relay-held session");
assert.match(managerSource, /expiresAt\(rec\) \{ if \(this\.relayHeld\(rec\)\) return null;/,
  "a held relay has no expiry to report");
assert.match(managerSource, /remainingMs\(rec\) \{ if \(this\.relayHeld\(rec\)\) return null;/,
  "and nothing to count down");
assert.match(managerSource, /if \(limit && !this\.relayHeld\(rec\) && t - rec\.createdAt >= limit/,
  "the sweeper leaves it alone for the same reason");

assert.match(serverSource, /unlimited: expiresAt == null, relayHeld: sessionManager\.relayHeld\(rec\)/,
  "the session status says the limit is gone, and why");
assert.match(serverSource, /timeLimitMs: sessionManager\.relayHeld\(rec\) \? null :/,
  "a held session reports no limit at all rather than the plan's");

assert.match(appSource, /if \(body\?\.unlimited \|\| body\?\.relayHeld\) s\.expiresAt = Infinity;/,
  "the app takes the server's word for it on every heartbeat");
assert.match(appSource, /else if \(body\?\.remainingMs != null\) s\.expiresAt = Date\.now\(\) \+ Number\(body\.remainingMs\);/,
  "and gets its countdown back when the relay lets go");
assert.match(appSource, /txt\.textContent = "No limit"; pill\.title = "No time limit: your relay is doing the work on your own computer\."/,
  "the session pill says there is no limit instead of a fake clock");

console.log("relay-unlimited-session: ok");
