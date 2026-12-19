from __future__ import annotations

import json

from outfit_handler import lambda_handler as outfit_lambda
from outfit_model import OutfitVerdict, evaluate_outfit


def test_cotton_hoodie_at_9c_on_bike_is_insufficient():
    res = evaluate_outfit(
        detected_garments=["cotton_hoodie"],
        confirmed_chips=[],
        exposed_zones=[],
        apparent_temp_c=9.0,
        mode="bike",
    )
    assert res.verdict == OutfitVerdict.INSUFFICIENT
    assert "wind_block" in res.missing_protection
    assert res.warmth_score < res.required_score


def test_layered_outfit_at_9c_on_bike_is_perfect():
    res = evaluate_outfit(
        detected_garments=["cotton_hoodie", "windbreaker"],
        confirmed_chips=["thermal_inner", "muffler_scarf"],
        exposed_zones=[],
        apparent_temp_c=9.0,
        mode="bike",
    )
    assert res.verdict == OutfitVerdict.PERFECT
    assert res.warmth_score >= res.required_score


def test_puffer_jacket_walking_at_20c_is_extra():
    res = evaluate_outfit(
        detected_garments=["puffer_jacket"],
        confirmed_chips=[],
        exposed_zones=[],
        apparent_temp_c=20.0,
        mode="walk",
    )
    assert res.verdict == OutfitVerdict.EXTRA
    assert res.warmth_score > res.required_score


def test_outfit_lambda_voice_and_chips_fallback():
    event = {
        "body": json.dumps(
            {
                "mode": "bike",
                "apparent_temp_c": 9.0,
                "input_type": "voice",
                "transcript": "I am wearing a cotton hoodie and windbreaker",
                "confirmed_chips": ["thermal_inner", "muffler_scarf"],
                "language": "hi",
            }
        )
    }
    resp = outfit_lambda(event, None)
    assert resp["statusCode"] == 200
    body = json.loads(resp["body"])
    assert body["verdict"] == "perfect"
    assert "चिकित्सीय सलाह नहीं" in body["disclaimer"]
