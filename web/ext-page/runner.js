/*
 * Sandboxed host for extension popup and options pages. The parent (Veyra)
 * sends { html, css, scripts, assets, shim } once this frame reports ready.
 * Everything runs from blob: scripts, so no inline script or eval is needed.
 * The frame is sandboxed without allow-same-origin: it has no access to
 * Veyra's storage, cookies or DOM, and its only channel is postMessage.
 */
(function () {
  "use strict";
  var host = window.parent;
  var started = false;
  var lateListeners = [];
  var pageSelf = { __veyraPage: true, onmessage: null, postMessage: function (m) { host.postMessage(m, "*"); } };

  function resolvePath(from, spec) {
    var base = from.indexOf("/") >= 0 ? from.slice(0, from.lastIndexOf("/")) : "";
    var parts = (spec.charAt(0) === "/" ? spec.slice(1) : base + "/" + spec).split("/");
    var out = [];
    parts.forEach(function (p) { if (!p || p === ".") return; if (p === "..") out.pop(); else out.push(p); });
    return out.join("/");
  }
  function runBlob(code) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      var s = document.createElement("script");
      s.src = url;
      s.onload = s.onerror = function () { resolve(); };
      document.head.appendChild(s);
    });
  }
  // Pages usually wait for DOMContentLoaded; the DOM is already built, so run those handlers after the scripts load.
  var nativeAdd = document.addEventListener.bind(document);
  document.addEventListener = function (type, fn, opts) {
    if (!started || type !== "DOMContentLoaded") return nativeAdd(type, fn, opts);
    lateListeners.push(fn);
  };
  var nativeWinAdd = window.addEventListener.bind(window);
  window.addEventListener = function (type, fn, opts) {
    if (type === "load" && typeof fn === "function") { lateListeners.push(fn); return; }
    return nativeWinAdd(type, fn, opts);
  };
  window.close = function () { host.postMessage({ __veyraPageClose: true }, "*"); };
  window.addEventListener("error", function (e) { host.postMessage({ __veyraPageError: String(e.message || "error").slice(0, 300) }, "*"); });

  async function start(init) {
    started = true;
    var doc = new DOMParser().parseFromString(String(init.html || ""), "text/html");
    document.title = doc.title || "Extension";
    if (doc.documentElement.lang) document.documentElement.lang = doc.documentElement.lang;
    Array.prototype.forEach.call(doc.head.children, function (n) {
      if (n.tagName === "META" && /content-security-policy/i.test(n.getAttribute("http-equiv") || "")) return;
      if (n.tagName === "SCRIPT" || n.tagName === "LINK") return;
      document.head.appendChild(document.importNode(n, true));
    });
    var style = document.createElement("style");
    style.textContent = String(init.css || "");
    document.head.appendChild(style);
    document.body.className = doc.body.className;
    document.body.innerHTML = doc.body.innerHTML;
    var assets = init.assets || {};
    Array.prototype.forEach.call(document.querySelectorAll("img[src], source[src]"), function (el) {
      var src = el.getAttribute("src");
      if (/^(data|blob|https):/i.test(src)) return;
      var hit = assets[resolvePath(init.path || "", src)];
      if (hit) el.setAttribute("src", hit); else el.removeAttribute("src");
    });
    await runBlob("(function (self) {\n" + init.shim + "\n})(window.__veyraSelf);");
    Object.defineProperty(window, "chrome", { value: pageSelf.chrome, configurable: true, writable: true });
    Object.defineProperty(window, "browser", { value: pageSelf.chrome, configurable: true, writable: true });
    var scripts = init.scripts || [];
    for (var i = 0; i < scripts.length; i++) await runBlob(scripts[i]);
    lateListeners.splice(0).forEach(function (fn) { try { fn(new Event("DOMContentLoaded")); } catch (e) { host.postMessage({ __veyraPageError: String(e && e.message) }, "*"); } });
    function report() { host.postMessage({ __veyraPageSize: { h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth } }, "*"); }
    if (window.ResizeObserver) new ResizeObserver(report).observe(document.documentElement);
    report();
  }

  window.__veyraSelf = pageSelf;
  nativeWinAdd("message", function (ev) {
    if (ev.source !== host) return;
    var m = ev.data;
    if (!m || typeof m !== "object") return;
    if (m.__veyraPageInit && !started) { start(m.__veyraPageInit); return; }
    if (typeof pageSelf.onmessage === "function") pageSelf.onmessage({ data: m });
  });
  host.postMessage({ __veyraPageReady: true }, "*");
})();
