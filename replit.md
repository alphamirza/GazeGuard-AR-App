# GazeGuard - Privacy-First AR Modesty Assistant

## Overview
A privacy-first AR modesty assistant web app that uses on-device browser-based computer vision to overlay modest attire on detected individuals in real-time. No video data is ever transmitted externally.

## Architecture
- **Frontend**: React + Vite + TypeScript + Tailwind CSS + shadcn/ui
- **Backend**: Express.js + TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **Auth**: Custom email/password authentication with bcrypt hashing and express-session (stored in PostgreSQL)
- **AI/ML**: TensorFlow.js + MoveNet MultiPose Lightning for real-time on-device pose detection
- **Routing**: wouter (frontend), Express (backend)
- **State**: TanStack Query for server state

## Key Features
- Email/password registration and login
- 7-day free trial subscription system with post-trial paid plans ($1/month or $10/year)
- Profile/Account page with password change and subscription management
- User-configurable settings (modesty level, overlay style, sensitivity)
- Real-time AI-powered person detection using MoveNet (17 keypoints per person, multi-person)
- 8 garment overlay styles: Soft Veil, Shayla, Khimar, Niqab, Al Amira, Turban, Privacy Mask, Loose Fit
- Color extraction from detected clothing region for auto-matched overlays
- AR view with webcam + canvas overlay - full-screen immersive layout
- Debug mode showing pose skeleton, keypoints, and detection metrics
- Trial enforcement: expired trials/subscriptions block AR view access until user subscribes
- Glassmorphism UI effects on Landing and Settings pages

## AI/ML Pipeline
- **Model**: MoveNet MultiPose Lightning (TensorFlow.js, WebGL backend)
- **Detection**: Runs at ~12fps, rendering at 60fps via separate requestAnimationFrame loop
- **Keypoints**: 17 body landmarks (nose, eyes, ears, shoulders, elbows, wrists, hips, knees, ankles)
- **Color Extraction**: Samples pixels from torso region (between shoulders and hips) to extract dominant clothing color
- **Overlay Rendering**: Canvas 2D with gradient fills, bezier curves, and semi-transparent garment shapes anchored to keypoints
- **Files**:
  - `client/src/lib/pose-detector.ts` - TF.js model initialization and pose detection
  - `client/src/lib/overlay-renderer.ts` - Style-specific canvas overlay drawing + color extraction

## Overlay Styles
| Style ID | Label | Coverage |
|---|---|---|
| hijab | Soft Veil | Head + neck drape to shoulders |
| shayla | Shayla | Head + flowing drape to chest |
| khimar | Khimar | Head + cape to waist |
| niqab | Niqab | Head + face veil (eyes visible) |
| al-amira | Al Amira | Close-fitting head + neck |
| turban | Turban | Head wrap only |
| privacy-mask | Privacy Mask | Head + full face coverage |
| loose-fit | Loose Fit | Full body covering (abaya-like) |

## Project Structure
```
shared/
  models/auth.ts       - Users & sessions tables, register/login schemas
  schema.ts            - Subscriptions & user settings tables
  routes.ts            - Shared API contract (Zod schemas)
server/
  routes.ts            - API route handlers
  storage.ts           - Database CRUD operations
  replit_integrations/auth/
    replitAuth.ts      - Auth setup, routes, middleware (email/password)
    storage.ts         - Auth-specific DB operations
    index.ts           - Auth exports
client/src/
  pages/
    Landing.tsx        - Public landing page
    AuthPage.tsx       - Login/register forms
    ARView.tsx         - AR camera view with real AI detection (protected, immersive full-screen layout)
    Settings.tsx       - User settings with 8 garment styles (protected)
    Profile.tsx        - Account management, password change, subscription plans
  lib/
    pose-detector.ts   - TensorFlow.js MoveNet initialization and pose detection
    overlay-renderer.ts - Canvas overlay rendering for all 8 garment styles + color extraction
  hooks/
    use-auth.ts        - Auth state (login, register, logout)
    use-settings.ts    - Settings CRUD
    use-subscription.ts - Subscription state
  components/
    Navigation.tsx     - Sidebar/bottom nav
    TrialBanner.tsx    - Trial countdown banner
```

## API Routes
- POST /api/auth/register - Create account (email, password, firstName, lastName?)
- POST /api/auth/login - Login with email/password
- POST /api/auth/logout - Destroy session
- GET /api/auth/user - Get current user (authenticated)
- PATCH /api/auth/profile - Update name fields
- POST /api/auth/change-password - Change password (requires current password)
- GET /api/subscription - Get subscription (auto-creates trial, auto-expires)
- POST /api/subscription/activate - Activate paid plan (monthly/yearly)
- POST /api/subscription/cancel - Cancel subscription
- POST /api/overlay/generate - Get (or start generating) the cached overlay for a pose signature
- GET /api/overlay/assets/:cacheKey - Poll a generated overlay
- GET /api/overlay/library - Cached overlays + renderer info (Settings → Generative Studio)

## Database Tables
- `sessions` - Express session storage (connect-pg-simple)
- `users` - id (uuid), email (unique, required), password (hashed), firstName, lastName, profileImageUrl, timestamps
- `subscriptions` - userId FK, status (trial/active/expired), plan (none/monthly/yearly), trial dates, paidUntil, isActive
- `user_settings` - userId FK, modestyLevel, overlayStyle, sensitivity, showDebug, generativeEnabled, gazeLingerMs
- `overlay_assets` - cacheKey (unique), style, palette, quality, signature (jsonb), status, provider, kind, asset, matte, upgradePending, hits

## Generative Overlay Pipeline
Cache-first, privacy-preserving AR styling:
1. **On-device trigger** (`client/src/lib/head-exposure.ts`, `client/src/lib/overlay-generator.ts`) — every frame samples the head band for exposed hair/skin; a new exposed head starts one draft request, and a gaze that lingers (`gazeLingerMs`, default 0.8s) or an Enhance tap requests the pose-matched HQ variant. Never per frame.
2. **Pose signature** (`shared/overlay.ts`) — keypoints collapse into quantised tilt / yaw / pitch / head-width / shoulder / exposure buckets; the cache key is `style | palette | quality | signature`. Only these numbers leave the device — no frames, images or identities.
3. **Generation** (`server/overlay/`) — cache hit replays instantly (`hits` counter). On a miss, the local studio renderer writes a transparent, pose-matched garment SVG sprite immediately; for HQ requests with `WAN_API_KEY`, Wan 2.2 (`wan2.2-t2v-plus`, DashScope) renders a green-screen garment clip in the background and the row is upgraded to video (`upgradePending`).
4. **Compositing** (`client/src/lib/overlay-renderer.ts`) — the sprite/clip is anchored to the eye line and ear span (240×260 asset, head anchor at 120,100, 116 px reference) and cross-faded in over the procedural fallback; chroma-keyed video frames are matted at ≤20 fps.

Without `WAN_API_KEY` the studio renderer handles everything, so the feature works offline; the AR HUD shows the active renderer and the Settings page lists the cached overlays.

## Design
- Color palette: Deep teal-green primary (HSL 164 52% 28%), mint teal secondary (HSL 168 30% 92%)
- Logo: `attached_assets/logo_no_bg.png` (background removed), imported via `@assets/logo_no_bg.png`
- Fonts: Space Grotesk (display), DM Sans (body)
- Glassmorphism effects on Landing and Settings pages
- Dark mode support via CSS variables
