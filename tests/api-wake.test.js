import assert from "node:assert/strict";
import { waitForHealthyEndpoint } from "../web/src/api-endpoints.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json" }
});

// A Render instance that was asleep answers nothing for a while and then
// comes up. The boot path must wait for it instead of calling it dead and
// reloading the page.
{
  let calls = 0;
  const started = Date.now();
  const api = await waitForHealthyEndpoint(
    { primary: "https://cold.example", fallbacks: [], enabled: true, timeoutMs: 30 },
    {
      fetchImpl: async () => {
        calls += 1;
        if (calls <= 3) { await new Promise(resolve => setTimeout(resolve, 5)); throw new Error("connection refused"); }
        return json({ ok: true, api: "veyra" });
      },
      deadlineMs: 2_000,
      sleep: ms => new Promise(resolve => setTimeout(resolve, Math.min(ms, 10)))
    }
  );
  assert.equal(api, "https://cold.example", "the waking server is used once it answers");
  assert.equal(calls, 4, "it retried until the server was up");
  assert.equal(globalThis.__VEYRA_API_READY__, true, "readiness is reported once it answers");
  assert.ok(Date.now() - started < 2_000, "it does not wait longer than the deadline");
}

// A backend that never answers ends the wait, so the caller can show the
// maintenance screen rather than hanging forever.
{
  const started = Date.now();
  const api = await waitForHealthyEndpoint(
    { primary: "https://dead.example", fallbacks: [], enabled: true, timeoutMs: 20 },
    {
      fetchImpl: async () => { throw new Error("down"); },
      deadlineMs: 250,
      sleep: ms => new Promise(resolve => setTimeout(resolve, Math.min(ms, 20)))
    }
  );
  assert.equal(api, "", "no answer means no endpoint");
  assert.ok(Date.now() - started < 1_500, "the wait is bounded");
}

// Failover still works while waking: a backup that answers first wins.
{
  const api = await waitForHealthyEndpoint(
    { primary: "https://cold.example", fallbacks: ["https://backup.example"], enabled: true, timeoutMs: 20 },
    {
      fetchImpl: async url => {
        if (String(url).startsWith("https://backup.example")) return json({ ok: true, api: "veyra" });
        throw new Error("cold");
      },
      deadlineMs: 1_000,
      sleep: ms => new Promise(resolve => setTimeout(resolve, Math.min(ms, 10)))
    }
  );
  assert.equal(api, "https://backup.example", "the healthy backup is chosen");
}

// Failover switched off keeps the configured primary, as before.
{
  let calls = 0;
  const api = await waitForHealthyEndpoint(
    { primary: "https://noswitch.example", fallbacks: [], enabled: false, timeoutMs: 20 },
    { fetchImpl: async () => { calls += 1; throw new Error("down"); }, deadlineMs: 500, sleep: () => Promise.resolve() }
  );
  assert.equal(api, "https://noswitch.example", "a disabled failover keeps the configured primary");
  assert.equal(calls, 0, "a disabled failover never probes");
}

console.log("API wake checks passed");
