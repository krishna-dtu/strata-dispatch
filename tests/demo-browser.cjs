// Run the static Netlify demo output with the same file-first SPA fallback.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { once } = require("node:events");
const path = require("node:path");

async function run() {
  const root = path.resolve(__dirname, "../dist");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".svg": "image/svg+xml", ".woff2": "font/woff2" };
  const headers = Object.fromEntries((await readFile(path.join(root, "_headers"), "utf8"))
    .split("\n").filter((line) => line.startsWith("  ")).map((line) => {
      const i = line.indexOf(":");
      return [line.slice(2, i), line.slice(i + 2)];
    }));
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const asset = pathname.startsWith("/assets/") ? pathname : "/index.html";
    try {
      const file = await readFile(path.join(root, asset));
      res.writeHead(200, { ...headers, "Content-Type": mime[path.extname(asset)] });
      res.end(file);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.STRATA_CHROMIUM || undefined });
    const context = await browser.newContext({ viewport: { width: 1440, height: 920 } });
    const p = await context.newPage();
    p.setDefaultTimeout(9000);
    const errors = [], external = [], assets = new Set();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    p.on("websocket", (ws) => external.push(ws.url()));
    p.on("request", (r) => {
      if (!r.url().startsWith(origin + "/") || r.url().includes("/api/")) external.push(r.url());
    });
    p.on("response", (r) => {
      if (r.url().includes("/assets/") && r.ok()) assets.add(new URL(r.url()).pathname);
    });
    const seen = (selector, text) => p.locator(selector).filter({ hasText: text }).first().waitFor();
    await p.goto(origin + "/collections/fleet");
    await seen(".demoBar", "Simulated sensors, vehicles and collections");
    await seen("tbody", "SD-01 Atlas");
    await p.reload();
    await seen("tbody", "SD-01 Atlas");
    await p.goto(origin + "/plan");
    await seen(".saving", "%");
    assert(parseFloat(await p.locator(".saving").textContent()) > 0);
    await p.click(".compare button:last-child");
    await seen(".routeTitle", "Bin ID order");
    await p.click(".footAction button");
    await seen(".routeTitle", "Optimized route");
    await p.click(".footAction button");
    await seen(".footAction", "Start trip");
    await p.click(".footAction button");
    await p.waitForSelector(".station.vehicle");
    const position = p.locator(".nextStop .position");
    const remaining = Number(await position.getAttribute("data-remaining"));
    await p.waitForFunction((n) => Number(document.querySelector(".nextStop .position")?.dataset.remaining) < n, remaining);
    await p.goto(origin + "/trip/1");
    await seen(".footAction", "Confirm pickup");
    for (let i = 0; i < 7; i++) await p.click(".footAction button");
    await seen(".doneBanner", "Collection complete");
    await p.reload();
    await seen(".doneBanner", "Collection complete");
    await p.goto(origin + "/bins");
    await p.click(".sectionHead .primary");
    await p.fill('dialog input[name="name"]', "Demo recycling point");
    await p.fill('dialog input[name="fill"]', "90");
    await p.click('dialog button[type="submit"]');
    await seen("tbody tr", "Demo recycling point");
    const second = await context.newPage();
    await second.goto(origin + "/bins");
    await second.getByRole("row", { name: /Demo recycling point/ }).waitFor();
    await second.close();
    await p.goto(origin + "/plan");
    await seen(".footAction", "Schedule trip");
    await p.click(".footAction button");
    await seen(".footAction", "Start trip");
    await p.click("button.danger");
    await p.click('dialog button[type="submit"]');
    await seen(".doneBanner", "Trip closed");
    await p.goto(origin + "/collections/fleet");
    await seen("tbody tr", "Available");
    await p.goto(origin + "/lab");
    await p.check("input[value=festival]");
    await p.fill("input[name=seconds]", "2");
    await p.click("button[value=run]");
    await seen(".timer", "15:00");
    await p.getByRole("button", { name: "Pause", exact: true }).click();
    await p.goto(origin + "/analytics");
    await p.locator("canvas").first().waitFor();
    await p.click(".sectionHead button");
    const download = p.waitForEvent("download");
    await p.getByRole("button", { name: "Collection history" }).click();
    const csv = await download;
    assert.equal(csv.suggestedFilename(), "strata-pickups.csv");
    assert.match(await readFile(await csv.path(), "utf8"), /simulated trip/);
    for (const asset of ["/assets/app.js", "/assets/style.css", "/assets/mark.svg",
      "/assets/vendor/leaflet.js", "/assets/vendor/leaflet.css", "/assets/vendor/chart.umd.min.js",
      "/assets/vendor/inter.woff2"]) assert(assets.has(asset), asset);
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    console.log("PASS static paths and refreshes, local assets, route planning, vehicle movement, seven pickups, persistence across tabs, bin creation, cancellation, timed sensors and CSV. Zero API or WebSocket requests.");
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
