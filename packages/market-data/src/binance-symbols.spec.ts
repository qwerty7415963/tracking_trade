import { candidateBases, decimalsFromStep, stripBrokerSuffix } from "./binance-symbols";

describe("candidateBases", () => {
  it.each([
    ["BTC", ["BTC"]],
    ["btc", ["BTC"]],
    ["ETHUSD", ["ETHUSD", "ETH"]],
    ["SOLUSDT", ["SOLUSDT", "SOL"]],
    ["XAUUSD.a", ["XAUUSD.A", "XAUUSD", "XAU", "PAXG"]],
    ["GOLD", ["GOLD", "PAXG"]],
    ["PAXG", ["PAXG"]],
  ])("maps %s", (input, expected) => {
    expect(candidateBases(input)).toEqual(expected);
  });

  it("returns no candidates for blank input", () => {
    expect(candidateBases("   ")).toEqual([]);
  });
});

describe("step and token helpers", () => {
  it("derives decimals from Binance step sizes", () => {
    expect(decimalsFromStep("0.00100000")).toBe(3);
    expect(decimalsFromStep("0.00010000")).toBe(4);
    expect(decimalsFromStep("1.00000000")).toBe(0);
    expect(decimalsFromStep("10")).toBe(0);
  });

  it("strips broker suffixes", () => {
    expect(stripBrokerSuffix("XAUUSD.A")).toBe("XAUUSD");
    expect(stripBrokerSuffix("BTCUSD.P")).toBe("BTCUSD");
    expect(stripBrokerSuffix("BTCUSD")).toBe("BTCUSD");
  });
});
