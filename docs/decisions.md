# Architecture Decision Records

## ADR-001 — Fixtures first, scraper later

Date: 2026-11-25. Status: accepted.

Context: the KVS page is a session-bound JSF/PrimeFaces form; a static HTML page cannot call it (CORS), and its markup may change.

Decision: build the UI and tests against saved, sanitised KVS snapshots first. Put all data access behind `DoctorSource` and add an HTTP proxy adapter later.

Consequences: the app is testable and offline-capable immediately; real-data behaviour is delayed and the proxy needs its own tests and a decision on permission/frequency of requests.

## ADR-002 — One independent list per PLZ

Date: 2026-11-25. Status: superseded by ADR-011.

Context: users may track calls in more than one area.

Decision: `AppState.lists` is keyed by PLZ; each list holds the ordered doctor ids for that area. Switching PLZ switches the whole view.

Consequences: simple mental model; edit sharing by doctor identity was added in ADR-011.

## ADR-003 — TypeScript + Vite + Vitest, vanilla DOM

Date: 2026-11-25. Status: accepted.

Context: the user prefers Node; no UI framework is needed for one form and one table; the target is a plain HTML page that may later run on Android.

Decision: no React/Vue; keep domain logic in pure TypeScript modules and use tiny DOM render functions. Vite builds static output; Vitest runs unit tests.

Consequences: small bundle and few dependencies; UI state updates are manual, so keep rendering centralised.

## ADR-004 — Separate source data from user edits

Date: 2026-11-25. Status: accepted.

Context: refreshing a PLZ replaces doctor data but must not delete notes, corrected times or call status.

Decision: store `DoctorRecord` and `UserEdits` maps separately and join them only in the view model. Since ADR-011 both maps are global, not nested inside a PLZ list.

Consequences: refresh is a pure merge keyed by doctor id; an edit override of `null` means "use the source value".

## ADR-005 — German UI, literal column labels

Date: 2026-11-25. Status: superseded by ADR-018.

Context: target users are German-speaking and the request listed exact column names.

Decision: UI strings are German; column headers originally were exactly `Erledigt`, `Notizen`, `Zeiten`, `Name`, `Adress`, `Phone`, `Fachgebiet`.

Consequences: consistent with the request and puts editable phone availability next to notes; "Adress"/"Phone" are not idiomatic German and are listed as an open question in the spec.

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

Consequences: `01187` with `3 km` returns 53 results after deduplication instead of 21 with `[leer]`. The UI labels the select and omits `1 km` because KVS rejects it; valid radii are passed through to KVS.

## ADR-010 — Honest loading state with streamed progress

Date: 2026-11-26. Status: accepted.

Context: a live KVS radius search walks many result and detail pages and can take one to two minutes. A static "Suche läuft …" text gives no useful feedback, skeletons alone overstate what is already loaded, and a fake percentage would be misleading. WCAG users need a clear busy state and restrained live-region announcements.

Decision: keep `/api/doctors` as the single endpoint and negotiate `Accept: application/x-ndjson`. The server emits real `progress` events for connect, list and detail pages, followed by one `result` or `error` event; plain clients still receive JSON. The UI shows a spinner, hint, elapsed time, `Abbrechen` button and a progress bar once totals are known, marks the results region `aria-busy`, and announces only phase changes through one polite status region. Once the list phase is finished, the progress event carries the found page count and the UI shows it as a separate completed line with a checkmark. The wording `Arztdetails` is used instead of `Detailseite`.

Consequences: users see both that work is happening and what step is running, and can cancel an expensive search. KVS result-limit pages are turned into a visible German error instead of an empty list. The NDJSON parser and event types add a small amount of client/server complexity. Progress percentages are omitted until KVS totals are known, so the UI never invents completion. Research: https://www.nngroup.com/articles/progress-indicators/ , https://www.nngroup.com/articles/skeleton-screens/ , https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22.html .

## ADR-011 — Global doctor registry with composite id

Date: 2026-11-26. Status: accepted, supersedes ADR-002.

Context: notes and `Zeiten` disappeared after a new search. Edits were nested inside each PLZ list and keyed by a stored id; a changed KVS key or a doctor found under another PLZ made them unreachable. The user proposed a global list keyed by name.

Decision: keep global `doctors` and `edits` maps keyed by the composite id hash of name+address+phone. Version 2 `lists[plz]` stores only `doctorIds` and `updatedAt`. `parseState` migrates version 1 by merging all list-local doctors/edits into the global maps. Raw names are not used as keys because they are not unique.

Consequences: edits follow a doctor across searches and PLZs; refresh no longer loses notes because of a changed stored id. A changed name/address/phone still creates a new identity, so CSV backup import applies edits only when the composite identity matches.

## ADR-012 — CSV as a one-way edit backup

Date: 2026-11-26. Status: accepted.

Context: local storage can be cleared, and the user wants a simple backup path without a server account.

Decision: CSV and JSON export write all doctors in the active PLZ list in stored order, ignoring text/weekday filters and sort modes and keeping canonical `Zeiten`. CSV import accepts comma or semicolon delimiters, parses quoted fields and embedded line breaks, matches rows by the same composite identity, applies CSV notes, times and `Erledigt` state to matching doctors, and adds unknown doctors to the active PLZ or the PLZ parsed from their address.

Consequences: edits made in an exported file are actually restored on import, including a changed `Zeiten` value, and a backup can be imported into empty local storage. Backups stay complete while the table is filtered or sorted. Import intentionally replaces the editable fields for matching doctors, so users should keep a second copy before importing an older file. `Zeiten` is stored semicolon-separated in CSV but displayed one timespan per line in a plain, content-sized field.

## ADR-013 — Derived Zeiten projection with a strict first parser

Date: 2026-11-26. Status: partially superseded by ADR-019.

Context: the free-text filter matched the `Zeiten` string but left every workday visible. Users want to pick a weekday, see only that day's lines, and order doctors by start time. The user-provided `ZeitenExample.csv` shows a consistent KVS shape `Wochentag HH:MM-HH:MM Uhr`, while earlier test fixtures contain aliases such as `Mo` and `Mo–Fr`.

Decision: keep `Zeiten` as raw text in state and CSV. Derive parseable entries with a strict full-weekday `HH:MM-HH:MM Uhr` parser, sort by the earliest matching start time, and treat unparseable text as editable but not filterable/sortable. A labelled toolbar `Wochentag` select filters rows and projects cell lines; the `Zeiten` header toggles time order and exposes it with `aria-sort`. Active filter state appears outside the table with a clear action. Filtered cells show read-only highlighted lines plus `Alle Zeiten bearbeiten` instead of a textarea.

Consequences: the common KVS format gets predictable filtering and morning-to-afternoon ordering without a storage migration. Aliases can be added later in one pure parser module. Hidden lines are not overwritten because editing requires an explicit reveal, and CSV/JSON export stays canonical and unfiltered rather than exporting the projected view.

## ADR-014 — Browser-local profiles with an internal trash list

Date: 2026-11-26. Status: accepted.

Context: several people may use the same app URL and need separate lists, notes and `Zeiten`. The user explicitly does not want user management or server-side accounts in this iteration, and deleted profiles must not be loaded again.

Decision: keep a versioned `ProfileCatalog` in localStorage at `doctorfinder.profiles.v1` and write each profile's `AppState` under `doctorfinder.v1:profile:<id>`. Legacy `doctorfinder.v1` data is moved into the first active profile named `Standard`. New profiles are named by the user, start empty, and remain active until another is selected. Deleting the selected profile moves its catalog entry plus its data key into an internal trash list and selects another active profile, or creates a fresh `Standard` profile if none remain. There is no restore/empty-trash UI and no server transport for profile data.

Consequences: profiles are isolated per browser at the app URL, not per server user or device; clearing browser storage removes all profiles and trash. The trashed state key is retained as a safety net but is never listed or loaded. Because profile switching is local, the app saves pending edits before changing the active profile and resets view-only UI state (filter, weekday, sort and expanded times) after the switch.

## ADR-015 — Readable notes and adjustable table columns

Date: 2026-11-26. Status: accepted.

Context: the single-line `Notizen` input was too narrow for realistic notes, and long entries were hard to scan. The user wants about 50% more width with automatic line breaks and would like adjustable column widths.

Decision: render `Notizen` as a two-row soft-wrapping textarea with a 12rem minimum column width instead of the former 8rem single-line input. Use a fixed-layout `colgroup` with labelled resize handles on every header cell; handles support pointer dragging and ArrowLeft/ArrowRight, with Shift for larger steps and Home to reset a column. Column widths are view-only state for the current mount and never change stored or exported data.

Consequences: notes can contain several readable lines without horizontal scrolling, and users can widen or narrow any column locally. The handles add small focusable elements to the table headers, so tests and styles keep the header labels intact while exposing `aria-label` text for assistive technology.

## ADR-016 — Double-click Windows starter

Date: 2026-11-26. Status: accepted.

Context: a non-technical user should be able to start the app without typing commands in a terminal. The repo already requires Node 22+, a one-time dependency install, a Vite build, and a server that serves the built page.

Decision: add `start-doctorfinder.bat` at the repo root. The batch file changes to its own directory, checks Node.js, runs `npm ci` when `node_modules` is missing, builds with `npm run build`, sets `NODE_ENV=production`, starts `node server.ts`, and opens `http://localhost:3000` after a short delay. The launcher uses explicit `set` instead of `npm start` because that script uses POSIX environment-variable syntax. Failures keep the window open with an error message and pause.

Consequences: Windows users get a true one-click workflow after installing Node.js once; no system paths or global packages are changed. The script assumes port 3000 is free and the Node install is on `PATH`; manual `npm run dev` remains available for development.

## ADR-017 — Portable Windows distribution zip

Date: 2026-11-26. Status: accepted.

Context: the single-file launcher still asks the recipient to install Node.js and download dependencies. For distribution to a non-technical Windows user, the package should be self-contained and start by double-clicking one file.

Decision: add `npm run package:windows`, implemented by `scripts/package-windows.mjs`. It builds `dist/`, downloads a pinned official Windows x64 Node runtime, extracts it as `runtime/`, installs production-only dependencies with `npm ci --omit=dev`, copies the server TypeScript sources plus the built UI, writes a launcher that uses `runtime\node.exe`, and creates `release/DoctorFinder-Windows.zip`. `server.ts` now imports Vite dynamically only in development so production packages do not need dev dependencies. Node warnings are suppressed in the portable launcher because type stripping is an implementation detail.

Consequences: recipients unzip and launch without installing Node.js or npm; the package is larger but predictable and offline-installable. The zip targets 64-bit Windows and port 3000, still needs internet for live KVS searches, and keeps all user data in the browser profile as before. The `release/` directory is generated output and stays out of git.

## ADR-018 — Explicit call outcome instead of one done checkbox

Date: 2026-11-26. Status: accepted.

Context: a single `Erledigt` checkbox cannot distinguish a rejected doctor from one with a scheduled follow-up. The user wants to see all doctors where a callback was agreed without scanning free-text notes. WAI-ARIA's mixed checkbox represents a grouped selection, so reusing it for this semantic distinction would be misleading.

Decision: add `Outcome = 'none' | 'otherDone' | 'declined' | 'followup'` and store it in `UserEdits.outcome`. Keep `done` as a compatibility projection with `done = outcome !== 'none'`. Legacy checked rows become `otherDone` because there is no evidence for rejection or follow-up. CSV gains a human-readable `Status` column and keeps `Erledigt`; old CSV files still import through the legacy flag. The table header changes from `Erledigt` to `Status`, each row uses a labelled select, and a segmented `Alle | Offen | Follow-up | Abgelehnt | Sonstige` filter plus a pinned `Follow-ups` view act on the same field.

Consequences: follow-ups are filterable and countable without parsing notes, and status has visible text plus colour rather than colour alone. Existing saved data is migrated without losing information; ambiguous old "done" rows are deliberately labelled `Sonstige erledigt`. Sorting still treats every non-`none` outcome as done, so the old done-first behaviour remains. Research: https://design-system.service.gov.uk/components/tag/ , https://m3.material.io/components/segmented-buttons/guidelines , https://design-patterns.service.justice.gov.uk/patterns/filter-a-list/ , https://www.accessible-data-interfaces.com/core-aria-keyboard-navigation-for-data-uis/tabs-and-view-switchers-for-data-views/saved-views-menus-for-data-grids/ , https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/ .

## ADR-019 — Robust German Zeiten parser

Date: 2026-11-27. Status: accepted.

Context: ADR-013 made the common full-weekday KVS format filterable, but real notes also use `Mo`, `Die`, weekday lists, weekday ranges, `bis`, en/em dashes, compact clocks, `Uhr` omissions and several time groups in one line. The user confirmed that aliases, wrapping weekday ranges and multiple time groups should work, that time-only lines should be ignored for filters, and that invalid times should not be treated as parseable.

Decision: replace the single strict regular expression in `src/domain/zeiten.ts` with a token parser over semicolon/newline-separated raw lines. Recognize full weekdays and case-insensitive aliases `Mo`, `Di`/`Die`, `Mi`, `Do`, `Fr`, `Sa`, `So` with optional dots; expand lists and ranges (`-`, `bis`, `–`, `—`), including wrap-around; parse `H:MM`, `HH:MM`, `HHMM`, `HMM` and `HH` clocks with optional `Uhr`; accept several time ranges per line and reuse the preceding weekday group when a time range has no new weekday text. Emit one `ZeitEntry` per weekday × time range with the original line as `raw`, reject `24:00` and end-before-start, and ignore lines without a parseable weekday/time range. `projectZeiten` keeps the original line once when any expanded entry matches the selected weekday.

Consequences: weekday filtering, highlighting and time sorting cover the formats seen in practice without changing stored or exported `Zeiten`. Expansion is derived only, so CSV/JSON backups stay canonical and the editor never sees duplicated lines. Ambiguous text can still fail to parse and remains editable; the parser stays pure and unit-testable.

## ADR-020 — Derive contact links without changing canonical addresses

Date: 2026-11-27. Status: accepted.

Context: the KVS `Adress` field contains postal address, sometimes embedded phone numbers, and contact entries such as `Mail:info@...` and `Internet:www....`. `doctorId`, CSV matching, stored records and snapshot JSON all use that raw string, and several emails use public mail providers rather than a practice website. The UI should show clickable mail and web links without changing identity, imports or exports.

Decision: a pure `parseAddress` helper derives display-only parts from the canonical address. `Mail:` entries render as `E-Mail:` `mailto:` links. `Internet:` entries render as labelled external links that open in a new tab with `rel="noopener noreferrer"`; bare `www.` values get `https://`, explicit schemes are preserved, and non-web schemes are ignored. A further derived website uses `https://` plus the root domain of a non-public email domain against a broad, tested provider blocklist. An explicit `Internet:` link suppresses a duplicate derived link. No network or DNS lookup is performed.

Consequences: the canonical `Adress` value is untouched, so no state migration is needed. Public-provider domains never become misleading practice websites. Links are display-only, keeping search, CSV and identity deterministic and offline. The domain blocklist and URL normalization need table-driven tests for future providers and scheme edge cases. Research: https://design-system.service.gov.uk/styles/hyperlinks/ , https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/rel/noopener , https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Schemes/mailto , https://www.w3.org/WAI/ARIA/apg/patterns/link/ .

## ADR-021 — Correct CSV Phone header with legacy import support

Date: 2026-11-27. Status: accepted.

Context: exports wrote eight fields but declared only seven header columns because `Phone` was missing between `Adress` and `Fachgebiet`. The parser correctly rejected that header, so an older export could not be imported even though every row still contained the phone value.

Decision: add `Phone` to `CSV_COLUMNS` so future exports match their rows. When reading a header without `Phone`, `parseDoctorCsv` inserts the missing header at the position after `Adress` if the rows contain exactly one more cell than the header, so the existing phone and specialty cells line up again.

Consequences: new backups are self-describing, and older broken exports remain importable without guessing in ambiguous files. Files with genuinely unexpected column counts are still rejected as `Ungültige CSV-Datei.`.

## ADR-022 — Grouped filters with an active filter summary

Date: 2026-11-27. Status: accepted.

Context: user testing showed that the three filters were hard to find because free text was unlabelled, the status and weekday widgets were scattered in a toolbar, and only two of the active filters had visible chips. NN/g warns that continuous result updates disrupt users who set several criteria, while the Visa filter pattern calls for descriptive categories, an active summary at the top of results, individual clear controls and a clear-all action. GOV.UK/W3C guidance prefers visible labels and `fieldset`/`legend` grouping; Material chip guidance prefers a labelled chip set with explicit remove actions.

Decision: put free text, status and weekday in one `<fieldset>` with legend `Filter` and visible sublabels in that order. Commit free text on Enter, change/blur and native search-clear rather than every keystroke. Show a persistent active-filter summary below the panel with `Keine aktiven Filter` or removable chips for all three filters, a clear-all button, and a separate polite live announcement. Chips are buttons with explicit German names, not decorative tags. Widget types and stored data stay unchanged; filters remain view-only.

Consequences: users can find all filters in one labelled place and see what is currently narrowing the table, including typed text. Results no longer flicker on each keystroke, but the applied text appears only after the user finishes the field. More markup and tests are needed for chips, live announcements and clear behavior. Research: https://design.visa.com/patterns/filters/ , https://design-system.service.gov.uk/components/fieldset/ , https://www.w3.org/WAI/ARIA/apg/practices/names-and-descriptions/ , https://m3.material.io/components/chips/guidelines , https://m3.material.io/components/chips/accessibility , https://www.nngroup.com/articles/applying-filters/ .

## ADR-023 — Remove the redundant Follow-ups shortcut

Date: 2026-11-27. Status: accepted; supersedes the shortcut part of ADR-018.

Context: ADR-018 added a pinned `Follow-ups` button next to the toolbar actions. With the new labelled `Filter` group already containing a `Follow-up` status button and an active-filter chip, users now see two controls for the same state, and the shortcut sits outside the group where users were looking for filters.

Decision: remove the pinned `Follow-ups` button and its state wiring. Keep the `Follow-up` status option, the active status chip and the `Follow-ups` metric. JSON/CSV export actions remain the only toolbar actions.

Consequences: there is one obvious control per filter state and the metric still answers "how many callbacks are visible" without acting as a control. JSON export is now the only toolbar action; other export actions remain unchanged. Tests and documentation that treated the shortcut as a feature are updated or marked superseded.

## ADR-024 — CSV-only local export and full-width filter panel

Date: 2026-11-27. Status: accepted; supersedes the JSON export part of ADR-012 and the toolbar-action consequence of ADR-023.

Context: the UI offered both CSV and JSON downloads, but CSV is the only format users import back into the app; JSON uses the same rows in a form that cannot be restored through the UI. With the Follow-ups shortcut gone, the toolbar next to the filters contained only a JSON button, pushing filters into a narrower box. Users also asked for the filter box to match the table width and for the `Filter` legend to stand out more. Options considered: keep both exports and widen only the fieldset; hide the JSON button but leave its handler; or remove the local JSON export entirely while leaving the server API and persisted JSON untouched.

Decision: remove the `JSON` button, its listener and the local JSON download path. CSV remains the only user-facing backup export in the top bar. The filter fieldset fills the full content width of the page, matching the table card, and its legend uses bold 0.875rem text. No action buttons sit beside the filter panel.

Consequences: users get one unambiguous backup path and more room for filter controls. Historical JSON files and stored JSON state remain readable; the `/api/doctors` plain-client JSON response is unchanged because it is a transport concern, not a local export. Tests, README, spec, architecture and test-plan references to JSON export are updated, while earlier ADRs remain append-only history.

## ADR-025 — Typed inline confirmation for profile deletion

Date: 2026-11-27. Status: accepted.

Context: profile deletion moves data into an internal trash list with no restore UI, so an accidental click on `Löschen` is effectively permanent for the user. A plain yes/no confirmation would not prove that the user understood which profile was selected. The UI already uses an inline labelled form for profile creation, while a native browser prompt would be visually inconsistent and harder to style or test.

Decision: clicking `Löschen` reveals an inline labelled confirmation form instead of deleting. The user must type the active profile name exactly after trimming surrounding whitespace and collapsing internal whitespace; matching is case-sensitive. Empty or mismatched input shows a German error and leaves the catalog unchanged. `Abbrechen`, creating a profile, and switching profiles close any open confirmation and clear its input. The existing `trashActiveProfile` storage behavior remains unchanged after confirmation.

Consequences: accidental single-click deletion is prevented without server-side state or accounts. The extra typed step costs a few seconds for intentional deletion. If profile renaming is added later, the confirmation must use the current display name at the time of deletion.

## ADR-026 — Cross-profile declined import with preview

Date: 2026-11-27. Status: accepted.

Context: doctors marked `Abgelehnt` in one browser-local profile cannot currently be reused in another without exporting CSV, switching profiles and re-importing into a different active PLZ. CSV import would also overwrite existing notes and times, which risks losing work already done in the target profile. The user requested a source selector, a preview with per-row selection, and import of status, `Notizen` and `Zeiten`. The user chose other active profiles only, declined-only preview rows, adding unknown doctors, and filling only empty target fields.

Decision: add a read-only `AppStorage.loadProfile(id)` method and a pure `src/domain/profileImport.ts` module. The UI offers every active profile except the current one, previews only source rows with outcome `declined` with all checkboxes initially checked, and applies unchecked exclusions before a single persist. Matching uses the global composite doctor id. Matched target rows receive source values only where status is `none`, `Notizen` is blank, or `timesOverride` is null; unknown doctors are added to the active PLZ, falling back to the source list PLZ or address-derived PLZ, and receive all three fields. The source profile and active profile selection are unchanged.

Consequences: users can reuse declined decisions without a CSV round trip and without overwriting existing target work. The storage interface gains one read method, so test doubles must implement it. Unknown doctors may enlarge the active list, and stale source states are normalized by `parseState` during read. Rejected alternatives were CSV-only import (no preview or source selector), overwriting all fields (data loss), skipping unknown doctors (user rejected), and offering trashed profiles (user rejected).

## ADR-027 — Append imported doctors to the active PLZ list

Date: 2026-11-27. Status: accepted.

Context: after importing declined rows, the active PLZ table showed only the imported line instead of the previously loaded results. `mergeRefresh` intentionally replaces a PLZ list with a freshly fetched result set, but reusing it for one imported doctor also replaced the entire active list. Re-fetching the PLZ restored the expected rows, confirming that stored doctor records and edits were intact and only the list membership was lost.

Decision: keep `mergeRefresh` as the refresh replacement primitive for KVS searches. In `importDeclinedDoctors`, append unknown doctors by rebuilding the target PLZ list from its existing doctor ids plus the imported record before calling `mergeRefresh`. Each appended doctor is deduplicated by composite id, and the list `updatedAt` advances normally.

Consequences: imports preserve the currently loaded list and can add several unknown rows in one operation. Fetching a PLZ still replaces stale rows with the current KVS result set. The helper is local to the import domain module, so the storage format and search behavior remain unchanged. Rejected alternatives were changing `mergeRefresh` globally (would break refresh semantics) and mutating `state.lists` directly (would bypass doctor/edit registry invariants).

## ADR-028 — Separate PR checks from Windows packaging

Date: 2026-11-30. Status: accepted.

Context: protected `main` needs a required PR check, and Windows downloads should be built from the resulting `main` commit.

Decision: run tests and the production build as one required PR check. On pushes to `main`, rerun tests on the exact commit before packaging and uploading its ZIP. Use [GitHub's built-in auto-merge](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/automatically-merging-a-pull-request) for per-PR opt-in rather than giving CI merge permissions.

Consequences: the PR check is independent of runtime downloads and artifact uploads, unlike gating merges on packaging. Packaging-only failures can first surface after merge. Testing again on `main` costs runner time but verifies the commit being packaged. Downloads expire and do not create a GitHub Release.

## ADR-029 — Add concrete contact statuses to the existing list

Date: 2026-11-30. Status: accepted; extends ADR-018.

Decision: use three explicit, filterable statuses for waiting-list entries, booked consultations and retries. Keep the waiting-list call as a flag instead of a second waiting-list status, so both cases can be filtered together. Keep existing `Follow-up` entries as stored rather than guessing which of the new statuses applies.

Consequences: the existing selector and filters gain three options. The `Selbst anrufen` flag only applies to waiting-list rows and round-trips through the existing CSV status column. All three statuses remain active for done sorting.

## ADR-030 — Remove legacy Follow-up and group status filters

Date: 2026-11-30. Status: accepted; supersedes the retention rule in ADR-029.

Decision: remove `Follow-up` from the selectable statuses. Map legacy entries to `Offen` because the old value alone cannot identify one of the three new contact statuses. Keep `otherDone` stored as before and use `Erledigt` for its label. Present general and contact statuses in separate groups under one single-selection filter.

Consequences: old profiles and CSVs still load with notes and times intact; old `Follow-up` entries can be classified manually using the new statuses.

## ADR-031 — Publish Windows packages as GitHub Releases

Date: 2026-11-30. Status: accepted; supersedes the artifact-only distribution in ADR-028.

Context: Actions artifacts expire and do not appear under **Code → Releases**, where users look for Windows downloads.

Decision: keep automatic packaging on `main` and publish the ZIP with [`gh release create`](https://cli.github.com/manual/gh_release_create), targeting the tested commit with a tag based on the workflow run number. The CLI uploads the ZIP before publishing. Keep PR CI read-only and grant release write access to the packaging job.

Consequences: Windows packages are available as release assets and do not expire under Actions retention. Each successful run adds a release and tag; reruns reuse the tag and leave completed releases intact. Manually tagging versions would require an extra step to distribute the builds already produced on `main`.

## ADR-032 — Header score cards for call progress

Date: 2026-11-30. Status: accepted; placement superseded by ADR-033.

Context: the user wants a motivating score in the upper right corner with doctors called, waiting lists, appointments and the number of options still available as `Offen` plus `Nicht Erreicht`. "Called" was ambiguous. The user confirmed that every doctor no longer `Offen` counts as called, including `Nicht Erreicht`, and that all counts come from the active PLZ list. GOV.UK advises using dashboards for a few frequently revisited high-level indicators with a clear hierarchy; Fluent 2 and Material Design advise consistent card containers and prioritizing key information by position and visual weight.

Decision: add a pure `scoreCounts(rows)` helper and four non-interactive, labelled cards in the top bar. `Angerufen` means `outcome !== 'none'`, `Wartelisten` means `waitlist`, `Termine` means `appointment`, and `Noch möglich` means `none` or `retry`. The cards ignore filters and sorting, show zeros without a list, and wrap on narrow viewports. The remaining-options card displays its definition.

Consequences: `Nicht Erreicht` deliberately contributes to both called and remaining by user decision; the cards describe the active PLZ rather than all saved profiles. No new storage, dependency or filter behavior is introduced. Research: https://brand.design-system.service.gov.uk/data/dashboards , https://fluent2.microsoft.design/components/web/react/core/card/usage , https://m2.material.io/design/communication/data-visualization.html .

## ADR-033 — Move score cards beside the query summary

Date: 2026-11-30. Status: accepted; supersedes the top-bar placement in ADR-032.

Context: after seeing the header cards, the user said they belong in the section below and should sit on the right side of that section's other content while the rest stays aligned left. The top bar is already dense with profile, import/export and navigation controls, so the score summary competes with actions there.

Decision: place the same four-card list in the query-summary section. Wrap the breadcrumb, heading, description and PLZ form in a left-aligned content column, and align the score list to the right in a flex row with that column. On narrow viewports the cards move below the content; labels, values, definitions and count sources from ADR-032 are unchanged.

Consequences: the score is still immediately visible without a search while no longer crowding the top bar. The query-summary section needs two-column responsive styling and DOM tests for placement; no state, persistence or count logic changes.

## ADR-034 — Combine status selections

Date: 2026-11-30. Status: accepted; supersedes only the single-selection rule in ADR-030.

Context: users want to see multiple statuses together, such as `Offen` and `Nicht Erreicht`.

Decision: keep the grouped buttons and let each toggle independently. A row matches any selected status, or all statuses if the selection is empty. Keep one status chip to summarize and clear the selection. Weekday filtering remains available if at least one compatible status is selected or if there is no status restriction.

Consequences: status buttons can be deselected individually while the summary chip clears the whole selection. The filter stays view-only.

## ADR-035 — Gate the Azure pilot at ingress

Date: 2026-11-30. Status: accepted for the pilot; production rollout is tracked separately.

Context: test hosted access for a few known users without changing the desktop release or storing user notes on the server.

Decision: deploy the existing Express app as one container in an isolated Azure resource group. Use [Container Apps authentication](https://learn.microsoft.com/en-us/azure/container-apps/authentication) and require Entra user assignment. Prefer this to adding an Express login flow or splitting the site and API: one origin preserves the existing API requests and lets the platform protect both.

Consequences: no application account or database is introduced. Tenant permissions are required, login does not isolate data within a shared browser profile, and KVS streaming still needs to be verified through the Azure ingress and auth layer.

## ADR-036 — Automate pilot releases with a federated Azure identity

Date: 2026-12-02. Status: accepted for the pilot.

Context: automate the working ACR quick build and Container App update without enabling deployment on push or storing a long-lived Azure credential in GitHub.

Decision: allow manual dispatch from `main` to a dedicated GitHub pilot environment and use [GitHub OIDC federation](https://learn.microsoft.com/en-us/azure/developer/github/connect-from-azure-openid-connect). Keep the ACR quick build instead of switching this iteration to building and pushing from the Actions runner. Update the existing app by image digest and keep provisioning outside routine deployments.

Consequences: GitHub and Azure administrators must set up the environment, federation and scoped roles once. The existing container smoke check remains independent; testing the exact deployed artifact is tracked in [AZP-05](azure-production-plan.md#azp-05--implement-and-rehearse-releases).

## ADR-037 — KVS-authoritative postcode radii

Date: 2026-12-08. Status: accepted. Supersedes the fixed-list portion of ADR-009.

Context: live PLZ `itemSelect` responses contain different `Umkreis` options for `01187` and `01917`. A global list offers unavailable choices; browser-side KVS calls cannot manage the upstream session, and a discovery result can go stale.

Decision: use the native select and ViewState from the KVS partial response. Discover options through the backend; debounce draft input by 400 ms and cache only successful options in a 32-entry, least-recently-used browser-memory cache with a 5-minute TTL. For each non-default search validate against a fresh itemSelect response in the search's own session. Commit NDJSON headers only after validation so an unavailable selection can return HTTP 400. Treat `-SAXONY-` as the explicit `[leer]` default without interpreting it geographically.

Consequences: draft lookups need two paced upstream requests on a cache miss. An option can disappear before submission; the API shows an explicit error instead of substituting a search. The default remains available during discovery failures. No options or session data are persisted.
