"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  Bike,
  Bus,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  LocateFixed,
  MapPin,
  Navigation,
  Share2,
  Shirt,
  Sparkles,
  Thermometer,
} from "lucide-react";
import OutfitCheckCard from "@/components/OutfitCheckCard";
import { buildDemoBrief, buildDemoRisk } from "@/lib/demoData";
import { UI_TEXT } from "@/lib/i18n";
import type { BriefResponse, CommuteMode, Language, OutfitCheckResponse, RiskResponse } from "@/types/sardigo";

const RouteMap = dynamic(() => import("@/components/RouteMap"), {
  ssr: false,
  loading: () => (
    <div className="h-56 w-full rounded-2xl bg-slate-200 animate-pulse flex items-center justify-center text-xs text-slate-500">
      Loading map...
    </div>
  ),
});

const API_URL = process.env.NEXT_PUBLIC_API_URL || "";

type SlideStep = 1 | 2 | 3;
type ComfortPref = "cold" | "balanced" | "warm";

const COMFORT_OFFSET: Record<ComfortPref, number> = {
  cold: -2,
  balanced: 0,
  warm: 2,
};

const BANNER_STYLES: Record<RiskResponse["color"], string> = {
  green: "bg-emerald-50 border-emerald-300 text-emerald-950",
  amber: "bg-amber-50 border-amber-300 text-amber-950",
  red: "bg-rose-50 border-rose-300 text-rose-950",
};

const BADGE_STYLES: Record<RiskResponse["color"], string> = {
  green: "bg-emerald-600 text-white",
  amber: "bg-amber-500 text-slate-950",
  red: "bg-rose-600 text-white",
};

export default function HomePage() {
  const [step, setStep] = useState<SlideStep>(1);
  const [originText, setOriginText] = useState("Salt Lake Sector V, Kolkata");
  const [destText, setDestText] = useState("Esplanade, Kolkata");
  const [mode, setMode] = useState<CommuteMode>("bike");
  const [offsetMinutes, setOffsetMinutes] = useState<number>(0);
  const [comfort, setComfort] = useState<ComfortPref>("balanced");
  const [lang, setLang] = useState<Language>("en");
  const [demoRoute] = useState<"salt-lake-esplanade" | "noida-cp">("salt-lake-esplanade");
  const [isDemoMode, setIsDemoMode] = useState<boolean>(!API_URL);
  const [showFormula, setShowFormula] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [outfitSummary, setOutfitSummary] = useState<OutfitCheckResponse | null>(null);
  const geocodeCacheRef = useRef<Record<string, [number, number]>>({});

  const [risk, setRisk] = useState<RiskResponse>(() =>
    buildDemoRisk("salt-lake-esplanade", "bike", 0)
  );
  const [brief, setBrief] = useState<BriefResponse>(() =>
    buildDemoBrief(buildDemoRisk("salt-lake-esplanade", "bike", 0), "en")
  );

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const fetchBrief = useCallback(
    async (riskData: RiskResponse, targetLang: Language) => {
      if (!API_URL || isDemoMode) {
        setBrief(buildDemoBrief(riskData, targetLang));
        return;
      }
      try {
        const bestTime = new Date(riskData.best_departure.departure_time).toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        });
        const res = await fetch(`${API_URL}/brief`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            route_name: riskData.route_name,
            mode: riskData.mode,
            overall_score: riskData.overall_score,
            band: riskData.band,
            verdict: riskData.verdict,
            temperature_2m: riskData.segments[0]?.temperature_2m ?? 12,
            visibility_m: riskData.segments[0]?.visibility_m ?? 500,
            us_aqi: riskData.segments[0]?.us_aqi ?? 150,
            best_departure_time: bestTime,
            lang: targetLang,
          }),
        });
        if (!res.ok) throw new Error("Brief API error");
        const data: BriefResponse = await res.json();
        setBrief(data);
      } catch {
        setBrief(buildDemoBrief(riskData, targetLang));
      }
    },
    [isDemoMode]
  );

  const fetchRisk = useCallback(
    async (targetMode: CommuteMode, targetOffset: number, forceDemo?: boolean) => {
      const useDemo = forceDemo ?? isDemoMode;
      if (useDemo || !API_URL) {
        const demo = buildDemoRisk(demoRoute, targetMode, targetOffset);
        setRisk(demo);
        setBrief(buildDemoBrief(demo, lang));
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      try {
        const parseCoordOrGeocode = async (txt: string): Promise<[number, number] | null> => {
          const trimmed = txt.trim();
          const parts = trimmed.split(",").map((s) => Number(s.trim()));
          if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
            return [parts[0], parts[1]];
          }
          if (!trimmed) return null;
          if (geocodeCacheRef.current[trimmed]) {
            return geocodeCacheRef.current[trimmed];
          }
          try {
            const q = encodeURIComponent(`${trimmed}, India`);
            const geoRes = await fetch(
              `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`
            );
            const geoData = await geoRes.json();
            if (Array.isArray(geoData) && geoData[0]) {
              const coords: [number, number] = [Number(geoData[0].lat), Number(geoData[0].lon)];
              geocodeCacheRef.current[trimmed] = coords;
              return coords;
            }
          } catch {
            // fallback handled below
          }
          return null;
        };

        const [origin, destination] = await Promise.all([
          parseCoordOrGeocode(originText),
          parseCoordOrGeocode(destText),
        ]);
        const departureTime = new Date(Date.now() + targetOffset * 60000).toISOString();

        const res = await fetch(`${API_URL}/risk`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            origin,
            destination,
            route_id: origin && destination ? undefined : demoRoute,
            mode: targetMode,
            departure_time: departureTime,
          }),
        });
        if (!res.ok) throw new Error(`Risk API returned ${res.status}`);
        const data: RiskResponse = await res.json();
        setRisk(data);
        await fetchBrief(data, lang);
      } catch {
        setErrorMsg("Live API unavailable — showing cached demo route.");
        const fallback = buildDemoRisk(demoRoute, targetMode, targetOffset);
        setRisk(fallback);
        setBrief(buildDemoBrief(fallback, lang));
      } finally {
        setLoading(false);
      }
    },
    [demoRoute, destText, fetchBrief, isDemoMode, lang, originText]
  );

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg("Geolocation not supported on this device.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        setIsDemoMode(false);
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`
          );
          const data = await res.json();
          const place =
            data?.address?.suburb ||
            data?.address?.city_district ||
            data?.address?.city ||
            data?.display_name?.split(",").slice(0, 2).join(",");
          setOriginText(place || `${lat.toFixed(4)}, ${lon.toFixed(4)}`);
        } catch {
          setOriginText(`${lat.toFixed(4)}, ${lon.toFixed(4)}`);
        }
      },
      () => setErrorMsg("Location permission denied.")
    );
  };

  const handleShiftToBestTime = async () => {
    const bestMs = new Date(risk.best_departure.departure_time).getTime();
    const diffMin = Math.max(0, Math.min(180, Math.round((bestMs - Date.now()) / 60000)));
    const snapped = Math.round(diffMin / 30) * 30;
    setOffsetMinutes(snapped);
    await fetchRisk(mode, snapped);
  };

  const handleDownloadIcs = () => {
    const start = new Date(risk.best_departure.departure_time);
    const end = new Date(start.getTime() + 30 * 60000);
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//SardiGo//CommuteReminder//EN",
      "BEGIN:VEVENT",
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:SardiGo Commute: ${originText} to ${destText}`,
      `DESCRIPTION:${risk.verdict} (${Math.round(risk.overall_score)}/100). ${brief.summary}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sardigo-commute-reminder.ics";
    a.click();
    URL.revokeObjectURL(url);
  };

  const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    originText
  )}&destination=${encodeURIComponent(destText)}`;
  const handleSwapLocations = () => {
    setOriginText(destText);
    setDestText(originText);
    setIsDemoMode(false);
  };

  const handleLangChange = (nextLang: Language) => {
    setLang(nextLang);
    fetchBrief(risk, nextLang);
  };

  const depFormatted = new Date(risk.departure_time).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  const airTempC = risk.segments[0]?.temperature_2m ?? 14;
  const calibratedTemp = Number(
    (risk.factor_breakdown.effective_temp_c + COMFORT_OFFSET[comfort]).toFixed(1)
  );
  const modeSpeedKmh = mode === "bike" ? 35 : mode === "bus" ? 25 : 5;
  const visVal = risk.segments[0]?.visibility_m ?? 5000;
  const visFormatted = visVal >= 1000 ? `${(visVal / 1000).toFixed(1)} km` : `${Math.round(visVal)} m`;
  const aqiFormatted = Math.round(risk.segments[0]?.us_aqi ?? 150);
  const displayVerdict =
    aqiFormatted > 150 && risk.band === "Low" ? "Low weather risk • High AQI" : risk.verdict;
  const displayChips = Array.from(
    new Set([
      ...(aqiFormatted > 150 ? ["Wear N95 mask (High AQI)"] : []),
      ...brief.action_chips.filter((c) => !(visVal >= 1500 && c.toLowerCase().includes("fog light"))),
    ])
  ).slice(0, 3);
  const outfitStatusLabel = outfitSummary
    ? outfitSummary.verdict === "insufficient"
      ? "UNDER-DRESSED"
      : "PROTECTED"
    : "NOT CHECKED";
  const outfitLine = outfitSummary
    ? `- *Outfit:* ${outfitStatusLabel} (${outfitSummary.warmth_score}/${outfitSummary.required_score}) — ${outfitSummary.recommendation}`
    : "";
  const whatsappText = encodeURIComponent(
    `*SardiGo — Commute-Aware Outfit Intelligence*\n` +
      `- *Route:* ${originText} -> ${destText} (${risk.mode})\n` +
      `- *Departure:* ${depFormatted}\n` +
      `- *Risk:* ${displayVerdict} (${Math.round(risk.overall_score)}/100 • ${risk.band})\n` +
      `- *Conditions:* Air ${airTempC.toFixed(1)}°C -> Feels like ~${Math.round(calibratedTemp)}°C • Vis ${visFormatted} • US AQI ${aqiFormatted}\n` +
      (outfitLine ? `${outfitLine}\n` : "") +
      `- *Brief:* ${brief.summary}\n` +
      `- *Directions:* ${mapsUrl}\n` +
      `- *Check yours:* https://winter-hacks-2026.amplify.app\n` +
      `_${brief.disclaimer}_`
  );
  const gcalStart = new Date(risk.best_departure.departure_time);
  const gcalEnd = new Date(gcalStart.getTime() + 30 * 60000);
  const gcalFmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const gcalUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
    `SardiGo Shift & Pack: ${originText} → ${destText}`
  )}&dates=${gcalFmt(gcalStart)}/${gcalFmt(gcalEnd)}&details=${encodeURIComponent(
    `${displayVerdict} (${Math.round(risk.overall_score)}/100). Feels like ~${Math.round(calibratedTemp)}°C. ${displayChips.join(", ")}.`
  )}`;

  const t = UI_TEXT[lang];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24">
      <header className="bg-blue-700 text-white px-4 pt-4 pb-5 rounded-b-3xl shadow-md">
        <div className="mx-auto max-w-md space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold tracking-tight">SardiGo</h1>
              <p className="text-xs text-blue-100">{t.tagline}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-lg bg-blue-800/80 p-0.5">
                {(["en", "hi", "bn"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => handleLangChange(l)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md uppercase transition ${
                      lang === l ? "bg-white text-blue-700" : "text-blue-100 hover:text-white"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <p className="text-xs text-blue-100/95">{t.heroDesc}</p>
        </div>
      </header>

      <main className="mx-auto max-w-md px-4 pt-4 space-y-4">
        {errorMsg && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            {errorMsg}
          </p>
        )}

        {step === 1 && (
          <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-4">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-blue-600" />
              1. Route &amp; Travel Options
            </h2>

            <div className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={originText}
                  onChange={(e) => {
                    setOriginText(e.target.value);
                    setIsDemoMode(false);
                  }}
                  placeholder={t.originPlaceholder}
                  aria-label="Origin"
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700"
                >
                  <LocateFixed className="h-3.5 w-3.5" />
                  {t.gps}
                </button>
              </div>
              <div className="flex justify-center -my-1">
                <button
                  type="button"
                  onClick={handleSwapLocations}
                  title="Swap origin and destination"
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-blue-50 border border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-600 hover:text-blue-700 transition"
                >
                  <ArrowUpDown className="h-3 w-3" />
                  Swap
                </button>
              </div>
              <input
                type="text"
                value={destText}
                onChange={(e) => {
                  setDestText(e.target.value);
                  setIsDemoMode(false);
                }}
                placeholder={t.destPlaceholder}
                aria-label="Destination"
                className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "bike", label: t.bike, Icon: Bike },
                  { id: "walk", label: t.walk, Icon: Footprints },
                  { id: "bus", label: t.bus, Icon: Bus },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMode(id);
                    fetchRisk(id, offsetMinutes);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold border transition ${
                    mode === id
                      ? "bg-blue-600 border-blue-600 text-white shadow-sm"
                      : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Clock className="h-3.5 w-3.5 text-blue-600" />
                  {t.departure}
                </span>
                <span className="font-bold text-blue-700">
                  {offsetMinutes === 0 ? t.now : `+${offsetMinutes / 60}h`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={180}
                step={30}
                value={offsetMinutes}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setOffsetMinutes(next);
                  fetchRisk(mode, next);
                }}
                className="w-full accent-blue-600"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>{t.now}</span>
                <span>+1h</span>
                <span>+2h</span>
                <span>+3h</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                <Thermometer className="h-3.5 w-3.5 text-blue-600" />
                Thermal Comfort
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "cold", label: "Runs Cold" },
                    { id: "balanced", label: "Balanced" },
                    { id: "warm", label: "Runs Warm" },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setComfort(c.id)}
                    className={`rounded-xl py-2 text-xs font-semibold border transition ${
                      comfort === c.id
                        ? "bg-blue-50 border-blue-500 text-blue-700"
                        : "bg-slate-50 border-slate-200 text-slate-600"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                await fetchRisk(mode, offsetMinutes, false);
                setStep(2);
              }}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 py-3 text-sm font-semibold text-white shadow-sm"
            >
              {loading ? "Checking route..." : "Continue to Outfit Check"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </section>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <OutfitCheckCard
              apiUrl={API_URL}
              isDemoMode={isDemoMode}
              airTempC={airTempC}
              apparentTempC={calibratedTemp}
              mode={mode}
              departureTime={risk.departure_time}
              language={lang}
              onOutfitChange={setOutfitSummary}
            />
            <button
              type="button"
              onClick={() => setStep(3)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 py-3 text-sm font-semibold text-white shadow-sm"
            >
              View Route Map &amp; Briefing
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <section className={`rounded-2xl border p-4 shadow-sm ${BANNER_STYLES[risk.color]}`}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wider opacity-75">{risk.route_name}</p>
                  <h2 className="text-xl font-bold mt-0.5">{displayVerdict}</h2>
                  <p className="text-xs opacity-85 mt-0.5">
                    Air temp {airTempC.toFixed(1)}°C → feels like ~{Math.round(calibratedTemp)}°C on{" "}
                    {risk.mode} at {modeSpeedKmh} km/h
                  </p>
                </div>
                <div className={`rounded-2xl px-3.5 py-2 text-center ${BADGE_STYLES[risk.color]}`}>
                  <div className="text-2xl font-extrabold leading-none">
                    {Math.round(risk.overall_score)}
                  </div>
                  <div className="text-[10px] font-semibold uppercase mt-0.5">{risk.band}</div>
                </div>
              </div>
            </section>

            <RouteMap segments={risk.segments} />

            <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {t.briefingTitle}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-700">{brief.summary}</p>
              <div className="flex flex-wrap gap-2">
                {displayChips.map((chip, i) => (
                  <span
                    key={i}
                    className="rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-medium text-blue-700"
                  >
                    {chip}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleShiftToBestTime}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Shift to Best Time
                </button>
                <button
                  type="button"
                  onClick={handleDownloadIcs}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Set Reminder
                </button>
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3 py-2 text-xs font-semibold text-white"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Google Maps
                </a>
                <a
                  href={`https://wa.me/?text=${whatsappText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-semibold text-white"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Safety Dispatch
                </a>
                <a
                  href={gcalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Google Calendar: Shift &amp; Pack
                </a>
              </div>
              <p className="text-[11px] font-medium text-blue-700 bg-blue-50 rounded-lg px-2.5 py-1.5">
                Ping me when I leave: Send this card + set your departure alarm before locking your phone.
              </p>
              <p className="text-[11px] text-slate-500">{brief.disclaimer}</p>
            </section>

            <section className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
              <button
                type="button"
                onClick={() => setShowFormula((v) => !v)}
                className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>{t.whyScore}</span>
                {showFormula ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showFormula && (
                <div className="px-4 pb-4 pt-1 space-y-2 text-xs text-slate-600 border-t border-slate-100">
                  <p className="text-[11px] text-slate-500">{t.formulaNote}</p>
                  <p className="font-mono text-[11px] text-blue-700 bg-blue-50 p-2 rounded-lg">
                    Score = 0.30×Cold + 0.35×Fog + 0.20×AQI + 0.15×Darkness
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-slate-50 p-2 rounded-lg">
                      Cold (30%): <strong>{risk.factor_breakdown.cold_score}</strong>
                    </div>
                    <div className="bg-slate-50 p-2 rounded-lg">
                      Fog (35%): <strong>{risk.factor_breakdown.fog_score}</strong>
                    </div>
                    <div className="bg-slate-50 p-2 rounded-lg">
                      AQI (20%): <strong>{risk.factor_breakdown.aqi_score}</strong>
                    </div>
                    <div className="bg-slate-50 p-2 rounded-lg">
                      Darkness (15%): <strong>{risk.factor_breakdown.darkness_score}</strong>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-4 py-2 z-50">
        <div className="mx-auto max-w-md grid grid-cols-3 gap-2">
          {(
            [
              { id: 1, label: "1. Route", Icon: MapPin },
              { id: 2, label: "2. Outfit", Icon: Shirt },
              { id: 3, label: "3. Results", Icon: Sparkles },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setStep(id)}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition ${
                step === id ? "bg-blue-600 text-white" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              <Icon className="h-4 w-4 mb-0.5" />
              {label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
