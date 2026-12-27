# GymOS

An offline-first fitness app for workouts, nutrition, and progress. Built to reduce logging friction — not to maximize time-in-app.

![CI](https://github.com/NarutoKilluaGon/gymos/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)

| Home | Forge (workouts) | Nourish (nutrition) |
| --- | --- | --- |
| ![Home](docs/design/l-quiet/screenshots/L_Home.png) | ![Forge](docs/design/l-quiet/screenshots/L_Forge.png) | ![Nourish](docs/design/l-quiet/screenshots/L_Nourish.png) |

## Why

Most fitness apps optimize for engagement loops. GymOS focuses on fast, local-first logging: no account required, no feed, no streak guilt.

## What it does

- **Forge** — plan and log workouts, track sets and PRs, and resume interrupted sessions.
- **Nourish** — daily food logging with manual entry, repeat/recent foods, and optional AI-assisted description parsing.
- **Progress / Compass** — weight, measurements, history, and trends (actively evolving; see [Roadmap](docs/roadmap.md)).

## Engineering

- **Local-first storage:** AsyncStorage repository layer with offline-first flows.
- **Automated tests:** 121 Jest test files in `__tests__/` covering storage, session races, double-tap guards, daily rollover, migrations, and food matching.
- **CI:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `tsc --noEmit`, `expo lint`, and `jest --forceExit` on `main` and `release/v1`.
- **AI parsing proxy:** Food description parsing is designed to run behind a proxy so provider API keys do not ship in the client bundle. See [AI gateway](docs/ai-gateway.md) and [Security](docs/security.md).

## Tech stack

Expo ~57.0.9 · React Native 0.86.2 · React 19.2.3 · TypeScript · Expo Router · Reanimated · Jest + Testing Library

## Run locally

```bash
npm install
npx expo start
```

## Checks

```bash
npx tsc --noEmit
npm run lint
npx jest --forceExit
```

## Documentation

See the full [docs index](docs/README.md), including:
- [Roadmap](docs/roadmap.md)
- [Status](docs/status.md)
- [Storage](docs/storage.md)
- [Security](docs/security.md)
- [AI gateway](docs/ai-gateway.md)
- [Deploy order](docs/deploy-order.md)

## License

MIT — see [LICENSE](LICENSE).
