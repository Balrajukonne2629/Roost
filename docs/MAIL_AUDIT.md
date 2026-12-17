# Roost Mail Audit (Read-Only Report)

**Date:** 2026-12-08  
**Scope:** `src/`, `supabase/functions/send-email/`, and live `public.email_logs`.

## 1. `use-email` / `sendAppEmail` Call Sites & Send Triggers

| File & Line | Symbol / Trigger | Template / Flow |
|---|---|---|
| `src/hooks/use-email.ts:5-16` | `sendAppEmail(input)` | Invokes `supabase.functions.invoke("send-email", { body: input })` |
| `src/routes/team.tsx:127-133` | Admin "Invite by email" form submit | `template: "team_invite"` (only caller of `sendAppEmail`) |
| `src/hooks/use-auth.ts:35` (`src/routes/auth.tsx:42`) | `signUp(email, password, fullName)` | Supabase Auth `auth.signUp` (currently link/passive confirmation; `minLength={6}`) |
| `src/hooks/use-auth.ts:45` (`src/routes/auth.tsx:58`) | `resetPassword(email)` | Supabase Auth `auth.resetPasswordForEmail` with `redirectTo` (currently link-based, not OTP) |
| `src/hooks/use-auth.ts:57` (`src/routes/settings.tsx:123`) | `changePassword(newPassword)` | Supabase Auth `auth.updateUser({ password })` (no email sent; currently no old-password check) |

Unused templates defined in types (`use-email.ts:3` & `send-email/index.ts:13`) with **0** callers: `join_approved`, `join_denied`, `announcement`. No weekly report, notification, chat, or reminder email triggers exist.

## 2. `email_logs` Counts Per Day & Per Type

Query run against live `public.email_logs`:
- **Total rows:** `4`
- **Breakdown:** `2026-12-06` (UTC) | `template: "team_invite"` | `status: "sent"` | `count: 4`

## 3. Transport Ownership Summary

- **Supabase Auth (built-in / custom SMTP):** Signup confirmation, Password reset.
- **`send-email` Edge Function (Gmail SMTP via `nodemailer`):** Team invites (`team_invite`).
