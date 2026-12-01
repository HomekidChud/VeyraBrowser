/*
 * Pure helpers that turn an unpacked extension folder into things Veyra can run:
 *   - bundleModules: ES-module graph -> one classic script (blob workers and
 *     sandboxed pages cannot resolve relative imports)
 *   - buildExtensionPage: popup/options HTML -> { html, css, scripts, assets }
 *   - parseServerList: veyra-servers.json -> server pool entries
 */

const dirname = p => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";

export function resolvePath(from, spec) {
  const parts = (spec.startsWith("/") ? spec.slice(1) : `${dirname(from)}/${spec}`).split("/");
  const out = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop(); else out.push(part);
  }
  return out.join("/");
}

export function hasModuleSyntax(code) {
  return /^\s*(?:import\s*(?:[\w${*"'])|export\s+(?:default|async|function|class|const|let|var|\{|\*))/m.test(String(code));
}

const IMPORT_RE = /^[ \t]*import\s+(?:([\w$]+)\s*,?\s*)?(?:\*\s*as\s+([\w$]+)|\{([^}]*)\})?\s*(?:from\s*)?(['"])([^'"\n]+)\4\s*;?/gm;
const EXPORT_DECL_RE = /^([ \t]*)export\s+((?:async\s+)?function\*?|class|const|let|var)\s+([\w$]+)/gm;
const EXPORT_LIST_RE = /^[ \t]*export\s*\{([^}]*)\}\s*(?:from\s*(['"])([^'"\n]+)\2)?\s*;?/gm;
const EXPORT_DEFAULT_RE = /^([ \t]*)export\s+default\s+/gm;

function transformModule(path, code, files) {
  const deps = [];
  const exportsAssigned = [];
  const header = [];
  let out = String(code);
  let n = 0;

  out = out.replace(EXPORT_LIST_RE, (_, list, _q, from) => {
    const pairs = list.split(",").map(s => s.trim()).filter(Boolean).map(s => {
      const m = s.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/); return m ? [m[1], m[2] || m[1]] : null;
    }).filter(Boolean);
    if (from) {
      const target = resolvePath(path, from); deps.push(target);
      const v = `__r${n++}`;
      return `var ${v} = __req(${JSON.stringify(target)}); ${pairs.map(([a, b]) => `__exports.${b} = ${v}.${a};`).join(" ")}`;
    }
    for (const [a, b] of pairs) exportsAssigned.push([b, a]);
    return "";
  });
  out = out.replace(IMPORT_RE, (_, def, ns, named, _q, spec) => {
    if (!/^[./]/.test(spec)) throw new Error(`${path}: cannot import "${spec}". Extensions must bundle their own dependencies.`);
    const target = resolvePath(path, spec);
    if (typeof files[target] !== "string") throw new Error(`${path}: imported file is missing: ${spec}`);
    deps.push(target);
    const v = `__m${n++}`;
    const lines = [`var ${v} = __req(${JSON.stringify(target)});`];
    if (def) lines.push(`var ${def} = ${v}.default;`);
    if (ns) lines.push(`var ${ns} = ${v};`);
    if (named) for (const part of named.split(",").map(s => s.trim()).filter(Boolean)) {
      const m = part.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);
      if (m) lines.push(`var ${m[2] || m[1]} = ${v}.${m[1]};`);
    }
    return lines.join(" ");
  });
  out = out.replace(EXPORT_DEFAULT_RE, (_, ind) => `${ind}__exports.default = `);
  out = out.replace(EXPORT_DECL_RE, (_, ind, kind, name) => { exportsAssigned.push([name, name]); return `${ind}${kind} ${name}`; });
  if (/^\s*export\s*\*/m.test(out)) throw new Error(`${path}: "export *" is not supported by Veyra's extension bundler.`);
  return { deps, body: `${header.join("\n")}${out}\n${exportsAssigned.map(([e, l]) => `__exports.${e} = ${l};`).join("\n")}` };
}

/** Bundle `entry` and everything it imports into one classic script. */
export function bundleModules(files, entry) {
  const order = [];
  const seen = new Set();
  const defs = new Map();
  const visit = path => {
    if (seen.has(path)) return;
    seen.add(path);
    const src = files[path];
    if (typeof src !== "string") throw new Error(`Missing module: ${path}`);
    const mod = transformModule(path, src, files);
    defs.set(path, mod.body);
    mod.deps.forEach(visit);
    order.push(path);
  };
  visit(entry);
  const body = order.map(p => `__defs[${JSON.stringify(p)}] = function (__exports) {\n${defs.get(p)}\n};`).join("\n");
  return `;(function () {\nvar __defs = {}, __cache = {};\nfunction __req(p) {\n  if (__cache[p]) return __cache[p].exports;\n  var m = __cache[p] = { exports: {} };\n  __defs[p](m.exports);\n  return m.exports;\n}\n${body}\n__req(${JSON.stringify(entry)});\n})();`;
}

/** Use the bundler only when the file actually uses module syntax. */
const IMPORT_CALL = /\bimportScripts\s*\(([^)]*)\)\s*;?/g;

/**
 * Classic MV3 workers pull shared files in with importScripts("lib/x.js").
 * A blob worker has no extension origin, so a relative path can never resolve
 * there. Inline every referenced file at the call site instead: same order,
 * same globals, no network.
 */
function expandImportScripts(files, path, base = path, seen = new Set(), depth = 0) {
  const code = files[path];
  if (typeof code !== "string") throw new Error(`Missing script: ${path}`);
  if (depth > 8) throw new Error(`importScripts() nests too deeply at ${path}.`);
  if (seen.has(path)) return "";
  seen.add(path);
  return code.replace(IMPORT_CALL, match => {
    const specs = [...match.matchAll(/["']([^"']+)["']/g)].map(m => m[1]);
    if (!specs.length) return match;
    return specs.map(spec => {
      if (/^[a-z][a-z0-9+.-]*:/i.test(spec)) return `/* remote import skipped: ${spec} */`;
      const target = resolvePath(base, spec);
      if (typeof files[target] !== "string") throw new Error(`importScripts() could not find ${spec} (from ${path}).`);
      return expandImportScripts(files, target, base, seen, depth + 1);
    }).join("\n");
  });
}

export function prepareScript(files, path) {
  const raw = files[path];
  if (typeof raw !== "string") throw new Error(`Missing script: ${path}`);
  IMPORT_CALL.lastIndex = 0;
  const code = IMPORT_CALL.test(raw) ? expandImportScripts(files, path) : raw;
  IMPORT_CALL.lastIndex = 0;
  return hasModuleSyntax(code) ? bundleModules(files, path) : code;
}

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find(v => v != null);

/** Extract styles/scripts from an extension page; the host re-runs them in a sandbox. */
export function buildExtensionPage(files, path) {
  const raw = files[path];
  if (typeof raw !== "string") return null;
  const styles = [], scripts = [], warnings = [];
  let html = raw.replace(/<link\b[^>]*>/gi, tag => {
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const href = attr(tag, "href"); if (!href || /^[a-z]+:/i.test(href)) return "";
    const target = resolvePath(path, href);
    if (typeof files[target] === "string") styles.push(files[target]); else warnings.push(`${path}: stylesheet ${href} is missing.`);
    return "";
  });
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (_, attrs) => {
    const src = attr(`<script ${attrs}>`, "src");
    if (!src || /^[a-z]+:/i.test(src)) { warnings.push(`${path}: inline or remote scripts are not allowed in extension pages.`); return ""; }
    const target = resolvePath(path, src);
    try { scripts.push(prepareScript(files, target)); } catch (e) { warnings.push(e.message); }
    return "";
  });
  html = html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi, "");
  const assets = {};
  for (const [p, content] of Object.entries(files)) if (typeof content === "string" && content.startsWith("data:image/")) assets[p] = content;
  return { path, html, css: styles.join("\n"), scripts, assets, warnings };
}

const KINDS = new Set(["render", "fly", "railway", "koyeb", "vps", "cloudflare", "custom"]);
/** veyra-servers.json: { "servers": [{name,url,kind,priority}] } or a plain array of URLs. */
export function parseServerList(raw) {
  let data;
  try { data = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return []; }
  const list = Array.isArray(data) ? data : Array.isArray(data?.servers) ? data.servers : [];
  const out = [];
  for (const item of list.slice(0, 50)) {
    const s = typeof item === "string" ? { url: item } : item;
    let url = "";
    try {
      const u = new URL(String(s?.url || ""));
      const loop = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
      if (/^https?:$/.test(u.protocol) && !u.username && !u.password && !u.search && !u.hash && (u.protocol === "https:" || loop)) url = u.href.replace(/\/$/, "");
    } catch {}
    if (!url) continue;
    out.push({ name: String(s.name || new URL(url).hostname).slice(0, 60), url, kind: KINDS.has(s.kind) ? s.kind : "custom", priority: Number.isFinite(Number(s.priority)) ? Number(s.priority) : (out.length + 1) * 10, enabled: s.enabled !== false });
  }
  return out;
}
