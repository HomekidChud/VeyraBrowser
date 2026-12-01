// Large-extension storage. localStorage is capped at about 5 MB, so the file bundle of big
// extensions (Tampermonkey, Dark Reader...) lives in IndexedDB and is mirrored in memory so the
// rest of the extension code can keep reading records synchronously.
const DB_NAME = "veyra-extension-files", STORE = "bundles";
export const SPILL_BYTES = 64 * 1024;
const mem = new Map();
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
async function tx(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode); const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r?.result); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
  });
}

export const filesRefOf = d => `${d.id}:${d.installedAt || 0}`;
export const filesSize = files => Object.values(files || {}).reduce((n, v) => n + (typeof v === "string" ? v.length : 0), 0);

/** Replace big `files` maps with a `filesRef`, remembering them in memory and persisting to IndexedDB. */
export function toStorable(list) {
  const out = [];
  const keep = new Set();
  for (const raw of list) {
    const { filesMissing, ...d } = raw || {};
    if (d?.kind === "chrome" && d.files && filesSize(d.files) > SPILL_BYTES) {
      const ref = d.filesRef || filesRefOf(d);
      keep.add(ref);
      if (mem.get(ref) !== d.files) { mem.set(ref, d.files); tx("readwrite", s => s.put(d.files, ref)).catch(() => {}); }
      const { files, ...rest } = d; out.push({ ...rest, filesRef: ref });
    } else { if (d?.filesRef) keep.add(d.filesRef); out.push(d); }
  }
  return { out, keep };
}
export function pruneFiles(keep) {
  for (const ref of [...mem.keys()]) if (!keep.has(ref)) mem.delete(ref);
  tx("readwrite", s => s.getAllKeys()).then(async () => {
    const db = await openDb();
    const t = db.transaction(STORE, "readwrite"); const s = t.objectStore(STORE);
    s.getAllKeys().onsuccess = e => { for (const k of e.target.result) if (!keep.has(k)) s.delete(k); };
  }).catch(() => {});
}
/** Re-attach `files` to records that were spilled to IndexedDB. */
export function hydrateRecords(list) {
  return list.map(d => d?.filesRef ? { ...d, files: mem.get(d.filesRef) || d.files || {}, filesMissing: !mem.has(d.filesRef) } : d);
}
export async function loadAllFiles(refs) {
  for (const ref of refs) {
    if (mem.has(ref)) continue;
    try { const v = await tx("readonly", s => s.get(ref)); if (v) mem.set(ref, v); } catch {}
  }
}
