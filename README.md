# SardiGo — AI-Powered Commute-Aware Outfit Intelligence

SardiGo helps two-wheeler riders, walkers, and bus commuters in India decide **whether their outfit can handle the cold, fog, and AQI along their exact route**—and when to leave.

## Architecture (AWS)
- **Frontend (`/frontend`)**: Next.js App Router + Tailwind + Leaflet PWA hosted on **AWS Amplify**.
- **Backend (`/backend`)**: AWS SAM (Python 3.12 Lambdas behind HTTP API Gateway):
  - `POST /risk`: OSRM routing (3s timeout + cached Indian route fixtures) → 10-segment split → Open-Meteo Forecast & Air Quality per segment ETA, cached in **DynamoDB (`WeatherCacheTable`, 30-min TTL)**.
  - `POST /brief`: **Amazon Bedrock (`us.amazon.nova-2-lite-v1:0`)** generates grounded 3-sentence briefings + 3 action chips in **EN / HI / BN** (with deterministic fallback).
  - `POST /outfit-check`: **Amazon Bedrock Nova 2 Lite** (`converse` API, `temperature: 0.0`, strict garment enum) analyzes 2-photo uploads or 3 browser-extracted video keyframes, backed by **S3 (`OutfitMediaBucket`, 1-day lifecycle auto-delete)** and deterministic warmth scoring.

## Risk & Outfit Formulas (Deterministic, in Python)
- **Winter Commute Risk Score (0–100)**:
  `Score = 0.30 × Cold (speed-adjusted apparent temp) + 0.35 × Fog (IMD visibility) + 0.20 × AQI (US EPA) + 0.15 × Darkness (civil twilight)`
  - **Low**: `< 30` | **Moderate**: `30–60` | **High**: `> 60`
- **Outfit Suitability**: Compares total garment insulation + wind-block against `apparent_temp_c` and travel-mode wind chill (`insufficient` | `perfect` | `extra`).

## Local Development & Tests
```powershell
# Backend tests
backend\.venv\Scripts\python -m pytest -c backend\pytest.ini backend\tests -v

# Frontend build
cd frontend && npm run build
```
