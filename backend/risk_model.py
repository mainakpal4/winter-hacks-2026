from __future__ import annotations

from datetime import datetime, timedelta
from enum import Enum
from typing import List, Optional, Tuple

from pydantic import BaseModel, Field


class CommuteMode(str, Enum):
    WALK = "walk"
    BIKE = "bike"
    BUS = "bus"


MODE_SPEED_KMH: dict[CommuteMode, float] = {
    CommuteMode.WALK: 5.0,
    CommuteMode.BIKE: 35.0,
    CommuteMode.BUS: 25.0,
}

MODE_WIND_CHILL_FACTOR: dict[CommuteMode, float] = {
    CommuteMode.WALK: 0.05,
    CommuteMode.BIKE: 0.15,
    CommuteMode.BUS: 0.04,
}

WEIGHT_COLD = 0.30
WEIGHT_FOG = 0.35
WEIGHT_AQI = 0.20
WEIGHT_DARKNESS = 0.15


class RiskBand(str, Enum):
    LOW = "Low"
    MODERATE = "Moderate"
    HIGH = "High"


BAND_COLORS: dict[RiskBand, str] = {
    RiskBand.LOW: "green",
    RiskBand.MODERATE: "amber",
    RiskBand.HIGH: "red",
}


class WeatherConditions(BaseModel):
    temperature_2m: float
    apparent_temperature: float
    wind_speed_10m: float
    visibility_m: float
    pm2_5: float
    us_aqi: float
    sunrise: datetime
    sunset: datetime


class FactorBreakdown(BaseModel):
    cold_score: float = Field(..., ge=0, le=100)
    fog_score: float = Field(..., ge=0, le=100)
    aqi_score: float = Field(..., ge=0, le=100)
    darkness_score: float = Field(..., ge=0, le=100)
    effective_temp_c: float


class SegmentRisk(BaseModel):
    index: int
    start: Tuple[float, float]
    end: Tuple[float, float]
    eta: datetime
    score: float = Field(..., ge=0, le=100)
    band: RiskBand
    color: str
    breakdown: FactorBreakdown
    visibility_m: float
    us_aqi: float
    temperature_2m: float


class DepartureOption(BaseModel):
    departure_time: datetime
    overall_score: float = Field(..., ge=0, le=100)
    band: RiskBand
    color: str


class RiskRequest(BaseModel):
    origin: Optional[Tuple[float, float]] = None
    destination: Optional[Tuple[float, float]] = None
    route_id: Optional[str] = None
    mode: CommuteMode = CommuteMode.BIKE
    departure_time: Optional[datetime] = None


class RiskResponse(BaseModel):
    route_name: str
    distance_km: float
    mode: CommuteMode
    departure_time: datetime
    overall_score: float = Field(..., ge=0, le=100)
    band: RiskBand
    color: str
    verdict: str
    factor_breakdown: FactorBreakdown
    segments: List[SegmentRisk]
    best_departure: DepartureOption
    departure_options: List[DepartureOption]
    used_fallback_route: bool = False
    used_fallback_weather: bool = False


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def band_for_score(score: float) -> RiskBand:
    if score < 30.0:
        return RiskBand.LOW
    if score <= 60.0:
        return RiskBand.MODERATE
    return RiskBand.HIGH


def compute_cold_score(apparent_temp_c: float, mode: CommuteMode) -> Tuple[float, float]:
    speed_kmh = MODE_SPEED_KMH[mode]
    wind_factor = MODE_WIND_CHILL_FACTOR[mode]
    effective_temp_c = apparent_temp_c - (wind_factor * speed_kmh)
    score = _clamp(((22.0 - effective_temp_c) / 22.0) * 100.0)
    return round(score, 2), round(effective_temp_c, 2)


def compute_fog_score(visibility_m: float) -> float:
    if visibility_m >= 5000.0:
        return 0.0
    if visibility_m <= 100.0:
        return 100.0
    if visibility_m <= 200.0:
        score = 95.0 + ((200.0 - visibility_m) / 100.0) * 5.0
    elif visibility_m <= 1000.0:
        score = 50.0 + ((1000.0 - visibility_m) / 800.0) * 45.0
    else:
        score = ((5000.0 - visibility_m) / 4000.0) * 50.0
    return round(_clamp(score), 2)


def compute_aqi_score(us_aqi: float) -> float:
    if us_aqi <= 50.0:
        return 0.0
    if us_aqi >= 300.0:
        return 100.0
    return round(_clamp(((us_aqi - 50.0) / 250.0) * 100.0), 2)


def compute_darkness_score(eta: datetime, sunrise: datetime, sunset: datetime) -> float:
    twilight = timedelta(minutes=30)
    if eta <= sunrise - twilight or eta >= sunset + twilight:
        return 100.0
    if sunrise - twilight < eta < sunrise + twilight:
        progress = (eta - (sunrise - twilight)).total_seconds() / (2 * twilight.total_seconds())
        return round(_clamp((1.0 - progress) * 100.0), 2)
    if sunset - twilight < eta < sunset + twilight:
        progress = (eta - (sunset - twilight)).total_seconds() / (2 * twilight.total_seconds())
        return round(_clamp(progress * 100.0), 2)
    return 0.0


def compute_risk_score(
    conditions: WeatherConditions,
    mode: CommuteMode,
    eta: datetime,
) -> Tuple[float, RiskBand, str, FactorBreakdown]:
    cold_score, effective_temp_c = compute_cold_score(conditions.apparent_temperature, mode)
    fog_score = compute_fog_score(conditions.visibility_m)
    aqi_score = compute_aqi_score(conditions.us_aqi)
    darkness_score = compute_darkness_score(eta, conditions.sunrise, conditions.sunset)

    weighted = (
        WEIGHT_COLD * cold_score
        + WEIGHT_FOG * fog_score
        + WEIGHT_AQI * aqi_score
        + WEIGHT_DARKNESS * darkness_score
    )
    score = round(_clamp(weighted), 2)
    band = band_for_score(score)
    color = BAND_COLORS[band]
    breakdown = FactorBreakdown(
        cold_score=cold_score,
        fog_score=fog_score,
        aqi_score=aqi_score,
        darkness_score=darkness_score,
        effective_temp_c=effective_temp_c,
    )
    return score, band, color, breakdown

