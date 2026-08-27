/* ── Business domain types ──────────────────────────────────────────────
 * Business Memory + Context Graph + Pulse insights.
 * ──────────────────────────────────────────────────────────────────────── */

export interface BizProfile {
  name: string;
  industry: string;
  location: string;
  currency: "BDT";
  foundedYear: number;
  goals: string[];
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  unitCost: number;
  inventoryQty: number;
  reorderPoint: number;
  stockoutDaysLastMonth: number;
  demandIndex: number; // relative popularity weight
}

export type Segment = "vip" | "loyal" | "returning" | "new";

export interface Customer {
  id: string;
  name: string;
  segment: Segment;
  joinedAt: string;
  assignedEmployeeId: string;
  preferredChannel: string;
  lastContactedAt: string;
  lastOrderId?: string;
}

export interface Employee {
  id: string;
  name: string;
  role: string;
}

export interface Order {
  id: string;
  customerId: string;
  productId: string;
  qty: number;
  revenue: number;
  monthIndex: number; // index into dataset.months
  channel: string;
}

export interface MarketingMonth {
  monthIndex: number;
  channel: string;
  spend: number;
}

export interface BizDataset {
  profile: BizProfile;
  months: string[];
  today: string;
  products: Product[];
  customers: Customer[];
  employees: Employee[];
  orders: Order[];
  marketingSpend: MarketingMonth[];
  siteTraffic: number[];
  expenses: { rent: number; salaries: number; logistics: number; tools: number };
}

/* ── Metrics ──────────────────────────────────────────────────────────── */

export interface CustomerValue extends Customer {
  ordersCount: number;
  totalSpent: number;
  avgOrderValue: number;
  daysSinceContact: number;
  estRecoveryValue: number;
}

export interface Metrics {
  monthlyRevenue: number[];
  monthlyOrders: number[];
  revenueChangePct: number | null; // last 3 months vs previous 3
  returningShareByMonth: number[]; // % of revenue from repeat customers
  returningShareDropPct: number | null;
  trafficChangePct: number | null;
  adSpendChangePct: number | null;
  inactive90: CustomerValue[]; // previous customers, no contact in 90+ days
  warm60: CustomerValue[]; // no contact in 60–90 days
  topProducts: { product: Product; revenue: number }[];
  topProfitProducts: {
    product: Product;
    revenue: number;
    grossProfit: number;
    marginPct: number;
    units: number;
  }[];
  poorProducts: { product: Product; trendPct: number }[];
  stockouts: { product: Product; estLostRevenue: number }[];
  avgOrderValue: number;
  ytdRevenue: number;
  churnRisk: CustomerValue[];
}

/* ── Insights / actions ───────────────────────────────────────────────── */

export type ActionKind =
  | "create_campaign"
  | "contact_customers"
  | "create_followup"
  | "generate_proposal"
  | "assign_employee"
  | "create_task"
  | "fix_inventory"
  | "view_affected_sales"
  | "restore_budget"
  | "view_graph";

export interface PulseActionDef {
  label: string;
  kind: ActionKind;
  payload?: Record<string, string | number>;
  primary?: boolean;
}

export interface CauseCheck {
  text: string;
  delta: string;
  direction: "down" | "up" | "flat" | "info";
}

export interface EvidenceLine {
  source: string;
  detail: string;
}

export interface PriorityItem {
  rank: number;
  title: string;
  impactLevel: "High" | "Medium" | "Low";
  impactLabel: string;
  action: PulseActionDef;
  insightId: string;
}

export interface WhyPack {
  insightId: string;
  summary: string;
  causes: CauseCheck[];
  confidence: "High" | "Medium" | "Low";
  evidence: EvidenceLine[];
  priorities: PriorityItem[];
  graphPath?: { from: string; via: string; to: string }[];
}

export interface Insight {
  id: string;
  kind: "opportunity" | "risk" | "trend";
  severity: "critical" | "high" | "medium" | "low";
  icon: string;
  title: string;
  headline: string;
  description: string;
  amountRange?: [number, number];
  metricLabel?: string;
  actions: PulseActionDef[];
  createdAt: string;
  entityIds: string[];
}

export interface ActionArtifact {
  id: string;
  kind: ActionKind;
  title: string;
  detail: string;
  insightId?: string;
  assignee?: string;
  createdAt: string;
  status: "open" | "done";
}
