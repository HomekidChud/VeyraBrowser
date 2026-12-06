import assert from "node:assert/strict";
import { relayCommand, maskRelaySecret, relayStatusText, relayLifetimeText, RELAY_SCRIPT_URL } from "../web/src/relay-command.js";

const code = "AbCdEfGhIjKl";
const secret = "s3cr3t_s3cr3t_s3cr3t";

const unix = relayCommand({ code, secret });
assert.match(unix, /^curl -fsSL https:\/\/raw\.githubusercontent\.com\/.*veyra-relay\.js \| node - --code AbCdEfGhIjKl --secret s3cr3t_s3cr3t_s3cr3t$/);
assert.ok(unix.includes(`--code ${code}`), "the code is in the command");
assert.equal(unix, `curl -fsSL ${RELAY_SCRIPT_URL} | node - --code ${code} --secret ${secret}`);

const win = relayCommand({ code, secret, platform: "win" });
assert.match(win, /^curl\.exe -fsSL "https/);
assert.match(win, /; node veyra-relay\.js --code AbCdEfGhIjKl --secret s3cr3t_s3cr3t_s3cr3t$/);

assert.equal(relayCommand({ code: "", secret }), "", "no code, no command");
assert.equal(relayCommand({ code, secret: "" }), "", "no secret, no command");
assert.equal(relayCommand({ code: `${code}; rm -rf ~`, secret }), "", "credentials are not shell text");
assert.equal(relayCommand({ code: "short", secret }), "", "implausible codes are refused");
assert.equal(relayCommand({ code, secret: "has space" }), "", "a secret with a space never reaches the shell");

const masked = maskRelaySecret(unix);
assert.ok(!masked.includes(secret), "the visible command hides the secret");
assert.ok(masked.includes(code), "the visible command still names the code");
assert.match(masked, /--secret •+$/);
assert.equal(maskRelaySecret(""), "");

assert.equal(relayStatusText({ code, connected: true }), "A relay is running for this session.");
assert.equal(relayStatusText({ code: "", connected: false }), "");
assert.match(relayStatusText({ code }), /No relay is running/);

// A permanent relay says so, because the panel must not promise a session lifetime
// the server no longer enforces.
assert.match(relayStatusText({ code, connected: true, permanent: true }), /stays paired until you stop it/);
assert.match(relayStatusText({ code, permanent: true }), /keeps working until you stop it/);
assert.match(relayLifetimeText({ permanent: true }), /no session limit/);
assert.match(relayLifetimeText({ permanent: false, expiresAt: "2030-01-02T03:04:05Z" }), /stops when that session ends/);
assert.match(relayLifetimeText({}), /stops when that session ends/);
assert.doesNotMatch(relayLifetimeText({ permanent: false }), /Sign in/, "no upgrade nag without an expiry to quote");

console.log("Relay command checks passed");
