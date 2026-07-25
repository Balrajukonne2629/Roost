# Android White Screen Root Cause & Resolution

## Root Cause
When running the application in static Single Page Application (SPA) mode inside Capacitor on Android, TanStack Start/Router's client hydration module (`hydrate` in `@tanstack/router-core/dist/esm/ssr/ssr-client.js`) throws an unhandled `Invariant failed` error during startup, resulting in a blank/white screen.

### Original Source Location
- **Module / Package:** `@tanstack/router-core`
- **Original Source File:** `packages/router-core/src/ssr/ssr-client.ts` (compiled to `node_modules/@tanstack/router-core/dist/esm/ssr/ssr-client.js`)
- **Function:** `hydrate(router: AnyRouter)`
- **Line Numbers:** Line 17–20 and Line 31–34 (`node_modules/@tanstack/router-core/dist/esm/ssr/ssr-client.js`)
- **Invariant Condition:**
  ```ts
  if (!window.$_TSR) {
    if (process.env.NODE_ENV !== "production") throw new Error("Invariant failed: Expected to find bootstrap data on window.$_TSR, but we did not. Please file an issue!");
    invariant();
  }
  ...
  if (!window.$_TSR.router) {
    if (process.env.NODE_ENV !== "production") throw new Error("Invariant failed: Expected to find a dehydrated data on window.$_TSR.router, but we did not. Please file an issue!");
    invariant();
  }
  ```

### Why It Fails Only in Capacitor Android Build
1. In Web/SSR mode (`vite dev` or cloud/server production), TanStack Start's Nitro server dynamically renders HTML per HTTP request and injects `<script>` tags setting `window.$_TSR` (with `window.$_TSR.router` dehydrated match data and state).
2. In Capacitor Android builds, the app is built as a static client-side bundle (`.output/public`) served locally from the device's WebView (`https://localhost`).
3. The post-build script (`scripts/generate-capacitor-index.js`) generates a static `index.html` without running an active SSR server.
4. When the JS bundle boots on Android inside the WebView, `window.$_TSR` is `undefined`. When `hydrateStart()` / `hydrate(router)` executes, it hits `if (!window.$_TSR)` and throws `Invariant failed`. This crashes JavaScript startup, preventing React from mounting the router and app tree, producing a persistent white screen.

---

## Files Modified
1. `scripts/generate-capacitor-index.js`
2. `src/lib/boot/android-boot.ts`

---

## Exact Line(s) Changed

### 1. `scripts/generate-capacitor-index.js` (Lines 34–45 added)
```diff
     <title>Roost Academic</title>
     ${clientCss ? `<link rel="stylesheet" href="${clientCss}" />` : ""}
+    <script>
+      window.$_TSR = window.$_TSR || {
+        buffer: [],
+        initialized: false,
+        router: {
+          matches: [],
+          manifest: undefined,
+          dehydratedData: undefined,
+          lastMatchId: undefined,
+        },
+      };
+    </script>
   </head>
```

### 2. `src/lib/boot/android-boot.ts` (Lines 21–30 added)
```diff
 export function initializeAndroidPlatform(): void {
   if (typeof window === "undefined") return;

+  // Initialize $_TSR hydration object fallback if missing in SPA / static Capacitor mode
+  (window as any).$_TSR = (window as any).$_TSR || {
+    buffer: [],
+    initialized: false,
+    router: {
+      matches: [],
+      manifest: undefined,
+      dehydratedData: undefined,
+      lastMatchId: undefined,
+    },
+  };

   // 1. Log boot phase
```

---

## Why the Fix Works
1. Pre-declaring `window.$_TSR` (with `buffer: []` and an empty `router.matches` array) satisfies `hydrate(router)`'s structural checks without mutating core TanStack Router code or altering routing architecture.
2. When `hydrate(router)` runs during client startup, `window.$_TSR` and `window.$_TSR.router` exist. `hydrate()` completes cleanly without throwing an `Invariant failed` error.
3. The router transitions to SPA client resolution, successfully matching and mounting the active route (e.g. `/` Login/Dashboard) in the Android WebView.

---

## Remaining Limitations
- Static Capacitor Android builds do not perform server-side data pre-fetching during HTML generation (as there is no native Node server on device). Data fetching relies on client-side React Query / Supabase auth checks upon app initialization, as expected for native hybrid applications.
