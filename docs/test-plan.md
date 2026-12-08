# Test Plan

Tests are written before implementation. Names below are the intended test cases, ordered by iteration.

## Performance review regression checks

- PERF-T1 (PERF-1): replace an in-flight search, deliver its stale progress/rejection, then cancel the still-visible replacement. Disconnect JSON and NDJSON clients during an upstream request.
- PERF-T2 (PERF-2): type multiple times in one editor, assert one save after idle; blur/switch/exit before idle and verify the latest edit is saved to its original profile.
- PERF-T3 (PERF-3): import duplicates and records across PLZs; verify order and edit precedence, then measure a synthetic large batch.
- PERF-T4 (PERF-4): use mocked requests and fake time to verify spacing across request types and immediate completion after the last response.
- PERF-T5 (PERF-5): toggle one projected editor; verify other rows retain DOM identity and schedule filtering/sorting remains correct.
- PERF-T6 (PERF-6): inspect Windows staging for the runtime module graph and absence of historical/client-only files; smoke-test the staged server.

## Iteration 1 — domain basics (no DOM)

1. `validatePlz` accepts `01067`; rejects empty, fewer/more than 5 digits and non-digits.
2. `makeRow` uses `timesOverride` when set and `sourceTimes` when it is `null`.
3. `sortRows` leaves source order untouched by default.
4. `sortRows` with `doneFirst` puts `done === true` rows first and keeps relative order inside each group.
5. `sortRows` with `doneLast` puts `done === false` rows first.

## Iteration 2 — state and persistence mapping

6. `createEmptyState` returns a valid v2 state with global maps and no lists.
7. `mergeRefresh` upserts doctors/edits globally and sets a PLZ's `doctorIds`.
8. `mergeRefresh` drops doctors no longer returned from that PLZ's `doctorIds` (FR-5).
9. `mergeRefresh` does not affect another PLZ's list.
10. `updateEdits` changes only one doctor's notes/times/done and leaves other edits intact.
11. `parseState` accepts v2, migrates v1 and rejects/ignores corrupt JSON and unknown versions.

## Iteration 3 — source adapter and fixtures

12. `FixtureSource.search` returns the expected doctors for a known PLZ.
13. `FixtureSource.search` returns an empty array for an unknown PLZ.
14. Saved KVS HTML snapshot → parser yields the expected `DoctorRecord` values, including "Telefonische Erreichbarkeit (PT)".

## Iteration 4 — UI (requires DOM test environment)

15. Rendering a PLZ list shows all seven headers in the specified order (`Zeiten` third).
16. Editing notes triggers a store write with the new value.
17. Ticking `Erledigt` updates the checkbox and store.
18. Clicking the `Erledigt` header toggles `aria-sort` and row order.
19. Invalid PLZ shows a visible German error and does not call the source.
20. Switching PLZ shows only that PLZ's rows.

## Iteration 5 — offline pilot snapshot

21. `plzFromAddress` finds a postcode in a detail-page address.
22. `doctorId` is stable for name/address/phone and changes when any of them changes.
23. `parseListPage` extracts row indices, detail buttons and paginator count from a saved KVS list page.
24. `paginatorHtml`/`paginatorState` extract the next table fragment and ViewState from a PrimeFaces AJAX update.
25. `mergeDoctors` deduplicates by id and keeps non-empty source times from duplicate records.
26. `SnapshotSource.search` returns only doctors whose address PLZ matches, without mutating the snapshot.
27. The bundled snapshot contains only pilot PLZs, at least one PT timespan, and 21 doctors for `01187`.

## Iteration 6 — live server

28. `searchFields` sets PLZ, Umkreis, unselected consultation type, `searchButton` and ViewState from the request arguments.
29. `actionUrl` strips `;jsessionid=…` from the KVS form action.
30. `paginationFields` builds the PrimeFaces AJAX request with `first`, `rows` and ViewState.
31. `HttpSource.search` calls `/api/doctors?plz=…` and returns the server's doctors.
32. `HttpSource.search` surfaces the server's German error message.
33. The UI shows a German error when the live source fails.
34. Manual: `npm run dev`, `GET /api/doctors?plz=01187` returns 21 doctors; invalid PLZ returns HTTP 400.

## Iteration 7 — PoC-inspired layout

35. The page shows the top bar, breadcrumb, query summary, metric strip, filter toolbar and table card from the PoC.
36. The text filter reduces visible rows and updates the `Angezeigt` metric while `Einträge` stays unchanged.
37. `HttpSource` records the server's `fetchedAt` value for the footer.
38. Manual: search `01187`, filter by name, export CSV, edit notes/times and reload.

## Iteration 8 — Umkreis dropdown

Historical baseline; the fixed-list check and live result counts are superseded by RAD-T01–04 below.

39. `UMKREIS_OPTIONS` and `umkreisLabel` cover the KVS values from `[leer]` to `50 km` and omit the rejected `1 km`.
40. `searchFields` sends the requested `searchForm:distance_input` and defaults to `-SAXONY-`.
41. `enableUmkreisFields` builds the PrimeFaces `itemSelect` request; `ajaxViewState` reads the updated ViewState.
42. `HttpSource.search` sends `umkreis` in the query string; the UI passes the selected dropdown value and shows its label.
43. Manual: invalid radius returns HTTP 400 with `Ungültiger Umkreis.`; `01187` returns 21 doctors with the default radius and 53 doctors with `3 km`.

## Iteration 9 — Loading visibility and real progress

44. `progressLabel` describes connect, list and detail steps with counts when available.
45. `progressAnnouncement` announces phase changes without every counted detail.
46. `progressPercent` reports percentage only when a total is known.
47. `HttpSource` requests NDJSON, forwards progress events and records `fetchedAt` from the result event.
48. `HttpSource` passes an `AbortSignal` to `fetch`.
49. `HttpSource` surfaces streamed error events and rejects invalid bodies.
50. The UI shows a loading panel, decorative spinner, hint, elapsed time, skeleton rows and `aria-busy` while a search is pending.
51. `Abbrechen` aborts the running source request and clears the busy state.
52. Streamed progress updates the progress bar and visual detail text without filling the live status region with every detail.
53. Manual: `curl -N -H 'Accept: application/x-ndjson' 'http://localhost:3000/api/doctors?plz=01187&umkreis=3'` streams progress events before the result; a plain request still returns one JSON object.

## Iteration 10 — global doctor registry

54. `createEmptyState` returns version 2 with `doctors`, `edits` and `lists`.
55. `mergeRefresh` upserts global doctors/edits and stores only `doctorIds` per PLZ.
56. `updateEdits(state, id, patch)` works without a PLZ argument and preserves other edits.
57. `parseState` migrates version 1 lists into the global registry and merges duplicate edits.
58. UI keeps notes when the same doctor is returned by a new search or found under another PLZ.

## Iteration 11 — CSV backup import

59. `parseDoctorCsv` reads the exported columns into `CsvDoctor` records.
60. `parseDoctorCsv` keeps commas, quotes and line breaks inside quoted fields and accepts semicolon delimiters.
61. `parseDoctorCsv` rejects a file without the expected columns.
62. UI import applies CSV notes to matching doctors, including replacing an existing local note.
63. UI import adds unknown CSV doctors to the active PLZ or the PLZ in their address, and reports the count.
64. UI import shows the German error from an invalid CSV file.
65. UI import applies CSV `Zeiten` and `Erledigt` to matching doctors and shows the imported times.

## Iteration 12 — Zeiten and form labels

66. The table headers are `Erledigt`, `Notizen`, `Zeiten`, `Name`, `Adress`, `Phone`, `Fachgebiet`.
67. The `Zeiten` cell is a plain-styled textarea that displays semicolon-separated times on separate lines and sizes rows/cols to the content.
68. Editing the multiline `Zeiten` field stores semicolon-separated `timesOverride`.
69. The `Umkreis` select has a visible label and only offers selectable options for the current PLZ (see RAD-T01–04).

## Iteration 13 — KVS errors and clearer progress

70. `parseKvsError` recognizes the KVS "Zu viele Suchergebnisse" page and returns the German limit message.
71. The UI shows the KVS result-limit error text instead of an empty result.
72. Streamed `details` progress carries the found page count; the UI shows `✓ N Ergebnisseiten gefunden` and `Arztdetails` as the current step.

## Iteration 14 — Zeiten weekday filter and time sort

73. `parseZeiten` reads full German weekdays and `HH:MM-HH:MM Uhr` ranges into start/end minutes.
74. `parseZeiten` ignores aliases such as `Mo` that are outside the first-iteration format.
75. `projectZeiten` keeps only lines for the selected weekday.
76. `projectZeiten` keeps only lines matching the free-text filter.
77. `hasWeekdayZeit` and `zeitenSortKey` use the earliest matching parseable entry.
78. `sortRows` orders by start time in both directions and keeps unparseable times last.
79. The UI weekday select filters rows, projects cell lines, shows an active chip and sets ascending `aria-sort`.
80. The UI text filter projects and highlights only matching `Zeiten` lines.
81. The `Zeiten` header toggles ascending/descending start-time order.

## Iteration 15 — complete exports

82. CSV export ignores text/weekday filters and sort order, writes all active-PLZ rows in stored order, and keeps canonical `Zeiten`.
83. JSON export also includes all active-PLZ rows while a filter is active (superseded by iteration 26; local JSON export was removed).

## Iteration 16 — browser-local profiles

84. `parseProfileCatalog` reads a valid catalog and replaces an invalid one with a fresh `Standard` catalog.
85. `addProfile` trims names, rejects duplicates case-insensitively, and makes the new profile active.
86. `trashActiveProfile` moves the active profile into `trashed`, removes it from `profiles`, and selects the next profile or a supplied replacement.
87. `BrowserStorage` migrates legacy `doctorfinder.v1` data into the active `Standard` profile and no longer loads the legacy key.
88. `BrowserStorage` keeps state separate across create, select and delete, retaining trashed state keys but never loading them.
89. The UI lists profiles, creates a named empty profile, switches to an existing profile, and deletes the active profile into the internal trash.

## Iteration 17 — readable notes and adjustable columns

90. The `Notizen` field is a labelled, soft-wrapping textarea (see case 195 for sizing).
91. Each table column has a labelled resize handle.
92. Arrow keys on a handle change that column's width and the width survives later re-renders.

## Iteration 18 — explicit call outcome and follow-ups view

93. `isOutcome` accepts only the four supported outcome values.
94. `parseOutcome` reads internal values, German labels and legacy `Erledigt` fallback.
95. `doneForOutcome` treats only `none` as open.
96. `parseDoctorCsv` reads the `Status` column and falls back to `Erledigt`.
97. `makeRow` exposes `outcome` and maps legacy done rows to `otherDone`.
98. `parseState` adds outcomes to version 2 edits written before the status feature.
99. `updateEdits` keeps `done` and `outcome` consistent in both directions.
100. `mergeEdits` preserves a done outcome during version 1 migration.
101. The table shows `Status` instead of `Erledigt`.
102. Changing a row status saves the outcome, updates the visible tag and keeps the four labelled options.
103. The segmented filter shows only the selected outcome, exposes counts and an active chip, and can be cleared.
104. The pinned `Follow-ups` button toggles the same outcome filter and shows its count (superseded by iteration 23; the shortcut was removed as redundant).

## Iteration 19 — robust Zeiten parser

105. `parseZeiten` expands weekday aliases and lists such as `Mo,Die,Mi,Do,Fr`.
106. `parseZeiten` reads weekday ranges with `bis`, `-`, `–` and `—`.
107. `parseZeiten` wraps weekday ranges such as `Fr-Mo` across the weekend.
108. `parseZeiten` applies several time groups in one line and reuses the preceding weekday group.
109. `parseZeiten` accepts compact and short clocks such as `0800`, `800`, `8`, `08` and `830`.
110. `parseZeiten` accepts case-insensitive aliases with trailing dots.
111. `parseZeiten` ignores `24:00`, end-before-start and weekday-less ranges.
112. `projectZeiten` returns a multi-entry line once for a matching weekday.
113. `hasWeekdayZeit` and `zeitenSortKey` use expanded weekday entries.
114. The UI projects a combined `Zeiten` line once for a matching weekday.

## Iteration 20 — address contact links

115. `parseAddress` splits postal address lines from `Mail:` and `Internet:` entries without changing the raw string.
116. `parseAddress` builds `mailto:` links for mail entries and normalizes bare `www.` links to `https://`.
117. `parseAddress` preserves explicit `http://` and `https://` links and rejects non-web schemes.
118. The UI renders `E-Mail:` and `Internet:` links with safe external-link attributes.
119. The UI keeps postal address and embedded phone text readable on separate lines.

## Iteration 21 — CSV Phone header

120. The exported header contains `Phone` between `Adress` and `Fachgebiet`.
121. An old export with a seven-column header and eight-cell rows imports phone and specialty correctly.

## Iteration 22 — derived practice websites

122. A non-public email domain yields a `Website:` link using `https://` and its root domain.
123. A subdomain in the email address resolves to the registrable root domain, including multi-label suffixes.
124. Broad public provider domains, including subdomains, yield no derived website.
125. An explicit `Internet:` entry suppresses a duplicate derived website.
126. The UI renders the derived website as a safe link that opens in a new tab.

## Iteration 23 — grouped filter panel

127. The free-text, status and weekday controls are inside one fieldset whose legend is `Filter`. The weekday select is visibly labelled `Telefonische Erreichbarkeit` (FR-17).
128. The free-text input has a visible `Freitext` label and the status group has a visible `Status` label.
129. The Follow-ups shortcut button is absent while the status filter still offers `Follow-up`.
130. The toolbar actions contain no filtering controls.

## Iteration 24 — free-text commit

131. Typing alone does not change visible rows or add a free-text chip.
132. Enter commits the trimmed free-text value and filters rows.
133. Blur/change commits the trimmed free-text value and filters rows.
134. Clearing the search input commits an empty free-text filter.

## Iteration 25 — active filter summary

135. The summary shows `Keine aktiven Filter` when no filter is active.
136. Free text, status and weekday each appear as a labelled removable chip when active.
137. Removing a chip clears only that filter and its widget value.
138. `Alle Filter löschen` clears all three filters and restores source order/time sorting behavior.
139. A polite live region announces the current active-filter summary.

## Iteration 26 — CSV-only local export

140. The UI has no JSON export button and no toolbar action beside the filter panel.
141. CSV export still includes every active-PLZ row while filters and sorting are active.

## Iteration 27 — filter panel layout

142. The filter fieldset has full width in the stylesheet, matching the table card below it.
143. The `Filter` legend uses bold weight and larger text than other field labels.
144. The three filter controls use equal-width columns at wide viewports, their widgets fill those columns, and narrow screens use a single-column fallback.

## Iteration 28 — aligned labels and full table width

145. The filter fields are top-aligned even when the status buttons wrap onto two lines.
146. The page container widens to hold the table and the table has an `80rem` minimum width.
147. The filter panel and table card remain co-aligned in the same page container.

## Iteration 29 — typed profile deletion confirmation

148. Clicking `Löschen` reveals a labelled inline confirmation form and does not delete the active profile.
149. An empty confirmation shows `Bitte den Profilnamen eingeben.` and keeps the profile.
150. A mismatched or differently cased confirmation shows `Der Profilname stimmt nicht überein.` and keeps the profile.
151. The exact active profile name moves the profile into the internal trash and selects the next profile.
152. `Abbrechen` closes the confirmation without deleting.
153. Creating or switching profiles closes any open confirmation form.

## Iteration 30 — cross-profile declined import

154. `BrowserStorage.loadProfile(id)` reads another profile's state without changing the active profile.
155. The declined preview returns only source rows with status `declined`, including notes and effective times.
156. Declined import fills only empty status, notes and times fields on matching target doctors.
157. Declined import adds unknown doctors and applies status, notes and times to them.
158. The UI source selector lists other active profiles and excludes the active profile.
159. The preview shows only `Abgelehnt` source rows with checked checkboxes.
160. Unselecting a preview row excludes it from the applied import.
161. Canceling the import leaves the active profile unchanged.
162. Importing persists once, closes the panel, renders and reports the applied count.

## Iteration 31 — preserve active PLZ list on import

163. Importing unknown doctors appends them to the active PLZ list without replacing the previously loaded rows.
164. After importing from another profile, the active PLZ table still shows every previously loaded row plus the imported additions.
165. Creating a profile, fetching a PLZ list, then importing declined rows from another profile preserves the fetched rows and applies the import.

## Iteration 32 — profile import status selection

166. With mixed source statuses, switching from `Abgelehnt` to `Sonstige erledigt` replaces the checked preview rows; confirming imports only completed rows with their original status, notes and times (FR-34, FR-35).
167. Switching to a status without matches clears prior rows, reports the selected status and disables confirmation; switching back restores the matching rows, and reopening defaults to `Abgelehnt` (FR-34).
168. Confirmation skips a checked row if its source outcome no longer matches the selected status (FR-35).

## Iteration 33 — communicate profile import scope

169. Before previewing, the panel explains that each additional status requires a separate import and associates that hint with the status selector (FR-36).
170. In a mixed source profile, the confirmation button names the current status and checked count. Unchecking rows updates the count; clearing the last check explains why the action is disabled, and checking a row re-enables it (FR-36).

## Contact statuses (FR-37)

- Select `Warteliste`, toggle `Selbst anrufen`, and confirm the row keeps both values after reload. Moving to another status hides and clears the checkbox. Each status filter shows only its matching rows; both waiting-list variants appear together.
- Export the active list and parse it again: new statuses and the waiting-list checkbox round-trip.

## Grouped statuses (FR-38)

- Verify labels are in the requested order. Load an old profile or CSV with `Follow-up` and verify `Offen` plus the original notes and times.

## Current Zeiten highlighting (FR-39)

171. With a fixed summer date in Germany, only the current weekday's active time range is marked, even when a line includes other intervals. The highlight moves at the start/end boundaries without changing row order, focus or saved data.
172. The existing text and weekday projections keep their displayed lines and matches; only a range that is both displayed and active is marked. Changing the editor's hours updates the highlight immediately.
173. Manual: Confirm the marker lines up with the current time text in the editor and projected view, including when scrolling within an edited field.
174. Manual: A line with multiple active ranges shows one green `(jetzt)` at the end, in both the editor and projected view. The label disappears once no ranges on that line are active and is absent from edited values and CSV export.
175. At a range's end minute it dims and its label becomes `(vorbei)` if no other ranges for today on the line are active or upcoming. Mixed lines show `(jetzt)` while a range is active; another weekday's ranges stay undimmed. At midnight, statuses update for the new weekday (FR-40).
176. Manual: A line marked `(vorbei)` is dimmed from the weekday through the end of the schedule text. In a mixed line only elapsed ranges are dimmed; active ranges have a green underline and no availability background fill (FR-39, FR-40).

## Profile import improvements

177. From a mixed-status source, select `Nicht Erreicht` and confirm that the preview and saved import include only matching rows, retaining their status, notes and times (FR-34, FR-35).
178. Close the panel via its close button or `Profil import` before and after previewing. Verify it collapses without saving or switching profiles, focus returns to `Profil import`, and reopening shows `Abgelehnt` with no preview (FR-41).

## Status edits while filtered (FR-42)

179. Under `Offen` and `Nicht Erreicht`, change an open row to `Abgelehnt`. It keeps focus, stays editable through a sort, and saves a note. The `Offen` count reflects the saved status; unrelated declined rows stay hidden. Toggle off `Offen` to reapply the remaining status filter and hide the edited row, then select `Abgelehnt` and verify both its status and note.
180. Under a free-text search for `offen`, changing the only match to `Abgelehnt` leaves it visible until Enter reapplies the same query and shows the empty result.

## Status-aware phone availability

181. Select a weekday and combine `Offen` and `Nicht Erreicht`. Add each incompatible status and confirm the day and its chip remain until both compatible statuses are deselected. Then verify the day, chip and time sort are cleared; the control is disabled, feedback is visible in a polite status region, and focus stays on the toggled button. Re-enable the control without restoring the old day (FR-43).
182. In a mixed view, verify only `Offen` and `Nicht Erreicht` are narrowed, projected and sorted by weekday; other statuses retain their full schedules and relative order and remain subject to free text (FR-43).
183. Manual: At narrow and wide widths, use the keyboard to select a weekday and then an incompatible status. The reset message names the selected status and appears next to the field without static helper text; a screen reader announces the reset without moving focus, and the disabled selector is skipped (FR-43).
184. Under `Offen` and a weekday, change a visible row to `Abgelehnt` and confirm it stays visible with the day still selected. Add `Nicht Erreicht` to reapply filters without losing the day, then leave only `Abgelehnt` selected and confirm the day and chip are reset with the polite message (FR-42, FR-43).

## Currently reachable rows first (FR-44)

185. With the current weekday selected, a row whose displayed range is marked `(jetzt)` appears above earlier-starting rows without that marker; switching the Zeiten sort direction keeps the current group first and reverses order only inside each group (FR-39, FR-44).
186. Selecting another weekday or clearing the filter removes the priority grouping and restores the normal time or source order (FR-43, FR-44).
187. At a minute boundary or after editing hours, rows enter or leave the current group without replacing cells, changing focus/selection in an open editor, saving data, or changing filter chips (FR-39, FR-44).

## Motivation score cards (FR-45)

188. `scoreCounts` counts every non-`Offen` row as called, `Warteliste` rows as waiting lists, `Termin vereinbart` rows as appointments, and currently or later callable `Offen` and `Nicht Erreicht` rows as reachable today.
189. The query-summary section renders a labelled four-card list to the right of its left-aligned content with German labels and numeric values; an empty active PLZ list shows four zeros.
190. Changing a visible row's status updates the score cards immediately without applying filters, changing row visibility or saving data twice (FR-42, FR-45).
191. Searching another PLZ, importing doctors and switching profiles recompute the score cards from the active PLZ list only.
192. Manual: at wide widths the four score cards remain in one row on the right of the query summary while breadcrumb, heading, description and PLZ form stay left; at narrow widths the cards move below that content without covering it. Verify label/count and pressed state in the accessibility tree, visible focus, and native Enter/Space activation.

### Score-card shortcuts ([#22](https://github.com/FieldOfPoppies/DoctorFinder/issues/22))

- SC-T1 (FR-45): Each preset replaces existing filters, clears staged text, updates controls/chips/announcements and matches the live count including zero; no search or save. Switching cards replaces the preset; toggling off clears statuses.
- SC-T2 (FR-38, FR-43, FR-45): Manual status, committed text, weekday, status-chip removal and clear-all each deselect independently. Manually matching a preset does not select it. Removing an active weekday clears its time sort; unrelated sort is preserved.
- SC-T3 (FR-42, FR-45): Sorting and edits keep the selection; an edited row remains temporarily visible until reapplying filters. Profile switch, reload and successful search reset selection.
- SC-T5 (FR-46): With a fixed Berlin clock, verify current and later windows, exact end, other weekdays, missing or invalid times and statuses. Check the card and preset on mobile and desktop, including the chip, minute changes, edited hours and zero results.
- SC-T4 (FR-45): In `/?preview=mobile`, check 320 for fit. At 390 and 700, keyboard and pointer activation focus and scroll once to results with the filter context visible, including zero matches. Verify reduced motion. At 701 and 1440 verify no automatic scroll or focus transfer. Resize across the breakpoint while a card is active; confirm state persists without a navigation jump. Deselect and manually filter without jumping.

## Multi-select status filter (FR-38)

193. Select `Offen` and `Nicht Erreicht`: both buttons are pressed, both labels appear in the summary, and matching rows from either status appear subject to free text. Toggle either off without clearing the other, then toggle off the last status to remove the status restriction.
194. With several statuses selected, clear the status chip to clear every selected status without removing other filters. `Alle Filter löschen` resets all status buttons as well as the other filters.

## Auto-sizing notes (FR-20)

195. Browser: load a saved multiline `Notizen` value with blank lines and a long unbroken word. Verify it fits the column and the full text is visible without a scrollbar or resize grip. Paste a longer note, then clear it and verify the textarea grows and shrinks back to one line without losing focus. Widen and narrow the column and verify the note refits each time.

## CI merge gate acceptance

- CI-T1 (CI-1): Open a PR against `main`, including a docs-only change. Confirm `Test and build` runs and succeeds without uploading an artifact.
- CI-T2 (CI-1): On a test PR, intentionally fail a test or the production build. Confirm the required check fails and blocks merging once `main` is protected.
- CI-T3 (CI-2): Merge a passing PR that changes `src/`, `server/`, `server.ts`, or `index.html` and confirm **Code → Releases** lists a published Windows release with `DoctorFinder-Windows.zip` under **Assets**. Verify the tag points to the `main` commit tested by the run and the bundled launcher starts the app on Windows without a separate Node installation. Rerun the successful workflow and confirm it does not create a duplicate release.
- CI-T4 (CI-2): On a test repository, make packaging fail or omit the ZIP. Confirm the run fails and no published release is created for that run.
- CI-T5 (CI-2): Merge a PR with only documentation, test, or CI changes. Confirm PR CI runs but no Windows package run or release is created. A later PR mixing one of those changes with an application source change should still trigger a release.

## Container and Azure pilot

- CI-T6 (CI-3): Open a PR targeting `main`. Verify both the existing Windows PR check and `Build and smoke-test container` run, without publishing or using cloud credentials. A source change that reaches `main` runs both the existing Windows package and the container check; a Dockerfile-only change only runs the container check on `main`.
- CI-T7 (CI-4): Run the workflow readiness command against a local test endpoint that resets the first connection and returns HTTP 200 on the next. Verify it succeeds; against an endpoint that continually resets connections it must fail within the retry window.
- AZ-T1 (AZ-1): Build and run the image, then run `node scripts/smoke-production.mjs http://127.0.0.1:3100`. The root page and its JavaScript must load, and a nested non-API path must serve the same page. An invalid search must receive JSON 400 without contacting KVS; an unknown API path must receive JSON 404.
- AZ-T2 (AZ-2): Follow the [Azure runbook](azure-pilot.md) to test anonymous, unassigned and assigned access to the page and API, then check live search progress and cancellation on the pilot hostname.
- AZ-T3 (AZ-3): Enter a dummy note on the pilot site. Verify it survives reload in the same browser profile but does not appear at `localhost` or in a fresh browser profile after sign-in.
- AZ-T4 (AZ-4): Validate the workflow definition has only `workflow_dispatch`, a `main` guard and a single pilot concurrency group. After OIDC setup, dispatch from `main`; confirm the image is built in ACR from the run's commit and the Container App's runtime settings are preserved.
- AZ-T5 (AZ-5): Verify the summary identifies the previous image and the digest and name of the new revision. Verify that an older ready revision cannot satisfy the wait, and that an anonymous HTTP 200 on either checked route fails the workflow. On Azure, confirm the new revision serves traffic and complete AZ-T2.

## Desktop and mobile acceptance

- MP-T1 (MP-1): Open the preview with empty session storage. Confirm two sample rows and no live API requests; edit a status and note, reload, and confirm the edits persist only in the preview.
- MP-T2 (MP-2): In desktop Chromium device mode, check the normal page with search results and the preview at widths of 320 and 390 CSS pixels. Check for horizontal overflow, change a status, edit a note, try a filter, and inspect the call link without dialing. Switch to a wide viewport and confirm the same edits and filters apply to the table.
- MP-T3 (MP-3): Sort by time on the narrow layout and confirm the row order. Widen the viewport and confirm the matching header sort is active; reverse it from the table and return to the narrow layout to verify the control reflects the change.
- MP-T4 (MP-4): For each user-facing change, exercise the affected task on the normal page at about 390 CSS pixels and at a wide desktop width (e.g. 1440). Check layout changes at 320 as well. Check the controls, feedback and keyboard or touch interactions relevant to the change; confirm nothing essential is clipped or unreachable. Run a real iPhone Safari check when changing touch interactions, text entry, phone links or file import/export and a device is available. Record widths, browsers, and any unverified platforms or explicitly approved scope exceptions. Device emulation and sample data are useful for layout checks but do not verify iPhone-specific behavior or live search.
- MP-T5 (MP-5, MP-6; [#19](https://github.com/FieldOfPoppies/DoctorFinder/issues/19)): In `/?preview=mobile` at 390 and 700, confirm the header names `Standard` and starts collapsed; check its target size, visible keyboard focus, Enter/Space and touch activation, expanded/collapsed accessibility state, and that Tab skips collapsed controls. Check the layout at 320. Resize while collapsed to 701 and 1440: desktop controls and any open panel are available and the disclosure is hidden. Return to mobile and reload: the header starts collapsed with the saved name.
- MP-T6 (MP-6): In the UI test, create and switch profiles, then open a typed deletion confirmation and collapse; verify no storage changes. Reopen, confirm, and verify the header follows the active profile. In the mobile browser preview, also collapse and reopen an import preview without applying it, confirm import explicitly, try CSV export and re-import, and verify the disclosure stays in its current state during search, filter, sort and doctor edits.
- MP-T7 (MP-7): At 320, 390 and 700 CSS pixels, expand `Profil` and verify the header and newly revealed controls read as one panel. Open the create and delete forms and verify they stay within its edges. Widen to 701 and 1440 and verify the panel styling does not affect the desktop toolbar.
- MP-T8 (MP-8; [#20](https://github.com/FieldOfPoppies/DoctorFinder/issues/20)): In `/?preview=mobile` at 390 and 700 CSS pixels, check that only `Psychotherapeutensuche` appears above the form and the sample-data notice is still visible elsewhere. Tab to the footer link, activate it, and verify its original URL and new-tab behavior; Tab must skip the hidden desktop link. Check for clipping at 320. Resize to 701 and 1440 and back: only the appropriate heading and link are visible at each width.
- MP-T9 (MP-9): Exercise an empty profile, a saved PLZ list without a radius, and a successful search with a radius. The heading stays static. Verify context is hidden during loading, updates on success, and remains accurate after editing draft inputs or a subsequent failed/canceled search. Switch profiles and verify PLZ context follows the restored list without borrowing a radius. In the browser, check progress/errors, statistics, filters and results at phone and desktop widths.
- MP-T10 (MP-10, MP-11; [#21](https://github.com/FieldOfPoppies/DoctorFinder/issues/21)): In `/?preview=mobile` at 390 and 700, verify the saved PLZ starts collapsed, `[leer]` reflects the default radius, and `Suchen` runs the displayed query. Check touch, Enter, Space, focus outline and target height; Tab skips collapsed fields. Expand and edit both fields; check the summary against the unchanged result context, and collapse and reopen without submitting. At 320 check for clipping; at 701 and 1440 verify the original layout and resize both ways without losing edits.
- MP-T11 (MP-11): In UI tests check saved, absent and invalid PLZs across profile switches, the exact submitted values, validation feedback, and focus returning to the toggle on success. Exercise pending progress, cancellation and errors, and verify filter, sort and doctor edits leave the disclosure alone.
- MP-T12 (MP-12): In the preview at 320, 390 and 700 CSS pixels, expand `Suchkriterien ändern` and confirm its header and both fields share a frame matching the expanded `Profil` panel, with no clipping and `Suchen` outside it. Collapse it and resize to 701 and 1440 to verify the frame is absent and the desktop fields remain available.
- MP-T13 (MP-13; [#23](https://github.com/FieldOfPoppies/DoctorFinder/issues/23)): In `/?preview=mobile` at 320, 390 and 700 CSS pixels, verify that only the compact count is visible after the sort control and before rows or the empty state. Enlarge text at 320 and check the line can wrap without clipping or overflow. Resize a filtered list to 701 and 1440 and back: only the appropriate presentation is visible and accessible and counts and filters stay intact. Check polite count changes without duplicate count announcements or focus movement.
- MP-T14 (MP-13, FR-42): In UI tests check unfiltered, partial, no-match and empty counts, including temporarily visible status-edited rows. Verify updates after clearing or reapplying filters, searching, importing and switching profiles. Unchanged counts should not rewrite the live text.
- MP-T15 (MP-14; [#24](https://github.com/FieldOfPoppies/DoctorFinder/issues/24)): In a UI test switch between mobile and desktop with active status, weekday and text filters and a non-default sort. Verify both control orders, existing control values, result rows and focus on the shared filter fields through the switch. Existing filter tests cover FR-23, FR-27, FR-38 and FR-42–44.
- MP-T16 (MP-14): In `/?preview=mobile` at 320, 390 and 700 CSS pixels, verify the compact order, both status groups and counts, 44 CSS pixel status targets, visible focus, and the non-color pressed indicator. Tab from status through weekday, text, active-filter actions and sorting. Enlarge text at 320 and verify controls wrap without clipping or horizontal overflow. Resize with active filters to 701 and 1440 and back, checking desktop order, retained values and sort. Repeat the affected layout checks on the normal route with results.
- MP-T17 (MP-15): Verify the mobile filter panel starts collapsed and opens under a labelled button without clearing filters. Chips and sort remain visible when collapsed. Check keyboard activation, focus, touch size, and a single enclosing frame matching `Suchkriterien ändern` at 320, 390 and 700 CSS pixels. Resize through 701 and wide desktop with active filters and verify the desktop panel is always visible.
- MP-T18 (MP-16; [#27](https://github.com/FieldOfPoppies/DoctorFinder/issues/27)): Run the Chromium layout regression in `tests/browser/mobile-notes.mjs` against `npm run dev`. It covers compact sizing, paste and deletion, saved notes with trailing blank lines and long words, and selection through resizing at 320, 390, 700, 701 and 1440 CSS pixels in the preview. It also checks CSV import, profile switching, filter/sort rerenders and desktop editing on the normal route. With Playwright installed locally (`npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`), run `node tests/browser/mobile-notes.mjs` (optionally pass the dev server URL).
- MP-T19 (MP-16): In the preview and on the normal route with results, check the one-line minimum, edit and paste multiline text, clear it, and reload. Switch profiles, import a multiline note and use filters and sorting to rerender. Resize/rotate with a selection in the note: confirm the same editor stays focused and all lines fit. At 701 and 1440 verify the desktop layout and shared notes editing. Repeat text entry and rotation on iPhone Safari when available.
- MP-T20 (MP-17, FR-39/40): With Thursday hours `Die, Do: 13–14 Uhr`, verify the editor and Thursday projection render one display-only label that changes from `(jetzt)` at 13:30 Berlin time to `(vorbei)` at 14:00, without changing hours or saving. Verify the editor's layout copy also tracks unmarked and empty lines after edits. Existing FR-39/40 and FR-44 tests cover mixed ranges, other weekdays and sorting.
- MP-T21 (MP-17, optional browser check): At 320, 390 and 700 CSS pixels, repeat MP-T20 with a wrapped range, multiple lines and enlarged text. Check that the labels fit and do not overlap hours or one another, and that underlining and dimming follow each wrapped line. Resize through 701 and 1440 to check desktop presentation, retained filter state, and focus/selection in the open editor. Use synthetic data.

## Acceptance checks (manual)

- Notes, times and `Status` survive page reload, refresh and a doctor appearing under another PLZ.
- Two PLZs keep separate lists but reuse the same global doctor edits.
- Refresh keeps edits and removes doctors no longer listed from that PLZ.
- `01187` with `50 km` shows the KVS result-limit error instead of an empty table.
- Notes, `Zeiten` and `Status` edited in an exported CSV file appear on the matching doctors after import.
- CSV import also works into empty local storage when addresses contain a PLZ.
- `Zeiten` shows full lines of plain text in the third column without an oversized editor box.
- Importing `ZeitenExample.csv` and selecting `Dienstag` keeps only Tuesday lines and orders those doctors by start time.
- A combined line such as `Mo-Fr 8:00-9:00 und Die: 14:00-15:00` is projected once for `Dienstag`, wrapping ranges include the weekend, and time-only lines do not affect weekday filters.
- With a filter active, CSV export still contains every doctor for that PLZ and the full `Zeiten` text.
- Legacy data appears as the `Standard` profile; a newly created named profile starts empty; switching profiles restores the matching list; clicking `Löschen` only deletes after the exact profile name is typed, then selects another one and never reloads the trashed data.
- Long `Notizen` wrap and grow to show all lines; header handles can widen or narrow columns by mouse or arrow keys without changing exported data.
- On Windows, double-clicking `start-doctorfinder.bat` builds, starts and opens the app; first run installs dependencies; failures keep the window visible.
- `npm run package:windows` produces a zip with bundled runtime, production dependencies, built UI, portable launcher, German instructions and Node license; the recipient needs no Node/npm install.
- With another active profile containing `Abgelehnt`, `Erledigt` and `Nicht Erreicht` rows, use the keyboard to switch between the statuses in `Profil import` and verify the preview never mixes them. Unselecting a row skips it, blank target fields are filled, unknown doctors are appended to the active PLZ list without replacing the loaded rows, and the active profile stays selected.
- Select `Termin vereinbart` and verify only matching rows show; clearing its status chip removes the status filter.
- App is usable with keyboard only and with large text.
- `npm test`, `npm run typecheck` and `npm run build` pass after every iteration.
## Postcode-dependent radius discovery (#47)

- RAD-T01 (FR-12): Parse the sanitized `01187` and `01917` partial responses, preserving value, label and order. Skip disabled choices; distinguish empty/disabled selects from missing markup, JSF errors or missing ViewState.
- RAD-T02 (FR-2, FR-12): Verify lookup makes only the initial GET and paced itemSelect POST. API rejects invalid PLZ and unsupported selections (including options removed after discovery); valid searches use the fresh ViewState. Verify HTTP/stream errors and default search without discovery.
- RAD-T03 (FR-12): Validate HTTP adapter responses and cancellation. Verify UI debounce, bounded cache, retry, late-response rejection, retention and reset, and startup/profile switching without changing displayed result context.
- RAD-T04 (MP-10, MP-11): At phone (390 and 320 CSS px) and wide desktop (1440 CSS px), verify discovery, disabled control, accessible status/retry, and search. On mobile verify the collapsed summary, keyboard navigation and focus; on desktop verify visible fields and restored PLZ criteria.
