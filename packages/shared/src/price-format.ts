// Display-only price formatting. Internal prices stay at full precision so
// PnL/TP detection is untouched; captions, cards and reports stay readable.
// Rules: >= 1 shows at most 2 decimals; < 1 keeps up to 3 significant digits
// (PEPE must not collapse to 0.00). Trailing zeros are dropped.

const MAX_DECIMALS = 12;

function decimalPlaces(value: number): number {
  const fixed = Math.abs(value).toFixed(MAX_DECIMALS);
  const dot = fixed.indexOf(".");
  if (dot === -1) return 0;
  return fixed.slice(dot + 1).replace(/0+$/, "").length;
}

/** Decimal places used to display `reference` (also drives card price digits). */
export function displayPriceDigits(reference: number): number {
  if (!Number.isFinite(reference) || reference === 0) return 0;
  const abs = Math.abs(reference);
  if (abs >= 1) return Math.min(decimalPlaces(reference), 2);
  const magnitude = Math.floor(Math.log10(abs));
  const significant = Math.max(2, 2 - magnitude);
  return Math.min(decimalPlaces(reference), significant, MAX_DECIMALS);
}

/** Compact price string for user-facing text; empty when not finite. */
export function formatDisplayPrice(value: number): string {
  if (!Number.isFinite(value)) return "";
  const fixed = value.toFixed(displayPriceDigits(value));
  return fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
}
