import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runReport, toCsv, validateConfig, type ReportConfig, type Row } from "../src/engine.ts";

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
    assert.deepEqual(runReport(config, rows), [
      { account_id: "A001", currency: "HKD", total_amount: 60000, count: 2 },
      { account_id: "A002", currency: "USD", total_amount: 9500, count: 1 },
    ]);
  });

  it("is deterministic: same input, byte-identical CSV", () => {
    assert.equal(toCsv(config, runReport(config, rows)), toCsv(config, runReport(config, [...rows].reverse())));
  });

  it("supports gte/lte/in/neq filters and min/max aggregates", () => {
    const filtered: ReportConfig = {
      ...config,
      filters: [
        { field: "type", op: "in", value: ["dividend", "buy"] },
        { field: "amount", op: "gte", value: 18000 },
        { field: "currency", op: "neq", value: "USD" },
      ],
      aggregates: {
        total_amount: { field: "amount", fn: "sum" },
        count: { fn: "count" },
        largest: { field: "amount", fn: "max" },
        smallest: { field: "amount", fn: "min" },
      },
      columns: ["account_id", "currency", "total_amount", "count", "largest", "smallest"],
    };
    assert.deepEqual(runReport(filtered, rows), [
      { account_id: "A001", currency: "HKD", total_amount: 560000, count: 3, largest: 500000, smallest: 18000 },
    ]);
  });

  it("rejects configs referencing unknown fields", () => {
    const bad = { ...config, groupBy: ["nope"] };
    assert.notDeepEqual(validateConfig(bad, new Set(["account_id"])), []);
    assert.throws(() => runReport(bad, rows), /Invalid report config/);
  });

  it("rejects unknown operators, aggregate fns and stray columns", () => {
    const known = new Set(["account_id", "currency", "amount", "type"]);
    const badOp = { ...config, filters: [{ field: "type", op: "contains" as never, value: "div" }] };
    assert.ok(validateConfig(badOp, known).some((e) => e.includes("unknown filter operator")));
    const badFn = { ...config, aggregates: { total_amount: { field: "amount", fn: "avg" as never }, count: { fn: "count" as const } } };
    assert.ok(validateConfig(badFn, known).some((e) => e.includes("unknown aggregate fn")));
    const badCol = { ...config, columns: [...config.columns, "mystery"] };
    assert.ok(validateConfig(badCol, known).some((e) => e.includes("neither a groupBy field nor an aggregate")));
  });

  it("renders CSV with header and escapes commas/quotes", () => {
    const csv = toCsv(config, runReport(config, rows));
    assert.equal(csv.split("\n")[0], "account_id,currency,total_amount,count");
    const tricky = toCsv(config, [{ account_id: 'A,"001"', currency: "HKD", total_amount: 1, count: 1 }]);
    assert.ok(tricky.includes('"A,""001""",HKD,1,1'));
  });

  it("empty filter result is an empty report, not an error", () => {
    const none = { ...config, filters: [{ field: "type", op: "eq" as const, value: "rights" }] };
    assert.deepEqual(runReport(none, rows), []);
  });
});
