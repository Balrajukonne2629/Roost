# Roost Mail Policy & Operations

## 1. Allowed vs Disallowed Mail

| Flow | Channel | Status | Notes |
|---|---|---|---|
| Signup OTP | Supabase Auth | **Allowed** | 6-digit `{{ .Token }}` OTP + optional Turnstile CAPTCHA |
| Password reset OTP | Supabase Auth | **Allowed** | 6-digit `{{ .Token }}` recovery OTP + optional CAPTCHA + signs out other sessions |
| Team invite | `send-email` Edge Function | **Allowed** | `type: "invite"` only; invite row is always saved even if mail is capped/disabled |
| Weekly report, notifications, chat, reminders, `join_approved`, `join_denied`, `announcement` | — | **Blocked** | Rejected by `send-email` (`400 DISALLOWED_TYPE`); in-app UI handles these |

---

## 2. Environment Variables & Defaults

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `MAIL_ENABLED` | Edge Function (`send-email`) | `true` | Kill switch (`false` rejects every send before auth/quota) |
| `MAIL_GLOBAL_DAILY` | Edge Function (`send-email`) | `100` | Global daily cap across all users/teams (warns at >= 70%) |
| `MAIL_USER_DAILY` | Edge Function (`send-email`) | `20` | Daily cap per sender `user.id` |
| `MAIL_TEAM_DAILY` | Edge Function (`send-email`) | `20` | Daily cap per `team_id` |
| `MAIL_RECIPIENT_DAILY` | Edge Function (`send-email`) | `2` | Daily cap per lowercased recipient email |
| `MAIL_IP_DAILY` | Edge Function (`send-email`) | `30` | Daily cap per client IP (`x-forwarded-for` / `cf-connecting-ip`) |
| `EMAIL_USER`, `EMAIL_PASS` | Edge Function secrets | — | Gmail SMTP credentials behind `provider.ts` |
| `VITE_CAPTCHA_SITE_KEY` | Vite frontend `.env` | unset | Cloudflare Turnstile site key (optional; dev works when unset) |

---

## 3. How Atomic Quota (`mail_quota`) Works

1. Migration `0014_mail_quota.sql` creates `public.mail_quota (scope, key, day, count)` with RLS enabled and zero client policies (`service_role` only).
2. `public.consume_mail_quota(p_scope, p_key, p_limit)` purges rows older than 7 days (`day < current_date - 7`), then runs a single atomic `INSERT ... ON CONFLICT (scope, key, day) DO UPDATE SET count = mail_quota.count + 1 WHERE mail_quota.count < p_limit RETURNING count`.
3. Before sending an invite email, `send-email` checks:
   - Kill switch (`MAIL_ENABLED`)
   - `type === "invite"` and team admin role
   - 24h dedupe on `email_logs` for `(team_id, lower(recipient_email), 'invite', 'sent')`
   - All 5 quota scopes (`global`, `user`, `team`, `recipient`, `ip`). If any quota check errors, it fails closed (`503`).
4. If the provider fails after quota is consumed, `email_logs` records `status = 'failed'` and the error; quota is **not** refunded and there are **no** retry loops.

---

## 4. Supabase Dashboard Steps (Manual)

### (a) Auth Email Templates (`{{ .Token }}`)
1. Open **Authentication → Email Templates** in the Supabase Dashboard.
2. **Confirm signup** template: replace the confirmation link with the 6-digit code `{{ .Token }}` (e.g., `Your Roost verification code is: {{ .Token }}`).
3. **Reset password** template: replace the recovery link with `{{ .Token }}` (e.g., `Your Roost password reset code is: {{ .Token }}`).

### (b) Auth Rate Limits & OTP Expiry
1. Open **Authentication → Rate Limits**:
   - **Email sent per hour:** set to match your SMTP/provider budget (e.g. `30`–`60`/hr on custom SMTP).
   - **Sign-ups & OTP per IP:** keep tight (e.g. `10`–`20` per 5m/hr) to prevent signup/OTP flooding.
   - **Minimum interval between emails to one address:** `60` seconds (matches the UI 60s resend cooldown).
2. Open **Authentication → Providers → Email**:
   - Set **Email OTP Expiration** to `600` seconds (10 minutes) or less.

### (c) Enable CAPTCHA
1. Create a Cloudflare Turnstile widget and copy the **Site Key** and **Secret Key**.
2. In **Authentication → Bot and Abuse Protection**, enable **Cloudflare Turnstile** and paste the **Secret Key**.
3. Set `VITE_CAPTCHA_SITE_KEY=<your-site-key>` in `.env` for production builds.

### (d) Point Custom SMTP at a Provider
1. Open **Project Settings → Authentication → SMTP Settings** and enable **Custom SMTP**.
2. Enter your provider's SMTP host, port (`465` or `587`), username, password/API key, and sender address (e.g. `noreply@balrajukonne.cv`).

---

## 5. Provider Comparison (`balrajukonne.cv` Sender)

| Provider | Current Free Tier Limits | Domain Verification | SMTP vs API |
|---|---|---|---|
| **Resend** | **3,000 emails/month** and **100 emails/day** (free tier; resets midnight UTC) | Single DNS wizard (DKIM + SPF records on `balrajukonne.cv`) | Both REST API & SMTP (`smtp.resend.com`); swapping `provider.ts` to REST `fetch` needs zero npm packages |
| **Brevo** | **300 emails/day** (resets every 24h; no monthly cap) | DKIM + DMARC TXT records on `balrajukonne.cv` | Both REST API & SMTP (`smtp-relay.brevo.com`) |
| **Amazon SES** | Up to **$200 AWS Free Tier credits** (first 6 months for new accounts; standalone 3,000/mo free tier phased out; 62,000/mo only when sent from EC2) | Easy DKIM CNAMEs + MAIL FROM MX/SPF + sandbox exit review required | Both HTTPS API (SigV4) & SMTP |

**Recommendation:** **Resend** for `balrajukonne.cv`. Its `100/day` / `3,000/mo` free tier aligns directly with `MAIL_GLOBAL_DAILY=100`, has no AWS sandbox approval delay, verifies `balrajukonne.cv` with 2–3 DNS records, and works seamlessly with both Supabase Auth Custom SMTP and a 10-line `fetch("https://api.resend.com/emails")` swap in `supabase/functions/send-email/provider.ts`.

---

## 6. Testing Mail Without Real Sends

1. **Unit & Policy Tests (`npm test`):** `src/lib/__tests__/mail-policy.test.ts` injects a mock `MailProvider` and in-memory atomic quota store into `handleSendEmailPolicy` — zero network calls and zero real emails.
2. **RLS Tests (`npm run test:rls`):** `scripts/test-rls-m7-mail.mjs` runs inside a rolled-back Postgres transaction (`ROLLBACK`) and verifies `email_logs` and `mail_quota` isolation without invoking SMTP.
3. **Local Supabase CLI Inbox (Optional):** Run `npx supabase start` and open Mailpit (`http://127.0.0.1:54324`) to inspect Auth OTP and `send-email` messages locally without hitting external addresses.
