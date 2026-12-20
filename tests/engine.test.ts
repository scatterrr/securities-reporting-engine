import { describe, expect, it } from "vitest";
import { runReport, toCsv, validateConfig, type ReportConfig, type Row } from "../src/engine";

const rows: Row[] = [
  { account_id: "A001", type: "dividend", currency: "HKD", amount: 42000 },
  { account_id: "A001", type: "dividend", currency: "HKD", amount: 18000 },
  { account_id: "A002", type: "dividend", currency: "USD", amount: 9500 },
  { account_id: "A001", type: "buy", currency: "HKD", amount: 500000 },
];
const config: ReportConfig = {
  name: "Dividend Report by Account",
  filters: [{ field: "type", op: "eq", value: "dividend" }],
  groupBy: ["account_id", "currency"],
  columns: ["account_id", "currency", "total_amount", "count"],
  aggregates: { total_amount: { field: "amount", fn: "sum" }, count: { fn: "count" } },
  sort: [{ field: "total_amount", dir: "desc" }],
};

describe("runReport", () => {
  it("groups, sums in minor units and sorts deterministically", () => {
    expect(runReport(config, rows)).toEqual([
      { account_id: "A001", currency: "HKD", total_amount: 60000, count: 2 },
      { account_id: "A002", currency: "USD", total_amount: 9500, count: 1 },
    ]);
  });
  it("rejects configs referencing unknown fields", () => {
    const bad = { ...config, groupBy: ["nope"] };
    expect(validateConfig(bad, new Set(["account_id"]))).not.toEqual([]);
    expect(() => runReport(bad, rows)).toThrow(/Invalid report config/);
  });
  it("renders CSV with header", () => {
    expect(toCsv(config, runReport(config, rows)).split("\n")[0])
      .toBe("account_id,currency,total_amount,count");
  });
});
