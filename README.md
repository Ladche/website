# Personal Website & Browser Tools

An English/Czech, statically exportable personal portfolio and browser-only utility suite (`QR`, `Loyalty`, `Pomodoro`, `Shopping & Bills`, `Anki`, and `Scratchpad`). Everything runs client-side without any server, account, or external processing.

## Requirements

Node.js 24 LTS and pnpm 10. Install dependencies with `pnpm install`, run `pnpm dev` from the repository root, and open <http://localhost:3000/en/>.

## Useful Commands

- `pnpm dev` — start the local development server
- `pnpm build` — build the static export into `apps/web/out`
- `pnpm typecheck` — run TypeScript checks across workspaces
- `pnpm lint` — run ESLint across workspaces
- `pnpm test` — run unit tests (`@site/core` and `@site/web`)
- `pnpm test:e2e` — run Playwright E2E and accessibility tests against the static build
- `pnpm security:audit` — run `pnpm audit --audit-level high`
