# DoctorFinder

Helps to find a doctor. Status: v0.6 queries KVS Sachsen live through a small Express server, uses the PoC-inspired dashboard layout, supports the KVS `Umkreis` dropdown, and shows explicit loading state with streamed step progress; the bundled snapshot is no longer used at runtime.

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

`npm run dev` starts Express and Vite together on `http://localhost:3000` (`PORT` can be overridden). The browser calls `GET /api/doctors?plz=01187&umkreis=10` with `Accept: application/x-ndjson`; `umkreis` accepts `-SAXONY-` (default), `1`, `3`, `5`, `10`, `15`, `20`, `25`, `30` or `50`. The server queries KVS live, activates the Umkreis control with a PrimeFaces `itemSelect` request when needed, streams progress events (connect, list pages, detail pages, merge), walks all result pages and merges PT phone times from a filtered second search. A plain `Accept: */*` request still receives one JSON response. `npm run start` serves a built `dist/` from the same server in production.

The old snapshot generator still shares the same KVS client and is kept for historical data only:

```sh
npm run generate:snapshot
```

For a pilot run use `PLZ_ONLY=01187 npm run generate:snapshot`.

Development follows the test plan in `docs/test-plan.md`: one failing test at a time, then implementation, then refactor.
