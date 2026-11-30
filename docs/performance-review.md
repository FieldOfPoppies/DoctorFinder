# Performance review — 2026-11-30

Baseline: 200 tests passed; production JavaScript and CSS totaled 17.85 kB gzipped. The main opportunities are runtime work and release staging.

| ID | Finding | Acceptance criteria |
| --- | --- | --- |
| PERF-1 | An aborted search can hide its replacement and clear its cancel controller. The JSON API ignores disconnects. | Only the current search can publish progress/results or clear loading. Disconnects cancel both API response modes. |
| PERF-2 | Every note/time input copies the edits map and synchronously reads the catalog and writes the full profile. | Rapid input is coalesced; pending changes flush on editor exit, profile transition, or page exit, to the originating profile. No extra save action or storage format change. |
| PERF-3 | CSV and profile imports repeatedly copy state and rebuild PLZ lists per row. A synthetic declined import took 0.41 s at 1,000 rows and 1.97 s at 2,000, excluding UI/storage. | Both imports batch map copies and append IDs once per affected list, retaining row order, duplicate handling, and existing edit precedence. |
| PERF-4 | Sequential KVS detail requests have a 250 ms wait after every row, including the last, and later pages can add a second wait. | Keep at least 250 ms between completion of one request and the next request in the same session, including redirects, with no duplicate or terminal waits. Cancellation interrupts pacing. |
| PERF-5 | Table rendering derives rows twice and repeatedly parses schedules. Toggling one editor rebuilds all visible rows. | Render derives rows once; weekday sorting, filtering, and projection share parsed schedules. Toggling an editor without changing its hours preserves unrelated row DOM and button focus. |
| PERF-6 | Windows staging includes unused client source and the 154 kB raw historical snapshot. | The ZIP stages the built frontend, required server modules, production dependencies, and Node runtime; unused application source and historical data are excluded. |

After batching, the same synthetic import took about 1 ms for 2,000 rows on the review machine. This measures only the domain import, not rendering or persistence.
