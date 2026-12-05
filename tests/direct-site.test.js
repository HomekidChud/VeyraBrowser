// A site that answers the proxy with a Cloudflare check can still be played on
// the visitor's own connection. With a relay connected, the traffic already
// leaves from their machine, so the tab can load the site directly instead of
// showing the proxy's copy of the challenge.
import assert from "node:assert/strict";
import { siteHostKey, shouldLoadDirectly, rememberDirectSite, challengeDirectEligible } from "../web/src/direct-site.js";

assert.equal(siteHostKey("https://poxel.io/"), "poxel.io", "reads a plain host");
assert.equal(siteHostKey("https://www.poxel.io/game?x=1#y"), "poxel.io", "strips www and ignores path, query and fragment");
assert.equal(siteHostKey("https://Sub.Poxel.IO/"), "sub.poxel.io", "lowercases the host and keeps subdomains");
assert.equal(siteHostKey("not a url"), "", "refuses junk");
assert.equal(siteHostKey("javascript:alert(1)"), "", "refuses non-http schemes");

const sites = [];
assert.equal(shouldLoadDirectly({ url: "https://poxel.io/", sites, relayConnected: true }), false, "an unknown site keeps the proxy");
const remembered = rememberDirectSite(sites, "poxel.io");
assert.deepEqual(remembered, ["poxel.io"], "remembering a host keeps it");
assert.equal(shouldLoadDirectly({ url: "https://poxel.io/", sites: remembered, relayConnected: true }), true, "a remembered site loads directly");
assert.equal(shouldLoadDirectly({ url: "https://poxel.io/", sites: remembered, relayConnected: false }), false, "without a relay the proxy stays, because a direct load would expose the visitor's address");
assert.equal(shouldLoadDirectly({ url: "https://poxel.io/", sites: remembered, relayConnected: true, enabled: false }), false, "the setting can turn it off");
assert.equal(shouldLoadDirectly({ url: "https://other.example/", sites: remembered, relayConnected: true }), false, "another host is unaffected");

assert.deepEqual(rememberDirectSite(["a.example", "poxel.io"], "poxel.io"), ["poxel.io", "a.example"], "re-remembering moves a host to the front without duplicating it");
assert.deepEqual(rememberDirectSite(["a.example"], "poxel.io", 2), ["poxel.io", "a.example"], "the list keeps order");
assert.deepEqual(rememberDirectSite(["a.example", "b.example"], "poxel.io", 2), ["poxel.io", "a.example"], "the list is capped");
assert.deepEqual(rememberDirectSite(["a.example"], ""), ["a.example"], "an empty host changes nothing");

assert.equal(challengeDirectEligible({ kind: "cloudflare", relayConnected: true }), true, "a Cloudflare check may fall back to a direct load");
assert.equal(challengeDirectEligible({ kind: "turnstile", relayConnected: true }), true, "a Turnstile check may too");
assert.equal(challengeDirectEligible({ kind: "blocked", relayConnected: true }), false, "a network-level block cannot be fixed by a direct load");
assert.equal(challengeDirectEligible({ kind: "cloudflare", relayConnected: false }), false, "without a relay the check stays inside the proxy");
assert.equal(challengeDirectEligible({ kind: "cloudflare", relayConnected: true, enabled: false }), false, "the setting applies here too");

process.stdout.write("direct site: challenged sites load directly only while a relay is connected\n");
