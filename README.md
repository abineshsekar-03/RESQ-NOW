# RESQ-NOW — Smart Accident Detection & Emergency Ambulance Response Network

A modern, full-stack emergency response proof of concept connecting ESP32/MPU6050 accident detection nodes, ambulance drivers, and nearby OpenStreetMap hospitals in real time.

## Architecture

```
ESP32 / Manual Test Trigger
          ↓
  POST /api/accidents (FastAPI)
          ↓
  Cooldown Deduplication + Severity Grading
          ↓
  WebSocket Broadcast + Overpass Hospital Discovery
          ↓
  First Eligible Ambulance Accepts (Atomic Lock)
          ↓
  Live Browser GPS Tracking (watchPosition)
          ↓
  6-Step Emergency Lifecycle → Reached Hospital
```

## Project Structure

```
frontend/           React + Vite + Tailwind CSS + Leaflet + OpenStreetMap
  src/
    components/     LiveMap, Layout, HospitalPanel, TestAccidentModal, DriverAuthPanel, StatusBadge
    context/        Real-time WebSocket & state provider (EmergencyContext)
    pages/          AdminDashboard, DriverDashboard, EmergencyReport, EmergenciesList, HospitalsPage, IoTConsole
    services/       Axios API client, geolocation helpers, Web Audio chime
backend/            Python FastAPI + REST + WebSocket
  main.py           App entry, CORS, WebSocket hub (/ws), lifespan seeding
  database.py       Abstract DataStore + InMemoryDataStore (demo) + FirestoreDataStore (production)
  models/schemas.py Pydantic v2 request/response schemas & enums
  services/
    dispatch.py     Cooldown suppression, severity classification, WS manager, dispatch logic
    location.py     Haversine distance, ETA, OpenStreetMap Overpass API hospital discovery
  routes/
    accidents.py    /api/accidents lifecycle, verify/false-alarm, accept/reject, /api/stats
    ambulances.py   /api/ambulances auth, availability, GPS tracking, pending alerts
    hospitals.py    /api/hospitals/nearby (Overpass API)
  tests/test_api.py End-to-end backend workflow & concurrency tests
```

## Quick Start

### 1. Backend (FastAPI)

```powershell
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Interactive OpenAPI docs: `http://localhost:8000/docs`

Run backend tests:
```powershell
python backend/tests/test_api.py
```

### 2. Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

Open: `http://localhost:5173`

## Dashboards

- **Control Center (`/`)** — Live map, KPI telemetry, active emergency queue, ambulance fleet tracker, nearby hospitals, and emergency history.
- **Ambulance Driver Cockpit (`/driver`)** — Driver login/registration, quick demo switcher, availability toggle, incoming alert Accept/Reject, real `navigator.geolocation.watchPosition()` sharing (never fakes GPS when denied!), optional clearly-labelled *Simulate Movement* demo mode, 6-step status progression, live route map & external navigation link.
- **Emergency Report (`/emergencies/:id`)** — Detailed incident dossier, G-force gauge, source separation (`ESP32 Hardware` vs `Manual Test (Simulated)`), verify/false-alarm cancellation, live ambulance tracking, nearby OSM hospitals, and full audit timeline.
- **Nearby Hospitals (`/hospitals`)** — Interactive map-based OpenStreetMap Overpass hospital explorer.
- **ESP32 / IoT Setup (`/iot`)** — Live `POST /api/accidents` tester, wiring table, and copy-ready Arduino C++ firmware sketch.

## V2 Authentication & Demo Accounts

RESQ-NOW V2 enforces **JWT access tokens**, **refresh token rotation**, **PBKDF2-SHA256 (120k iter) password hashing**, and **server-side RBAC** for `ADMIN`, `DRIVER`, and `USER`.

When `DEMO_MODE=true` (default local PoC), the following clearly labelled sandbox accounts are seeded:

| Role | Name / ID | Email | Password |
|---|---|---|---|
| **ADMIN** | Operations Commander | `admin@resqnow.demo` | `AdminDemo@2026` |
| **DRIVER** | Arjun Nair (`AMB-101`) | `arjun@resqnow.demo` | `demo` |
| **DRIVER** | Priya Menon (`AMB-102`) | `priya@resqnow.demo` | `demo` |
| **DRIVER** | Karthik Raj (`AMB-103`) | `karthik@resqnow.demo` | `demo` |
| **DRIVER** | Meera Krishnan (`AMB-104`) | `meera@resqnow.demo` | `demo` |
| **USER** | Ananya Sharma | `user@resqnow.demo` | `UserDemo@2026` |

- Public registration **blocks `ADMIN` role creation** (`HTTP 403`).
- Newly registered **drivers** start as `pending` until approved by an Admin at `/admin/fleet`.
- Production hardening env vars: `DEMO_MODE=false`, `JWT_SECRET_KEY`, `RESQ_ADMIN_EMAIL`, `RESQ_ADMIN_PASSWORD`, `ESP32_API_KEY`.

### V2 Routes
- `/` — Public Landing Page
- `/login`, `/register`, `/forgot-password`, `/reset-password` — Full Auth Flow
- `/admin` — Command Center Overview, `/admin/map`, `/admin/emergencies`, `/admin/fleet`, `/admin/hospitals`, `/admin/history`, `/admin/analytics`, `/admin/devices`, `/admin/settings`
- `/driver` — Mobile-first Ambulance Driver Cockpit
- `/report` — Emergency User Reporting Portal
- `/emergencies/:id` — Incident Dossier & Live OSRM Routing

## Demo Ambulance Accounts (Legacy Reference)

All demo accounts start with password `demo` and **explicitly simulated** starting coordinates around Coimbatore:

| ID | Driver | Email | Vehicle |
|---|---|---|---|
| `AMB-101` | Arjun Nair | `arjun@resqnow.demo` | `TN-38-G-1081` |
| `AMB-102` | Priya Menon | `priya@resqnow.demo` | `TN-38-G-1082` |
| `AMB-103` | Karthik Raj | `karthik@resqnow.demo` | `TN-38-G-1083` |
| `AMB-104` | Meera Krishnan | `meera@resqnow.demo` | `TN-38-G-1084` |

## Connecting Firebase Firestore

1. Uncomment `firebase-admin>=6.5.0` in `backend/requirements.txt` and install it.
2. Copy `backend/.env.example` to `backend/.env`.
3. Set `STORAGE_MODE=firestore`, `FIREBASE_CREDENTIALS_PATH=/path/to/serviceAccountKey.json`, and `FIREBASE_PROJECT_ID=your-project-id`.
4. Restart the FastAPI server. `database.py` automatically switches to `FirestoreDataStore` with transactional double-accept protection.

## Public Deployment (Vercel + Render + Firebase Firestore)

### Backend → Render
1. Push this repository to GitHub.
2. In Render, click **New → Blueprint** and select this repo (`render.yaml` is pre-configured).
3. Provide the secret env vars prompted by Render:
   - `RESQ_ADMIN_EMAIL` / `RESQ_ADMIN_PASSWORD`
   - `ESP32_API_KEY` (optional hardware node key)
   - `CORS_ORIGINS` (your Vercel frontend URL, e.g. `https://resq-now.vercel.app`)
   - `FIREBASE_CREDENTIALS_PATH` (mount Firebase service account JSON via Render Secret Files) & `FIREBASE_PROJECT_ID`
4. Render automatically deploys `uvicorn main:app --host 0.0.0.0 --port $PORT` and verifies `/api/health`.

### Frontend → Vercel
1. In Vercel, import the GitHub repo and set **Root Directory** to `frontend`.
2. Add environment variables from `frontend/.env.example`:
   - `VITE_API_URL=https://<your-render-service>.onrender.com`
   - `VITE_WS_URL=wss://<your-render-service>.onrender.com/ws`
3. Deploy. `frontend/vercel.json` handles SPA route rewrites and security headers.

## Connecting Real ESP32 Hardware

1. Wire **MPU6050** to ESP32: `VCC → 3.3V`, `GND → GND`, `SDA → GPIO 21`, `SCL → GPIO 22`. (Optional NEO-6M GPS: `TX → GPIO 16`, `RX → GPIO 17`.)
2. Open the **ESP32 / IoT Setup** page in the web app and copy the Arduino sketch.
3. Update `WIFI_SSID`, `WIFI_PASS`, and `API_URL` (`http://<YOUR_LAN_IP>:8000/api/accidents`).
4. Flash to the ESP32 and trigger an impact test above threshold.

## Data Honesty Guarantees

- Simulated `Manual Test` alerts are always badged separately from `ESP32 Hardware` events.
- Demo ambulance positions are explicitly tagged `SIMULATED` until a driver grants browser GPS permission.
- If browser GPS permission is denied, RESQ-NOW explicitly shows a warning banner and never pretends GPS is live.
- Nearby hospitals come strictly from OpenStreetMap Overpass API. If Overpass is unreachable, an honest unavailable notice is displayed with zero fabricated hospitals or bed counts.
