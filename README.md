# DoctorFinder

Helps to find a doctor. Status: v0.9 queries KVS Sachsen live through a small Express server, uses the PoC-inspired dashboard layout, supports the KVS `Umkreis` dropdown, streams honest loading progress with found result-page count and `Arztdetails` wording, surfaces KVS result-limit errors, filters and sorts `Zeiten` by weekday and start time, keeps user edits in a global doctor registry, and can restore local edits from a CSV export; the bundled snapshot is no longer used at runtime.

In non-interactive shells, load nvm first: `source "$HOME/.nvm/nvm.sh"`.

## Docs

- [Product specification](docs/spec.md)
- [Architecture](docs/architecture.md)
- [Decision records](docs/decisions.md)
- [Test plan](docs/test-plan.md)

## Setup

Requires Node 22+ and npm (installed by the user; no system changes are made by this repo).

```sh
npm install
npm test
npm run dev
npm run build
```

`npm run dev` starts Express and Vite together on `http://localhost:3000` (`PORT` can be overridden). The browser calls `GET /api/doctors?plz=01187&umkreis=10` with `Accept: application/x-ndjson`; `umkreis` accepts `-SAXONY-` (default), `3`, `5`, `10`, `15`, `20`, `25`, `30` or `50`. The server queries KVS live, activates the Umkreis control with a PrimeFaces `itemSelect` request when needed, streams progress events (connect, list pages, detail pages), walks all result pages and reads PT phone times from each detail page. A plain `Accept: */*` request still receives one JSON response. `npm run start` serves a built `dist/` from the same server in production.

Saved data lives in `localStorage` under `doctorfinder.v1`. Version 2 keeps one global doctor/edits registry and per-PLZ lists of doctor ids, so a doctor found under another PLZ reuses the same notes, times override and `Erledigt` state; old version 1 data is migrated on load. The `Umkreis` control has a visible label and no longer offers `1 km`, which KVS rejects. The table shows `Zeiten` as the third column with one timespan per line in a plain, content-sized field; CSV export/import uses the same column order, accepts comma or semicolon delimiters, and import applies CSV notes, times and `Erledigt` state to matching doctors.

The old snapshot generator still shares the same KVS client and is kept for historical data only:

```sh
npm run generate:snapshot
```

For a pilot run use `PLZ_ONLY=01187 npm run generate:snapshot`.

Development follows the test plan in `docs/test-plan.md`: one failing test at a time, then implementation, then refactor.
