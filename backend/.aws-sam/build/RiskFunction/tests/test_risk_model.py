from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from brief_handler import BriefRequest, generate_brief, lambda_handler as brief_lambda
from risk_handler import lambda_handler as risk_lambda
from risk_model import (
    CommuteMode,
    RiskBand,
    WeatherConditions,
    compute_risk_score,
)

IST = timezone(timedelta(hours=5, minutes=30))


def test_200m_fog_is_high_risk():
    eta = datetime(2026, 12, 18, 6, 30, tzinfo=IST)
    sunrise = datetime(2026, 12, 18, 6, 15, tzinfo=IST)
    sunset = datetime(2026, 12, 18, 17, 5, tzinfo=IST)
    conditions = WeatherConditions(
        temperature_2m=10.0,
        apparent_temperature=10.0,
        wind_speed_10m=8.0,
        visibility_m=200.0,
        pm2_5=150.0,
        us_aqi=180.0,
        sunrise=sunrise,
        sunset=sunset,
    )
    score, band, color, breakdown = compute_risk_score(conditions, CommuteMode.BIKE, eta)
    assert score > 60.0
    assert band == RiskBand.HIGH
    assert color == "red"
    assert breakdown.fog_score >= 95.0


def test_warm_clear_10am_is_low_risk():
    eta = datetime(2026, 12, 18, 10, 0, tzinfo=IST)
    sunrise = datetime(2026, 12, 18, 6, 15, tzinfo=IST)
    sunset = datetime(2026, 12, 18, 17, 5, tzinfo=IST)
    conditions = WeatherConditions(
        temperature_2m=22.0,
        apparent_temperature=22.0,
        wind_speed_10m=5.0,
        visibility_m=10000.0,
        pm2_5=25.0,
        us_aqi=60.0,
        sunrise=sunrise,
        sunset=sunset,
    )
    score, band, color, breakdown = compute_risk_score(conditions, CommuteMode.BIKE, eta)
    assert score < 30.0
    assert band == RiskBand.LOW
    assert color == "green"
    assert breakdown.fog_score == 0.0
    assert breakdown.darkness_score == 0.0


def test_bike_has_higher_cold_score_than_walk():
    eta = datetime(2026, 12, 18, 8, 0, tzinfo=IST)
    sunrise = datetime(2026, 12, 18, 6, 15, tzinfo=IST)
    sunset = datetime(2026, 12, 18, 17, 5, tzinfo=IST)
    conditions = WeatherConditions(
        temperature_2m=12.0,
        apparent_temperature=12.0,
        wind_speed_10m=6.0,
        visibility_m=3000.0,
        pm2_5=80.0,
        us_aqi=120.0,
        sunrise=sunrise,
        sunset=sunset,
    )
    _, _, _, bike_bd = compute_risk_score(conditions, CommuteMode.BIKE, eta)
    _, _, _, walk_bd = compute_risk_score(conditions, CommuteMode.WALK, eta)
    assert bike_bd.cold_score > walk_bd.cold_score
    assert bike_bd.effective_temp_c < walk_bd.effective_temp_c


def test_risk_lambda_with_fixture_route(monkeypatch):
    # Ensure fixture fallback is deterministic and fast without external network
    monkeypatch.delenv("WEATHER_CACHE_TABLE", raising=False)
    event = {
        "body": json.dumps(
            {
                "route_id": "salt-lake-esplanade",
                "mode": "bike",
                "departure_time": "2026-12-18T06:00:00+05:30",
            }
        )
    }
    resp = risk_lambda(event, None)
    assert resp["statusCode"] == 200
    body = json.loads(resp["body"])
    assert body["route_name"] == "Salt Lake Sector V → Esplanade, Kolkata"
    assert len(body["segments"]) == 10
    assert len(body["departure_options"]) == 7
    assert "best_departure" in body


def test_brief_lambda_fallback_languages():
    for lang in ("en", "hi", "bn"):
        event = {
            "body": json.dumps(
                {
                    "route_name": "Noida Sector 18 → Connaught Place, Delhi",
                    "mode": "bike",
                    "overall_score": 72.5,
                    "band": "High",
                    "verdict": "Delay commute if possible",
                    "temperature_2m": 8.0,
                    "visibility_m": 200.0,
                    "us_aqi": 230.0,
                    "best_departure_time": "09:00",
                    "lang": lang,
                }
            )
        }
        resp = brief_lambda(event, None)
        assert resp["statusCode"] == 200
        body = json.loads(resp["body"])
        assert body["lang"] == lang
        assert len(body["action_chips"]) == 3
        assert body["disclaimer"]

