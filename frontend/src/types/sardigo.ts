export type CommuteMode = "bike" | "walk" | "bus";
export type Language = "en" | "hi" | "bn";
export type RiskBand = "Low" | "Moderate" | "High";

export interface FactorBreakdown {
  cold_score: number;
  fog_score: number;
  aqi_score: number;
  darkness_score: number;
  effective_temp_c: number;
}

export interface SegmentRisk {
  index: number;
  start: [number, number];
  end: [number, number];
  eta: string;
  score: number;
  band: RiskBand;
  color: "green" | "amber" | "red";
  breakdown: FactorBreakdown;
  visibility_m: number;
  us_aqi: number;
  temperature_2m: number;
}

export interface DepartureOption {
  departure_time: string;
  overall_score: number;
  band: RiskBand;
  color: "green" | "amber" | "red";
}

export interface RiskResponse {
  route_name: string;
  distance_km: number;
  mode: CommuteMode;
  departure_time: string;
  overall_score: number;
  band: RiskBand;
  color: "green" | "amber" | "red";
  verdict: string;
  factor_breakdown: FactorBreakdown;
  segments: SegmentRisk[];
  best_departure: DepartureOption;
  departure_options: DepartureOption[];
  used_fallback_route?: boolean;
  used_fallback_weather?: boolean;
}

export interface BriefResponse {
  lang: Language;
  summary: string;
  action_chips: string[];
  disclaimer: string;
  used_fallback?: boolean;
  fallback_reason?: string | null;
}

export type OutfitVerdict = "insufficient" | "perfect" | "extra";

export interface OutfitCheckResponse {
  verdict: OutfitVerdict;
  missing_protection: string[];
  warmth_score: number;
  required_score: number;
  detected_garments: string[];
  exposed_zones: string[];
  windproof_estimate: string;
  recommendation: string;
  disclaimer: string;
  used_fallback?: boolean;
  fallback_reason?: string | null;
}
