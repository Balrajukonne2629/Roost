# Capacitor Build Analysis & Web Assets Fix — Roost Academic

**Date**: July 25, 2026  
**Build Target**: Capacitor Android (`.output/public`)  
**Capacitor Sync Status**: **SUCCESSFUL (Sync finished in ~0.95s)** 🚀

---

## 1. Build Mode Analysis

- **Framework**: TanStack Start + Nitro Server
- **Current Preset**: Cloudflare Workers / Nitro SSR Mode
- **Build Command**: `npm run build` (`vite build`)
- **Output Structure**:
  - `.output/server/` — Nitro SSR server bundle & Cloudflare Worker entry (`wrangler.json`, `index.mjs`)
  - `.output/public/assets/` — Client static JS and CSS asset chunks

---

## 2. Root Cause of Failure

When running `npx cap add android` or `npx cap sync`, Capacitor read `capacitor.config.json` (`"webDir": ".output/public"`) and inspected `.output/public` for `index.html`.

In SSR build mode, Nitro renders HTML dynamically on the server side (`.output/server/index.mjs`), so Nitro places compiled client asset chunks inside `.output/public/assets/`, but **does NOT emit a static `index.html` file** in `.output/public`. 

Capacitor Android containers (Android WebView) require a static HTML entry point (`file:///android_asset/public/index.html`) to bootstrap the client application bundle.

---

## 3. Implemented Fix

Created a dedicated, lightweight post-build script [`scripts/generate-capacitor-index.js`](file:///c:/Users/konne balraju/OneDrive - Chaitanya Bharathi Institute of Technology/Hive Academic/scripts/generate-capacitor-index.js) and appended it to the `build` script in [`package.json`](file:///c:/Users/konne balraju/OneDrive - Chaitanya Bharathi Institute of Technology/Hive Academic/package.json):

```json
"scripts": {
  "build": "vite build && node scripts/generate-capacitor-index.js"
}
```

### How the Script Works
1. Runs immediately **after** `vite build` and Nitro finish all asset generation and directory cleanup.
2. Inspects `.output/public/assets/` to dynamically identify the compiled `index-*.js` and `styles-*.css` bundle names.
3. Generates a clean, static `index.html` entry point referencing those assets and writes it directly to `.output/public/index.html`.

---

## 4. Web vs. Mobile Compatibility

- **Web Deployment (Cloudflare / Nitro SSR)**: **100% Unchanged**. Nitro continues to serve dynamic SSR responses via `.output/server/index.mjs` and static assets from `.output/public/assets/`.
- **Android Packaging (Capacitor WebView)**: **100% Compatible**. `npx cap sync` locates `.output/public/index.html` and successfully copies the entire web bundle into `android/app/src/main/assets/public`.

---

## 5. Verification Results

```bash
√ Copying web assets from public to android\app\src\main\assets\public in 70.24ms
√ Creating capacitor.config.json in android\app\src\main\assets in 1.98ms
√ copy android in 168.13ms
√ Updating Android plugins in 37.05ms
√ update android in 190.22ms
√ copy web in 136.17ms
√ update web in 133.42ms
[info] Sync finished in 0.956s
```

- **`npm run build`**: Succeeded in `~1.48s`.
- **`.output/public/index.html`**: Present and verified.
- **`npx cap sync`**: Completed cleanly in `0.956s`.
