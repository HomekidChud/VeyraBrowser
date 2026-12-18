import assert from "node:assert/strict";
import { relayCommand, maskRelaySecret, relayStatusText, relayLifetimeText, RELAY_SCRIPT_URL } from "../web/src/relay-command.js";

const code = "AbCdEfGhIjKl";
const secret = "s3cr3t_s3cr3t_s3cr3t";

const unix = relayCommand({ code, secret });
assert.match(unix, /^curl -fsSL https:\/\/raw\.githubusercontent\.com\/.*veyra-relay\.js \| node - --code AbCdEfGhIjKl --secret s3cr3t_s3cr3t_s3cr3t$/);
assert.ok(unix.includes(`--code ${code}`), "the code is in the command");
assert.equal(unix, `curl -fsSL ${RELAY_SCRIPT_URL} | node - --code ${code} --secret ${secret}`);

const win = relayCommand({ code, secret, platform: "win" });
// Windows must not depend on curl.exe being installed: it is missing on older
// builds and on machines where it is not on PATH, and the command then failed
// with "curl is not recognized". PowerShell is always there and downloads too.
assert.match(win, /^powershell -NoProfile -Command "Invoke-WebRequest -UseBasicParsing 'https/);
assert.match(win, / -OutFile veyra-relay\.js; node veyra-relay\.js --code AbCdEfGhIjKl --secret s3cr3t_s3cr3t_s3cr3t"$/);
assert.ok(!/curl/.test(win), "the Windows command never needs curl");

// Termux starts without Node, so the phone line installs it only when it is
// missing and keeps the script on disk for the next run.
const termux = relayCommand({ code, secret, platform: "termux" });
assert.match(termux, /^command -v node >\/dev\/null \|\| pkg install -y nodejs; /, "installs Node only when it is absent");
assert.ok(termux.includes(`-o ~/veyra-relay.js`), "keeps the script on the phone");
assert.match(termux, /&& node ~\/veyra-relay\.js --code AbCdEfGhIjKl --secret s3cr3t_s3cr3t_s3cr3t$/, "runs the saved copy");
assert.ok(!termux.includes("| node -"), "a phone keeps the script instead of streaming it");
assert.equal(relayCommand({ code: `${code}; rm -rf ~`, secret, platform: "termux" }), "", "credentials are not shell text on a phone either");
assert.equal(relayCommand({ code, secret: "short secret", platform: "termux" }), "", "a phone command never carries a bad secret");

assert.equal(relayCommand({ code: "", secret }), "", "no code, no command");
assert.equal(relayCommand({ code, secret: "" }), "", "no secret, no command");
assert.equal(relayCommand({ code: `${code}; rm -rf ~`, secret }), "", "credentials are not shell text");
assert.equal(relayCommand({ code: "short", secret }), "", "implausible codes are refused");
assert.equal(relayCommand({ code, secret: "has space" }), "", "a secret with a space never reaches the shell");

// A visitor running their own VeyraServer gets a command that names it. Without
// the server flag the relay falls back to the hosted one, which never issued
// this code, so it pairs nothing and the search card has nothing to offer.
const local = relayCommand({ code, secret, server: "http://127.0.0.1:10000" });
assert.ok(local.endsWith(" --server http://127.0.0.1:10000"), "a local server is named in the command");
assert.ok(relayCommand({ code, secret, server: "http://localhost:10000", platform: "win" }).includes("--server http://localhost:10000"));
assert.ok(relayCommand({ code, secret, server: "http://localhost:10000", platform: "termux" }).includes("--server http://localhost:10000"));
assert.equal(relayCommand({ code, secret, server: "https://veyraserver-xscy.onrender.com" }), unix,
  "the hosted default needs no flag");
assert.equal(relayCommand({ code, secret, server: "localhost://1000" }), unix,
  "a malformed server is left out rather than pasted into the shell");
assert.equal(relayCommand({ code, secret, server: "javascript:alert(1)" }), unix, "only http(s) servers are named");

const masked = maskRelaySecret(unix);
assert.ok(!masked.includes(secret), "the visible command hides the secret");
assert.ok(masked.includes(code), "the visible command still names the code");
assert.match(masked, /--secret •+$/);
assert.equal(maskRelaySecret(""), "");

// A running relay is the session's only exit now, so the panel says so rather
// than implying Veyra still fetches and the relay only helps when refused.
assert.match(relayStatusText({ code, connected: true }), /A relay is running for this session, and every page, file and API call is fetched by that machine, not by Veyra/);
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

assert.ok(maskRelaySecret(termux).includes("command -v node"), "the masked phone line still shows how it starts");
assert.ok(!maskRelaySecret(termux).includes(secret), "the masked phone line hides the secret");

console.log("Relay command checks passed");

import { veyraChromiumLink } from "../web/src/relay-command.js";
{
  const link = veyraChromiumLink({ code, secret, server: "https://veyraserver-xscy.onrender.com/path", url: "https://example.com/" });
  const parsed = new URL(link);
  assert.equal(parsed.protocol, "veyra:");
  assert.equal(parsed.searchParams.get("code"), code);
  assert.equal(parsed.searchParams.get("secret"), secret);
  assert.equal(parsed.searchParams.get("server"), "https://veyraserver-xscy.onrender.com");
  assert.equal(parsed.searchParams.get("url"), "https://example.com/");
  assert.equal(veyraChromiumLink({ code: "no", secret }), "", "bad credentials never produce a link");
  assert.equal(new URL(veyraChromiumLink({ code, secret, url: "javascript:alert(1)" })).searchParams.get("url"), null);
  assert.equal(new URL(veyraChromiumLink({ code, secret, server: "http://evil.test" })).searchParams.get("server"), null);
}
