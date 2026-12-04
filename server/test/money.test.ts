import { describe, expect, it } from "vitest";
import { centsToEuros, eurosToCents, splitCents, sumCents } from "../src/lib/money";
import {
  balanceFromCharges,
  chargeStatusFor,
  outstandingFromCharges,
} from "../src/billing/service";

describe("splitCents", () => {
  it("splits 2099 cents into 3 without losing a cent", () => {
    const shares = splitCents(2099, 3);

    expect(shares).toEqual([700, 700, 699]);
    expect(sumCents(shares)).toBe(2099);
  });

  it("assigns the remainder to the first members", () => {
    expect(splitCents(1, 3)).toEqual([1, 0, 0]);
    expect(splitCents(7, 3)).toEqual([3, 2, 2]);
    expect(splitCents(10, 4)).toEqual([3, 3, 2, 2]);
  });

  it("always sums back to the total for a range of inputs", () => {
    for (let parts = 1; parts <= 12; parts += 1) {
      for (const total of [0, 1, 2099, 10_000, 99_999]) {
        const shares = splitCents(total, parts);
        expect(shares).toHaveLength(parts);
        expect(sumCents(shares)).toBe(total);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      }
    }
  });

  it("handles an exact division", () => {
    expect(splitCents(1000, 4)).toEqual([250, 250, 250, 250]);
  });

  it("returns zeros when the total is zero", () => {
    expect(splitCents(0, 3)).toEqual([0, 0, 0]);
  });

  it("rejects negative or non-integer totals", () => {
    expect(() => splitCents(-1, 3)).toThrow(/non-negative/);
    expect(() => splitCents(10.5, 3)).toThrow(/integer/);
  });

  it("returns an empty array for non-positive or non-integer parts", () => {
    expect(splitCents(100, 0)).toEqual([]);
    expect(splitCents(100, -2)).toEqual([]);
    expect(splitCents(100, 2.5)).toEqual([]);
  });
});

describe("money conversions", () => {
  it("converts euros and cents without floating point drift", () => {
    expect(eurosToCents(20.99)).toBe(2099);
    expect(eurosToCents("20,99")).toBe(2099);
    expect(centsToEuros(2099)).toBe(20.99);
  });

  it("rejects non-numeric euro amounts", () => {
    expect(() => eurosToCents("not-a-number")).toThrow(/Invalid euro amount/);
  });
});

describe("charge status transitions", () => {
  it("derives PENDING, PARTIAL and PAID from the paid amount", () => {
    expect(chargeStatusFor(700, 0, false)).toBe("PENDING");
    expect(chargeStatusFor(700, 1, false)).toBe("PARTIAL");
    expect(chargeStatusFor(700, 699, false)).toBe("PARTIAL");
    expect(chargeStatusFor(700, 700, false)).toBe("PAID");
  });

  it("caps overpayments at PAID and lets WAIVED win", () => {
    expect(chargeStatusFor(700, 900, false)).toBe("PAID");
    expect(chargeStatusFor(700, 0, true)).toBe("WAIVED");
    expect(chargeStatusFor(700, 900, true)).toBe("WAIVED");
  });
});

describe("balance helpers", () => {
  const charges = [
    { amountCents: 700, paidCents: 0, waived: false },
    { amountCents: 700, paidCents: 200, waived: false },
    { amountCents: 699, paidCents: 699, waived: false },
    { amountCents: 500, paidCents: 0, waived: true },
  ];

  it("sums non-waived outstanding amounts", () => {
    expect(balanceFromCharges(charges)).toBe(1200);
    expect(outstandingFromCharges(charges)).toBe(1200);
  });

  it("ignores waived charges", () => {
    expect(balanceFromCharges([charges[3]!])).toBe(0);
    expect(outstandingFromCharges([charges[3]!])).toBe(0);
  });
});
