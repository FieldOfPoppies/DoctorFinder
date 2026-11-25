# Architecture

## 1. Shape

The app is a static single-page web app. All user data lives in `localStorage`; all KVS access sits behind one interface so the UI never knows where doctors come from.

```
fixtures/ (saved KVS HTML, PLZ list, expected JSON)
        ↓
scripts/generate-snapshot.ts (dev-time KVS queries, writes src/data/snapshot.json)
        ↓
src/data/  DoctorSource interface, FixtureSource, SnapshotSource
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

- `FixtureSource` returns pre-parsed `DoctorRecord[]` from `fixtures/doctors.json` and is used in unit tests.
- `SnapshotSource` reads the bundled `src/data/snapshot.json` and filters doctors by the PLZ parsed from their address. It is the runtime source: deterministic and fully offline.
- `scripts/generate-snapshot.ts` runs only during development: for each PLZ it GETs the KVS search page, carries `JSESSIONID` and `javax.faces.ViewState`, POSTs the complete browser-style form to `/arztsuche/pages/search.jsf` (plain, then with `searchForm:consultationType_input=1`), follows redirects manually with the same cookie, walks all paginated result pages via the PrimeFaces AJAX update, POSTs each row's `showDetail`, parses details with `parseDoctorDetail`, deduplicates by id hash and writes the snapshot. It is rate-limited and supports `PLZ_ONLY=01187` for pilot runs.
- The UI and domain code do not change when the adapter changes.

KVS markup facts observed on 2026-11-25:

- search form action contains `;jsessionid=...`, but the browser posts to `/arztsuche/pages/search.jsf` without it; replaying the action URL with the suffix fails;
- the psychotherapist radio value is `search.subject.specialismRoot.psychotherapist`;
- the working POST includes `searchForm=searchForm`, all select values, `searchForm:searchButton=` and `javax.faces.ViewState`; omitting the button silently re-renders the search page;
- PLZ-only search works when that exact form is replayed; `01187` returns 21 entries over 3 pages of 7, while `01237` returns none;
- paginator POST is an AJAX request to `list.jsf` with `listForm:tabs:table_first` and returns a CDATA update for `listForm:tabs:table` plus a new ViewState.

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
