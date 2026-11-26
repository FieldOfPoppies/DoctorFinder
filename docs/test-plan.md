# Test Plan

Tests are written before implementation. Names below are the intended test cases, ordered by iteration. Iterations 1–9 are implemented; 75 tests pass.

## Iteration 1 — domain basics (no DOM)

1. `validatePlz` accepts `01067`; rejects empty, fewer/more than 5 digits and non-digits.
2. `makeRow` uses `timesOverride` when set and `sourceTimes` when it is `null`.
3. `sortRows` leaves source order untouched by default.
4. `sortRows` with `doneFirst` puts `done === true` rows first and keeps relative order inside each group.
5. `sortRows` with `doneLast` puts `done === false` rows first.

## Iteration 2 — state and persistence mapping

6. `createEmptyState` returns a valid v1 state with no lists.
7. `mergeRefresh` adds new doctors for a PLZ and keeps edits for ids still present.
8. `mergeRefresh` drops doctors no longer returned for that PLZ (assumption FR-5).
9. `mergeRefresh` does not affect another PLZ's list.
10. `updateEdits` changes only one doctor's notes/times/done and leaves other edits intact.
11. `parseState` accepts a valid saved state and rejects/ignores corrupt JSON and unknown versions.

## Iteration 3 — source adapter and fixtures

12. `FixtureSource.search` returns the expected doctors for a known PLZ.
13. `FixtureSource.search` returns an empty array for an unknown PLZ.
14. Saved KVS HTML snapshot → parser yields the expected `DoctorRecord` values, including "Telefonische Erreichbarkeit (PT)".

## Iteration 4 — UI (requires DOM test environment)

15. Rendering a PLZ list shows all seven headers in the specified order.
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
38. Manual: search `01187`, filter by name, export CSV/JSON, edit notes/times and reload.

## Iteration 8 — Umkreis dropdown

39. `UMKREIS_OPTIONS` and `umkreisLabel` cover the KVS values from `[leer]` to `50 km`.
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

## Acceptance checks (manual)

- Notes, times and `Erledigt` survive page reload.
- Two PLZs keep separate lists.
- Refresh keeps edits and removes doctors no longer listed.
- App is usable with keyboard only and with large text.
- `npm test` and `npm run build` pass after every iteration.
