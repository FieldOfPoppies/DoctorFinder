# DoctorFinder — Product Specification

Status: v0.1 — 2026-11-25. Implemented with fixture data; decisions marked "assumption" still need confirmation.

## 1. Goal

A very simple, German-language web page that helps a person keep track of phone calls to psychotherapists found via the KV Sachsen doctor search. The person enters a postal code (PLZ), sees a table of therapists, adds notes, corrects phone availability times, and marks doctors as called. Everything is saved on the device.

## 2. Users and design constraints

The intended users may struggle with complex tasks. The UI must therefore:

- show one task at a time: enter PLZ → see table → edit rows;
- use one primary action per screen ("Suchen" / "Aktualisieren");
- use plain German labels, large tap targets, high contrast and no jargon;
- avoid modals, nested menus, hidden state and unexplained icons;
- give immediate, visible feedback ("Gespeichert", "Keine Einträge gefunden");
- work with keyboard and screen reader (labelled inputs, `aria-sort`, semantic table).

## 3. Scope

In scope:

- PLZ search for psychotherapists on `https://frigg.kvs-sachsen.de/arztsuche/`;
- multi-page results and per-doctor detail pages as the source of phone availability;
- a local table with exactly these columns, in this order: `Erledigt`, `Notizen`, `Name`, `Adress`, `Phone`, `Fachgebiet`, `Zeiten`;
- notes, editable times, `Erledigt` checkbox, sorting by `Erledigt`;
- local persistence, one independent list per PLZ;
- a static HTML build that can later run on Android.

Out of scope:

- booking appointments, calling, calendars or reminders;
- other doctor types, other regional KV sites, multiple PLZ per search;
- accounts, sync, server-side storage of user data;
- automatic scraping in v0.1 (fixtures first; see FR-2 and the proxy ADR).

KVS Sachsen only covers Saxony, so PLZs outside that region cannot return results. The KVS page warns that psychotherapeutic services normally require the "Genehmigungspflichtige Leistungen" filter; per decision this app selects only `Psychotherapeut` and ignores that extra filter in v0.1.

## 4. User flow

1. Open the page. If a PLZ was used before, its saved list is shown.
2. Enter a 5-digit PLZ and press "Suchen".
3. The app loads the therapists for that PLZ from the bundled offline snapshot and shows the table.
4. For each row the user can type notes, correct `Zeiten`, and tick `Erledigt`. Edits are saved immediately.
5. The user can click the `Erledigt` column header to toggle sorting between "offen zuerst" and "erledigt zuerst".
6. Entering another PLZ opens that PLZ's own list; returning to the first PLZ restores it with all edits.
7. Pressing "Aktualisieren" for the current PLZ refreshes the doctor data while keeping that PLZ's edits.

## 5. Functional requirements

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-1 | PLZ input | Accepts exactly 5 digits; other input shows a short German error and no search is started. |
| FR-2 | Load doctors | Given a PLZ and optional `umkreis`, `HttpSource.search(plz, umkreis)` calls `GET /api/doctors?plz=…&umkreis=…`; the server queries KVS live and returns `{ plz, umkreis, fetchedAt, doctors }` with `name`, `address`, `phone`, `specialty`, `sourceTimes`. PT times are merged from a second search with `Art = Telefonische Erreichbarkeit (PT)`. A server or KVS failure shows a short German error in the UI. |
| FR-3 | Table | Renders the seven columns in the specified order, one row per doctor, with a detail link/id usable as a stable key. |
| FR-4 | Per-PLZ lists | Lists are independent; switching PLZ never mixes doctors or edits between PLZs. |
| FR-5 | Refresh within a PLZ | Assumption: matching doctors keep their `notes`, `timesOverride` and `done`; doctors no longer returned are removed from that PLZ's list. |
| FR-6 | Notes | Typing in `Notizen` persists without an extra save button; value survives reload and PLZ switch. |
| FR-7 | Zeiten | Prefilled from the detail page's "Telefonische Erreichbarkeit (PT)". User edits override the source value and survive refresh and reload. |
| FR-8 | Erledigt | Checkbox per row; state persists; clicking the `Erledigt` header toggles sort order (offen zuerst ↔ erledigt zuerst); source order is the default. |
| FR-9 | Persistence | `localStorage`, versioned schema, written after every edit; corrupt or unavailable storage produces a visible, non-technical message and does not crash the app. |
| FR-10 | Offline | Saved lists and the UI work without a network connection. |
| FR-11 | Simplicity/a11y | Labelled form controls, semantic table, `aria-sort`, visible focus, no modal dialogs. During loading the results region is `aria-busy` and one polite status region announces phase changes. |
| FR-12 | Umkreis | The search form offers the KVS radii `-SAXONY-` (`[leer]`), `1`, `3`, `5`, `10`, `15`, `20`, `25`, `30` and `50` km; the selected value is sent to the API, validated, shown in the query summary and applied to both KVS searches. |
| FR-13 | Loading visibility | While a search runs the UI shows a spinner, textual hint, elapsed time, skeleton rows and an `Abbrechen` button. The animation is decorative and reduced-motion settings are respected. |
| FR-14 | Step progress | The API streams real progress phases; once totals are known the UI shows a step progress bar and text such as `Grundsuche: Detailseite 12/54 wird gelesen …`. Screen readers receive phase announcements, not every counted detail. |
| FR-15 | Android path | Production build is plain static HTML/CSS/JS so it can be wrapped (e.g. Capacitor) later. |

## 6. Data model

Source data and user edits are stored separately so a refresh can replace the former without touching the latter.

```ts
type DoctorId = string;                 // stable KVS detail key
type DoctorRecord = {
  id: DoctorId;
  name: string;
  address: string;
  phone: string;
  specialty: string;
  sourceTimes: string;                  // "Telefonische Erreichbarkeit (PT)" text
};
type UserEdits = {
  notes: string;
  timesOverride: string | null;         // null = use sourceTimes
  done: boolean;
};
type PlzList = {
  plz: string;
  doctors: Record<DoctorId, DoctorRecord>;
  edits: Record<DoctorId, UserEdits>;
  updatedAt: string;                    // ISO timestamp
};
type AppState = {
  version: 1;
  lists: Record<string, PlzList>;       // keyed by PLZ
};
```

A row shown in the table is `DoctorRecord + UserEdits`, with `zeiten = timesOverride ?? sourceTimes`.

## 7. Technical constraints and choices

- Toolchain: TypeScript + Vite + Vitest; vanilla DOM, no UI framework. Node is installed by the user (not by this repo).
- Tests are written before implementation (red → green → refactor). Pure domain logic is tested with no DOM; UI tests are added once a DOM test environment is available.
- The KVS search is a session-bound JSF/PrimeFaces POST form. Results are server-rendered with a `showDetail` POST button per row, not a plain link. A browser page cannot call it directly (CORS). The app therefore calls a small Express server that owns the KVS session; `DoctorSource` keeps the UI independent of that transport.
- No user data is sent to a server.

## 8. Open questions

1. Confirm FR-5 (refresh within a PLZ): keep edits for still-listed doctors, drop removed ones?
2. What is the stable doctor ID on the KVS detail page (LANR/BSNR or another key)?
3. Are we allowed to query/scrape the KVS page automatically, and how often?
4. Should the column labels stay exactly `Adress` and `Phone` as requested, or become German `Adresse` / `Telefon`?
5. How should the final app be packaged for Android (PWA vs. Capacitor wrapper)? Decide after v0.1 works.
