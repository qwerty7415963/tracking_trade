import { MarketDataService } from "./market-data.service";

describe("MarketDataService.assetSpec", () => {
  function service(
    mids: Record<string, number>,
    asset: Record<string, unknown> | null = {
      coin: "ETH",
      symbol: "ETHUSDT",
      market: "futures",
      stepSize: 0.0001,
      szDecimals: 4,
      minNotional: 5,
    },
  ) {
    const svc = new MarketDataService({
      binanceFapiUrl: "https://x",
      binanceSpotUrl: "https://y",
      binanceMarket: "auto",
      binanceMetaTtlMs: 60_000,
      marketHttpTimeoutMs: 1000,
    } as never);
    const client = {
      assetFor: jest.fn(async () => asset),
      getAllMids: jest.fn(async () => mids),
    };
    (svc as unknown as { client: unknown }).client = client;
    return svc;
  }

  it("derives step and min size from filters + $10 notional floor", async () => {
    const svc = service({ ETH: 2500 });
    const spec = await svc.assetSpec("ETH");
    // step 0.0001; min = ceil(10/2500 / 0.0001) * 0.0001 = 0.004
    expect(spec).toEqual({
      coin: "ETH",
      szDecimals: 4,
      minSize: 0.004,
      sizeIncrement: 0.0001,
      maintenanceMarginRate: 0.005,
    });
  });

  it("honours an exchange minimum notional above the floor", async () => {
    const svc = service({ ETH: 2500 }, {
      coin: "ETH",
      symbol: "ETHUSDT",
      market: "futures",
      stepSize: 0.0001,
      szDecimals: 4,
      minNotional: 100,
    });
    const spec = await svc.assetSpec("ETH");
    // floor 100; min = ceil(100/2500 / 0.0001) * 0.0001 = 0.04
    expect(spec?.minSize).toBe(0.04);
  });

  it("returns null for unknown coins", async () => {
    const svc = service({}, null);
    await expect(svc.assetSpec("NOPE")).resolves.toBeNull();
  });
});
