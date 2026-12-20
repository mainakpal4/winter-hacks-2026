# SardiGo — AI-Powered Commute-Aware Outfit Intelligence

**Live App:** [SardiGo PWA](https://winter-hacks-2026.amplify.app) • **Demo Video:** [Watch 3-min Demo](https://youtu.be/D4DQKBlPgZ0)

**SardiGo** is a mobile-first Progressive Web App (PWA) for two-wheeler riders, walkers, and bus commuters in India. Instead of checking static city weather, SardiGo combines **four real-time contexts**—your **outfit**, **route-specific weather & AQI**, **travel mode** (wind-chill at 35 km/h bike vs. 5 km/h walk), and **departure time**—to tell you whether your outfit can handle the commute and when it's safest to leave.

| 1. Route & Travel Options | 2. Multimodal Outfit Check | 3. Map, Briefing & Dispatch |
| :---: | :---: | :---: |
| <img src="docs/route.png" width="240" alt="Route & Travel Options" /> | <img src="docs/outfit.png" width="240" alt="Multimodal Outfit Check" /> | <img src="docs/results.jpg" width="240" alt="Map, Briefing & Dispatch" /> |

---

## Architecture

```mermaid
flowchart LR
    U["Mobile PWA (Next.js + Tailwind + Leaflet)<br/>AWS Amplify Hosting"] -->|POST /risk| API["Amazon API Gateway<br/>(HTTP API)"]
    U -->|POST /brief| API
    U -->|POST /outfit-check| API

    API --> R["RiskFunction (Python 3.12)"]
    API --> B["BriefFunction (Python 3.12)"]
    API --> O["OutfitCheckFunction (Python 3.12)"]

    R -->|3s timeout + fallback| OSRM["OSRM Routing"]
    R -->|3s timeout + fallback| OM["Open-Meteo Forecast & AQI"]
    R <-->|30-min TTL| DDB[("Amazon DynamoDB<br/>WeatherCacheTable")]

    B -->|Converse / InvokeModel| BR["Amazon Bedrock<br/>(us.amazon.nova-lite-v1:0)"]
    O -->|3 Keyframes / Photos| BR
    O <-->|1-day Auto-Delete| S3[("Amazon S3<br/>OutfitMediaBucket")]
```

---

## AWS Services & Why We Used Them

| AWS Service | Role in SardiGo | Why It Matters |
| :--- | :--- | :--- |
| **AWS Amplify** | Hosts the Next.js PWA over HTTPS | Enables mobile GPS, live camera, microphone, and offline service worker. |
| **Amazon API Gateway + AWS Lambda (Python 3.12)** | Serverless backend (`/risk`, `/brief`, `/outfit-check`) | Zero-idle-cost scaling with 28s timeout for multimodal inference. |
| **Amazon DynamoDB** | `WeatherCacheTable` with 30-min TTL | Caches Open-Meteo responses per route coordinate to cut latency and API load. |
| **Amazon S3** | `OutfitMediaBucket` with 1-day Lifecycle Expiration | Privacy-first temporary media storage that auto-deletes user uploads after 24 hours. |
| **Amazon Bedrock** | `us.amazon.nova-lite-v1:0` (`converse` API) | Extracts structured garment enums from 3 browser-extracted video keyframes or photos, and generates EN/HI/BN briefings. |

> **Note on Bedrock Account Clearance:**  
> The multimodal garment pipeline is implemented with Amazon Bedrock (`us.amazon.nova-lite-v1:0`, Converse API). Because this new AWS account is currently awaiting AWS Support clearance for Bedrock model invocation (`ValidationException: Operation not allowed` with `TPM/RPM = 0` after billing upgrade), the live demo gracefully triggers our deterministic fallback & 1-tap layer-builder chips so commuters still get accurate wind-chill & AQI guidance without crashing.

---

## Deterministic Risk & Outfit Formulas

All scoring is **100% deterministic in Python** (never guessed by an LLM):

- **Winter Commute Risk Score (0–100):**  
  `Score = 0.30 × Cold + 0.35 × Fog + 0.20 × AQI + 0.15 × Darkness`  
  - **Low:** `< 30` | **Moderate:** `30–60` | **High:** `> 60`
- **Standards Grounding:**
  - **Fog (35%):** **IMD (India Meteorological Department)** visibility thresholds (`<200 m` very dense fog, `200–500 m` dense fog).
  - **Cold (30%):** **Open-Meteo apparent temperature** + speed-adjusted wind chill (`35 km/h` bike, `25 km/h` bus, `5 km/h` walk).
  - **AQI (20%):** **US EPA / CPCB** AQI breakpoints (`≤50` Good, `>200` Very Unhealthy).
  - **Darkness (15%):** **Civil twilight** (`±30 min` around sunrise/sunset).
  - **Outfit Suitability:** Inspired by **ISO 9920 (Clo-value)** garment layering principles calibrated for `8°C–22°C` Indian winters (`insufficient` | `perfect` | `extra`).

---

## Local Development & Verification

```powershell
# Backend unit tests (9/9 passing)
backend\.venv\Scripts\python -m pytest -c backend\pytest.ini backend\tests -v

# Frontend production build (0 errors)
cd frontend && npm run build
```
