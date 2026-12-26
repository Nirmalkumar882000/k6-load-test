# Kanchi K6 – Multi-Database Connection & Performance Testing Guide

## Supported Database Engines
The Multi-Database module (`backend/modules/database/`) uses official native drivers with isolated connection pools:
- **PostgreSQL** (`pg`) — Default port `5432`
- **MariaDB** (`mariadb`) — Default port `3306`
- **MongoDB** (`mongodb`) — Default port `27017` (Standard & Atlas `mongodb+srv://` URIs supported)
- **MySQL** (`mysql2`) — Default port `3306`

## Security & Credential Encryption
- Saved connection passwords and MongoDB URIs are encrypted at rest using **AES-256-GCM** (`crypto.service.js`).
- Set `DB_SECRET_KEY` (32+ characters or 64-hex chars) in `.env` for production/CI environments. If omitted locally, an auto-generated `.db-master.key` (gitignored) is created on first use.
- Passwords and URIs are **never** returned in API responses, terminal logs, or exported reports.

## Isolated Test Table / Collection
All synthetic seeding, benchmarks, and cleanup operations operate strictly on:
- SQL (`PostgreSQL`, `MariaDB`, `MySQL`): `kanchi_k6_test_users`
- NoSQL (`MongoDB`): `kanchi_k6_test_users` collection

Every seeded row is tagged with `test_run_id` so cleanup can preview exact affected counts and delete only Kanchi K6 synthetic records.

## SQL vs NoSQL Benchmark Differences
- **SQL Engines** execute parameterized `INSERT`, `SELECT` (indexed lookup), `UPDATE`, `DELETE`, and multi-row batched `INSERT` inside explicit pool connections.
- **MongoDB** executes `insertOne`, `findOne`, `updateOne`, `deleteOne`, and `insertMany` (unordered bulk) against the `kanchi_k6_test_users` collection.

## API Endpoints (`/api/multidb`)
- `GET /api/multidb/connections` — List saved connections (masked)
- `POST /api/multidb/connections` — Save encrypted connection
- `DELETE /api/multidb/connections/:id` — Delete saved connection
- `POST /api/multidb/test` — Real connection test + latency + version + pool metrics
- `POST /api/multidb/reconnect` — Reconnect saved connection
- `POST /api/multidb/seed` — Generate synthetic records (or CSV export)
- `POST /api/multidb/benchmark` — Run concurrent DB CRUD & bulk insert benchmark
- `GET /api/multidb/benchmark/history` — Retrieve saved benchmark runs
- `POST /api/multidb/cleanup/preview` — Count synthetic records matching `testRunId`
- `POST /api/multidb/cleanup/execute` — Delete synthetic records (requires `confirmed: true`)
- `GET /api/multidb/cleanup/history` — Retrieve cleanup audit history
