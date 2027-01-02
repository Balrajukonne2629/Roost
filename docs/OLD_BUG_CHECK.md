# Old bug checks

The audit used the working tree through untracked 0017. Run from NEW with `node .tanstack/pg-audit/check.mjs`. The ignored local runner and `.tanstack/db.log` are audit artifacts on this machine. It verifies the SQL against the approved snapshot and creates a fresh in-memory PostgreSQL database with minimal Auth and Storage fixtures. It switches to authenticated with separate JWT claims. Each probe rolls back. Alice administers A, Bob belongs to A, Carol administers B. No service API uploads were made.

| Case | Observed result | Assessment |
|---|---|---|
| Shared task | Bob was assigned Alice's task and read 1 row. Creator update raised 42501, delete returned 0. Carol read, updated and deleted 0. Bob could create his own shared task. | Blocked for these users. The 0017 trigger matters. |
| Shared calendar | Bob read Alice's event but changed creator and deleted 0 rows. Carol read, updated and deleted 0. Alice changed Bob's event creator to herself, returning 1 row. | **Admin takeover reproduced.** 0017 locks team_id only on events. Clarify whether attribution changes are allowed. |
| Session notes | Bob read 1 own row, 0 Alice rows. Alice read 0 Bob rows. Carol read 0 Alice rows. Bob retained his own row after leaving and read 0 shared tasks. | Direct reads isolated here. 0004 analytics and feed omit notes. |
| Private activity via own shared task | Bob and Carol tried to attach Alice's activity UUID. Both got 42703 because tasks.activity_id is absent. Bob read 1 activity directly and Carol read 0. | Old link path absent. Activities are team-visible and team-editable under 0003. No private activity model to certify. |
| Arbitrary announcements upload | Bob and Carol tried inserting object metadata under Alice's path in announcements. Both got 42501. Bob's own roost-vault insert returned 1 row. | No announcements bucket or upload policy. SQL denial alone cannot verify actual uploads. |

## Catalog checks

- Only private `avatars` and `roost-vault` exist. Literal `vault`, `announcements` and `chat` are absent.
- `to_regclass('public.team_activities')` returned null. The corresponding table is `activities`.
- `vault_items.created_by` is absent. PostgreSQL reported `FOREIGN KEY (uploader_id) REFERENCES profiles(id) ON DELETE CASCADE`.
- **Isolation failure** — Carol inserted a notification addressed to herself with A's team_id. Output was `foreign notification 1 rows`. Policy notifications_own in 0009 checks user_id only. This does not demonstrate delivery to another user.

The first probe run reported 25P02 because asUser resets the role after a statement fails in an aborted transaction. The audit runner captured the original SQLSTATE before reverting the savepoint. For failed probes the subsequent zero is a runner fallback, not a separate SQL result. No application or repository test code was fixed.
