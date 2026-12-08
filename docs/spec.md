# DoctorFinder — Product Specification

Status: v0.23 — 2026-11-30. Implemented with live KVS data; decisions marked "assumption" still need confirmation.

## 1. Goal

A very simple, German-language web page that helps a person keep track of phone calls to psychotherapists found via the KV Sachsen doctor search. The person enters a postal code (PLZ), sees a list of therapists, adds notes, corrects phone availability times, and records the call outcome. Everything is saved on the device.

## 2. Users and design constraints

The intended users may struggle with complex tasks. The UI must therefore:

- show one task at a time: enter PLZ → see results → edit an entry;
- use one primary action per screen ("Suchen" / "Aktualisieren");
- use plain German labels, large tap targets, high contrast and no jargon;
- avoid modals, nested menus, hidden state and unexplained icons;
- give immediate, visible feedback ("Gespeichert", "Keine Einträge gefunden");
- work with keyboard and screen reader (labelled inputs, `aria-sort`, semantic table).

## 3. Scope

In scope:

- PLZ search for psychotherapists on `https://frigg.kvs-sachsen.de/arztsuche/`;
- multi-page results and per-doctor detail pages as the source of phone availability;
- a desktop table with exactly these columns, in this order: `Status`, `Notizen`, `Zeiten`, `Name`, `Adress`, `Phone`, `Fachgebiet`; on narrow screens the same results and edits are presented as cards;
- notes, editable times as a multiline field, an explicit call outcome select, sorting by done/not done, a grouped filter panel and visible active-filter chips;
- local persistence with one global doctor/edits registry and one view per PLZ;
- CSV export/import as a local backup of user edits;
- a static HTML build that can later run on Android.

Out of scope:

- booking appointments, placing calls within the app (phone links open the device handler), calendars or reminders;
- other doctor types, other regional KV sites, multiple PLZ per search;
- accounts, sync, server-side storage of user data;
- overwriting `Zeiten` overrides or `Status` during CSV import without an explicit import action.

KVS Sachsen only covers Saxony, so PLZs outside that region cannot return results. The KVS page warns that psychotherapeutic services normally require the "Genehmigungspflichtige Leistungen" filter; per decision this app selects only `Psychotherapeut` and ignores that extra filter in v0.1.

## 4. User flow

1. Open the page. If a PLZ was used before, its saved list is shown.
2. Enter a 5-digit PLZ, optionally choose an `Umkreis`, and press "Suchen".
3. The app loads the therapists for that PLZ from KVS Sachsen, streams progress, and shows the table.
4. For each row the user can type notes, correct multiline `Zeiten`, and set `Status`. A `Warteliste` row additionally lets the user mark `Selbst anrufen`. Edits are saved immediately.
5. The user can click the `Status` column header to toggle sorting between "offen zuerst" and "erledigt zuerst", or use the grouped status filter.
6. Entering another PLZ opens that PLZ's own list; a doctor found there under the same identity reuses the same edits.
7. Refreshing a PLZ replaces the doctor data while keeping edits for doctors still present.
8. The user can export the full active list as CSV and later import that file to restore notes, times and `Status`.

## 5. Functional requirements

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-1 | PLZ input | Accepts exactly 5 digits; other input shows a short German error and no search is started. |
| FR-2 | Load doctors | Given a PLZ and optional `umkreis`, `HttpSource.search(plz, umkreis)` calls `GET /api/doctors?plz=…&umkreis=…`; the server checks every non-default selection against fresh KVS options in the search session and uses its updated ViewState. An unavailable or malformed radius returns a German validation error (400); discovery failure returns 502. A default search skips radius discovery. On success the API returns `{ plz, umkreis, fetchedAt, doctors }` with `name`, `address`, `phone`, `specialty`, `sourceTimes`. PT times are read from each doctor's detail page. KVS result-limit errors such as `Zu viele Suchergebnisse gefunden … mehr als 100 Treffer` are shown to the user. |
| FR-3 | Table | Renders the seven columns in the specified order, one row per doctor, with a stable composite key. |
| FR-4 | Per-PLZ lists | Each PLZ has its own ordered list of doctor ids; switching PLZ never shows another PLZ's rows. Edits are global by doctor id. |
| FR-5 | Refresh within a PLZ | Matching doctors keep their `notes`, `timesOverride` and `outcome`; doctors no longer returned are removed from that PLZ's list but stay in the global registry. |
| FR-6 | Notes | Typing in `Notizen` persists without an extra save button; value survives reload, refresh and PLZ switch. |
| FR-7 | Zeiten | Prefilled from the detail page's "Telefonische Erreichbarkeit (PT)". The editable field is styled like plain cell text, sizes to the longest line, shows one timespan per line, stores semicolon-separated values, and user edits survive refresh and reload. |
| FR-8 | Status | Labelled select per row with `Offen`, `Abgelehnt`, `Erledigt`, `Warteliste`, `Termin vereinbart` and `Nicht Erreicht`; state persists; clicking the `Status` header toggles done/not-done sort order; source order is the default. |
| FR-9 | Persistence | `localStorage`, versioned schema, written after every edit; corrupt or unavailable storage produces a visible, non-technical message and does not crash the app. |
| FR-10 | Offline | Saved lists and the UI work without a network connection. |
| FR-11 | Simplicity/a11y | Labelled form controls, semantic table, `aria-sort`, visible focus, no modal dialogs. During loading the results region is `aria-busy` and one polite status region announces phase changes. |
| FR-12 | Umkreis | Both layouts discover selectable KVS values and labels in upstream order via `GET /api/radii?plz=…` for a valid five-digit draft PLZ, including restored criteria. Discovery waits 400 ms after input; obsolete results cannot affect another PLZ or profile. Pending or invalid PLZ disables radius choice; pending discovery blocks unverified non-default searches. Keep the prior selection only if the new response supports it. Otherwise reset to `-SAXONY-` (`[leer]`), including on retryable lookup errors. PLZ-only search remains available on discovery failure. Discovery does not alter displayed results or persist options. |
| FR-13 | Loading visibility | While a search runs the UI shows a spinner, textual hint, elapsed time, skeleton rows and an `Abbrechen` button. The animation is decorative and reduced-motion settings are respected. |
| FR-14 | Step progress | The API streams real progress phases; once totals are known the UI shows a step progress bar and text such as `Arztdetails 12/54 werden gelesen …`. A separate completed line shows the found pages, e.g. `✓ 8 Ergebnisseiten gefunden`. Screen readers receive phase announcements, not every counted detail. |
| FR-15 | Android path | Production build is plain static HTML/CSS/JS so it can be wrapped (e.g. Capacitor) later. |
| FR-16 | CSV backup | `CSV export` writes all doctors in the active PLZ list, in stored order and with canonical `Zeiten`, regardless of text/weekday/status filters or sort mode; columns are `Erledigt`, `Status`, `Notizen`, `Zeiten`, `Name`, `Adress`, `Phone`, `Fachgebiet`. `CSV import` accepts comma or semicolon delimiters, parses quoted fields and line breaks, matches by name/address/phone, applies CSV notes, times and `Status` to matching doctors, reads legacy exports without `Status` from `Erledigt`, adds unknown doctors to the active PLZ or the PLZ in their address, and reports the German result or error. |
| FR-17 | Visible form labels | `PLZ`, `Umkreis` and `Telefonische Erreichbarkeit` selects/inputs have visible labels. |
| FR-18 | Zeiten filter and sort | For rows eligible under FR-43, the `Telefonische Erreichbarkeit` select keeps only doctors with a matching parseable entry for the selected weekday (FR-24), shows only that weekday's line(s) in the cell, highlights text-filter matches, and applies time-ascending order with currently reachable rows first (FR-44). The `Zeiten` header toggles ascending/descending start-time order with `aria-sort`, preserving the currently reachable group first. Effective filter and sort state is visible outside the table and can be cleared. |
| FR-19 | Profiles | The labelled profile selector lists active browser-local profiles. A new profile is created from a user-entered display name and starts with empty state; it stays selected until another profile is chosen. Deleting the selected profile moves it to an internal trash list, removes it from the selector, and selects another active profile or a fresh `Standard` profile. No user management, restore/empty trash UI, or server-side profile storage is included. |
| FR-20 | Readable cells | The labelled `Notizen` textarea wraps to the column width and automatically grows and shrinks from one line to fit the full note, including saved notes, pasted text and blank lines. It refits as the column width changes without internal scrolling or a textarea resize grip. All columns have labelled resize handles that can be dragged or operated with arrow keys; widths are local view state and do not alter export data. |
| FR-21 | Windows launcher | A double-clickable Windows batch script starts the app from its own folder, checks Node.js, installs dependencies on first run, builds the page, starts the production server on port 3000, and opens the browser automatically. Errors stay visible in the command window. |
| FR-22 | Windows distribution | A packager produces `release/DoctorFinder-Windows.zip` with the built UI, production-only dependencies, a pinned Windows Node runtime and license, a portable launcher, and short German instructions. The target Windows PC needs no Node.js/npm installation and only an internet connection for KVS searches. |
| FR-23 | Outcome filters | The grouped filter offers one option per status, with counts from the active PLZ list. The active status is shown in the active-filter summary (FR-28) with a clear action. |
| FR-24 | Robust Zeiten parser | The derived parser accepts full German weekday names and case-insensitive aliases `Mo`, `Di`/`Die`, `Mi`, `Do`, `Fr`, `Sa`, `So` with optional dots; weekday lists and ranges using `-`, `bis`, `–` or `—`, including wrapping ranges such as `Fr-Mo`; clocks `H:MM`, `HH:MM`, `HHMM`, `HMM`, `HH`, with optional `Uhr` and range separators `-`, `bis`, `–`; and several time groups in one line. Weekdays are expanded per time range, `24:00` and end-before-start are rejected, time-only lines are ignored for filters, and the raw line is preserved for projection once per matching line. |
| FR-25 | Address contact links | The `Adress` cell renders `Mail:` entries as labelled `E-Mail:` `mailto:` links and `Internet:` entries as labelled external links that open in a new tab with `rel="noopener noreferrer"`. Postal address, embedded phone numbers and other text remain readable on separate lines. A website is also derived from an email address whose domain is not a known public mail provider; the derived link uses `https://` and the root domain. An explicit `Internet:` link wins and suppresses a duplicate derived link. The canonical `Adress` string, stored state, identity and CSV stay unchanged. |
| FR-26 | CSV Phone header | CSV exports include the `Phone` header between `Adress` and `Fachgebiet`, matching the eight written fields. Imports still accept older exports whose header omitted `Phone` but whose rows contain the phone value after `Adress`. |
| FR-27 | Grouped filter panel | Free text, status and weekday controls are grouped in one visible `<fieldset>` with the legend `Filter`, in that order. Each control has a visible label or group label, and no action buttons sit beside the panel; CSV import/export remain in the top bar. |
| FR-28 | Active filter summary | A persistent summary below the filter panel shows `Keine aktiven Filter` or removable chips for `Freitext: „…“`, `Status: …`, `Wochentag: …` and the `Heute Erreichbar` preset when active. Each chip has an accessible remove button, `Alle Filter löschen` clears all filters, and a polite live region announces the current summary. |
| FR-29 | Free-text commit | The free-text input applies its trimmed value on Enter, on change/blur, and on the search input's native clear action; it does not filter on every keystroke. The applied value is shown in the active-filter summary. |
| FR-30 | CSV-only local export | The browser UI offers CSV as its only local backup export; no JSON export button, handler or download remains. The server API still returns JSON for plain clients, and stored profiles stay JSON in `localStorage`. |
| FR-31 | Filter panel width and legend | The filter fieldset spans the same content width as the table card below it. Its `Filter` legend is visually emphasized with bold weight and larger text than the other field labels. At wide viewports the three filter controls occupy equal-width columns, their widgets fill those columns, and their labels are top-aligned; narrow viewports stack them in one column. |
| FR-32 | Table width | The table uses a minimum width of `80rem` so all seven default columns are visible on wide screens, and the page container is widened to hold it. The filter panel and table card share the same container width; smaller viewports keep horizontal scrolling instead of squeezing columns. |
| FR-33 | Typed profile deletion confirmation | Clicking `Löschen` never deletes immediately; it reveals a labelled inline form with the active profile name as placeholder, a confirmation input, `Löschen bestätigen` and `Abbrechen`. Deletion proceeds only when the trimmed, whitespace-normalized typed value exactly equals the active profile name (case-sensitive); empty or mismatched input shows a German error and keeps the profile. `Abbrechen` hides the form without deleting, and creating or switching profiles closes any open confirmation. |
| FR-34 | Cross-profile import UI | `Profil import` offers other active profiles only and a labelled status selector with one choice per import: `Abgelehnt` (default each time the panel opens), `Erledigt` or `Nicht Erreicht`. The preview shows only rows matching the chosen status, with name, contact, `Notizen` and `Zeiten`. Changing status replaces the preview and checks all newly shown rows. If no rows match, the preview reports that for the chosen status and disables import. The user can unselect individual rows, cancel without changes, or import the selection without switching the active profile. |
| FR-35 | Cross-profile import effect | Only checked source rows that still match the chosen status are eligible for import. These rows match the active profile by composite doctor id. For matched doctors only empty target fields are filled: status `none` takes the selected source status, blank `Notizen` receive source notes, and a null `timesOverride` receives the source's effective `Zeiten` (nonblank override or source times). Unknown doctors are appended to the active PLZ list without replacing its existing rows, or to the source list PLZ or address-derived PLZ when no active PLZ exists, and receive all three fields. When changes are applied, the import persists once and reports the number of applied rows. |
| FR-36 | Profile import scope | The panel explains before the preview that one import applies only to checked rows of the chosen status, and that each additional status requires a separate import. The status selector is associated with this instruction. The confirmation button names the chosen status and the number of checked rows, updating after status or row selection changes. With no checked rows, the button explains why import is unavailable and is disabled. |
| FR-37 | Contact statuses | `Warteliste`, `Termin vereinbart` and `Nicht Erreicht` are distinct statuses in the row select and status filter. They do not count as done for sorting or CSV. `Warteliste` alone offers a `Selbst anrufen` checkbox, unchecked by default. The checkbox saves immediately and clears when the status changes. CSV keeps the same columns, representing the checked value as `Warteliste (selbst anrufen)` in `Status`; both values filter together as `Warteliste`. CSV import also accepts the previous label `Erneut anrufen`. |
| FR-38 | Status groups and legacy values | Two visually separate groups contain `Offen`, `Abgelehnt`, `Erledigt`; and `Warteliste`, `Termin vereinbart`, `Nicht Erreicht`. Each status button toggles independently and exposes its selection via `aria-pressed`. Rows match any selected status and must also match the other applicable filters. With no status selected, status does not restrict the results. One status chip lists all selected labels and clears the entire status selection; `Alle Filter löschen` also clears it. Legacy `Follow-up` entries load or import as `Offen`, retaining notes and times. `Sonstige erledigt` loads or imports as `Erledigt`. |
| FR-39 | Current Zeiten highlight | In both the editor and filtered view, underline displayed time ranges whose parsed weekday matches today and whose start ≤ current minute < end in `Europe/Berlin`, without an availability background fill. Each line with a highlight ends with one green, display-only `(jetzt)` label. A projection for another weekday is left unmarked. Update at minute boundaries and when hours are edited. Unparseable and blank hours are left unmarked. Highlighting filters and changes no data; FR-44 governs the separate row-order effect under a weekday filter, and updates do not interrupt editing. |
| FR-40 | Elapsed Zeiten ranges | Dim displayed ranges for today at or after their end minute in `Europe/Berlin`, using the same editor, projection and update rules as FR-39. If a visible line has at least one range for today and every range for today on that line has ended, dim the entire line and append one gray, display-only `(vorbei)` label. On mixed lines with active or upcoming ranges for today, dim only the elapsed ranges and keep `(jetzt)` if a range is active. Lines with only other weekdays are left unmarked. |
| FR-41 | Dismiss profile import | While the panel is open, clicking `Profil import` again or using the labelled close button in the panel's upper right closes it, even before loading a preview. Dismissing discards the preview and selection without saving or switching profiles, and returns focus to `Profil import`. The trigger exposes the panel's expanded state. Reopening starts with `Abgelehnt` and no preview. |
| FR-42 | Keep status-edited rows visible | Under a status or free-text filter, changing a visible row's status saves it immediately but keeps that row visible and editable, even if it no longer matches. Filter button counts reflect the saved statuses. Changing or clearing a filter, including toggling any status, or pressing Enter in the free-text field reapplies all filters to current values. A successful PLZ search or profile switch also ends the temporary visibility. |
| FR-43 | Status-aware phone availability | A weekday applies only to `Offen` and `Nicht Erreicht`. Other visible rows still obey free text but are not filtered or projected by weekday and appear after weekday-sorted rows in their original relative order. The weekday control stays enabled if the status selection includes either compatible status or is empty. If only incompatible statuses remain selected, the control is disabled and an active day is cleared along with its chip and time sort. A polite inline message names the remaining selected statuses without moving focus. There is no static explanation next to the selector. Re-enabling the control does not restore the old day. A row temporarily visible under FR-42 also remains visible under an active weekday until filters are reapplied. |
| FR-44 | Currently reachable rows first | While a `Telefonische Erreichbarkeit` filter is active, visible rows marked `(jetzt)` for the selected weekday appear above all other visible rows. Within each group the effective Zeiten sort order is unchanged; rows without a `(jetzt)` marker, including other weekdays and rows temporarily visible under FR-42, keep their relative order in their group. The grouping applies to both time-sort directions and to status sort, and is absent when no weekday is selected. When the current minute or edited hours change which rows are marked, the row order updates without replacing cells, losing focus/selection, saving data, or changing the filter state. |
| FR-45 | Motivation score cards | The query summary shows four score cards beside the left-aligned query content, or below it at narrow widths. They count the active PLZ list independently of filters and sort, update after edits, imports, searches and profile switches, and show `0` when no list is loaded. Each card is a keyboard-accessible toggle button named by its label and count, with visible focus and a pressed styling that does not rely on color. `Einträge`, `Angezeigt` and `Mit Zeiten` remain informational. The presets and selection behavior are defined below. |

Profile import scope follows the [GOV.UK Design System button guidance](https://design-system.service.gov.uk/components/button/#how-it-works) to describe the action in the button text, and [Nielsen Norman Group’s visibility-of-system-status heuristic](https://www.nngroup.com/articles/visibility-system-status/) to reflect the current selection immediately.

For FR-43, [Nielsen Norman Group’s guidance on immediate feedback](https://www.nngroup.com/articles/visibility-system-status/) supports an explicit reset rather than silently suspending a selected day that could later reappear. A weekday is quick to select again, so the reset uses a brief inline message instead of interrupting the status change with a confirmation. The message uses [`role="status"`](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) so assistive technology can announce it without a focus change.

### FR-45 score-card presets

| Card | Statuses counted and selected (OR) |
| --- | --- |
| `Angerufen` | `Abgelehnt`, `Erledigt`, `Warteliste`, `Termin vereinbart`, `Nicht Erreicht` |
| `Wartelisten` | `Warteliste` |
| `Termine` | `Termin vereinbart` |
| `Heute Erreichbar` | `Offen`, `Nicht Erreicht`, with at least one valid phone window today that has not ended |

- Activating an unpressed card replaces the status selection and clears both staged and committed free text and the weekday. Clearing an active weekday clears its time sort; other sort choices remain unchanged. The existing controls, chips, result count and live announcements update together. Reapplying filters ends FR-42 temporary visibility, so the shown count matches the card, including zero, without searching or saving edits.
- Only the last explicitly activated card is pressed. Activating it again clears its statuses and deselects it. Any effective manual filter change or clear-all deselects it; recreating the same statuses manually does not select it. Sorting and doctor edits preserve selection, and edits retain FR-42 visibility. Profile switches, reloads and workflows resetting filters (including a successful search's weekday reset) reset selection.
- At widths up to and including 700 CSS px, applying a preset focuses the results region and scrolls there once, with the active-filter summary and updated list or empty state at the destination. Reduced-motion preferences disable the scroll animation. Deselecting, manually filtering, updating counts or resizing does not trigger this navigation. Desktop activation does not move focus into the results or scroll.
- FR-46: `Heute Erreichbar` uses the existing Europe/Berlin availability clock and parsed phone ranges, including saved overrides. A window is eligible before it starts and while open, but not at or after its end. Missing or unparseable hours and other weekdays do not count. The card count ignores other filters. The preset adds a `Heute Erreichbar` chip, which clears the preset, and shows a specific empty message at zero. Counts update as the minute, list, status or hours change; selected results follow eligibility without interrupting an active hours edit. The temporary status visibility rules of FR-42 still apply.

## 6. Data model

Source data and user edits are stored globally so a refresh can replace doctor data without touching edits, even when the same doctor appears under another PLZ. Each PLZ list only stores the order of doctor ids.

```ts
type DoctorId = string;
type DoctorRecord = {
  id: DoctorId;
  name: string;
  address: string;
  phone: string;
  specialty: string;
  sourceTimes: string;
};
type Outcome = 'none' | 'otherDone' | 'declined' | 'waitlist' | 'appointment' | 'retry';
type UserEdits = {
  notes: string;
  timesOverride: string | null;
  done: boolean;
  outcome?: Outcome;
};
type PlzList = {
  plz: string;
  doctorIds: DoctorId[];
  updatedAt: string;
};
type AppState = {
  version: 2;
  doctors: Record<DoctorId, DoctorRecord>;
  edits: Record<DoctorId, UserEdits>;
  lists: Record<string, PlzList>;
};
type ProfileInfo = { id: string; name: string };
type TrashedProfileInfo = ProfileInfo & { deletedAt: string };
type ProfileCatalog = {
  version: 1;
  activeId: string;
  profiles: ProfileInfo[];
  trashed: TrashedProfileInfo[];
};
```

A row shown in the table is `DoctorRecord + UserEdits`, with `zeiten = timesOverride ?? sourceTimes`. `outcome` is the source of truth for status; `done` remains a compatibility projection, true for `otherDone` and `declined`. The optional `waitlistCall` flag applies only to `waitlist`. Stored items without `outcome` use the old done flag; a stored `followup` becomes `none`. Saved version 1 data is migrated to version 2 on load; invalid JSON or unknown versions produce empty state and a visible notice. Each profile has its own `AppState` under a separate localStorage key; a `ProfileCatalog` stores the active id, active profiles and internally trashed profiles. Existing legacy `doctorfinder.v1` data becomes the active `Standard` profile on first load.

`Zeiten` stays a raw string in storage and CSV. A derived parser (FR-24) expands weekday and time ranges into entries with the original line plus weekday and start/end minutes. Filtering, sorting and current availability highlighting use those derived entries without replacing stored text. Invalid or weekday-less ranges have no entries. While a weekday or matching text filter is active, the cell shows a read-only projection and an explicit `Alle Zeiten bearbeiten` action reveals the full editor so hidden lines cannot be overwritten accidentally.

## 7. Technical constraints and choices

- Toolchain: TypeScript + Vite + Vitest; vanilla DOM, no UI framework. Node is installed by the user (not by this repo).
- Tests are written before implementation (red → green → refactor). Pure domain logic is tested with no DOM; UI tests are added once a DOM test environment is available.
- The KVS search is a session-bound JSF/PrimeFaces POST form. Results are server-rendered with a `showDetail` POST button per row, not a plain link. A browser page cannot call it directly (CORS). The app therefore calls a small Express server that owns the KVS session; `DoctorSource` keeps the UI independent of that transport.
- No user data is sent to a server.

## 8. Open questions

1. Are we allowed to query/scrape the KVS page automatically, and how often?
2. Should the column labels stay exactly `Adress` and `Phone` as requested, or become German `Adresse` / `Telefon`?
3. How should the final app be packaged for Android (PWA vs. Capacitor wrapper)? Decide after v0.1 works.

## 9. Performance acceptance

Runtime and distribution requirements are tracked as PERF-1–PERF-6 in the [performance review](performance-review.md).

## 10. Continuous integration

| ID | Acceptance criteria |
| --- | --- |
| CI-1 | Every pull request targeting `main` runs a clean, lockfile-based install, the full automated test suite, and the production build (including type checking) on Windows. The same required check runs for code and documentation changes, without packaging or uploading an artifact. |
| CI-2 | A push to `main` that changes `src/**`, `server/**`, `server.ts`, or `index.html` tests the resulting commit before building and publishing `DoctorFinder-Windows.zip` on a regular GitHub Release visible under **Code → Releases**. Pushes without changes to those paths skip the release workflow. The release tag points to the packaged commit. Failed tests, packaging, or publication fail the run independently of the PR check. |
| CI-3 | Every PR targeting `main` independently builds and smoke-tests the production container on Linux. A push to `main` that changes a Windows release path or an additional container build/check input runs the same container check. The check uses no Azure credentials, does not publish an image, and does not change Windows ZIP publishing. |
| CI-4 | The container smoke readiness probe tolerates connection refusals and resets during startup. It retries within a bounded window, fails if the page never responds successfully, and runs the page, asset and API assertions only after readiness. |

## 11. Azure deployment pilot

| ID | Acceptance criteria |
| --- | --- |
| AZ-1 | A production container serves the built page and its JavaScript on the same port as the Express API. Nested non-API GET paths fall back to the built page; unknown API paths return JSON 404. The container smoke check verifies this without KVS calls or Azure credentials. |
| AZ-2 | The isolated Azure app serves the UI and API only to assigned Entra users. One assigned tester can stream and cancel a live KVS search through the HTTPS endpoint; an anonymous visitor and an unassigned user cannot use the API. |
| AZ-3 | Pilot notes and profiles remain browser-local on the pilot origin. No shared cloud store is created. |
| AZ-4 | The pilot deployment runs only on manual dispatch from `main`. It uses GitHub OIDC, serializes pilot deployments, builds the dispatched commit in the existing ACR and updates only the image in the existing single-revision Container App. |
| AZ-5 | The deployment summary records the commit, previous image reference, new image digest and target revision. Deployment fails if the new revision does not become the latest ready revision within the wait window or if anonymous requests to the page or API are not blocked or redirected to sign-in. |

## 12. Responsive layout and mobile preview

| ID | Acceptance criteria |
| --- | --- |
| MP-1 | `/?preview=mobile` opens with labelled sample results for Dresden `01067`. Searches in this mode use sample data only. Status and note edits survive reload in the same tab and are isolated from the normal app's saved data. |
| MP-2 | In both the regular app and the preview at widths up to 700 CSS pixels, results stack as one card per doctor without horizontal scrolling at 320–430 CSS pixels. Name and phone are prominent, the phone link uses `tel:`, and status, notes, hours and filters are usable. Wider screens retain the resizable desktop table. |
| MP-3 | The narrow layout offers a labelled sort control for the default order, status in either direction, and availability time in either direction. Resizing across the breakpoint preserves sort, filters and edits; the desktop header controls reflect the same sort state. |
| MP-4 | Every user-facing change supports the affected task on both layouts of the normal app. Controls can differ by layout, but both must allow the user to complete the task. Any exception requires the user's explicit approval and is recorded for the specific change. |
| MP-5 | At widths up to 700 CSS pixels, profile management starts collapsed on load and reload. The full-width `Profil` button is at least 44 CSS pixels high, names the active profile, shows a state-indicating chevron, exposes its expanded state and controlled content, and works by touch, Enter and Space with visible keyboard focus. Collapsed controls and open inline panels are hidden and cannot receive focus. |
| MP-6 | Expanding reveals the existing selector, create and delete actions, profile import, CSV import/export and their inline panels. The header name updates after selection, creation and deletion. Search, filters, sorting and doctor edits leave the disclosure state intact. Collapsing only hides the controls; it neither applies a preview nor confirms a deletion. Above 700 CSS pixels the existing controls and open panels are visible regardless of the mobile disclosure state. |
| MP-7 | On mobile, the expanded `Profil` header, selector, actions and create/delete forms share one bordered panel. The separate profile import preview uses matching panel styling. Controls wrap inside the panel at 320 CSS pixels, and the desktop top bar keeps its existing layout. |
| MP-8 | At widths up to 700 CSS pixels, the only search header between profile management and the form is the static level-one heading `Psychotherapeutensuche`. The desktop navigation, breadcrumb, dynamic heading and description are hidden and cannot receive focus. The footer has one keyboard-accessible `KVS-Sachsen-Arztsuche` link with the same destination and new-tab behavior as the desktop source link. Above 700 CSS pixels, including after resizing, the original desktop header and source link are shown instead. The preview still labels its sample data. |
| MP-9 | Near the mobile results, `Ergebnisse für PLZ …` identifies the displayed list and includes its radius only when a non-default radius is known from a successful search. Draft inputs and failed or canceled searches do not change the context of retained results. Saved lists still restore without a radius on reload or profile switch. No context appears without a result list or while loading placeholders are shown. Search feedback, statistics, filters and cards retain their behavior. |
| MP-10 | At up to 700 CSS pixels, `Suchkriterien ändern` discloses the PLZ and Umkreis fields and shows the draft criteria for the next search, using current KVS radius labels and `[leer]` for the default or empty values. The toggle has a chevron, visible keyboard focus, a minimum 44 CSS pixel height, and an expanded state linked to the fields. Enter and Space toggle it without submitting or clearing edits. Collapsed fields are skipped by keyboard navigation. `Suchen` remains visible and submits the same form in either state. Above 700 CSS pixels the desktop form remains visible, and user edits survive resizing. |
| MP-11 | On mobile load or profile switch, the form starts with the profile's restored PLZ (if any) and the default radius; it is collapsed only when the required PLZ is valid. Radius loading, errors, and retry are accessible even when collapsed; the summary reflects the effective next-search radius, while displayed result context remains unchanged until search succeeds. A successful search collapses the fields and moves focus to the toggle if a field had focus. Invalid PLZ submission opens them and shows the existing error. Progress, cancellation and server errors remain available; failed or canceled searches, unrelated edits and profile disclosure toggles do not reset the criteria disclosure. |
| MP-12 | On mobile, the expanded `Suchkriterien ändern` header and its PLZ and Umkreis fields share one bordered panel styled like the expanded `Profil` panel. The fields wrap inside the frame at 320 CSS pixels. `Suchen` stays visible outside the frame. The frame is absent when collapsed and on desktop. |
| MP-13 | At widths up to 700 CSS pixels, one compact `X von Y Einträgen` line follows filters, active filters and sorting, immediately before the results or empty state. X is the shown count (including FR-42 temporarily visible rows) and Y is the active list total, including `0 von 0 Einträgen` for an empty list. Both update with the existing metrics and are preserved across resizing. The line can wrap at enlarged text sizes. Meaningful count changes are announced politely once without moving focus. Above 700 CSS pixels the three original metric boxes keep their placement and behavior. Only the current presentation is exposed to assistive technology. |
| MP-14 | When the filters are shown at widths up to 700 CSS pixels, the labelled panel presents `Status`, `Telefonische Erreichbarkeit` and `Freitext` directly in that visual and keyboard order, followed by the existing active-filter summary and `Sortierung`. The panel uses less vertical space; the sort label and select share a row when they fit and wrap otherwise. Both status groups keep their labels, counts and independent `aria-pressed` toggles. Status buttons wrap, are at least 44 CSS pixels high, visibly indicate selection without relying on color, and show keyboard focus. Controls remain usable without horizontal overflow at narrow widths and enlarged text. Above 700 CSS pixels the original layout and order return. Resizing preserves filter values and behavior, sort, and focus on shared filter controls. |
| MP-15 | At up to 700 CSS pixels, `Filter ändern` discloses the entire filter panel, initially collapsed. It shares the chevron, visible focus, touch target and expanded single-frame styling of `Suchkriterien ändern`. Enter and Space toggle the panel; collapsed controls are skipped by keyboard navigation. Active-filter chips, clearing and sorting stay outside the disclosure. Filter values and the disclosure state survive ordinary updates and resizing. If a filter field already has focus when entering mobile, the panel opens to keep that field accessible. Above 700 CSS pixels the filter fields are always visible in their desktop layout. |
| MP-16 | At up to 700 CSS pixels, the labelled `Notizen` field in each card fits the entire note inline, including wrapped words and trailing blank lines, with a one-line minimum plus padding and borders and no maximum or inner scrollbar. It fits on first render, reload, profile switch, import and result rerender, and refits when the available width or text changes. Resizing does not replace the editor, disturb its focus or selection, move the page explicitly, or change draft and autosave behavior. Above 700 CSS pixels the existing desktop editor layout applies. |
| MP-17 | At 320–700 CSS pixels, `Telefonische Erreichbarkeit` displays the complete hours in both the editor and weekday projection. At larger font sizes and when hours wrap, FR-39/40 decorations follow the range text and the line-end labels have room without covering text or other labels. Edits, minute updates and viewport changes preserve the raw value, editor focus and selection, filters, and FR-44 behavior. Above 700 CSS pixels the existing desktop presentation applies. |
