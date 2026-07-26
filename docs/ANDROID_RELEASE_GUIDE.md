# Android Release & Build Guide: Roost

This guide outlines the steps required to compile, test, and release Roost as an Android native APK/AAB bundle using Capacitor.

---

## 1. Prerequisites

- **Node.js**: v18+ or v20+
- **Android Studio**: Ladybug / Jellyfish (JDK 21 configured)
- **Android SDK**: API 34+ (Android 14)

---

## 2. Build Steps

```bash
# 1. Compile pure React SPA bundle to .output/public
npm run build:capacitor

# 2. Sync SPA bundle into native Android assets
npx cap sync android

# 3. Open project in Android Studio
npx cap open android
```

---

## 3. Platform Capabilities

- **Session Persistence**: Auth tokens are saved to native `SharedPreferences` via `Capacitor.Plugins.Preferences`.
- **Hardware Back Button**: Trapped in `android-boot.ts` to close open dialogs (`Escape`), navigate back (`window.history.back()`), or exit app at root.
- **Safe Area Insets**: Edge-to-edge rendering supported via `viewport-fit=cover`, `pt-safe`, and `pb-safe`.
- **Deep Links**: `appUrlOpen` listener routes `roost://` URLs into TanStack Router.
