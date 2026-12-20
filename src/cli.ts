/**
 * CLI: run a report config (JSON) over a transactions CSV, print CSV.
 *
 *   node src/cli.ts examples/dividend-report.config.json examples/transactions.csv
 *
 * Numeric CSV fields are coerced to numbers (amounts stay integer minor
 * units); everything else stays a string. In production the same engine
 * reads from the back-office database and renders via JasperReports.
 */
import { readFileSync } from "node:fs";
import { runReport, toCsv, type ReportConfig, type Row } from "./engine.ts";

/** Minimal RFC-4180-style CSV parser (quoted fields, escaped quotes). */
export function parseCsv(text: string): Row[] {
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { record.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record.push(field); field = "";
      if (record.some((c) => c !== "")) records.push(record);
      record = [];
    } else field += ch;
  }
  record.push(field);
  if (record.some((c) => c !== "")) records.push(record);

  const [header, ...body] = records;
  if (!header) return [];
  return body.map((cells) =>
    Object.fromEntries(
      header.map((name, i) => {
        const raw = cells[i] ?? "";
        const num = raw.trim() === "" ? NaN : Number(raw);
        return [name, Number.isNaN(num) ? raw : num];
      }),
    ),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [configPath, csvPath] = process.argv.slice(2);
  if (!configPath || !csvPath) {
    console.error("usage: node src/cli.ts <report.config.json> <transactions.csv>");
    process.exit(2);
  }
  const config = JSON.parse(readFileSync(configPath, "utf8")) as ReportConfig;
  const rows = parseCsv(readFileSync(csvPath, "utf8"));
  process.stdout.write(toCsv(config, runReport(config, rows)));
}
