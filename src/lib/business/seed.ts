import { promises as fs } from "fs";
import path from "path";
import type { BizDataset, Customer, Employee, Order, Product } from "./types";

/* ── Business Memory · seeded dataset ───────────────────────────────────
 * A deterministic, internally-consistent demo business ("Dhaka Trends").
 * Generated once with a fixed seed, persisted to .data/business/dataset.json
 * and reused everywhere (Pulse, Graph, Assistant). The data intentionally
 * contains a real story: revenue declining ~18%, returning-customer share
 * falling, a stockout on the #2 product, ad spend cuts, traffic drop and
 * 14 previous customers gone cold — so every insight is backed by records.
 * ──────────────────────────────────────────────────────────────────────── */

const FILE = path.join(process.cwd(), ".data", "business", "dataset.json");
export const SEED = 1337;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Ayesha", "Imran", "Nadia", "Tanvir", "Sadia", "Rafi", "Mehjabin", "Arif", "Farhana", "Shakib", "Nusrat", "Rahim", "Priya", "Sajid", "Lubna", "Hasan"];
const LAST = ["Rahman", "Hossain", "Islam", "Chowdhury", "Akter", "Karim", "Haque", "Mahmud", "Sultana", "Ahmed"];

const PRODUCT_DEFS: Array<[string, string, number, number, number, number, number]> = [
  // name, category, price, unitCost, inventoryQty, reorderPoint, demandIndex
  ["Wireless Earbuds Pro", "Electronics", 2750, 1750, 64, 25, 10],
  ["Aurora Leather Jacket", "Apparel", 4800, 2900, 3, 12, 8],
  ["Minimal Analog Watch", "Accessories", 3200, 1900, 41, 15, 7],
  ["Dhaka Nights Hoodie", "Apparel", 2350, 1300, 58, 20, 7],
  ["Linen Summer Shirt", "Apparel", 1900, 1050, 47, 18, 6],
  ["Yoga Mat Pro", "Fitness", 2100, 1200, 33, 12, 5],
  ["Leather Bifold Wallet", "Accessories", 1450, 800, 52, 20, 5],
  ["Silk Scarf", "Apparel", 1600, 900, 38, 15, 3.2],
  ["Scented Candle Set", "Home", 1150, 600, 44, 15, 4.5],
  ["Coffee Sampler Box", "Food", 950, 520, 61, 20, 4.2],
  ["Canvas Tote", "Accessories", 850, 430, 70, 25, 4],
  ["Desk Organizer", "Home", 1250, 700, 49, 18, 2.4],
];

const CHANNELS = ["Facebook Ads", "Google Ads", "Instagram", "Email", "Walk-in"];
const EMPLOYEES: Array<[string, string]> = [
  ["Rafiq Ahmed", "Senior Sales Executive"],
  ["Nusrat Jahan", "Sales Executive"],
  ["Tanvir Hasan", "Account Manager"],
  ["Mim Chowdhury", "Customer Success"],
  ["Arif Karim", "Marketing Lead"],
];

/** Monthly seasonality/decline factors: growth Jan–Apr, slide May→Aug. */
const MONTH_FACTORS = [0.86, 0.95, 1.03, 1.09, 1.04, 0.92, 0.85, 0.82];

function monthIds(): string[] {
  const now = new Date();
  const out: string[] = [];
  for (let i = 7; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

function buildDataset(): BizDataset {
  const rnd = mulberry32(SEED);
  const months = monthIds();
  const today = new Date().toISOString();
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];

  const products: Product[] = PRODUCT_DEFS.map(([name, category, price, cost, qty, rop, demand], i) => ({
    id: `p${i + 1}`,
    name,
    category,
    price,
    unitCost: cost,
    inventoryQty: qty,
    reorderPoint: rop,
    // The story: the Aurora Leather Jacket stocked out 8 days last month.
    stockoutDaysLastMonth: name === "Aurora Leather Jacket" ? 8 : 0,
    demandIndex: demand,
  }));

  const employees: Employee[] = EMPLOYEES.map(([name, role], i) => ({
    id: `e${i + 1}`,
    name,
    role,
  }));

  /* Customers — 84 total. Exactly 14 go cold (>90 days uncontacted),
   * another ~33 sit in the 60–90 day warm zone. */
  const customers: Customer[] = [];
  let coldLeft = 14;
  let warmLeft = 33;
  const segments: Array<Customer["segment"]> = [
    ...Array(8).fill("vip"),
    ...Array(22).fill("loyal"),
    ...Array(30).fill("returning"),
    ...Array(24).fill("new"),
  ] as Customer["segment"][];
  for (let i = 0; i < 84; i++) {
    const segment = segments[i];
    let daysSinceContact: number;
    if (coldLeft > 0 && (segment === "vip" || segment === "returning" || segment === "loyal")) {
      daysSinceContact = 95 + Math.floor(rnd() * 75);
      coldLeft--;
    } else if (warmLeft > 0 && rnd() < 0.45) {
      daysSinceContact = 62 + Math.floor(rnd() * 28);
      warmLeft--;
    } else {
      daysSinceContact = 2 + Math.floor(rnd() * 50);
    }
    const d = new Date(Date.now() - daysSinceContact * 86400000);
    customers.push({
      id: `c${i + 1}`,
      name: `${pick(FIRST)} ${pick(LAST)}`,
      segment,
      joinedAt: new Date(Date.now() - (60 + Math.floor(rnd() * 900)) * 86400000).toISOString(),
      assignedEmployeeId: employees[i % employees.length].id,
      preferredChannel: pick(CHANNELS),
      lastContactedAt: d.toISOString(),
    });
  }

  /* Marketing spend — cut hard in the last three months (~-13%). */
  const totalAdSpend = [42000, 45000, 48000, 50000, 47000, 44000, 41500, 40000];
  const marketingSpend = months.map((_, m) =>
    CHANNELS.slice(0, 4).map((channel) => ({
      monthIndex: m,
      channel,
      spend: Math.round(totalAdSpend[m] * [0.42, 0.28, 0.2, 0.1][CHANNELS.indexOf(channel)] * (0.9 + rnd() * 0.2)),
    }))
  ).flat();

  /* Site traffic tracks ad spend with organic noise → recent ↓~19-24%. */
  const siteTraffic = [12400, 13100, 14000, 14600, 13300, 11500, 10600, 11100];

  /* Orders — weighted sampling honoring decline curve + stockout gap. */
  const orders: Order[] = [];
  let oid = 1;
  months.forEach((_, m) => {
    const count = Math.round(46 * MONTH_FACTORS[m]);
    for (let k = 0; k < count; k++) {
      const customer = customers[Math.floor(rnd() * customers.length)];
      // Weighted product pick; Aurora unavailable during its stockout window.
      const effWeight = (w: number) => {
        const p = products[w];
        let weight = p.demandIndex;
        if (p.stockoutDaysLastMonth > 0 && m >= 6) weight *= m === 6 ? 0.05 : 0.55;
        return weight;
      };
      const totalW = products.reduce((s, _, w) => s + effWeight(w), 0);
      let idx = products.length - 1;
      let r = rnd() * totalW;
      for (let w = 0; w < products.length; w++) {
        r -= effWeight(w);
        if (r <= 0) {
          idx = w;
          break;
        }
      }
      const product = products[idx];
      const qty = rnd() < 0.78 ? 1 : 2;
      orders.push({
        id: `o${oid++}`,
        customerId: customer.id,
        productId: product.id,
        qty,
        revenue: product.price * qty,
        monthIndex: m,
        channel: customer.preferredChannel,
      });
    }
  });

  return {
    profile: {
      name: "Dhaka Trends",
      industry: "Retail & E-commerce (lifestyle)",
      location: "Dhaka, Bangladesh",
      currency: "BDT",
      foundedYear: 2021,
      goals: ["Increase sales", "Improve customer retention", "Grow returning-customer share"],
    },
    months,
    today,
    products,
    customers,
    employees,
    orders,
    marketingSpend,
    siteTraffic,
    expenses: { rent: 85000, salaries: 260000, logistics: 38000, tools: 22000 },
  };
}

/* ── Persistence: load-or-create singleton ────────────────────────────── */

let cached: BizDataset | null = null;

export async function getDataset(forceReload = false): Promise<BizDataset> {
  if (cached && !forceReload) return cached;
  try {
    const raw = await fs.readFile(FILE, "utf8");
    cached = JSON.parse(raw) as BizDataset;
    return cached;
  } catch {
    const fresh = buildDataset();
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(fresh), "utf8");
    cached = fresh;
    return fresh;
  }
}

/** Attach computed per-customer stats (used by memory views + detectors). */
export function enrichCustomers(ds: BizDataset): Map<string, { ordersCount: number; totalSpent: number }> {
  const map = new Map<string, { ordersCount: number; totalSpent: number }>();
  for (const o of ds.orders) {
    const cur = map.get(o.customerId) ?? { ordersCount: 0, totalSpent: 0 };
    cur.ordersCount += 1;
    cur.totalSpent += o.revenue;
    map.set(o.customerId, cur);
  }
  return map;
}
