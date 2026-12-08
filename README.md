# DoctorFinder

DoctorFinder is a local-first dashboard for searching psychotherapists in KVS Sachsen and keeping notes, opening times and call outcome across searches. Status: v0.23.

## Features

- Live KVS Sachsen search by `PLZ`, with `Umkreis` options loaded for that postcode. If the options cannot be loaded, `[leer]` still allows a PLZ-only search.
- Streaming progress for list pages and `Arztdetails`, including the number of found result pages.
- German result-limit errors instead of an empty table when KVS reports more than 100 hits.
- Local edits keyed by a global composite doctor id, so notes survive a doctor appearing under another PLZ.
- Full-width `Filter` panel with equal, top-aligned columns for free text, status and `Telefonische Erreichbarkeit` (weekday), plus an emphasized legend, active-filter chips and a clear-all action.
- Seven-column table on wide screens and a stacked list with tap-to-call and sorting on narrow screens. Both layouts use the same search, filters and saved edits.
- `Zeiten` highlights current availability with a green `(jetzt)` and dims time ranges that have already ended today. Lines with only elapsed ranges for today show `(vorbei)`. These indicators update automatically in German local time. On phones, hours wrap in the editor and filtered view, with room for the line-end labels. The column also supports weekday filtering, text highlighting and start-time sorting.
- `Adress` contact entries render as labelled `E-Mail:` and `Internet:` links; non-public email domains also become `Website:` links to their root domain, without changing stored data.
- CSV export of the full active PLZ list, even while the table is filtered or sorted.
- CSV import restores notes, `Zeiten` and `Status` by matching name, address and phone.
- Select multiple statuses to see entries matching any of them, for example `Offen` and `Nicht Erreicht`. Click a selected status to deselect it, or clear the status chip to clear all selected statuses. On waiting-list rows, check `Selbst anrufen` if you need to call the practice. Old `Follow-up` entries appear under `Offen` with their notes and times intact.
- Score cards beside the query summary show `Angerufen`, `Wartelisten`, `Termine` and `Heute Erreichbar` for the active PLZ list and double as filter shortcuts.
- Changing a row's status under a status or free-text filter keeps the row visible so you can still add notes. Toggle a status or press Enter in the free-text field to reapply the filters.
- Browser-local profiles with named creation, selection and typed confirmation before deletion into an internal trash list.
- Cross-profile import of `Abgelehnt`, `Erledigt` or `Nicht Erreicht` entries with a source selector, row-by-row preview and empty-field-only application of status, `Notizen` and `Zeiten`.
- Auto-sizing `Notizen` fields show full notes inline in mobile cards and desktop rows, starting at one line. Desktop table columns are locally resizable.
- One-click Windows starter that installs, builds, serves, and opens the page.
- Portable Windows distribution zip that includes Node.js and needs no install on the target PC.

## Docs

- [Product specification](docs/spec.md)
- [Architecture](docs/architecture.md)
- [Decision records](docs/decisions.md)
- [Test plan](docs/test-plan.md)

## Setup

### Windows quick start

Double-click `start-doctorfinder.bat`. Node.js 22+ must already be installed. The first run installs dependencies and builds the page; later runs only build and start the server. A browser opens at `http://localhost:3000` automatically. Keep the command window open while using DoctorFinder, and close it to stop the server. If a step fails, the window stays open with the error message.

### Windows distribution zip

On a build machine with Node.js and internet access, run `npm run package:windows`. This builds the page, stages the built frontend and server runtime modules, downloads the Windows Node runtime, installs production-only dependencies, and writes `release/DoctorFinder-Windows.zip`. Recipients unpack the zip and double-click `start-doctorfinder.bat`; no Node.js or npm installation is needed on the target PC. The zip includes `LIES-MICH.txt` and the Node.js license. `release/` is ignored by git.

Requires Node 22+ and npm. Installed by the user; this repo makes no system changes.

In non-interactive shells, load nvm first:

```sh
source "$HOME/.nvm/nvm.sh"
```

```sh
npm install
npm test
npm run dev
npm run build
```

## Run

`npm run dev` starts Express and Vite together on `http://localhost:3000`; set `PORT` to override the port. The browser calls `GET /api/doctors?plz=01187&umkreis=10` with `Accept: application/x-ndjson`. Valid `umkreis` values are `-SAXONY-` (default), `3`, `5`, `10`, `15`, `20`, `25`, `30` and `50`; `1 km` is omitted because KVS rejects it.

The server queries KVS live, activates non-default radii with a PrimeFaces `itemSelect` request, streams `connect`, `list` and `details` progress, walks all result pages and reads each doctor's detail page. A plain `Accept: */*` request receives one JSON response instead of NDJSON.

`npm run build && npm run start` serves the built `dist/` from the same server in production.

See the [Azure pilot runbook](docs/azure-pilot.md) to set up and run the manual **Deploy Azure pilot** workflow and verify invite-only Entra sign-in and live search. The [production rollout plan](docs/azure-production-plan.md) tracks the work toward deploy-on-merge alongside the Windows release.

### Try the mobile preview without a phone

The regular app supports desktop and mobile at the same URL: results appear as cards at widths up to 700 CSS pixels and as a table on wider screens. New user-facing features support both layouts by default; see the [desktop and mobile acceptance checks](docs/test-plan.md#desktop-and-mobile-acceptance).

On mobile, `Psychotherapeutensuche` heads the search form and `KVS-Sachsen-Arztsuche` links to the source portal in the footer. The line above the results shows their PLZ and, if known, the radius of the search that produced them.

On mobile, open `Filter ändern` to reveal `Status`, `Telefonische Erreichbarkeit` and `Freitext` together. The active filters and `Sortierung` stay available while the panel is closed. `X von Y Einträgen` shows how many doctors are visible out of the active list total. Wider screens keep the filter fields visible in their original order and show three metric boxes.

1. Run `npm run dev`, then open [the mobile preview](http://localhost:3000/?preview=mobile) in Chrome or Edge.
2. Open DevTools (`F12`, or **Inspect** from the page's context menu), then click **Toggle device toolbar** (the phone/tablet icon). Pick an iPhone preset or set a responsive width of about 390 pixels.
3. Scroll to the two sample results for Dresden `01067`. Try changing a status, editing a note, filtering results, and reloading the tab. Widen the viewport past 700 pixels to see the same results in the desktop table.

Preview searches use bundled sample data, and edits stay in the tab's session storage. The phone links are for demonstrating the layout; a desktop browser may offer to open a calling app.

On mobile, use **Suchen** to repeat a search with the displayed PLZ and radius, or tap **Suchkriterien ändern** to edit them. A profile without a valid saved PLZ starts with the fields open.

## Data and backups

Saved data lives in `localStorage`. The profile catalog is stored under `doctorfinder.profiles.v1`; each profile's version 2 state is stored under `doctorfinder.v1:profile:<id>` and keeps one global doctor/edits registry plus per-PLZ lists of doctor ids. Existing `doctorfinder.v1` data becomes the active `Standard` profile on first load. Corrupt or unavailable storage produces a visible, non-technical message.

Profiles are local to the browser at the app URL, not server accounts. A new profile is created from a user-entered name, starts empty, and stays selected until another is chosen. Deleting starts by clicking `Löschen`, which opens an inline confirmation; the user must type the exact active profile name before `Löschen bestätigen` moves it into an internal trash list and selects another active profile or a fresh `Standard` profile. `Abbrechen`, creating a profile, or switching profiles closes the confirmation. There is no restore/empty-trash UI.

On screens up to 700 CSS pixels wide, tap the `Profil` header (which shows the active profile name) to reveal the profile controls and CSV import/export. The header starts collapsed on each load. Collapsing hides any open form or preview without submitting it.

`Profil import` reuses entries from another active profile without switching profiles. Choose a source profile and one status: `Abgelehnt` (the default), `Erledigt` or `Nicht Erreicht`. The preview shows only rows with the selected status. Uncheck any rows you want to skip; the import button shows the chosen status and how many rows are checked. Run a separate import for each status you want to bring over. Matching uses the doctor's name, address and phone: existing rows receive only missing status, `Notizen` or `Zeiten`, while unknown doctors are appended to the current PLZ list without replacing its existing rows and receive all three values. Existing notes, times and non-empty statuses in the target are never overwritten.

To close the import panel without saving, click the **×** in its upper-right corner or click `Profil import` again.

The table keeps the seven-column layout `Status`, `Notizen`, `Zeiten`, `Name`, `Adress`, `Phone`, `Fachgebiet`. `Status` is a labelled select on every row. `Notizen` wraps and automatically grows or shrinks to show the whole note without scrolling inside the field. Every column has a labelled header handle: drag it or use the arrow keys to resize that column; Shift uses larger steps and Home resets the width. `Zeiten` is editable raw text, shown one timespan per line. When a weekday or matching text filter is active, the cell shows a read-only projection; `Alle Zeiten bearbeiten` reveals the full editor so hidden lines are not overwritten. The parser recognizes full German weekdays and common aliases such as `Mo`, `Die` and `Fr`, optional trailing dots, weekday lists and ranges (`Mo,Die,Mi`, `Mo-Fr`, `Fr bis Mo`, en/em dashes), wrapping ranges, several time groups on one line, and clocks such as `8:00`, `08:00`, `0800`, `800` and `830`; `Uhr` is optional. Time-only lines are ignored for filters, and invalid times are not filterable or sortable. The `Adress` cell splits postal lines, embedded phone text, `Mail:` entries and `Internet:` entries for display only; mail becomes a labelled `mailto:` link and web entries become labelled links that open in a new tab with `noopener noreferrer`. When no explicit `Internet:` entry exists, a practice email on a non-public domain also produces a labelled `Website:` link to `https://` plus that domain's root; public providers such as GMX, web.de, Gmail and t-online are excluded. The canonical address string remains unchanged for identity, search and CSV.

Free text, status and weekday are grouped in one labelled `Filter` panel that spans the table width, with three equal-width columns at wide viewports, a bold slightly larger `Filter` legend, and a single-column fallback on narrow screens. The free-text field applies on Enter or when focus leaves it rather than on every keystroke. A persistent summary below the panel shows `Keine aktiven Filter` or removable chips for every active filter, plus `Alle Filter löschen`; removing a chip clears its widget and filter state. Filters remain view-only and never affect exports.

`Telefonische Erreichbarkeit` filters `Offen` and `Nicht Erreicht` by weekday. Other matching statuses stay visible below the weekday-sorted matches. If the selection contains only statuses other than `Offen` and `Nicht Erreicht`, the weekday control is disabled and any selected day is cleared with an inline notice.

The score cards to the right of the query summary count the active PLZ list regardless of filters and sorting. `Angerufen` counts every status except `Offen`. `Heute Erreichbar` counts doctors marked `Offen` or `Nicht Erreicht` with listed phone hours still ahead or underway today (Berlin time). Select the card to show just those doctors.

Select a score card to replace the current filters with its statuses, or select it again to clear those statuses. Changing a filter manually deselects the card. On phone-width layouts, applying a card takes you to the filtered results or empty state, with the active filters shown above the list.

CSV export writes all doctors in the active PLZ list, in stored order, with the canonical `Zeiten` text, a `Status` column and all eight headers including `Phone`. Filters, weekday projection and sort modes affect rendering only; CSV is the only local backup export. CSV import accepts comma or semicolon delimiters, quoted fields and line breaks; it matches by composite id from name/address/phone, applies CSV notes, times and `Status`, and adds unknown doctors to the active PLZ or the PLZ parsed from their address. Older exports can still be imported: `Follow-up` maps to `Offen`, `Sonstige erledigt` maps to `Erledigt`, and a checked `Erledigt` flag is used when `Status` is missing. Exports with a missing `Phone` header still import when their rows contain the phone value.

## Tests

The project uses Vitest, TypeScript and Vite:

```sh
npm test -- --run
npm run typecheck
npm run build
```

Development follows `docs/test-plan.md`: one failing test at a time, then implementation, then refactor.

## CI and Windows downloads

[Container smoke](.github/workflows/container-smoke.yml) builds and runs the Linux image on PRs to `main` and on relevant pushes to `main`. It uses no cloud credentials and does not publish an image. Application-source merges run both the container check and the independent Windows release workflow.

[CI](.github/workflows/ci.yml) runs on PRs targeting `main`. It installs the locked dependencies, runs the full test suite, and type-checks and builds the app.

[Windows package](.github/workflows/windows-package.yml) runs on pushes to `main`, including merges, that change `src/`, `server/`, `server.ts`, or `index.html`. Documentation-only, CI-only, and other changes outside those paths do not trigger a release. The workflow tests the resulting commit before publishing `DoctorFinder-Windows.zip` as a release asset. In GitHub, open [**Code → Releases**](https://github.com/FieldOfPoppies/DoctorFinder/releases) and download the ZIP under **Assets**. Each release has a `windows-<run number>` tag pointing to the packaged commit. If packaging or publishing fails, inspect and rerun the failed workflow in **Actions**.

To set up the merge gate in GitHub:

1. Open a PR containing the workflows and wait for `Test and build` to pass.
2. In **Settings → Rules → Rulesets**, create an active branch ruleset targeting `main`. Enable **Require a pull request before merging** and **Require status checks to pass before merging**. Select `Test and build` from GitHub Actions. Enable **Require branches to be up to date before merging** so a check on an outdated branch cannot pass the gate. Leave the bypass list empty if the rule should also apply to maintainers.
3. Optionally enable **Allow auto-merge** in **Settings → General → Pull Requests**. On each eligible PR, choose **Enable auto-merge** while checks or reviews are pending (or use `gh pr merge --auto --squash` if squash merging is enabled). GitHub merges once all requirements are met. The repository setting makes auto-merge available; it does not opt in every new PR.

If more than one person contributes, consider requiring a review for changes to the workflow, tests, and packaging code. A PR can change the code that produces its own green check.

After the next application source change lands on `main`, verify that the `Windows package` run uploads the ZIP and that the extracted launcher works on Windows.

## Historical snapshot generator

The old snapshot generator shares the KVS client and is kept for historical data only; the bundled snapshot is not used at runtime.

```sh
npm run generate:snapshot
PLZ_ONLY=01187 npm run generate:snapshot
```
