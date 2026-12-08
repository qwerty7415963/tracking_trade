import { BinanceMarketData } from "./binance-market-data";

// Live Binance connectivity. Runs only with INTEGRATION_TESTS=1
// so plain `npm test` (and CI) stays hermetic.
const describeIntegration = process.env.INTEGRATION_TESTS ? describe : describe.skip;

describeIntegration("Binance live market data", () => {
  const md = new BinanceMarketData();

  it("resolves BTC/ETH/PAXG against the live universe", async () => {
    await expect(md.resolveCoin("BTC")).resolves.toBe("BTC");
    await expect(md.resolveCoin("ETH")).resolves.toBe("ETH");
    // PAX Gold carries the gold price; there is no XAU coin.
    await expect(md.resolveCoin("XAU")).resolves.toBe("PAXG");
    await expect(md.resolveCoin("GOLD")).resolves.toBe("PAXG");
  }, 30000);

  it("returns numeric mids for majors", async () => {
    const mids = await md.getMids(["BTC", "ETH", "PAXG"]);
    for (const coin of ["BTC", "ETH", "PAXG"]) {
      expect(typeof mids[coin]).toBe("number");
      expect(mids[coin]).toBeGreaterThan(0);
    }
  }, 30000);
});
