import assert from "node:assert/strict";
import fs from "node:fs";
import { readServerFile } from "./server-source.js";

// The computer runs three jobs for Veyra: fetch a file into its own Downloads,
// open one with its own programs, and send one back so Veyra can open it
// anywhere. A download used to be pulled through this tab's memory — fine for a
// screenshot, wrong for a 700 MB game, and gone when the tab closed. These
// checks pin the hand-off, the return leg, and the fallback that keeps an
// ordinary download working for a visitor with no relay.
const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const uiSource = fs.readFileSync(new URL("../web/src/ui.js", import.meta.url), "utf8");
const serverSource = readServerFile("src/server.js");
const relaySource = readServerFile("relay/veyra-relay.js");
const egressSource = readServerFile("src/network/device-egress.js");

assert.match(appSource, /function relayHas\(cap\)[\s\S]*?caps\.includes\(cap\)/,
  "the app reads the capabilities the relay advertises");
assert.match(appSource, /const creds = session\?\.relayCode && session\?\.relaySecret \? \{ code: String\(session\.relayCode\), secret: String\(session\.relaySecret\) \} : storedRelayCreds\(\);/,
  "the session's credentials are used, and the kept ones when the session has none");
assert.match(appSource, /return creds\?\.code && creds\?\.secret && !creds\.paused && relayHealth\.connected && relayHealth\.code === String\(creds\.code\)/,
  "only the relay carrying this session is asked, and never one that stopped polling");
assert.match(appSource, /\/api\/relay\/task\?code=\$\{encodeURIComponent\(creds\.code\)\}/,
  "a job goes to the relay with the pairing code it belongs to");
assert.match(appSource, /"x-veyra-relay-secret": creds\.secret/,
  "and with the secret that proves this session may use it");
assert.match(appSource, /json: \{ kind, \.\.\.body \}/,
  "the job says what kind it is and what it needs");

assert.match(appSource, /const onPc = await relayTask\("download", \{ url, name: name \|\| "" \}\);/,
  "startDownload asks the relay before it asks the proxy");
assert.match(appSource, /savedOnPc: String\(onPc\.path \|\| ""\)/,
  "the path the computer wrote is kept with the entry");
assert.match(appSource, new RegExp("let session; try \\{ session = await ensureSession\\(\\); \\} catch \\(e\\) \\{ toast\\(e\\.message"),
  "a relay that cannot take the file leaves the ordinary download in place");
assert.match(appSource, /const handle = await window\.showSaveFilePicker\(\{ suggestedName: item\.name \}\);/,
  "the save picker does not reject the file with a wildcard extension");
assert.match(appSource, /\$\{d\.savedOnPc \? ", saved on your PC" : ""\}/,
  "the list says when a file lives on the computer rather than in the tab");

assert.match(appSource, /if \(d\.type === "veyra:download" && d\.url\) \{/,
  "the app accepts the page's download report");
assert.match(appSource, /frameFor\(t\)\?\.contentWindow !== e\.source \|\| t\.view !== "page" \|\| t\.localPage\) return;[\s\S]*?void startDownload\(url, String\(d\.name \|\| ""\)\.slice\(0, 180\)\);/,
  "only this tab's page frame may start a download, and it goes through the tracked download path");
assert.match(uiSource, /menuItem\("i-download", "Download this page", "", \(\) => B\.startDownload\(t\.url, ""\), \{ disabled: !onPage \}\)/,
  "the page menu can download the page a visitor is on");

assert.match(appSource, /data-open-pc="\$\{d\.id\}" title="Open it with the programs on your computer">Open</,
  "a file on the computer can be opened there");
assert.match(appSource, /data-send="\$\{d\.id\}" title="Upload it to Veyra and get a link">Send to Veyra</,
  "and sent back to Veyra");
assert.match(appSource, /await relayTask\(open \? "open" : "share", \{ path: d\.savedOnPc \}\)/,
  "both buttons run one job on the computer, named by the button");
assert.match(appSource, /toast\(`Sent to Veyra: \$\{d\.name\}`, \{ action: \(\) => go\(answer\.url, \{ newTab: true \}\)/,
  "a sent file comes back as a link Veyra can open");

assert.match(serverSource, /app\.post\('\/api\/relay\/task'/,
  "the server takes work from the relay's owner");
assert.match(serverSource, /await assertPublicUrl\(url\);\n      \/\/ The name is a name/,
  "a download target is checked against the public-address guard before it is handed on");
assert.match(serverSource, /if \(kind === 'share'\) \{/,
  "a file can be sent back through the same route");
assert.match(serverSource, /deviceEgress\.task\(verdict\.code, \{ kind: 'share', path: target, sessionId: verdict\.sid \|\| '', timeoutMs: 600000 \}\)/,
  "the return leg gets the time a real upload needs");
assert.match(egressSource, /\n  async act\(code, payload = \{\}\) \{/,
  "pressing a page keeps its own method");
assert.match(egressSource, /\n  task\(code, job\) \{/,
  "and running a task is a different one, so a press is never replaced by a fetch");

assert.match(relaySource, /const caps = \["download", "open", "share"\];/,
  "the relay offers all three to a machine that has no browser at all");
assert.match(relaySource, /if \(job && job\.kind === "download"\) return saveDownload\(job\);/,
  "the relay program writes the file itself");
assert.match(relaySource, /if \(job && job\.kind === "open"\) return openOnComputer\(job\);/,
  "and opens one with this computer's programs");
assert.match(relaySource, /if \(job && job\.kind === "share"\) return shareWithVeyra\(job\);/,
  "and uploads one back to Veyra");
assert.match(relaySource, /if \(!\(resolved \+ path\.sep\)\.startsWith\(root\)\) \{\n    return \{ id: job\.id, error: "That file is outside the folder this relay downloads into\.", errorCode: "DEVICE_SHARE_REFUSED" \};/,
  "a file outside the download folder is never uploaded");
assert.match(relaySource, /body: fs\.createReadStream\(resolved\),\n      duplex: "half"/,
  "the upload streams from disk instead of being read into memory");

console.log("relay-download-task: ok");
