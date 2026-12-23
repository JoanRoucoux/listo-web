# listo-web

Listo, a shared grocery list and recipe book for a household: an Angular 22 PWA in French, installable on an iPhone, with passkey sign-in, built on [listo-ui](https://github.com/JoanRoucoux/listo-ui) and Tailwind 4. The name and aisle of a suggested article can be corrected, or the article removed from the suggestions. What one member does shows on the other phones at once, and it opens without network on the last known list, keeping what is written until it reaches the server. Recipes, written by hand or imported from a link, go to the list for the portions chosen, are cooked step by step with timers, and are readable without network too. A weekly menu plans them at noon and in the evening, then puts the whole week on the list. A finished list leaves a recap, past lists can be done again, the usual articles are one touch away, and the household notebook keeps its stickers and its streak of weeks. A recipe being written stays on the phone until it is saved or dropped.

## Getting started

```bash
pnpm install    # installs dependencies and generates the API client (postinstall)
pnpm start      # dev server on http://localhost:4200
```

Calls to `/api` are proxied to `http://localhost:8080` by the dev proxy ([proxy.conf.json](proxy.conf.json)). With `listo-api` running there, create the first member through `http://localhost:4200/i#local-founder-token`.

## Scripts

| Script                   | Description                                            |
| ------------------------ | ------------------------------------------------------ |
| `pnpm start`             | Dev server (with API proxy)                            |
| `pnpm run build`         | Production build into `dist/`, with the service worker |
| `pnpm test`              | Unit tests (Vitest)                                    |
| `pnpm run test:coverage` | Unit tests with coverage report and thresholds         |
| `pnpm run e2e`           | End-to-end tests (Playwright)                          |
| `pnpm run lint`          | Lint (ESLint, includes Sheriff module boundaries)      |
| `pnpm run format`        | Format the whole project (Prettier)                    |
| `pnpm run generate:api`  | Regenerates the client from the OpenAPI spec           |
| `pnpm run api:sync`      | Copies the contract of `listo-api`, then regenerates   |

The service worker only exists in the production image. To test it:

```bash
docker build -t listo-web:local .
docker run --rm -p 8080:8080 listo-web:local
E2E_BASE_URL=http://localhost:8080 pnpm run e2e   # in another terminal
```

See [AGENTS.md](AGENTS.md) for the architecture, conventions and testing guidelines.
