import assert from "node:assert/strict";
import fs from "node:fs";
import { readServerFile } from "./server-source.js";

// A download started in Veyra used to be pulled through the proxy into this
// tab's memory: fine for a screenshot, wrong for a 700 MB game, and gone the
// moment the tab closed. The computer running the relay has the disk and the
// bandwidth, so the file is downloaded there and Veyra only records where it
// went. These checks pin both halves: the app hands the download over when the
// relay can take it, and it still falls back to the proxy when it cannot.
const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const serverSource = readServerFile("src/server.js");
const relaySource = readServerFile("relay/veyra-relay.js");

assert.match(appSource, /function relayCanDownload\(\)[\s\S]*?caps\.includes\("download"\)/,
  "the app reads the download capability the relay advertises");
assert.match(appSource, /const creds = session\?\.relayCode && session\?\.relaySecret \? \{ code: String\(session\.relayCode\), secret: String\(session\.relaySecret\) \} : storedRelayCreds\(\);/,
  "the session's credentials are used, and the kept ones when the session has none");
assert.match(appSource, /if \(!creds \|\| !relayHealth\.connected \|\| relayHealth\.code !== creds\.code\) return null;/,
  "the job goes only to the relay that is carrying this session");
assert.match(appSource, /\/api\/relay\/task\?code=\$\{encodeURIComponent\(creds\.code\)\}/,
  "the download is handed to the relay with the pairing code it belongs to");
assert.match(appSource, /"x-veyra-relay-secret": creds\.secret/,
  "and with the secret that proves this session may use it");
assert.match(appSource, /json: \{ kind: "download", url, name: name \|\| "" \}/,
  "the job says what to fetch and what to call it");
assert.match(appSource, /const onPc = await downloadOnRelay\(url, name/,
  "startDownload asks the relay before it asks the proxy");
assert.match(appSource, /savedOnPc: String\(onPc\.path \|\| ""\)/,
  "the path the computer wrote is kept with the entry");
assert.match(appSource, new RegExp("let session; try \\{ session = await ensureSession\\(\\); \\} catch \\(e\\) \\{ toast\\(e\\.message"),
  "a relay that cannot take the file leaves the ordinary download in place");
assert.match(appSource, /\$\{d\.savedOnPc \? ", saved on your PC" : ""\}/,
  "the list says when a file lives on the computer rather than in the tab");

assert.match(serverSource, /app\.post\('\/api\/relay\/task'/,
  "the server takes work from the relay's owner");
assert.match(serverSource, /await assertPublicUrl\(url\);\n      \/\/ The name is a name/,
  "a download target is checked against the public-address guard before it is handed on");
assert.match(relaySource, /if \(job && job\.kind === "download"\) return saveDownload\(job\);/,
  "the relay program writes the file itself");
assert.match(relaySource, /size: written/,
  "and reports the size as a size, not as a page body length");

console.log("relay-download-task: ok");
