# MITRA DRISHTI — Vercel Deployment & Backend Integration Guide

This guide details the complete architecture for deploying **MITRA DRISHTI (Prevent • Detect • Protect)** with full online functionality, genuine deep-learning retinal inference, and persistent data storage.

---

## 1. Architectural Overview

MITRA DRISHTI utilizes a hybrid architecture designed for healthcare resilience, offline field operations, and high-performance deep-learning inference:

| Component | Technology | Hosting Platform | Role |
| :--- | :--- | :--- | :--- |
| **Frontend PWA** | React 19, TypeScript, Vite, TailwindCSS | **Vercel Edge Network** | Global CDN distribution, client-side routing, offline PWA caching, UI dashboards (Prevent, Detect, Protect) |
| **Clinical Backend & API** | Node.js, Express, Zod, REST APIs | **Dedicated Persistent Service** (Render / Railway / Docker / Local Clinic Server) | Authentication, RBAC, FHIR R4 mapping, offline sync, persistent JSON store |
| **Retinal AI Inference** | Python 3.11, TensorFlow 2.x, Keras 3.x | **Resident Inference Daemon** (Colocated with backend) | Warm in-memory execution of MobileNetV2, CoordConv Localizer, and Residual U-Net (< 4.5s latency) |

---

## 2. Root Cause Analysis: The HTTP 404 Error on Vercel

When deploying the full repository to Vercel without configuring a backend URL:
1. **Static Build Only:** Vercel runs `npm run build` (`vite build`), outputting static HTML, CSS, and JS to `dist/`.
2. **Missing Node Server:** Vercel does **not** execute `server.ts` or spawn background daemons.
3. **SPA Rewrite Fallthrough:** Requests to `POST /api/detect/predict` are rewritten by `vercel.json` to `/index.html`.
4. **Method Rejection:** Vercel's static edge returns `HTTP 404 Not Found` (or 405 Method Not Allowed) when receiving a `POST` request to static `/index.html`.
5. **Vercel Serverless Limits:**
   - **Package Limit:** Vercel Serverless Functions have a strict **250 MB** unzipped size limit. TensorFlow + Keras + NumPy + the 3 Keras models (`dr_classifier_improved.keras`, `optic_disc_fovea_localizer.keras`, `idrid_unet_lesions_improved.keras`) exceed **600 MB**.
   - **Timeout Limits:** Cold-starting TensorFlow and deserializing the 3 neural networks takes ~45–60 seconds on CPU, exceeding Vercel's 10-second serverless execution limit.
   - **Process Model:** Vercel serverless functions are ephemeral and cannot maintain the persistent stdio IPC daemon that achieves 2–4 second inference latency.

---

## 3. Step-by-Step Deployment Instructions

### Step 1: Deploy the Persistent Backend Service

The backend runs both Express and the resident Python inference daemon.

#### Option A: 1-Click Render Deployment (Recommended)
1. Fork or push this repository to GitHub.
2. Sign in to [Render](https://render.com).
3. Click **New +** -> **Blueprint**.
4. Select your repository. Render automatically reads `render.yaml` and provisions:
   - Docker Web Service (`mitra-drishti-backend`)
   - Persistent Disk on `/app/data` (for patient records & reports)
5. Copy your deployed backend URL: `https://mitra-drishti-backend.onrender.com`.

#### Option B: Docker Container Deployment (Any Cloud or Clinic Server)
Run with Docker Compose:
```bash
docker compose up -d --build
```
The backend will be available on `http://<your-server-ip>:3000`.

---

### Step 2: Configure Vercel Frontend

1. Go to your project on the [Vercel Dashboard](https://vercel.com/dashboard).
2. Navigate to **Settings** -> **Environment Variables**.
3. Add the following environment variable:
   - **Name:** `VITE_API_URL`
   - **Value:** `https://mitra-drishti-backend.onrender.com` (or your backend domain/IP, without trailing slash)
4. Navigate to **Deployments** -> Click **Redeploy** on the latest commit.

Once redeployed, all frontend API calls (`/api/detect/predict`, `/api/auth/*`, `/api/sync/batch`, `/api/patients`) automatically route directly to your live backend.

---

### Step 3: Zero-Downtime Clinic Runtime Configuration

If you do not want to redeploy the frontend:
1. Open the deployed Vercel application in your browser.
2. Go to **Settings** -> **Backend Server Connection**.
3. Enter your backend service URL and click **Save & Apply Configuration**.
4. Alternatively, if a 404 error occurs during retinal analysis in **DETECT**, an inline **"Connect Persistent Backend Inference Service"** configurator appears automatically, allowing you to test the connection and retry the CNN prediction immediately.
