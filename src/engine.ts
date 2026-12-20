/**
 * Config-driven securities reporting engine.
 * A report is a config (filters, groupBy, aggregates, sort), not code.
 * Money is handled in integer minor units; formatting is a render concern.
 */
export type Row = Record<string, string | number | null>;

export interface Filter { field: string; op: "eq" | "neq" | "gte" | "lte" | "in"; value: unknown }
export interface Aggregate { field?: string; fn: "sum" | "count" | "min" | "max" }
export interface ReportConfig {
  name: string;
  filters?: Filter[];
  groupBy: string[];
  columns: string[];
  aggregates: Record<string, Aggregate>;
  sort?: { field: string; dir: "asc" | "desc" }[];
}

const OPS = new Set(["eq", "neq", "gte", "lte", "in"]);
const FNS = new Set(["sum", "count", "min", "max"]);

export function validateConfig(config: ReportConfig, knownFields: Set<string>): string[] {
  const errors: string[] = [];
  if (!config.name) errors.push("config.name is required");
  for (const f of config.filters ?? []) {
    if (!knownFields.has(f.field)) errors.push(`unknown filter field: ${f.field}`);
    if (!OPS.has(f.op)) errors.push(`unknown filter operator: ${f.op}`);
  }
  for (const g of config.groupBy) {
    if (!knownFields.has(g)) errors.push(`unknown groupBy field: ${g}`);
  }
  for (const [name, agg] of Object.entries(config.aggregates)) {
    if (!FNS.has(agg.fn)) errors.push(`unknown aggregate fn for ${name}: ${agg.fn}`);
    if (agg.fn !== "count" && (!agg.field || !knownFields.has(agg.field))) {
      errors.push(`aggregate ${name} needs a known field`);
    }
  }
  for (const col of config.columns) {
    if (!config.groupBy.includes(col) && !(col in config.aggregates)) {
      errors.push(`column ${col} is neither a groupBy field nor an aggregate`);
    }
  }
  return errors;
}

function passes(row: Row, f: Filter): boolean {
  const v = row[f.field];
  switch (f.op) {
    case "eq": return v === f.value;
    case "neq": return v !== f.value;
    case "gte": return typeof v === "number" && typeof f.value === "number" && v >= f.value;
    case "lte": return typeof v === "number" && typeof f.value === "number" && v <= f.value;
    case "in": return Array.isArray(f.value) && f.value.includes(v);
  }
}

export function runReport(config: ReportConfig, rows: Row[]): Row[] {
  const knownFields = new Set(rows.flatMap((r) => Object.keys(r)));
  const errors = validateConfig(config, knownFields);
  if (errors.length) throw new Error(`Invalid report config "${config.name}": ${errors.join("; ")}`);

  const filtered = rows.filter((r) => (config.filters ?? []).every((f) => passes(r, f)));

  const groups = new Map<string, Row[]>();
  for (const row of filtered) {
    const key = config.groupBy.map((g) => String(row[g] ?? "")).join("\u0001");
    const bucket = groups.get(key) ?? [];
    bucket.push(row);
    groups.set(key, bucket);
  }

  const out: Row[] = [];
  for (const bucket of groups.values()) {
    const result: Row = {};
    for (const g of config.groupBy) result[g] = bucket[0][g];
    for (const [name, agg] of Object.entries(config.aggregates)) {
      if (agg.fn === "count") { result[name] = bucket.length; continue; }
      const values = bucket.map((r) => Number(r[agg.field!] ?? 0));
      result[name] =
        agg.fn === "sum" ? values.reduce((a, b) => a + b, 0) :
        agg.fn === "min" ? Math.min(...values) : Math.max(...values);
    }
    out.push(result);
  }

  // Deterministic: configured sort, then groupBy fields as tie-breakers.
  const sortKeys = [...(config.sort ?? []),
    ...config.groupBy.map((field) => ({ field, dir: "asc" as const }))];
  out.sort((a, b) => {
    for (const { field, dir } of sortKeys) {
      const av = a[field], bv = b[field];
      if (av === bv) continue;
      const cmp = typeof av === "number" && typeof bv === "number"
        ? av - bv : String(av).localeCompare(String(bv));
      return dir === "desc" ? -cmp : cmp;
    }
    return 0;
  });

  return out.map((r) => Object.fromEntries(config.columns.map((c) => [c, r[c] ?? null])));
}

export function toCsv(config: ReportConfig, rows: Row[]): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [config.columns.join(","), ...rows.map((r) => config.columns.map((c) => esc(r[c])).join(","))].join("\n") + "\n";
}
