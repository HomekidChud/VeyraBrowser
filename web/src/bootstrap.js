/* Global startup shared by root and /browse entry pages. */
(() => {
  document.title = "Veyra";
  const knownRoutes = /^(.*?)\/(?:browse|search|calculator|downloads|history|extensions|settings|vpn|dev|admin|console|resources|links|incognito|cast|internet)(?:\/.*)?$/;
  const match = location.pathname.match(knownRoutes);
  const base = match ? `${match[1]}/` : location.pathname.replace(/[^/]*$/, "");
  window.VEYRA_BASE = base;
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
  stylesheet.rel = "stylesheet"; stylesheet.href = `${base}styles/style.css?v=8.48.2-challenge`; document.head.appendChild(stylesheet);
  const extStyle = document.createElement("link");
  extStyle.rel = "stylesheet"; extStyle.href = `${base}styles/extensions.css?v=8.48.0-ext-panel`; document.head.appendChild(extStyle);
  const studioStyle = document.createElement("link");
  studioStyle.rel = "stylesheet"; studioStyle.href = `${base}styles/studio.css?v=3`; document.head.appendChild(studioStyle);
  const deckStyle = document.createElement("link");
  deckStyle.rel = "stylesheet"; deckStyle.href = `${base}styles/settings-deck.css?v=3`; document.head.appendChild(deckStyle);
  const velocityStyle = document.createElement("link");
  velocityStyle.rel = "stylesheet"; velocityStyle.href = `${base}styles/velocity.css?v=2`; document.head.appendChild(velocityStyle);
  const searchStyle = document.createElement("link");
  searchStyle.rel = "stylesheet"; searchStyle.href = `${base}styles/search-deck.css?v=17`; document.head.appendChild(searchStyle);
  const qrStyle = document.createElement("link");
  qrStyle.rel = "stylesheet"; qrStyle.href = `${base}styles/qr-open.css?v=1`; document.head.appendChild(qrStyle);
  [["icon", "assets/favicon.svg", "image/svg+xml"], ["icon", "assets/favicon.ico", ""], ["apple-touch-icon", "assets/apple-touch-icon.png", ""]].forEach(([rel, href, type]) => {
    const link = document.createElement("link"); link.rel = rel; link.href = base + href; if (type) link.type = type; document.head.appendChild(link);
  });

  let started = false;
  const startVeyra = () => {
    if (started) return;
    started = true;
    const gateScript = document.createElement("script");
    gateScript.src = `${base}src/gate.js?v=8.37.4-resilience`;
    gateScript.onload = async () => {
      const unlocked = await (window.veyraGateCheck ? window.veyraGateCheck() : Promise.resolve(true));
      if (!unlocked) return;
      const app = document.createElement("script"); app.type = "module"; app.src = `${base}src/app.js?v=8.50.5-nested-frame-title-guard`; document.body.appendChild(app);
      if (location.protocol === "https:" && "serviceWorker" in navigator) {
        const privateWindow = new URLSearchParams(location.search).get("incognito") === "1";
        if (!privateWindow) navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {});
      }
    };
    gateScript.onerror = () => {
      const app = document.createElement("script"); app.type = "module"; app.src = `${base}src/app.js?v=8.50.5-nested-frame-title-guard`; document.body.appendChild(app);
    };
    document.head.appendChild(gateScript);
  };

  // The static shell is deliberately hosted independently of the API. Probe
  // the configured primary/backup origins before the gate and app start, so a
  // suspended or crashed primary does not leave every browser pointed at it.
  const endpointModule = `${base}src/api-endpoints.js?v=8.48.2-challenge`;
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
  const chooseEndpoint = import(endpointModule)
    .then(module => module.loadFailoverConfig({ baseUrl: appRoot })
      .then(config => module.selectApiEndpoint({ config })))
    .catch(() => null);
  chooseEndpoint.then(() => {
    if (globalThis.__VEYRA_API_READY__ === false) { showApiUnavailable(); return; }
    startVeyra();
  }).catch(startVeyra);
})();
