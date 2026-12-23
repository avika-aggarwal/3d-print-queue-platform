# 3D-Print Scheduling & Queue Platform

A real-time web platform built with **JavaScript**, **Cloud Firestore**, **Cloud Storage for Firebase**, and **Google Cloud Functions** to schedule campus 3D-print jobs, track live queue status, and automatically resolve booking conflicts.

> **Scope note:** This is a software scheduling and queue coordination platform—it does not connect directly to printer hardware or internal university IT/SSO systems.

## Features

- **University-scoped accounts (`@utexas.edu`):** Client-side and server-side email domain checks restrict access to campus accounts. Passwords are handled exclusively by **Firebase Authentication** and are never stored in Firestore or this repository.
- **Role-based access control:** New accounts default to the `student` role. Privileged actions (`ta` / `admin`) require Firebase Auth custom claims set only via the Admin SDK (`setUserRole` Cloud Function).
- **Large 3D file management:** Resumable uploads for `.stl`, `.3mf`, `.obj`, and `.gcode` files (up to 250 MB) stored in Cloud Storage for Firebase (`uploads/{uid}/{jobId}/{filename}`), with automated 30-day cleanup for finished/cancelled jobs.
- **Real-time queue updates:** Live `onSnapshot` listeners push printer status, queue ordering, and job state changes across connected clients immediately.
- **Automated conflict resolution:**
  - `createBooking` (callable Cloud Function) uses a **Firestore Transaction** to prevent simultaneous double-bookings and automatically shifts overlapping requests to the next open slot (+15 min cooldown buffer).
  - `onPrinterStatusChanged` (Firestore trigger) automatically reassigns affected bookings to a compatible backup printer whenever a printer enters `maintenance` or `offline`.
  - `auditLogs` records every automatic conflict resolution for TA/admin visibility.
- **Built-in Demo Mode:** Runs out of the box with seeded sample printers and jobs so reviewers can test the full workflow (including conflict auto-shifting and printer failover) without needing live cloud credentials.

## Architecture & Encapsulation

```text
├── src/
│   ├── config/          # Environment loader & lazy Firebase SDK init
│   ├── domain/          # Pure JS business logic (zero Firebase imports)
│   │   ├── booking.js   # Overlap checks, buffer math, next-slot finder
│   │   ├── fileRules.js # @utexas.edu check, file extensions & size limits
│   │   └── status.js    # Queue state machine & role helpers
│   ├── services/        # Encapsulated adapters (real Firebase + Demo Mode)
│   │   ├── authService.js
│   │   ├── queueService.js
│   │   ├── bookingService.js
│   │   └── storageService.js
│   ├── data/            # Seeded sample data for Demo Mode
│   └── ui/              # Modular DOM renderer & event controller
├── functions/src/       # Google Cloud Functions (2nd gen, Node 20)
│   ├── bookings.js      # Transactional createBooking & cancelBooking
│   ├── triggers.js      # onFileFinalized & onPrinterStatusChanged failover
│   ├── cleanup.js       # Daily scheduled Storage retention cleanup
│   ├── conflictResolver.js
│   └── index.js         # Exports & admin-only setUserRole
├── tests/
│   └── domain.test.js   # Unit tests (Node built-in test runner)
├── firestore.rules      # Security rules (domain + custom claims)
├── firestore.indexes.json
├── storage.rules        # File extension, ownership & 250 MB cap
└── firebase.json        # Hosting, Functions & Emulator Suite config
```

## Quick Start (Demo Mode)

No Firebase account or API keys are required to run locally:

```bash
npm install
npm test
npm run dev
```

Open the local URL printed by Vite. You can sign in with any `@utexas.edu` email (demo mode keeps everything in memory and never saves passwords) or click **Sign in as Lab TA (Admin View)** to test marking a printer as `maintenance` and watching its scheduled job auto-reassign.

## Connecting Live Firebase (Production)

1. Create a Firebase project and enable **Authentication** (Email/Password), **Cloud Firestore**, **Cloud Storage**, and **Cloud Functions (2nd gen)**.
   - Note: Cloud Functions and Cloud Storage require the **Blaze** pay-as-you-go plan, which still includes generous no-cost monthly/daily quotas. Set a Google Cloud **budget alert** (e.g., \$1 / \$5 / \$10) immediately after enabling billing.
2. Copy `.env.example` to `.env`, set `VITE_DEMO_MODE=false`, and fill in your Firebase web app config values.
3. Install Cloud Functions dependencies:
   ```bash
   cd functions && npm install && cd ..
   ```
4. Deploy rules, indexes, functions, and hosting:
   ```bash
   firebase deploy
   ```
5. To grant yourself `admin` privileges (for printer management and audit logs), assign a custom claim `{ role: "admin" }` via a trusted local Admin SDK script—never commit your service account JSON key.

## Security Notes

- Never commit `.env` files, service account JSON keys, or real student data.
- Firebase web config values identify your project on the client; real data protection is enforced by `firestore.rules`, `storage.rules`, and server-side checks in `functions/`.
- `bookings` and `auditLogs` have `allow write: if false;` in `firestore.rules` so clients cannot bypass conflict checks.
