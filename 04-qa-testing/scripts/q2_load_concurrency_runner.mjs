import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const API_BASE = process.env.API_BASE || "http://localhost:8080/api/v1";
const DB_URL = process.env.DATABASE_URL;
const PSQL_PATH = process.env.PSQL_PATH;

if (!DB_URL || !PSQL_PATH) {
  throw new Error("DATABASE_URL and PSQL_PATH env vars are required");
}

function sqlScalar(sql) {
  const out = execFileSync(PSQL_PATH, [DB_URL, "-t", "-A", "-c", sql], { encoding: "utf8" });
  return out.trim();
}

function sqlExec(sql) {
  execFileSync(PSQL_PATH, [DB_URL, "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function computeStats(latencies, totalReq, okCount, errCount, durationSec) {
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    totalReq,
    successCount: okCount,
    errorCount: errCount,
    errorRatePct: Number(((errCount / Math.max(1, totalReq)) * 100).toFixed(2)),
    throughputRps: Number((totalReq / Math.max(0.001, durationSec)).toFixed(1)),
    minMs: sorted.length ? Number(sorted[0].toFixed(2)) : 0,
    avgMs: sorted.length ? Number((sum / sorted.length).toFixed(2)) : 0,
    p50Ms: percentile(sorted, 50),
    p90Ms: percentile(sorted, 90),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length ? Number(sorted[sorted.length - 1].toFixed(2)) : 0,
  };
}

async function reqJson(method, path, { token, headers = {}, body } = {}) {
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
  const ms = performance.now() - t0;
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text, ms };
}

function countByStatus(responses) {
  const map = {};
  for (const r of responses) {
    map[r.status] = (map[r.status] || 0) + 1;
  }
  return map;
}

async function main() {
  const report = {
    startedAt: new Date().toISOString(),
    config: { apiBase: API_BASE },
    scenarios: {},
  };

  // Fetch target variant IDs cleanly before load tests
  const dropProdRes = await reqJson("GET", "/products/panthera-boxy-heavyweight-tee-black");
  const cargoProdRes = await reqJson("GET", "/products/obsidian-utility-baggy-cargo-pants");
  const dropVar = dropProdRes.json.data.variants.find((v) => v.size === "M");
  const cargoVar = cargoProdRes.json.data.variants.find((v) => v.size === "M");
  if (!dropVar || !cargoVar) throw new Error("Seed variants PMV-PNT-BLK-M / PMV-CRG-OBS-M not found");

  // =========================================================================
  // SCENARIO 1: Read Load Benchmark (50 VUs x 12 loops x 5 endpoints = 3,000 reqs)
  // =========================================================================
  {
    const endpoints = [
      { key: "GET /home", path: "/home" },
      { key: "GET /products", path: "/products?gender=UNISEX&sort=newest&page=1&limit=12" },
      { key: "GET /products/:slug", path: "/products/panthera-boxy-heavyweight-tee-black" },
      { key: "GET /drops/active", path: "/drops/active" },
      { key: "GET /lookbook?q=heavyweight", path: "/lookbook?q=heavyweight" },
    ];
    const VUS = 50;
    const LOOPS = 12;
    const perEndpoint = {};
    for (const ep of endpoints) {
      perEndpoint[ep.key] = { latencies: [], ok: 0, err: 0 };
    }
    const allLatencies = [];
    let allOk = 0;
    let allErr = 0;

    const tStart = performance.now();
    await Promise.all(
      Array.from({ length: VUS }, async () => {
        for (let i = 0; i < LOOPS; i++) {
          for (const ep of endpoints) {
            try {
              const r = await reqJson("GET", ep.path);
              perEndpoint[ep.key].latencies.push(r.ms);
              allLatencies.push(r.ms);
              if (r.status === 200 && r.json?.success === true) {
                perEndpoint[ep.key].ok++;
                allOk++;
              } else {
                perEndpoint[ep.key].err++;
                allErr++;
              }
            } catch {
              perEndpoint[ep.key].err++;
              allErr++;
            }
          }
        }
      })
    );
    const totalDurationSec = (performance.now() - tStart) / 1000;

    const breakdown = {};
    let allP95Pass = true;
    for (const ep of endpoints) {
      const bucket = perEndpoint[ep.key];
      const st = computeStats(bucket.latencies, bucket.ok + bucket.err, bucket.ok, bucket.err, totalDurationSec);
      st.passP95Under300ms = st.p95Ms < 300 && st.errorCount === 0;
      if (!st.passP95Under300ms) allP95Pass = false;
      breakdown[ep.key] = st;
    }
    const aggregate = computeStats(allLatencies, allOk + allErr, allOk, allErr, totalDurationSec);
    aggregate.pass = allP95Pass && aggregate.p95Ms < 300 && aggregate.errorCount === 0;
    aggregate.durationSec = Number(totalDurationSec.toFixed(2));

    report.scenarios.scenario1ReadLoad = { aggregate, breakdown };
  }

  // =========================================================================
  // Provision 20 QA Race Customer Accounts (qa.race.01@pumve.id .. .20)
  // =========================================================================
  const accounts = [];
  for (let batchStart = 1; batchStart <= 20; batchStart += 5) {
    const chunk = await Promise.all(
      Array.from({ length: 5 }, async (_, idx) => {
        const num = String(batchStart + idx).padStart(2, "0");
        const email = `qa.race.${num}@pumve.id`;
        let authRes = await reqJson("POST", "/auth/register", {
          body: { fullName: `QA Race ${num}`, email, phone: `0812999000${num}`, password: "password123" },
        });
        if (authRes.status === 409) {
          authRes = await reqJson("POST", "/auth/login", {
            body: { email, password: "password123" },
          });
        }
        const token = authRes.json.data.token;
        const userId = authRes.json.data.user.id;
        let addrs = await reqJson("GET", "/me/addresses", { token });
        let addressId = addrs.json?.data?.[0]?.id;
        if (!addressId) {
          const addrRes = await reqJson("POST", "/me/addresses", {
            token,
            body: {
              recipientName: `QA Race ${num}`,
              phone: `0812999000${num}`,
              provinceName: "DKI Jakarta",
              cityName: "Jakarta Selatan",
              districtName: "Kebayoran Baru",
              postalCode: "12110",
              biteshipAreaId: "IDNP6DKI12110",
              addressDetail: `Jl. Senopati No. ${num}, Kebayoran Baru`,
              isPrimary: true,
            },
          });
          addressId = addrRes.json.data.id;
        }
        return { email, userId, token, addressId };
      })
    );
    accounts.push(...chunk);
  }

  // =========================================================================
  // SCENARIO 2: First-Drop 50% Quota Race (20 VUs -> 3 Quota Slots)
  // =========================================================================
  {
    sqlExec(`
      TRUNCATE payment_logs, order_items, orders, cart_items RESTART IDENTITY CASCADE;
      UPDATE drop_campaigns SET remaining_quota = 3 WHERE slug = 'chapter-01-obscura';
      UPDATE product_variants SET stock_qty = 30 WHERE id = '${dropVar.id}';
    `);
    await Promise.all(
      accounts.map((a) =>
        reqJson("POST", "/cart/items", {
          token: a.token,
          body: { productVariantId: dropVar.id, quantity: 1 },
        })
      )
    );

    const t0 = performance.now();
    const responses = await Promise.all(
      accounts.map((a, idx) =>
        reqJson("POST", "/orders", {
          token: a.token,
          headers: { "Idempotency-Key": `q2-drop-race-${Date.now()}-${idx}` },
          body: {
            addressId: a.addressId,
            courierCompany: "jne",
            courierService: "reg",
            continueNormalPrice: false,
          },
        })
      )
    );
    const ms = Math.round(performance.now() - t0);
    const statuses = countByStatus(responses);
    const created = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    const dbRemainingQuota = Number(sqlScalar(`SELECT remaining_quota FROM drop_campaigns WHERE slug = 'chapter-01-obscura';`));
    const dbDropOrders = Number(sqlScalar(`SELECT COUNT(*) FROM orders WHERE drop_campaign_id IS NOT NULL AND status != 'CANCELLED';`));
    const dbStockAfter = Number(sqlScalar(`SELECT stock_qty FROM product_variants WHERE id = '${dropVar.id}';`));

    const pass =
      created.length === 3 &&
      created.every((r) => r.json?.data?.promoApplied === true && r.json?.data?.discountAmount > 0) &&
      conflicts.length === 17 &&
      conflicts.every(
        (r) =>
          r.json?.data?.errorCode === "DROP_QUOTA_EXHAUSTED" &&
          r.json?.data?.canContinueNormalPrice === true
      ) &&
      (statuses[500] || 0) === 0 &&
      dbRemainingQuota === 0 &&
      dbDropOrders === 3 &&
      dbStockAfter === 27;

    report.scenarios.scenario2FirstDropQuotaRace = {
      pass,
      durationMs: ms,
      httpStatuses: statuses,
      promoAppliedSuccessCount: created.filter((r) => r.json?.data?.promoApplied).length,
      quotaExhausted409Count: conflicts.length,
      dbRemainingQuota,
      dbDropOrders,
      dbStockBefore: 30,
      dbStockAfter,
    };
  }

  // =========================================================================
  // SCENARIO 3: Single-User Multi-Key Promo Abuse Race (5 Parallel Reqs, 1 User)
  // =========================================================================
  {
    sqlExec(`
      TRUNCATE payment_logs, order_items, orders, cart_items RESTART IDENTITY CASCADE;
      UPDATE drop_campaigns SET remaining_quota = 3 WHERE slug = 'chapter-01-obscura';
      UPDATE product_variants SET stock_qty = 30 WHERE id = '${dropVar.id}';
    `);
    const u1 = accounts[0];
    await reqJson("POST", "/cart/items", {
      token: u1.token,
      body: { productVariantId: dropVar.id, quantity: 1 },
    });

    const t0 = performance.now();
    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        reqJson("POST", "/orders", {
          token: u1.token,
          headers: { "Idempotency-Key": `q2-single-user-${Date.now()}-${idx}` },
          body: {
            addressId: u1.addressId,
            courierCompany: "jne",
            courierService: "reg",
            continueNormalPrice: false,
          },
        })
      )
    );
    const ms = Math.round(performance.now() - t0);
    const statuses = countByStatus(responses);
    const createdCount = responses.filter((r) => r.status === 201).length;
    const serverErrCount = responses.filter((r) => r.status >= 500).length;
    const dbUserDropOrders = Number(
      sqlScalar(
        `SELECT COUNT(*) FROM orders WHERE user_id = '${u1.userId}' AND drop_campaign_id IS NOT NULL AND status != 'CANCELLED';`
      )
    );
    const dbRemainingQuota = Number(sqlScalar(`SELECT remaining_quota FROM drop_campaigns WHERE slug = 'chapter-01-obscura';`));

    const pass = createdCount <= 1 && createdCount === 1 && serverErrCount === 0 && dbUserDropOrders === 1 && dbRemainingQuota === 2;
    report.scenarios.scenario3SingleUserAbuseRace = {
      pass,
      durationMs: ms,
      httpStatuses: statuses,
      createdCount,
      serverErrCount,
      dbUserDropOrders,
      dbRemainingQuota,
      errorSamples: responses.filter((r) => r.status !== 201).map((r) => ({ status: r.status, body: r.text.slice(0, 140) })),
    };
  }

  // =========================================================================
  // SCENARIO 4: Last-Stock Anti-Overselling Race (20 VUs -> 5 Stock)
  // =========================================================================
  {
    sqlExec(`
      TRUNCATE payment_logs, order_items, orders, cart_items RESTART IDENTITY CASCADE;
      UPDATE product_variants SET stock_qty = 5 WHERE id = '${cargoVar.id}';
    `);
    await Promise.all(
      accounts.map((a) =>
        reqJson("POST", "/cart/items", {
          token: a.token,
          body: { productVariantId: cargoVar.id, quantity: 1 },
        })
      )
    );

    const t0 = performance.now();
    const responses = await Promise.all(
      accounts.map((a, idx) =>
        reqJson("POST", "/orders", {
          token: a.token,
          headers: { "Idempotency-Key": `q2-last-stock-${Date.now()}-${idx}` },
          body: {
            addressId: a.addressId,
            courierCompany: "jne",
            courierService: "reg",
            continueNormalPrice: true,
          },
        })
      )
    );
    const ms = Math.round(performance.now() - t0);
    const statuses = countByStatus(responses);
    const dbStockAfter = Number(sqlScalar(`SELECT stock_qty FROM product_variants WHERE id = '${cargoVar.id}';`));
    const dbSoldSum = Number(
      sqlScalar(`
        SELECT COALESCE(SUM(oi.quantity), 0)
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.product_variant_id = '${cargoVar.id}' AND o.status != 'CANCELLED';
      `)
    );

    const pass =
      (statuses[201] || 0) === 5 &&
      (statuses[409] || 0) === 15 &&
      (statuses[500] || 0) === 0 &&
      dbStockAfter === 0 &&
      dbSoldSum === 5;

    report.scenarios.scenario4LastStockOversellRace = {
      pass,
      durationMs: ms,
      httpStatuses: statuses,
      dbStockBefore: 5,
      dbStockAfter,
      dbSoldSum,
    };
  }

  // =========================================================================
  // SCENARIO 5: Idempotency Double-Submit (5A) & Concurrent Self-Cancel (5B)
  // =========================================================================
  {
    sqlExec(`
      TRUNCATE payment_logs, order_items, orders, cart_items RESTART IDENTITY CASCADE;
      UPDATE drop_campaigns SET remaining_quota = 3 WHERE slug = 'chapter-01-obscura';
      UPDATE product_variants SET stock_qty = 18 WHERE id = '${dropVar.id}';
    `);
    const u1 = accounts[0];
    await reqJson("POST", "/cart/items", {
      token: u1.token,
      body: { productVariantId: dropVar.id, quantity: 1 },
    });

    const fixedKey = `q2-idem-10x-${Date.now()}`;
    const t0a = performance.now();
    const submitResponses = await Promise.all(
      Array.from({ length: 10 }, () =>
        reqJson("POST", "/orders", {
          token: u1.token,
          headers: { "Idempotency-Key": fixedKey },
          body: {
            addressId: u1.addressId,
            courierCompany: "jne",
            courierService: "reg",
            continueNormalPrice: false,
          },
        })
      )
    );
    const ms5a = Math.round(performance.now() - t0a);
    const submitStatuses = countByStatus(submitResponses);
    const dbOrderCount = Number(sqlScalar(`SELECT COUNT(*) FROM orders WHERE idempotency_key = '${fixedKey}';`));
    const orderCode5a = sqlScalar(`SELECT order_code FROM orders WHERE idempotency_key = '${fixedKey}' LIMIT 1;`);
    const stockAfter5a = Number(sqlScalar(`SELECT stock_qty FROM product_variants WHERE id = '${dropVar.id}';`));
    const quotaAfter5a = Number(sqlScalar(`SELECT remaining_quota FROM drop_campaigns WHERE slug = 'chapter-01-obscura';`));

    const pass5a =
      dbOrderCount === 1 &&
      Boolean(orderCode5a) &&
      (submitStatuses[500] || 0) === 0 &&
      stockAfter5a === 17 &&
      quotaAfter5a === 2;

    // 5B: 8 parallel concurrent self-cancel requests on orderCode5a
    const t0b = performance.now();
    const cancelResponses = await Promise.all(
      Array.from({ length: 8 }, () =>
        reqJson("POST", `/orders/${encodeURIComponent(orderCode5a)}/cancel`, {
          token: u1.token,
        })
      )
    );
    const ms5b = Math.round(performance.now() - t0b);
    const cancelStatuses = countByStatus(cancelResponses);
    const stockAfter5b = Number(sqlScalar(`SELECT stock_qty FROM product_variants WHERE id = '${dropVar.id}';`));
    const quotaAfter5b = Number(sqlScalar(`SELECT remaining_quota FROM drop_campaigns WHERE slug = 'chapter-01-obscura';`));
    const orderStatusAfter5b = sqlScalar(`SELECT status FROM orders WHERE order_code = '${orderCode5a}';`);

    const pass5b =
      (cancelStatuses[200] || 0) === 1 &&
      (cancelStatuses[409] || 0) === 7 &&
      (cancelStatuses[500] || 0) === 0 &&
      orderStatusAfter5b === "CANCELLED" &&
      stockAfter5b === 18 &&
      quotaAfter5b === 3;

    report.scenarios.scenario5IdempotencyAndCancelRace = {
      pass: pass5a && pass5b,
      sub5aDoubleSubmit: {
        pass: pass5a,
        durationMs: ms5a,
        httpStatuses: submitStatuses,
        dbOrderCount,
        orderCode: orderCode5a,
        stockAfter5a,
        quotaAfter5a,
      },
      sub5bConcurrentCancel: {
        pass: pass5b,
        durationMs: ms5b,
        httpStatuses: cancelStatuses,
        orderStatusAfter5b,
        stockAfter5b,
        quotaAfter5b,
      },
    };
  }

  // =========================================================================
  // SCENARIO 6: Concurrent Guest Cart Sync Capping (5 Parallel Syncs, Stock=4)
  // =========================================================================
  {
    sqlExec(`
      TRUNCATE cart_items RESTART IDENTITY CASCADE;
      UPDATE product_variants SET stock_qty = 4 WHERE id = '${cargoVar.id}';
    `);
    const u2 = accounts[1];
    const t0 = performance.now();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        reqJson("POST", "/cart/sync", {
          token: u2.token,
          body: {
            items: [{ productId: cargoProdRes.json.data.id, productVariantId: cargoVar.id, quantity: 20 }],
          },
        })
      )
    );
    const ms = Math.round(performance.now() - t0);
    const statuses = countByStatus(responses);
    const dbCartQty = Number(
      sqlScalar(`
        SELECT COALESCE(SUM(ci.quantity), 0)
        FROM cart_items ci
        JOIN carts c ON c.id = ci.cart_id
        WHERE c.user_id = '${u2.userId}' AND ci.product_variant_id = '${cargoVar.id}';
      `)
    );
    const pass = (statuses[500] || 0) === 0 && responses.every((r) => r.status === 200) && dbCartQty > 0 && dbCartQty <= 4;

    report.scenarios.scenario6ConcurrentCartSyncCap = {
      pass,
      durationMs: ms,
      httpStatuses: statuses,
      dbCartQty,
      maxAllowedStock: 4,
    };
  }

  report.finishedAt = new Date().toISOString();
  writeFileSync("04-qa-testing/scripts/q2_results.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
