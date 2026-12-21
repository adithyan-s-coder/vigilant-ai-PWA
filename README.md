# VIGILANT AI Engine

**Don't just predict failure. Find the last safe moment to act.**

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla%20ES6-F7DF1E?logo=javascript&logoColor=black)
![HTML5](https://img.shields.io/badge/HTML5-Frontend-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-UI%20Theme-1572B6?logo=css3&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.0%2B-4479A1?logo=mysql&logoColor=white)

A software-only predictive-maintenance decision-support platform. Instead of only flagging that a machine is degrading, it models the **Three-Clock** tradeoff (Failure Clock, Cost Clock, and Safety/Operation Clock) to estimate the **last safe, economically reasonable intervention window** before critical condition — and explains why in plain language.

---

## 1. Full Project Overview

### The Problem
Traditional monitoring only tells an engineer *"something is wrong."* Standard predictive maintenance goes one step further: *"this machine may fail in X hours."* Maintenance teams still need the harder operational answer: **"When is the last safe moment to act?"**
- Acting too early wastes remaining useful life and planned uptime.
- Acting too late risks sudden failure, emergency repair premiums, and costly production loss.

### The Solution: Three-Clock Model
The **VIGILANT AI Engine** combines three clocks for every monitored asset:
1. **Failure Clock:** Projects health deterioration toward the asset's critical health threshold (`critical_health_threshold`) with an $R^2$-adjusted uncertainty range.
2. **Cost Clock:** Compares **Act Now** vs. **Wait** vs. **Unplanned Failure** using per-asset assumptions from the `cost_models` table.
3. **Safety / Operation Clock:** Maps current condition and urgency into operational states (`Safe` → `Restricted` → `Unsafe` → `Shutdown`) and concrete actions (`Continue monitoring`, `Inspect`, `Schedule maintenance`, `Reduce load`, `Restrict operation`, `Immediate shutdown`).

---

## 2. End-to-End Application Workflow

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ 1. AUTHENTICATION & SINGLE-ACCOUNT ACCESS                                │
│    login.html -> POST /api/auth/register (1 active user, >=8 chars + sym)│
│               -> POST /api/auth/login (pbkdf2_sha256 + JWT)              │
│               -> Settings -> Delete Account frees slot for next user     │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ 2. DATA INGESTION & SIMULATION                                           │
│    • CSV Upload (data.html -> POST /api/data/upload)                     │
│    • Synthetic Simulation (simulation.html -> POST /api/simulation/run)  │
│      Scenarios: Healthy, Temporary Anomaly, Gradual / Rapid Det., Failure│
└────────────────────────────────────┬─────────────────────────────────────┘
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ 3. EXPLAINABLE ML PIPELINE (backend/analysis_pipeline.py)                │
│    1) anomaly_detection.py     IsolationForest(150) / <10 z-score fallback│
│    2) health_score.py          100->30->0 curve + anomaly/trend penalties│
│    3) deterioration_analysis.py OLS slope/hr + R^2 trend confidence      │
│    4) rul_estimator.py         Critical-time range (widens as R^2 drops) │
│    5) risk_engine.py           0-100 score (LOW/MEDIUM/HIGH/CRITICAL)    │
│    6) last_safe_moment_engine  Pulls window earlier by risk + 4h lead    │
│    7) recommendation_engine    Plain-language reasons + safety state     │
│    8) cost_engine.py           Act Now vs Wait vs Failure comparison     │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ 4. PERSISTENCE, DASHBOARD & BACKGROUND ALERTS                            │
│    • Persists Prediction, InterventionWindow, SensorReading flags, Alert │
│    • Dashboard (dashboard.html): Hero VIGILANT AI card, Timeline,        │
│      Health ring, 4 Sensor cards, 4 Chart.js charts, Cost comparison     │
│    • CRITICAL Alerts:                                                    │
│      - In-app Alerts feed & Notification Bell popover                    │
│      - Background OS Desktop Notifications via Service Worker (sw.js)    │
│      - Off-site SMTP Email Dispatch (notifications.py) when configured   │
│    • Maintenance scheduling & Fleet Analytics (maintenance / analytics)  │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Languages & Technology Stack

- **Languages:** Python, JavaScript (Vanilla ES6), HTML5, CSS3, SQL
- **Backend:** FastAPI, Pydantic v2, SQLAlchemy, PyMySQL, Uvicorn
- **Machine Learning & Data:** pandas, NumPy, scikit-learn (`IsolationForest`), SciPy
- **Frontend:** Plain HTML5, CSS3 (Jet Black `#0B0B0C` / Smoke Grey `#8A8D93` / Cherry Red `#C8102E` / White `#FFFFFF`), Vanilla JS, Chart.js (bundled locally in `frontend/js/chart.umd.min.js`), Font Awesome, Service Worker (`sw.js`)
- **Database:** MySQL 8.0+ (10 relational tables with foreign keys; SQLite fallback via `DATABASE_URL` for quick local runs)
- **Testing:** `pytest` + `httpx2` (`TestClient`)

*(No React, Vue, Angular, TypeScript, Tailwind, Bootstrap, Vite, PostgreSQL, MongoDB, or IoT hardware.)*

---

## 4. Key Features

- **Single-Account Access & Strong Password Policy:** `POST /api/auth/register` enforces a single registered account at a time (`409` if occupied, freed via **Settings → Delete Account**), passwords of at least **8 characters with 1 symbol**, `pbkdf2_sha256` hashing, JWT session tokens, show/hide password toggle, and password-reset request logging (`POST /api/auth/forgot-password`).
- **Live Executive Dashboard:** Hero `VIGILANT AI` card, color-coded 5-stage Machine Timeline (`NORMAL` → `WARNING` → `INTERVENTION WINDOW` → `CRITICAL` → `FAILURE`), focus-machine selector, health ring, 4 sensor cards with normal ranges and status pills, 4 Chart.js trend charts, `What Happens If I Wait?` cost comparison, and plain-language reasons.
- **Asset Management & Detail Drilldown:** Register new machines (`+ Add Asset`), search/filter by risk and condition, inspect per-asset sensor trends, failure history, maintenance history, and jump straight to scheduling maintenance.
- **Validated CSV Upload:** Validates `.csv` extension, UTF-8 encoding, required columns (`timestamp, machine_id, temperature, vibration, current, load, operating_hours`), finite numeric bounds, and timestamps, then automatically re-runs the ML pipeline for updated machines.
- **Real Simulation Engine:** Generates synthetic sensor readings with drift and noise for 5 scenarios (`Healthy`, `Temporary Anomaly`, `Gradual Deterioration`, `Rapid Deterioration`, `Near Failure`), stores them in the database, re-runs the full pipeline, and compares Before vs. After health, risk, critical time, and intervention window.
- **Background & Off-Site CRITICAL Notifications:**
  - Service Worker (`frontend/sw.js`) + `20s` background polling dispatches OS desktop alerts for newly triggered `CRITICAL` machines even when minimized or on another tab.
  - `backend/notifications.py` sends SMTP email alerts to the registered user when `SMTP_HOST` is configured in `backend/.env` — delivering alerts even when the browser is closed.
- **Configurable Per-Machine Settings:** Persist per-machine sensor/health thresholds (recalculating predictions automatically), per-machine cost models, user profile updates, and account deletion.

---

## 5. Folder Structure

```text
LSM-main/
├── backend/
│   ├── __init__.py
│   ├── main.py                 FastAPI entrypoint, static serving & no-cache middleware
│   ├── database.py             SQLAlchemy engine/session (.env + DATABASE_URL)
│   ├── models.py               ORM models mirroring database/schema.sql (10 tables)
│   ├── schemas.py              Pydantic v2 request/response schemas
│   ├── auth_utils.py           pbkdf2_sha256 hashing + UTC JWT session tokens
│   ├── notifications.py        SMTP email dispatcher for CRITICAL machine alerts
│   ├── analysis_pipeline.py    End-to-end Three-Clock pipeline orchestrator
│   ├── seed.py                 Demo user + 5 machines (72h history) seeder
│   ├── routers/
│   │   ├── auth.py             /api/auth/* (login, register, registration-status, forgot-password)
│   │   ├── dashboard.py        /api/dashboard
│   │   ├── assets.py           /api/assets/*
│   │   ├── data.py             /api/data/upload
│   │   ├── simulation.py       /api/simulation/run
│   │   ├── predictions.py      /api/predictions/*
│   │   ├── intervention.py     /api/intervention-windows
│   │   ├── maintenance.py      /api/maintenance/* (GET, POST, PATCH/PUT)
│   │   ├── alerts.py           /api/alerts/* (GET, PATCH/PUT read)
│   │   ├── analytics.py        /api/analytics
│   │   └── settings.py         /api/settings/* (thresholds, costs, user, delete account)
│   └── ml/
│       ├── anomaly_detection.py       IsolationForest(150) + <10 z-score fallback
│       ├── deterioration_analysis.py  OLS slope/hour + R^2 trend confidence
│       ├── health_score.py            100->30->0 channel score + capped penalties
│       ├── rul_estimator.py           Critical-time range widening on low R^2
│       ├── risk_engine.py             0-100 risk score (avg anomaly + health + urgency)
│       ├── cost_engine.py             Act now / wait / failure demonstration estimates
│       ├── recommendation_engine.py   6 operational actions + safety clock state
│       └── last_safe_moment_engine.py Risk pull-in + 4h lead time window engine
├── frontend/
│   ├── favicon.svg             Custom project tab icon
│   ├── sw.js                   Service Worker for background CRITICAL alerts
│   ├── css/                    style.css, responsive.css
│   ├── js/                     api.js, auth.js, chart.umd.min.js + 11 page modules
│   └── *.html                  12 pages (login, dashboard, assets, asset-detail, data,
│                               predictions, intervention-windows, maintenance, alerts,
│                               analytics, simulation, settings)
├── database/
│   ├── schema.sql              MySQL schema (10 tables with foreign keys)
│   └── seed.sql                Idempotent MySQL base seed script
├── sample_data/                Sample CSVs (healthy, deterioration, near_failure, machines)
├── tests/                      pytest unit & FastAPI integration suite (13 tests)
├── .gitattributes              GitHub Linguist rules for accurate language breakdown
├── .env.example                Environment & optional SMTP configuration template
├── requirements.txt            Python dependencies
└── README.md
```

---

## 6. Installation & Running

### Prerequisites
- Python 3.10+
- MySQL 8.0+ server running locally (or reachable via `DATABASE_URL`)

### Setup Steps

```bash
# 1. Create and activate a virtual environment
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate

# 2. Install dependencies
pip install -r requirements.txt

# 3. Configure environment
cp .env.example backend/.env  # edit DATABASE_URL, SECRET_KEY, and optional SMTP_* vars

# 4. Create the MySQL database + schema + optional base seed
mysql -u root -p < database/schema.sql
mysql -u root -p < database/seed.sql   # optional base SQL seed

# 5. Seed full 72h demo sensor data + run initial ML pipeline
python backend/seed.py

# 6. Run the app (from project root)
uvicorn backend.main:app --reload
```

- **App URL:** `http://127.0.0.1:8000/login.html`
- **Interactive API Docs (Swagger UI):** `http://127.0.0.1:8000/docs`
- **Health Check:** `http://127.0.0.1:8000/api/health`

*(Optional SQLite quick local mode: set `DATABASE_URL=sqlite:///./backend/last_safe_moment.db` before running `seed.py` and `uvicorn`.)*

---

## 7. API Reference

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/auth/registration-status` | Check if single-user registration slot is open |
| `POST` | `/api/auth/register` | Register single account (`>=8` chars + 1 symbol) |
| `POST` | `/api/auth/login` | Authenticate with email + password, returns JWT |
| `POST` | `/api/auth/forgot-password` | Log password-reset request for administrator |
| `GET` | `/api/dashboard` | Fleet summary + priority (or `?machine_id=`) full analysis |
| `GET` / `POST` | `/api/assets` | List assets with latest predictions / create asset |
| `GET` | `/api/assets/{id}` | Asset metadata |
| `GET` | `/api/assets/{id}/readings` | Recent sensor readings |
| `GET` | `/api/assets/{id}/analysis` | Full pipeline output + failure & maintenance history |
| `POST` | `/api/data/upload` | Validate & ingest sensor CSV, then re-run pipeline |
| `POST` | `/api/simulation/run` | Generate synthetic readings & compare before/after |
| `GET` | `/api/predictions` | Latest prediction per asset |
| `GET` | `/api/predictions/{id}/history` | Historical health/risk predictions for one asset |
| `GET` | `/api/intervention-windows` | Active intervention windows sorted by urgency |
| `GET` / `POST` | `/api/maintenance` | List / schedule maintenance |
| `PATCH` / `PUT` | `/api/maintenance/{id}` | Update maintenance status/notes/cost |
| `GET` | `/api/alerts` | List alerts feed |
| `PATCH` / `PUT` | `/api/alerts/{id}/read` | Mark alert as read |
| `GET` | `/api/analytics` | Fleet-wide chart aggregates & totals |
| `GET` / `PATCH` | `/api/settings/thresholds/{id}` | Read / update per-machine thresholds & recalculate |
| `GET` / `PATCH` | `/api/settings/costs/{id}` | Read / update per-machine cost assumptions |
| `GET` / `PATCH` / `DELETE` | `/api/settings/user` | Read / update profile or delete account |

---

## 8. Running Tests

```bash
pytest -v
```

Covers DB connectivity & seeded tables, auth login/guard, single-user registration policy + 8-char/1-symbol password validation + account deletion, CSV upload validation & analysis, `Gradual Deterioration` simulation, `PATCH` maintenance/alerts/settings CRUD, `CRITICAL` SMTP email dispatch, and all 8 ML modules.

---

## 9. ML Approach & Honesty Limits

Every engine is intentionally transparent and statistical — **no black-box claims and no guaranteed predictions**:
- **Anomaly detection (`anomaly_detection.py`):** `IsolationForest(n_estimators=150)` fit per machine on its own readings, with automatic z-score fallback when fewer than 10 readings exist.
- **Health score (`health_score.py`):** Per-channel score (`100` at baseline → `30` at configured limit → `0` beyond limit) weighted `0.25` temperature, `0.35` vibration, `0.20` current, `0.10` load, minus capped anomaly (`<=10`) and trend (`<=10`) penalties.
- **Deterioration & RUL (`deterioration_analysis.py`, `rul_estimator.py`):** OLS slope per hour with $R^2$ trend confidence; critical-time range widens as $R^2$ drops.
- **Risk (`risk_engine.py`):** `0–100` score (`>=65` CRITICAL, `>=40` HIGH, `>=18` MEDIUM) combining health deficit, anomaly rate, **average** anomaly score (never max), deterioration rate, and urgency.
- **VIGILANT AI (`last_safe_moment_engine.py`):** Pulls the window earlier via `safe_point = critical_time * (1 - pull_in[risk]) - 4.0h` (`LOW: 0`, `MEDIUM: 0.15`, `HIGH: 0.30`, `CRITICAL: 0.45`), enforcing `0 <= window_start < window_end <= critical_time`.

---

## 10. Limitations & Future Work

### Limitations
- Auth uses `pbkdf2_sha256` + single-secret JWT tokens without refresh tokens, rate limiting, or MFA.
- All cost figures (₹5,000 routine maintenance, ₹2.8L emergency repair, etc.) are configurable demonstration defaults, not real maintenance invoices.
- Single-tenant deployment (no multi-organization isolation).

### Future Improvements
- Survival-analysis or gradient-boosted RUL models backtested against real industrial failure logs.
- Role-based access control and audit trails.
- Automated shift/crew-aware maintenance scheduling.

---

## 11. Progressive Web App (PWA)

VIGILANT-AI works as an installable, standalone Progressive Web App (mobile-first below `768px` with a fixed bottom navigation bar and **More** bottom sheet; desktop keeps the full left sidebar layout unchanged).

### Installing the App
- **Android (Chrome / Edge):** Open the deployed HTTPS URL (or `http://localhost:8000` locally), tap the **"Install App"** button in the bottom banner (or browser menu `⋮` → **Install app**). Launch from your home screen for full-screen standalone mode and long-press app shortcuts (**Home**, **Assets**, **Windows**, **Alerts**).
- **iOS / iPadOS (Safari):** Open the URL in Safari, tap the **Share** button, then tap **Add to Home Screen** → **Add** (a dismissible hint appears automatically on iOS Safari).
- **Desktop (Chrome / Edge):** Click the install icon in the address bar or **"Install App"** in the sidebar footer / Account popover.

### Offline Support & Queued Actions
- **App shell precaching:** All 13 HTML pages, CSS (`style.css`, `responsive.css`, `pwa.css`), JS (including local `js/vendor/chart.umd.min.js` so charts work offline), icons, and `offline.html` are precached in `vigilant-ai-v2-shell` via [frontend/sw.js](frontend/sw.js).
- **Caching strategies:** Cache-first for static assets; network-first with cache fallback for `GET /api/*` (strictly **never** caching `/api/auth/*`, JWT tokens, or `POST`/`PUT`/`PATCH`/`DELETE` requests); navigation fallback to `/offline.html`.
- **Logout safety:** Logging out immediately clears cached API data (`CLEAR_API_CACHE`) and the IndexedDB offline queue.
- **Offline-safe actions:** CSV upload and simulation runs are disabled with a `"You are offline"` notice while disconnected. Offline maintenance-scheduling requests are queued in **IndexedDB** (`vigilant_ai_offline` → `maintenance_queue`) and automatically synced with a `"Syncing..."` status when connectivity returns.

### How to Test Offline Mode
1. Visit the app once while online so the Service Worker installs and caches the app shell.
2. Open Chrome DevTools → **Application** → **Service Workers** and confirm `sw.js` is **activated and is running** (also inspect **Manifest** and **Cache Storage**).
3. In DevTools → **Network**, switch throttling to **Offline** (or toggle the **Offline** checkbox under Service Workers).
4. Verify the **"Offline - showing last saved data"** banner appears, cached pages/charts still render, uncached navigations show `/offline.html`, CSV upload & simulation are disabled, and a maintenance schedule queues under **Pending Sync**.
5. Switch back to **Online** and confirm queued maintenance requests show `"Syncing..."` and save to the server.

### How to Bump the Cache Version (Trigger Update Flow)
Whenever you update HTML, CSS, or JS files:
1. Open [frontend/sw.js](frontend/sw.js) and increment `CACHE_VERSION` (for example, `"vigilant-ai-v2"` → `"vigilant-ai-v3"`).
2. Deploy or refresh the app. The browser detects the waiting Service Worker (`Service-Worker-Allowed: /` + `Cache-Control: no-cache, no-store, must-revalidate` served by FastAPI), shows the **"Update available - Refresh"** toast, and deletes old caches automatically when activated.

### Deploying Over HTTPS
PWAs (Service Workers and install prompts) require HTTPS in production (`http://localhost` is treated as secure for local testing).
- **Vercel (recommended for this repo):** Push your repository to Vercel — [pyproject.toml](pyproject.toml) configures `[tool.vercel] entrypoint = "backend.main:app"`, which automatically serves both `/api/*` and `/frontend` on one HTTPS origin with proper MIME types and `Service-Worker-Allowed: /`.
- **Other hosts (Render / Railway / Nginx):** Run `uvicorn backend.main:app --host 0.0.0.0 --port 8000` behind a TLS reverse proxy (HTTPS) and ensure `/sw.js` is **not** cached by your CDN (`no-cache, no-store, must-revalidate`) and includes `Service-Worker-Allowed: /`.

---

*All predictions, critical times, intervention windows, and cost comparisons shown in this application are estimates based on available data and configured assumptions — never guarantees.*
