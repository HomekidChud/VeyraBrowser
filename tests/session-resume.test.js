import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sessionResumeAction,
  claimSessionOwnerRecord,
  SESSION_OWNER_TTL_MS
} from "../web/src/session-resume.js";

const now = 1_000_000;
const savedId = "sess-1";

test("a reload in the tab that owns the session resumes it without asking", () => {
  const action = sessionResumeAction({
    savedId,
    owners: { [savedId]: { tabId: "tab-a", at: now - 5_000 } },
    tabId: "tab-a",
    now
  });
  assert.equal(action, "resume-silent");
});

test("a second tab never adopts a session another tab is using", () => {
  const action = sessionResumeAction({
    savedId,
    owners: { [savedId]: { tabId: "tab-a", at: now - 5_000 } },
    tabId: "tab-b",
    now
  });
  assert.equal(action, "new-session");
});

test("a stale owner record still asks instead of silently taking over", () => {
  const action = sessionResumeAction({
    savedId,
    owners: { [savedId]: { tabId: "tab-a", at: now - SESSION_OWNER_TTL_MS - 1 } },
    tabId: "tab-b",
    now
  });
  assert.equal(action, "prompt");
});

test("a saved session with no owner record asks before reuse", () => {
  assert.equal(sessionResumeAction({ savedId, owners: {}, tabId: "tab-a", now }), "prompt");
  assert.equal(sessionResumeAction({ savedId, owners: null, tabId: "tab-a", now }), "prompt");
});

test("an owner record for a different session is ignored", () => {
  const action = sessionResumeAction({
    savedId,
    owners: { "sess-other": { tabId: "tab-a", at: now - 1_000 } },
    tabId: "tab-a",
    now
  });
  assert.equal(action, "prompt");
});

test("no saved session means a fresh start with no prompt", () => {
  assert.equal(sessionResumeAction({ savedId: "", owners: {}, tabId: "tab-a", now }), "new-session");
  assert.equal(sessionResumeAction({ savedId: null, owners: null, tabId: "tab-a", now }), "new-session");
});

test("claiming keeps other tabs' live sessions and refreshes this one", () => {
  const owners = claimSessionOwnerRecord(
    { "sess-1": { tabId: "tab-a", at: now - 5_000 }, "sess-2": { tabId: "tab-b", at: now - 9_000 } },
    "sess-3",
    "tab-c",
    { now }
  );
  assert.deepEqual(owners["sess-1"], { tabId: "tab-a", at: now - 5_000 });
  assert.deepEqual(owners["sess-2"], { tabId: "tab-b", at: now - 9_000 });
  assert.deepEqual(owners["sess-3"], { tabId: "tab-c", at: now });

  const reloaded = sessionResumeAction({ savedId: "sess-3", owners, tabId: "tab-c", now: now + 1_000 });
  assert.equal(reloaded, "resume-silent");
  const otherTab = sessionResumeAction({ savedId: "sess-3", owners, tabId: "tab-a", now: now + 1_000 });
  assert.equal(otherTab, "new-session");
});

test("claiming drops expired records so the map cannot grow forever", () => {
  const owners = claimSessionOwnerRecord(
    { old: { tabId: "tab-a", at: now - SESSION_OWNER_TTL_MS - 1 }, live: { tabId: "tab-b", at: now - 1_000 } },
    "sess-new",
    "tab-c",
    { now }
  );
  assert.equal(owners.old, undefined);
  assert.ok(owners.live);
  assert.ok(owners["sess-new"]);
});

test("claiming caps the number of stored records", () => {
  const many = {};
  for (let i = 0; i < 20; i++) many[`s${i}`] = { tabId: "tab", at: now - i * 100 };
  const owners = claimSessionOwnerRecord(many, "newest", "tab-x", { now });
  assert.ok(Object.keys(owners).length <= 12);
  assert.ok(owners.newest);
  assert.equal(owners.s19, undefined);
});
