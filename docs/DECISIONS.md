# DECISIONS (final)

1. Fresh start. No data import. Ignore any import work.
2. Users can belong to many teams, max 5. UNIQUE(user_id) on team_members goes. UNIQUE(user_id, team_id) stays.
3. Join: code -> request -> admin approves. Any member can see and share the join code. Admin can reset it. Direct invite is admin only. Join requests are rate-limited per user.
4. No app use without a team in v1.
5. Teammates see study time, subjects, live status, shared tasks. Notes stay private to the author.
6. Admin: approve, remove, reset code, manage shared content, hand over. No private notes. No chat delete (author only). The last admin must hand over before leaving, unless deleting the team.
7. Leaving or removal ends access to that team only. Leaver can read own sessions and goals, not edit or delete. Personal tasks stay deletable by owner. Team totals unchanged. Delete-my-data is a future feature.
8. Timer: one running session per user across all teams and devices, enforced in the database. Session is tagged to one team at start, immutable. Pause and break state live on the server (session_events). Stale sessions auto-end. Active team is per device. Timer and live status are global per user.
9. Hive stays deterministic SQL. One team_id per call. Mentor is parked. Later contexts: team (team_id) and user-in-team (user_id, team_id).
