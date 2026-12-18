/* Global startup shared by root and /browse entry pages. */
(() => {
  document.title = "Veyra";
  const knownRoutes = /^(.*?)\/(?:browse|search|calculator|downloads|history|extensions|settings|vpn|dev|admin|console|resources|links|incognito|cast|internet)(?:\/.*)?$/;
  const match = location.pathname.match(knownRoutes);
  const base = match ? `${match[1]}/` : location.pathname.replace(/[^/]*$/, "");
  window.VEYRA_BASE = base;
  const loopbackHost = host => ["localhost", "127.0.0.1", "[::1]", "::1"].includes(String(host || "").toLowerCase());
  const loopbackUrl = url => { try { return loopbackHost(new URL(url).hostname); } catch { return false; } };
  // Offered on both the "waking" and "no server answered" screens: run Veyra on
  // this machine with relay-only egress rather than wait for a hosted instance
  // to come back, or reload forever against one that never will.
  const PRIVATE_RELAY_GUIDE = "https://github.com/HomekidChud/VeyraRender/blob/main/docs/PRIVATE-RELAY.md";
  // A popup blocker or a packaged WebView can refuse the new tab. Navigating in
  // place beats a click that does nothing on a screen with no other way out.
  const openPrivateRelayGuide = () => {
    if (!window.open(PRIVATE_RELAY_GUIDE, "_blank", "noopener")) location.href = PRIVATE_RELAY_GUIDE;
  };
  const readSavedSettings = () => {
    try { return JSON.parse(localStorage.getItem("veyra-settings") || "{}"); } catch { return {}; }
  };
  const savedServerMode = () => {
    const mode = readSavedSettings().serverMode;
    return mode === "local" || mode === "custom" ? mode : "automatic";
  };
  const bootParam = name => {
    try {
      const params = new URLSearchParams(location.search);
      if (params.has(name)) return params.get(name) || "";
      const route = params.get("veyra_route") || "";
      if (!route.includes("?")) return "";
      return new URLSearchParams(route.slice(route.indexOf("?") + 1).split("#")[0]).get(name) || "";
    } catch { return ""; }
  };
  // A saved server that never answers used to strand the tab: the app never
  // booted, so Settings never opened and there was no way back. This runs
  // before any probe, so `?server=hosted` always works, even from the recovery
  // screen or a bookmark.
  const chooseHostedServer = ({ forgetUrls = false } = {}) => {
    try {
      const saved = readSavedSettings();
      saved.serverMode = "automatic";
      if (forgetUrls) {
        delete saved.localServerUrl; delete saved.localBrowserUrl;
        delete saved.customServerUrl; delete saved.customBrowserUrl;
      }
      localStorage.setItem("veyra-settings", JSON.stringify(saved));
    } catch {}
    try {
      localStorage.removeItem("veyra-api-endpoint");
      localStorage.removeItem("veyra-api-failover-at");
    } catch {}
    try {
      const pool = JSON.parse(localStorage.getItem("veyra-server-pool") || "null");
      if (pool && typeof pool === "object") {
        pool.mode = "auto"; pool.pinned = "";
        localStorage.setItem("veyra-server-pool", JSON.stringify(pool));
      }
    } catch {}
  };
  const requestedServer = String(bootParam("server") || "").toLowerCase();
  if (requestedServer === "hosted" || requestedServer === "automatic" || requestedServer === "reset") {
    chooseHostedServer({ forgetUrls: requestedServer === "reset" });
    try {
      const params = new URLSearchParams(location.search);
      if (params.has("server")) {
        params.delete("server");
        history.replaceState(null, "", location.pathname + (params.toString() ? `?${params.toString()}` : "") + location.hash);
      }
    } catch {}
  }
  const bootDeadline = setTimeout(() => {
    const message = document.getElementById("veyraBootMessage");
    const retry = document.getElementById("veyraBootRetry");
    if (message) message.textContent = "Veyra is taking longer than usual to start.";
    if (retry) { retry.hidden = false; retry.onclick = () => location.reload(); }
  }, 12000);
  if (/\/incognito\/?$/.test(location.pathname)) {
    location.replace(`${base}browse?incognito=1`);
    return;
  }
  try {
    const privateParam = new URLSearchParams(location.search).get("incognito");
    const privateWindow = privateParam === "1" || (privateParam !== "0" && sessionStorage.getItem("veyra-incognito") === "1");
    const saved = privateWindow ? {} : JSON.parse(localStorage.getItem("veyra-settings") || "{}");
    let theme = saved.theme || "dark";
    if (theme === "system") theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    if (saved.accent) document.documentElement.style.setProperty("--accent", saved.accent);
    if (saved.fontScale) document.documentElement.style.setProperty("--ui-scale", saved.fontScale);
  } catch {}
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet"; stylesheet.href = `${base}dist/app.css?v=b603c27923b98bd6`; document.head.appendChild(stylesheet);
  [["icon", "assets/favicon.svg", "image/svg+xml"], ["icon", "assets/favicon.ico", ""], ["apple-touch-icon", "assets/apple-touch-icon.png", ""]].forEach(([rel, href, type]) => {
    const link = document.createElement("link"); link.rel = rel; link.href = base + href; if (type) link.type = type; document.head.appendChild(link);
  });

  let started = false;
  let appStarted = false;
  let gateScriptPromise = null;
  const loadGateScript = () => {
    if (window.veyraGateCheck) return Promise.resolve(true);
    if (!gateScriptPromise) gateScriptPromise = new Promise(resolve => {
      const gateScript = document.createElement("script");
      gateScript.src = `${base}src/gate.js?v=8.37.4-resilience`;
      gateScript.onload = () => resolve(true);
      gateScript.onerror = () => resolve(false);
      document.head.appendChild(gateScript);
    });
    return gateScriptPromise;
  };
  const checkGate = async () => {
    try {
      await loadGateScript();
      return await (window.veyraGateCheck ? window.veyraGateCheck() : Promise.resolve(true));
    } catch { return true; }
  };
  const startApplication = () => {
    if (appStarted) return;
    appStarted = true;
    const app = document.createElement("script"); app.type = "module"; app.src = `${base}dist/app.js?v=8f7913bfd97e538e`; document.body.appendChild(app);
    if (location.protocol === "https:" && "serviceWorker" in navigator) {
      const privateWindow = new URLSearchParams(location.search).get("incognito") === "1";
      if (!privateWindow) navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {});
    }
  };
  const startVeyra = () => {
    if (started) return;
    started = true;
    void checkGate().then(unlocked => { if (unlocked) startApplication(); });
  };

  // The static shell is deliberately hosted independently of the API. Confirm
  // a configured origin before app startup; with one server, run that probe in
  // parallel with the access-gate request to avoid serial backend latency.
  const endpointModule = `${base}src/api-endpoints.js?v=8.48.2-challenge`;
  // A cold Render instance needs tens of seconds to answer. Replacing the tab
  // with the maintenance screen and reloading every 15s threw away that wait
  // and started it again, so a normal cold start looked like an outage. Keep
  // the tab alive, say what is happening, and boot in place once /health answers.
  // Reload now is the only recovery while this screen is up, and it goes nowhere
  // if the server is down for good, so self-hosting is offered from here too.
  const showApiWaking = ({ allowHosted = false } = {}) => {
    document.title = "Veyra — starting";
    document.documentElement.dataset.theme = document.documentElement.dataset.theme || "dark";
    document.body.className = "";
    document.body.innerHTML = `
<main style="width:100%;max-width:460px;margin:12vh auto;padding:0 24px" role="status" aria-live="polite">
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:26px"><svg width="30" height="30" viewBox="0 0 32 32" fill="none"><path d="M7 8.5l9 16 9-16" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="25" cy="8.5" r="2.4" fill="#5b8cff"/></svg><b style="font-size:20px;letter-spacing:.5px">Veyra</b></div>
  <div style="background:#14171d;border:1px solid #232732;border-radius:14px;padding:26px">
    <span style="display:inline-block;background:rgba(91,140,255,.12);color:#9bb8ff;border:1px solid rgba(91,140,255,.35);font-size:12px;font-weight:600;padding:4px 10px;border-radius:99px;margin-bottom:14px">Starting</span>
    <h1 style="font-size:22px;margin:0 0 8px">Waking the server</h1>
    <p id="veyra-wake-message" style="color:#9aa3b2;margin:0">Veyra is starting its backend. This usually takes a few seconds and the page will continue on its own.</p>
    <div style="margin-top:18px;height:3px;border-radius:99px;background:#1d2230;overflow:hidden"><div style="height:100%;width:38%;background:#5b8cff;border-radius:99px;animation:veyra-wake 1.4s ease-in-out infinite"></div></div>
    <style>@keyframes veyra-wake{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}</style>
    <p style="margin:16px 0 0;font-size:13px;display:flex;gap:16px;flex-wrap:wrap"><button type="button" id="veyra-wake-retry" style="background:none;border:0;color:#9bb8ff;padding:0;cursor:pointer;font:inherit">Reload now</button>${allowHosted ? `<button type="button" id="veyra-wake-hosted" style="background:none;border:0;color:#9bb8ff;padding:0;cursor:pointer;font:inherit">Use hosted Veyra instead</button>` : ""}<button type="button" id="veyra-wake-private" style="background:none;border:0;color:#9bb8ff;padding:0;cursor:pointer;font:inherit">Host your own private Veyra</button></p>
    <p style="color:#7d8798;font-size:12px;margin:14px 0 0">If the server does not come back, hosting your own private Veyra runs VeyraServer on your machine with relay-only egress.</p>
  </div>
</main>`;
    document.body.style.cssText = "background:#0d0f13;color:#e8eaf0;font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;min-height:100vh;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:24px;margin:0";
    document.getElementById("veyra-wake-retry")?.addEventListener("click", () => location.reload());
    document.getElementById("veyra-wake-hosted")?.addEventListener("click", () => { chooseHostedServer(); location.reload(); });
    document.getElementById("veyra-wake-private")?.addEventListener("click", openPrivateRelayGuide);
    setTimeout(() => {
      const message = document.getElementById("veyra-wake-message");
      if (message) message.textContent = "The server is still starting. Larger instances can take up to a minute; this page will continue by itself.";
    }, 15000);
  };
  // Every configured server has failed to answer. This screen is the way out:
  // it never reloads by itself, it names the server it tried, and it always
  // offers the hosted server, which needs nothing from this machine. An
  // automatic reload here turned a dead local server into an endless loop with
  // Settings unreachable, so there is no timer any more.
  const showApiUnavailable = ({ api = "", mode = "automatic" } = {}) => {
    const origin = String(api || "").replace(/\/+$/, "");
    const ownServer = mode === "local" || mode === "custom";
    const title = ownServer ? "Veyra can't reach your server" : "Veyra is switching servers";
    const badge = ownServer ? "No answer" : "Maintenance";
    const lede = ownServer
      ? `Veyra tried ${origin || "your server"} and got no answer. If it is your own VeyraServer, start it (npm start), check the URL and port, and allow local network access if the browser asks; then try again. Nothing on this device was changed.`
      : "The primary and every configured backup are temporarily unreachable. Your browser and saved data are safe. Try again in a few seconds.";
    document.title = "Veyra — " + (ownServer ? "server not answering" : "switching servers");
    document.documentElement.dataset.theme = document.documentElement.dataset.theme || "dark";
    document.body.className = "";
    document.body.innerHTML = `
<main style="width:100%;max-width:520px;margin:12vh auto;padding:0 24px">
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:26px"><svg width="30" height="30" viewBox="0 0 32 32" fill="none"><path d="M7 8.5l9 16 9-16" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="25" cy="8.5" r="2.4" fill="#5b8cff"/></svg><b style="font-size:20px;letter-spacing:.5px">Veyra</b></div>
  <div style="background:#14171d;border:1px solid #232732;border-radius:14px;padding:26px">
    <span style="display:inline-block;background:rgba(91,140,255,.12);color:#9bb8ff;border:1px solid rgba(91,140,255,.35);font-size:12px;font-weight:600;padding:4px 10px;border-radius:99px;margin-bottom:14px">${badge}</span>
    <h1 style="font-size:22px;margin:0 0 8px">${title}</h1>
    <p style="color:#9aa3b2;margin:0 0 10px">${lede}</p>
    ${origin ? `<p style="color:#7d8798;font-size:13px;margin:0 0 18px;word-break:break-all">Tried: ${origin}</p>` : ""}
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button type="button" id="veyra-api-retry">Try again</button>
      <button type="button" id="veyra-api-hosted">Use hosted Veyra</button>
      <button type="button" id="veyra-api-private">Host your own private Veyra</button>
    </div>
    <p style="color:#7d8798;font-size:12px;margin:14px 0 0">Hosting it yourself runs VeyraServer on your own machine with relay-only egress, so browsing leaves from your connection instead of a hosted address.</p>
    <p style="color:#7d8798;font-size:12px;margin:16px 0 0">Using your own server and it is running? Check the address and port in Settings → System, and that the server allows this site's origin. You can also add <code style="color:#9bb8ff">?server=hosted</code> to the address to come back here at any time.</p>
  </div>
</main>`;
    document.body.style.cssText = "background:#0d0f13;color:#e8eaf0;font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;min-height:100vh;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:24px;margin:0";
    document.getElementById("veyra-api-retry")?.addEventListener("click", () => location.reload());
    document.getElementById("veyra-api-hosted")?.addEventListener("click", () => { chooseHostedServer(); location.reload(); });
    document.getElementById("veyra-api-private")?.addEventListener("click", openPrivateRelayGuide);
  };
  // Resolve config/boot.json against the app root, not the current route:
  // deep links like /web/browse/ would otherwise request
  // /web/browse/config/boot.json and 404 on every load.
  const appRoot = new URL(base, location.href).href;
  // Only reached when the first quick probe found nothing. Waiting here keeps
  // the tab, so the boot continues rather than restarting from scratch.
  const waitForApi = async (module, config) => {
    showApiWaking({ allowHosted: savedServerMode() !== "automatic" });
    try {
      const healthy = await module.waitForHealthyEndpoint(config, { deadlineMs: 90_000 });
      return !!healthy || globalThis.__VEYRA_API_READY__ !== false;
    } catch { return false; }
  };
  const chooseEndpoint = import(endpointModule).then(async module => {
    const config = await module.loadFailoverConfig({ baseUrl: appRoot });
    // A loopback server is either running or it is not: there is no cold start
    // to wait for, and waiting only makes the failure slower to explain.
    const localOnly = loopbackUrl(config.primary);
    if (config.enabled && !config.rotate && config.fallbacks.length === 0) {
      // With one configured origin, the gate-status call is already a real API
      // request. Run it alongside /health instead of serializing two Render
      // wake/response waits; still honor the health result before booting.
      try { globalThis.__VEYRA_API__ = config.primary; } catch {}
      started = true;
      const gateCheck = checkGate();
      const endpointCheck = module.selectApiEndpoint({ config }).catch(() => {
        try { globalThis.__VEYRA_API_READY__ = null; } catch {}
      });
      const [_, unlocked] = await Promise.all([endpointCheck, gateCheck]);
      if (!unlocked) return;
      if (globalThis.__VEYRA_API_READY__ === false) {
        if (localOnly || !(await waitForApi(module, config))) {
          showApiUnavailable({ api: config.primary, mode: savedServerMode() });
          return;
        }
      }
      startApplication();
      return;
    }
    await module.selectApiEndpoint({ config });
    if (globalThis.__VEYRA_API_READY__ === false) {
      if (localOnly || !(await waitForApi(module, config))) {
        showApiUnavailable({ api: config.primary, mode: savedServerMode() });
        return;
      }
    }
    startVeyra();
  }).catch(startVeyra);
})();
