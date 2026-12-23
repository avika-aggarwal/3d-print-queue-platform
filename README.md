# 3D-Print Scheduling & Queue Platform

A real-time web platform built with **JavaScript**, **Cloud Firestore**, **Cloud Storage for Firebase**, and **Google Cloud Functions (2nd gen)** to schedule campus 3D-print jobs, track live queue status, and automatically resolve booking conflicts.

> **Live Interactive Demo (Demo Mode):**  
> [https://avika-aggarwal.github.io/3d-print-queue-platform/](https://avika-aggarwal.github.io/3d-print-queue-platform/)

## Why a Demo Mode?

The production deployment is connected to a live Firebase backend restricted to `@utexas.edu` accounts, with **250 MB** file upload rules and server-side Cloud Functions. To protect student privacy, prevent spam on the live queue, and keep cloud usage secure, production credentials (`.env`) are intentionally excluded from this repository.

Instead, the live link and default local setup run in **Demo Mode** (`VITE_DEMO_MODE=true`), which runs 100% in browser memory using seeded sample data (`src/data/demoSeed.js`). All actions mirror the real backend behavior and reset on refresh.

## How to Explore the Demo

1. Open the [Live Demo](https://avika-aggarwal.github.io/3d-print-queue-platform/).
2. **Student View:** Click **Sign In** using the pre-filled demo credentials (`alex.rivera@utexas.edu` / `demo1234`, or any `@utexas.edu` email).
   - **Upload a file:** Submit any `.stl`, `.3mf`, `.obj`, or `.gcode` file to see chunked upload progress and queue insertion.
   - **Schedule & auto-resolve conflicts:** Pick a queued job and request an overlapping slot on a busy printer—the booking service automatically shifts it to the next open slot with a **15-minute cooldown buffer**.
   - **My Prints (History):** Switch to the **My Prints** tab to view only your own past uploads (including completed and cancelled jobs).
3. **Lab TA / Admin View:** Sign out and click **Sign in as Lab TA (Admin View)**.
   - Change a printer's status to **`maintenance`** or **`offline`** to trigger automatic failover reassignment and inspect the **Automated Conflict Resolution Log**.

*(Note: This is a software scheduling and queue coordination platform—it does not connect directly to physical printer hardware or internal university SSO.)*

## Architecture & Key Features

- **Encapsulated Layers:** Pure business logic lives in `src/domain/` (zero Firebase imports, unit-tested with `node --test`). Backend adapters live in `src/services/` so the UI never queries Firestore paths directly.
- **University-Scoped Auth & Security:** Passwords are managed exclusively by **Firebase Authentication** (never stored in Firestore or Git). New accounts default to the `student` role; `ta`/`admin` access requires Firebase Auth custom claims (`setUserRole` Cloud Function).
- **Real-Time Queue:** `src/services/queueService.js` subscribes to live Firestore updates via `onSnapshot` with proper unsubscribe cleanup.
- **Large File Management:** Resumable uploads (`.stl`, `.3mf`, `.obj`, `.gcode`, up to 250 MB) stored at `uploads/{uid}/{jobId}/{filename}` with automated 30-day retention cleanup.
- **Automated Conflict Resolution (Cloud Functions, Node 22):**
  - `createBooking` / `cancelBooking`: Firestore **Transactions** prevent simultaneous double-bookings and auto-shift overlapping slots.
  - `onFileFinalized`: Transitions jobs from `uploading` → `queued` once Cloud Storage confirms the upload.
  - `onPrinterStatusChanged`: Auto-reassigns affected bookings to a compatible backup printer on downtime.
  - `cleanupExpiredFiles`: Daily scheduled cleanup for old completed/cancelled print files.
  - `setUserRole`: Admin-only callable to assign `student`, `ta`, or `admin` custom claims.

```text
├── src/
│   ├── config/          # Environment loader & lazy Firebase SDK init
│   ├── domain/          # Pure JS logic (booking math, file rules, status machine)
│   ├── services/        # Firebase & Demo Mode adapters (auth, queue, booking, storage)
│   ├── data/            # Seeded sample data for Demo Mode
│   └── ui/              # Dashboard UI & My Prints privacy view
├── functions/src/       # Google Cloud Functions (2nd gen, Node 22)
├── tests/domain.test.js # Unit tests for overlap math, email gate & file rules
├── firestore.rules      # Security rules (@utexas.edu + role separation)
├── storage.rules        # Upload ownership, file type & 250 MB cap
└── firebase.json        # Hosting, Functions & Emulator Suite config