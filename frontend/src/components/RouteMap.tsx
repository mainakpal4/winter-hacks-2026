"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import type { SegmentRisk } from "@/types/sardigo";

interface RouteMapProps {
  segments: SegmentRisk[];
}

const COLOR_HEX: Record<SegmentRisk["color"], string> = {
  green: "#22c55e",
  amber: "#f59e0b",
  red: "#ef4444",
};

export default function RouteMap({ segments }: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.567, 88.39],
      zoom: 12,
      zoomControl: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    mapRef.current = map;
    layerGroupRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (segments.length === 0) return;

    const bounds = L.latLngBounds([]);
    segments.forEach((seg) => {
      const line = L.polyline([seg.start, seg.end], {
        color: COLOR_HEX[seg.color],
        weight: 6,
        opacity: 0.9,
      });
      line.bindTooltip(
        `Seg ${seg.index + 1}: ${seg.score}/100 (${seg.band}) • Vis ${seg.visibility_m}m • AQI ${seg.us_aqi}`,
        { sticky: true }
      );
      line.addTo(group);
      bounds.extend(seg.start);
      bounds.extend(seg.end);
    });

    if (bounds.isValid()) {
      const startPt = segments[0].start;
      const endPt = segments[segments.length - 1].end;
      L.circleMarker(startPt, {
        radius: 7,
        color: "#1d4ed8",
        fillColor: "#3b82f6",
        fillOpacity: 1,
        weight: 2,
      })
        .bindTooltip("Start")
        .addTo(group);
      L.circleMarker(endPt, {
        radius: 7,
        color: "#991b1b",
        fillColor: "#ef4444",
        fillOpacity: 1,
        weight: 2,
      })
        .bindTooltip("Destination")
        .addTo(group);
      map.fitBounds(bounds, { padding: [24, 24] });
    }
  }, [segments]);

  return (
    <div
      ref={containerRef}
      className="h-56 w-full rounded-2xl overflow-hidden border border-slate-700/80 z-0"
    />
  );
}
