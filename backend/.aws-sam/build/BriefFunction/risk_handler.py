from __future__ import annotations

import json
import math
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import boto3
import httpx

from risk_model import (
    BAND_COLORS,
    MODE_SPEED_KMH,
    CommuteMode,
    DepartureOption,
    FactorBreakdown,
    RiskRequest,
    RiskResponse,
    SegmentRisk,
    WeatherConditions,
    band_for_score,
    compute_risk_score,
)

FIXTURES_DIR = Path(__file__).parent / "fixtures"
IST = timezone(timedelta(hours=5, minutes=30))
HTTP_TIMEOUT_SECONDS = 3.0
CACHE_TTL_SECONDS = 1800  # 30 minutes


def _haversine_km(p1: Tuple[float, float], p2: Tuple[float, float]) -> float:
    lat1, lon1 = math.radians(p1[0]), math.radians(p1[1])
    lat2, lon2 = math.radians(p2[0]), math.radians(p2[1])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(a))


def _load_fixture_routes() -> Dict[str, Any]:
    with open(FIXTURES_DIR / "routes.json", "r", encoding="utf-8") as f:
        return json.load(f)


def _load_fixture_weather() -> Dict[str, Any]:
    with open(FIXTURES_DIR / "weather_aqi.json", "r", encoding="utf-8") as f:
        return json.load(f)


def _fetch_osrm_route(
    origin: Tuple[float, float],
    destination: Tuple[float, float],
) -> Optional[Tuple[str, float, List[Tuple[float, float]]]]:
    url = (
        f"https://router.project-osrm.org/route/v1/driving/"
        f"{origin[1]},{origin[0]};{destination[1]},{destination[0]}"
        f"?overview=full&geometries=geojson"
    )
    try:
        with httpx.Client(timeout=HTTP_TIMEOUT_SECONDS) as client:
            resp = client.get(url)
            resp.raise_for_status()
            data = resp.json()
        routes = data.get("routes") or []
        if not routes:
            return None
        route = routes[0]
        coords = [(lat, lon) for lon, lat in route["geometry"]["coordinates"]]
        distance_km = round(route["distance"] / 1000.0, 2)
        return "Custom Route", distance_km, coords
    except Exception:
        return None


def _split_into_segments(
    coords: List[Tuple[float, float]], target_segments: int = 10
) -> List[Tuple[Tuple[float, float], Tuple[float, float]]]:
    if len(coords) < 2:
        return []
    if len(coords) - 1 <= target_segments:
        return [(coords[i], coords[i + 1]) for i in range(len(coords) - 1)]

    step = (len(coords) - 1) / target_segments
    indices = [round(i * step) for i in range(target_segments + 1)]
    indices[-1] = len(coords) - 1
    return [(coords[indices[i]], coords[indices[i + 1]]) for i in range(target_segments)]


def _get_cached_weather(cache_key: str) -> Optional[Dict[str, Any]]:
    table_name = os.environ.get("WEATHER_CACHE_TABLE")
    if not table_name:
        return None
    try:
        ddb = boto3.resource("dynamodb")
        table = ddb.Table(table_name)
        resp = table.get_item(Key={"cache_key": cache_key})
        item = resp.get("Item")
        if item and item.get("ttl", 0) > int(time.time()):
            return json.loads(item["payload"])
    except Exception:
        return None
    return None


def _put_cached_weather(cache_key: str, payload: Dict[str, Any]) -> None:
    table_name = os.environ.get("WEATHER_CACHE_TABLE")
    if not table_name:
        return
    try:
        ddb = boto3.resource("dynamodb")
        table = ddb.Table(table_name)
        table.put_item(
            Item={
                "cache_key": cache_key,
                "payload": json.dumps(payload),
                "ttl": int(time.time()) + CACHE_TTL_SECONDS,
            }
        )
    except Exception:
        pass


def _fetch_open_meteo(lat: float, lon: float) -> Tuple[Dict[str, Any], bool]:
    cache_key = f"{lat:.2f},{lon:.2f}"
    cached = _get_cached_weather(cache_key)
    if cached:
        return cached, False

    forecast_url = (
        f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}"
        "&hourly=temperature_2m,apparent_temperature,wind_speed_10m,visibility"
        "&daily=sunrise,sunset&timezone=Asia%2FKolkata&forecast_days=1"
    )
    aqi_url = (
        f"https://air-quality-api.open-meteo.com/v1/air-quality?latitude={lat}&longitude={lon}"
        "&hourly=pm2_5,us_aqi&timezone=Asia%2FKolkata&forecast_days=1"
    )
    try:
        with httpx.Client(timeout=HTTP_TIMEOUT_SECONDS) as client:
            f_resp = client.get(forecast_url)
            f_resp.raise_for_status()
            a_resp = client.get(aqi_url)
            a_resp.raise_for_status()
        payload = {"forecast": f_resp.json(), "air_quality": a_resp.json()}
        _put_cached_weather(cache_key, payload)
        return payload, False
    except Exception:
        return _load_fixture_weather(), True


def _extract_conditions_for_eta(weather_data: Dict[str, Any], eta: datetime) -> WeatherConditions:
    forecast = weather_data["forecast"]
    aqi = weather_data["air_quality"]

    hourly_times = forecast["hourly"]["time"]
    target_hour = eta.astimezone(IST).strftime("%Y-%m-%dT%H:00")
    idx = 0
    if target_hour in hourly_times:
        idx = hourly_times.index(target_hour)
    else:
        # Match by hour-of-day if fixture date differs
        hour_suffix = eta.astimezone(IST).strftime("T%H:00")
        for i, t in enumerate(hourly_times):
            if t.endswith(hour_suffix):
                idx = i
                break

    sunrise_str = forecast["daily"]["sunrise"][0]
    sunset_str = forecast["daily"]["sunset"][0]
    sunrise_dt = datetime.fromisoformat(sunrise_str).replace(tzinfo=IST)
    sunset_dt = datetime.fromisoformat(sunset_str).replace(tzinfo=IST)

    # Align sunrise/sunset date to eta date
    sunrise = eta.astimezone(IST).replace(
        hour=sunrise_dt.hour, minute=sunrise_dt.minute, second=0, microsecond=0
    )
    sunset = eta.astimezone(IST).replace(
        hour=sunset_dt.hour, minute=sunset_dt.minute, second=0, microsecond=0
    )

    aqi_hourly = aqi["hourly"]
    aqi_idx = min(idx, len(aqi_hourly["us_aqi"]) - 1)

    return WeatherConditions(
        temperature_2m=float(forecast["hourly"]["temperature_2m"][idx]),
        apparent_temperature=float(forecast["hourly"]["apparent_temperature"][idx]),
        wind_speed_10m=float(forecast["hourly"]["wind_speed_10m"][idx]),
        visibility_m=float(forecast["hourly"]["visibility"][idx]),
        pm2_5=float(aqi_hourly["pm2_5"][aqi_idx]),
        us_aqi=float(aqi_hourly["us_aqi"][aqi_idx]),
        sunrise=sunrise,
        sunset=sunset,
    )


def _evaluate_departure(
    segments: List[Tuple[Tuple[float, float], Tuple[float, float]]],
    mode: CommuteMode,
    departure_time: datetime,
    weather_data: Dict[str, Any],
) -> Tuple[float, FactorBreakdown, List[SegmentRisk]]:
    speed_kmh = MODE_SPEED_KMH[mode]
    current_eta = departure_time
    segment_risks: List[SegmentRisk] = []

    for idx, (start, end) in enumerate(segments):
        seg_km = _haversine_km(start, end)
        travel_hours = seg_km / speed_kmh if speed_kmh > 0 else 0.0
        current_eta = current_eta + timedelta(hours=travel_hours)
        conditions = _extract_conditions_for_eta(weather_data, current_eta)
        score, band, color, breakdown = compute_risk_score(conditions, mode, current_eta)
        segment_risks.append(
            SegmentRisk(
                index=idx,
                start=start,
                end=end,
                eta=current_eta,
                score=score,
                band=band,
                color=color,
                breakdown=breakdown,
                visibility_m=conditions.visibility_m,
                us_aqi=conditions.us_aqi,
                temperature_2m=conditions.temperature_2m,
            )
        )

    n = len(segment_risks) or 1
    overall = round(sum(s.score for s in segment_risks) / n, 2)
    avg_breakdown = FactorBreakdown(
        cold_score=round(sum(s.breakdown.cold_score for s in segment_risks) / n, 2),
        fog_score=round(sum(s.breakdown.fog_score for s in segment_risks) / n, 2),
        aqi_score=round(sum(s.breakdown.aqi_score for s in segment_risks) / n, 2),
        darkness_score=round(sum(s.breakdown.darkness_score for s in segment_risks) / n, 2),
        effective_temp_c=round(sum(s.breakdown.effective_temp_c for s in segment_risks) / n, 2),
    )
    return overall, avg_breakdown, segment_risks


def compute_risk_response(req: RiskRequest) -> RiskResponse:
    used_fallback_route = False
    route_info = None
    if req.origin and req.destination and not req.route_id:
        route_info = _fetch_osrm_route(req.origin, req.destination)

    if route_info is None:
        used_fallback_route = True
        routes = _load_fixture_routes()
        selected = routes.get(req.route_id or "salt-lake-esplanade") or next(iter(routes.values()))
        route_name = selected["name"]
        distance_km = float(selected["distance_km"])
        coords = [(float(p[0]), float(p[1])) for p in selected["coordinates"]]
    else:
        route_name, distance_km, coords = route_info

    segments = _split_into_segments(coords, target_segments=10)
    departure_time = (req.departure_time or datetime.now(IST)).astimezone(IST)
    mid_coord = coords[len(coords) // 2]
    weather_data, used_fallback_weather = _fetch_open_meteo(mid_coord[0], mid_coord[1])

    overall_score, factor_breakdown, segment_risks = _evaluate_departure(
        segments, req.mode, departure_time, weather_data
    )
    band = band_for_score(overall_score)
    color = BAND_COLORS[band]

    departure_options: List[DepartureOption] = []
    for step_min in range(0, 181, 30):
        opt_time = departure_time + timedelta(minutes=step_min)
        opt_score, _, _ = _evaluate_departure(segments, req.mode, opt_time, weather_data)
        opt_band = band_for_score(opt_score)
        departure_options.append(
            DepartureOption(
                departure_time=opt_time,
                overall_score=opt_score,
                band=opt_band,
                color=BAND_COLORS[opt_band],
            )
        )

    best_departure = min(departure_options, key=lambda o: o.overall_score)
    verdict = (
        "Safe to leave now"
        if band.value == "Low"
        else ("Proceed with caution" if band.value == "Moderate" else "Delay commute if possible")
    )

    return RiskResponse(
        route_name=route_name,
        distance_km=distance_km,
        mode=req.mode,
        departure_time=departure_time,
        overall_score=overall_score,
        band=band,
        color=color,
        verdict=verdict,
        factor_breakdown=factor_breakdown,
        segments=segment_risks,
        best_departure=best_departure,
        departure_options=departure_options,
        used_fallback_route=used_fallback_route,
        used_fallback_weather=used_fallback_weather,
    )


def lambda_handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    headers = {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
    }
    try:
        raw_body = event.get("body") or "{}"
        payload = json.loads(raw_body) if isinstance(raw_body, str) else raw_body
        req = RiskRequest(**payload)
        result = compute_risk_response(req)
        return {
            "statusCode": 200,
            "headers": headers,
            "body": result.model_dump_json(),
        }
    except Exception as exc:
        return {
            "statusCode": 400,
            "headers": headers,
            "body": json.dumps({"error": str(exc)}),
        }

