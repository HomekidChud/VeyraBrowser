import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import http from "node:http"; import { readFileSync, existsSync, statSync } from "node:fs";
const R=new URL("../web",import.meta.url).pathname;
const types={".js":"text/javascript",".html":"text/html",".css":"text/css",".json":"application/json",".svg":"image/svg+xml",".webmanifest":"application/json"};
const srv=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split("?")[0]);let f=R+u;if(existsSync(f)&&statSync(f).isDirectory())f+="/index.html";if(!existsSync(f)){r.statusCode=404;return r.end()}const ext=f.slice(f.lastIndexOf("."));r.setHeader("content-type",types[ext]||"application/octet-stream");r.end(readFileSync(f))}).listen(0);
const port=srv.address().port;
const b=await chromium.launch();const ctx=await b.newContext();
await ctx.addInitScript(()=>{ if(!localStorage.getItem("veyra-settings")) localStorage.setItem("veyra-settings",JSON.stringify({extensionDeveloperMode:true,settingsVersion:99})); });
const pg=await ctx.newPage();
await pg.route(/onrender\.com/, r=>{const u=r.request().url();const cors={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"};if(r.request().method()==="OPTIONS")return r.fulfill({status:204,headers:cors});r.fulfill({status:200,headers:{...cors,"content-type":"application/json"},body:u.includes("/health")?JSON.stringify({ok:true,api:"veyra",service:"VeyraServer",version:"x"}):u.includes("/api/servers")?JSON.stringify({ok:true,strategy:"priority",revision:0,servers:[]}):"{}"})}); const errs=[];
pg.on("pageerror",e=>errs.push("PAGEERR "+e.message+" "+(e.stack||"").split("\n").slice(0,4).join("|")));
await pg.goto(`http://localhost:${port}/browse/index.html`); await pg.waitForTimeout(2500);
console.log("has folder input:", await pg.locator("#extensionFolder").count(), "title:", await pg.title());
const dirs=[new URL("../launcher-extension",import.meta.url).pathname,...process.argv.slice(2)];
for (const dir of dirs) {
  await pg.locator("#extensionFolder").setInputFiles(dir);
  await pg.waitForTimeout(1500);
}
const out = await pg.evaluate(()=>JSON.parse(localStorage.getItem("veyra-dev-extensions")||"[]").map(e=>({name:e.name,v:e.version,icons:Object.keys(e.iconData||{}),warn:(e.warnings||[]).length,bg:e.backgroundKind,servers:(e.servers||[]).length})));
assert.ok(out.some(e=>e.name==="Veyra Browser"&&e.icons.length===4&&e.servers===1&&e.bg==="service_worker"),"launcher installed with icons, background and servers");
console.log(JSON.stringify(out));
console.log("pool:", await pg.evaluate(()=>localStorage.getItem("veyra-server-pool")));
const id = await pg.evaluate(()=>JSON.parse(localStorage.getItem("veyra-dev-extensions")).find(e=>e.name==="Veyra Browser")?.id);
await pg.evaluate(i=>localStorage.setItem("veyra-extension-pins",JSON.stringify([i])),id);
await pg.reload(); await pg.waitForTimeout(2500);
await pg.locator("[data-run-extension]").first().click({timeout:8000}).catch(e=>console.log("click fail",e.message.slice(0,100)));
await pg.waitForTimeout(3000);
const fr = pg.frames().find(f=>f!==pg.mainFrame()&&f.parentFrame()===pg.mainFrame()&&/\.html(\?|#|$)/.test(f.url()));
assert.ok(fr,"popup frame opened");assert.match(await fr.evaluate(()=>document.body.innerText),/Open in Veyra/);
console.log("popup frame:", !!fr, fr ? (await fr.evaluate(()=>document.body.innerText)).slice(0,100).replace(/\n/g," | ") : "");
console.log(errs.filter(e=>!e.includes("sandboxed")).slice(0,5));
if (process.env.SHOTS) {
  const shot = async (name, vp) => { if (vp) await pg.setViewportSize(vp); await pg.waitForTimeout(500); await pg.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
  await pg.setViewportSize({ width: 1280, height: 800 });
  await shot("popup-open-dark");
  await pg.keyboard.press("Escape"); await pg.evaluate(()=>document.querySelector(".ext-page-host")?.remove());
  await pg.locator("#extBtn").click().catch(()=>{}); await shot("puzzle-dark");
  await pg.locator("[data-go='/extensions']").click().catch(()=>{}); await pg.waitForTimeout(800);
  await shot("installed-dark");
  await pg.locator("[data-ext-view=store]").click().catch(()=>{}); await pg.waitForTimeout(1200); await shot("store-dark");
  await pg.locator("[data-ext-view=installed]").click().catch(()=>{});
  await shot("installed-mobile", { width: 390, height: 800 });
  await pg.evaluate(()=>document.documentElement.setAttribute("data-theme","light"));
  await shot("installed-light", { width: 1280, height: 800 });
}
await b.close(); srv.close();

console.log("Extension folder upload: PASS");
