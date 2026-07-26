# Roost Developer Onboarding Guide

Welcome to the Roost engineering team! This guide will get you up and running with the codebase.

---

## 1. Project Setup

```bash
# Install dependencies
npm install

# Run automated unit & integration test suite
npm run test

# Start Web local dev server
npm run dev
```

---

## 2. Environment Variables

Create a `.env` file in the root directory:

```env
VITE_SUPABASE_URL=https://your-supabase-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-anon-key
```

---

## 3. Available npm Scripts

- `npm run dev`: Launch local Vite dev server.
- `npm run test`: Execute automated Node test suite.
- `npm run build`: Compile Web SSR Nitro build to `.output/server`.
- `npm run build:capacitor`: Compile pure React SPA build to `.output/public`.
- `npx cap sync android`: Copy built assets to Android project.
