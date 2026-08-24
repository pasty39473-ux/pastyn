/** Client-safe formatters (metrics.ts pulls in fs via seed.ts — never import it from the UI). */
export function money(amount: number): string {
  return `৳${Math.round(amount).toLocaleString("en-US")}`;
}

export function moneyRange(lo: number, hi: number): string {
  return `${money(lo)} – ${money(hi)}`;
}
