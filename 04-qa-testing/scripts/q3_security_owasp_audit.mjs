import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { readdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const MODE = process.argv.includes("--mode=prod") ? "prod" : "dev";
const API_BASE = process.env.API_BASE || "http://localhost:8080/api/v1";
const BASE_ORIGIN = API_BASE.replace(/\/api\/v1$/, "");
const DB_URL = process.env.DATABASE_URL;
const PSQL_PATH = process.env.PSQL_PATH;
const MIDTRANS_SERVER_KEY = process.env.MIDTRANS_SERVER_KEY || "SB-Mid-server-replace-me";
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.resolve("03-dev/backend/uploads");

if (!DB_URL || !PSQL_PATH) {
  throw new Error("DATABASE_URL and PSQL_PATH env vars are required");
}

function sqlScalar(sql) {
  return execFileSync(PSQL_PATH, [DB_URL, "-t", "-A", "-c", sql], { encoding: "utf8" }).trim();
}

function sqlExec(sql) {
  execFileSync(PSQL_PATH, [DB_URL, "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" });
}

async function reqRaw(method, routeOrFullUrl, { token, headers = {}, body, rawBody } = {}) {
  const url = routeOrFullUrl.startsWith("http") ? routeOrFullUrl : `${API_BASE}${routeOrFullUrl}`;
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = token.startsWith("Bearer ") ? token : `Bearer ${token}`;
  let finalBody = rawBody;
  if (body !== undefined && rawBody === undefined) {
    reqHeaders["Content-Type"] = reqHeaders["Content-Type"] || "application/json";
    finalBody = JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers: reqHeaders, body: finalBody });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: Object.fromEntries(res.headers.entries()), text, json };
}

function rawHttpGet(rawPath) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(BASE_ORIGIN);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: Number(parsed.port || 80),
        path: rawPath,
        method: "GET",
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => resolve({ status: res.statusCode, text: data, headers: res.headers }));
      }
    );
    req.on("error", reject);
    req.end();
  });
}

function uploadMultipart({ token, filename, contentType, bytes }) {
  const boundary = "----PumveQaSecBoundary" + Math.random().toString(16).slice(2);
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    "utf8"
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  const payload = Buffer.concat([head, bytes, tail]);
  return reqRaw("POST", "/admin/upload", {
    token,
    headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
    rawBody: payload,
  });
}

function makeFakeJwt({ alg = "HS256", sub = "00000000-0000-0000-0000-000000000001", role = "ADMIN", secret = "attacker-wrong-secret" }) {
  const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg, typ: "JWT" });
  const payload = b64u({
    sub,
    email: "admin@pumve.id",
    role,
    exp: Math.floor(Date.now() / 1000) + 3600,
    iat: Math.floor(Date.now() / 1000),
  });
  if (alg === "none") return `${header}.${payload}.`;
  const sig = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function hasSensitiveKey(obj) {
  if (!obj || typeof obj !== "object") return false;
  if (Array.isArray(obj)) return obj.some(hasSensitiveKey);
  for (const [k, v] of Object.entries(obj)) {
    if (/^(password|passwordhash|password_hash)$/i.test(k)) return true;
    if (hasSensitiveKey(v)) return true;
  }
  return false;
}

const cases = [];
function record(id, category, title, pass, expected, actual, details = {}) {
  cases.push({ id, category, title, pass, expected, actual, details });
}

async function runProdChecks() {
  const loginRes = await reqRaw("POST", "/auth/login", {
    body: { email: "rifky@pumve.id", password: "password123" },
  });
  const custToken = loginRes.json?.data?.token || "";
  const simRes = await reqRaw("POST", "/dev/midtrans/simulate-settlement", {
    token: custToken,
    body: { orderCode: "PMV-00000000-0000", paymentType: "qris" },
  });
  const forgotRes = await reqRaw("POST", "/auth/forgot-password", {
    body: { email: "rifky@pumve.id" },
  });

  const devGuardPass = (simRes.status === 404 || simRes.status === 405) &&
    forgotRes.status === 200 &&
    forgotRes.json?.data?.devResetUrl === undefined;

  record(
    "SEC-019",
    "A05",
    "APP_ENV=production Dev Guard Verification",
    devGuardPass,
    "simulate-settlement=404/405 & forgot-password=200 tanpa devResetUrl",
    `simulateStatus=${simRes.status}, forgotStatus=${forgotRes.status}, hasDevResetUrl=${forgotRes.json?.data?.devResetUrl !== undefined}`,
    {
      simulateStatus: simRes.status,
      forgotStatus: forgotRes.status,
      forgotDataKeys: Object.keys(forgotRes.json?.data || {}),
    }
  );

  const out = { mode: "prod", checkedAt: new Date().toISOString(), cases };
  writeFileSync("04-qa-testing/scripts/q3_prod_results.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

async function runDevAudit() {
  const uploadsBefore = new Set(readdirSync(UPLOADS_DIR));

  // Login seed accounts
  const custLogin = await reqRaw("POST", "/auth/login", {
    body: { email: "rifky@pumve.id", password: "password123" },
  });
  const adminLogin = await reqRaw("POST", "/auth/login", {
    body: { email: "admin@pumve.id", password: "admin12345" },
  });
  const custToken = custLogin.json?.data?.token;
  const adminToken = adminLogin.json?.data?.token;

  if (!custToken || !adminToken) {
    throw new Error(`Seed login failed: cust=${custLogin.status}, admin=${adminLogin.status}`);
  }

  // Register 2 isolated test accounts A & B
  const regA = await reqRaw("POST", "/auth/register", {
    body: { fullName: "QA IDOR A", email: "qa.idor.a@pumve.id", password: "Password123!", phone: "08123456001" },
  });
  const regB = await reqRaw("POST", "/auth/register", {
    body: { fullName: "QA IDOR B", email: "qa.idor.b@pumve.id", password: "Password123!", phone: "08123456002" },
  });
  const tokenA = regA.json?.data?.token;
  const tokenB = regB.json?.data?.token;
  const userIdA = regA.json?.data?.user?.id;

  // Prepare Account A address & cart & order on non-drop variant (studio-straight-tailored-pant-onyx, stock ample)
  const addrRes = await reqRaw("POST", "/me/addresses", {
    token: tokenA,
    body: {
      recipientName: "QA IDOR A",
      phone: "08123456001",
      provinceName: "DKI Jakarta",
      cityName: "Jakarta Selatan",
      districtName: "Kebayoran Baru",
      postalCode: "12110",
      biteshipAreaId: "IDNP6JKTS4315",
      addressDetail: "Jl. Senopati QA No. 10",
      isPrimary: true,
    },
  });
  const addrIdA = addrRes.json?.data?.id;

  const prodRes = await reqRaw("GET", "/products/studio-straight-tailored-pant-onyx");
  const stockVar = (prodRes.json?.data?.variants || []).find((v) => v.stockQty >= 5) || prodRes.json?.data?.variants?.[0];

  await reqRaw("POST", "/cart/items", {
    token: tokenA,
    body: { productVariantId: stockVar.id, quantity: 1 },
  });

  const ratesRes = await reqRaw("POST", "/shipping/rates", {
    token: tokenA,
    body: { addressId: addrIdA },
  });
  const rate = ratesRes.json?.data?.[0] || { courierCompany: "jne", courierService: "reg" };

  // Test SEC-011: client price/discount/shipping tampering while creating Account A's baseline order!
  const createOrderRes = await reqRaw("POST", "/orders", {
    token: tokenA,
    headers: { "Idempotency-Key": "qa-sec-order-a-001" },
    body: {
      addressId: addrIdA,
      courierCompany: rate.courierCompany,
      courierService: rate.courierService,
      totalAmount: 1,
      discountAmount: 9999999,
      shippingCost: 0,
    },
  });
  const orderCodeA = createOrderRes.json?.data?.orderCode;
  const orderA = createOrderRes.json?.data;

  // ===== A. A01 Broken Access Control =====
  // SEC-001: Unauthenticated
  const unauthChecks = await Promise.all([
    reqRaw("GET", "/me"),
    reqRaw("GET", "/cart"),
    reqRaw("GET", "/orders"),
    reqRaw("GET", "/admin/products"),
    reqRaw("GET", "/admin/users"),
    reqRaw("GET", "/admin/orders"),
    reqRaw("PUT", "/admin/hero", { body: {} }),
    reqRaw("POST", "/admin/upload"),
  ]);
  const unauthStatuses = unauthChecks.map((r) => r.status);
  record(
    "SEC-001",
    "A01",
    "Unauthenticated Guard (401)",
    unauthStatuses.every((s) => s === 401),
    "Semua 8 endpoint tanpa JWT mengembalikan 401",
    `Statuses: [${unauthStatuses.join(", ")}]`
  );

  // SEC-002: Customer -> Admin escalation
  const custToAdminCalls = await Promise.all([
    reqRaw("GET", "/admin/products", { token: custToken }),
    reqRaw("POST", "/admin/products", { token: custToken, body: {} }),
    reqRaw("GET", "/admin/categories", { token: custToken }),
    reqRaw("POST", "/admin/categories", { token: custToken, body: {} }),
    reqRaw("GET", "/admin/size-charts", { token: custToken }),
    reqRaw("POST", "/admin/size-charts", { token: custToken, body: {} }),
    reqRaw("GET", "/admin/drops", { token: custToken }),
    reqRaw("POST", "/admin/drops", { token: custToken, body: {} }),
    reqRaw("GET", "/admin/hero", { token: custToken }),
    reqRaw("PUT", "/admin/hero", { token: custToken, body: {} }),
    reqRaw("GET", "/admin/lookbook", { token: custToken }),
    reqRaw("POST", "/admin/lookbook", { token: custToken, body: {} }),
    reqRaw("GET", "/admin/orders", { token: custToken }),
    reqRaw("GET", "/admin/users", { token: custToken }),
    reqRaw("GET", "/admin/metrics", { token: custToken }),
    reqRaw("POST", "/admin/upload", { token: custToken }),
  ]);
  const custToAdminStatuses = custToAdminCalls.map((r) => r.status);
  record(
    "SEC-002",
    "A01",
    "Customer -> Admin Escalation (403)",
    custToAdminStatuses.every((s) => s === 403),
    "Seluruh 16 endpoint /admin/* menolak JWT CUSTOMER dengan 403",
    `Statuses: [${custToAdminStatuses.join(", ")}]`
  );

  // SEC-003: Admin -> Storefront Transaction Lock
  const adminToCustCalls = await Promise.all([
    reqRaw("GET", "/cart", { token: adminToken }),
    reqRaw("POST", "/cart/items", { token: adminToken, body: {} }),
    reqRaw("POST", "/cart/sync", { token: adminToken, body: {} }),
    reqRaw("GET", "/me/addresses", { token: adminToken }),
    reqRaw("POST", "/me/addresses", { token: adminToken, body: {} }),
    reqRaw("GET", "/shipping/areas?q=jakarta", { token: adminToken }),
    reqRaw("POST", "/shipping/rates", { token: adminToken, body: {} }),
    reqRaw("GET", "/orders", { token: adminToken }),
    reqRaw("POST", "/orders", { token: adminToken, body: {} }),
    reqRaw("POST", "/dev/midtrans/simulate-settlement", { token: adminToken, body: {} }),
  ]);
  const adminToCustStatuses = adminToCustCalls.map((r) => r.status);
  record(
    "SEC-003",
    "A01",
    "Admin -> Storefront Transaction Lock (403)",
    adminToCustStatuses.every((s) => s === 403),
    "Seluruh 10 endpoint transaksi menolak JWT ADMIN dengan 403",
    `Statuses: [${adminToCustStatuses.join(", ")}]`
  );

  // SEC-004: Cross-Customer IDOR
  const idorCalls = await Promise.all([
    reqRaw("PATCH", `/me/addresses/${addrIdA}`, { token: tokenB, body: { recipientName: "Hacked" } }),
    reqRaw("DELETE", `/me/addresses/${addrIdA}`, { token: tokenB }),
    reqRaw("GET", `/orders/${orderCodeA}`, { token: tokenB }),
    reqRaw("POST", `/orders/${orderCodeA}/cancel`, { token: tokenB }),
    reqRaw("GET", `/orders/${orderCodeA}/tracking`, { token: tokenB }),
    reqRaw("POST", `/orders/${orderCodeA}/sync-payment`, { token: tokenB }),
    reqRaw("POST", `/dev/midtrans/simulate-settlement`, { token: tokenB, body: { orderCode: orderCodeA, paymentType: "qris" } }),
  ]);
  const idorStatuses = idorCalls.map((r) => r.status);
  const dbAddrOwner = sqlScalar(`SELECT user_id::text FROM user_addresses WHERE id::text = '${addrIdA}';`);
  const dbOrderAStatus = sqlScalar(`SELECT status FROM orders WHERE order_code = '${orderCodeA}';`);
  const idorPass = idorStatuses.every((s) => s === 403 || s === 404) &&
    dbAddrOwner === userIdA &&
    dbOrderAStatus === "PENDING_PAYMENT";
  record(
    "SEC-004",
    "A01",
    "Cross-Customer IDOR Address & Order",
    idorPass,
    "Seluruh 7 aksi lintas user ditolak 403/404; alamat & status order A tidak berubah",
    `Statuses: [${idorStatuses.join(", ")}], addrOwnerMatch=${dbAddrOwner === userIdA}, orderAStatus=${dbOrderAStatus}`
  );

  // ===== B. A02 Cryptographic Failures, JWT Tampering & Sender Privacy =====
  const meResA = await reqRaw("GET", "/me", { token: tokenA });
  const adminUsersRes = await reqRaw("GET", "/admin/users", { token: adminToken });
  const forgotA = await reqRaw("POST", "/auth/forgot-password", { body: { email: "qa.idor.a@pumve.id" } });
  const devResetUrl = forgotA.json?.data?.devResetUrl || "";
  const rawResetToken = devResetUrl.includes("token=") ? decodeURIComponent(devResetUrl.split("token=")[1]) : "";
  const dbPwdHash = sqlScalar(`SELECT password_hash FROM users WHERE id::text = '${userIdA}';`);
  const dbTokenHash = sqlScalar(`SELECT token_hash FROM password_reset_tokens WHERE user_id::text = '${userIdA}' ORDER BY created_at DESC LIMIT 1;`);
  const bcryptCost = Number((dbPwdHash.split("$")[2] || "0"));
  const expectedSha = rawResetToken ? createHash("sha256").update(rawResetToken).digest("hex") : "";

  const sec005Pass =
    !hasSensitiveKey(regA.json) &&
    !hasSensitiveKey(custLogin.json) &&
    !hasSensitiveKey(meResA.json) &&
    !hasSensitiveKey(adminUsersRes.json) &&
    (dbPwdHash.startsWith("$2a$") || dbPwdHash.startsWith("$2b$")) &&
    bcryptCost >= 10 &&
    /^[0-9a-f]{64}$/.test(dbTokenHash) &&
    dbTokenHash === expectedSha &&
    dbTokenHash !== rawResetToken;

  record(
    "SEC-005",
    "A02",
    "Password Hash (bcrypt >= 10) & Reset Token Hash (SHA-256) + Non-Exposure",
    sec005Pass,
    "0 field passwordHash di JSON; DB bcrypt >= 10; token_hash = SHA-256 hex 64 char",
    `bcryptPrefix=${dbPwdHash.slice(0, 7)}, cost=${bcryptCost}, tokenHashLen=${dbTokenHash.length}, shaMatch=${dbTokenHash === expectedSha}`
  );

  // SEC-006: JWT Tampering (flip first character of signature to guarantee HMAC byte 0 mutation)
  const parts = custToken.split(".");
  const firstChar = parts[2][0];
  const tamperedToken = `${parts[0]}.${parts[1]}.${firstChar === "A" ? "Z" : "A"}${parts[2].slice(1)}`;
  const algNoneToken = makeFakeJwt({ alg: "none", role: "ADMIN" });
  const wrongSecretToken = makeFakeJwt({ alg: "HS256", role: "ADMIN", secret: "wrong-secret" });
  const malformedToken = "invalid.token";
  const jwtCalls = await Promise.all([
    reqRaw("GET", "/me", { token: tamperedToken }),
    reqRaw("GET", "/me", { token: algNoneToken }),
    reqRaw("GET", "/me", { token: wrongSecretToken }),
    reqRaw("GET", "/me", { token: malformedToken }),
  ]);
  const jwtStatuses = jwtCalls.map((r) => r.status);
  record(
    "SEC-006",
    "A02",
    "JWT Tampering, alg=none, Wrong Secret & Malformed (401)",
    jwtStatuses.every((s) => s === 401),
    "Keempat token manipulatif ditolak 401",
    `Statuses: [${jwtStatuses.join(", ")}]`
  );

  // SEC-007: Sender Origin Privacy Audit
  const privacyResponses = await Promise.all([
    reqRaw("GET", "/health"),
    reqRaw("GET", "/home"),
    reqRaw("GET", "/products"),
    reqRaw("GET", "/products/panthera-boxy-heavyweight-tee-black"),
    reqRaw("GET", "/drops/active"),
    reqRaw("GET", "/lookbook"),
    Promise.resolve(ratesRes),
    reqRaw("GET", "/orders", { token: tokenA }),
    reqRaw("GET", `/orders/${orderCodeA}`, { token: tokenA }),
    reqRaw("GET", `/orders/${orderCodeA}/tracking`, { token: tokenA }),
    reqRaw("GET", "/products/slug-tidak-ada-qa-404"),
    reqRaw("POST", "/cart/items", { token: tokenA, body: { productVariantId: stockVar.id, quantity: -1 } }),
    reqRaw("POST", "/auth/login", { headers: { "Content-Type": "application/json" }, rawBody: "{bad json" }),
  ]);
  const privacyHits = [];
  const privacyRegex = new RegExp(["4419", "1|4415", "1|gar", "ut|taro", "gong"].join(""), "gi");
  privacyResponses.forEach((r, idx) => {
    const match = r.text.match(privacyRegex);
    if (match) privacyHits.push({ idx, status: r.status, match });
  });
  record(
    "SEC-007",
    "A02",
    "Sender Origin Privacy Scan (Zero Origin Leak)",
    privacyHits.length === 0,
    "0 substring hit di 13 respons endpoint sukses maupun error",
    `Hits=${privacyHits.length}`,
    { privacyHits }
  );

  // ===== C. A03 Injection (SQLi & XSS Surface) =====
  const sqliPayloads = [
    "' OR '1'='1",
    "'; DROP TABLE users; --",
    "admin'--",
    "' UNION SELECT email, password_hash FROM users --",
  ];
  const sqliResults = [];
  for (const p of sqliPayloads) {
    const q = encodeURIComponent(p);
    const checks = await Promise.all([
      reqRaw("GET", `/products?q=${q}`),
      reqRaw("GET", `/lookbook?q=${q}`),
      reqRaw("GET", `/shipping/areas?q=${q}`, { token: tokenA }),
      reqRaw("GET", `/admin/orders?q=${q}`, { token: adminToken }),
      reqRaw("GET", `/admin/users?q=${q}`, { token: adminToken }),
    ]);
    for (const c of checks) {
      sqliResults.push({ status: c.status, leakedHash: c.text.includes("$2a$") || c.text.includes("$2b$") });
    }
  }
  const sqliLogin = await reqRaw("POST", "/auth/login", {
    body: { email: "admin@pumve.id' OR '1'='1", password: "Password123!" },
  });
  const usersCountAfterSqli = Number(sqlScalar(`SELECT count(*) FROM users;`));
  const sqliPass =
    sqliResults.every((r) => r.status !== 500 && !r.leakedHash) &&
    (sqliLogin.status === 401 || sqliLogin.status === 422) &&
    usersCountAfterSqli >= 4;
  record(
    "SEC-008",
    "A03",
    "SQL Injection Probe (20 Search Calls + Login Bypass)",
    sqliPass,
    "0 x 500, 0 hash leak, login bypass ditolak 401/422, tabel users utuh",
    `calls=${sqliResults.length}, server500=${sqliResults.filter((r) => r.status === 500).length}, loginStatus=${sqliLogin.status}, usersCount=${usersCountAfterSqli}`
  );

  // SEC-009: Stored XSS payload & JSON Content-Type
  const xssStr = "<script>alert('xss')</script>";
  const xssMe = await reqRaw("PATCH", "/me", { token: tokenA, body: { fullName: xssStr, phone: "08123456001" } });
  const xssAddr = await reqRaw("POST", "/me/addresses", {
    token: tokenA,
    body: {
      recipientName: xssStr,
      phone: "08123456001",
      provinceName: "DKI Jakarta",
      cityName: "Jakarta Selatan",
      districtName: "Kebayoran Baru",
      postalCode: "12110",
      addressDetail: "Jl. XSS Test 1",
      isPrimary: false,
    },
  });
  const ctMe = xssMe.headers["content-type"] || "";
  const ctAddr = xssAddr.headers["content-type"] || "";
  record(
    "SEC-009",
    "A03",
    "XSS Input Content-Type JSON Enforcement (API)",
    ctMe.includes("application/json") && ctAddr.includes("application/json"),
    "Respons mutasi payload <script> bertipe application/json (bukan text/html)",
    `PATCH /me -> ${xssMe.status} (${ctMe}); POST /me/addresses -> ${xssAddr.status} (${ctAddr})`
  );

  // ===== D. A04 Insecure Design, Server-Time & Validation =====
  // SEC-010: Upcoming drop server-time enforcement
  const upcomingRes = await reqRaw("POST", "/admin/drops", {
    token: adminToken,
    body: {
      title: "QA Upcoming Security Drop",
      slug: "qa-upcoming-sec-drop",
      posterUrl: "/images/editorial/p1_w001.png",
      bannerUrl: "/images/editorial/p1_w001.png",
      description: "QA upcoming drop guard check",
      launchAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
      discountPercent: 50,
      maxQuota: 3,
      remainingQuota: 3,
      maxQtyPerUser: 1,
      isActive: true,
      productIds: [prodRes.json.data.id],
    },
  });
  const upcomingDropId = upcomingRes.json?.data?.id;
  await reqRaw("POST", "/cart/items", {
    token: tokenA,
    body: { productVariantId: stockVar.id, quantity: 1 },
  });
  const forceDropOrder = await reqRaw("POST", "/orders", {
    token: tokenA,
    headers: { "Idempotency-Key": "qa-sec-upcoming-drop-001" },
    body: {
      addressId: addrIdA,
      courierCompany: rate.courierCompany,
      courierService: rate.courierService,
      dropCampaignId: upcomingDropId,
    },
  });
  // Clean cart item if forceDropOrder rejected (it stays in cart!)
  await reqRaw("POST", "/cart/sync", { token: tokenA, body: { items: [] } });
  record(
    "SEC-010",
    "A04",
    "Server-Time Enforcement on UPCOMING Drop (FR-013)",
    forceDropOrder.status === 403 && forceDropOrder.json?.data?.errorCode === "DROP_NOT_LAUNCHED",
    "403 Forbidden (DROP_NOT_LAUNCHED)",
    `status=${forceDropOrder.status}, errorCode=${forceDropOrder.json?.data?.errorCode}`
  );

  // SEC-011: Verify baseline order A was NOT tampered
  const expectedUnit = stockVar.priceOverride ?? prodRes.json.data.basePrice;
  const tamperPass =
    createOrderRes.status === 201 &&
    orderA?.subtotalAmount === expectedUnit &&
    orderA?.discountAmount === 0 &&
    orderA?.shippingCost > 0 &&
    orderA?.totalAmount === expectedUnit + orderA.shippingCost;
  record(
    "SEC-011",
    "A04",
    "Client Price, Discount & Shipping Tampering Ignored",
    tamperPass,
    `totalAmount=${expectedUnit + (orderA?.shippingCost || 0)} dari DB + Biteship`,
    `status=${createOrderRes.status}, subtotal=${orderA?.subtotalAmount}, discount=${orderA?.discountAmount}, shipping=${orderA?.shippingCost}, total=${orderA?.totalAmount}`
  );

  // SEC-012: Boundary & Validation Abuse
  const cQty0 = await reqRaw("POST", "/cart/items", { token: tokenA, body: { productVariantId: stockVar.id, quantity: 0 } });
  const cQtyNeg = await reqRaw("POST", "/cart/items", { token: tokenA, body: { productVariantId: stockVar.id, quantity: -5 } });
  const postalBad1 = await reqRaw("POST", "/me/addresses", {
    token: tokenA,
    body: { recipientName: "Test", phone: "08123456789", provinceName: "DKI", cityName: "Jaksel", districtName: "Kebayoran", postalCode: "1234", addressDetail: "Jl Test" },
  });
  const postalBad2 = await reqRaw("POST", "/me/addresses", {
    token: tokenA,
    body: { recipientName: "Test", phone: "08123456789", provinceName: "DKI", cityName: "Jaksel", districtName: "Kebayoran", postalCode: "123456", addressDetail: "Jl Test" },
  });
  const postalBad3 = await reqRaw("POST", "/me/addresses", {
    token: tokenA,
    body: { recipientName: "Test", phone: "08123456789", provinceName: "DKI", cityName: "Jaksel", districtName: "Kebayoran", postalCode: "abcde", addressDetail: "Jl Test" },
  });
  const catId = prodRes.json.data.categoryId;
  const prodBase = (images, basePrice = 200000, weightGram = 300) => ({
    categoryId: catId,
    name: "QA Sec Product",
    slug: "qa-sec-product-" + Math.random().toString(16).slice(2),
    description: "Valid desc long enough",
    gender: "UNISEX",
    cuttingType: "BOXY",
    basePrice,
    weightGram,
    images,
    variants: [{ skuCode: "QA-SEC-01", size: "M", colorName: "Black", stockQty: 1 }],
  });
  const p0Img = await reqRaw("POST", "/admin/products", { token: adminToken, body: prodBase([]) });
  const sixImgs = Array.from({ length: 6 }, (_, i) => ({ imageUrl: "/images/editorial/p1_w001.png", isPrimary: i === 0, sortOrder: i }));
  const p6Img = await reqRaw("POST", "/admin/products", { token: adminToken, body: prodBase(sixImgs) });
  const pNegPrice = await reqRaw("POST", "/admin/products", { token: adminToken, body: prodBase([sixImgs[0]], -1000, 300) });
  const pZeroWeight = await reqRaw("POST", "/admin/products", { token: adminToken, body: prodBase([sixImgs[0]], 200000, 0) });
  const illegalTrans = await reqRaw("PATCH", `/admin/orders/${orderCodeA}/status`, {
    token: adminToken,
    body: { status: "DELIVERED" },
  });

  // ===== F.1 Midtrans Webhook Spoofing & Replay (run before SHIPPED-without-resi check!) =====
  const grossStr = `${orderA.totalAmount}.00`;
  const validSig = createHash("sha512").update(`${orderCodeA}200${grossStr}${MIDTRANS_SERVER_KEY}`).digest("hex");
  const badSig1 = await reqRaw("POST", "/webhooks/midtrans", {
    body: { order_id: orderCodeA, status_code: "200", gross_amount: grossStr, signature_key: "deadbeef", transaction_id: "tx-bad-1", payment_type: "qris", transaction_status: "settlement", fraud_status: "accept" },
  });
  const badSig2 = await reqRaw("POST", "/webhooks/midtrans", {
    body: { order_id: orderCodeA, status_code: "200", gross_amount: grossStr, signature_key: "", transaction_id: "tx-bad-2", payment_type: "qris", transaction_status: "settlement", fraud_status: "accept" },
  });
  const badAmt = await reqRaw("POST", "/webhooks/midtrans", {
    body: { order_id: orderCodeA, status_code: "200", gross_amount: "1.00", signature_key: validSig, transaction_id: "tx-bad-3", payment_type: "qris", transaction_status: "settlement", fraud_status: "accept" },
  });
  const statusAfterSpoof = sqlScalar(`SELECT status FROM orders WHERE order_code = '${orderCodeA}';`);

  const validWhBody = { order_id: orderCodeA, status_code: "200", gross_amount: grossStr, signature_key: validSig, transaction_id: "tx-qa-valid-01", payment_type: "qris", transaction_status: "settlement", fraud_status: "accept" };
  const validWh = await reqRaw("POST", "/webhooks/midtrans", { body: validWhBody });
  const replays = await Promise.all([
    reqRaw("POST", "/webhooks/midtrans", { body: validWhBody }),
    reqRaw("POST", "/webhooks/midtrans", { body: validWhBody }),
    reqRaw("POST", "/webhooks/midtrans", { body: validWhBody }),
  ]);
  const statusAfterValid = sqlScalar(`SELECT status FROM orders WHERE order_code = '${orderCodeA}';`);
  const payLogCount = Number(sqlScalar(`SELECT count(*) FROM payment_logs WHERE order_id = '${orderA.id}';`));

  record(
    "SEC-015",
    "A08",
    "Midtrans Webhook SHA-512 Spoofing & Idempotent Replay",
    [badSig1.status, badSig2.status, badAmt.status].every((s) => s === 401) &&
      statusAfterSpoof === "PENDING_PAYMENT" &&
      validWh.status === 200 &&
      replays.every((r) => r.status === 200) &&
      statusAfterValid === "PAID" &&
      payLogCount >= 1,
    "Spoof/empty/tampered=401 (tetap PENDING_PAYMENT); valid+3x replay=200 (PAID, tercatat di payment_logs)",
    `spoofs=[${badSig1.status},${badSig2.status},${badAmt.status}], statusAfterSpoof=${statusAfterSpoof}, valid=${validWh.status}, replays=[${replays.map((r) => r.status).join(",")}], final=${statusAfterValid}, logs=${payLogCount}`
  );

  // Now check PAID -> PACKED, then SHIPPED without trackingNumber on PACKED orderCodeA (completing SEC-012)
  await reqRaw("PATCH", `/admin/orders/${orderCodeA}/status`, {
    token: adminToken,
    body: { status: "PACKED" },
  });
  const shippedNoResi = await reqRaw("PATCH", `/admin/orders/${orderCodeA}/status`, {
    token: adminToken,
    body: { status: "SHIPPED", trackingNumber: "" },
  });
  const sec012All422 = [cQty0, cQtyNeg, postalBad1, postalBad2, postalBad3, p0Img, p6Img, pNegPrice, pZeroWeight, shippedNoResi].map((r) => r.status);
  record(
    "SEC-012",
    "A04",
    "Boundary & Validation Abuse (Cart, Postal, Product, Order Status)",
    sec012All422.every((s) => s === 422) && illegalTrans.status === 409,
    "Seluruh 10 input batas invalid=422; transisi status ilegal PENDING_PAYMENT->DELIVERED=409",
    `validation=[${sec012All422.join(",")}], illegalTransition=${illegalTrans.status}`
  );

  // ===== E. A07 Auth Hardening, Reset Password & Rate Limit =====
  const forgotUnknown = await reqRaw("POST", "/auth/forgot-password", { body: { email: "nobody.qa.sec@pumve.id" } });
  const resetFake = await reqRaw("POST", "/auth/reset-password", { body: { token: "fake-reset-token-123", newPassword: "NewPassword123!" } });
  const resetShort = await reqRaw("POST", "/auth/reset-password", { body: { token: rawResetToken, newPassword: "short" } });
  const resetValid = await reqRaw("POST", "/auth/reset-password", { body: { token: rawResetToken, newPassword: "NewPassword123!" } });
  const resetReplay = await reqRaw("POST", "/auth/reset-password", { body: { token: rawResetToken, newPassword: "AnotherPassword123!" } });

  // Expired reset token test
  const forgotA2 = await reqRaw("POST", "/auth/forgot-password", { body: { email: "qa.idor.a@pumve.id" } });
  const rawToken2 = decodeURIComponent((forgotA2.json?.data?.devResetUrl || "").split("token=")[1] || "");
  sqlExec(`UPDATE password_reset_tokens SET expires_at = NOW() - interval '1 minute' WHERE user_id::text = '${userIdA}' AND used_at IS NULL;`);
  const resetExpired = await reqRaw("POST", "/auth/reset-password", { body: { token: rawToken2, newPassword: "NewPassword999!" } });

  const sec013Pass =
    forgotA.status === 200 &&
    forgotUnknown.status === 200 &&
    forgotA.json?.message === forgotUnknown.json?.message &&
    [400, 422].includes(resetFake.status) &&
    resetShort.status === 422 &&
    resetValid.status === 200 &&
    [400, 422].includes(resetReplay.status) &&
    [400, 422].includes(resetExpired.status);

  record(
    "SEC-013",
    "A07",
    "Reset Password Security (Anti-Enum, Replay, Expiry, Weak Password)",
    sec013Pass,
    "Anti-enum 200 identik; fake=400/422; short=422; valid=200; replay=400/422; expired=400/422",
    `enumSameMsg=${forgotA.json?.message === forgotUnknown.json?.message}, fake=${resetFake.status}, short=${resetShort.status}, valid=${resetValid.status}, replay=${resetReplay.status}, expired=${resetExpired.status}`
  );

  // SEC-014: Brute-Force / Rate-Limit Check (15 bad logins)
  const bfStatuses = [];
  for (let i = 0; i < 15; i++) {
    const r = await reqRaw("POST", "/auth/login", {
      body: { email: "qa.idor.a@pumve.id", password: `WrongPass-${i}` },
    });
    bfStatuses.push(r.status);
  }
  const rateLimitedCount = bfStatuses.filter((s) => s === 429).length;
  record(
    "SEC-014",
    "A07",
    "Login Brute-Force Rate Limit (15 Failed Attempts)",
    rateLimitedCount > 0,
    "Endpoint login membatasi brute-force dengan HTTP 429 Too Many Requests",
    `429 count=${rateLimitedCount}/15; statuses=[${[...new Set(bfStatuses)].join(",")}]`,
    { statuses: bfStatuses }
  );

  // ===== F.2 File Upload Security =====
  const upSvg = await uploadMultipart({
    token: adminToken,
    filename: "xss.svg",
    contentType: "image/svg+xml",
    bytes: Buffer.from('<svg onload="alert(1)"/>'),
  });
  const upHtml = await uploadMultipart({
    token: adminToken,
    filename: "evil.html",
    contentType: "text/html",
    bytes: Buffer.from("<html><script>alert(1)</script></html>"),
  });
  const upExe = await uploadMultipart({
    token: adminToken,
    filename: "evil.exe",
    contentType: "application/octet-stream",
    bytes: Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]),
  });
  const upSpoof = await uploadMultipart({
    token: adminToken,
    filename: "fake.jpg",
    contentType: "image/jpeg",
    bytes: Buffer.from("<html><script>alert(1)</script></html>"),
  });
  const upBig = await uploadMultipart({
    token: adminToken,
    filename: "big.png",
    contentType: "image/png",
    bytes: Buffer.alloc(Math.floor(5.2 * 1024 * 1024), 0x00),
  });
  // Valid 1x1 PNG with traversal filename
  const png1x1 = Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
    "hex"
  );
  const upTraversal = await uploadMultipart({
    token: adminToken,
    filename: "../../evil.png",
    contentType: "image/png",
    bytes: png1x1,
  });
  const uploadsAfter = readdirSync(UPLOADS_DIR);
  const createdUploadFiles = uploadsAfter.filter((f) => !uploadsBefore.has(f));

  const travRaw1 = await rawHttpGet("/uploads/../../.env");
  const travRaw2 = await rawHttpGet("/uploads/%2e%2e%2f.env");
  const envLeaked = [travRaw1.text, travRaw2.text].some((t) => /JWT_SECRET|DATABASE_URL|MIDTRANS_SERVER_KEY/i.test(t));

  const uploadPass =
    upSvg.status === 422 &&
    upHtml.status === 422 &&
    upExe.status === 422 &&
    upSpoof.status === 422 &&
    [413, 422].includes(upBig.status) &&
    [200, 201].includes(upTraversal.status) &&
    createdUploadFiles.length === 1 &&
    /^[0-9a-f]{32}\.png$/.test(createdUploadFiles[0]) &&
    !envLeaked &&
    [400, 404, 301].includes(travRaw1.status) &&
    [400, 404, 301].includes(travRaw2.status);

  record(
    "SEC-016",
    "A08/Upload",
    "Upload Security (SVG, HTML, EXE, MIME Spoof, >5MB, Filename & Static Traversal)",
    uploadPass,
    "svg/html/exe/spoof=422, big=413/422, traversal filename disanitasi ke hex acak di uploads/, /uploads/../../.env aman tanpa leak",
    `svg=${upSvg.status}, html=${upHtml.status}, exe=${upExe.status}, spoof=${upSpoof.status}, big=${upBig.status}, validTrav=${upTraversal.status} (${createdUploadFiles.join(",")}), staticTrav=[${travRaw1.status},${travRaw2.status}], envLeaked=${envLeaked}`,
    { createdUploadFiles, savedUrl: upTraversal.json?.data?.url || null }
  );

  // ===== G. A05 Security Misconfiguration, CORS & Security Headers =====
  const corsOpt = await reqRaw("OPTIONS", "/home", { headers: { Origin: "https://evil.attacker.test" } });
  const corsGet = await reqRaw("GET", "/home", { headers: { Origin: "https://evil.attacker.test" } });
  const corsGood = await reqRaw("GET", "/home", { headers: { Origin: "http://localhost:3000" } });
  const evilOriginReflected = [
    corsOpt.headers["access-control-allow-origin"],
    corsGet.headers["access-control-allow-origin"],
  ].some((v) => v === "https://evil.attacker.test" || v === "*");

  record(
    "SEC-017",
    "A05",
    "CORS Origin Whitelist Enforcement",
    !evilOriginReflected && corsGood.headers["access-control-allow-origin"] === "http://localhost:3000",
    "Origin evil tidak dipantulkan; Origin http://localhost:3000 diizinkan secara spesifik",
    `evilOptACAOrigin=${corsOpt.headers["access-control-allow-origin"] || "none"}, evilGetACAOrigin=${corsGet.headers["access-control-allow-origin"] || "none"}, goodACAOrigin=${corsGood.headers["access-control-allow-origin"] || "none"}`
  );

  const hdrRes = await reqRaw("GET", "/home");
  const upTarget = createdUploadFiles[0]
    ? `${BASE_ORIGIN}/uploads/${createdUploadFiles[0]}`
    : `${BASE_ORIGIN}/uploads/36babb0ed4845acc07c20d959a934c7f.jpg`;
  const upHdrRes = await reqRaw("GET", upTarget);
  const feBase = process.env.FE_BASE || "http://localhost:3000";
  const feHdrRes = await reqRaw("GET", `${feBase}/`);

  const extractSecHdrs = (h) => ({
    "x-content-type-options": h["x-content-type-options"] || null,
    "x-frame-options": h["x-frame-options"] || null,
    "referrer-policy": h["referrer-policy"] || null,
    "permissions-policy": h["permissions-policy"] || null,
    "content-security-policy": h["content-security-policy"] || null,
    server: h["server"] || null,
  });

  const apiHdrs = extractSecHdrs(hdrRes.headers);
  const uploadHdrs = extractSecHdrs(upHdrRes.headers);
  const feHdrs = extractSecHdrs(feHdrRes.headers);

  const checkAllReq = (h) =>
    h["x-content-type-options"] === "nosniff" &&
    h["x-frame-options"] === "DENY" &&
    h["referrer-policy"] === "strict-origin-when-cross-origin" &&
    Boolean(h["permissions-policy"]) &&
    Boolean(h["content-security-policy"]);

  const basicDefensiveHeadersPresent = checkAllReq(apiHdrs) && checkAllReq(uploadHdrs) && checkAllReq(feHdrs);

  record(
    "SEC-018",
    "A05",
    "HTTP Defensive Security Headers Audit (API, /uploads/*, Frontend)",
    basicDefensiveHeadersPresent,
    "X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy, Permissions-Policy & CSP terpasang di API, /uploads/*, dan Frontend",
    `apiOk=${checkAllReq(apiHdrs)}, uploadsOk=${checkAllReq(uploadHdrs)}, feOk=${checkAllReq(feHdrs)}`,
    { apiHdrs, uploadHdrs, feHdrs }
  );

  const out = {
    mode: "dev",
    startedOrCheckedAt: new Date().toISOString(),
    createdUploadFiles,
    cases,
  };
  writeFileSync("04-qa-testing/scripts/q3_results.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

if (MODE === "prod") {
  runProdChecks().catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  runDevAudit().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
