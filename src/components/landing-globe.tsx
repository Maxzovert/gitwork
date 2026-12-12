"use client";

import { useEffect, useState } from "react";
import { World, type GlobeConfig } from "@/components/ui/globe";

/** Ink, signal, arc, and link — the same tokens as the rest of the landing page. */
const globeConfig: GlobeConfig = {
  pointSize: 2,
  globeColor: "#2c2926",
  showAtmosphere: true,
  atmosphereColor: "#f37338",
  atmosphereAltitude: 0.16,
  emissive: "#9a3a0a",
  emissiveIntensity: 0.06,
  shininess: 0.8,
  polygonColor: "rgba(252,251,250,0.88)",
  ambientLight: "#fcfbfa",
  ambientIntensity: 1.15,
  directionalLeftLight: "#f3f0ee",
  directionalTopLight: "#f37338",
  pointLight: "#cf4500",
  pointLightIntensity: 0.35,
  arcTime: 1800,
  arcLength: 0.9,
  rings: 1,
  maxRings: 3,
  autoRotate: true,
  autoRotateSpeed: 0.5,
  fogColor: "#141413",
};

const routes = [
  {
    order: 1,
    startLat: 37.77,
    startLng: -122.42,
    endLat: 51.51,
    endLng: -0.13,
    arcAlt: 0.35,
    color: "#cf4500",
  },
  {
    order: 2,
    startLat: 40.71,
    startLng: -74.01,
    endLat: 52.52,
    endLng: 13.4,
    arcAlt: 0.28,
    color: "#f37338",
  },
  {
    order: 3,
    startLat: 51.51,
    startLng: -0.13,
    endLat: 12.97,
    endLng: 77.59,
    arcAlt: 0.32,
    color: "#3860be",
  },
  {
    order: 4,
    startLat: 12.97,
    startLng: 77.59,
    endLat: 1.35,
    endLng: 103.82,
    arcAlt: 0.18,
    color: "#cf4500",
  },
  {
    order: 5,
    startLat: 1.35,
    startLng: 103.82,
    endLat: 35.68,
    endLng: 139.65,
    arcAlt: 0.16,
    color: "#f37338",
  },
  {
    order: 6,
    startLat: 35.68,
    startLng: 139.65,
    endLat: -33.87,
    endLng: 151.21,
    arcAlt: 0.22,
    color: "#3860be",
  },
  {
    order: 7,
    startLat: -23.56,
    startLng: -46.64,
    endLat: 40.71,
    endLng: -74.01,
    arcAlt: 0.3,
    color: "#cf4500",
  },
  {
    order: 8,
    startLat: 6.52,
    startLng: 3.38,
    endLat: 51.51,
    endLng: -0.13,
    arcAlt: 0.24,
    color: "#f37338",
  },
  {
    order: 9,
    startLat: 52.52,
    startLng: 13.4,
    endLat: -1.29,
    endLng: 36.82,
    arcAlt: 0.3,
    color: "#3860be",
  },
  {
    order: 10,
    startLat: -33.87,
    startLng: 151.21,
    endLat: 12.97,
    endLng: 77.59,
    arcAlt: 0.34,
    color: "#f37338",
  },
];

export default function LandingGlobe() {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduceMotion(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  return (
    <World
      className="h-full w-full"
      globeConfig={{
        ...globeConfig,
        autoRotate: !reduceMotion,
      }}
      data={routes}
    />
  );
}
