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

Date: 2026-11-25. Status: accepted.

Context: the app must work fully offline, including on Android. KVS has no public API for PT availability. Exploratory `Ort`-based searches only found a small subset (e.g. 3 results instead of the 21 the user sees for `01187`). The user supplied the exact Dresden PLZ list in `fixtures/plz-dresden.txt`.

Decision: a dev-time generator replays the browser's exact PLZ search form (including `searchForm=searchForm`, select values and `searchForm:searchButton`) for every PLZ, follows PrimeFaces redirects with the same session cookie, walks all paginated pages, reads detail pages, deduplicates by a hash of name+address+phone, and writes `src/data/snapshot.json`. The app bundles that snapshot and filters rows by the doctor's address PLZ. New data reaches users via a new app release.

Consequences: the bundled snapshot matches KVS per-PLZ result counts (e.g. 21 for `01187`); data can be stale between releases. LANR/BSNR are hidden in public search, so id changes if name/address/phone change.

## ADR-007 — Two KVS searches for the pilot snapshot

Date: 2026-11-25. Status: accepted.

Context: a plain `Psychotherapeut` search lists all therapists but detail pages often omit `Telefonische Erreichbarkeit (PT)`; the additional PT filter publishes those times but returns a smaller result set.

Decision: for each PLZ the generator runs a plain search and a PT-filtered search, merges records by stable id, and takes `sourceTimes` from the filtered search when present.

Consequences: users see all therapists, with prefilled times where KVS published them and empty `Zeiten` elsewhere.
