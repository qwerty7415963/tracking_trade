// Binance symbol helpers. Canonical coins are upper-case base assets
// (BTC, ETH, PAXG, PEPE) so stored positions keep working across sources.

export const BINANCE_QUOTE = "USDT";

// Canonical commodity codes mapped to listed coins (Binance carries PAX Gold).
const ALIASES: Record<string, string> = {
  GOLD: "PAXG",
  XAU: "PAXG",
  SILVER: "XAG",
};

const BROKER_SUFFIX = /\.\w+$/;
const QUOTE_SUFFIX = /(USD|USDT|USDC)$/;

export function stripBrokerSuffix(raw: string): string {
  return raw.replace(BROKER_SUFFIX, "");
}

/** Candidate base assets for a signal instrument, most specific first. */
export function candidateBases(canonical: string): string[] {
  const upper = canonical.toUpperCase().trim();
  if (!upper) return [];
  const stripped = stripBrokerSuffix(upper);
  const base = stripped.replace(QUOTE_SUFFIX, "");
  const aliases = [ALIASES[upper], ALIASES[stripped], ALIASES[base]].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  return [...new Set([upper, stripped, base, ...aliases].filter((c) => c.length > 0))];
}

/** Decimal places implied by a Binance stepSize string ("0.00100000" -> 3). */
export function decimalsFromStep(step: string): number {
  const dot = step.indexOf(".");
  if (dot === -1) return 0;
  return step.slice(dot + 1).replace(/0+$/, "").length;
}
