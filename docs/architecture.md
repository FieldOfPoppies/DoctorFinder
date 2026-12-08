# Architecture

## 1. Shape

The app is a browser frontend plus a small Node server. All user data lives in `localStorage`; all KVS access happens server-side behind `DoctorSource`, so the UI never knows where doctors come from.

```
server.ts          Express API + Vite middleware (dev) / dist (production)
server/kvs.ts      browser-style KVS session, pagination and detail parsing
        ↓
src/data/          DoctorSource interface, HttpSource, FixtureSource, SnapshotSource
        ↓
src/domain/        pure functions: validate PLZ, merge refresh, sort, row view model, parse saved state, parse CSV, parse address contact links, manage profile catalogs
        ↓
src/ui/            DOM rendering and event wiring
        ↓
src/main.ts        composition root
```

`src/ui/` renders the PoC-inspired dashboard (top bar with profile selector and CSV import/export, query summary with breadcrumb and score cards, metric strip, full-width filter panel, card-wrapped table) while keeping the seven requested columns and all `localStorage` edits. Dependencies point inward: `ui` → `domain`/`data`, `domain` has no imports from `ui`, `data` or browser APIs. Everything in `domain` is a pure function and therefore cheap to test.

Score cards use the existing filter state and render path. Their pressed state is an explicit, transient UI value, independent of both persisted doctor data and the selected statuses. The mobile focus and scroll destination starts at the existing filter-chip summary and contains the result list and empty state.

## 2. Data flow

1. `main.ts` creates a store (localStorage), an `HttpSource` and a renderer.
2. On startup the store loads `AppState`; the active PLZ is the last used one (or none).
3. On "Suchen": validate PLZ and `umkreis` → `source.search(plz, umkreis, { signal, onProgress })` → `mergeRefresh(state, plz, doctors)` → `store.save()` → render. Only the search owning the current abort controller can update progress, apply results, or clear loading.
4. Edits are keyed by the global composite doctor id, not by PLZ. Status changes save and render immediately; note and time input updates a draft and coalesces persistence (see §4).
5. On sort/filter change: derive the active rows once and share parsed schedules across weekday filtering, sorting, cell projection, and availability highlighting. Parsed ranges retain offsets into the original line for the visual highlight. A minute-boundary timer updates only the highlight layers, leaving the editors and rows in place. Raw `Zeiten` values are unchanged. Toggling a projected times editor replaces only that cell unless edited hours require the table to be filtered or sorted again.

Up to 700 CSS pixels, the `Zeiten` decoration layer shares the editor or projection's font, width and wrapping rules. Its copy of the full text, including blank lines, sizes the native textarea. A label gutter gives end-of-line labels room without introducing line breaks that the textarea cannot mirror. The copy and labels are excluded from accessibility and editing; the editor or projection still supplies the hours text.
6. On CSV import: `parseDoctorCsv(file)` → match by composite id from name/address/phone → apply CSV notes, times and `Status` (or legacy `Erledigt`) to matching doctors, add unknown doctors to the active PLZ or the PLZ from their address → `store.save()` → render and show a German status.
7. CSV and cross-profile imports share `batchDoctorUpdates`, which copies modified maps once and finalizes each affected PLZ list once. On CSV export: `allRows()` → `csv` → download. CSV is the only local backup export; filters, weekday projection and sort modes affect rendering only, never the exported backup.
8. On profile create/select/delete: `ProfileCatalog` in `doctorfinder.profiles.v1` points to one active state key (`doctorfinder.v1:profile:<id>`). Create writes a new empty state and selects it; select saves the current state first then loads the new key. Delete first opens an inline form requiring the exact active profile name; only a confirmed match moves the profile into the internal `trashed` list and selects another active or fresh `Standard` profile. View-only UI state and open confirmation forms are reset after every profile change.
9. On column resize: a labelled header handle updates the matching `colgroup` width in local view state; pointer dragging and arrow keys change rendering only, never stored or exported data.
10. On address rendering: `parseAddress` derives display lines, `mailto:` links, explicit external web links and an optional root-domain website from a non-public email domain. The raw `Adress` value stays unchanged for identity, search and CSV.
11. The filter fieldset is a full-width block aligned with the table card; its three controls use equal-width, top-aligned grid columns that stack on narrow screens, its legend is visually emphasized, and no action buttons sit beside it. The shared page container widens to a `1600px` maximum and the table keeps an `80rem` minimum so all seven default columns fit on wide screens.
12. On cross-profile import: `AppStorage.loadProfile(id)` reads a non-active profile state; `profileImportCandidates` filters the preview by the selected outcome from `PROFILE_IMPORT_STATUSES` (`declined`, `otherDone`, `retry`); `importProfileDoctors` rechecks that outcome on confirmation, matches by composite id, fills only empty target fields and appends unknown doctors to the target PLZ list without replacing existing rows. The UI persists changes once without switching profiles.
13. The UI tracks temporarily visible status-edited rows by doctor ID. Rendering includes them alongside regular filter matches and computes status counts from current rows. Applying filters, completing a PLZ search, or switching profiles clears the temporary IDs; they are never persisted.

## 3. Source adapter

```ts
interface DoctorSource {
  radii(plz: string, signal?: AbortSignal): Promise<RadiusOption[]>;
  search(plz: string, umkreis?: string, options?: SearchOptions): Promise<DoctorRecord[]>;
}
```

- `HttpSource` is the runtime adapter: `GET /api/doctors?plz=…&umkreis=…` with `Accept: application/x-ndjson` returns newline-delimited `progress`, `result` and `error` events; a plain request returns `{ plz, umkreis, fetchedAt, doctors }` or a German `error` string. `SearchOptions` carries `signal` and `onProgress`. It lets the UI stay unchanged when the data source changes.
- `HttpSource.radii` calls `GET /api/radii?plz=…` and validates the returned `{ plz, options: [{ value, label }] }`. `FixtureSource` supplies postcode-specific preview/test examples; `SnapshotSource` offers only the default because historical snapshots have no radius metadata.
- `server.ts` mounts `server/api.ts` and serves Vite in dev or `dist/` in production. Radius discovery performs only the initial form GET and the PLZ `itemSelect` POST, without the search button. Invalid PLZs or radii return HTTP 400; KVS failures return HTTP 502 before streaming begins or an error event after. Client cancellation aborts the server-side KVS requests.
- `server/kvs.ts` keeps `JSESSIONID` and `javax.faces.ViewState` in an isolated session per lookup or search. Non-default searches parse fresh selectable options and validate membership before starting the search or committing stream headers; the search POST uses the same session and refreshed ViewState. The default bypasses this step. Search pagination, detail POSTs, parsing and deduplication emit the existing `connect`, `list` and `details` progress.
- Both layouts share a debounced draft lookup and a per-app, in-memory cache: successful responses only, 5-minute TTL, least-recently-used eviction above 32 postcodes. Draft changes abort old lookups, and a request identity plus the current PLZ guards against stale responses across input and profile changes. Search validation never consults this cache. See [ADR-037](decisions.md#adr-037--kvs-authoritative-postcode-radii).
- `scripts/generate-snapshot.ts` now calls the same `fetchDoctors()` client and supports `PLZ_ONLY=01187` for historical snapshot runs.

KVS markup facts observed on 2026-11-25:

- search form action contains `;jsessionid=...`, but the browser posts to `/arztsuche/pages/search.jsf` without it; replaying the action URL with the suffix fails;
- the psychotherapist radio value is `search.subject.specialismRoot.psychotherapist`;
- the working POST includes `searchForm=searchForm`, all select values, `searchForm:searchButton=` and `javax.faces.ViewState`; omitting the button silently re-renders the search page;
- PLZ-only search works when that exact form is replayed; `01187` returns 21 entries over 3 pages of 7, while `01237` returns none;
- the `Umkreis` select starts disabled, so a radius is ignored unless a PrimeFaces `itemSelect` request enables it first; `01187` with `3 km` returns 53 entries after deduplication, while `-SAXONY-` returns 21;
- paginator POST is an AJAX request to `list.jsf` with `listForm:tabs:table_first` and returns a CDATA update for `listForm:tabs:table` plus a new ViewState.

Live `itemSelect` responses captured on 2026-12-08 update `searchForm:distance`, `searchForm:distance_hint` and ViewState. The sanitized fixtures in `fixtures/kvs/radii-*.xml` retain the native select markup and replace ViewState with a dummy value. `01187` offers `[leer]` and 3, 5, 10, 15, 20, 25, 30 and 50 km; `01917` offers `[leer]` and 10, 15, 20, 25, 30 and 50 km. These observations are test fixtures, not a runtime list.

KVS pacing is enforced at the outbound request boundary: each subsequent request in a session waits 250 ms, including redirects and the first detail on a new page. Each request has a 15-second timeout; the last response has no trailing delay.

## 4. Persistence

Version 2 supports the optional `waitlistCall` flag on waiting-list edits. The row model and CSV share the same outcome and done projection; the CSV `Status` cell preserves the flag as `Warteliste (selbst anrufen)` without adding a header.

Legacy `followup` is accepted during profile decoding and resolves to `none` without changing notes or times. `otherDone` retains its stored key and is displayed and exported as `Erledigt`.

The profile catalog is stored at `doctorfinder.profiles.v1`; each active profile's `AppState` uses `doctorfinder.v1:profile:<id>`. The legacy key `doctorfinder.v1` is migrated into the initial `Standard` profile on first load. The stored schema is version 2. `AppState` holds global `doctors` and `edits` maps plus per-PLZ `lists` with `doctorIds`. Reads validate the shape defensively; invalid data is treated as empty state with a visible notice. Text input updates an in-memory draft immediately. Synchronous writes are coalesced until 250 ms of inactivity, with pending edits flushed on focus leaving the editor, profile transitions, or page exit. Saves target the explicitly selected profile ID.

## 5. Testing

- `npm test` — Vitest unit tests for domain, adapters, KVS form serialization and UI (happy-dom).
- `npm run typecheck` — TypeScript check for app, tests, server and scripts.
- `npm run build` — type-check and produce static files in `dist/`.
- Manual acceptance pass against `docs/spec.md` section 5 before calling an iteration done.

Each iteration: write failing test → implement minimum → refactor → run `npm test` and `npm run build` → update docs if behaviour changed.

PR CI uses a Windows job for install → test → build. On pushes to `main` that change an application source path (see [CI-2](spec.md#10-continuous-integration)), the separate release workflow runs install → test → package → publish a GitHub Release, and the packager runs the type check and frontend build. Keep the Node versions in both workflows aligned with the runtime pinned in `scripts/package-windows.mjs`. See [ADR-028](decisions.md#adr-028--separate-pr-checks-from-windows-packaging) and [ADR-031](decisions.md#adr-031--publish-windows-packages-as-github-releases).

## 6. Android path

`dist/` contains only static assets, but search now needs the Express API, so a web host or WebView wrapper must also run `npm run start` or proxy `/api`. No Android-specific code is written yet. Saved lists and user edits remain in `localStorage` and stay usable when the server is offline.

## 7. Azure deployment pilot

The [pilot](azure-pilot.md) runs the built frontend and API on one origin in a single production container. Container Apps authenticates users before requests reach Express; Entra enterprise application assignments restrict access. The container has no user-data volume or database. The pilot hostname has its own browser storage, and Entra sign-in does not partition that storage by account (see [ADR-035](decisions.md#adr-035--gate-the-azure-pilot-at-ingress)). Container validation runs independently of the Windows release. The manual pilot deployment uses a federated GitHub identity to build in ACR and update the app by image digest; the app retains its own pull identity. The [production plan](azure-production-plan.md) tracks the remaining rollout.

## 8. Responsive layout and mobile preview

CSS rearranges the existing result rows into cards at up to 700 CSS pixels. Editors and filters share the desktop behavior and state. A compact sort select and the desktop table headers both update the same in-memory sort mode. CSS switches between the desktop metric strip and the mobile result count next to the rows. Both use the same rendered-row and active-list totals, and the mobile live region changes text only when those totals change. The normal route uses `HttpSource` at all widths; `/?preview=mobile` uses `FixtureSource` and `BrowserStorage` backed by `sessionStorage`, seeding `01067` on the first visit in a tab.

The `Notizen` textarea shares a grid cell with a hidden text copy that sets its height. Both use the same typography and wrapping rules at each breakpoint, so CSS refits the editor to the rendered width without measuring it in JavaScript. The copy is populated from the editor on render and input, independently of draft saving.

At the same breakpoint, CSS uses the `Profil` button's expanded state to hide the shared management controls and cross-profile import panel. Existing form and preview state stays in place. The disclosure state lives on the button for the lifetime of the page, and the header name is updated by the existing profile renderer.

CSS also swaps the desktop search header and source navigation for a static mobile heading and footer link, leaving the form shared. The mobile result context uses the active list's PLZ and the in-memory radius set by a successful search. No radius is restored from storage, and the context is hidden when no list is displayed.

The mobile search criteria toggle hides only the PLZ and radius fields of the shared form. Its summary reads the form controls directly, independent of result context. The same 700 CSS pixel breakpoint restores the saved PLZ as the mobile input default without overwriting user edits on resize; profile activation resets the mobile draft to that profile's criteria. Desktop retains its existing default and visible fields. The disclosure state is in memory only.

The breakpoint also reorders the existing filter fields in the DOM so keyboard and reading order match the visual layout. It leaves the focused field in place and moves its siblings when necessary. Mobile spacing and wrapping are CSS-only; both layouts still use the same controls and filter state.

The mobile filter disclosure hides the shared fieldset and uses the same expanded frame as the search criteria. It keeps its expanded state in memory and leaves the active-filter summary and sort outside the frame. Desktop always exposes the fieldset.

The `Heute Erreichbar` card and preset share a pure eligibility predicate over the saved phone ranges and the existing Europe/Berlin availability clock. The UI refreshes the count on the availability timer and reconciles selected results without recreating surviving rows. Hours edits update the count immediately and defer row removal until the hours editor loses focus.
