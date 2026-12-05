import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sessionResumeAction,
  SESSION_OWNER_TTL_MS
} from "../web/src/session-resume.js";

const now = 1_000_000;
const savedId = "sess-1";

test("a reload in the tab that owns the session resumes it without asking", () => {
  const action = sessionResumeAction({
    savedId,
    owner: { id: savedId, tabId: "tab-a", at: now - 5_000 },
    tabId: "tab-a",
    now
  });
  assert.equal(action, "resume-silent");
});

test("a second tab never adopts a session another tab is using", () => {
  const action = sessionResumeAction({
    savedId,
    owner: { id: savedId, tabId: "tab-a", at: now - 5_000 },
    tabId: "tab-b",
    now
  });
  assert.equal(action, "new-session");
});

test("a stale owner record still asks instead of silently taking over", () => {
  const action = sessionResumeAction({
    savedId,
    owner: { id: savedId, tabId: "tab-a", at: now - SESSION_OWNER_TTL_MS - 1 },
    tabId: "tab-b",
    now
  });
  assert.equal(action, "prompt");
});

test("a saved session with no owner record asks before reuse", () => {
  assert.equal(sessionResumeAction({ savedId, owner: null, tabId: "tab-a", now }), "prompt");
});

test("an owner record for a different session is ignored", () => {
  const action = sessionResumeAction({
    savedId,
    owner: { id: "sess-other", tabId: "tab-a", at: now - 1_000 },
    tabId: "tab-a",
    now
  });
  assert.equal(action, "prompt");
});

test("no saved session means a fresh start with no prompt", () => {
  assert.equal(sessionResumeAction({ savedId: "", owner: null, tabId: "tab-a", now }), "new-session");
  assert.equal(sessionResumeAction({ savedId: null, owner: null, tabId: "tab-a", now }), "new-session");
});
