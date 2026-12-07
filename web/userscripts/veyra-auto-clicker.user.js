// ==UserScript==
// @name         Veyra Auto Clicker
// @namespace    veyra.tools.autoclicker
// @version      1.0.0
// @description  Clicks an element or screen position on an interval, with a picker, click limit and hotkeys.
// @author       Veyra
// @match        *://*/*
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
  "use strict";

  var LS_KEY = "veyra-auto-clicker:v1";
  var DEFAULTS = {
    interval: 100,
    button: "left",
    mode: "element",
    selector: "",
    x: 0,
    y: 0,
    maxClicks: 0,
    collapsed: false,
    pos: null
  };

  var settings = loadSettings();
  var running = false;
  var timer = null;
  var clicks = 0;
  var target = null;
  var picking = false;
  var pickCleanup = null;
  var nextAt = 0;
  var lastPointer = { x: 0, y: 0 };

  function loadSettings() {
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = DEFAULTS[k]; });
    try {
      var raw = JSON.parse(localStorage.getItem(LS_KEY) || "{}");
      Object.keys(out).forEach(function (k) {
        if (raw[k] !== undefined && raw[k] !== null) out[k] = raw[k];
      });
    } catch (e) {}
    out.interval = clampInt(out.interval, 10, 600000, DEFAULTS.interval);
    out.maxClicks = clampInt(out.maxClicks, 0, 100000000, 0);
    out.x = clampInt(out.x, 0, 100000, 0);
    out.y = clampInt(out.y, 0, 100000, 0);
    if (out.button !== "right") out.button = "left";
    if (out.mode !== "fixed") out.mode = "element";
    return out;
  }

  function saveSettings() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(settings)); } catch (e) {}
  }

  function clampInt(value, min, max, fallback) {
    var n = parseInt(value, 10);
    if (!isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  // ---------- panel ----------

  var host = document.createElement("div");
  host.id = "veyra-auto-clicker-host";
  host.style.cssText = "all:initial;position:fixed;z-index:2147483647;top:0;left:0;";
  var shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML =
    '<style>' +
    ':host{all:initial}' +
    '.panel{position:fixed;top:16px;right:16px;width:268px;background:#141821;color:#e7ecf5;border:1px solid #2b3445;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.45);font:12px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;overflow:hidden}' +
    '.head{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#1b2130;cursor:move;user-select:none}' +
    '.dot{width:8px;height:8px;border-radius:50%;background:#5b6b85;flex:none}' +
    '.panel.running .dot{background:#39d98a;box-shadow:0 0 8px #39d98a}' +
    '.head b{font-size:12px;font-weight:600;letter-spacing:.02em;flex:1}' +
    '.head button{all:unset;cursor:pointer;color:#9fb0c9;font-size:14px;padding:0 4px}' +
    '.head button:hover{color:#fff}' +
    '.body{padding:10px 12px 12px;display:flex;flex-direction:column;gap:8px}' +
    '.panel.collapsed .body{display:none}' +
    'label{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#9fb0c9}' +
    'input,select{background:#0f131b;border:1px solid #2b3445;border-radius:7px;color:#e7ecf5;padding:4px 6px;font:inherit;min-width:0}' +
    'input[type=number]{width:84px}' +
    'input:focus,select:focus{outline:none;border-color:#4c7dff}' +
    '.row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}' +
    '.row .target{color:#8ea2bf;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    'button.btn{all:unset;cursor:pointer;background:#232c3d;border:1px solid #33405a;border-radius:7px;padding:4px 9px;color:#dbe5f4}' +
    'button.btn:hover{background:#2b3648}' +
    '.actions{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px}' +
    'button.primary{all:unset;cursor:pointer;background:#4c7dff;color:#fff;border-radius:8px;padding:6px 16px;font-weight:600;text-align:center}' +
    'button.primary.stop{background:#e5484d}' +
    '.status{color:#8ea2bf;text-align:right;flex:1}' +
    '.hint{color:#5f7089;font-size:11px;line-height:1.35}' +
    '.hidden{display:none!important}' +
    '</style>' +
    '<div class="panel' + (settings.collapsed ? " collapsed" : "") + '">' +
    '  <div class="head" data-drag><span class="dot"></span><b>Auto Clicker</b><button data-min title="Collapse">' + (settings.collapsed ? "+" : "–") + "</button></div>" +
    '  <div class="body">' +
    '    <label>Interval (ms)<input data-interval type="number" min="10" step="10"></label>' +
    '    <label>Mouse button<select data-button><option value="left">Left</option><option value="right">Right</option></select></label>' +
    '    <label>Mode<select data-mode><option value="element">Element</option><option value="fixed">Fixed position</option></select></label>' +
    '    <div class="row" data-element-row><button class="btn" data-pick>Pick element</button><span class="target" data-target>none</span></div>' +
    '    <div class="row hidden" data-fixed-row>' +
    '      <label>X<input data-x type="number" min="0" style="width:64px"></label>' +
    '      <label>Y<input data-y type="number" min="0" style="width:64px"></label>' +
    "      <button class=\"btn\" data-capture>Last click</button>" +
    "    </div>" +
    '    <label>Stop after<input data-max type="number" min="0" placeholder="0 = off" style="width:84px"> clicks</label>' +
    '    <div class="actions"><button class="primary" data-toggle>Start</button><span class="status" data-status>Idle</span></div>' +
    '    <div class="hint">Alt+Shift+A start/stop &middot; Alt+Shift+P pick element &middot; Esc cancels picking</div>' +
    "  </div>" +
    "</div>";

  var $ = function (sel) { return shadow.querySelector(sel); };
  var panel = $(".panel");
  var els = {
    interval: $("[data-interval]"),
    button: $("[data-button]"),
    mode: $("[data-mode]"),
    elementRow: $("[data-element-row]"),
    fixedRow: $("[data-fixed-row]"),
    target: $("[data-target]"),
    x: $("[data-x]"),
    y: $("[data-y]"),
    max: $("[data-max]"),
    toggle: $("[data-toggle]"),
    status: $("[data-status]"),
    min: $("[data-min]"),
    pick: $("[data-pick]"),
    capture: $("[data-capture]")
  };

  function mount() {
    var root = document.body || document.documentElement;
    if (root && !host.isConnected) root.appendChild(host);
    if (settings.pos) place(settings.pos.left, settings.pos.top);
    syncForm();
    updateTargetLabel();
  }

  function place(left, top) {
    var maxLeft = Math.max(0, window.innerWidth - 280);
    var maxTop = Math.max(0, window.innerHeight - 80);
    left = Math.min(maxLeft, Math.max(0, left));
    top = Math.min(maxTop, Math.max(0, top));
    panel.style.left = left + "px";
    panel.style.top = top + "px";
    panel.style.right = "auto";
  }

  function syncForm() {
    els.interval.value = String(settings.interval);
    els.button.value = settings.button;
    els.mode.value = settings.mode;
    els.x.value = String(settings.x);
    els.y.value = String(settings.y);
    els.max.value = String(settings.maxClicks);
    els.elementRow.classList.toggle("hidden", settings.mode !== "element");
    els.fixedRow.classList.toggle("hidden", settings.mode !== "fixed");
    panel.classList.toggle("running", running);
    els.toggle.textContent = running ? "Stop" : "Start";
    els.toggle.classList.toggle("stop", running);
    els.min.textContent = panel.classList.contains("collapsed") ? "+" : "–";
  }

  function updateTargetLabel() {
    if (settings.mode === "fixed") {
      els.target.textContent = "(" + settings.x + ", " + settings.y + ")";
      return;
    }
    if (!settings.selector) { els.target.textContent = "none"; return; }
    var found = false;
    try { found = !!document.querySelector(settings.selector); } catch (e) { found = false; }
    els.target.textContent = (found ? "" : "missing: ") + settings.selector;
    els.target.title = settings.selector;
  }

  function setStatus(text) {
    els.status.textContent = text;
  }

  // ---------- target picking ----------

  function startPick() {
    if (picking) return;
    picking = true;
    var overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;z-index:2147483646;cursor:crosshair;background:transparent;";
    var box = document.createElement("div");
    box.style.cssText = "position:fixed;border:2px solid #4c7dff;background:rgba(76,125,255,.14);pointer-events:none;display:none;border-radius:3px;";
    overlay.appendChild(box);

    function hit(x, y) {
      // The overlay is the topmost element, so look through it instead of
      // letting it hide the page element the user is pointing at.
      var stack = document.elementsFromPoint(x, y);
      for (var i = 0; i < stack.length; i++) {
        var el = stack[i];
        if (el === overlay || overlay.contains(el)) continue;
        if (el === host || host.contains(el)) continue;
        return el;
      }
      return null;
    }

    function onMove(e) {
      var el = hit(e.clientX, e.clientY);
      if (!el) { box.style.display = "none"; return; }
      var r = el.getBoundingClientRect();
      box.style.display = "block";
      box.style.left = r.left + "px";
      box.style.top = r.top + "px";
      box.style.width = r.width + "px";
      box.style.height = r.height + "px";
    }

    function onClick(e) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      var el = hit(e.clientX, e.clientY);
      if (el) {
        var selector = cssPath(el);
        try {
          if (!document.querySelector(selector)) selector = el.tagName.toLowerCase();
        } catch (err) {
          selector = el.tagName.toLowerCase();
        }
        settings.selector = selector;
        target = el;
        saveSettings();
        updateTargetLabel();
        setStatus("Target picked");
      }
      endPick();
    }

    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); endPick(); setStatus("Pick cancelled"); }
    }

    function endPick() {
      picking = false;
      overlay.remove();
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      if (pickCleanup) { pickCleanup = null; }
    }

    pickCleanup = endPick;
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
    document.documentElement.appendChild(overlay);
    setStatus("Click an element");
  }

  function cssPath(el) {
    if (!(el instanceof Element)) return "";
    if (el.id && /^[A-Za-z][\w-]*$/.test(el.id)) return "#" + CSS.escape(el.id);
    var parts = [];
    while (el && el.nodeType === 1 && parts.length < 6) {
      if (el.id && /^[A-Za-z][\w-]*$/.test(el.id)) {
        parts.unshift("#" + CSS.escape(el.id));
        break;
      }
      var sel = el.tagName.toLowerCase();
      var parent = el.parentElement;
      if (!parent) { parts.unshift(sel); break; }
      var same = Array.prototype.filter.call(parent.children, function (c) { return c.tagName === el.tagName; });
      if (same.length > 1) sel += ":nth-of-type(" + (same.indexOf(el) + 1) + ")";
      parts.unshift(sel);
      el = parent;
    }
    return parts.join(" > ");
  }

  // ---------- clicking ----------

  function resolveTarget() {
    if (settings.mode === "fixed") return null;
    if (target && target.isConnected) return target;
    try { target = settings.selector ? document.querySelector(settings.selector) : null; } catch (e) { target = null; }
    return target;
  }

  function centerOf(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function fire(el, x, y) {
    var right = settings.button === "right";
    var common = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: x,
      clientY: y,
      screenX: x,
      screenY: y,
      button: right ? 2 : 0,
      buttons: right ? 2 : 1,
      detail: 1
    };
    function pointer(type, buttons) {
      try {
        return new PointerEvent(type, {
          bubbles: true, cancelable: true, composed: true, view: window,
          clientX: x, clientY: y, screenX: x, screenY: y,
          button: right ? 2 : 0, buttons: buttons, pointerId: 1, pointerType: "mouse", isPrimary: true
        });
      } catch (e) {
        return new MouseEvent(type, common);
      }
    }
    el.dispatchEvent(pointer("pointerdown", right ? 2 : 1));
    el.dispatchEvent(new MouseEvent("mousedown", common));
    el.dispatchEvent(pointer("pointerup", 0));
    el.dispatchEvent(new MouseEvent("mouseup", Object.assign({}, common, { buttons: 0 })));
    if (right) {
      el.dispatchEvent(new MouseEvent("contextmenu", Object.assign({}, common, { buttons: 0 })));
    } else {
      el.dispatchEvent(new MouseEvent("click", Object.assign({}, common, { buttons: 0 })));
    }
  }

  function clickOnce() {
    if (settings.mode === "fixed") {
      var el = document.elementFromPoint(settings.x, settings.y) || document.documentElement;
      if (!el) return false;
      fire(el, settings.x, settings.y);
      return true;
    }
    var node = resolveTarget();
    if (!node) return false;
    var p = centerOf(node);
    fire(node, p.x, p.y);
    return true;
  }

  function start() {
    if (running) return;
    if (settings.mode === "element" && !resolveTarget()) {
      setStatus(settings.selector ? "Target not found" : "Pick a target first");
      return;
    }
    if (settings.mode === "fixed" && (!settings.x || !settings.y)) {
      setStatus("Set X and Y first");
      return;
    }
    running = true;
    clicks = 0;
    nextAt = performance.now();
    syncForm();
    setStatus("Running");
    tick();
  }

  function stop(reason) {
    running = false;
    if (timer) { clearTimeout(timer); timer = null; }
    syncForm();
    setStatus(reason || (clicks ? "Stopped after " + clicks : "Idle"));
  }

  function tick() {
    if (!running) return;
    var ok = clickOnce();
    if (!ok) { stop("Target not found"); return; }
    clicks++;
    if (settings.maxClicks && clicks >= settings.maxClicks) {
      stop("Done: " + clicks + " clicks");
      return;
    }
    setStatus("Running: " + clicks);
    nextAt += settings.interval;
    var delay = nextAt - performance.now();
    if (delay < 0 || delay > settings.interval) { nextAt = performance.now() + settings.interval; delay = settings.interval; }
    timer = setTimeout(tick, Math.max(0, delay));
  }

  function toggle() {
    if (picking) return;
    if (running) stop();
    else start();
  }

  // ---------- events ----------

  els.toggle.addEventListener("click", function (e) { e.preventDefault(); toggle(); });
  els.pick.addEventListener("click", function (e) { e.preventDefault(); startPick(); });
  els.capture.addEventListener("click", function (e) {
    e.preventDefault();
    if (!lastPointer.x && !lastPointer.y) { setStatus("Click the page first"); return; }
    settings.x = Math.round(lastPointer.x);
    settings.y = Math.round(lastPointer.y);
    els.x.value = String(settings.x);
    els.y.value = String(settings.y);
    saveSettings();
    updateTargetLabel();
    setStatus("Position captured");
  });

  els.interval.addEventListener("change", function () {
    settings.interval = clampInt(els.interval.value, 10, 600000, DEFAULTS.interval);
    els.interval.value = String(settings.interval);
    saveSettings();
    if (running) { nextAt = performance.now(); }
  });
  els.max.addEventListener("change", function () {
    settings.maxClicks = clampInt(els.max.value, 0, 100000000, 0);
    els.max.value = String(settings.maxClicks);
    saveSettings();
  });
  els.button.addEventListener("change", function () {
    settings.button = els.button.value === "right" ? "right" : "left";
    saveSettings();
  });
  els.mode.addEventListener("change", function () {
    settings.mode = els.mode.value === "fixed" ? "fixed" : "element";
    saveSettings();
    syncForm();
    updateTargetLabel();
  });
  els.x.addEventListener("change", function () {
    settings.x = clampInt(els.x.value, 0, 100000, 0);
    els.x.value = String(settings.x);
    saveSettings();
    updateTargetLabel();
  });
  els.y.addEventListener("change", function () {
    settings.y = clampInt(els.y.value, 0, 100000, 0);
    els.y.value = String(settings.y);
    saveSettings();
    updateTargetLabel();
  });

  els.min.addEventListener("click", function (e) {
    e.preventDefault();
    panel.classList.toggle("collapsed");
    settings.collapsed = panel.classList.contains("collapsed");
    saveSettings();
    syncForm();
  });

  // Drag by the header.
  var drag = null;
  $(".head").addEventListener("pointerdown", function (e) {
    if (e.target.closest("button")) return;
    var r = panel.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.preventDefault();
  });
  window.addEventListener("pointermove", function (e) {
    if (!drag) return;
    place(e.clientX - drag.dx, e.clientY - drag.dy);
  });
  window.addEventListener("pointerup", function () {
    if (!drag) return;
    drag = null;
    var r = panel.getBoundingClientRect();
    settings.pos = { left: Math.round(r.left), top: Math.round(r.top) };
    saveSettings();
  });

  // Remember the last real click for fixed-position capture.
  document.addEventListener("pointerdown", function (e) {
    if (e.composedPath && e.composedPath().indexOf(host) !== -1) return;
    lastPointer.x = e.clientX;
    lastPointer.y = e.clientY;
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey) {
      var tag = (e.target && e.target.tagName || "").toLowerCase();
      var typing = tag === "input" || tag === "textarea" || (e.target && e.target.isContentEditable);
      if (typing) return;
      if (e.code === "KeyA") { e.preventDefault(); toggle(); }
      else if (e.code === "KeyP") { e.preventDefault(); startPick(); }
    }
  }, true);

  // Keep the panel mounted across single-page-app body swaps.
  var mo = new MutationObserver(function () {
    if (!host.isConnected) mount();
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
})();
