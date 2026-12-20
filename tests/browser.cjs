// Optional Playwright end-to-end test. Uses two independent signed-in sessions and a temporary in-memory campus.
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const path = require("node:path");
const assert = require("node:assert/strict");
const net = require("node:net");
async function run(empty = false) {
  const address = net.createServer();
  address.listen(0, "127.0.0.1");
  await once(address, "listening");
  const port = address.address().port;
  await new Promise((resolve) => address.close(resolve));
  const server = spawn(
    path.resolve(process.argv[2]),
    ["--db", ":memory:", "--port", String(port), ...(empty ? ["--empty"] : [])],
    {
      cwd: path.join(__dirname, ".."),
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      server.stdout.once("data", (chunk) => resolve(chunk.toString().trim().split(" | ")[1]));
      server.once("exit", (code) => reject(new Error("Server exited: " + code)));
      server.once("error", reject);
    });
    browser = await chromium.launch({
      executablePath: process.env.STRATA_CHROMIUM || undefined,
      headless: true,
    });
    const errors = [],
      external = [],
      snapshots = [],
      frames = [[], []];
    const base = new URL(url).origin;
    let interrupted = false;
    async function client(n) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 920 },
        acceptDownloads: true,
      });
      const p = await context.newPage();
      p.setDefaultTimeout(6500);
      p.on("pageerror", (x) => errors.push(x.message));
      p.on("console", (m) => {
        if (
          m.type() === "error" &&
          !(interrupted && m.text().includes("WebSocket")) &&
          !m.text().includes("409 (Conflict)")
        )
          errors.push(m.text().slice(0, 250));
      });
      p.on("request", (r) => {
        if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== base) external.push(r.url());
        if (r.url().endsWith("/api/snapshot")) snapshots.push(r.url());
      });
      p.on("websocket", (ws) => {
        if (!ws.url().endsWith("/live?stream=2")) errors.push("Unexpected socket " + ws.url());
        ws.on("framereceived", (f) => {
          frames[n].push(JSON.parse(f.payload).event);
        });
      });
      return p;
    }
    const a = await client(0),
      b = await client(1);
    const nav = async (p, key) => {
      if (!(await p.locator(".rail").isVisible())) await p.click(".hamburger button");
      await p.click('.rail nav a[href="#' + key + '"]');
      await p.waitForFunction(
        (k) =>
          location.hash === "#" + k &&
          document.querySelector("header strong")?.textContent ===
            document.querySelector('nav a[href="#' + k + '"]')?.childNodes[1]?.textContent,
        key,
      );
    };
    const seen = async (p, sel, text) => p.locator(sel).filter({ hasText: text }).first().waitFor();
    const close = async (p) => {
      await p.keyboard.press("Escape");
      await p.waitForSelector("dialog", { state: "hidden" });
    };
    const signIn = async (p, first = false, name = "admin") => {
      await p.goto(first ? url : base);
      await p.fill("input[name=name]", name);
      await p.fill("input[name=password]", "Local demo test 42!");
      await p.click("form .primary");
      await seen(p, ".connection", "Live");
      await p.waitForSelector(".station.normal");
    };
    const dialog = async (p, fields) => {
      for (const [name, value] of Object.entries(fields)) {
        const input = p.locator('dialog [name="' + name + '"]');
        if ((await input.evaluate((el) => el.tagName)) === "SELECT") await input.selectOption(value);
        else await input.fill(value);
      }
      await p.click("dialog button[type=submit]");
      await p.waitForSelector("dialog", { state: "hidden" });
    };
    const count = async (p, sel, n) =>
      p.waitForFunction(({ sel, n }) => document.querySelectorAll(sel).length === n, { sel, n });
    if (empty) {
      await a.setViewportSize({ width: 390, height: 844 });
      await a.goto(url);
      await a.fill("input[name=password]", "Local demo test 42!");
      await a.click("form .primary");
      await seen(a, ".panelHead", "Add your first bin");
      await a.click(".panelHead button");
      const label = "<b>Test & pickup</b>";
      await dialog(a, { name: label, fill: "91" });
      await seen(a, ".qrow", label);
      assert.equal(await a.locator(".rowMain b").count(), 0);
      await a.click(".panelHead a");
      await a.click(".sheetTitle button");
      await dialog(a, { name: "First vehicle" });
      await nav(a, "overview");
      await a.click(".panelHead a");
      await seen(a, ".footAction", "Schedule trip");
      await a.click(".footAction button");
      await a.click("button.danger");
      await dialog(a, {});
      await seen(a, ".doneBanner", "Trip closed");
      await a.click(".footAction a");
      await seen(a, ".qrow", label);
      await nav(a, "admin");
      await a.getByRole("button", { name: "Change password" }).click();
      await dialog(a, { current: "Local demo test 42!", password: "Updated local pass 42!" });
      await a.waitForSelector(".signin");
      await a.fill("input[name=name]", "admin");
      await a.fill("input[name=password]", "Updated local pass 42!");
      await a.click("form .primary");
      await seen(a, ".qrow", label);
      assert.deepEqual(errors, []);
      assert.deepEqual(external, []);
      console.log(
        "PASS mobile empty workspace, escaped name, first vehicle, cancellation, password rotation",
      );
      return;
    }
    await signIn(a, true);
    await signIn(b);
    assert.equal(await a.locator(".qrow").count(), 7);
    await a.click(".guide");
    await seen(a, "dialog", "Start a trip");
    await close(a);
    await a.click('[aria-label="Alerts"]');
    await count(a, "dialog .choices button", 7);
    await close(a);
    await a.click(".filter button:last-child");
    await count(a, ".station:not(.depot)", 1);
    await a.click(".station.full");
    await seen(a, "dialog", "Dining Hall");
    await a.waitForSelector("dialog canvas");
    await close(a);
    await a.click(".filter button:first-child");
    await a.keyboard.press("Control+k");
    await a.fill('[aria-label="Search everywhere"]', "B001");
    await a.keyboard.press("Enter");
    await a.waitForSelector(".station.focus");
    await seen(a, ".qrow.selected", "Campus Gate");
    await a.click('[aria-label="Expand map"]');
    await a.waitForSelector(".ops.expanded");
    await a.click('[aria-label="Show task panel"]');
    await nav(a, "overview");
    console.log("PASS setup, second login, quick guide, alerts, map filters, history, keyboard search");
    await a.click('.panelHead a[href="#plan"]');
    await seen(a, ".saving", "30.53%");
    await count(a, ".station.stop", 7);
    await a.click(".compare button:last-child");
    await seen(a, ".routeTitle", "Bin ID order");
    await a.click(".footAction button");
    await seen(a, ".routeTitle", "Optimized route");
    await a.selectOption(".splitInputs select:first-of-type >> nth=0", "2");
    await seen(a, ".info", "deferred");
    await a.locator(".splitInputs select").first().selectOption("1");
    await seen(a, ".saving", "30.53%");
    await a.click(".footAction button");
    await seen(a, ".footAction", "Start trip");
    await seen(b, ".ongoing", "Scheduled");
    await b.click(".panelHead a");
    await seen(b, ".footAction", "Start trip");
    await a.click(".footAction button");
    await b.waitForSelector(".station.vehicle");
    await a.waitForSelector(".station.vehicle");
    const pos = await b.locator(".nextStop .position").getAttribute("data-remaining");
    await b.waitForFunction(
      (n) => Number(document.querySelector(".nextStop .position")?.dataset.remaining) < n,
      +pos,
    );
    await b.click(".follow");
    await b.waitForSelector(".follow[aria-pressed=true]");
    await b.click('[aria-label="Fit campus"]');
    await b.waitForSelector(".follow[aria-pressed=false]");
    for (let i = 1; i <= 7; ++i) {
      await seen(a, ".footAction", "Confirm pickup");
      await a.click(".footAction button");
      await seen(b, ".load", i + " of 7 collected");
    }
    await seen(b, ".doneBanner", "Collection complete");
    await count(b, ".station.vehicle", 0);
    await b.click(".connection");
    await seen(b, "dialog", "Trip 1 completed");
    await seen(b, "dialog", "Pickup recorded");
    await close(b);
    for (const f of frames) for (const k of ["snapshot", "patch", "motion"]) assert(f.includes(k), k);
    assert.deepEqual(snapshots, []);
    console.log(
      "PASS two sessions, ordered route, truck motion, vehicle following, 7 pickups, zero HTTP snapshot fetches",
    );
    await nav(b, "bins");
    await b.fill("input[type=search]", "B001");
    await b.click('[aria-label="Edit bin"]');
    await b.fill("dialog input[name=name]", "Draft location");
    await nav(a, "bins");
    await a.fill("input[type=search]", "B001");
    await a.click("td button.small");
    await seen(b, "dialog", "A sensor reading changed");
    assert.equal(await b.inputValue("dialog input[name=name]"), "Draft location");
    assert(await b.locator("dialog input[name=name]").evaluate((e) => e === document.activeElement));
    await b.click("dialog button[type=submit]");
    await seen(b, "dialog .warning", "New sensor reading");
    await close(b);
    assert.equal(await b.inputValue("input[type=search]"), "B001");
    await seen(b, "td", "50%");
    interrupted = true;
    await b.context().setOffline(true);
    await seen(b, ".connection", "Reconnecting");
    await a.click("td button.small");
    await seen(a, "td", "60%");
    await b.context().setOffline(false);
    await seen(b, ".connection", "Live");
    await seen(b, "td", "60%");
    interrupted = false;
    assert(frames[1].filter((e) => e === "snapshot").length >= 2);
    assert.equal(await b.inputValue("input[type=search]"), "B001");
    console.log("PASS draft preservation, stale update rejection, offline recovery, preserved search");
    await a.fill("input[type=search]", "");
    await a.click(".sectionHead .primary");
    await dialog(a, { name: "New entrance", fill: "33" });
    await a.fill("input[type=search]", "New entrance");
    await a.click('[aria-label="Edit bin"]');
    await dialog(a, { name: "New entrance west" });
    await seen(a, ".name", "New entrance west");
    await a.click('[aria-label="Edit bin"]');
    await a.click(".push");
    await dialog(a, {});
    await seen(a, ".empty", "No matching bins");
    await nav(a, "collections");
    await a.click('a[href="#collections/fleet"]');
    await a.click(".sheetTitle .primary");
    await dialog(a, { name: "Night van", capacity: "750" });
    await seen(a, "tr", "Night van");
    const tr = a.locator("tr").filter({ hasText: "Night van" });
    await tr.locator("button").click();
    await dialog(a, { maintenance: "1" });
    await seen(a, 'tr:has-text("Night van")', "Maintenance");
    await tr.locator("button").click();
    await a.click(".push");
    await dialog(a, {});
    await count(a, "tbody tr", 3);
    console.log("PASS bin and fleet create, edit, archive");
    await nav(a, "lab");
    await a.check("input[value=festival]");
    await a.fill("input[name=seconds]", "2");
    await a.click("button[value=run]");
    await seen(b, ".timer", "Simulating");
    await seen(b, ".timer", "15:00");
    await a.getByRole("button", { name: "Pause", exact: true }).click();
    await seen(b, ".timer", "Simulation paused");
    await nav(a, "analytics");
    await count(a, "canvas", 3);
    await a.selectOption('[aria-label="Report period"]', "14");
    await seen(a, ".columns", "Linear regression");
    await a.click(".sectionHead button");
    const download = a.waitForEvent("download");
    await a.click('a[download][href$="/pickups"]');
    const file = await download;
    assert.equal(file.suggestedFilename(), "strata-pickups.csv");
    assert.equal(await file.failure(), null);
    await close(a);
    await a.click('[aria-label="Switch to dark mode"]');
    assert.equal(await a.locator("html").getAttribute("data-theme"), "dark");
    await a.reload();
    await a.waitForSelector("canvas");
    assert.equal(await a.locator("html").getAttribute("data-theme"), "dark");
    console.log("PASS timed sensor simulation, analytics, CSV, theme persistence");
    await nav(a, "admin");
    await a.click(".sectionHead .primary");
    await dialog(a, { name: "observer", password: "Local demo test 42!", role: "viewer" });
    await seen(a, "tr", "observer");
    await b.click(".person");
    await b.getByRole("button", { name: "Sign out" }).click();
    await b.waitForSelector(".signin");
    await signIn(b, false, "observer");
    await seen(b, ".panelHead", "Compare routes");
    await b.click(".panelHead a");
    await b.waitForSelector(".compare");
    assert.equal(await b.locator(".footAction").count(), 0);
    await nav(b, "admin");
    await seen(b, ".empty", "Viewer");
    await a.locator("tr").filter({ hasText: "observer" }).locator("button").click();
    await dialog(a, { enabled: "0" });
    await b.waitForSelector(".signin");
    console.log("PASS viewer permissions and immediate session revocation");
    for (const [width, height] of [
      [1366, 768],
      [900, 900],
      [390, 844],
      [360, 660],
    ]) {
      await a.setViewportSize({ width, height });
      for (const key of ["overview", "map", "bins", "collections", "lab", "analytics", "admin"]) {
        await nav(a, key);
        await a.waitForSelector("#view > *");
        const overflow = await a.evaluate(() =>
          ["#view", ".work", "body"].filter((sel) => {
            const el = document.querySelector(sel);
            return el.scrollWidth > el.clientWidth + 1;
          }),
        );
        assert.deepEqual(overflow, [], width + " " + key + " overflow " + overflow);
        if (key === "map") await a.waitForSelector(".station.normal");
      }
    }
    // Disable only the socket transport. A delayed HTTP snapshot should still unlock the board.
    const slow = await browser.newContext({ storageState: await a.context().storageState() });
    await slow.routeWebSocket(/\/live\?stream=2$/, (socket) =>
      socket.close({ code: 1011, reason: "Transport unavailable" }),
    );
    const fallback = await slow.newPage();
    fallback.on("pageerror", (x) => errors.push(x.message));
    let reads = 0;
    fallback.on("request", (r) => {
      if (r.url().endsWith("/api/snapshot")) reads++;
    });
    await fallback.goto(base);
    await fallback.waitForSelector(".station.normal", { timeout: 11000 });
    await seen(fallback, ".connection", "Delayed");
    assert(reads >= 1);
    await slow.close();
    console.log("PASS fallback snapshot while WebSockets are unavailable");
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log("PASS 7 sections at 4 viewport sizes, no uncaught errors or external asset requests");
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}
run()
  .then(() => run(true))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
