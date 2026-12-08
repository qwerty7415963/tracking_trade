import { displayPriceDigits, formatDisplayPrice } from "./price-format";

describe("formatDisplayPrice", () => {
  it("keeps at most two decimals at or above 1", () => {
    expect(formatDisplayPrice(47276.75675412)).toBe("47276.76");
    expect(formatDisplayPrice(48103.51350824)).toBe("48103.51");
    expect(formatDisplayPrice(49757.02701648)).toBe("49757.03");
    expect(formatDisplayPrice(2.0476)).toBe("2.05");
  });

  it("drops trailing zeros and keeps integers short", () => {
    expect(formatDisplayPrice(46450)).toBe("46450");
    expect(formatDisplayPrice(1.5)).toBe("1.5");
    expect(formatDisplayPrice(1.999999)).toBe("2");
  });

  it("uses up to three significant digits below 1", () => {
    expect(formatDisplayPrice(0.623456)).toBe("0.623");
    expect(formatDisplayPrice(0.000003595)).toBe("0.00000359");
    expect(formatDisplayPrice(0.0000001234)).toBe("0.000000123");
  });

  it("cleans float noise and handles non-finite values", () => {
    expect(formatDisplayPrice(0.1 + 0.2)).toBe("0.3");
    expect(formatDisplayPrice(Number.NaN)).toBe("");
    expect(formatDisplayPrice(Number.POSITIVE_INFINITY)).toBe("");
  });
});

describe("displayPriceDigits", () => {
  it("matches the display rule", () => {
    expect(displayPriceDigits(47276.75675412)).toBe(2);
    expect(displayPriceDigits(99.5335)).toBe(2);
    expect(displayPriceDigits(46450)).toBe(0);
    expect(displayPriceDigits(0.623456)).toBe(3);
    expect(displayPriceDigits(0.000003595)).toBe(8);
    expect(displayPriceDigits(0)).toBe(0);
  });
});
