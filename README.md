# NewsApp

Personalised news feed app — Next.js 14 App Router.

## Quick start

```bash
# 1. Install dependencies
pnpm install

# 2. Configure environment
cp .env.example .env.local
# Edit .env.local with real values

# 3. Start dev server
pnpm dev
```

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start Next.js dev server |
| `pnpm build` | Production build |
| `pnpm start` | Start production server |
| `pnpm lint` | ESLint check |
| `pnpm format` | Prettier format |
| `pnpm typecheck` | TypeScript check |
| `pnpm test` | Vitest unit + integration tests |
| `pnpm test:e2e` | Playwright E2E tests |

## Architecture

See `.crux/artifacts/architecture/architecture.md` for the full ADR.

Key rules (architecture.rules.yaml):
- All errors extend `AppError` from `src/shared-types/errors.ts`
- Shared types live in `src/shared-types/**` (frozen after Gate 5)
- `@anthropic-ai/*` imports restricted to `src/server/summarizer/**` only
- Secrets are env-var-only — never in source files
