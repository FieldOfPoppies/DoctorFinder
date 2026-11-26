# Architecture Decision Records

## ADR-001 — Fixtures first, scraper later

Date: 2026-11-25. Status: accepted.

Context: the KVS page is a session-bound JSF/PrimeFaces form; a static HTML page cannot call it (CORS), and its markup may change.

Decision: build the UI and tests against saved, sanitised KVS snapshots first. Put all data access behind `DoctorSource` and add an HTTP proxy adapter later.

Consequences: the app is testable and offline-capable immediately; real-data behaviour is delayed and the proxy needs its own tests and a decision on permission/frequency of requests.

## ADR-002 — One independent list per PLZ

Date: 2026-11-25. Status: accepted.

Context: users may track calls in more than one area.

Decision: `AppState.lists` is keyed by PLZ; no data is shared between lists. Switching PLZ switches the whole view.

Consequences: simple mental model and simple storage; no cross-PLZ duplicate detection in v0.1.

## ADR-003 — TypeScript + Vite + Vitest, vanilla DOM

Date: 2026-11-25. Status: accepted.

Context: the user prefers Node; no UI framework is needed for one form and one table; the target is a plain HTML page that may later run on Android.

Decision: no React/Vue; keep domain logic in pure TypeScript modules and use tiny DOM render functions. Vite builds static output; Vitest runs unit tests.

Consequences: small bundle and few dependencies; UI state updates are manual, so keep rendering centralised.

## ADR-004 — Separate source data from user edits

Date: 2026-11-25. Status: accepted.

Context: refreshing a PLZ replaces doctor data but must not delete notes, corrected times or call status.

Decision: store `DoctorRecord` and `UserEdits` maps separately and join them only in the view model.

Consequences: refresh is a pure merge keyed by doctor id; an edit override of `null` means "use the source value".

## ADR-005 — German UI, literal column labels

Date: 2026-11-25. Status: accepted, open for revision.

Context: target users are German-speaking and the request listed exact column names.

Decision: UI strings are German; column headers are exactly `Erledigt`, `Notizen`, `Name`, `Adress`, `Phone`, `Fachgebiet`, `Zeiten`.

Consequences: consistent with the request; "Adress"/"Phone" are not idiomatic German and are listed as an open question in the spec.

## ADR-006 — Offline snapshot instead of a runtime proxy

Date: 2026-11-25. Status: superseded by ADR-008.

Context: the app must work fully offline, including on Android. KVS has no public API for PT availability. Exploratory `Ort`-based searches only found a small subset (e.g. 3 results instead of the 21 the user sees for `01187`). The user supplied the exact Dresden PLZ list in `fixtures/plz-dresden.txt`.

Decision: a dev-time generator replays the browser's exact PLZ search form (including `searchForm=searchForm`, select values and `searchForm:searchButton`) for every PLZ, follows PrimeFaces redirects with the same session cookie, walks all paginated pages, reads detail pages, deduplicates by a hash of name+address+phone, and writes `src/data/snapshot.json`. The app bundles that snapshot and filters rows by the doctor's address PLZ. New data reaches users via a new app release.

Consequences: the bundled snapshot matches KVS per-PLZ result counts (e.g. 21 for `01187`); data can be stale between releases. LANR/BSNR are hidden in public search, so id changes if name/address/phone change.

## ADR-007 — One KVS search per PLZ

Date: 2026-11-26. Status: accepted, supersedes the earlier two-pass approach.

Context: an earlier check suggested that plain detail pages often omit `Telefonische Erreichbarkeit (PT)`. A live comparison for `01067` showed the opposite: plain detail pages carry the same PT times as the PT-filtered search, and the filtered search only removes doctors from the result set.

Decision: for each PLZ run one `Psychotherapeut` search, read every result's detail page, and take `sourceTimes` directly from `parseDoctorDetail`. Keep `mergeDoctors` only for deduplicating across PLZ lists.

Consequences: roughly half the detail requests disappear, so searches are much faster. Users still see all therapists, with prefilled times where KVS published them and empty `Zeiten` elsewhere.

## ADR-008 — Live Express server instead of runtime snapshot

Date: 2026-11-26. Status: accepted.

Context: a bundled snapshot is complete only at generation time and requires a new release for fresh KVS data. The user wants to query the page live. The PoC in `/mnt/c/Users/Field/Downloads/Seite/docsearch-poc` showed that an Express server with Vite middleware can own the JSF session and expose a simple JSON API.

Decision: `server.ts` exposes `GET /api/doctors?plz=…` and uses `server/kvs.ts` to replay the browser-style KVS search for each request. `HttpSource` is the runtime `DoctorSource`; `snapshot.json` and `SnapshotSource` stay only for tests/history. Dev runs Express + Vite on one port; production serves `dist/` from the same server.

Consequences: data is current on every search, but an internet connection and a running server are required. User edits remain local in `localStorage` and survive server outages. The next iterations are UI redesign and an `Umkreis` dropdown, in that order.

## ADR-009 — Umkreis as an explicit API parameter

Date: 2026-11-26. Status: accepted.

Context: the KVS search form has an `Umkreis` select, but it starts disabled. Submitting `searchForm:distance_input` with the initial ViewState is ignored by JSF. A browser enables it with a PrimeFaces `itemSelect` request for the PLZ autocomplete and receives a new ViewState.

Decision: the UI sends an explicit `umkreis` query parameter to `/api/doctors`; `server.ts` validates it against the KVS values. For a non-default radius `server/kvs.ts` first sends the `itemSelect` request, adopts the returned ViewState, then runs the single search with the radius.

Consequences: `01187` with `3 km` returns 53 results after deduplication instead of 21 with `[leer]`. KVS can omit very small radii for large city centers; the app passes through whatever KVS accepts rather than maintaining a second radius table.

## ADR-010 — Honest loading state with streamed progress

Date: 2026-11-26. Status: accepted.

Context: a live KVS radius search walks many result and detail pages and can take one to two minutes. A static "Suche läuft …" text gives no useful feedback, skeletons alone overstate what is already loaded, and a fake percentage would be misleading. WCAG users need a clear busy state and restrained live-region announcements.

Decision: keep `/api/doctors` as the single endpoint and negotiate `Accept: application/x-ndjson`. The server emits real `progress` events for connect, list and detail pages, followed by one `result` or `error` event; plain clients still receive JSON. The UI shows a spinner, hint, elapsed time, `Abbrechen` button and a progress bar once totals are known, marks the results region `aria-busy`, and announces only phase changes through one polite status region.

Consequences: users see both that work is happening and what step is running, and can cancel an expensive search. The NDJSON parser and event types add a small amount of client/server complexity. Progress percentages are omitted until KVS totals are known, so the UI never invents completion. Research: https://www.nngroup.com/articles/progress-indicators/ , https://www.nngroup.com/articles/skeleton-screens/ , https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22.html .
