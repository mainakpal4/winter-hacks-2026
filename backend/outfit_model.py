from __future__ import annotations

from enum import Enum
from typing import Dict, List, Literal, Tuple

from pydantic import BaseModel, Field


class GarmentSpec(BaseModel):
    insulation_points: int
    wind_block: Literal["low", "medium", "high"]


GARMENT_WARMTH: Dict[str, GarmentSpec] = {
    # Visible garments
    "tshirt": GarmentSpec(insulation_points=5, wind_block="low"),
    "cotton_hoodie": GarmentSpec(insulation_points=15, wind_block="low"),
    "sweater": GarmentSpec(insulation_points=22, wind_block="low"),
    "denim_jacket": GarmentSpec(insulation_points=20, wind_block="medium"),
    "windbreaker": GarmentSpec(insulation_points=18, wind_block="high"),
    "puffer_jacket": GarmentSpec(insulation_points=45, wind_block="high"),
    "shawl": GarmentSpec(insulation_points=18, wind_block="low"),
    # Hidden-layer chips
    "thermal_inner": GarmentSpec(insulation_points=20, wind_block="low"),
    "fleece_mid": GarmentSpec(insulation_points=25, wind_block="low"),
    "gloves": GarmentSpec(insulation_points=10, wind_block="high"),
    "muffler_scarf": GarmentSpec(insulation_points=10, wind_block="medium"),
    "helmet": GarmentSpec(insulation_points=8, wind_block="high"),
}

WIND_RANK: Dict[str, int] = {"low": 1, "medium": 2, "high": 3}


class OutfitVerdict(str, Enum):
    INSUFFICIENT = "insufficient"
    PERFECT = "perfect"
    EXTRA = "extra"


class OutfitEvaluation(BaseModel):
    verdict: OutfitVerdict
    missing_protection: List[str] = Field(default_factory=list)
    warmth_score: int
    required_score: int


def _required_warmth(apparent_temp_c: float, mode: str) -> Tuple[int, int]:
    base = max(10, round((24.0 - apparent_temp_c) * 3.5))
    mode_norm = mode.lower()
    if mode_norm == "bike":
        return base + 10, WIND_RANK["high"]
    if mode_norm == "bus":
        return base + 3, WIND_RANK["medium"]
    return base, WIND_RANK["low"]


def evaluate_outfit(
    detected_garments: List[str],
    confirmed_chips: List[str],
    exposed_zones: List[str],
    apparent_temp_c: float,
    mode: str,
) -> OutfitEvaluation:
    all_items = list(dict.fromkeys([*(detected_garments or []), *(confirmed_chips or [])]))
    warmth_score = 0
    best_wind = 1

    for item in all_items:
        spec = GARMENT_WARMTH.get(item.strip().lower())
        if spec:
            warmth_score += spec.insulation_points
            best_wind = max(best_wind, WIND_RANK[spec.wind_block])

    required_score, required_wind = _required_warmth(apparent_temp_c, mode)
    missing: List[str] = []

    if best_wind < required_wind and apparent_temp_c < 18.0:
        missing.append("wind_block")
    for zone in exposed_zones or []:
        z = zone.strip().lower()
        if z and z not in missing:
            missing.append(z)
    if (
        apparent_temp_c <= 12.0
        and "muffler_scarf" not in all_items
        and "neck" not in missing
    ):
        missing.append("neck")

    if warmth_score < required_score:
        verdict = OutfitVerdict.INSUFFICIENT
    elif warmth_score > required_score + 20:
        verdict = OutfitVerdict.EXTRA
    else:
        verdict = OutfitVerdict.PERFECT

    return OutfitEvaluation(
        verdict=verdict,
        missing_protection=missing,
        warmth_score=warmth_score,
        required_score=required_score,
    )
