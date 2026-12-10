# Local developer instructions

Fill this file with **your** preferences so planner/implementer work the way you do.
Plugin global defaults still apply (`instructions/development.md`); this file **overrides preferences** (paths, run commands, style prefs). It does **not** override security/secrets rules.

Delete any section you do not need. Keep secrets out of this file — use `.agent/.env` instead.

## How I run this project

- Start / dev server:
- Build:
- Tests:
- Package manager / runtime version (e.g. Node 20, pnpm, Python 3.12):

## Paths & layout I care about

- Product WORKSPACE folder (if not obvious):
- Docs I trust most (PRD, architecture, etc.):
- Areas to avoid unless asked:

## Conventions I prefer

- Branch / PR habits:
- Commit message style:
- Lint / format commands:
- Naming or folder preferences:

## Things that make my life easier

- Always do:
- Never do:
- Shortcuts / aliases the agent should know:

## Notes for planner

- Prefer simple vs complex when unsure? Any recurring product constraints?

## Notes for implementer

- Libraries to prefer / avoid:
- UI / API patterns to mirror:

## How I run this project

- Start / dev server: `npm run dev`
- Build: `npm run build`
- Tests: `npm run lint`, `npm run build`, `node scripts/verify-api.mjs`, `node scripts/verify-e2e.mjs`
- Package manager: npm, Node 20+

## Notes for implementer

- Locked 5-component vocabulary; proof-based Mumbai on-road and EMI from catalogue.json only.
- Plain words on screen — no vendor/protocol/framework labels.
