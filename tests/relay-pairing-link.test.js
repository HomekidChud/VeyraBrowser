// A pairing link must open the app already paired. The fragment is the only
// carrier of the code and secret, so parsing, rejecting and clearing it are
// checked here rather than through the DOM.
import assert from "node:assert/strict";
import { readRelayPairing, pairingUrl, RELAY_PAIRING_TAG } from "../web/src/relay-pairing.js";

const good = { code: "AbCdEfGhIjKlMnOpQrSt", secret: "s".repeat(32) };

assert.deepEqual(readRelayPairing("#relay=" + good.code + "&secret=" + good.secret), good, "reads a complete pairing");
assert.deepEqual(readRelayPairing("relay=" + good.code + "&secret=" + good.secret), good, "works without the leading hash");
assert.equal(readRelayPairing("#relay=" + good.code), null, "a pairing without its secret is refused");
assert.equal(readRelayPairing("#relay=" + good.code + "&secret=short"), null, "a short secret is refused");
assert.equal(readRelayPairing("#relay=bad code&secret=" + good.secret), null, "a malformed code is refused");
assert.equal(readRelayPairing("#console"), null, "an unrelated hash is left alone");
assert.equal(readRelayPairing("#code=" + good.code + "&secret=" + good.secret), null, "only the app's own tag is read, so relay pages cannot be confused with app state");
assert.equal(readRelayPairing(""), null);

const built = pairingUrl("https://homekidchud.github.io/VeyraBrowser/web/#console", good);
assert.ok(built.startsWith("https://homekidchud.github.io/VeyraBrowser/web/" + RELAY_PAIRING_TAG), "replaces any existing fragment");
assert.deepEqual(readRelayPairing(built.slice(built.indexOf("#"))), good, "a built link reads back as the same pairing");
assert.equal(pairingUrl("https://app.test/", { code: "x", secret: "y" }), "", "an incomplete pairing builds no link");

process.stdout.write("relay pairing link: the app reads, validates, and rebuilds a pairing\n");
