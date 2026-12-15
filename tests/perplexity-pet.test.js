/* Perplexity pet commands must report state and use the tab ids that list_tabs returns. */
import assert from "node:assert";
import { readFileSync } from "node:fs";

const pet = readFileSync(new URL("../web/src/perplexity-pet.js", import.meta.url), "utf8");
const docs = readFileSync(new URL("../docs/perplexity-connector-skill.md", import.meta.url), "utf8");

assert.match(pet, /function snapshotState\(B\)/, "pet must build a tab-state snapshot");
assert.match(pet, /case "snapshot":/, "pet must support an on-demand snapshot action");
assert.match(pet, /if \(!result\.snapshot\) result = \{ \.\.\.result, snapshot: snapshotState\(B\) \}/, "every successful pet result must include a snapshot");
assert.match(pet, /const CURSOR_STORE = "veyra:perplexity-cursor:"/, "pet must persist its event cursor");
assert.match(pet, /async function primeCursor\(\)/, "pet must start from the latest cursor when none is saved");
assert.match(pet, /writeCursor\(token, cursor\)/, "pet must save the cursor as events are read");
assert.match(pet, /case "update":\n      case "reload":/, "pet must support update and reload actions");
assert.match(pet, /reloadAfterResult = true/, "update must schedule a reload");
assert.match(pet, /location\.reload\(\)/, "update must reload the app");
assert.match(pet, /B\.switchTab\(String\(args\.id\)\)/, "switch_tab must preserve string tab ids");
assert.match(pet, /B\.closeTab\(String\(args\.id\)\)/, "close_tab must preserve string tab ids");
assert.doesNotMatch(pet, /(?:switchTab|closeTab)\(Number\(args\.id\)\)/, "string tab ids must not be coerced to numbers");
assert.match(docs, /\| `snapshot` \| none \|/, "connector docs must list the snapshot action");
assert.match(docs, /\| `update` \| none \|/, "connector docs must list the update action");
assert.match(docs, /This is tab state, not a screenshot image/, "connector docs must explain snapshot limits");

console.log("perplexity-pet.test.js — all assertions passed");
