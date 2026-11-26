# DoctorFinder

DoctorFinder is a local-first dashboard for searching psychotherapists in KVS Sachsen and keeping notes, opening times and completion state across searches. Status: v0.9.

## Features

- Live KVS Sachsen search by `PLZ` and labelled `Umkreis` selector.
- Streaming progress for list pages and `Arztdetails`, including the number of found result pages.
- German result-limit errors instead of an empty table when KVS reports more than 100 hits.
- Local edits keyed by a global composite doctor id, so notes survive a doctor appearing under another PLZ.
- `Zeiten` weekday filter, text highlighting and start-time sorting with a strict full-weekday parser.
- CSV/JSON export of the full active PLZ list, even while the table is filtered or sorted.
- CSV import restores notes, `Zeiten` and `Erledigt` state by matching name, address and phone.

## Docs

- [Product specification](docs/spec.md)
- [Architecture](docs/architecture.md)
- [Decision records](docs/decisions.md)
- [Test plan](docs/test-plan.md)

## Setup

Requires Node 22+ and npm. Installed by the user; this repo makes no system changes.

In non-interactive shells, load nvm first:

```sh
source "$HOME/.nvm/nvm.sh"
```

```sh
npm install
npm test
npm run dev
npm run build
```

## Run

`npm run dev` starts Express and Vite together on `http://localhost:3000`; set `PORT` to override the port. The browser calls `GET /api/doctors?plz=01187&umkreis=10` with `Accept: application/x-ndjson`. Valid `umkreis` values are `-SAXONY-` (default), `3`, `5`, `10`, `15`, `20`, `25`, `30` and `50`; `1 km` is omitted because KVS rejects it.

The server queries KVS live, activates non-default radii with a PrimeFaces `itemSelect` request, streams `connect`, `list` and `details` progress, walks all result pages and reads each doctor's detail page. A plain `Accept: */*` request receives one JSON response instead of NDJSON.

`npm run build && npm run start` serves the built `dist/` from the same server in production.

## Data and backups

Saved data lives in `localStorage` under `doctorfinder.v1`. Version 2 keeps one global doctor/edits registry and per-PLZ lists of doctor ids; version 1 data is migrated on load. Corrupt or unavailable storage produces a visible, non-technical message.

The table keeps the seven-column layout `Erledigt`, `Notizen`, `Zeiten`, `Name`, `Adress`, `Phone`, `Fachgebiet`. `Zeiten` is editable raw text, shown one timespan per line. When a weekday or matching text filter is active, the cell shows a read-only projection; `Alle Zeiten bearbeiten` reveals the full editor so hidden lines are not overwritten. The strict parser recognizes full German weekdays in `Wochentag HH:MM-HH:MM Uhr` form. Aliases such as `Mo` remain editable but are not filterable or sortable yet.

CSV export writes all doctors in the active PLZ list, in stored order, with the canonical `Zeiten` text. Filters, weekday projection and sort modes affect rendering only. JSON export uses the same unfiltered rows. CSV import accepts comma or semicolon delimiters, quoted fields and line breaks; it matches by composite id from name/address/phone, applies CSV notes, times and `Erledigt` state, and adds unknown doctors to the active PLZ or the PLZ parsed from their address.

## Tests

The project uses Vitest, TypeScript and Vite:

```sh
npm test -- --run
npm run typecheck
npm run build
```

Development follows `docs/test-plan.md`: one failing test at a time, then implementation, then refactor.

## Historical snapshot generator

The old snapshot generator shares the KVS client and is kept for historical data only; the bundled snapshot is not used at runtime.

```sh
npm run generate:snapshot
PLZ_ONLY=01187 npm run generate:snapshot
```
