"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import {
  Bike,
  Bus,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  LocateFixed,
  Share2,
  Sparkles,
} from "lucide-react";
import OutfitCheckCard from "@/components/OutfitCheckCard";
import { buildDemoBrief, buildDemoRisk } from "@/lib/demoData";
import { UI_TEXT } from "@/lib/i18n";
import type { BriefResponse, CommuteMode, Language, OutfitCheckResponse, RiskResponse } from "@/types/sardigo";

const RouteMap = dynamic(() => import("@/components/RouteMap"), {
  ssr: false,
  loading: () => (
    <div className="h-56 w-full rounded-2xl bg-slate-900 border border-slate-800 animate-pulse flex items-center justify-center text-xs text-slate-400">
      Loading map...
    </div>
  ),
});

const API_URL = process.env.NEXT_PUBLIC_API_URL || "";

const BANNER_STYLES: Record<RiskResponse["color"], string> = {
  green: "bg-emerald-500/15 border-emerald-500/50 text-emerald-200",
  amber: "bg-amber-500/15 border-amber-500/50 text-amber-200",
  red: "bg-rose-500/15 border-rose-500/50 text-rose-200",
};

const BADGE_STYLES: Record<RiskResponse["color"], string> = {
  green: "bg-emerald-500 text-slate-950",
  amber: "bg-amber-400 text-slate-950",
  red: "bg-rose-500 text-white",
};

export default function HomePage() {
  const [originText, setOriginText] = useState("Salt Lake Sector V, Kolkata");
  const [destText, setDestText] = useState("Esplanade, Kolkata");
  const [mode, setMode] = useState<CommuteMode>("bike");
  const [offsetMinutes, setOffsetMinutes] = useState<number>(0);
  const [lang, setLang] = useState<Language>("en");
  const [demoRoute, setDemoRoute] = useState<"salt-lake-esplanade" | "noida-cp">("salt-lake-esplanade");
  const [isDemoMode, setIsDemoMode] = useState<boolean>(true);
  const [showFormula, setShowFormula] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [outfitSummary, setOutfitSummary] = useState<OutfitCheckResponse | null>(null);

  const [risk, setRisk] = useState<RiskResponse>(() =>
    buildDemoRisk("salt-lake-esplanade", "bike", 0)
  );
  const [brief, setBrief] = useState<BriefResponse>(() =>
    buildDemoBrief(buildDemoRisk("salt-lake-esplanade", "bike", 0), "en")
  );

  // Register PWA service worker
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
        const bestTime = new Date(riskData.best_departure.departure_time).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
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
          const parts = txt.split(",").map((s) => Number(s.trim()));
          if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
            return [parts[0], parts[1]];
          }
          if (!txt.trim()) return null;
          try {
            const q = encodeURIComponent(`${txt.trim()}, India`);
            const geoRes = await fetch(
              `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`
            );
            const geoData = await geoRes.json();
            if (Array.isArray(geoData) && geoData[0]) {
              return [Number(geoData[0].lat), Number(geoData[0].lon)];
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

  const handleDemoToggle = () => {
    const nextRoute = demoRoute === "salt-lake-esplanade" ? "noida-cp" : "salt-lake-esplanade";
    setDemoRoute(nextRoute);
    setIsDemoMode(true);
    const demo = buildDemoRisk(nextRoute, mode, offsetMinutes);
    setRisk(demo);
    setBrief(buildDemoBrief(demo, lang));
  };

  const handleLangChange = (nextLang: Language) => {
    setLang(nextLang);
    fetchBrief(risk, nextLang);
  };

  const depFormatted = new Date(risk.departure_time).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const outfitLine = outfitSummary
    ? `🧥 Outfit: ${outfitSummary.verdict.toUpperCase()} (${outfitSummary.warmth_score}/${outfitSummary.required_score}) — ${outfitSummary.recommendation}`
    : "";
  const whatsappText = encodeURIComponent(
    `*SardiGo — Winter Commute Advisor*\n` +
      `📍 Route: ${originText} → ${destText} (${risk.mode})\n` +
      `🕒 Departure: ${depFormatted}\n` +
      `🚦 Commute Risk: ${risk.verdict} (${Math.round(risk.overall_score)}/100 • ${risk.band})\n` +
      (outfitLine ? `${outfitLine}\n` : "") +
      `💡 ${brief.summary}\n` +
      `_${brief.disclaimer}_`
  );

  const t = UI_TEXT[lang];

  return (
    <main className="mx-auto max-w-md px-4 py-5 pb-12 space-y-4">
      {/* Header + Global Language Switcher */}
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-sky-400">SardiGo</h1>
          <p className="text-xs text-slate-400">{t.tagline}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg bg-slate-900 p-0.5 border border-slate-800">
            {(["en", "hi", "bn"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => handleLangChange(l)}
                className={`px-2 py-1 text-[11px] font-semibold rounded-md uppercase transition ${
                  lang === l ? "bg-sky-500 text-slate-950" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleDemoToggle}
            className="inline-flex items-center gap-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-sky-300 transition"
          >
            <Sparkles className="h-3 w-3" />
            {demoRoute === "salt-lake-esplanade" ? "Salt Lake" : "Noida–CP"}
          </button>
        </div>
      </header>

      {/* Clear Value Prop Banner */}
      <p className="text-xs text-sky-200/90 bg-sky-500/10 border border-sky-500/20 rounded-xl px-3 py-2">
        {t.heroDesc}
      </p>

      {/* Route Inputs */}
      <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3.5 space-y-2.5">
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
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
          />
          <button
            type="button"
            onClick={handleUseMyLocation}
            title="Use my location"
            className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-200"
          >
            <LocateFixed className="h-3.5 w-3.5 text-sky-400" />
            GPS
          </button>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={destText}
            onChange={(e) => {
              setDestText(e.target.value);
              setIsDemoMode(false);
            }}
            placeholder={t.destPlaceholder}
            aria-label="Destination"
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
          />
          <button
            type="button"
            onClick={() => fetchRisk(mode, offsetMinutes, false)}
            disabled={loading}
            className="shrink-0 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-slate-950"
          >
            {loading ? "..." : "Check"}
          </button>
        </div>

        {/* Mode Selector */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          {(
            [
              { id: "bike", label: "Bike/Scooty", Icon: Bike },
              { id: "walk", label: "Walk", Icon: Footprints },
              { id: "bus", label: "Bus", Icon: Bus },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                fetchRisk(id, offsetMinutes);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium border transition ${
                mode === id
                  ? "bg-sky-500/20 border-sky-400 text-sky-300"
                  : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Departure Slider (Now to +3h) */}
        <div className="pt-1 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-sky-400" />
              Departure
            </span>
            <span className="font-medium text-slate-200">
              {offsetMinutes === 0 ? "Now" : `+${offsetMinutes / 60}h`}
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
            className="w-full accent-sky-400"
          />
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>Now</span>
            <span>+1h</span>
            <span>+2h</span>
            <span>+3h</span>
          </div>
        </div>
      </section>

      {errorMsg && (
        <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
          {errorMsg}
        </p>
      )}

      {/* Check My Outfit (Primary Focus) */}
      <OutfitCheckCard
        apiUrl={API_URL}
        isDemoMode={isDemoMode}
        apparentTempC={risk.factor_breakdown.effective_temp_c}
        mode={mode}
        departureTime={risk.departure_time}
        language={lang}
        onOutfitChange={setOutfitSummary}
      />

      {/* Big Verdict Banner */}
      <section className={`rounded-2xl border p-4 ${BANNER_STYLES[risk.color]}`}>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider opacity-80">{risk.route_name}</p>
            <h2 className="text-xl font-bold mt-0.5">{risk.verdict}</h2>
          </div>
          <div className={`rounded-2xl px-3.5 py-2 text-center ${BADGE_STYLES[risk.color]}`}>
            <div className="text-2xl font-extrabold leading-none">{Math.round(risk.overall_score)}</div>
            <div className="text-[10px] font-semibold uppercase mt-0.5">{risk.band}</div>
          </div>
        </div>
      </section>

      {/* Leaflet Map */}
      <RouteMap segments={risk.segments} />

      {/* Briefing + EN/HI/BN Toggle + Action Chips */}
      <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Commute Briefing
          </span>
          <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            {(["en", "hi", "bn"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => handleLangChange(l)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md uppercase transition ${
                  lang === l ? "bg-sky-500 text-slate-950" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <p className="text-sm leading-relaxed text-slate-200">{brief.summary}</p>

        <div className="flex flex-wrap gap-2">
          {brief.action_chips.slice(0, 3).map((chip, i) => (
            <span
              key={i}
              className="rounded-full bg-slate-800 border border-slate-700 px-3 py-1 text-xs text-sky-300"
            >
              {chip}
            </span>
          ))}
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
          <p className="text-[11px] text-slate-500">{brief.disclaimer}</p>
          <a
            href={`https://wa.me/?text=${whatsappText}`}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Share2 className="h-3.5 w-3.5" />
            WhatsApp
          </a>
        </div>
      </section>

      {/* Why This Score Accordion */}
      <section className="rounded-2xl bg-slate-900/90 border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowFormula((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold text-slate-300 hover:bg-slate-800/50"
        >
          <span>{t.whyScore}</span>
          {showFormula ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {showFormula && (
          <div className="px-4 pb-4 pt-1 space-y-2 text-xs text-slate-300 border-t border-slate-800">
            <p className="text-[11px] text-slate-400">{t.formulaNote}</p>
            <p className="font-mono text-[11px] text-sky-300 bg-slate-950 p-2 rounded-lg">
              Score = 0.30×Cold + 0.35×Fog + 0.20×AQI + 0.15×Darkness
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-slate-950 p-2 rounded-lg">
                Cold (30%): <strong>{risk.factor_breakdown.cold_score}</strong>
              </div>
              <div className="bg-slate-950 p-2 rounded-lg">
                Fog (35%): <strong>{risk.factor_breakdown.fog_score}</strong>
              </div>
              <div className="bg-slate-950 p-2 rounded-lg">
                AQI (20%): <strong>{risk.factor_breakdown.aqi_score}</strong>
              </div>
              <div className="bg-slate-950 p-2 rounded-lg">
                Darkness (15%): <strong>{risk.factor_breakdown.darkness_score}</strong>
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Bands: Low &lt;30 (Green) • Moderate 30–60 (Amber) • High &gt;60 (Red)
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
