import { Inject, Injectable } from "@nestjs/common";
import { APP_CONFIG, AppConfig } from "../config/app.config";
import { BinanceAsset, BinanceMarketData } from "@tracking-auto/market-data";
import { effectiveMmrFor } from "@tracking-auto/domain";

export interface AssetSpec {
  coin: string;
  szDecimals: number;
  minSize: number;
  sizeIncrement: number;
  maintenanceMarginRate: number;
}

/** Minimum order notional (USDT) enforced for paper sizing realism. */
export const MIN_NOTIONAL_USDC = 10;

@Injectable()
export class MarketDataService {
  private readonly client: BinanceMarketData;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.client = new BinanceMarketData({
      futuresUrl: config.binanceFapiUrl,
      spotUrl: config.binanceSpotUrl,
      market: config.binanceMarket,
      metaTtlMs: config.binanceMetaTtlMs,
      timeoutMs: config.marketHttpTimeoutMs,
    });
  }

  /**
   * Quotes keyed by canonical coin. Pass the coins in play to hit the
   * per-symbol endpoints; omit them only when a full snapshot is required.
   */
  getAllMids(coins?: string[]): Promise<Record<string, number>> {
    return this.client.getAllMids(coins);
  }

  getMids(coins: string[]): Promise<Record<string, number>> {
    return this.client.getMids(coins);
  }

  resolveCoin(canonical: string): Promise<string | null> {
    return this.client.resolveCoin(canonical);
  }

  getMid(coin: string): Promise<number | null> {
    return this.client.getMid(coin);
  }

  /**
   * Tradable spec for a coin: step/min notional from Binance filters,
   * min size from the $10 floor or the exchange minimum, MMR default 1%.
   */
  async assetSpec(coin: string): Promise<AssetSpec | null> {
    const asset: BinanceAsset | null = await this.client.assetFor(coin);
    if (!asset) return null;
    const mids = await this.getAllMids([coin]).catch(() => ({} as Record<string, number>));
    const refPrice = mids[asset.coin] > 0 ? mids[asset.coin] : null;
    const floor = Math.max(MIN_NOTIONAL_USDC, asset.minNotional);
    const steps = refPrice
      ? Math.max(Math.ceil(floor / refPrice / asset.stepSize - 1e-9), 1)
      : 1;
    const minSize = steps * asset.stepSize;
    return {
      coin: asset.coin,
      szDecimals: asset.szDecimals,
      minSize,
      sizeIncrement: asset.stepSize,
      maintenanceMarginRate: effectiveMmrFor(asset.coin, 0),
    };
  }
}
