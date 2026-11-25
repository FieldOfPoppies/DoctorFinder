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
