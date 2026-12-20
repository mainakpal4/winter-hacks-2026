"use client";

import { useCallback, useRef, useState } from "react";
import { Camera, Mic, Plus, Shirt, Sparkles, Video, X } from "lucide-react";
import { evaluateOutfitLocal } from "@/lib/demoData";
import { UI_TEXT } from "@/lib/i18n";
import type { CommuteMode, Language, OutfitCheckResponse } from "@/types/sardigo";

interface OutfitCheckCardProps {
  apiUrl: string;
  isDemoMode: boolean;
  airTempC: number;
  apparentTempC: number;
  mode: CommuteMode;
  departureTime: string;
  language: Language;
  onOutfitChange?: (res: OutfitCheckResponse) => void;
}

type InputTab = "video" | "photos" | "voice";

const HIDDEN_LAYER_CHIPS = [
  { id: "thermal_inner", label: "+ Thermal inner" },
  { id: "fleece_mid", label: "+ Sweater/fleece" },
  { id: "windbreaker", label: "+ Windbreaker" },
  { id: "gloves", label: "+ Gloves" },
  { id: "muffler_scarf", label: "+ Helmet/muffler" },
] as const;

const VERDICT_BADGE: Record<OutfitCheckResponse["verdict"], { label: string; cls: string }> = {
  insufficient: {
    label: "Insufficient (Under-dressed)",
    cls: "bg-rose-50 border-rose-300 text-rose-900",
  },
  perfect: {
    label: "Perfect",
    cls: "bg-emerald-50 border-emerald-300 text-emerald-900",
  },
  extra: {
    label: "Extra (Over-dressed)",
    cls: "bg-amber-50 border-amber-300 text-amber-900",
  },
};

async function compressImageToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxDim = 896;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("Canvas unavailable"));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
      URL.revokeObjectURL(url);
      resolve(dataUrl.split(",")[1] || "");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Image load failed"));
    };
    img.src = url;
  });
}

async function extractVideoKeyframes(file: File): Promise<string[]> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    video.onloadedmetadata = async () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4.0;
      const times = [0.5, 2.0, 3.5].map((t) => Math.min(t, Math.max(0.1, dur - 0.1)));
      const frames: string[] = [];
      const canvas = document.createElement("canvas");
      const maxDim = 896;
      const scale = Math.min(1, maxDim / Math.max(video.videoWidth || 640, video.videoHeight || 480));
      canvas.width = Math.round((video.videoWidth || 640) * scale);
      canvas.height = Math.round((video.videoHeight || 480) * scale);
      const ctx = canvas.getContext("2d");

      for (const t of times) {
        await new Promise<void>((res) => {
          video.onseeked = () => {
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const b64 = canvas.toDataURL("image/jpeg", 0.78).split(",")[1];
              if (b64) frames.push(b64);
            }
            res();
          };
          video.currentTime = t;
        });
      }
      URL.revokeObjectURL(url);
      resolve(frames);
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve([]);
    };
  });
}

export default function OutfitCheckCard({
  apiUrl,
  isDemoMode,
  airTempC,
  apparentTempC,
  mode,
  departureTime,
  language,
  onOutfitChange,
}: OutfitCheckCardProps) {
  const [tab, setTab] = useState<InputTab>("photos");
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoWarning, setVideoWarning] = useState<string | null>(null);
  const [previewFrames, setPreviewFrames] = useState<string[]>([]);
  const [visionStatus, setVisionStatus] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [recordingLive, setRecordingLive] = useState<boolean>(false);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [transcript, setTranscript] = useState<string>("");
  const [listening, setListening] = useState<boolean>(false);
  const [garments, setGarments] = useState<string[]>(["cotton_hoodie"]);
  const [chips, setChips] = useState<string[]>([]);
  const [newGarment, setNewGarment] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<OutfitCheckResponse>(() =>
    evaluateOutfitLocal(["cotton_hoodie"], [], apparentTempC, mode, language)
  );

  const runOutfitCheck = useCallback(
    async (payload: {
      input_type: "video" | "photos" | "voice" | "chips_only";
      media_base64?: string[];
      transcript?: string;
      confirmed_garments: string[];
      confirmed_chips: string[];
    }) => {
      if (!apiUrl || isDemoMode) {
        const localRes = evaluateOutfitLocal(
          payload.confirmed_garments,
          payload.confirmed_chips,
          apparentTempC,
          mode,
          language
        );
        setResult(localRes);
        onOutfitChange?.(localRes);
        return;
      }

      setLoading(true);
      try {
        const res = await fetch(`${apiUrl}/outfit-check`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            apparent_temp_c: apparentTempC,
            departure_time: departureTime,
            language,
            ...payload,
          }),
        });
        if (!res.ok) throw new Error("Outfit API error");
        const data: OutfitCheckResponse = await res.json();
        setResult(data);
        onOutfitChange?.(data);
        if (data.used_fallback && payload.media_base64 && payload.media_base64.length > 0) {
          setGarments([]);
        } else if (data.detected_garments.length > 0) {
          setGarments(data.detected_garments);
        }
        if (payload.media_base64 && payload.media_base64.length > 0) {
          setVisionStatus(
            data.used_fallback
              ? `Couldn't analyze photo — tap what you're wearing${data.fallback_reason ? ` (${data.fallback_reason})` : ""}`
              : `Analyzed ${payload.media_base64.length} frame(s) via Bedrock Nova Lite`
          );
        }
      } catch {
        const fallbackRes = evaluateOutfitLocal(
          payload.confirmed_garments,
          payload.confirmed_chips,
          apparentTempC,
          mode,
          language
        );
        setResult(fallbackRes);
        onOutfitChange?.(fallbackRes);
      } finally {
        setLoading(false);
      }
    },
    [apiUrl, apparentTempC, departureTime, isDemoMode, language, mode, onOutfitChange]
  );

  const stopLiveCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
    setRecordingLive(false);
  };

  const openLiveCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 896 }, height: { ideal: 896 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          liveVideoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setVisionStatus("Camera permission denied — use file upload below");
    }
  };

  const snapLivePhoto = async () => {
    const video = liveVideoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    const maxDim = 896;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth || 640, video.videoHeight || 480));
    canvas.width = Math.round((video.videoWidth || 640) * scale);
    canvas.height = Math.round((video.videoHeight || 480) * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const b64 = canvas.toDataURL("image/jpeg", 0.78).split(",")[1] || "";
    stopLiveCamera();
    if (!b64) return;
    setPreviewFrames([b64]);
    await runOutfitCheck({
      input_type: "photos",
      media_base64: [b64],
      confirmed_garments: garments,
      confirmed_chips: chips,
    });
  };

  const recordLive4sClip = async () => {
    const video = liveVideoRef.current;
    if (!video) return;
    setRecordingLive(true);
    const frames: string[] = [];
    const captureFrame = () => {
      const canvas = document.createElement("canvas");
      const maxDim = 896;
      const scale = Math.min(1, maxDim / Math.max(video.videoWidth || 640, video.videoHeight || 480));
      canvas.width = Math.round((video.videoWidth || 640) * scale);
      canvas.height = Math.round((video.videoHeight || 480) * scale);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const b64 = canvas.toDataURL("image/jpeg", 0.78).split(",")[1];
        if (b64) frames.push(b64);
      }
    };
    captureFrame();
    setTimeout(captureFrame, 1500);
    setTimeout(async () => {
      captureFrame();
      stopLiveCamera();
      setPreviewFrames(frames);
      await runOutfitCheck({
        input_type: "photos",
        media_base64: frames,
        confirmed_garments: garments,
        confirmed_chips: chips,
      });
    }, 3000);
  };

  const handleVideoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setVideoWarning("Video is over 20 MB — extracting 3 keyframes locally.");
    } else {
      setVideoWarning(null);
    }
    setVideoPreviewUrl(URL.createObjectURL(file));
    const frames = await extractVideoKeyframes(file);
    setPreviewFrames(frames);
    await runOutfitCheck({
      input_type: "photos",
      media_base64: frames,
      confirmed_garments: garments,
      confirmed_chips: chips,
    });
  };

  const handlePhotosChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 2);
    if (files.length === 0) return;
    const compressed = await Promise.all(files.map(compressImageToBase64));
    setPreviewFrames(compressed);
    await runOutfitCheck({
      input_type: "photos",
      media_base64: compressed,
      confirmed_garments: garments,
      confirmed_chips: chips,
    });
  };

  const handleVoiceMic = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setTranscript((t) => (t ? `${t}, windbreaker` : "cotton hoodie and windbreaker"));
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    rec.lang = language === "hi" ? "hi-IN" : language === "bn" ? "bn-IN" : "en-IN";
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const spoken = ev.results[0]?.[0]?.transcript || "";
      const combined = transcript ? `${transcript}, ${spoken}` : spoken;
      setTranscript(combined);

      const lower = spoken.toLowerCase();
      const extra: string[] = [];
      if (lower.includes("sweater") || lower.includes("woolen") || spoken.includes("स्वेटर") || spoken.includes("সোয়েটার")) extra.push("sweater");
      if (lower.includes("hoodie") || spoken.includes("हुडी") || spoken.includes("হুডি")) extra.push("cotton_hoodie");
      if (lower.includes("windbreaker") || lower.includes("windcheater") || spoken.includes("विंडचीटर") || spoken.includes("উইন্ডচিটার")) extra.push("windbreaker");
      if (lower.includes("puffer") || spoken.includes("पफर")) extra.push("puffer_jacket");
      if (lower.includes("jacket") || spoken.includes("जैकेट") || spoken.includes("জ্যাকেট")) extra.push("denim_jacket");
      if (lower.includes("thermal") || spoken.includes("थर्मल") || spoken.includes("থার্মাল")) extra.push("thermal_inner");
      if (lower.includes("glove") || spoken.includes("दस्ताने") || spoken.includes("গ্লাভস")) extra.push("gloves");
      if (lower.includes("scarf") || lower.includes("muffler") || spoken.includes("मफलर") || spoken.includes("মাফলার")) extra.push("muffler_scarf");
      if (lower.includes("shawl") || spoken.includes("शॉल") || spoken.includes("শাল")) extra.push("shawl");

      const mergedGarments = Array.from(new Set([...garments, ...extra]));
      setGarments(mergedGarments);
      runOutfitCheck({
        input_type: "voice",
        transcript: combined,
        confirmed_garments: mergedGarments,
        confirmed_chips: chips,
      });
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const toggleChip = (chipId: string) => {
    const next = chips.includes(chipId) ? chips.filter((c) => c !== chipId) : [...chips, chipId];
    setChips(next);
    runOutfitCheck({
      input_type: "chips_only",
      confirmed_garments: garments,
      confirmed_chips: next,
    });
  };

  const removeGarment = (g: string) => {
    const next = garments.filter((item) => item !== g);
    setGarments(next);
    runOutfitCheck({
      input_type: "chips_only",
      confirmed_garments: next,
      confirmed_chips: chips,
    });
  };

  const addGarment = () => {
    const cleaned = newGarment.trim().toLowerCase().replace(/\s+/g, "_");
    if (!cleaned || garments.includes(cleaned)) return;
    const next = [...garments, cleaned];
    setGarments(next);
    setNewGarment("");
    runOutfitCheck({
      input_type: "chips_only",
      confirmed_garments: next,
      confirmed_chips: chips,
    });
  };

  const handleFixOutfit = () => {
    const additions: string[] = [];
    if (result.missing_protection.includes("wind_block") && !chips.includes("windbreaker")) {
      additions.push("windbreaker");
    }
    if (result.missing_protection.includes("neck") && !chips.includes("muffler_scarf")) {
      additions.push("muffler_scarf");
    }
    if (additions.length === 0 || result.warmth_score < result.required_score) {
      if (!chips.includes("thermal_inner")) additions.push("thermal_inner");
      if (!chips.includes("windbreaker") && !additions.includes("windbreaker")) {
        additions.push("windbreaker");
      }
    }
    const nextChips = Array.from(new Set([...chips, ...additions]));
    setChips(nextChips);
    runOutfitCheck({
      input_type: "chips_only",
      confirmed_garments: garments,
      confirmed_chips: nextChips,
    });
  };
  const handleLoadDemoOutfit = () => {
    const demoGarments = ["cotton_hoodie", "windbreaker"];
    const demoChips = ["thermal_inner", "muffler_scarf"];
    setGarments(demoGarments);
    setChips(demoChips);
    setResult(evaluateOutfitLocal(demoGarments, demoChips, apparentTempC, mode, language));
  };

  const badge = VERDICT_BADGE[result.verdict];
  const t = UI_TEXT[language];

  return (
    <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-3.5 text-slate-900">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shirt className="h-4 w-4 text-blue-600" />
          <h3 className="text-sm font-bold text-slate-800">{t.outfitTitle}</h3>
        </div>
        <button
          type="button"
          onClick={handleLoadDemoOutfit}
          className="inline-flex items-center gap-1 rounded-full bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 text-[11px] font-medium text-blue-700"
        >
          <Sparkles className="h-3 w-3" />
          {t.loadDemoOutfit}
        </button>
      </div>

      {/* 3 Input Tabs (Photo-first) */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 border border-slate-200">
        {(
          [
            { id: "photos", label: t.photoTab, Icon: Camera },
            { id: "video", label: t.videoTab, Icon: Video },
            { id: "voice", label: t.voiceTab, Icon: Mic },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-semibold transition ${
              tab === id ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* In-App Live Camera Capture */}
      {(tab === "photos" || tab === "video") && (
        <div className="space-y-2">
          {!cameraOpen ? (
            <button
              type="button"
              onClick={openLiveCamera}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 py-2.5 text-xs font-semibold text-white shadow-sm"
            >
              <Camera className="h-4 w-4" />
              Open Live Camera (Snap Photo or 3s Clip)
            </button>
          ) : (
            <div className="rounded-xl border border-blue-200 bg-slate-950 p-2 space-y-2">
              <video ref={liveVideoRef} playsInline muted className="w-full max-h-52 rounded-lg object-cover" />
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={snapLivePhoto}
                  disabled={recordingLive}
                  className="rounded-lg bg-blue-600 hover:bg-blue-700 py-2 text-xs font-semibold text-white"
                >
                  Snap Photo
                </button>
                <button
                  type="button"
                  onClick={recordLive4sClip}
                  disabled={recordingLive}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-700 py-2 text-xs font-semibold text-white"
                >
                  {recordingLive ? "Recording..." : "3s Live Clip"}
                </button>
                <button
                  type="button"
                  onClick={stopLiveCamera}
                  className="rounded-lg bg-slate-700 hover:bg-slate-600 py-2 text-xs font-semibold text-white"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab Content */}
      {tab === "video" && (
        <div className="space-y-2">
          <label className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-center text-xs text-slate-600 hover:border-blue-500">
            <input
              type="file"
              accept="video/*"
              capture="user"
              onChange={handleVideoChange}
              className="hidden"
            />
            Tap to record or upload 3–5s outfit clip
          </label>
          {videoWarning && <p className="text-[11px] text-amber-700">{videoWarning}</p>}
          {videoPreviewUrl && (
            <video src={videoPreviewUrl} controls className="w-full max-h-40 rounded-xl bg-black" />
          )}
        </div>
      )}

      {tab === "photos" && (
        <label className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-center text-xs text-slate-600 hover:border-blue-500">
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={handlePhotosChange}
            className="hidden"
          />
          Upload front outfit + optional collar close-up (auto-compressed)
        </label>
      )}

      {tab === "voice" && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleVoiceMic}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                listening ? "bg-rose-600 text-white" : "bg-blue-600 text-white"
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              {listening ? t.listening : t.tapMic}
            </button>
            <input
              type="text"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Or type: cotton hoodie and windbreaker"
              className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              runOutfitCheck({
                input_type: "voice",
                transcript,
                confirmed_garments: garments,
                confirmed_chips: chips,
              })
            }
            className="w-full rounded-xl bg-slate-100 hover:bg-slate-200 py-1.5 text-xs font-semibold text-slate-700"
          >
            {t.analyzeVoice}
          </button>
        </div>
      )}

      {/* Uploaded Photo / Extracted Frame Thumbnails + Vision Status */}
      {previewFrames.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex gap-2 overflow-x-auto">
            {previewFrames.map((b64, i) => (
              <img
                key={i}
                src={`data:image/jpeg;base64,${b64}`}
                alt={`Outfit frame ${i + 1}`}
                className="h-16 w-16 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ))}
          </div>
          {visionStatus && (
            <span className="inline-block rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-medium text-blue-700">
              {visionStatus}
            </span>
          )}
        </div>
      )}

      {/* Editable Garment Tags */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-slate-500">{t.detectedGarments}</p>
        <div className="flex flex-wrap gap-1.5">
          {garments.map((g) => (
            <span
              key={g}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-1 text-xs text-slate-800"
            >
              {g.replace(/_/g, " ")}
              <button type="button" onClick={() => removeGarment(g)} aria-label={`Remove ${g}`}>
                <X className="h-3 w-3 text-slate-400 hover:text-rose-600" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-1.5 pt-1">
          <input
            type="text"
            value={newGarment}
            onChange={(e) => setNewGarment(e.target.value)}
            placeholder={t.addItemPlaceholder}
            className="w-full rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={addGarment}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.addBtn}
          </button>
        </div>
      </div>

      {/* 1-Tap Hidden-Layer Chips */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-slate-500">{t.hiddenLayers}</p>
        <div className="flex flex-wrap gap-1.5">
          {HIDDEN_LAYER_CHIPS.map((c) => {
            const active = chips.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleChip(c.id)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium border transition ${
                  active
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Calibrated Verdict Display */}
      <div className={`rounded-xl border p-3 space-y-1 ${badge.cls}`}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wide">
            {loading ? "Checking..." : badge.label}
          </span>
          <span className="text-xs font-mono">
            Warmth {result.warmth_score} / Req {result.required_score} ({Math.round(apparentTempC)}°C)
          </span>
        </div>
        <p className="text-[11px] opacity-80">
          Air temp {airTempC.toFixed(1)}°C → feels like ~{Math.round(apparentTempC)}°C ({mode} at{" "}
          {mode === "bike" ? "35" : mode === "bus" ? "25" : "5"} km/h)
        </p>
        <p className="text-xs opacity-90">{result.recommendation}</p>
        {result.verdict === "insufficient" && (
          <button
            type="button"
            onClick={handleFixOutfit}
            className="mt-1 inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white transition"
          >
            <Sparkles className="h-3 w-3" />
            Fix My Outfit (+Recommended Layers)
          </button>
        )}
        <p className="text-[10px] opacity-70">{result.disclaimer}</p>
      </div>
    </section>
  );
}
