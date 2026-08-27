/**
 * build-sql-data.js — Standalone script to build sql-dataset.json from KORE_ERP_CORBEL.
 *
 * Usage:
 *   node scripts/build-sql-data.js          (default: 8 months)
 *   node scripts/build-sql-data.js 12       (custom: 12 months)
 *
 * Must be run from a normal terminal (not from Next.js worker thread).
 * Generates .data/business/sql-dataset.json consumed by the live site.
 */
const { spawnSync } = require("child_process");
const { writeFileSync, readFileSync, mkdirSync, unlinkSync } = require("fs");
const { join } = require("path");

const SQLCMD = "C:\\Program Files\\Microsoft SQL Server\\Client SDK\\ODBC\\170\\Tools\\Binn\\SQLCMD.EXE";
const SERVER = process.env.SQL_SERVER || "(local)";
const DATABASE = process.env.SQL_DATABASE || "KORE_ERP_CORBEL";
const MONTHS_BACK = parseInt(process.argv[2]) || 8;
const DATA_DIR = join(__dirname, "..", ".data", "business");
const COMMITTED_DIR = join(__dirname, "..", "data");
const OUT_FILE = join(DATA_DIR, "sql-dataset.json");
const COMMITTED_FILE = join(COMMITTED_DIR, "sql-dataset.json");
const SQL_FILE = join(DATA_DIR, "_build_query.sql");

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(COMMITTED_DIR, { recursive: true });

function querySql(sql) {
  writeFileSync(SQL_FILE, sql, "utf8");
  const t0 = Date.now();
  try {
    const r = spawnSync(SQLCMD, [
      "-S", SERVER, "-d", DATABASE, "-s", "\t", "-W", "-i", SQL_FILE,
    ], { encoding: "utf8", timeout: 600000, maxBuffer: 50 * 1024 * 1024, stdio: "pipe" });
    if (r.error) throw r.error;
    if (r.status !== 0) throw new Error(`sqlcmd exited ${r.status}: ${(r.stderr || "").slice(0, 200)}`);
    console.log(`      (query took ${Date.now() - t0}ms)`);
    return parseTsv(r.stdout || "");
  } finally {
    try { unlinkSync(SQL_FILE); } catch {}
  }
}

function parseTsv(raw) {
  const lines = raw.split(/\r?\n/).filter(l => {
    const t = l.trim();
    return t && !t.startsWith("-") && !t.match(/^\(\d+ rows? affected\)$/);
  });
  if (lines.length < 2) return [];
  const headers = lines[0].split("\t").map(h => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const values = line.split("\t").map(v => v.trim());
    const row = {};
    for (let j = 0; j < headers.length; j++) {
      const val = values[j] ?? "";
      if (val === "") { row[headers[j]] = null; } else {
        const n = Number(val.replace(/,/g, ""));
        row[headers[j]] = !isNaN(n) && val !== "" ? n : val;
      }
    }
    rows.push(row);
  }
  return rows;
}

function num(v) { return v == null ? 0 : typeof v === "number" ? v : Number(String(v).replace(/,/g, "")) || 0; }
function str(v) { return v == null ? "" : String(v).trim(); }

function main() {
  console.log(`Building SQL dataset from ${DATABASE} (${MONTHS_BACK} months)...\n`);

  const monthsRows = querySql(`
    SELECT DISTINCT FORMAT(SalesInvoiceDate, 'yyyy-MM') AS month
    FROM SalesInvoice
    WHERE SalesInvoiceDate >= DATEADD(MONTH, -${MONTHS_BACK}, GETDATE())
    ORDER BY month
  `);
  const months = monthsRows.map(r => str(r.month));
  if (months.length === 0) throw new Error("No sales data found");
  const monthIndexMap = new Map(months.map((m, i) => [m, i]));
  console.log(`  Months: ${months.join(", ")} (${months.length})`);

  // Item names/prices/costs come from ChartOfInv (finished-goods master),
  // keyed by ItemID — the same IDs SalesInvoiceLineItem references.
  const chartRows = querySql(`
    SELECT ci.Id, ci.Name, ci.RetailPrice, ci.StandardCost
    FROM ChartOfInv ci
    WHERE ci.Id IN (
      SELECT DISTINCT ItemID FROM SalesInvoiceLineItem sil
      JOIN SalesInvoice si ON si.SalesInvoiceNo = sil.SalesInvoiceNo
      WHERE si.SalesInvoiceDate >= DATEADD(MONTH, -${MONTHS_BACK}, GETDATE())
    )
  `);
  const chartMap = new Map();
  for (const r of chartRows) {
    chartMap.set(num(r.Id), {
      name: str(r.Name),
      retail: num(r.RetailPrice),
      cost: num(r.StandardCost),
    });
  }
  console.log(`  ChartOfInv items: ${chartRows.length}`);

  const productRows = querySql(`
    SELECT TOP 50 sil.ItemID,
      SUM(sil.ItemValue) AS totalRevenue,
      SUM(sil.ItemQty) AS totalUnits,
      COUNT(DISTINCT sil.SalesInvoiceNo) AS orderCount
    FROM SalesInvoiceLineItem sil
    JOIN SalesInvoice si ON si.SalesInvoiceNo = sil.SalesInvoiceNo
    WHERE si.SalesInvoiceDate >= DATEADD(MONTH, -${MONTHS_BACK}, GETDATE())
    GROUP BY sil.ItemID ORDER BY totalRevenue DESC
  `);
  const products = productRows.map(r => {
    const itemId = num(r.ItemID);
    const totalRevenue = num(r.totalRevenue);
    const totalUnits = num(r.totalUnits);
    const orderCount = num(r.orderCount);
    const chart = chartMap.get(itemId);
    const avgPrice = totalUnits > 0 ? Math.round(totalRevenue / totalUnits) : 0;
    const retail = chart?.retail || avgPrice || 0;
    const cost = chart?.cost
      ? chart.cost
      : Math.round(retail * 0.65);
    return {
      id: `item_${itemId}`,
      name: chart?.name || `Item ${itemId}`,
      category: "Crop Protection",
      price: retail || avgPrice,
      unitCost: cost,
      inventoryQty: Math.round(totalUnits / Math.max(1, months.length) * 1.2),
      reorderPoint: Math.round(totalUnits / Math.max(1, months.length) * 0.3),
      stockoutDaysLastMonth: 0,
      demandIndex: Math.round((orderCount / Math.max(1, months.length)) * 10) / 10,
    };
  });
  console.log(`  Products: ${products.length}`);

  const empRows = querySql(`
    SELECT TOP 30 e.Id, e.Name, ISNULL(d.Name, 'Employee') AS Designation
    FROM Employee e LEFT JOIN Designation d ON d.ID = e.Designation
    WHERE e.Status = 'Active' ORDER BY e.Salary DESC
  `);
  const employees = empRows.map(r => ({
    id: `emp_${r.Id}`, name: str(r.Name), role: str(r.Designation) || "Employee",
  }));
  console.log(`  Employees: ${employees.length}`);

  const customerRows = querySql(`
    SELECT TOP 200 c.Id, c.CustomerName, c.TerritoryID, c.DepotId,
      ISNULL(c.PaymentType, 'COD') AS PaymentType,
      ISNULL(c.DealerCategory, 'A') AS DealerCategory,
      COUNT(si.SalesInvoiceNo) AS orderCount,
      SUM(sil.ItemValue) AS totalSpend,
      MAX(si.SalesInvoiceDate) AS lastOrderDate,
      MIN(si.SalesInvoiceDate) AS firstOrderDate
    FROM Customer c
    INNER JOIN SalesInvoice si ON si.DealerID = c.Id
    LEFT JOIN SalesInvoiceLineItem sil ON sil.SalesInvoiceNo = si.SalesInvoiceNo
    WHERE si.SalesInvoiceDate >= DATEADD(MONTH, -${MONTHS_BACK}, GETDATE())
    GROUP BY c.Id, c.CustomerName, c.TerritoryID, c.DepotId, c.PaymentType, c.DealerCategory
    ORDER BY totalSpend DESC
  `);
  const now = Date.now();
  const dayMs = 86400000;
  const customers = customerRows.map(r => {
    const orderCount = num(r.orderCount);
    const lastOrder = r.lastOrderDate ? new Date(str(r.lastOrderDate)) : new Date(0);
    const firstOrder = r.firstOrderDate ? new Date(str(r.firstOrderDate)) : new Date(now);
    const daysSinceContact = Math.floor((now - lastOrder.getTime()) / dayMs);
    let segment = "new";
    if (orderCount >= 50) segment = "vip";
    else if (orderCount >= 20) segment = "loyal";
    else if (orderCount >= 5) segment = "returning";
    if (daysSinceContact >= 90 && orderCount > 3) segment = "loyal";
    return {
      id: `cust_${r.Id}`, name: str(r.CustomerName), segment,
      joinedAt: firstOrder.toISOString(),
      assignedEmployeeId: employees[0]?.id || "emp_1",
      preferredChannel: str(r.PaymentType) || "COD",
      lastContactedAt: lastOrder.toISOString(),
    };
  });
  console.log(`  Customers: ${customers.length}`);

const orderRows = querySql(`
    SELECT * FROM (
      SELECT sil.SalesInvoiceNo, sil.ItemID, sil.ItemQty, sil.ItemValue,
        si.DealerID, FORMAT(si.SalesInvoiceDate, 'yyyy-MM') AS SalesInvoiceDate,
        si.TerritoryID, ISNULL(si.SOType, 'Pest') AS SOType,
        ROW_NUMBER() OVER (
          PARTITION BY FORMAT(si.SalesInvoiceDate, 'yyyy-MM')
          ORDER BY si.SalesInvoiceNo
        ) AS rn
      FROM SalesInvoiceLineItem sil
      JOIN SalesInvoice si ON si.SalesInvoiceNo = sil.SalesInvoiceNo
      WHERE si.SalesInvoiceDate >= DATEADD(MONTH, -8, GETDATE())
    ) t
    WHERE t.rn <= 550
    ORDER BY t.SalesInvoiceDate
  `);
  const orders = [];
  for (const r of orderRows) {
    const mi = monthIndexMap.get(str(r.SalesInvoiceDate));
    if (mi === undefined) continue;
    orders.push({
      id: `inv_${r.SalesInvoiceNo}_${r.ItemID}`,
      customerId: `cust_${r.DealerID}`, productId: `item_${r.ItemID}`,
      qty: num(r.ItemQty), revenue: num(r.ItemValue),
      monthIndex: mi, channel: str(r.SOType) || "Pest",
    });
  }
  console.log(`  Orders: ${orders.length}`);

  const revRows = querySql(`
    SELECT FORMAT(si.SalesInvoiceDate, 'yyyy-MM') AS month,
      SUM(sil.ItemValue) AS revenue,
      COUNT(DISTINCT sil.SalesInvoiceNo) AS orderCount
    FROM SalesInvoiceLineItem sil
    JOIN SalesInvoice si ON si.SalesInvoiceNo = sil.SalesInvoiceNo
    WHERE si.SalesInvoiceDate >= DATEADD(MONTH, -${MONTHS_BACK}, GETDATE())
    GROUP BY FORMAT(si.SalesInvoiceDate, 'yyyy-MM') ORDER BY month
  `);
  const monthlyRevenue = Array(months.length).fill(0);
  const monthlyOrders = Array(months.length).fill(0);
  for (const r of revRows) {
    const mi = monthIndexMap.get(str(r.month));
    if (mi !== undefined) {
      monthlyRevenue[mi] = num(r.revenue);
      monthlyOrders[mi] = num(r.orderCount);
    }
  }

  const siteTraffic = monthlyRevenue.map((_, m) => Math.round((monthlyOrders[m] / 30) * 15));
  const marketingSpend = months.map((_, i) => ({
    monthIndex: i, channel: "Direct Sales",
    spend: Math.round(monthlyRevenue[i] * 0.08),
  }));
  const avgRev = monthlyRevenue.reduce((s, x) => s + x, 0) / Math.max(1, months.length);
  const expenses = {
    rent: Math.round(avgRev * 0.02), salaries: Math.round(avgRev * 0.12),
    logistics: Math.round(avgRev * 0.04), tools: Math.round(avgRev * 0.01),
  };

  const dataset = {
    profile: {
      name: "Corbel International Ltd",
      industry: "Agrochemical manufacturer (crop protection: insecticides, fungicides, fertilizers)",
      location: "Manikgonj, Dhaka, Bangladesh",
      currency: "BDT", foundedYear: 2005,
      goals: [
        "Increase sales across all 9 depots",
        "Improve customer retention and reduce churn",
        "Optimize inventory and reduce stockout losses",
        "Grow top-depot revenue (Rajshahi, Jessore)",
      ],
    },
    months, today: new Date().toISOString(),
    products, customers, employees, orders,
    marketingSpend, siteTraffic, expenses,
  };

  writeFileSync(OUT_FILE, JSON.stringify(dataset, null, 2), "utf8");
  writeFileSync(COMMITTED_FILE, JSON.stringify(dataset, null, 2), "utf8");

  console.log(`\nDone! Saved to ${OUT_FILE}`);
  console.log(`Committed to ${COMMITTED_FILE} (checked into repo → shipped to Render)`);
  console.log(`  Company:  ${dataset.profile.name}`);
  console.log(`  Months:   ${months.length} (${months[0]} to ${months[months.length - 1]})`);
  console.log(`  Products: ${products.length}`);
  console.log(`  Customers: ${customers.length}`);
  console.log(`  Employees: ${employees.length}`);
  console.log(`  Orders:   ${orders.length}`);
  console.log(`  YTD Rev:  ৳${monthlyRevenue.reduce((s, x) => s + x, 0).toLocaleString()}`);
}

main();
