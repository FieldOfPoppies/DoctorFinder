# DoctorFinder

Helps to find a doctor. Status: v0.2 implemented with a bundled offline snapshot for the Dresden PLZs in `fixtures/plz-dresden.txt`; no runtime network access is needed.

In non-interactive shells, load nvm first: `source "$HOME/.nvm/nvm.sh"`.

## Docs

- [Product specification](docs/spec.md)
- [Architecture](docs/architecture.md)
- [Decision records](docs/decisions.md)
- [Test plan](docs/test-plan.md)

## Setup

Requires Node 22+ and npm (installed by the user; no system changes are made by this repo).

```sh
npm install
npm test
npm run dev
npm run build
```

The bundled snapshot is generated during development only:

```sh
npm run generate:snapshot
```

It searches each PLZ in `fixtures/plz-dresden.txt` with `Psychotherapeut`, walks all result pages, merges PT times from a second filtered search, and writes `src/data/snapshot.json`. For a pilot run use `PLZ_ONLY=01187 npm run generate:snapshot`. Users receive new data with a new app release.

Development follows the test plan in `docs/test-plan.md`: one failing test at a time, then implementation, then refactor.
