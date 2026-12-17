import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const API_BASE = process.env.API_BASE || "http://localhost:8080/api/v1";
const FE_BASE = process.env.FE_BASE || "http://localhost:3000";
const PRIVACY_REGEX = new RegExp(["4419", "1|4415", "1|gar", "ut|taro", "gong"].join(""), "i");

const results = [];

async function requestJson(method, path, { token, headers = {}, body } = {}) {
  const t0 = performance.now();
  const hdr = { ...headers };
  if (token) hdr.Authorization = `Bearer ${token}`;
  if (body !== undefined) hdr["Content-Type"] = "application/json";

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: hdr,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const latencyMs = Math.round(performance.now() - t0);
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text, latencyMs };
}

async function requestFe(path) {
  const t0 = performance.now();
  const res = await fetch(`${FE_BASE}${path}`, { redirect: "manual" });
  const latencyMs = Math.round(performance.now() - t0);
  return { status: res.status, latencyMs };
}

async function runCase(id, name, fn) {
  const t0 = performance.now();
  try {
    const detail = await fn();
    results.push({
      id,
      name,
      result: "PASS",
      latencyMs: detail?.latencyMs ?? Math.round(performance.now() - t0),
      detail: typeof detail === "string" ? detail : detail?.note || "OK",
    });
  } catch (err) {
    results.push({
      id,
      name,
      result: "FAIL",
      latencyMs: Math.round(performance.now() - t0),
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function main() {
  let dropVariant = null;
  let dropProduct = null;
  let soldOutProductSlug = "chapter-01-archive-boxy-tee-chalk";
  let qaToken = "";
  let qaAddressId = "";
  let qaOrderCode = "";
  let rifkyToken = "";
  let adminToken = "";

  // 1. Health, SSR 16 Routes & Storefront Public
  await runCase("TC-007", "Backend /health & DB connected", async () => {
    const r = await requestJson("GET", "/health");
    assert(r.status === 200 && r.json?.data?.database === "connected", `Got ${r.status}`);
    return { latencyMs: r.latencyMs, note: `200 OK, database=${r.json.data.database}` };
  });

  await runCase("TC-008", "Frontend 16 Main Routes HTTP 200", async () => {
    const routes = [
      "/",
      "/catalog",
      "/drops",
      "/drops/chapter-01-obscura",
      "/lookbook",
      "/login",
      "/register",
      "/forgot-password",
      "/reset-password",
      "/forbidden",
      "/admin/hero",
      "/admin/products",
      "/admin/drops",
      "/admin/orders",
      "/admin/lookbook",
      "/admin/users",
    ];
    let maxMs = 0;
    for (const rt of routes) {
      const r = await requestFe(rt);
      if (r.latencyMs > maxMs) maxMs = r.latencyMs;
      assert(r.status === 200, `Route ${rt} returned ${r.status}`);
    }
    return { latencyMs: maxMs, note: `${routes.length}/16 routes returned 200 OK` };
  });

  await runCase("TC-009", "GET /home, /categories & Sender Privacy", async () => {
    const [h, c] = await Promise.all([
      requestJson("GET", "/home"),
      requestJson("GET", "/categories"),
    ]);
    assert(h.status === 200, `Home HTTP ${h.status}`);
    assert(c.status === 200 && c.json?.data?.length === 4, `Categories count=${c.json?.data?.length}`);
    assert(Boolean(h.json?.data?.heroBanner), "heroBanner missing");
    assert(
      h.json?.data?.activeDropSummary?.status === "LIVE" &&
        Boolean(h.json?.data?.activeDropSummary?.posterUrl),
      `Drop status=${h.json?.data?.activeDropSummary?.status}`
    );
    assert(!PRIVACY_REGEX.test(h.text), "Sender origin leaked in /home JSON");
    return {
      latencyMs: h.latencyMs,
      note: `heroBanner='${h.json.data.heroBanner.title}', categories=4, drop=${h.json.data.activeDropSummary.status}, privacyLeak=0`,
    };
  });

  await runCase("TC-010", "Catalog Filters (UNISEX/MEN/WOMEN/q/category/size)", async () => {
    const unisex = await requestJson("GET", "/products?gender=UNISEX&sort=newest&page=1&limit=12");
    assert(unisex.status === 200 && unisex.json.data.length > 0, "Empty UNISEX catalog");
    assert(
      unisex.json.data.every((p) => p.gender === "UNISEX" && p.images.length >= 1 && p.images.length <= 5),
      "Invalid UNISEX filter or image count"
    );
    const chalk = unisex.json.data.find((p) => p.slug === soldOutProductSlug);
    assert(chalk && chalk.isSoldOut === true, "Sold-out product isSoldOut badge expected true");
    assert(Boolean(chalk.sizeChartTemplate?.columns?.length), "sizeChartTemplate not hydrated");

    const men = await requestJson("GET", "/products?gender=MEN");
    assert(men.status === 200 && men.json.data.every((p) => p.gender === "MEN"), "MEN filter failed");
    const women = await requestJson("GET", "/products?gender=WOMEN");
    assert(women.status === 200 && women.json.data.every((p) => p.gender === "WOMEN"), "WOMEN filter failed");
    const byCat = await requestJson("GET", "/products?category=celana&size=M");
    assert(byCat.status === 200 && byCat.json.data.every((p) => p.categorySlug === "celana"), "Category/size filter failed");

    return {
      latencyMs: unisex.latencyMs,
      note: `UNISEX=${unisex.json.data.length}, MEN=${men.json.data.length}, WOMEN=${women.json.data.length}, soldOut=true`,
    };
  });

  await runCase("TC-011", "PDP Stock-0 Variant & Dynamic SizeChartTemplate", async () => {
    const r = await requestJson("GET", "/products/panthera-boxy-heavyweight-tee-black");
    assert(r.status === 200, `PDP HTTP ${r.status}`);
    const p = r.json.data;
    const varL = p.variants.find((v) => v.size === "L");
    assert(varL && varL.stockQty === 0, "Expected variant L with stockQty=0");
    assert(
      p.sizeChartTemplate?.columns?.length >= 2 && p.sizeChartTemplate?.rows?.length >= 1,
      "Missing sizeChartTemplate columns/rows"
    );
    dropProduct = p;
    dropVariant = p.variants.find((v) => v.stockQty >= 5);
    assert(Boolean(dropVariant), "No in-stock variant found on drop product");
    return { latencyMs: r.latencyMs, note: `tmpl=${p.sizeChartTemplate.name}, varL.stock=0` };
  });

  await runCase("TC-012", "GET /drops/active Quota & ServerTime", async () => {
    const r = await requestJson("GET", "/drops/active");
    assert(r.status === 200 && r.json?.data?.campaign, `Drop active HTTP ${r.status}`);
    const { campaign, serverTime, products } = r.json.data;
    assert(Boolean(serverTime), "Missing serverTime");
    assert(campaign.remainingQuota === 3 && campaign.discountPercent === 50 && campaign.maxQtyPerUser === 1,
      `Unexpected quota/discount: ${JSON.stringify(campaign)}`);
    assert(products.length >= 1, "Drop products empty");
    return { latencyMs: r.latencyMs, note: `slug=${campaign.slug}, remaining=${campaign.remainingQuota}, discount=${campaign.discountPercent}%` };
  });

  await runCase("TC-013", "GET /lookbook?q=heavyweight & Detail Slug", async () => {
    const list = await requestJson("GET", "/lookbook?q=heavyweight");
    assert(list.status === 200 && list.json.data.length >= 1, "Search lookbook returned 0");
    const slug = list.json.data[0].slug;
    const detail = await requestJson("GET", `/lookbook/${encodeURIComponent(slug)}`);
    assert(detail.status === 200 && detail.json.data.slug === slug, "Lookbook detail failed");
    return { latencyMs: list.latencyMs, note: `matches=${list.json.data.length}, slug=${slug}` };
  });

  // 2. Auth, Cart Sync, Profile, Address & Password Reset
  await runCase("TC-014", "Auth Register (201, 409 Dup, 422 Short Password)", async () => {
    const bad = await requestJson("POST", "/auth/register", {
      body: { fullName: "QA", email: "bad-pass@pumve.id", phone: "081234567890", password: "123" },
    });
    assert(bad.status === 422, `Expected 422 short password, got ${bad.status}`);

    const ok = await requestJson("POST", "/auth/register", {
      body: {
        fullName: "QA E2E Q1",
        email: "qa.e2e.q1@pumve.id",
        phone: "081234567899",
        password: "password123",
      },
    });
    assert(ok.status === 201 && ok.json?.data?.token, `Register expected 201, got ${ok.status}`);
    qaToken = ok.json.data.token;

    const dup = await requestJson("POST", "/auth/register", {
      body: {
        fullName: "QA E2E Q1",
        email: "qa.e2e.q1@pumve.id",
        phone: "081234567899",
        password: "password123",
      },
    });
    assert(dup.status === 409, `Expected 409 duplicate email, got ${dup.status}`);
    return { latencyMs: ok.latencyMs, note: "201 created, 409 dup, 422 weak password" };
  });

  await runCase("TC-015", "Auth Login (401 Invalid, 200 Valid)", async () => {
    const bad = await requestJson("POST", "/auth/login", {
      body: { email: "qa.e2e.q1@pumve.id", password: "wrongpassword" },
    });
    assert(bad.status === 401, `Expected 401, got ${bad.status}`);
    const ok = await requestJson("POST", "/auth/login", {
      body: { email: "qa.e2e.q1@pumve.id", password: "password123" },
    });
    assert(ok.status === 200 && ok.json?.data?.token, `Expected 200, got ${ok.status}`);
    qaToken = ok.json.data.token;
    return { latencyMs: ok.latencyMs, note: "401 invalid & 200 valid JWT" };
  });

  await runCase("TC-016", "Guest Cart Sync Stock Clamp & DB Persist", async () => {
    const sync = await requestJson("POST", "/cart/sync", {
      token: qaToken,
      body: {
        items: [{ productId: dropProduct.id, productVariantId: dropVariant.id, quantity: 999 }],
      },
    });
    assert(sync.status === 200, `Sync status ${sync.status}`);
    assert(
      sync.json.data.cart.totalItems === dropVariant.stockQty &&
        sync.json.data.adjustments.length >= 1,
      `Expected clamped qty ${dropVariant.stockQty}, got ${sync.json.data.cart.totalItems}`
    );

    // Adjust qty down to 1 so checkout tests max 1 pc promo cleanly
    const patch = await requestJson("PATCH", `/cart/items/${dropVariant.id}`, {
      token: qaToken,
      body: { quantity: 1 },
    });
    assert(patch.status === 200, `Patch cart qty status ${patch.status}`);

    const get = await requestJson("GET", "/cart", { token: qaToken });
    assert(get.status === 200 && get.json.data.totalItems === 1, "Cart DB persist mismatch");
    return {
      latencyMs: sync.latencyMs,
      note: `999 clamped to ${dropVariant.stockQty} with adjustments, patched to 1`,
    };
  });

  await runCase("TC-017", "Profile GET/PATCH /me", async () => {
    const get = await requestJson("GET", "/me", { token: qaToken });
    assert(get.status === 200 && get.json.data.email === "qa.e2e.q1@pumve.id", "GET /me failed");
    const upd = await requestJson("PATCH", "/me", {
      token: qaToken,
      body: { fullName: "QA E2E Verified", phone: "081234567888" },
    });
    assert(upd.status === 200 && upd.json.data.fullName === "QA E2E Verified", "PATCH /me failed");
    return { latencyMs: upd.latencyMs, note: "GET/PATCH /me 200 OK" };
  });

  await runCase("TC-018", "Biteship Areas & Address Validation/Primary Switch", async () => {
    const areas = await requestJson("GET", "/shipping/areas?q=jakarta", { token: qaToken });
    assert(areas.status === 200 && areas.json.data.length >= 1, "Areas search failed");

    const bad = await requestJson("POST", "/me/addresses", {
      token: qaToken,
      body: {
        recipientName: "QA Tester",
        phone: "081234567890",
        provinceName: "DKI Jakarta",
        cityName: "Jakarta Selatan",
        districtName: "Kebayoran Baru",
        postalCode: "123",
        biteshipAreaId: "IDNP6DKI12190",
        addressDetail: "Jl. Test 123",
        isPrimary: true,
      },
    });
    assert(bad.status === 422, `Expected 422 for 3-digit postal code, got ${bad.status}`);

    const a1 = await requestJson("POST", "/me/addresses", {
      token: qaToken,
      body: {
        recipientName: "QA Alamat 1",
        phone: "081234567890",
        provinceName: "DKI Jakarta",
        cityName: "Jakarta Selatan",
        districtName: "Kebayoran Baru",
        postalCode: "12110",
        biteshipAreaId: "IDNP6DKI12110",
        addressDetail: "Jl. Senopati No. 10, Kebayoran Baru",
        isPrimary: true,
      },
    });
    assert(a1.status === 201, `Address 1 expected 201, got ${a1.status}`);

    const a2 = await requestJson("POST", "/me/addresses", {
      token: qaToken,
      body: {
        recipientName: "QA Alamat 2",
        phone: "081234567890",
        provinceName: "DKI Jakarta",
        cityName: "Jakarta Selatan",
        districtName: "Kebayoran Baru",
        postalCode: "12190",
        biteshipAreaId: "IDNP6DKI12190",
        addressDetail: "Jl. Kemang No. 20, Kebayoran Baru",
        isPrimary: true,
      },
    });
    assert(a2.status === 201, `Address 2 expected 201, got ${a2.status}`);
    qaAddressId = a2.json.data.id;

    const list = await requestJson("GET", "/me/addresses", { token: qaToken });
    const first = list.json.data.find((x) => x.id === a1.json.data.id);
    const second = list.json.data.find((x) => x.id === a2.json.data.id);
    assert(first?.isPrimary === false && second?.isPrimary === true, "Primary switch failed");
    return { latencyMs: a2.latencyMs, note: "422 3-digit postal, primary auto-switch verified" };
  });

  await runCase("TC-019", "Forgot Password Anti-Enumeration & Single-Use Reset", async () => {
    const f1 = await requestJson("POST", "/auth/forgot-password", {
      body: { email: "qa.e2e.q1@pumve.id" },
    });
    const f2 = await requestJson("POST", "/auth/forgot-password", {
      body: { email: "not-registered-xyz@pumve.id" },
    });
    assert(f1.status === 200 && f2.status === 200, "Expected 200 on both forgot-password calls");
    const devResetUrl = f1.json?.data?.devResetUrl;
    assert(Boolean(devResetUrl), "Missing devResetUrl in development mode");
    const token = new URL(devResetUrl).searchParams.get("token");
    assert(Boolean(token), "Missing token param in devResetUrl");

    const rst = await requestJson("POST", "/auth/reset-password", {
      body: { token, newPassword: "newpassword123" },
    });
    assert(rst.status === 200, `Reset expected 200, got ${rst.status}`);

    const reuse = await requestJson("POST", "/auth/reset-password", {
      body: { token, newPassword: "anotherpassword123" },
    });
    assert(reuse.status === 400, `Reuse expected 400, got ${reuse.status}`);

    const lgn = await requestJson("POST", "/auth/login", {
      body: { email: "qa.e2e.q1@pumve.id", password: "newpassword123" },
    });
    assert(lgn.status === 200, `Login with new password failed (${lgn.status})`);
    qaToken = lgn.json.data.token;
    return { latencyMs: rst.latencyMs, note: "anti-enumeration 200, reset 200, reuse 400" };
  });

  // 3. Shipping, Atomic Checkout, Idempotency, Settlement & Fulfillment
  let chosenRate = null;
  await runCase("TC-020", "POST /shipping/rates & Zero Sender Leak", async () => {
    const r = await requestJson("POST", "/shipping/rates", {
      token: qaToken,
      body: { addressId: qaAddressId },
    });
    assert(r.status === 200 && r.json.data.length > 0, `Shipping rates status=${r.status}`);
    assert(!PRIVACY_REGEX.test(r.text), "Sender origin leaked in /shipping/rates");
    chosenRate = r.json.data[0];
    return { latencyMs: r.latencyMs, note: `couriers=${r.json.data.length}, privacyLeak=0` };
  });

  const idemKey = `qa-idem-${Date.now()}`;
  await runCase("TC-021", "Atomic First-Drop 50% Checkout (Quota 3 -> 2)", async () => {
    const o = await requestJson("POST", "/orders", {
      token: qaToken,
      headers: { "Idempotency-Key": idemKey },
      body: {
        addressId: qaAddressId,
        courierCompany: chosenRate.courierCompany,
        courierService: chosenRate.courierService,
      },
    });
    assert(o.status === 201, `Checkout expected 201, got ${o.status}: ${o.text}`);
    const order = o.json.data;
    qaOrderCode = order.orderCode;
    assert(order.promoApplied === true, "Expected promoApplied=true");
    assert(order.discountAmount === Math.round((dropVariant.priceOverride || dropProduct.basePrice) * 0.5),
      `Unexpected discountAmount=${order.discountAmount}`);
    const ttlMin = (new Date(order.expiresAt).getTime() - Date.now()) / 60000;
    assert(ttlMin > 12 && ttlMin <= 16, `Expected ~15m expiresAt, got ${ttlMin.toFixed(1)}m`);

    const cartAfter = await requestJson("GET", "/cart", { token: qaToken });
    assert(cartAfter.json.data.totalItems === 0, "Cart not cleared after checkout");

    const dropAfter = await requestJson("GET", "/drops/active");
    assert(dropAfter.json.data.campaign.remainingQuota === 2,
      `Expected remainingQuota=2, got ${dropAfter.json.data.campaign.remainingQuota}`);

    return { latencyMs: o.latencyMs, note: `order=${qaOrderCode}, discount=${order.discountAmount}, ttl=${ttlMin.toFixed(1)}m, quota=3->2` };
  });

  await runCase("TC-022", "Checkout Idempotency-Key Replay", async () => {
    const replay = await requestJson("POST", "/orders", {
      token: qaToken,
      headers: { "Idempotency-Key": idemKey },
      body: {
        addressId: qaAddressId,
        courierCompany: chosenRate.courierCompany,
        courierService: chosenRate.courierService,
      },
    });
    assert(
      (replay.status === 200 || replay.status === 201) &&
        replay.json?.data?.orderCode === qaOrderCode,
      `Idempotency replay mismatch: status=${replay.status}, order=${replay.json?.data?.orderCode}`
    );
    const dropAfter = await requestJson("GET", "/drops/active");
    assert(dropAfter.json.data.campaign.remainingQuota === 2, "Idempotency replay deducted quota again");
    return { latencyMs: replay.latencyMs, note: `replayed order=${qaOrderCode}, quota=2` };
  });

  await runCase("TC-023", "Midtrans Dev Simulate Settlement (PAID)", async () => {
    const s = await requestJson("POST", "/dev/midtrans/simulate-settlement", {
      token: qaToken,
      body: { orderCode: qaOrderCode },
    });
    assert(s.status === 200 && s.json.data.status === "PAID", `Simulate settlement status=${s.status}`);
    return { latencyMs: s.latencyMs, note: `order=${qaOrderCode} -> PAID` };
  });

  await runCase("TC-024", "Admin Metrics & Status Transitions (PAID->PACKED->SHIPPED)", async () => {
    const admLogin = await requestJson("POST", "/auth/login", {
      body: { email: "admin@pumve.id", password: "admin12345" },
    });
    assert(admLogin.status === 200, "Admin login failed");
    adminToken = admLogin.json.data.token;

    const metrics = await requestJson("GET", "/admin/metrics", { token: adminToken });
    assert(metrics.status === 200 && metrics.json.data.paidOrdersToShip >= 1,
      `Expected paidOrdersToShip >= 1, got ${JSON.stringify(metrics.json?.data)}`);

    const illegal = await requestJson("PATCH", `/admin/orders/${qaOrderCode}/status`, {
      token: adminToken,
      body: { status: "SHIPPED", trackingNumber: "RESI001", courierCompany: "jne" },
    });
    assert(illegal.status === 409, `Expected 409 on PAID->SHIPPED, got ${illegal.status}`);

    const packed = await requestJson("PATCH", `/admin/orders/${qaOrderCode}/status`, {
      token: adminToken,
      body: { status: "PACKED" },
    });
    assert(packed.status === 200 && packed.json.data.status === "PACKED", "PAID->PACKED failed");

    const noResi = await requestJson("PATCH", `/admin/orders/${qaOrderCode}/status`, {
      token: adminToken,
      body: { status: "SHIPPED", courierCompany: "jne" },
    });
    assert(noResi.status === 422, `Expected 422 without trackingNumber, got ${noResi.status}`);

    const shipped = await requestJson("PATCH", `/admin/orders/${qaOrderCode}/status`, {
      token: adminToken,
      body: { status: "SHIPPED", trackingNumber: "JNEQ1TEST999", courierCompany: "jne" },
    });
    assert(shipped.status === 200 && shipped.json.data.status === "SHIPPED", "PACKED->SHIPPED failed");
    return { latencyMs: shipped.latencyMs, note: `paidOrdersToShip=${metrics.json.data.paidOrdersToShip}, 409 illegal, 422 no-resi, SHIPPED OK` };
  });

  await runCase("TC-025", "Live Tracking Privacy & SHIPPED->DELIVERED", async () => {
    const trk = await requestJson("GET", `/orders/${qaOrderCode}/tracking`, { token: qaToken });
    assert(trk.status === 200 && trk.json.data.history.length >= 1, "Tracking failed");
    assert(!PRIVACY_REGEX.test(trk.text), "Sender origin leaked in /tracking JSON");

    const deliv = await requestJson("PATCH", `/admin/orders/${qaOrderCode}/status`, {
      token: adminToken,
      body: { status: "DELIVERED" },
    });
    assert(deliv.status === 200 && deliv.json.data.status === "DELIVERED", "SHIPPED->DELIVERED failed");
    return { latencyMs: trk.latencyMs, note: `history=${trk.json.data.history.length}, privacyLeak=0, DELIVERED OK` };
  });

  // 4. Self-Cancel & Restore
  await runCase("TC-026", "Self-Cancel Restores Stock & Quota + Guard on DELIVERED", async () => {
    const loginRifky = await requestJson("POST", "/auth/login", {
      body: { email: "rifky@pumve.id", password: "password123" },
    });
    assert(loginRifky.status === 200, "Rifky login failed");
    rifkyToken = loginRifky.json.data.token;

    const pdpBefore = await requestJson("GET", `/products/${dropProduct.slug}`);
    const stockBefore = pdpBefore.json.data.variants.find((v) => v.id === dropVariant.id).stockQty;
    const dropBefore = await requestJson("GET", "/drops/active");
    const quotaBefore = dropBefore.json.data.campaign.remainingQuota;

    const add = await requestJson("POST", "/cart/items", {
      token: rifkyToken,
      body: { productVariantId: dropVariant.id, quantity: 1 },
    });
    assert(add.status === 200 || add.status === 201, `Rifky add cart failed (${add.status})`);

    const addrs = await requestJson("GET", "/me/addresses", { token: rifkyToken });
    const ord = await requestJson("POST", "/orders", {
      token: rifkyToken,
      headers: { "Idempotency-Key": `qa-cancel-${Date.now()}` },
      body: {
        addressId: addrs.json.data[0].id,
        courierCompany: "jne",
        courierService: "reg",
      },
    });
    assert(ord.status === 201, `Rifky order failed (${ord.status})`);
    const cancelCode = ord.json.data.orderCode;

    const canOk = await requestJson("POST", `/orders/${cancelCode}/cancel`, { token: rifkyToken });
    assert(canOk.status === 200 && canOk.json.data.status === "CANCELLED", "Self-cancel failed");

    const pdpAfter = await requestJson("GET", `/products/${dropProduct.slug}`);
    const stockAfter = pdpAfter.json.data.variants.find((v) => v.id === dropVariant.id).stockQty;
    const dropAfter = await requestJson("GET", "/drops/active");
    const quotaAfter = dropAfter.json.data.campaign.remainingQuota;
    assert(stockAfter === stockBefore, `Stock mismatch after cancel: ${stockBefore} vs ${stockAfter}`);
    assert(quotaAfter === quotaBefore, `Quota mismatch after cancel: ${quotaBefore} vs ${quotaAfter}`);

    const canPaid = await requestJson("POST", `/orders/${qaOrderCode}/cancel`, { token: qaToken });
    assert(canPaid.status === 409, `Expected 409 cancelling DELIVERED order, got ${canPaid.status}`);
    return { latencyMs: canOk.latencyMs, note: `stock=${stockBefore}->${stockAfter}, quota=${quotaBefore}->${quotaAfter}, cancel DELIVERED=409` };
  });

  // 5. Strict Admin Preview Lock & Admin CRUD
  await runCase("TC-027", "Strict Admin Preview Lock (403 on Customer Routes)", async () => {
    const checks = [
      await requestJson("GET", "/cart", { token: adminToken }),
      await requestJson("POST", "/cart/items", {
        token: adminToken,
        body: { productVariantId: dropVariant.id, quantity: 1 },
      }),
      await requestJson("GET", "/me/addresses", { token: adminToken }),
      await requestJson("POST", "/shipping/rates", {
        token: adminToken,
        body: { addressId: qaAddressId },
      }),
      await requestJson("POST", "/orders", {
        token: adminToken,
        headers: { "Idempotency-Key": `qa-adm-lock-${Date.now()}` },
        body: { addressId: qaAddressId, courierCompany: "jne", courierService: "reg" },
      }),
    ];
    for (const c of checks) {
      assert(c.status === 403, `Expected 403 for ADMIN on customer route, got ${c.status}`);
    }
    return { latencyMs: checks[0].latencyMs, note: "All 5 customer endpoints rejected ADMIN with 403" };
  });

  await runCase("TC-028", "Admin Read Endpoints & No Password Leak", async () => {
    const [users, hero, cats, sc, lb, drops] = await Promise.all([
      requestJson("GET", "/admin/users", { token: adminToken }),
      requestJson("GET", "/admin/hero", { token: adminToken }),
      requestJson("GET", "/admin/categories", { token: adminToken }),
      requestJson("GET", "/admin/size-charts", { token: adminToken }),
      requestJson("GET", "/admin/lookbook", { token: adminToken }),
      requestJson("GET", "/admin/drops", { token: adminToken }),
    ]);
    for (const res of [users, hero, cats, sc, lb, drops]) {
      assert(res.status === 200, `Admin GET failed with ${res.status}`);
    }
    assert(!/password_hash|passwordHash/i.test(users.text), "passwordHash leaked in /admin/users");
    return { latencyMs: users.latencyMs, note: `users=${users.json.data.length}, hero/cats/sc/lb/drops=200` };
  });

  await runCase("TC-029", "Admin Product Multi-Image (0 & 6 -> 422, 2 -> 201) & Hard-Delete", async () => {
    const img0 = await requestJson("POST", "/admin/products", {
      token: adminToken,
      body: {
        categoryId: "baju",
        name: "QA 0 Image",
        slug: `qa-0-img-${Date.now()}`,
        gender: "UNISEX",
        basePrice: 150000,
        weightGram: 250,
        images: [],
        variants: [{ skuCode: `QA0-${Date.now()}`, size: "M", colorName: "Black", stockQty: 2 }],
      },
    });
    assert(img0.status === 422, `Expected 422 for 0 images, got ${img0.status}`);

    const sixImgs = Array.from({ length: 6 }, (_, i) => ({
      imageUrl: "/images/editorial/p1_w001.png",
      isPrimary: i === 0,
    }));
    const img6 = await requestJson("POST", "/admin/products", {
      token: adminToken,
      body: {
        categoryId: "baju",
        name: "QA 6 Images",
        slug: `qa-6-img-${Date.now()}`,
        gender: "UNISEX",
        basePrice: 150000,
        weightGram: 250,
        images: sixImgs,
        variants: [{ skuCode: `QA6-${Date.now()}`, size: "M", colorName: "Black", stockQty: 2 }],
      },
    });
    assert(img6.status === 422, `Expected 422 for 6 images, got ${img6.status}`);

    const ok = await requestJson("POST", "/admin/products", {
      token: adminToken,
      body: {
        categoryId: "baju",
        name: "QA Temp Product",
        slug: `qa-temp-${Date.now()}`,
        gender: "UNISEX",
        basePrice: 210000,
        weightGram: 300,
        images: [
          { imageUrl: "/images/editorial/p1_w001.png", isPrimary: true },
          { imageUrl: "/images/editorial/p2_w001.png", isPrimary: false },
        ],
        variants: [{ skuCode: `QATEMP-${Date.now()}`, size: "M", colorName: "Black", stockQty: 3 }],
      },
    });
    assert(ok.status === 201 && ok.json.data.images.length === 2, `Create 2-img failed (${ok.status})`);

    const del = await requestJson("DELETE", `/admin/products/${ok.json.data.id}`, { token: adminToken });
    assert(del.status === 200 && del.json.data.deleted === true, `Hard delete failed (${del.status})`);
    return { latencyMs: ok.latencyMs, note: "0-img=422, 6-img=422, 2-img=201, hard-delete=true" };
  });

  const passed = results.filter((r) => r.result === "PASS").length;
  const failed = results.filter((r) => r.result === "FAIL").length;
  const summary = { passed, failed, total: results.length, results };
  writeFileSync("04-qa-testing/scripts/e2e_results.json", JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
