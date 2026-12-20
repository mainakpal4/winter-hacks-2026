from __future__ import annotations

import base64
import json
import os
from typing import Any, Dict, List, Literal, Optional

import boto3
from pydantic import BaseModel, Field

from outfit_model import GARMENT_WARMTH, OutfitEvaluation, OutfitVerdict, evaluate_outfit

DISCLAIMERS: Dict[str, str] = {
    "en": "Informational commute guidance only — not medical advice.",
    "hi": "यह केवल यात्रा संबंधी जानकारी है — चिकित्सीय सलाह नहीं है।",
    "bn": "এটি শুধুমাত্র যাতায়াত সংক্রান্ত তথ্য — চিকিৎসা পরামর্শ নয়।",
}


class OutfitCheckRequest(BaseModel):
    mode: Literal["bike", "walk", "bus"] = "bike"
    apparent_temp_c: float = 12.0
    departure_time: Optional[str] = None
    input_type: Literal["video", "photos", "voice", "chips_only"] = "chips_only"
    media_base64: Optional[List[str]] = None
    transcript: Optional[str] = None
    confirmed_garments: List[str] = Field(default_factory=list)
    confirmed_chips: List[str] = Field(default_factory=list)
    language: Literal["en", "hi", "bn"] = "en"


class VisionExtraction(BaseModel):
    detected_garments: List[str] = Field(default_factory=list)
    exposed_zones: List[str] = Field(default_factory=list)
    windproof_estimate: Literal["low", "medium", "high"] = "low"


class OutfitCheckResponse(BaseModel):
    verdict: OutfitVerdict
    missing_protection: List[str]
    warmth_score: int
    required_score: int
    detected_garments: List[str]
    exposed_zones: List[str]
    windproof_estimate: str
    recommendation: str
    disclaimer: str
    used_fallback: bool = False


def _parse_transcript_garments(transcript: str) -> List[str]:
    text = (transcript or "").lower().replace("-", "_").replace(" ", "_")
    found: List[str] = []
    for key in GARMENT_WARMTH:
        if key in text or key.replace("_", " ") in (transcript or "").lower():
            found.append(key)
    return found


def _extract_from_bedrock_vision(
    media_base64: List[str], input_type: str
) -> Optional[VisionExtraction]:
    model_id = os.environ.get("BEDROCK_MODEL_ID", "us.amazon.nova-2-lite-v1:0")
    try:
        client = boto3.client("bedrock-runtime")
        content_blocks: List[Dict[str, Any]] = []
        for b64 in media_base64[:3]:
            raw_bytes = base64.b64decode(b64)
            content_blocks.append(
                {"image": {"format": "jpeg", "source": {"bytes": raw_bytes}}}
            )

        allowed_ids = ", ".join(GARMENT_WARMTH.keys())
        content_blocks.append(
            {
                "text": (
                    f"You are a strict garment classifier. ONLY select IDs from this exact enum list: [{allowed_ids}]. "
                    "Do NOT invent any other garment names. "
                    'Return ONLY valid JSON with no markdown: {"detected_garments": [], "exposed_zones": [], "windproof_estimate": "low"|"medium"|"high"}.'
                )
            }
        )

        resp = client.converse(
            modelId=model_id,
            messages=[{"role": "user", "content": content_blocks}],
            inferenceConfig={"maxTokens": 250, "temperature": 0.0},
        )
        text = resp["output"]["message"]["content"][0]["text"].strip()
        if text.startswith("```"):
            text = text.strip("`").removeprefix("json").strip()
        parsed = json.loads(text)
        return VisionExtraction(**parsed)
    except Exception:
        return None


def _localized_recommendation(
    eval_res: OutfitEvaluation, lang: str, apparent_temp_c: float
) -> str:
    missing_str = ", ".join(eval_res.missing_protection) if eval_res.missing_protection else "none"
    if lang == "hi":
        if eval_res.verdict == OutfitVerdict.INSUFFICIENT:
            return f"{apparent_temp_c}°C के लिए आपका पहनावा कम है (कमी: {missing_str})। विंडब्रेकर या थर्मल इनर जोड़ें।"
        if eval_res.verdict == OutfitVerdict.EXTRA:
            return f"{apparent_temp_c}°C के लिए यह पहनावा थोड़ा भारी है; एक हल्की परत कम कर सकते हैं।"
        return f"{apparent_temp_c}°C के लिए आपका पहनावा बिल्कुल सही है। सुरक्षित यात्रा करें!"
    if lang == "bn":
        if eval_res.verdict == OutfitVerdict.INSUFFICIENT:
            return f"{apparent_temp_c}°C তাপমাত্রার জন্য আপনার পোশাক যথেষ্ট নয় (ঘাটতি: {missing_str})। উইন্ডব্রেকার বা থার্মাল ইনার পরুন।"
        if eval_res.verdict == OutfitVerdict.EXTRA:
            return f"{apparent_temp_c}°C তাপমাত্রার জন্য এটি একটু বেশি গরম; একটি হালকা স্তর কমাতে পারেন।"
        return f"{apparent_temp_c}°C তাপমাত্রার জন্য আপনার পোশাক একদম ঠিক আছে। নিরাপদে যাতায়াত করুন!"

    if eval_res.verdict == OutfitVerdict.INSUFFICIENT:
        return f"Your outfit is under-layered for {apparent_temp_c}°C (missing: {missing_str}). Add a windbreaker or thermal inner."
    if eval_res.verdict == OutfitVerdict.EXTRA:
        return f"Your outfit is warmer than needed for {apparent_temp_c}°C; you can drop one heavy layer."
    return f"Your outfit is well-balanced for {apparent_temp_c}°C. Have a safe commute!"


def handle_outfit_check(req: OutfitCheckRequest) -> OutfitCheckResponse:
    used_fallback = False
    detected_garments = list(req.confirmed_garments)
    exposed_zones: List[str] = []
    windproof_estimate = "low"

    if req.input_type in ("video", "photos") and req.media_base64:
        vision = _extract_from_bedrock_vision(req.media_base64, req.input_type)
        if vision:
            detected_garments = list(dict.fromkeys([*detected_garments, *vision.detected_garments]))
            exposed_zones = vision.exposed_zones
            windproof_estimate = vision.windproof_estimate
        else:
            used_fallback = True
    elif req.input_type == "voice" and req.transcript:
        parsed = _parse_transcript_garments(req.transcript)
        detected_garments = list(dict.fromkeys([*detected_garments, *parsed]))

    eval_res = evaluate_outfit(
        detected_garments=detected_garments,
        confirmed_chips=req.confirmed_chips,
        exposed_zones=exposed_zones,
        apparent_temp_c=req.apparent_temp_c,
        mode=req.mode,
    )

    return OutfitCheckResponse(
        verdict=eval_res.verdict,
        missing_protection=eval_res.missing_protection,
        warmth_score=eval_res.warmth_score,
        required_score=eval_res.required_score,
        detected_garments=detected_garments,
        exposed_zones=exposed_zones,
        windproof_estimate=windproof_estimate,
        recommendation=_localized_recommendation(eval_res, req.language, req.apparent_temp_c),
        disclaimer=DISCLAIMERS[req.language],
        used_fallback=used_fallback,
    )


def lambda_handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    headers = {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
    }
    try:
        raw_body = event.get("body") or "{}"
        payload = json.loads(raw_body) if isinstance(raw_body, str) else raw_body
        req = OutfitCheckRequest(**payload)
        result = handle_outfit_check(req)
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
