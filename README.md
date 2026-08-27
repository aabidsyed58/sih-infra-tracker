# SIH26122 Infrastructure Progress Intelligence Platform

> **Full 6-Pillar Architecture**: AI + Computer Vision + Real Backend + Mobile PWA + GIS + Predictive Analytics + Cloud Persistence

---

## 🌟 Six Core Pillars — Architecture Verification

| Pillar | Implementation Details | Verification Method |
|---|---|---|
| **1. AI & Computer Vision** | Browser-side TensorFlow.js + COCO-SSD object detection for construction personnel, dump trucks, and heavy machinery with bounding boxes, quality metrics, and activity classification. | Upload any site photo in the **AI Analysis** view to run on-device inference. |
| **2. Real Backend & Auth** | Node.js + Express REST API with SQLite database persistence, bcrypt password hashing, and signed JWT authentication tokens (`/api/auth/login`, `/api/projects`, `/api/updates`, etc.). | Inspect the **DevTools → Network Tab** for genuine `200 OK` JSON REST responses with Bearer tokens. |
| **3. GIS Spatial Intelligence** | Interactive Leaflet.js mapping with OpenStreetMap tiles, Delhi-Agra corridor vector polylines, color-coded risk markers, chainage benchmarks, and live photo EXIF GPS plotting. | Open the **GIS Map** tab or click **View on GIS Map** from any project card. |
| **4. Predictive Delay Analytics** | Real-time mathematical linear schedule forecast: `variance = actual% - planned%`, projecting concrete delay in days (e.g., *"⚠️ Project likely to be delayed by 9 days"*). | Dynamically updates across Dashboard KPIs, Trend Chart forecast lines, Alerts, and Audit Reports. |
| **5. Cloud & Audit Ledger** | Persistent SQLite / PostgreSQL schema storing daily engineer logs, GPS coordinates, and tamper-evident SHA-256 transaction hashes. | Click the **Cloud Synced** pill in the top header or **View Live Audit Ledger** in Admin. |
| **6. Mobile PWA** | Web App Manifest, Service Worker offline caching (`/sw.js`), responsive mobile layout, and native bottom navigation bar for mobile devices. | Install on mobile device or test in responsive DevTools mode. |

---

## 🚀 Quick Start Guide

### 1. Install Dependencies
```bash
npm install
```

### 2. Start the Backend Server
```bash
npm start
```

### 3. Open the Application
Navigate to **`http://localhost:5000`** in any web browser.

---

## 🔐 Verified Live Login Credentials

| Role | Employee ID | Password | Access Level |
|---|---|---|---|
| **Site Engineer** | `ENG-1042` | `engineer123` | Daily updates, camera capture, AI visual analysis, GIS map |
| **Project Manager** | `MGR-2001` | `manager123` | Project scheduling, delay forecasting, audit reports, GIS |
| **National Admin** | `ADM-9001` | `admin123` | Full portfolio matrix, executive dashboard, audit ledger |

*(Note: Passwords are encrypted on the server with bcrypt. Entering an invalid password or non-existent ID returns an authentic `401 Unauthorized` response).*

---

## 📁 Project File Structure

```
sih-infra-tracker/
├── package.json          # Node.js project metadata & dependencies
├── server.js             # Express REST API, JWT auth, and delay engine
├── database.js           # SQLite persistence, tables & seed data
├── data/
│   └── sih_tracker.db    # Relational database file
├── public/
│   ├── index.html        # Single-page application UI
│   ├── manifest.json     # PWA configuration
│   ├── sw.js             # Service Worker for offline capabilities
│   ├── css/
│   │   └── style.css     # Responsive design & component styling
│   └── js/
│       ├── api.js        # HTTP client with Bearer tokens & latency tracker
│       ├── app.js        # Core controller & reactive state coordinator
│       ├── gis.js        # Leaflet GIS map engine & vector routing
│       ├── ai.js         # TensorFlow.js & EXIF GPS extractor
│       └── i18n.js       # Translations for English, Hindi, and Telugu
└── README.md             # Project documentation
```


## ☁️ Render Deployment (Quick SIH Demo)

This project is prepared for a Node.js web-service deployment. The server listens on `0.0.0.0` and uses Render's `PORT` environment variable.

### Deploy on Render

1. Create a GitHub repository and upload this project. Do not upload `node_modules`.
2. On Render, create **New → Web Service** and connect the GitHub repository.
3. Use:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Add an environment variable:
   - `JWT_SECRET` = a long random secret value
5. Deploy. Render will provide a public `https://...onrender.com` URL.

### SQLite persistence note

The demo uses SQLite in `data/sih_tracker.db`. On hosting platforms with an ephemeral filesystem, changes to SQLite may not survive a restart/redeploy. For a production deployment, migrate the database to a managed PostgreSQL database or attach persistent storage where supported.

### Local startup after deployment preparation

```bash
npm install
npm start
```

Open `http://localhost:5000`.
