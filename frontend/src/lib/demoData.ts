import type {
  BriefResponse,
  CommuteMode,
  Language,
  OutfitCheckResponse,
  OutfitVerdict,
  RiskResponse,
} from "@/types/sardigo";

const SALT_LAKE_COORDS: [number, number][] = [
  [22.5726, 88.4339],
  [22.5701, 88.4220],
  [22.5685, 88.4095],
  [22.5672, 88.3970],
  [22.5660, 88.3855],
  [22.5650, 88.3740],
  [22.5642, 88.3650],
  [22.5635, 88.3580],
  [22.5628, 88.3525],
  [22.5620, 88.3480],
  [22.5615, 88.3450],
];

const NOIDA_CP_COORDS: [number, number][] = [
  [28.5708, 77.3261],
  [28.5765, 77.3090],
  [28.5830, 77.2910],
  [28.5905, 77.2740],
  [28.5980, 77.2590],
  [28.6060, 77.2460],
  [28.6135, 77.2350],
  [28.6200, 77.2270],
  [28.6255, 77.2215],
  [28.6295, 77.2180],
  [28.6315, 77.2167],
];

export function buildDemoRisk(
  routeKey: "salt-lake-esplanade" | "noida-cp",
  mode: CommuteMode,
  offsetMinutes: number
): RiskResponse {
  const isNoida = routeKey === "noida-cp";
  const coords = isNoida ? NOIDA_CP_COORDS : SALT_LAKE_COORDS;
  const routeName = isNoida
    ? "Noida Sector 18 → Connaught Place, Delhi"
    : "Salt Lake Sector V → Esplanade, Kolkata";
  const baseScore = isNoida ? 74 : 64;
  // Improves as morning progresses
  const adjustedScore = Math.max(22, Math.round(baseScore - offsetMinutes * 0.22));
  const band = adjustedScore < 30 ? "Low" : adjustedScore <= 60 ? "Moderate" : "High";
  const color = band === "Low" ? "green" : band === "Moderate" ? "amber" : "red";
  const verdict =
    band === "Low"
      ? "Safe to leave now"
      : band === "Moderate"
        ? "Proceed with caution"
        : "Delay commute if possible";

  const now = new Date();
  const dep = new Date(now.getTime() + offsetMinutes * 60000);

  const segments = coords.slice(0, -1).map((start, idx) => {
    const end = coords[idx + 1];
    const segScore = Math.min(100, Math.max(15, adjustedScore + (idx % 3 === 0 ? 6 : -4)));
    const segBand = segScore < 30 ? "Low" : segScore <= 60 ? "Moderate" : "High";
    const segColor = segBand === "Low" ? "green" : segBand === "Moderate" ? "amber" : "red";
    return {
      index: idx,
      start,
      end,
      eta: new Date(dep.getTime() + idx * 3 * 60000).toISOString(),
      score: segScore,
      band: segBand as "Low" | "Moderate" | "High",
      color: segColor as "green" | "amber" | "red",
      breakdown: {
        cold_score: isNoida ? 72 : 58,
        fog_score: Math.max(10, 95 - offsetMinutes * 0.4),
        aqi_score: isNoida ? 74 : 52,
        darkness_score: Math.max(0, 40 - offsetMinutes * 0.35),
        effective_temp_c: isNoida ? 4.8 : 8.5,
      },
      visibility_m: Math.round(200 + offsetMinutes * 18),
      us_aqi: isNoida ? 230 : 185,
      temperature_2m: isNoida ? 8.0 : 12.5,
    };
  });

  const departure_options = [0, 30, 60, 90, 120, 150, 180].map((m) => {
    const s = Math.max(22, Math.round(baseScore - m * 0.22));
    const b = s < 30 ? "Low" : s <= 60 ? "Moderate" : "High";
    return {
      departure_time: new Date(now.getTime() + m * 60000).toISOString(),
      overall_score: s,
      band: b as "Low" | "Moderate" | "High",
      color: (b === "Low" ? "green" : b === "Moderate" ? "amber" : "red") as "green" | "amber" | "red",
    };
  });

  return {
    route_name: routeName,
    distance_km: isNoida ? 16.8 : 11.4,
    mode,
    departure_time: dep.toISOString(),
    overall_score: adjustedScore,
    band,
    color,
    verdict,
    factor_breakdown: {
      cold_score: isNoida ? 72 : 58,
      fog_score: Math.max(10, Math.round(95 - offsetMinutes * 0.4)),
      aqi_score: isNoida ? 74 : 52,
      darkness_score: Math.max(0, Math.round(40 - offsetMinutes * 0.35)),
      effective_temp_c: isNoida ? 4.8 : 8.5,
    },
    segments,
    best_departure: departure_options[departure_options.length - 1],
    departure_options,
    used_fallback_route: true,
    used_fallback_weather: true,
  };
}

export function buildDemoBrief(risk: RiskResponse, lang: Language): BriefResponse {
  const bestTime = new Date(risk.best_departure.departure_time).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const vis = risk.segments[0]?.visibility_m ?? 250;
  const aqi = risk.segments[0]?.us_aqi ?? 190;
  const temp = risk.segments[0]?.temperature_2m ?? 10;

  if (lang === "hi") {
    return {
      lang,
      summary: `${risk.route_name} पर ${risk.mode} यात्रा का जोखिम स्कोर ${risk.overall_score}/100 (${risk.band}) है। तापमान ${temp}°C, दृश्यता ${vis} मीटर और AQI ${aqi} है। बेहतर सुरक्षा के लिए ${bestTime} बजे निकलने पर विचार करें।`,
      action_chips: ["विंडचीटर और दस्ताने पहनें", "फॉग लाइट चालू रखें", `${bestTime} पर निकलें`],
      disclaimer: "यह केवल यात्रा संबंधी जानकारी है — चिकित्सीय सलाह नहीं है।",
      used_fallback: true,
    };
  }
  if (lang === "bn") {
    return {
      lang,
      summary: `${risk.route_name} রুটে ${risk.mode} যাত্রার ঝুঁকি স্কোর ${risk.overall_score}/100 (${risk.band})। তাপমাত্রা ${temp}°C, দৃশ্যমানতা ${vis} মিটার এবং AQI ${aqi}। নিরাপদ যাত্রার জন্য ${bestTime}-এ বেরোনোর কথা ভাবুন।`,
      action_chips: ["উইন্ডচিটার ও গ্লাভস পরুন", "ফগ লাইট চালু রাখুন", `${bestTime}-এ বেরোন`],
      disclaimer: "এটি শুধুমাত্র যাতায়াত সংক্রান্ত তথ্য — চিকিৎসা পরামর্শ নয়।",
      used_fallback: true,
    };
  }
  return {
    lang,
    summary: `Your ${risk.mode} commute on ${risk.route_name} has a risk score of ${risk.overall_score}/100 (${risk.band}). Current conditions show ${temp}°C, ${vis} m visibility, and US AQI ${aqi}. For a smoother ride, consider departing around ${bestTime}.`,
    action_chips: ["Wear windproof layers", "Use low-beam fog lights", `Leave at ${bestTime}`],
    disclaimer: "Informational commute guidance only — not medical advice.",
    used_fallback: true,
  };
}


const GARMENT_POINTS: Record<string, { pts: number; wind: number }> = {
  tshirt: { pts: 5, wind: 1 },
  cotton_hoodie: { pts: 15, wind: 1 },
  sweater: { pts: 22, wind: 1 },
  denim_jacket: { pts: 20, wind: 2 },
  windbreaker: { pts: 18, wind: 3 },
  puffer_jacket: { pts: 45, wind: 3 },
  shawl: { pts: 18, wind: 1 },
  thermal_inner: { pts: 20, wind: 1 },
  fleece_mid: { pts: 25, wind: 1 },
  gloves: { pts: 10, wind: 3 },
  muffler_scarf: { pts: 10, wind: 2 },
  helmet: { pts: 8, wind: 3 },
};

export function evaluateOutfitLocal(
  detectedGarments: string[],
  confirmedChips: string[],
  apparentTempC: number,
  mode: CommuteMode,
  lang: Language
): OutfitCheckResponse {
  const all = Array.from(new Set([...detectedGarments, ...confirmedChips]));
  let warmth = 0;
  let bestWind = 1;
  for (const item of all) {
    const spec = GARMENT_POINTS[item.trim().toLowerCase()];
    if (spec) {
      warmth += spec.pts;
      bestWind = Math.max(bestWind, spec.wind);
    }
  }
  const base = Math.max(10, Math.round((24 - apparentTempC) * 3.5));
  const reqScore = mode === "bike" ? base + 10 : mode === "bus" ? base + 3 : base;
  const reqWind = mode === "bike" ? 3 : mode === "bus" ? 2 : 1;

  const missing: string[] = [];
  if (bestWind < reqWind && apparentTempC < 18) missing.push("wind_block");
  if (apparentTempC <= 12 && !all.includes("muffler_scarf")) missing.push("neck");

  let verdict: OutfitVerdict = "perfect";
  if (warmth < reqScore) verdict = "insufficient";
  else if (warmth > reqScore + 20) verdict = "extra";

  const rec =
    lang === "hi"
      ? verdict === "insufficient"
        ? `${apparentTempC}°C के लिए पहनावा कम है। विंडब्रेकर या थर्मल इनर जोड़ें।`
        : verdict === "extra"
          ? `${apparentTempC}°C के लिए पहनावा थोड़ा भारी है।`
          : `${apparentTempC}°C के लिए पहनावा बिल्कुल सही है।`
      : lang === "bn"
        ? verdict === "insufficient"
          ? `${apparentTempC}°C-এর জন্য পোশাক যথেষ্ট নয়। উইন্ডব্রেকার বা থার্মাল ইনার পরুন।`
          : verdict === "extra"
            ? `${apparentTempC}°C-এর জন্য পোশাক একটু বেশি গরম।`
            : `${apparentTempC}°C-এর জন্য আপনার পোশাক একদম ঠিক আছে।`
        : verdict === "insufficient"
          ? `Under-layered for ${apparentTempC}°C. Add a windbreaker or thermal inner.`
          : verdict === "extra"
            ? `Warmer than needed for ${apparentTempC}°C; you can drop one heavy layer.`
            : `Well-balanced for ${apparentTempC}°C. Have a safe commute!`;

  return {
    verdict,
    missing_protection: missing,
    warmth_score: warmth,
    required_score: reqScore,
    detected_garments: detectedGarments,
    exposed_zones: [],
    windproof_estimate: bestWind === 3 ? "high" : bestWind === 2 ? "medium" : "low",
    recommendation: rec,
    disclaimer:
      lang === "hi"
        ? "यह केवल यात्रा संबंधी जानकारी है — चिकित्सीय सलाह नहीं है।"
        : lang === "bn"
          ? "এটি শুধুমাত্র যাতায়াত সংক্রান্ত তথ্য — চিকিৎসা পরামর্শ নয়।"
          : "Informational commute guidance only — not medical advice.",
    used_fallback: true,
  };
}
