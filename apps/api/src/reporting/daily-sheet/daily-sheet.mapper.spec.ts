import {
  buildDailyReport,
  formatPct,
  positionRow,
  roiPct,
  unrealizedPct,
} from "./daily-sheet.mapper";

function position(overrides: Partial<Parameters<typeof positionRow>[0]> = {}) {
  return {
    id: "p1",
    status: "OPEN",
    coin: "ETH",
    direction: "LONG",
    entryPrice: 100,
    size: 10,
    leverage: 10,
    realizedPnl: null,
    openedAt: new Date("2026-10-27T01:00:00Z"),
    filledAt: new Date("2026-10-27T01:00:00Z"),
    entries: [{ price: 100, notional: 1000 }],
    pendingEntries: [],
    filledTps: [],
    takeProfits: [2600, 2700],
    sourceName: "Channel A",
    ...overrides,
  };
}

describe("daily sheet mapper", () => {
  it("uses card-style ROI with two decimals and maps the state from PnL", () => {
    expect(roiPct(position({ status: "CLOSED", realizedPnl: 10 }))).toBe(10);
    expect(positionRow(position({ status: "CLOSED", realizedPnl: 10 }))?.state).toBe("TP");
    expect(positionRow(position({ status: "SL_HIT", realizedPnl: -5 }))?.state).toBe("SL");
    expect(positionRow(position({ status: "CLOSED", realizedPnl: 0 }))?.state).toBe("BE");
    expect(positionRow(position({ status: "OPEN" }))?.state).toBe("Processing");
  });

  it("shows realized PnL and state TP as soon as TP1 hits", () => {
    const row = positionRow(
      position({ status: "TP_HIT", realizedPnl: 5, currentPrice: 110 }),
    );
    expect(row?.state).toBe("TP");
    expect(row?.pnl).toBe("+5.00%");
    expect(row?.pnlPct).toBe(5);
    const report = buildDailyReport(
      [position({ status: "TP_HIT", realizedPnl: 5 })],
      [],
    );
    expect(report.win).toBe(1);
    expect(report.processing).toBe(0);
    expect(report.pnlPct).toBe(5);
  });

  it("keeps TP state and TP PnL when SL hits after a partial TP", () => {
    const row = positionRow(
      position({
        status: "SL_HIT",
        realizedPnl: -100,
        filledTps: [2600],
        takeProfits: [2600, 2700],
        size: 1,
        entryPrice: 2500,
        leverage: 10,
      }),
    );
    expect(row?.state).toBe("TP");
    expect(row?.pnl).toBe("+20.00%");
    expect(row?.pnlPct).toBe(20);
  });

  it("shows uPnL for processing rows without adding it to the total", () => {
    const open = position({ currentPrice: 110 });
    const row = positionRow(open);
    expect(unrealizedPct(open)).toBe(100);
    expect(row?.pnl).toBe("+100.00% (uPnL)");
    expect(row?.pnlPct).toBeNull();
    const report = buildDailyReport([open], []);
    expect(report.processing).toBe(1);
    expect(report.pnlPct).toBe(0);
    expect(report.pnlText).toBe("0.00%");
  });

  it("handles short uPnL and missing marks", () => {
    expect(positionRow(position({ direction: "SHORT", currentPrice: 90 }))?.pnl).toBe(
      "+100.00% (uPnL)",
    );
    expect(positionRow(position({ direction: "SHORT", currentPrice: 110 }))?.pnl).toBe(
      "-100.00% (uPnL)",
    );
    expect(positionRow(position())?.pnl).toBe("-- (uPnL)");
  });

  it("formats entries in fill order and keeps planned levels for limits", () => {
    const filled = positionRow(
      position({
        entries: [
          { price: 100, notional: 1000 },
          { price: 90, notional: 500 },
        ],
        pendingEntries: [{ price: 90, notional: 500 }],
      }),
    );
    expect(filled?.entry).toBe("100");

    const limit = buildDailyReport([], [
      position({
        status: "PENDING_ENTRY",
        entries: [
          { price: 100, notional: 1000 },
          { price: 90, notional: 500 },
          { price: 80, notional: 500 },
        ],
      }),
    ]);
    expect(limit.limits[0].entry).toBe("100 - 90 - 80");
    expect(limit.limits[0].state).toBe("Limit");
    expect(limit.total).toBe(0);
  });

  it("shortens long entry prices and keeps small-coin precision", () => {
    const btc = positionRow(
      position({
        coin: "BTC",
        entryPrice: 47276.75675412,
        entries: [{ price: 47276.75675412, notional: 1000 }],
      }),
    );
    expect(btc?.entry).toBe("47276.76");

    const pepe = positionRow(
      position({
        coin: "PEPE",
        entryPrice: 0.000003595,
        entries: [{ price: 0.000003595, notional: 10 }],
      }),
    );
    expect(pepe?.entry).toBe("0.00000359");
  });

  it("sums displayed percentages and counts states", () => {
    const report = buildDailyReport(
      [
        position({ id: "p1", status: "CLOSED", realizedPnl: 10 }),
        position({ id: "p2", direction: "SHORT", status: "SL_HIT", realizedPnl: -5 }),
        position({ id: "p3", status: "OPEN" }),
        position({ id: "p4", status: "CLOSED", realizedPnl: 0 }),
      ],
      [],
    );
    expect(report.long).toBe(3);
    expect(report.short).toBe(1);
    expect(report.win).toBe(1);
    expect(report.lose).toBe(1);
    expect(report.be).toBe(1);
    expect(report.processing).toBe(1);
    expect(report.pnlPct).toBe(5);
    expect(report.pnlText).toBe("+5.00%");
  });

  it("formats plus, minus and zero", () => {
    expect(formatPct(1.234)).toBe("+1.23%");
    expect(formatPct(-1.235)).toBe("-1.24%");
    expect(formatPct(0)).toBe("0.00%");
  });
});
