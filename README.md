# DoctorFinder

Helps to find a doctor. Status: v0.1 implemented with fixture data; the KVS proxy is still pending.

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

Development follows the test plan in `docs/test-plan.md`: one failing test at a time, then implementation, then refactor.
