# Android Study Timer proof spike

Debug app `com.roost.academic.spike` accepts only `http://127.0.0.1:54321` and `https://rqoxwopugaheuspzfqil.supabase.co`.
For cloud TEST use the URL and public anon key in ignored `.env.local`, then build web, run `npx cap sync android` and `assembleDebug`.
Skip local services and ADB reverse for cloud TEST. Release settings are unchanged.
An offline Stop is deliberately held on disk. No client presently replays it.
A pending conflict requires review. There is no resolution UI in this build.
Legacy records in roost_widget_store are preserved. Do not clear app data.

## Local-only build and checks

Use a dedicated test device/profile without production Roost data. Use two local
test accounts and two teams. Confirm that the disposable stack is isolated and
already has approved migrations through 0029. Do not reset, link, push or apply
migrations as part of this procedure. Inspect the Docker context and ports first.
Stop if the engine is remote, if the stack is shared, or if the gateway is not the
verified local disposable API. Use only its public anon key. Never use service_role.
Do not reuse a previous Android assets folder without running the copy step.

Run from Updated_Project in PowerShell with a locally installed Supabase CLI.

```powershell
docker context inspect --format '{{.Endpoints.docker.Host}}'
docker ps --format '{{.Names}} {{.Ports}}'
$local = supabase status -o json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $local.API_URL -ne 'http://127.0.0.1:54321' -or !$local.ANON_KEY) { throw 'Check disposable API' }
$env:VITE_SUPABASE_URL = $local.API_URL
$env:VITE_SUPABASE_ANON_KEY = $local.ANON_KEY
$env:ROOST_LOCAL_ANON_KEY = $local.ANON_KEY
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed' }
.\node_modules\.bin\cap.cmd copy android
if ($LASTEXITCODE) { throw 'Copy failed' }
.\android\gradlew.bat -p android :app:testDebugUnitTest :app:assembleDebug
if ($LASTEXITCODE) { throw 'Android build failed' }
$adb = "$env:USERPROFILE\AppData\Local\Android\Sdk\platform-tools\adb.exe"
& $adb devices -l
# Continue with exactly one authorized test device.
& $adb reverse tcp:54321 tcp:54321
& $adb reverse --list
& $adb install -r android\app\build\outputs\apk\debug\app-debug.apk
& $adb logcat -v threadtime -T 1 StudyTimer:I AndroidRuntime:E '*:S'
```

Keep logcat in a separate terminal. Capture only this filtered output. Record phone,
OS, launcher, battery restrictions and timestamps. Do not record credentials or
raw bridge payloads. Enable automatic device time. Keep the host awake. Use Wi-Fi
for Android connectivity detection and USB for the actual loopback route.

## Checks and expected evidence

Open Roost, sign in as A with Remember Me, select team A, open Timer, then add
the focus widget. Tap the idle subject to cycle Focus, DBMS and OS. Use the
disposable local SQL editor to compare these read-only results before and after
each check. Match the session ID and confirm the original team and user.

```sql
select user_id, team_id, session_id, seq, state from public.active_sessions;
select user_id, team_id, session_id, event_type, seq, occurred_at
from public.session_events order by occurred_at desc limit 30;
select id, user_id, team_id, started_at, ended_at, focus_seconds, break_seconds
from public.study_sessions order by ended_at desc limit 20;
```

1. Swipe the app out of Recents. Tap Start. Observe Pending then a running clock.
   Reopen the app during the session and verify the same ID. Swipe away and Stop.
   Expect one start, one stop and one summary. Expected log markers are
   `Pending START`, `Start confirmed`, `Pending STOP`, `Stop confirmed`.
2. Double tap Start and Stop rapidly on a fresh session. Expect one transition
   each. Remove the USB reverse mapping during an in-flight request with
   `& $adb reverse --remove tcp:54321`. Restore it and check that an ambiguous
   start reads server state instead of starting later. Expect at most one ID.
3. Reboot while running using `& $adb reboot`. Unlock, authorize USB if needed,
   restore reverse forwarding, restart logcat and verify the original clock base.
   Repeat with Remember Me off. After process death expect Sign in required.
4. Leave a confirmed start overnight with screen off. Before opening Roost record
   the displayed time. Reconnect USB and restore forwarding. Open Timer to trigger
   server expiry. Verify a single summary capped at six focus hours. Chronometer
   alone does not enforce server deadlines. Record any overrun before reconciliation.
5. Let the access token expire while remembered. Use Stop and reopen the WebView.
   Expect one rotation and continued login. Revoke only the disposable user's
   session locally and wait for access expiry. Expect Sign in required on refresh.
   Switch to B and verify no A subject or command is sent. Sign back into A.
   Verify logout removes the native login, including after restart.
6. While running use `& $adb shell am force-stop com.roost.academic.spike`. Record
   launcher behavior. Android may suspend delivery and jobs until manual relaunch.
   Reopen Roost, verify the original ID and check that replay does not duplicate.
7. Last, turn on airplane mode, turn off Wi-Fi, and remove the USB mapping.
   Idle Start must say Offline and create no event. Restore connectivity, start,
   then disconnect again and Stop twice. Expect one `Pending OFFLINE_STOP`.
   Reboot and verify it remains. Switch accounts to verify isolation. The current
   build stops here. Use separate test profiles for further pending-stop cases.

After RPC approval, test a matching replay, a lost response, later break and resume,
another stop, leave and removal, invalid future times and an earlier valid stop
during a break. Each conflict must retain the original command visibly. A valid
pre-departure stop can only shorten the existing summary. Check both teams.
