# AI Guardian — Intelligent Fall Detection & Face Recognition System

> **Prototype Monitoring System:** AI Guardian is an experimental computer-vision monitoring prototype and is **not** a certified medical, clinical, or emergency safety device. External emergency phone/SMS dispatch is disabled by default.

## Overview

AI Guardian transforms the existing Python AI scripts (`fall_detection.py`, `recognize_face.py`, `register_face.py`, `yolo11n-pose.pt`, `data/faces/`, `data/embeddings/`) into a full-stack real-time monitoring web application:

- **Backend:** Flask, Flask-CORS, Flask-SocketIO (`threading` mode), SQLite (`database/ai_guardian.db`), singleton OpenCV `CameraManager`, reusable CUDA-accelerated **YOLO11 Pose** (`yolo11n-pose.pt`) and **MTCNN + InceptionResnetV1 (VGGFace2, 512-d)** models, plus live GPU telemetry via `nvidia-ml-py`.
- **Frontend:** React 18, Vite, Tailwind CSS, Lucide React icons, Recharts analytics, and real-time Socket.IO telemetry + MJPEG webcam streaming.

## Project Structure

```text
AI FALL DETECTION/
├── backend/
│   ├── app.py              # Flask + SocketIO entrypoint
│   ├── config.py           # Paths & default configurable thresholds
│   ├── database.py         # SQLite schema & sync with data/embeddings
│   ├── camera.py           # Thread-safe singleton CameraManager
│   ├── fall_service.py     # YOLO11 Pose fall detection & multi-frame confirmation
│   ├── face_service.py     # MTCNN + FaceNet 512-d recognition & registration
│   ├── ai_engine.py        # Background inference loop & registration sessions
│   ├── system_stats.py     # CUDA / NVML GPU & CPU/RAM stats
│   └── routes/
│       └── api.py          # REST API & CSV export endpoints
├── frontend/
│   ├── package.json
│   ├── vite.config.js      # Proxies /api and /socket.io to Flask (:5000)
│   └── src/
│       ├── App.jsx
│       ├── layouts/DashboardLayout.jsx
│       ├── components/
│       ├── pages/
│       └── services/
├── data/
│   ├── faces/              # Preserved registered face images
│   └── embeddings/         # Preserved 512-d .npy FaceNet embeddings
├── database/
│   └── ai_guardian.db      # SQLite persistence (auto-created on startup)
├── .venv/                  # Existing Python 3.11.9 CUDA environment
├── fall_detection.py       # Preserved original script
├── fall_detection_test.py  # Preserved original script
├── recognize_face.py       # Preserved original script
├── register_face.py        # Preserved original script
├── webcam_test.py          # Preserved original script
├── yolo11n-pose.pt         # Preserved YOLO11n Pose weights
└── README.md
```

## Prerequisites

- Windows 10/11 with NVIDIA GPU (tested on NVIDIA GeForce RTX 3050 6GB Laptop GPU)
- Existing `.venv` (Python 3.11.9 with CUDA PyTorch, Ultralytics, facenet-pytorch, OpenCV, Flask, Flask-CORS, Flask-SocketIO)
- Node.js 18+ and npm (verified on Node v24.16.0 / npm 11.13.0)

## Running the Application (Windows PowerShell)

### 1. Start the Backend Server

Open PowerShell in `d:\projects\AI FALL DETECTION`:

```powershell
.\.venv\Scripts\python.exe backend\app.py
```

The Flask + Socket.IO server starts on `http://127.0.0.1:5000`.

### 2. Start the Frontend Dev Server

Open a second PowerShell terminal in `d:\projects\AI FALL DETECTION\frontend`:

```powershell
npm run dev
```

Open `http://localhost:5173` in your browser.

> If running `npm run build` for production preview, Vite outputs static assets to `frontend/dist/`.

## Key Features & Safety Notes

- **Single-Camera Management:** `CameraManager` guarantees only one `cv2.VideoCapture` handle is opened at a time across Live Monitoring and Face Registration.
- **Model Reuse:** `yolo11n-pose.pt`, `MTCNN`, and `InceptionResnetV1` are loaded once at startup and reused across frames on CUDA.
- **Multi-Frame Fall Confirmation:** A single frame never triggers a confirmed fall. Confirmed falls require `torso_angle > 55°` and `aspect_ratio > 0.9` sustained across both `min_consecutive_frames` (default `8`) and `fall_duration` (default `1.5s`).
- **Experimental Face Threshold:** Face matching preserves `threshold = 0.90` from `recognize_face.py`, labeled **Experimental** in the UI and configurable in **Face Management** and **Thresholds & Calibration**.
- **Normal Activity Calibration:** Always test sitting, bending, and controlled lying down in Live Monitoring before relying on the configured thresholds in a given room.

## Vercel Frontend-Only Deployment

The Python AI backend (`backend/`, PyTorch, CUDA, YOLO11, FaceNet, OpenCV) exceeds Vercel's 500 MB serverless limit and is excluded via `.vercelignore`. Deploy only the static React/Vite app (`frontend/`) on Vercel while running the Python AI backend locally (or on a GPU machine exposed over HTTPS):

1. In the **Vercel Dashboard**, import this repository.
2. Under **Settings → Build & Development Settings**:
   - Set **Root Directory** to `frontend` (recommended), or leave at `.` (root `vercel.json` + `.vercelignore` also enforce frontend-only Vite builds).
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Under **Settings → Environment Variables**, add:
   - `VITE_API_BASE_URL` = your reachable HTTPS backend URL (e.g., via Cloudflare Tunnel / ngrok pointing to `http://127.0.0.1:5000`).
4. Deploy.

