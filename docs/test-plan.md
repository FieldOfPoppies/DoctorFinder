# Test Plan

Tests are written before implementation. Names below are the intended test cases, ordered by iteration. Iterations 1–4 are implemented; 34 tests pass.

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
25. `mergeDoctors` deduplicates by id and keeps PT times from the filtered search.
26. `SnapshotSource.search` returns only doctors whose address PLZ matches, without mutating the snapshot.
27. The bundled snapshot contains only pilot PLZs, at least one PT timespan, and 21 doctors for `01187`.

## Acceptance checks (manual)

- Notes, times and `Erledigt` survive page reload.
- Two PLZs keep separate lists.
- Refresh keeps edits and removes doctors no longer listed.
- App is usable with keyboard only and with large text.
- `npm test` and `npm run build` pass after every iteration.
