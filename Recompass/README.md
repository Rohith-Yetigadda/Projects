<div align="center">

  <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 48 48" fill="none">
    <rect x="6" y="6" width="36" height="36" rx="11" fill="#082b20"/>
    <rect x="11.5" y="11.5" width="25" height="25" rx="8" fill="#0a7a53"/>
    <rect x="17" y="17" width="14" height="14" rx="4.5" fill="#4ade80"/>
    <circle cx="20.5" cy="20.5" r="2.5" fill="#ffffff" fill-opacity="0.95"/>
  </svg>

  # RECOMPASS
  ### Campus Nutrition Operating System & AI Dietitian

  **Hit your daily macros. Even with hostel mess food.**

  [![React](https://img.shields.io/badge/React-19.2-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
  [![Google Gemini](https://img.shields.io/badge/Google_Gemini-Self--Healing_Interactions-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/)
  [![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black)](https://firebase.google.com/)
  [![Vitest](https://img.shields.io/badge/Vitest-9_Suites_%7C_41_Tests-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev/)
  [![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com/)

  ---

  [Live App](https://recompass-tracker.vercel.app/) &bull; [Product Preview](#-product-preview) &bull; [Core Workflows](#-key-core-workflows) &bull; [Architecture](#-system-architecture) &bull; [Security Model](#-security--data-integrity) &bull; [Testing & CI](#-testing--quality-gates) &bull; [Deployment](#-local-setup--vercel-deployment)

</div>

---

## 📌 Executive Summary

**Recompass** is a full-stack nutritional operating system built for university students living in hostel dormitories and dining at institutional mess halls.

Generic fitness trackers assume home kitchens, digital scales, and barcode labels. Recompass adapts to institutional dining through calibrated Indian mess utensils (`ladle`, `paddle`, `cup/mug`, `piece`), timetable OCR extraction, dorm-appliance-constrained recipe generation, automated pantry inventory deduction, and an authenticated multimodal AI coach (**Compass AI**) backed by server-verified Firestore mutations.

Visitors and reviewers can explore the entire application immediately in 1 click using the **Try Sample Demo** sandbox from the Landing, Login, or Sign-Up page without creating an account (`sessionStorage`-persisted across reloads).

---

## 📸 Product Preview

| Tactical Daily Log (Desktop) | Dorm Cook Engine (Desktop) |
| :---: | :---: |
| ![Daily Log View](./docs/screenshots/daily-log.png) | ![Cook Engine View](./docs/screenshots/cook-desktop.png) |

| Compass AI Agent & Verified Actions (Mobile) | Dorm Cook Summary & Cards (Mobile) |
| :---: | :---: |
| ![Compass AI Mobile](./docs/screenshots/compass-mobile.png) | ![Cook Mobile View](./docs/screenshots/cook-mobile.png) |

---

## ⚡ Key Core Workflows

1. **Weekly Mess Menu Scanner (Multimodal OCR)**: Upload a mess timetable photo or PDF; Gemini Vision parses days (`Monday`–`Sunday`) and meals (`Breakfast`, `Lunch`, `Dinner`), strips dirty portion labels, and builds your weekly schedule.
2. **Tactical Daily Log & Apple Activity Rings**: Real-time Calories, Protein, Carbs, and Fats tracking with calibrated hostel mess portion presets, custom staples modal, and plate photo meal recognition.
3. **Dorm Room Cook Engine**: Generates sweet/savory-isolated high-protein recipes filtered by your stocked pantry ingredients and dorm hardware (*Electric Kettle, Induction, Microwave, Sandwich Toaster, Air Fryer, No-Cook*).
4. **Auto-Deduct Pantry & Groceries Sync**: Supports `"Auto"` unit inference as well as explicit user units (`pcs`, `packs`, `g`, `kg`, `ml`, `l`), performs metric-converted pantry merges & recipe deductions (`kg`↔`g`, `l`↔`ml`, `scoop`, `tbsp`, `slice`↔`pack`), preserves depleted `0`-quantity items for one-click restocking, and syncs low-stock items to your Groceries checklist.
5. **Compass AI Agent**: Grounded nutrition coach with image plate analysis and **server-executed agent commands** (`LOG_MEAL`, `ADD_PANTRY`, `ADD_GROCERIES`, `UPDATE_GOAL`, `UPDATE_WEIGHT`, etc.) validated by Zod schemas and persisted safely via backend Firestore handlers.
6. **Past-Week Performance & Dynamic Targets**: Week-by-week navigation (`< Prev | Next >`) for historical 7-day compliance rings, calorie/protein trajectories, and bodyweight trends alongside Katch-McArdle (5–55% body fat) / Mifflin-St Jeor target calculations.

---

## 🏗️ System Architecture

Recompass enforces a strict **Frontend → Service Layer → Authenticated BFF API → Database** architecture. React pages and components never import `firebase/firestore` or `firebase/auth` directly.

```mermaid
flowchart TD
    subgraph Client ["Client Layer (React 19 + Lazy Routes + ErrorBoundary)"]
        Pages["Pages (Thin Route Orchestrators)"]
        Components["Modular Domain Components (daily-log, compass, cook, ui)"]
        Hooks["State Hooks (useAuth, useDailyLog, useStaples, useWeeklyMenu)"]
        Services["Domain Repositories + apiClient (Bearer ID Token) + Demo Sandbox Store"]
    end

    subgraph Security ["Edge & API Security Boundary (/api/compass)"]
        CSP["Vercel Security Headers (CSP, HSTS, X-Frame-Options, nosniff)"]
        RateLimit["Pre-Auth IP (90/min) + Verified User (30/min) & IP (60/min) Rate Limiter"]
        AuthJWKS["Firebase Bearer Token Verification (jose Remote JWKS)"]
        Zod["Strict Shared Zod Request & Command Validation (src/shared/schemas.ts)"]
    end

    subgraph Backend ["Serverless Execution & AI"]
        Handlers["Action Router (api/_lib/compassHandlers.ts)"]
        AgentExec["Verified Agent Command Executor (api/_lib/agentExecutor.ts)"]
        Gemini["Self-Healing Gemini Client (42s Latency Budget + Live Discovery)"]
    end

    subgraph Data ["Google Cloud / Firebase Persistence"]
        Rules["Hardened firestore.rules (Subcollection + Type + Bounds Enforcement)"]
        Firestore[("Cloud Firestore (users/{uid}/*)")]
    end

    Pages --> Components
    Pages --> Hooks
    Hooks --> Services
    Client --- CSP
    Services -->|"CRUD via Repositories"| Rules
    Rules --> Firestore
    Services -->|"POST /api/compass (Bearer ID Token)"| RateLimit
    RateLimit --> AuthJWKS
    AuthJWKS --> Zod
    Zod --> Handlers
    Handlers --> Gemini
    Handlers --> AgentExec
    AgentExec -->|"Firestore REST (Service Account or Verified Caller Token)"| Firestore
```

### Self-Healing Gemini Model Resolution & Latency Budget
`api/_lib/geminiClient.ts` resolves models across per-tier priority chains (`FAST_CANDIDATES` / `REASONING_CANDIDATES`) with per-call `AbortController` timeouts, a `42s` live serverless latency cap, sticky cache failover, automatic retry without `thinking_level` if unsupported, and dynamic `ai.models.list()` fallback discovery whenever a model ID is deprecated or rate-limited (`404`/`429`).

---

## 🔒 Security & Data Integrity

- **Zero Unauthenticated AI Endpoints**: `POST /api/compass` extracts `Authorization: Bearer <Firebase ID Token>`, verifies signatures against Google Secure Token JWKS (`jose`), binds operations to verified `uid`, and returns `401` on missing/invalid tokens.
- **Server-Side Agent Execution**: Compass AI command blocks (`LOG_MEAL`, `ADD_PANTRY`, `ADD_GROCERIES`, etc.) are parsed, schema-validated via `CompassCommandSchema`, clamped via `clampMacroRecord`, and executed server-side in `api/_lib/agentExecutor.ts`.
- **Zod Input & Payload Guards**: All API actions share strict TypeScript + Zod contracts (`src/shared/schemas.ts`), a 15 MB payload limit, pre-auth IP rate limiting (`90/min`), and sliding-window post-auth limits (`30/min` per user, `60/min` per IP) returning `429` + `Retry-After`.
- **Hardened `firestore.rules`**: Restricts writes strictly to approved subcollections (`profile/main`, `logs`, `menus`, `pantry/current`, `groceries/current`, `staples/current`, `cook/preferences`, `weights/history`, `compass_sessions`), validating field types, string lengths, array sizes, and non-negative numeric bounds.
- **HTTP Security Headers (`vercel.json`)**: Configures strict `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
- **Session & Storage Hygiene**: Switching or signing out invokes `clearAllCachedData()` and `clearPortionAndMacroCaches()`, scrubbing user-scoped cache keys across `localStorage`, `sessionStorage`, and memory.

### Architecture Tradeoffs & Production Scaling Notes
- **Serverless Rate Limiter**: `api/_lib/rateLimit.ts` uses a bounded in-memory sliding-window `Map` (`MAX_BUCKETS = 5000`) per serverless isolate for zero-latency protection; upgrading cleanly to Redis/Upstash provides globally shared quotas across multi-region concurrent lambdas.
- **Resilient Profile Fetch & Offline SWR**: Client reads hydrate from `dataCache.ts` and handle transient Firestore network blips via `profileLoadError` recovery rather than misrouting authenticated users back to onboarding.

---

## 📁 Folder Structure

```text
Recompass/
├── api/
│   ├── compass.ts                  # Vercel BFF entry point (JWKS auth, rate limit, Zod validation)
│   └── _lib/
│       ├── auth.ts                 # Firebase ID token verification (jose JWKS) & client IP resolver
│       ├── agentExecutor.ts        # Server-verified execution for 30 Compass agent commands
│       ├── compassHandlers.ts      # Action router & response normalizers
│       ├── firestoreServer.ts      # Firestore REST client (Service Account or verified caller token)
│       ├── geminiClient.ts         # Self-healing Gemini Interactions client + dynamic discovery
│       ├── rateLimit.ts            # Sliding-window per-user & per-IP rate limiter
│       ├── schemas.ts              # Structured Gemini JSON output schemas
│       └── prompts/compassPrompts.ts
├── src/
│   ├── shared/schemas.ts           # Client/server shared Zod schemas & macro clampers
│   ├── types/                      # Domain types (nutrition, menu, pantry, chat)
│   ├── data/demoData.ts            # Pre-populated sample profile, menu, pantry & logs for Demo Mode
│   ├── services/                   # API client & Firestore/Demo repositories (zero DB in UI)
│   ├── hooks/                      # Domain state hooks (useAuth, useDailyLog, useStaples, useWeeklyMenu, useEscapeClose)
│   ├── lib/                        # Pure math & domain engines (nutritionCalculator, pantryDeduction, portionClassifier)
│   ├── contexts/                   # AuthContext & Demo sandbox lifecycle
│   ├── components/
│   │   ├── ErrorBoundary.tsx       # Route-level crash boundary & recovery UI
│   │   ├── compass/                # Modular chat list, action cards, history drawer, composer
│   │   ├── cook/                   # Ingredient selector, recipe cards, recipe detail modal
│   │   ├── daily-log/              # Meal cards, quantity picker, photo confirm, staples modals
│   │   ├── layout/                 # AppShell (Demo Mode banner) & Navigation
│   │   └── ui/                     # Reusable primitives (AppleActivityRing, ConfirmDialog, Dropdowns)
│   └── pages/                      # Thin route orchestrators loaded via React.lazy()
├── docs/screenshots/               # Desktop & mobile UI previews
├── tests/                          # Vitest unit, schema, React UI & BFF API integration suites
├── .github/workflows/ci.yml        # Automated Lint, Typecheck, Test & Build CI pipeline
├── firestore.rules                 # Hardened Cloud Firestore rules
├── vercel.json                     # SPA rewrites + security headers + CSP
└── vite.config.ts                  # Manual vendor chunk splitting & authenticated local /api/compass middleware
```

---

## ✅ Testing & Quality Gates

| Command | Purpose |
| :--- | :--- |
| `npm run lint` | Runs `oxlint` across the codebase (`0 warnings, 0 errors`) |
| `npm run typecheck` | Typechecks both `src/` (`tsc -b`) and `api/` (`tsc -p tsconfig.api.json --noEmit`) |
| `npm test` | Runs Vitest unit, Zod schema, UI `ErrorBoundary`, and mocked `POST /api/compass` API tests |
| `npm run build` | Builds code-split production bundles with `manualChunks` (`react`, `firebase`, `recharts`, `markdown`, `icons`) |

---

## 💻 Local Setup & Vercel Deployment

### Prerequisites
- **Node.js 20+** and **npm**
- A **Google Gemini API Key** ([Google AI Studio](https://aistudio.google.com/))
- A **Firebase Project** with Authentication & Cloud Firestore enabled

### Local Development
```bash
npm install
npm run dev
```
Create `.env` in `Recompass/`:
```env
# Server-side AI credentials
AI_API_KEY=your_gemini_api_key_here

# Firebase client SDK configuration
VITE_FIREBASE_API_KEY=your_firebase_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
VITE_FIREBASE_MEASUREMENT_ID=your_measurement_id

# Optional: Firebase Admin service account JSON (raw or base64) for server-side agent writes.
# When omitted, api/_lib/firestoreServer.ts authenticates writes using the caller's verified Firebase ID token under firestore.rules.
# FIREBASE_SERVICE_ACCOUNT=
```

### Vercel Deployment Notes
1. Add all `VITE_FIREBASE_*` public variables and keep `AI_API_KEY` secret (server-only).
2. Optionally set `FIREBASE_SERVICE_ACCOUNT` (minified JSON or base64 service account credentials) in Vercel Environment Variables if you want backend agent commands to sign short-lived OAuth admin tokens via `jose`; otherwise verified caller tokens enforce `firestore.rules` automatically.
3. Deploy `firestore.rules` with `firebase deploy --only firestore:rules`.

---

## 👥 Author

- **Rohith Sanjeev Reddy Yetigadda** ([@Rohith-Yetigadda](https://github.com/Rohith-Yetigadda))
- **License**: MIT License
