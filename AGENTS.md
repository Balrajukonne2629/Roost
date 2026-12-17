# Roost: Rules for the coding agent

Read this file at the start of every task. Then read the task card. If they conflict, stop and ask.

## Project
Roost is a multi-team study app. Vite SPA (React 19, TypeScript strict, TanStack Router and Query, Tailwind v4), Supabase backend, Capacitor Android, Tauri Windows.

Files that rule the project, in order of priority:
1. `docs/DECISIONS.md` (locked decisions)
2. The task card
3. `docs/PRD.md`
4. `docs/DATABASE_DESIGN.md`
5. `docs/BUG_LEDGER.md` (bugs this build must not repeat)

The old app is read-only reference material. Its location is named in each task card. Never edit it.

## How to work
1. Investigate first. Read every file the card names, in full. Say which files you did not read.
2. State your assumptions before changing anything.
3. Make the smallest change that fully meets the acceptance criteria. No refactors outside the task. No touching working code.
4. Use the `ponytail` skill for every build task. Run `ponytail-review` on your own diff before reporting.
5. Stop and ask if the task needs a product decision that is not in `DECISIONS.md`.

## Hard rules
1. Do not invent the database schema. Use `DATABASE_DESIGN.md`.
2. Never edit an applied migration. Add a new one.
3. Every table has row level security and a `team_id` where the data belongs to a team.
4. Components never call Supabase directly. Data access goes through hooks that take the team.
5. Every write must confirm a row was affected. Show success only when a row came back.
6. No localStorage as a source of truth for timer, sessions, or permissions.
7. Pure logic functions take "now" and timezone as arguments. No hidden `Date.now()`, no localStorage inside them.
8. Day boundaries always use the user's saved timezone through the shared helper.
9. Popups use the single `ResponsiveSheet` component. Test at 360 pixels wide with the keyboard open.
10. Do not add a dependency unless the task lists it.
11. No secrets, keys, or `.env` files in git. No service role key in client code.
12. No demo login, no hardcoded user IDs, no Lovable packages.
13. Do not copy an old file unless the task names it. Before copying: read all of it, list the ledger rows that apply, and fix them in the copy.
14. Never swallow errors. Log them or show them.

## What to report at the end of every task
1. Raw output of the test, typecheck, and build commands. Paste it as is. Do not summarize or predict output.
2. The git diff or the list of changed files.
3. The assumptions you made.
4. The files you read, and the files you did not read.
5. Anything you noticed but did not change.

"Should work" is not a result. Passing tests alone is not a result. The task is done when the owner has run the live check on a real device or browser.

## Style
- Code and docs: normal, clear writing. Complete code, not fragments.
- Commits: one task per commit or branch, message names the task ID.
- Chat replies can be terse.
