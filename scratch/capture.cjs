const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\konne balraju\\.gemini\\antigravity\\brain\\e1088c5f-f8d0-49ba-9b8d-945013067370';

async function run() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const proc = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9222',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--user-data-dir=' + path.join(ARTIFACT_DIR, 'scratch', 'chrome-profile-capture'),
    'http://localhost:8080/'
  ]);

  await new Promise((r) => setTimeout(r, 2000));

  const targets = await new Promise((resolve, reject) => {
    http.get('http://localhost:9222/json', (res) => {
      let d = '';
      res.on('data', (chunk) => (d += chunk));
      res.on('end', () => resolve(JSON.parse(d)));
    }).on('error', reject);
  });

  const page = targets.find((t) => t.url.includes('localhost:8080'));
  if (!page) throw new Error('Could not find page target on localhost:8080');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 1;
  const send = (method, params = {}) => {
    return new Promise((resolve, reject) => {
      const msgId = id++;
      const handler = (event) => {
        const res = JSON.parse(event.data);
        if (res.id === msgId) {
          ws.removeEventListener('message', handler);
          if (res.error) reject(new Error(JSON.stringify(res.error)));
          else resolve(res.result);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  };

  await new Promise((r) => (ws.onopen = r));
  console.log('Connected to Chrome DevTools WebSocket');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');
  await send('Console.enable');

  ws.addEventListener('message', (event) => {
    const data = JSON.parse(event.data);
    if (data.method === 'Runtime.exceptionThrown') {
      console.error('CRASH EXCEPTION STACK:', data.params.exceptionDetails.exception?.description || JSON.stringify(data.params.exceptionDetails));
    }
    if (data.method === 'Console.messageAdded' && data.params.message.level === 'error') {
      console.error('CONSOLE ERROR:', data.params.message.text);
    }
  });

  const capture = async (filePath) => {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(shot.data, 'base64'));
    console.log('Saved screenshot to:', filePath);
  };

  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await new Promise((r) => setTimeout(r, 1000));

  // Seed authenticated Supabase session into localStorage
  const authPayload = {
    access_token: "mock-jwt-token-authenticated",
    token_type: "bearer",
    expires_in: 36000,
    expires_at: Math.floor(Date.now() / 1000) + 36000,
    refresh_token: "mock-refresh-token",
    user: {
      id: "usr-balraju-1",
      aud: "authenticated",
      role: "authenticated",
      email: "balraju@roost.academic",
      email_confirmed_at: "2026-01-01T00:00:00.000Z",
      phone: "",
      user_metadata: {
        full_name: "Balraju Konne",
      },
      app_metadata: {
        provider: "email",
        providers: ["email"],
      },
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
  };

  await send('Runtime.evaluate', {
    expression: `
      (() => {
        localStorage.setItem('sb-zlnruelangdlcvytzuxa-auth-token', JSON.stringify(${JSON.stringify(authPayload)}));
        localStorage.setItem('hive-remember', '1');
        sessionStorage.setItem('roost_app_launched', '1');
      })()
    `,
  });

  // Reload page to let AppShell mount in authenticated state
  await send('Page.reload');
  for (let i = 0; i < 20; i++) {
    const check = await send('Runtime.evaluate', {
      expression: `Boolean(document.querySelector('h1')?.textContent?.includes('Good') || document.querySelector('input[placeholder*="Subject" i]'))`,
    });
    if (check?.result?.value) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  await new Promise((r) => setTimeout(r, 1000));

  let evalRes = await send('Runtime.evaluate', { expression: 'document.body.innerText' });
  console.log('Page content after auth seed:', evalRes.result.value.slice(0, 300));

  // 1. FULL DESKTOP DASHBOARD SCREENSHOT
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  await new Promise((r) => setTimeout(r, 1500));
  const desktopShotPath = path.join(ARTIFACT_DIR, 'desktop_dashboard_redesign.png');
  await capture(desktopShotPath);

  // 2. HERO ROW CLOSE-UP (Focus + Team side by side)
  const heroBox = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const heroRow = document.querySelector('.grid.grid-cols-1.md\\\\:grid-cols-12');
        if (heroRow) {
          const rect = heroRow.getBoundingClientRect();
          return { x: Math.floor(rect.x), y: Math.floor(rect.y), width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 };
        }
        return null;
      })()
    `,
    returnByValue: true,
  });

  const heroShot = path.join(ARTIFACT_DIR, 'hero_row_focus_and_team.png');
  if (heroBox?.result?.value) {
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: heroBox.result.value });
    fs.writeFileSync(heroShot, Buffer.from(shot.data, 'base64'));
    console.log('Saved hero row close-up to:', heroShot);
  }

  // 3. COMBINED ACTIVITY & RECENT SESSIONS CARD CLOSE-UP
  const combinedBox = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const cards = Array.from(document.querySelectorAll('.rounded-2xl.border, .rounded-xl.border'));
        const target = cards.find(c => c.textContent.includes('Activity Distribution') || c.textContent.includes("Today's Breakdown") || c.textContent.includes('No study sessions recorded'));
        if (target) {
          const rect = target.getBoundingClientRect();
          return { x: Math.floor(rect.x), y: Math.floor(rect.y), width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 };
        }
        return null;
      })()
    `,
    returnByValue: true,
  });

  const combinedShot = path.join(ARTIFACT_DIR, 'combined_activity_sessions_card.png');
  if (combinedBox?.result?.value) {
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: combinedBox.result.value });
    fs.writeFileSync(combinedShot, Buffer.from(shot.data, 'base64'));
    console.log('Saved combined card close-up to:', combinedShot);
  }

  // 4. ASSISTANT FAB CLOSE-UP
  const fabBox = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const fab = document.querySelector('button[aria-label="Open AI Assistant"]');
        if (fab) {
          const rect = fab.getBoundingClientRect();
          return { x: Math.max(0, Math.floor(rect.x - 20)), y: Math.max(0, Math.floor(rect.y - 20)), width: Math.ceil(rect.width + 40), height: Math.ceil(rect.height + 40), scale: 1 };
        }
        return null;
      })()
    `,
    returnByValue: true,
  });

  const fabShot = path.join(ARTIFACT_DIR, 'assistant_fab_closeup.png');
  if (fabBox?.result?.value) {
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: fabBox.result.value });
    fs.writeFileSync(fabShot, Buffer.from(shot.data, 'base64'));
    console.log('Saved Assistant FAB close-up to:', fabShot);
  }

  // 5. START STUDY SESSION -> CAPTURE ACTIVE STATE
  console.log('Starting focus session on "Algorithms & Data Structures"...');
  await send('Runtime.evaluate', {
    expression: `
      (async () => {
        const input = document.querySelector('input[placeholder*="Subject" i]');
        if (input) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(input, 'Algorithms & Data Structures');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise(r => setTimeout(r, 300));
          const startBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Start Focus'));
          if (startBtn) {
            startBtn.click();
          }
        }
      })()
    `,
    awaitPromise: true,
  });

  await new Promise((r) => setTimeout(r, 2000));
  const studyingShotPath = path.join(ARTIFACT_DIR, 'screenshot_3_session_studying.png');
  await capture(studyingShotPath);

  // 5. PAUSE STUDY SESSION -> CAPTURE PAUSED STATE
  console.log('Pausing focus session...');
  await send('Runtime.evaluate', {
    expression: `
      (async () => {
        const pauseBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Pause'));
        if (pauseBtn) pauseBtn.click();
      })()
    `,
    awaitPromise: true,
  });

  await new Promise((r) => setTimeout(r, 2000));
  const pausedShotPath = path.join(ARTIFACT_DIR, 'screenshot_4_session_paused.png');
  await capture(pausedShotPath);

  // Inspect badge text and computed color during pause
  const pausedBadgeInfo = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const badges = Array.from(document.querySelectorAll('span')).filter(s => s.textContent.includes('PAUSED') || s.textContent.includes('STUDYING') || s.textContent.includes('OFFLINE'));
        return badges.map(el => {
          const style = window.getComputedStyle(el);
          return { text: el.textContent, color: style.color, bg: style.backgroundColor, border: style.borderColor, className: el.className };
        });
      })()
    `,
    returnByValue: true,
  });
  console.log('Paused badge inspection:', JSON.stringify(pausedBadgeInfo.result.value, null, 2));

  console.log('Done!');
  ws.close();
  proc.kill();
}

run().catch((e) => {
  console.error('Run failed:', e);
  process.exit(1);
});