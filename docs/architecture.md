# Architecture

## 1. Shape

The app is a static single-page web app. All user data lives in `localStorage`; all KVS access sits behind one interface so the UI never knows where doctors come from.

```
fixtures/ (saved KVS HTML + expected JSON)
        ↓
src/data/  DoctorSource interface, FixtureSource, (later) ProxySource
        ↓
src/domain/ pure functions: validate PLZ, merge refresh, sort, row view model
        ↓
src/ui/    DOM rendering and event wiring
        ↓
src/main.ts composition root
```

Dependencies point inward: `ui` → `domain`/`data`, `domain` has no imports from `ui`, `data` or browser APIs. Everything in `domain` is a pure function and therefore cheap to test.

## 2. Data flow

1. `main.ts` creates a store (localStorage), a source (fixture in v0.1) and a renderer.
2. On startup the store loads `AppState`; the active PLZ is the last used one (or none).
3. On "Suchen": validate PLZ → `source.search(plz)` → `mergeRefresh(list, doctors)` → `store.save()` → render.
4. On edit: `updateEdits(state, plz, id, patch)` → `store.save()` → render only the affected row/header.
5. On sort toggle: local sort mode (not persisted) → render rows in new order.

## 3. Source adapter

```ts
interface DoctorSource {
  search(plz: string): Promise<DoctorRecord[]>;
}
```

- `FixtureSource` returns pre-parsed `DoctorRecord[]` from `fixtures/doctors/*.json` (generated from saved KVS HTML snapshots). It is deterministic and works offline.
- `ProxySource` (later) calls a small HTTP endpoint `/api/doctors?plz=...`. The proxy owns the KVS session: GET the search page, carry `JSESSIONID` and `javax.faces.ViewState`, POST `searchForm:plz_input`, `searchForm:specialismRoot=...psychotherapist`, `searchForm:consultationType_input=1` ("Telefonische Erreichbarkeit (PT)") and the checked day/time boxes, read the result table, then POST each row's `showDetail` button to read "Telefonische Erreichbarkeit (PT)" from the detail page.
- The UI and domain code do not change when the adapter changes.

KVS markup facts observed on 2026-11-25:

- search form posts to `/arztsuche/pages/search.jsf;jsessionid=...` with hidden `javax.faces.ViewState`;
- the psychotherapist radio value is `search.subject.specialismRoot.psychotherapist`;
- PLZ alone returned no results in a scripted POST (the autocomplete hidden field `searchForm:location-postal-combination` is set by JavaScript); using `Ort` worked. This needs investigation before the proxy is built.

## 4. Persistence

Single key `doctorfinder.v1`, value `AppState` as JSON. Reads validate the shape defensively; invalid data is treated as empty state with a visible notice. Writes are synchronous and happen after every user edit. The schema version allows a future migration function; v0.1 only accepts version 1.

## 5. Testing

- `npm test` — Vitest unit tests for domain and fixture adapter (TDD, no DOM).
- `npm run test:ui` — UI tests with a DOM environment, added after the domain layer is stable.
- `npm run build` — type-check and produce static files in `dist/`.
- Manual acceptance pass against `docs/spec.md` section 5 before calling an iteration done.

Each iteration: write failing test → implement minimum → refactor → run `npm test` and `npm run build` → update docs if behaviour changed.

## 6. Android path

`dist/` contains only static assets, so it can be served from any web host or embedded by a WebView wrapper (e.g. Capacitor) later. No Android-specific code is written in v0.1. The eventual proxy must be hosted separately; saved lists remain usable offline.
