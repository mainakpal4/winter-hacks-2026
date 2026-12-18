# Project: KohraCommute (Winter Hacks 2026, AWS)

## Goal
Mobile-first PWA that tells two-wheeler riders and walkers in India whether to leave now or wait on a winter morning, using a Winter Commute Risk Score from cold exposure, fog visibility, air quality and darkness.

## Hard constraints
- Deadline: working demo + repo + 3-min video by Sunday midnight IST. Prefer one working feature over five half-working ones.
- AWS is mandatory: Lambda, API Gateway, Bedrock, DynamoDB, Amplify (or S3+CloudFront).
- No secrets in code. Use environment variables / AWS SSM. Never commit .env or credentials.
- No browser localStorage assumptions that break the PWA; keep state in React state + DynamoDB.

## Architecture
- /frontend: Next.js (App Router) + Tailwind + Leaflet. PWA manifest + service worker caching last briefing.
- /backend: AWS SAM template, Python 3.12 Lambdas behind API Gateway.
  - POST /risk: route + mode + departure time -> per-segment scores + verdict
  - POST /brief: risk JSON -> Bedrock -> short briefing (EN/HI/BN)
- Data: Open-Meteo forecast (temperature_2m, apparent_temperature, wind_speed_10m, visibility), Open-Meteo Air Quality (pm2_5, us_aqi), sunrise/sunset; OSRM for routing with 3 cached fallback routes in /backend/fixtures.

## Risk model (deterministic, in code, never by the LLM)
Score 0-100 = weighted sum: cold exposure (speed-adjusted apparent temp) 30%, fog/visibility 35%, AQI 20%, darkness 15%. Bands: Low <30, Moderate 30-60, High >60. Document the formula in README and expose it in the UI ("Why this score").
Bedrock only explains computed numbers; it must not invent numbers or give medical advice. Add "not medical advice" line.

## Conventions
- Typed responses (TypeScript / Pydantic). Small functions. Unit tests for the risk function.
- Every external call has a timeout and a fixture fallback so the demo never breaks.
- Commit small and often with clear messages.