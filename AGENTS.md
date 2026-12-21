# Roost agent rules

Work only in Updated_Project. Keep the old app read-only and never run its migrations. Ask before writing elsewhere. Never commit, discard, or overwrite unrelated work without authorization.

## Before editing

- Check Git status and history. Read the task, affected code, callers, tests, migrations and relevant docs. Read [PRD.md](PRD.md) and [the database design](docs/DATABASE_DESIGN.md). See [the handoff](docs/CURRENT_STATE.md) and [regression checks](docs/OLD_BUG_CHECK.md) for historical findings. Report conflicts with actual code and ask about unresolved product choices.
- State assumptions, allowed files and how to verify each requirement. Keep one concern per branch. Avoid unrelated refactors, dependency additions and copying old files.
- Keep Hive deterministic. Leave mentor and model work parked.

## Boundaries

- Use disposable local Supabase or PostgreSQL only. Verify every target before connecting. Never trust linked project metadata, environment defaults or a remote override. Keep secrets out of Git and privileged keys out of clients.
- Show exact migration SQL and wait for approval before applying it. Never edit applied migrations. Include team_id and team-aware RLS on new tables. Flag exceptions.
- Enforce up to five memberships per user through a database insert trigger with a per-user lock. Allow one pending request per team and five pending requests per user. Require membership for team features, admin approval or invitation for admission, and last-admin handover per team unless deleting. Preserve original team attribution. Leaving stops and saves that team’s running session. Owners retain read-only session and goal history even with zero teams and can delete personal tasks. Keep personal tasks and study-session notes private even from admins. Team-task notes are shared.
- Accept join requests by code only. Team IDs are for display and lookup. Keep direct invites available.
- Calendar creator_id is immutable for everyone. Admins may edit and delete shared events.
- Use team-scoped hooks for data access. Verify affected rows before success. Surface errors. Keep permissions, sessions and timers independent of localStorage as an authority.
- Pass time and saved timezone into pure logic. Use shared day helpers and ResponsiveSheet. Check mobile dialogs at 360px with the keyboard open.

## Evidence

Run focused checks after changes, then typecheck, lint, build and tests. Diagnose failures before retrying. Verify both allowed operations and denied reads and writes across two teams. No feature is complete without isolation tests and relevant device or browser checks. Review the diff. Report changed files, assumptions, unread files, exact commands and output, failures and remaining gaps. Never infer success from a previous report.
