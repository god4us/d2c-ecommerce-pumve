import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FE_BASE = process.env.FE_BASE || "http://localhost:3000";
const API_BASE = process.env.API_BASE || "http://localhost:8080/api/v1";
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CDP_PORT = 9333;

const VIEWPORTS = [
  { label: "375x812", width: 375, height: 812, mobile: true },
  { label: "390x844", width: 390, height: 844, mobile: true },
  { label: "768x1024", width: 768, height: 1024, mobile: true },
  { label: "1440x900", width: 1440, height: 900, mobile: false },
];

const PAGES = [
  { path: "/", role: "guest" },
  { path: "/catalog", role: "guest" },
  { path: "/products/panthera-boxy-heavyweight-tee-black", role: "guest" },
  { path: "/drops", role: "guest" },
  { path: "/lookbook", role: "guest" },
  { path: "/login", role: "guest" },
  { path: "/register", role: "guest" },
  { path: "/checkout", role: "customer" },
  { path: "/account", role: "customer" },
  { path: "/admin/orders", role: "admin" },
  { path: "/admin/products", role: "admin" },
  { path: "/admin/hero", role: "admin" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) entry.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else entry.resolve(msg.result);
        }
      } else if (msg.method) {
        const list = this.listeners.get(msg.method) || [];
        for (const fn of list) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    const arr = this.listeners.get(method) || [];
    arr.push(fn);
    this.listeners.set(method, arr);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJS(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || "JS evaluation failed");
    }
    return res.result?.value;
  }
  close() {
    this.ws.close();
  }
}

async function apiLogin(email, password) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const json = await res.json();
  if (!res.ok || !json?.data?.token) throw new Error(`API login failed for ${email}`);
  return json.data;
}

async function navigateAndWait(cdp, url) {
  await cdp.send("Page.navigate", { url });
  await sleep(1200);
  // Wait for loading skeletons and scroll to trigger below-the-fold lazy images
  await cdp.evalJS(`(async () => {
    for (let i = 0; i < 20; i++) {
      const pulses = document.querySelectorAll('.animate-pulse').length;
      if (pulses === 0) break;
      await new Promise(r => setTimeout(r, 150));
    }
    const maxY = document.body.scrollHeight;
    for (let y = 0; y <= maxY; y += 600) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
    await new Promise(r => setTimeout(r, 350));
  })()`);
}

async function setAuthInStorage(cdp, authData) {
  if (!authData) {
    await cdp.evalJS(`(() => {
      localStorage.removeItem('pumve_token');
      localStorage.removeItem('pumve_user');
      localStorage.removeItem('pumve_guest_cart');
      sessionStorage.setItem('pumve_splash_seen', '1');
    })()`);
  } else {
    const tok = JSON.stringify(authData.token);
    const usr = JSON.stringify(JSON.stringify(authData.user));
    await cdp.evalJS(`(() => {
      localStorage.setItem('pumve_token', ${tok});
      localStorage.setItem('pumve_user', ${usr});
      sessionStorage.setItem('pumve_splash_seen', '1');
    })()`);
  }
}

async function main() {
  const userDataDir = mkdtempSync(join(tmpdir(), "pumve-edge-q1-"));
  const edgeProc = spawn(
    EDGE_PATH,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: "ignore", detached: false }
  );

  let cdp = null;
  try {
    let wsUrl = "";
    for (let i = 0; i < 30; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
        const targets = await res.json();
        const page = targets.find((t) => t.type === "page");
        if (page?.webSocketDebuggerUrl) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await sleep(300);
    }
    if (!wsUrl) throw new Error("Failed to connect to headless Edge CDP");

    cdp = new CDPClient(wsUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");

    const consoleIssues = [];
    cdp.on("Runtime.exceptionThrown", (params) => {
      consoleIssues.push({
        type: "exception",
        text: params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || "RuntimeException",
      });
    });
    cdp.on("Runtime.consoleAPICalled", (params) => {
      if (params.type === "error") {
        const txt = (params.args || []).map((a) => a.value || a.description || "").join(" ");
        if (/hydration|error|uncaught/i.test(txt)) {
          consoleIssues.push({ type: "console.error", text: txt });
        }
      }
    });

    const custAuth = await apiLogin("rifky@pumve.id", "password123");
    const adminAuth = await apiLogin("admin@pumve.id", "admin12345");

    // Pre-add 1 item to Rifky's cart so /checkout renders full form instead of empty cart state
    const prodRes = await (await fetch(`${API_BASE}/products/panthera-boxy-heavyweight-tee-black`)).json();
    const inStockVar = prodRes.data.variants.find((v) => v.stockQty > 0);
    await fetch(`${API_BASE}/cart/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${custAuth.token}` },
      body: JSON.stringify({ productVariantId: inStockVar.id, quantity: 1 }),
    });

    // Prime origin before inspecting storage
    await navigateAndWait(cdp, `${FE_BASE}/`);

    const viewportResults = [];
    for (const vp of VIEWPORTS) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.mobile,
      });

      for (const pg of PAGES) {
        const issueStartIdx = consoleIssues.length;
        if (pg.role === "guest") await setAuthInStorage(cdp, null);
        else if (pg.role === "customer") await setAuthInStorage(cdp, custAuth);
        else await setAuthInStorage(cdp, adminAuth);

        await navigateAndWait(cdp, `${FE_BASE}${pg.path}`);

        const metrics = await cdp.evalJS(`(() => {
          const docW = document.documentElement.scrollWidth;
          const winW = window.innerWidth;
          const imgs = Array.from(document.querySelectorAll('img')).filter(img => {
            const st = getComputedStyle(img);
            return st.display !== 'none' && st.visibility !== 'hidden' && img.getBoundingClientRect().width > 0;
          });
          const brokenImgs = imgs.filter(img => !img.complete || img.naturalWidth === 0).map(img => img.getAttribute('src'));

          const smallFonts = [];
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            if (!node.nodeValue || !node.nodeValue.trim()) continue;
            const el = node.parentElement;
            if (!el) continue;
            const rect = el.getBoundingClientRect();
            const st = getComputedStyle(el);
            if (rect.width <= 0 || rect.height <= 0 || st.visibility === 'hidden' || st.display === 'none') continue;
            const px = parseFloat(st.fontSize);
            if (px < 11.99) {
              smallFonts.push({ px: Number(px.toFixed(1)), text: node.nodeValue.trim().slice(0, 40) });
            }
          }
          return {
            path: location.pathname,
            scrollWidth: docW,
            innerWidth: winW,
            overflow: Math.max(0, docW - winW),
            imgCount: imgs.length,
            brokenImgs,
            smallFontsCount: smallFonts.length,
            smallFontsSample: smallFonts.slice(0, 5),
          };
        })()`);

        const pageErrors = consoleIssues
          .slice(issueStartIdx)
          .filter((e) => !/403|401/.test(e.text));

        viewportResults.push({
          viewport: vp.label,
          route: pg.path,
          role: pg.role,
          actualPath: metrics.path,
          overflowPx: metrics.overflow,
          imgCount: metrics.imgCount,
          brokenImgs: metrics.brokenImgs,
          smallFontsCount: metrics.smallFontsCount,
          smallFontsSample: metrics.smallFontsSample,
          consoleErrorCount: pageErrors.length,
          consoleErrors: pageErrors,
        });
      }
    }

    // Clear Rifky's cart again
    await fetch(`${API_BASE}/cart/items/${inStockVar.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${custAuth.token}` },
    });

    // Flow TC-043: UI Strict Admin Preview Lock at 1440x900
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await setAuthInStorage(cdp, null);
    await navigateAndWait(cdp, `${FE_BASE}/login`);
    await cdp.evalJS(`(() => {
      const setVal = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const email = document.querySelector('input[type="email"]');
      const pass = document.querySelector('input[type="password"]');
      setVal(email, 'admin@pumve.id');
      setVal(pass, 'admin12345');
      document.querySelector('form button[type="submit"]').click();
    })()`);
    await sleep(1600);
    const adminLoggedPath = await cdp.evalJS("location.pathname");

    await navigateAndWait(cdp, `${FE_BASE}/`);
    const homeAdminCheck = await cdp.evalJS(`(() => ({
      hasBagBtn: Array.from(document.querySelectorAll('button')).some(b => /BAG \\(/i.test(b.innerText)),
      hasAccountLink: Boolean(document.querySelector('a[href="/account"]')),
      hasAdminPanelBtn: Boolean(document.querySelector('a[href="/admin/products"]')),
    }))()`);

    await navigateAndWait(cdp, `${FE_BASE}/products/panthera-boxy-heavyweight-tee-black`);
    const pdpAdminCheck = await cdp.evalJS(`(() => ({
      hasPreviewBanner: document.body.innerText.includes('MODE PRATINJAU ADMIN'),
      hasAddToCart: Array.from(document.querySelectorAll('button')).some(b => /TAMBAH KE KERANJANG/i.test(b.innerText)),
    }))()`);

    await navigateAndWait(cdp, `${FE_BASE}/checkout`);
    await sleep(600);
    const adminCheckoutRedirect = await cdp.evalJS("location.pathname");

    await navigateAndWait(cdp, `${FE_BASE}/account`);
    await sleep(600);
    const adminAccountRedirect = await cdp.evalJS("location.pathname");

    const tc043 = {
      pass:
        adminLoggedPath.startsWith("/admin") &&
        !homeAdminCheck.hasBagBtn &&
        !homeAdminCheck.hasAccountLink &&
        homeAdminCheck.hasAdminPanelBtn &&
        pdpAdminCheck.hasPreviewBanner &&
        !pdpAdminCheck.hasAddToCart &&
        adminCheckoutRedirect === "/admin/orders" &&
        adminAccountRedirect === "/admin/orders",
      adminLoggedPath,
      homeAdminCheck,
      pdpAdminCheck,
      adminCheckoutRedirect,
      adminAccountRedirect,
    };

    // Flow TC-044: Guest Cart -> Checkout -> /login?next=%2Fcheckout -> /register?next=%2Fcheckout -> Checkout item intact
    await setAuthInStorage(cdp, null);
    await navigateAndWait(cdp, `${FE_BASE}/products/panthera-boxy-heavyweight-tee-black`);
    await cdp.evalJS(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /TAMBAH KE KERANJANG/i.test(b.innerText) && !b.disabled);
      if (!btn) throw new Error('Add to cart button not found');
      btn.click();
    })()`);
    await sleep(900);

    await navigateAndWait(cdp, `${FE_BASE}/checkout`);
    await sleep(700);
    const loginNextUrl = await cdp.evalJS("location.pathname + location.search");

    await cdp.evalJS(`(() => {
      const regLink = document.querySelector('a[href^="/register"]');
      if (!regLink) throw new Error('Register tab link not found');
      regLink.click();
    })()`);
    await sleep(900);
    const registerNextUrl = await cdp.evalJS("location.pathname + location.search");

    const testUiEmail = `qa.ui.sync.${Date.now()}@pumve.id`;
    await cdp.evalJS(`(() => {
      const setVal = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const inputs = Array.from(document.querySelectorAll('form input'));
      setVal(inputs[0], 'QA UI Sync');
      setVal(inputs[1], '081234567802');
      setVal(inputs[2], ${JSON.stringify(testUiEmail)});
      setVal(inputs[3], 'password123');
      document.querySelector('form button[type="submit"]').click();
    })()`);

    let finalPath = "";
    for (let i = 0; i < 25; i++) {
      await sleep(250);
      finalPath = await cdp.evalJS("location.pathname");
      if (finalPath === "/checkout") break;
    }
    await sleep(1000);
    const checkoutAfterSync = await cdp.evalJS(`(() => ({
      path: location.pathname,
      hasEmptyText: document.body.innerText.includes('KERANJANG KOSONG'),
      hasProductText: document.body.innerText.includes('Panthera Boxy Heavyweight Tee'),
    }))()`);

    const tc044 = {
      pass:
        loginNextUrl === "/login?next=%2Fcheckout" &&
        registerNextUrl === "/register?next=%2Fcheckout" &&
        checkoutAfterSync.path === "/checkout" &&
        !checkoutAfterSync.hasEmptyText &&
        checkoutAfterSync.hasProductText,
      loginNextUrl,
      registerNextUrl,
      checkoutAfterSync,
      testUiEmail,
    };

    const output = {
      totalViewportChecks: viewportResults.length,
      overflowFailures: viewportResults.filter((r) => r.overflowPx > 0),
      brokenImgFailures: viewportResults.filter((r) => r.brokenImgs.length > 0),
      fontBelow12Occurrences: viewportResults.filter((r) => r.smallFontsCount > 0),
      consoleErrorFailures: viewportResults.filter((r) => r.consoleErrorCount > 0),
      tc043,
      tc044,
      viewportResults,
    };
    writeFileSync("04-qa-testing/scripts/ui_results.json", JSON.stringify(output, null, 2));
    console.log(
      JSON.stringify(
        {
          totalViewportChecks: output.totalViewportChecks,
          overflowFailures: output.overflowFailures.length,
          brokenImgFailures: output.brokenImgFailures.length,
          fontBelow12Pages: output.fontBelow12Occurrences.map((x) => ({
            viewport: x.viewport,
            route: x.route,
            count: x.smallFontsCount,
            sample: x.smallFontsSample,
          })),
          consoleErrorFailures: output.consoleErrorFailures.length,
          tc043,
          tc044,
        },
        null,
        2
      )
    );
  } finally {
    try {
      if (cdp) cdp.close();
    } catch {}
    try {
      edgeProc.kill("SIGKILL");
    } catch {}
    await sleep(400);
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
