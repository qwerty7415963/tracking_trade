// Binance public market-data adapter (futures primary, spot per coin).
// No API key needed. Coins resolve from the live exchangeInfo universe —
// never hardcoded. Futures quotes use markPrice; spot quotes use book mid.

import { BINANCE_QUOTE, candidateBases, decimalsFromStep } from "./binance-symbols";

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;
export type BinanceMarket = "futures" | "spot" | "auto";
export type BinanceMarketKind = "futures" | "spot";

export interface BinanceMarketDataOptions {
  futuresUrl?: string;
  spotUrl?: string;
  market?: BinanceMarket;
  fetchFn?: FetchFn;
  metaTtlMs?: number;
  timeoutMs?: number;
}

export interface BinanceAsset {
  /** Canonical coin (upper-case base asset). */
  coin: string;
  symbol: string;
  market: BinanceMarketKind;
  stepSize: number;
  szDecimals: number;
  /** Exchange minimum notional in USDT (0 when not published). */
  minNotional: number;
}

interface Universe {
  assets: Map<string, BinanceAsset>;
  bySymbol: { futures: Map<string, BinanceAsset>; spot: Map<string, BinanceAsset> };
}

interface BinanceSymbolInfo {
  symbol?: string;
  status?: string;
  baseAsset?: string;
  quoteAsset?: string;
  contractType?: string;
  isSpotTradingAllowed?: boolean;
  filters?: Array<Record<string, unknown>>;
}

interface BinanceExchangeInfo {
  symbols?: BinanceSymbolInfo[];
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function asArray(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value as Array<Record<string, unknown>>;
  if (value && typeof value === "object") return [value as Record<string, unknown>];
  return [];
}

function filterValue(
  filters: Array<Record<string, unknown>> | undefined,
  filterType: string,
  key: string,
): string | undefined {
  const filter = (filters ?? []).find((f) => f.filterType === filterType);
  const value = filter?.[key];
  return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
}

function parseSymbols(
  info: BinanceExchangeInfo,
  market: BinanceMarketKind,
): BinanceAsset[] {
  const out: BinanceAsset[] = [];
  for (const row of info.symbols ?? []) {
    if (!row || row.status !== "TRADING") continue;
    const symbol = row.symbol?.toUpperCase();
    const base = row.baseAsset?.toUpperCase();
    if (!symbol || !base) continue;
    if (row.quoteAsset?.toUpperCase() !== BINANCE_QUOTE) continue;
    if (market === "futures" && row.contractType !== "PERPETUAL") continue;
    if (market === "spot" && row.isSpotTradingAllowed === false) continue;
    const step =
      filterValue(row.filters, "LOT_SIZE", "stepSize") ??
      filterValue(row.filters, "MARKET_LOT_SIZE", "stepSize");
    const stepSize = Number(step);
    if (!Number.isFinite(stepSize) || stepSize <= 0) continue;
    const minNotional = Number(
      filterValue(row.filters, "MIN_NOTIONAL", "notional") ??
        filterValue(row.filters, "NOTIONAL", "minNotional"),
    );
    out.push({
      coin: base,
      symbol,
      market,
      stepSize,
      szDecimals: decimalsFromStep(String(step)),
      minNotional: Number.isFinite(minNotional) && minNotional > 0 ? minNotional : 0,
    });
  }
  return out;
}

export class BinanceMarketData {
  private readonly futuresUrl: string;
  private readonly spotUrl: string;
  private readonly market: BinanceMarket;
  private readonly fetchFn: FetchFn;
  private readonly metaTtlMs: number;
  private readonly timeoutMs: number;

  private cache: { at: number; universe: Universe } | null = null;
  private pending: Promise<Universe> | null = null;

  constructor(options: BinanceMarketDataOptions = {}) {
    this.futuresUrl = options.futuresUrl ?? "https://fapi.binance.com";
    this.spotUrl = options.spotUrl ?? "https://api.binance.com";
    this.market = options.market ?? "auto";
    this.fetchFn = options.fetchFn ?? fetch;
    this.metaTtlMs = options.metaTtlMs ?? 60 * 60 * 1000;
    this.timeoutMs = options.timeoutMs ?? 3000;
  }

  private async request<T>(
    baseUrl: string,
    path: string,
    params?: Record<string, string>,
  ): Promise<T> {
    const url = new URL(path, baseUrl);
    for (const [key, value] of Object.entries(params ?? {})) {
      url.searchParams.set(key, value);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    timer.unref?.();
    try {
      const res = await this.fetchFn(url.toString(), { signal: controller.signal });
      if (!res.ok) throw new Error(`BINANCE_HTTP_FAILED: ${res.status}`);
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchUniverse(): Promise<Universe> {
    const wantFutures = this.market !== "spot";
    const wantSpot = this.market !== "futures";
    const futures: BinanceAsset[] = [];
    const spot: BinanceAsset[] = [];
    let futuresError: string | null = null;
    let spotError: string | null = null;

    if (wantFutures) {
      try {
        const info = await this.request<BinanceExchangeInfo>(
          this.futuresUrl,
          "/fapi/v1/exchangeInfo",
        );
        futures.push(...parseSymbols(info, "futures"));
      } catch (err) {
        futuresError = errorMessage(err);
      }
    }
    if (wantSpot) {
      try {
        const info = await this.request<BinanceExchangeInfo>(
          this.spotUrl,
          "/api/v3/exchangeInfo",
        );
        spot.push(...parseSymbols(info, "spot"));
      } catch (err) {
        spotError = errorMessage(err);
      }
    }

    if (wantFutures && futures.length === 0) {
      throw new Error(futuresError ?? "BINANCE_META_FAILED: empty futures universe");
    }
    if (wantSpot && this.market === "spot" && spot.length === 0) {
      throw new Error(spotError ?? "BINANCE_META_FAILED: empty spot universe");
    }

    const assets = new Map<string, BinanceAsset>();
    const bySymbol = {
      futures: new Map<string, BinanceAsset>(),
      spot: new Map<string, BinanceAsset>(),
    };
    for (const asset of futures) {
      assets.set(asset.coin, asset);
      bySymbol.futures.set(asset.symbol, asset);
    }
    for (const asset of spot) {
      // Futures wins when a base asset exists on both venues.
      if (!assets.has(asset.coin)) assets.set(asset.coin, asset);
      bySymbol.spot.set(asset.symbol, asset);
    }
    return { assets, bySymbol };
  }

  getUniverse(force = false): Promise<Universe> {
    const now = Date.now();
    if (!force && this.cache && now - this.cache.at < this.metaTtlMs) {
      return Promise.resolve(this.cache.universe);
    }
    if (!force && this.pending) return this.pending;
    const job = this.fetchUniverse()
      .then((universe) => {
        this.cache = { at: Date.now(), universe };
        return universe;
      })
      .catch((err) => {
        // A transient exchangeInfo failure should not invalidate a warm cache.
        if (this.cache) return this.cache.universe;
        throw err;
      })
      .finally(() => {
        this.pending = null;
      });
    this.pending = job;
    return job;
  }

  private resolveFromUniverse(input: string, universe: Universe): string | null {
    for (const candidate of candidateBases(input)) {
      if (universe.assets.has(candidate)) return candidate;
    }
    return null;
  }

  /** Canonical coin for a signal instrument, or null when unsupported. */
  async resolveCoin(canonical: string): Promise<string | null> {
    const universe = await this.getUniverse();
    return this.resolveFromUniverse(canonical, universe);
  }

  async assetFor(coin: string): Promise<BinanceAsset | null> {
    const universe = await this.getUniverse();
    const resolved = this.resolveFromUniverse(coin, universe);
    return resolved ? universe.assets.get(resolved) ?? null : null;
  }

  private async fetchAssetMid(asset: BinanceAsset): Promise<number | null> {
    if (asset.market === "futures") {
      const row = await this.request<{ markPrice?: string }>(
        this.futuresUrl,
        "/fapi/v1/premiumIndex",
        { symbol: asset.symbol },
      );
      const price = Number(row.markPrice);
      return Number.isFinite(price) && price > 0 ? price : null;
    }
    const row = await this.request<{ bidPrice?: string; askPrice?: string }>(
      this.spotUrl,
      "/api/v3/ticker/bookTicker",
      { symbol: asset.symbol },
    );
    const bid = Number(row.bidPrice);
    const ask = Number(row.askPrice);
    const mid = (bid + ask) / 2;
    return Number.isFinite(mid) && mid > 0 ? mid : null;
  }

  /** Targeted quotes for the requested coins (missing/failed coins omitted). */
  async getMids(coins: string[]): Promise<Record<string, number>> {
    const requested = [...new Set(coins.map((c) => c.trim().toUpperCase()).filter(Boolean))];
    if (requested.length === 0) return {};
    const universe = await this.getUniverse();
    const out: Record<string, number> = {};
    const seen = new Set<string>();
    await Promise.all(
      requested.map(async (coin) => {
        const resolved = this.resolveFromUniverse(coin, universe);
        const asset = resolved ? universe.assets.get(resolved) : undefined;
        if (!asset) return;
        const key = `${asset.market}:${asset.symbol}`;
        if (seen.has(key)) return;
        seen.add(key);
        try {
          const price = await this.fetchAssetMid(asset);
          if (price !== null) out[asset.coin] = price;
        } catch {
          // No quote for this coin this cycle; callers treat it as missing.
        }
      }),
    );
    return out;
  }

  /**
   * All quotable coins. With `coins`, only those are fetched (targeted);
   * without, both venues are fetched in bulk (futures win on duplicates).
   */
  async getAllMids(coins?: string[]): Promise<Record<string, number>> {
    if (coins) return this.getMids(coins);
    const universe = await this.getUniverse();
    const out: Record<string, number> = {};
    let succeeded = false;
    let lastError: unknown;

    if (universe.bySymbol.futures.size > 0) {
      try {
        const rows = await this.request<unknown>(
          this.futuresUrl,
          "/fapi/v1/premiumIndex",
        );
        for (const row of asArray(rows)) {
          const symbol = typeof row.symbol === "string" ? row.symbol.toUpperCase() : "";
          const asset = universe.bySymbol.futures.get(symbol);
          if (!asset) continue;
          const price = Number(row.markPrice);
          if (Number.isFinite(price) && price > 0) out[asset.coin] = price;
        }
        succeeded = true;
      } catch (err) {
        lastError = err;
      }
    }
    if (universe.bySymbol.spot.size > 0) {
      try {
        const rows = await this.request<unknown>(
          this.spotUrl,
          "/api/v3/ticker/bookTicker",
        );
        for (const row of asArray(rows)) {
          const symbol = typeof row.symbol === "string" ? row.symbol.toUpperCase() : "";
          const asset = universe.bySymbol.spot.get(symbol);
          if (!asset || out[asset.coin] !== undefined) continue;
          const bid = Number(row.bidPrice);
          const ask = Number(row.askPrice);
          const mid = (bid + ask) / 2;
          if (Number.isFinite(mid) && mid > 0) out[asset.coin] = mid;
        }
        succeeded = true;
      } catch (err) {
        lastError = err;
      }
    }

    if (!succeeded) {
      throw lastError instanceof Error
        ? lastError
        : new Error("BINANCE_PRICES_FAILED");
    }
    return out;
  }

  async getMid(coin: string): Promise<number | null> {
    try {
      const asset = await this.assetFor(coin);
      if (!asset) return null;
      return await this.fetchAssetMid(asset);
    } catch {
      return null;
    }
  }
}
