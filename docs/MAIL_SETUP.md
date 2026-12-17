# Roost Mail Setup (`roost.notifications@gmail.com`)

## 1. Supabase Auth Emails (Signup Confirmation & Password Reset)
1. Open **Supabase Dashboard → Authentication → SMTP Settings**.
2. Enable **Custom SMTP**:
   - **Sender email:** `roost.notifications@gmail.com`
   - **Sender name:** `Roost`
   - **Host:** `smtp.gmail.com`
   - **Port:** `465`
   - **Username:** `roost.notifications@gmail.com`
   - **Password:** Your Google Account **App Password** (rotate if previously shared).

## 2. App Transactional Emails (`send-email` Edge Function)
Deploy the Edge Function and set secrets (never store `EMAIL_PASS` in client `.env` or git):

```bash
npx supabase secrets set EMAIL_USER=roost.notifications@gmail.com EMAIL_PASS=your-16-char-app-password --project-ref jdfcbineunbxugyaddsc
npx supabase functions deploy send-email --project-ref jdfcbineunbxugyaddsc
```

Every sent/failed email is logged in `public.email_logs` (readable by team admins and the recipient).
