import { BinanceMarketData } from "./binance-market-data";

interface MockReply {
  status?: number;
  body: unknown;
}

type Handler = (url: URL) => MockReply | undefined;

function response(reply: MockReply): Response {
  const status = reply.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => reply.body,
  } as unknown as Response;
}

function mockFetch(handler: Handler): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const reply = handler(url);
    return reply ? response(reply) : response({ status: 404, body: {} });
  }) as typeof fetch;
}

const FUTURES_INFO = {
  symbols: [
    {
      symbol: "BTCUSDT",
      status: "TRADING",
      baseAsset: "BTC",
      quoteAsset: "USDT",
      contractType: "PERPETUAL",
      filters: [
        { filterType: "LOT_SIZE", stepSize: "0.00100000" },
        { filterType: "MIN_NOTIONAL", notional: "5" },
      ],
    },
    {
      symbol: "ETHUSDT",
      status: "TRADING",
      baseAsset: "ETH",
      quoteAsset: "USDT",
      contractType: "PERPETUAL",
      filters: [
        { filterType: "LOT_SIZE", stepSize: "0.00100000" },
        { filterType: "MIN_NOTIONAL", notional: "5" },
      ],
    },
    {
      symbol: "1000PEPEUSDT",
      status: "TRADING",
      baseAsset: "1000PEPE",
      quoteAsset: "USDT",
      contractType: "PERPETUAL",
      filters: [
        { filterType: "LOT_SIZE", stepSize: "1.00000000" },
        { filterType: "MIN_NOTIONAL", notional: "5" },
      ],
    },
    {
      symbol: "BTCUSDC",
      status: "TRADING",
      baseAsset: "BTC",
      quoteAsset: "USDC",
      contractType: "PERPETUAL",
      filters: [{ filterType: "LOT_SIZE", stepSize: "0.00100000" }],
    },
    {
      symbol: "BTCUSDT_261225",
      status: "TRADING",
      baseAsset: "BTC",
      quoteAsset: "USDT",
      contractType: "CURRENT_QUARTER",
      filters: [{ filterType: "LOT_SIZE", stepSize: "0.00100000" }],
    },
    {
      symbol: "OLDUSDT",
      status: "BREAK",
      baseAsset: "OLD",
      quoteAsset: "USDT",
      contractType: "PERPETUAL",
      filters: [{ filterType: "LOT_SIZE", stepSize: "1.00000000" }],
    },
  ],
};

const SPOT_INFO = {
  symbols: [
    {
      symbol: "PEPEUSDT",
      status: "TRADING",
      baseAsset: "PEPE",
      quoteAsset: "USDT",
      isSpotTradingAllowed: true,
      filters: [
        { filterType: "LOT_SIZE", stepSize: "1.00000000" },
        { filterType: "NOTIONAL", minNotional: "5" },
      ],
    },
    {
      symbol: "PAXGUSDT",
      status: "TRADING",
      baseAsset: "PAXG",
      quoteAsset: "USDT",
      isSpotTradingAllowed: true,
      filters: [
        { filterType: "LOT_SIZE", stepSize: "0.00010000" },
        { filterType: "NOTIONAL", minNotional: "5" },
      ],
    },
    {
      symbol: "BTCUSDT",
      status: "TRADING",
      baseAsset: "BTC",
      quoteAsset: "USDT",
      isSpotTradingAllowed: true,
      filters: [{ filterType: "LOT_SIZE", stepSize: "0.00001000" }],
    },
  ],
};

const FUTURES_MARKS = [
  { symbol: "BTCUSDT", markPrice: "67000.5" },
  { symbol: "ETHUSDT", markPrice: "3500" },
  { symbol: "1000PEPEUSDT", markPrice: "0.01234" },
];

const SPOT_BOOKS = [
  { symbol: "PEPEUSDT", bidPrice: "0.0000100", askPrice: "0.0000120" },
  { symbol: "PAXGUSDT", bidPrice: "3759", askPrice: "3761" },
  { symbol: "BTCUSDT", bidPrice: "66999", askPrice: "67001" },
];

function standardHandler(url: URL): MockReply | undefined {
  const path = url.pathname;
  if (path === "/fapi/v1/exchangeInfo") return { body: FUTURES_INFO };
  if (path === "/api/v3/exchangeInfo") return { body: SPOT_INFO };
  if (path === "/fapi/v1/premiumIndex") {
    const symbol = url.searchParams.get("symbol");
    if (symbol) {
      const row = FUTURES_MARKS.find((m) => m.symbol === symbol);
      return row ? { body: row } : { status: 400, body: { msg: "bad symbol" } };
    }
    return { body: FUTURES_MARKS };
  }
  if (path === "/api/v3/ticker/bookTicker") {
    const symbol = url.searchParams.get("symbol");
    if (symbol) {
      const row = SPOT_BOOKS.find((b) => b.symbol === symbol);
      return row ? { body: row } : { status: 400, body: { msg: "bad symbol" } };
    }
    return { body: SPOT_BOOKS };
  }
  return undefined;
}

function adapter(handler: Handler = standardHandler, options: Record<string, unknown> = {}) {
  return new BinanceMarketData({
    futuresUrl: "https://fapi.test",
    spotUrl: "https://spot.test",
    fetchFn: mockFetch(handler),
    metaTtlMs: 60_000,
    timeoutMs: 1000,
    ...options,
  });
}

describe("BinanceMarketData.resolveCoin", () => {
  const md = adapter();

  it.each([
    ["BTC", "BTC"],
    ["btc", "BTC"],
    ["ETHUSD", "ETH"],
    ["XAU", "PAXG"],
    ["XAUUSD", "PAXG"],
    ["GOLD", "PAXG"],
    ["XAUUSD.a", "PAXG"],
    ["PAXG", "PAXG"],
    ["PEPE", "PEPE"],
    ["1000PEPE", "1000PEPE"],
  ])("resolves %s -> %s", async (input, expected) => {
    await expect(md.resolveCoin(input)).resolves.toBe(expected);
  });

  it.each([["EURUSD"], ["AAPL"], [""], ["   "]])(
    "rejects unsupported %s",
    async (input) => {
      await expect(md.resolveCoin(input)).resolves.toBeNull();
    },
  );
});

describe("BinanceMarketData.assetFor", () => {
  it("prefers futures and exposes step/min notional", async () => {
    const asset = await adapter().assetFor("BTC");
    expect(asset).toEqual({
      coin: "BTC",
      symbol: "BTCUSDT",
      market: "futures",
      stepSize: 0.001,
      szDecimals: 3,
      minNotional: 5,
    });
  });

  it("falls back to spot when futures lacks the base", async () => {
    const asset = await adapter().assetFor("PEPE");
    expect(asset?.market).toBe("spot");
    expect(asset?.symbol).toBe("PEPEUSDT");
  });
});

describe("BinanceMarketData mids", () => {
  it("fetches targeted futures and spot quotes", async () => {
    const mids = await adapter().getMids(["BTC", "PEPE", "PAXG"]);
    expect(mids.BTC).toBe(67000.5);
    expect(mids.PEPE).toBeCloseTo(0.000011, 10);
    expect(mids.PAXG).toBe(3760);
  });

  it("omits unknown and failed coins instead of guessing", async () => {
    const mids = await adapter().getMids(["DOGE"]);
    expect(mids).toEqual({});
  });

  it("combines both venues in bulk, futures wins duplicates", async () => {
    const mids = await adapter().getAllMids();
    expect(mids.BTC).toBe(67000.5);
    expect(mids.ETH).toBe(3500);
    expect(mids["1000PEPE"]).toBe(0.01234);
    expect(mids.PEPE).toBeCloseTo(0.000011, 10);
    expect(mids.PAXG).toBe(3760);
  });

  it("returns null from getMid when the venue call fails", async () => {
    const md = adapter(() => ({ status: 500, body: {} }));
    await expect(md.getMid("BTC")).resolves.toBeNull();
  });
});

describe("BinanceMarketData universe caching", () => {
  it("caches within TTL and refetches on force", async () => {
    let infoCalls = 0;
    const md = adapter((url) => {
      if (url.pathname === "/fapi/v1/exchangeInfo") infoCalls += 1;
      return standardHandler(url);
    });
    await md.getUniverse();
    await md.getUniverse();
    expect(infoCalls).toBe(1);
    await md.getUniverse(true);
    expect(infoCalls).toBe(2);
  });

  it("fails when futures exchangeInfo is unavailable without a cache", async () => {
    const md = adapter((url) => (url.pathname.startsWith("/fapi") ? { status: 503, body: {} } : standardHandler(url)));
    await expect(md.resolveCoin("BTC")).rejects.toThrow("BINANCE_HTTP_FAILED: 503");
  });

  it("serves the stale universe when a refresh fails", async () => {
    let fail = false;
    const md = adapter((url) => {
      if (url.pathname === "/fapi/v1/exchangeInfo" && fail) {
        return { status: 503, body: {} };
      }
      return standardHandler(url);
    });
    await expect(md.resolveCoin("BTC")).resolves.toBe("BTC");
    fail = true;
    await expect(md.getUniverse(true)).resolves.toBeDefined();
    await expect(md.resolveCoin("BTC")).resolves.toBe("BTC");
  });
});
