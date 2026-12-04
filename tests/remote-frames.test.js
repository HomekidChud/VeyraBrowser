import { test } from "node:test";
import assert from "node:assert/strict";
import { frameReader, latestFramePump, makeRemoteFrames, measureVeyraConnection, streamPreset } from "../web/src/remote-frames.js";

test("frames survive split headers, chunks, multiple frames and heartbeats", () => {
  const frames = [];
  const push = frameReader(a => frames.push([...a]));
  const wire = Uint8Array.of(0, 0, 0, 3, 8, 9, 10, 0, 0, 0, 0, 0, 0, 0, 1, 11);
  for (const [a, b] of [[0, 1], [1, 6], [6, 8], [8, 16]]) push(wire.subarray(a, b));
  assert.deepEqual(frames, [[8, 9, 10], [11]]);
  assert.throws(() => push(Uint8Array.of(255, 255, 255, 255)), RangeError);
  assert.equal(streamPreset("__proto__"), "adaptive");
});

test("a burst keeps only the latest queued picture, and stop releases pending work", async () => {
  const decoded = [], drawn = [], released = [], paints = new Map();
  const pause = () => new Promise(resolve => setImmediate(resolve));
  let id = 0;
  const pump = latestFramePump({
    decode: n => new Promise(resolve => decoded.push([n, () => resolve({ n, close: () => released.push(n) })])),
    draw: bitmap => drawn.push(bitmap.n),
    requestPaint: fn => { paints.set(++id, fn); return id; },
    cancelPaint: key => paints.delete(key)
  });
  for (const n of [1, 2, 3, 4]) pump.push(n);
  assert.deepEqual(decoded.map(([n]) => n), [1]);
  decoded[0][1](); await pause();
  assert.deepEqual(decoded.map(([n]) => n), [1, 4]);
  decoded[1][1](); await pause();
  paints.get(1)();
  assert.deepEqual(drawn, [4]);
  pump.push(5); pump.stop();
  decoded[2][1](); await pause();
  assert.deepEqual(released, [1, 4, 5]);
  assert.deepEqual(drawn, [4]);
});

test("a newer frame arriving during decode closes the obsolete bitmap before paint", async () => {
  const decoded = [], drawn = [], released = [], paints = [];
  const pause = () => new Promise(resolve => setImmediate(resolve));
  const pump = latestFramePump({
    decode: n => new Promise(resolve => decoded.push([n, () => resolve({ n, close: () => released.push(n) })])),
    draw: bitmap => drawn.push(bitmap.n),
    requestPaint: fn => { paints.push(fn); return paints.length; },
    cancelPaint: () => {}
  });
  pump.push(1);
  pump.push(2);
  decoded[0][1]();
  await pause();
  assert.deepEqual(released, [1]);
  assert.deepEqual(decoded.map(([n]) => n), [1, 2]);
  decoded[1][1]();
  await pause();
  paints.at(-1)();
  assert.deepEqual(drawn, [2]);
  pump.stop();
});

test("connection check uses non-cacheable HTTP round trips and reports missing data explicitly", async () => {
  let now = 0;
  const times = [51, 27, 36];
  const measured = await measureVeyraConnection("https://veyra.invalid", {
    clock: () => now,
    request: async (url, options) => {
      assert.equal(options.cache, "no-store");
      if (url.endsWith("/health")) { now += times.shift(); return Response.json({ ok: true }); }
      return Response.json({ chromiumEnabled: false });
    }
  });
  assert.deepEqual(measured, { samples: 3, median: 36, spread: 24, availability: false });
  const offline = await measureVeyraConnection("https://veyra.invalid", { request: async () => { throw new Error("offline"); } });
  assert.deepEqual(offline, { samples: 0, median: null, spread: null, availability: null });
});

test("a stalled stream reports a bounded first-frame failure without pretending it painted", async () => {
  const states = [];
  const originalBitmap = globalThis.createImageBitmap;
  let releaseRead;
  const reader = {
    read: () => new Promise(resolve => { releaseRead = resolve; }),
    cancel: async () => { releaseRead?.({ done: true }); }
  };
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  const frames = makeRemoteFrames({
    base: "https://veyra.invalid", firstFrameTimeoutMs: 10,
    request: async (_url, { signal }) => {
      signal.addEventListener("abort", () => { void reader.cancel(); }, { once: true });
      return { ok: true, status: 200, headers: { get: () => "application/vnd.veyra.jpeg-stream" }, body: { getReader: () => reader } };
    },
    draw: () => assert.fail("a stream without a frame must not draw"),
    onState: state => states.push(state)
  });
  try {
    frames.start("session-1", "owner-1", "adaptive");
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.ok(states.includes("unavailable"));
    assert.equal(frames.hasPainted("session-1"), false);
    frames.stop();
    assert.equal(frames.hasPainted("session-1"), false);
  } finally {
    frames.stop();
    if (originalBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = originalBitmap;
  }
});

test("paint readiness becomes true only after a remote frame is drawn", async () => {
  const originals = {
    bitmap: globalThis.createImageBitmap,
    raf: globalThis.requestAnimationFrame,
    cancelRaf: globalThis.cancelAnimationFrame
  };
  let releaseRead, draws = 0;
  const reader = {
    read: () => new Promise(resolve => { releaseRead = resolve; }),
    cancel: async () => { releaseRead?.({ done: true }); }
  };
  globalThis.createImageBitmap = async () => ({ width: 2, height: 2, close() {} });
  globalThis.requestAnimationFrame = fn => setTimeout(fn, 0);
  globalThis.cancelAnimationFrame = clearTimeout;
  const frames = makeRemoteFrames({
    base: "https://veyra.invalid", firstFrameTimeoutMs: 500,
    request: async (_url, { signal }) => {
      const bytes = Uint8Array.of(0, 0, 0, 2, 255, 216);
      let sent = false;
      const streamReader = {
        read: () => {
          if (!sent) { sent = true; return Promise.resolve({ done: false, value: bytes }); }
          return reader.read();
        },
        cancel: reader.cancel
      };
      signal.addEventListener("abort", () => { void streamReader.cancel(); }, { once: true });
      return { ok: true, status: 200, headers: { get: () => "application/vnd.veyra.jpeg-stream" }, body: { getReader: () => streamReader } };
    },
    draw: () => { draws++; return true; }
  });
  try {
    frames.start("session-2", "owner-2", "adaptive");
    assert.equal(frames.hasPainted("session-2"), false);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(draws, 1);
    assert.equal(frames.hasPainted("session-2"), true);
  } finally {
    frames.stop();
    if (originals.bitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = originals.bitmap;
    if (originals.raf === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = originals.raf;
    if (originals.cancelRaf === undefined) delete globalThis.cancelAnimationFrame;
    else globalThis.cancelAnimationFrame = originals.cancelRaf;
  }
});
