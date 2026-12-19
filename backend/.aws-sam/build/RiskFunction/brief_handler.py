from __future__ import annotations

import json
import os
from typing import Any, Dict, List

import boto3
from pydantic import BaseModel, Field


class BriefRequest(BaseModel):
    route_name: str
    mode: str
    overall_score: float
    band: str
    verdict: str
    temperature_2m: float = 12.0
    visibility_m: float = 500.0
    us_aqi: float = 150.0
    best_departure_time: str = "08:30"
    lang: str = Field(default="en", pattern="^(en|hi|bn)$")


class BriefResponse(BaseModel):
    lang: str
    summary: str
    action_chips: List[str]
    disclaimer: str
    used_fallback: bool = False


DISCLAIMERS: Dict[str, str] = {
    "en": "Informational commute guidance only — not medical advice.",
    "hi": "यह केवल यात्रा संबंधी जानकारी है — चिकित्सीय सलाह नहीं है।",
    "bn": "এটি শুধুমাত্র যাতায়াত সংক্রান্ত তথ্য — চিকিৎসা পরামর্শ নয়।",
}


def _build_prompt(req: BriefRequest) -> str:
    lang_name = {"en": "English", "hi": "Hindi", "bn": "Bengali"}[req.lang]
    return (
        f"You are SardiGo, a warm, practical winter-commute assistant in India.\n"
        f"Write a commute briefing in {lang_name} using ONLY these exact numbers:\n"
        f"- Route: {req.route_name}\n"
        f"- Mode: {req.mode}\n"
        f"- Risk Score: {req.overall_score}/100 ({req.band} - {req.verdict})\n"
        f"- Temperature: {req.temperature_2m}°C\n"
        f"- Visibility: {req.visibility_m} m\n"
        f"- US AQI: {req.us_aqi}\n"
        f"- Best departure time: {req.best_departure_time}\n\n"
        f"Rules:\n"
        f"1. Use ONLY the provided numbers. Do NOT invent any new numbers.\n"
        f"2. No medical claims or health diagnoses.\n"
        f"3. Warm, specific, and practical.\n"
        f"4. Return valid JSON with keys: "
        f'"summary" (exactly 3 sentences), '
        f'"action_chips" (array of exactly 3 short action strings), '
        f'"disclaimer" (must include "not medical advice" or its {lang_name} equivalent).\n'
    )


def _fallback_brief(req: BriefRequest) -> BriefResponse:
    if req.lang == "hi":
        summary = (
            f"{req.route_name} पर {req.mode} से यात्रा का जोखिम स्कोर {req.overall_score}/100 ({req.band}) है। "
            f"तापमान {req.temperature_2m}°C, दृश्यता {req.visibility_m} मीटर और AQI {req.us_aqi} है। "
            f"बेहतर सुरक्षा के लिए {req.best_departure_time} बजे निकलने पर विचार करें।"
        )
        chips = ["विंडचीटर और दस्ताने पहनें", "फॉग लाइट चालू रखें", f"{req.best_departure_time} पर निकलें"]
    elif req.lang == "bn":
        summary = (
            f"{req.route_name} রুটে {req.mode} যাত্রার ঝুঁকি স্কোর {req.overall_score}/100 ({req.band})। "
            f"তাপমাত্রা {req.temperature_2m}°C, দৃশ্যমানতা {req.visibility_m} মিটার এবং AQI {req.us_aqi}। "
            f"নিরাপদ যাত্রার জন্য {req.best_departure_time} সময়ে বেরোনোর কথা ভাবুন।"
        )
        chips = ["উইন্ডচিটার ও গ্লাভস পরুন", "ফগ লাইট চালু রাখুন", f"{req.best_departure_time}-এ বেরোন"]
    else:
        summary = (
            f"Your {req.mode} commute on {req.route_name} has a risk score of {req.overall_score}/100 ({req.band}). "
            f"Current conditions show {req.temperature_2m}°C, {req.visibility_m} m visibility, and US AQI {req.us_aqi}. "
            f"For a smoother ride, consider departing around {req.best_departure_time}."
        )
        chips = ["Wear windproof layers", "Use low-beam fog lights", f"Leave at {req.best_departure_time}"]

    return BriefResponse(
        lang=req.lang,
        summary=summary,
        action_chips=chips,
        disclaimer=DISCLAIMERS[req.lang],
        used_fallback=True,
    )


def generate_brief(req: BriefRequest) -> BriefResponse:
    model_id = os.environ.get("BEDROCK_MODEL_ID", "anthropic.claude-3-5-haiku-20241022-v1:0")
    try:
        client = boto3.client("bedrock-runtime")
        body = json.dumps(
            {
                "anthropic_version": "bedrock-2023-05-31",
                "max_tokens": 350,
                "temperature": 0.3,
                "messages": [{"role": "user", "content": _build_prompt(req)}],
            }
        )
        response = client.invoke_model(modelId=model_id, body=body)
        raw = json.loads(response["body"].read().decode("utf-8"))
        text = raw["content"][0]["text"]
        parsed = json.loads(text)
        return BriefResponse(
            lang=req.lang,
            summary=parsed["summary"],
            action_chips=parsed["action_chips"][:3],
            disclaimer=parsed.get("disclaimer", DISCLAIMERS[req.lang]),
            used_fallback=False,
        )
    except Exception:
        return _fallback_brief(req)


def lambda_handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    headers = {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
    }
    try:
        raw_body = event.get("body") or "{}"
        payload = json.loads(raw_body) if isinstance(raw_body, str) else raw_body
        req = BriefRequest(**payload)
        result = generate_brief(req)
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

