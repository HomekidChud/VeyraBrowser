/* Global startup shared by root and /browse entry pages. */
(() => {
  document.title = "Veyra";
  const knownRoutes = /^(.*?)\/(?:browse|search|calculator|downloads|history|extensions|settings|vpn|dev|admin|console|resources|links|incognito|cast|internet)(?:\/.*)?$/;
  const match = location.pathname.match(knownRoutes);
  const base = match ? `${match[1]}/` : location.pathname.replace(/[^/]*$/, "");
  window.VEYRA_BASE = base;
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
  stylesheet.rel = "stylesheet"; stylesheet.href = `${base}dist/app.css?v=5e9e016d9a4ad1da`; document.head.appendChild(stylesheet);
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
    const app = document.createElement("script"); app.type = "module"; app.src = `${base}dist/app.js?v=af6076627e43be70`; document.body.appendChild(app);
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
  const showApiWaking = () => {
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
    <p style="margin:16px 0 0;font-size:13px"><button type="button" id="veyra-wake-retry" style="background:none;border:0;color:#9bb8ff;padding:0;cursor:pointer;font:inherit">Reload now</button></p>
  </div>
</main>`;
    document.body.style.cssText = "background:#0d0f13;color:#e8eaf0;font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;min-height:100vh;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:24px;margin:0";
    document.getElementById("veyra-wake-retry")?.addEventListener("click", () => location.reload());
    setTimeout(() => {
      const message = document.getElementById("veyra-wake-message");
      if (message) message.textContent = "The server is still starting. Larger instances can take up to a minute; this page will continue by itself.";
    }, 15000);
  };
  const showApiUnavailable = () => {
    document.title = "Veyra — switching servers";
    document.documentElement.dataset.theme = document.documentElement.dataset.theme || "dark";
    document.body.className = "";
    document.body.innerHTML = `
<main style="width:100%;max-width:520px;margin:12vh auto;padding:0 24px">
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:26px"><svg width="30" height="30" viewBox="0 0 32 32" fill="none"><path d="M7 8.5l9 16 9-16" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="25" cy="8.5" r="2.4" fill="#5b8cff"/></svg><b style="font-size:20px;letter-spacing:.5px">Veyra</b></div>
  <div style="background:#14171d;border:1px solid #232732;border-radius:14px;padding:26px">
    <span style="display:inline-block;background:rgba(91,140,255,.12);color:#9bb8ff;border:1px solid rgba(91,140,255,.35);font-size:12px;font-weight:600;padding:4px 10px;border-radius:99px;margin-bottom:14px">Maintenance</span>
    <h1 style="font-size:22px;margin:0 0 8px">Veyra is switching servers</h1>
    <p style="color:#9aa3b2;margin:0 0 18px">The primary and every configured backup are temporarily unreachable. Your browser and saved data are safe. Try again in a few seconds.</p>
    <button type="button" id="veyra-api-retry">Try again</button> <button type="button" id="veyra-api-local" title="Run VeyraServer on this computer (npm start) and use it">Use local server</button>
  </div>
</main>`;
    const retry = document.getElementById("veyra-api-retry");
    if (retry) retry.onclick = () => location.reload();
    const local = document.getElementById("veyra-api-local");
    if (local) local.onclick = () => {
      try {
        const pool = JSON.parse(localStorage.getItem("veyra-server-pool") || "{}");
        pool.mode = "local"; pool.localUrl = pool.localUrl || "http://localhost:10000";
        localStorage.setItem("veyra-server-pool", JSON.stringify(pool));
      } catch {}
      location.reload();
    };
    // A single Render free instance may be cold-starting rather than dead.
    // Reload once more after a pause; the maintenance screen remains visible
    // if it is still unavailable, so this cannot strand the user on a blank tab.
    setTimeout(() => { try { location.reload(); } catch {} }, 15000);
  };
  // Resolve config/boot.json against the app root, not the current route:
  // deep links like /web/browse/ would otherwise request
  // /web/browse/config/boot.json and 404 on every load.
  const appRoot = new URL(base, location.href).href;
  // Only reached when the first quick probe found nothing. Waiting here keeps
  // the tab, so the boot continues rather than restarting from scratch.
  const waitForApi = async (module, config) => {
    showApiWaking();
    try {
      const healthy = await module.waitForHealthyEndpoint(config, { deadlineMs: 90_000 });
      return !!healthy || globalThis.__VEYRA_API_READY__ !== false;
    } catch { return false; }
  };
  const chooseEndpoint = import(endpointModule).then(async module => {
    const config = await module.loadFailoverConfig({ baseUrl: appRoot });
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
      if (globalThis.__VEYRA_API_READY__ === false && !(await waitForApi(module, config))) { showApiUnavailable(); return; }
      startApplication();
      return;
    }
    await module.selectApiEndpoint({ config });
    if (globalThis.__VEYRA_API_READY__ === false && !(await waitForApi(module, config))) { showApiUnavailable(); return; }
    startVeyra();
  }).catch(startVeyra);
})();
