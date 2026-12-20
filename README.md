# Securities Reporting Engine

[![CI](https://github.com/scatterrr/securities-reporting-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/scatterrr/securities-reporting-engine/actions/workflows/ci.yml)

Config-driven report generation for securities back-office reporting — dividend reports, ESG fund transaction reports, and client/regulatory statements — from transactional data, without writing a new program for every report.

Public, synthetic-data version of a pattern I build professionally (Node.js + C# + JasperReports + MS SQL Server/MySQL). This repo isolates the core idea in TypeScript: **a report is a config (columns, filters, grouping, totals), not code.**

## The problem

Back offices live on reports. Every regulator, fund manager and client wants a slightly different cut: ESG fund transactions by quarter, dividends by account and currency, holdings by custodian. Hard-coding each one means a developer in the loop forever, and every change is a release.

## The pattern

```mermaid
flowchart LR
    A[(Transactions<br/>DB / CSV / API)] --> C[Engine]
    B[Report config JSON<br/>filters · groupBy · aggregates · sort] --> C
    C --> D{Validate config<br/>unknown fields fail fast}
    D --> E[Filter → Group → Aggregate<br/>integer minor units]
    E --> F[Deterministic sort<br/>stable tie-breakers]
    F --> G[Render<br/>CSV here · JasperReports PDF in production]
```

Adding a report = adding a config file and reviewing it. Changing a column = editing JSON, not redeploying code.

## Quick start

Zero dependencies — Node ≥ 22.18 runs the TypeScript directly
(native type-stripping) and tests use the built-in test runner.

```bash
npm test
npm run --silent report -- examples/dividend-report.config.json examples/transactions.csv
npm run --silent report -- examples/esg-fund-transactions.config.json examples/transactions.csv
```

Sample output (amounts are integer minor units — 60000 = HK$600.00):

```csv
account_id,currency,total_amount,count
A001,HKD,60000,2
A002,USD,9500,1
```

```csv
currency,type,total_amount,count
HKD,buy,500000,1
HKD,sell,75000,1
USD,buy,120000,1
```

## Example config

```json
{
  "name": "Dividend Report by Account",
  "filters": [{"field": "type", "op": "eq", "value": "dividend"}],
  "groupBy": ["account_id", "currency"],
  "columns": ["account_id", "currency", "total_amount", "count"],
  "aggregates": {"total_amount": {"field": "amount", "fn": "sum"}, "count": {"fn": "count"}},
  "sort": [{"field": "total_amount", "dir": "desc"}]
}
```

## Design decisions

- **Money is integer minor units** internally; formatting happens only at render time. Floating-point sums have no place in client money reports.
- **Configs are validated** before execution: unknown fields, bad operators and missing aggregates fail fast with a readable error, not a silently empty report.
- **Deterministic output**: stable sort with tie-breakers, so the same data + config always produces byte-identical reports — diffable in review and audit.
- **Renderer separation**: the engine emits rows; CSV/HTML/PDF renderers are interchangeable (production uses JasperReports for pixel-perfect PDF statements).

## Stack

TypeScript, Node.js ≥ 22.18, built-in `node:test` runner, GitHub Actions CI. No runtime or dev dependencies. All example data is synthetic; no employer code or client data included.
