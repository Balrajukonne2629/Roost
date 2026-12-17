# Roost Mail Templates Guide

All 3 transactional email templates live in `supabase/templates/`. No emails are sent by `npm run mail:preview`, and `MAIL_ENABLED` remains `false` until you finish the live verification checklist below.

---

## 1. Template Inventory & Where Each Is Used

| Template | Files | Sent By | Trigger |
|---|---|---|---|
| **Signup OTP** | [signup-otp.html](../supabase/templates/signup-otp.html), [signup-otp.txt](../supabase/templates/signup-otp.txt) | Supabase Auth | `supabase.auth.signUp()` / `resend({ type: "signup" })` |
| **Reset OTP** | [reset-otp.html](../supabase/templates/reset-otp.html), [reset-otp.txt](../supabase/templates/reset-otp.txt) | Supabase Auth | `supabase.auth.resetPasswordForEmail()` |
| **Team Invite** | [team-invite.html](../supabase/templates/team-invite.html), [team-invite.txt](../supabase/templates/team-invite.txt) | `send-email` Edge Function | Admin invites a teammate from `/team` |

---

## 2. Logo Hosting & Placeholders

- **Logo file:** `public/roost-logo-2x.png` (96×96 PNG, rendered at 32×32 / 2x+ in email headers, with `alt="Roost"`).
- **Where it will be hosted:** At `<YOUR_APP_ORIGIN>/roost-logo-2x.png` once the Vite app is deployed (or any public HTTPS CDN/static host).
- **Before going live:**
  1. Replace `https://YOUR_APP_ORIGIN/roost-logo-2x.png` in `signup-otp.html` and `reset-otp.html` with your real HTTPS origin.
  2. Set the `APP_PUBLIC_URL` secret on the `send-email` Edge Function (`https://your-app-domain.com`) so `team-invite.html` and `team-invite.txt` use the real logo and app URL.

---

## 3. Subject Lines & Supabase Dashboard Paste Steps

1. Open **Supabase Dashboard → Authentication → Emails → Templates**.
2. **Confirm signup:**
   - **Subject:** `Your Roost verification code`
   - **Body:** Paste the full contents of `supabase/templates/signup-otp.html` (uses `{{ .Token }}`).
3. **Reset password:**
   - **Subject:** `Reset your Roost password`
   - **Body:** Paste the full contents of `supabase/templates/reset-otp.html` (uses `{{ .Token }}`).
4. **Team Invite** (not a Supabase Auth template — rendered by `send-email` using `supabase/templates/render.ts`):
   - **Subject:** `You're invited to join {{TEAM_NAME}} on Roost`
5. Click **Save** after each template.

---

## 4. Disabling Unused Supabase Auth Templates

Roost does not use Magic Link, Email Change, Supabase Invite User, or Reauthentication emails:
1. In **Supabase Dashboard → Authentication → Providers → Email**, ensure **Confirm email** is enabled and **Secure email change** / unused flows are disabled if not needed.
2. In **Authentication → Sign In / Providers**, do not expose Magic Link sign-in in the client (Roost uses email + password + 6-digit OTP only).
3. Leave **Invite user**, **Magic Link**, **Change Email Address**, and **Reauthentication** templates unused (no client code calls `signInWithOtp` without password or `inviteUserByEmail`).

---

## 5. Local Preview (Zero Emails Sent)

```bash
npm run mail:preview
```

Writes rendered `.html` and `.txt` files for all 3 templates to `.mail-preview/` (gitignored). Open the `.html` files in a browser to inspect layout, images-blocked fallback, and dark mode.

---

## 6. Final Mail Check Checklist (Before Enabling `MAIL_ENABLED=true`)

Run **one real send per template** to your own test addresses and verify each:

- [ ] **Signup OTP:** Trigger sign-up to your own address; verify `{{ .Token }}` renders cleanly, 10-minute expiry & warning appear, and OTP works in `/auth`.
- [ ] **Reset OTP:** Trigger forgot-password to your own address; verify `{{ .Token }}` renders cleanly and completes password reset in `/auth`.
- [ ] **Team Invite:** Temporarily set `MAIL_ENABLED=true`, send 1 invite to your own address from `/team`, then verify escaping & content.
- [ ] **Clients checked:**
  - [ ] Gmail Web
  - [ ] Gmail Mobile (Android / iOS)
  - [ ] Outlook (web or desktop, if available)
- [ ] **Deliverability & Rendering:**
  - [ ] Landed in Inbox (not Spam / Junk)
  - [ ] **Images-blocked view:** Logo `alt="Roost"` and all copy remain legible
  - [ ] **Dark mode:** Text contrast and code box remain readable without white-on-black inversion traps
