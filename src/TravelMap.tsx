import { road, along } from "./roads";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Minus,
  LocateFixed,
  Maximize2,
  Minimize2,
  Map as MapIcon,
  Globe2,
  Navigation2,

} from "lucide-react";
import { paint, project, home, terrain, boundaries } from "./cartography";
import { type Trip, type Stop, frameOffsets, refs, legFraction, distance, flag } from "./data";
import { vehicle } from "./vehicle";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as GLMap, Marker } from "maplibre-gl";

function legPoint(a: Stop, b: Stop, t: number): [number, number] {
  const path = road(a,b);
  if (path) return along(path,t);
  const delta = ((b.lon - a.lon + 540) % 360) - 180;
  const lift = b.mode === "avión" ? Math.min(16, Math.abs(delta) * 0.1) : 0;
  return [a.lon + delta * t, Math.max(-85, Math.min(85, a.lat + (b.lat - a.lat) * t + Math.sin(Math.PI * t) * lift))];
}

function followZoom(a: Stop, b: Stop, t: number) {
  const km = distance(a, b);
  const travelZoom = Math.max(1.25, Math.min(8.5, Math.log2(18000 / Math.max(20, km))));
  // Keep a close view at departure and arrival, widening progressively during long legs.
  const spread = Math.sin(Math.PI * t) ** 0.7;
  return 8.5 + (travelZoom - 8.5) * spread;
}
function curvedRoute(stops: Trip["stops"]) {
  const features = [];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i];
    const coords = road(a,b)?.points ?? Array.from({ length: 65 }, (_, n) => legPoint(a, b, n / 64));
    features.push({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: coords } });
  }
  return { type: "FeatureCollection" as const, features };
}
type Props = {
  trip: Trip;
  time: number;
  overview: boolean;
  playing: boolean;
  select: (i: number) => void;
  all?: boolean;
  capture?: (map: GLMap, marker: Marker) => void;
};
export default function TravelMap({
  trip,
  time,
  overview,
  playing,
  select,
  all = false,
  capture,
}: Props) {
  const box = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    glBox = useRef<HTMLDivElement>(null),
    gl = useRef<GLMap | null>(null);
  useEffect(() => {
    function refresh() {
      const source = gl.current?.getSource("route") as import("maplibre-gl").GeoJSONSource | undefined;
      source?.setData(curvedRoute(trip.stops));
      bump(v=>v+1);
    }
    window.addEventListener("atlas-roads",refresh);
    return () => window.removeEventListener("atlas-roads",refresh);
  },[trip]);
  const [inspected, inspect] = useState("");
  const traveller = useRef<Marker | null>(null);
  const markerMode = useRef("");
  const lastFollow = useRef(0);
  const previousTime = useRef<number | null>(null);
  const pulseQueue = useRef<number[]>([]),
    pulseRunning = useRef(false),
    pulseVersion = useRef(0),
    lastPlaybackIndex = useRef(0),
    wasPlaying = useRef(false);
  const [size, setSize] = useState([800, 420]),
    [camera, setCamera] = useState(home),
    [globe, setGlobe] = useState(true),
    [full, setFull] = useState(false),
    [ready, bump] = useState(0),
    [err, setErr] = useState("");
  function pick(i: number) {
    if (all) inspect(trip.stops[i].country);
    else select(i);
  }
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const start = frameOffsets(trip.stops),
    idx = Math.max(
      0,
      start.findLastIndex((x) => x <= time),
    ),
    active = trip.stops[idx];
  useEffect(() => {
    const obs = new ResizeObserver(([entry]) =>
      setSize([entry.contentRect.width, entry.contentRect.height]),
    );
    obs.observe(box.current!);
    terrain.decode().then(() => bump((v) => v + 1));
    boundaries.then(() => bump((v) => v + 1));
    return () => obs.disconnect();
  }, []);
  function fitRoute() {
    if (!trip.stops.length) return home;
    const xs = trip.stops.map((s) => s.lon),
      ys = trip.stops.map((s) => s.lat);
    const west = Math.min(...xs),
      east = Math.max(...xs),
      north = Math.max(...ys),
      south = Math.min(...ys);
    return {
      x: (west + east) / 2,
      y: (north + south) / 2,
      z: Math.min(
        10,
        Math.max(
          0.5,
          Math.min(
            196 / Math.max(1, east - west),
            91 / Math.max(1, north - south),
          ),
        ),
      ),
    };
  }
  useEffect(() => {
    if (overview) setCamera(fitRoute());
  }, [trip.id, overview]);
  const routeCamera = fitRoute();
  function tweenCamera(target: typeof home, duration: number, version: number) {
    const from = cameraRef.current,
      startAt = performance.now();
    return new Promise<void>((resolve) => {
      const draw = (now: number) => {
        if (version !== pulseVersion.current) {
          resolve();
          return;
        }
        const linear = Math.min(1, (now - startAt) / duration);
        const ease = linear * linear * (3 - 2 * linear);
        const next = {
          x: from.x + (target.x - from.x) * ease,
          y: from.y + (target.y - from.y) * ease,
          z: from.z + (target.z - from.z) * ease,
        };
        cameraRef.current = next;
        setCamera(next);
        if (linear < 1) requestAnimationFrame(draw);
        else resolve();
      };
      requestAnimationFrame(draw);
    });
  }
  useEffect(
    () => () => {
      pulseVersion.current++;
      pulseQueue.current = [];
      pulseRunning.current = false;
      wasPlaying.current = false;
    },
    [trip.id],
  );
  useEffect(() => {
    if (globe || !active || overview || !playing) {
      lastPlaybackIndex.current = idx;
      wasPlaying.current = false;
      return;
    }
    if (!wasPlaying.current) {
      pulseQueue.current.push(idx);
      wasPlaying.current = true;
    } else if (idx > lastPlaybackIndex.current) {
      for (let city = lastPlaybackIndex.current + 1; city <= idx; city++)
        pulseQueue.current.push(city);
    } else if (idx < lastPlaybackIndex.current) {
      pulseQueue.current.push(idx);
    }
    lastPlaybackIndex.current = idx;
    if (pulseRunning.current) return;
    const version = pulseVersion.current;
    pulseRunning.current = true;
    async function animateArrivals() {
      try {
        while (pulseQueue.current.length && version === pulseVersion.current) {
          const arrival = trip.stops[pulseQueue.current.shift()!];
          const close = {
            x: arrival.lon,
            y: arrival.lat,
            z: Math.min(9, Math.max(routeCamera.z * 3.4, 4.5)),
          };
          await tweenCamera(close, 320, version);
          if (version !== pulseVersion.current) break;
          await tweenCamera(routeCamera, 460, version);
        }
      } finally {
        if (version === pulseVersion.current) pulseRunning.current = false;
      }
    }
    void animateArrivals();
  }, [idx, playing, overview, globe, trip.id]);
  useEffect(() => {
    const el = canvas.current;
    if (!el || globe) return;
    const d = Math.min(devicePixelRatio, 2),
      [w, h] = size;
    if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) {
      el.width = Math.round(w * d);
      el.height = Math.round(h * d);
    }
    const ctx = el.getContext("2d")!;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    paint(ctx, w, h, trip, time, camera, overview, all);
  }, [size, camera, trip, time, overview, ready, all, globe]);
  useEffect(() => {
    if (!globe || !glBox.current) return;
    let live = true;
    let map: GLMap | undefined;
    (async () => {
      try {
        const ml = await import("maplibre-gl");
        if (!live) return;
        ml.setWorkerUrl(workerUrl);
        map = new ml.Map({
          container: glBox.current!,
          canvasContextAttributes: { preserveDrawingBuffer: Boolean(capture) },
          attributionControl: { compact: true },
          center: [active?.lon ?? 20, active?.lat ?? 15],
          zoom: 1.2,
          pitch: 22,
          style: {
            version: 8,
            sources: {
              imagery: {
                type: "raster",
                tiles: [
                  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                ],
                tileSize: 256,
                attribution: "Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community",
                maxzoom: 19,
              },
              world: { type: "geojson", data: "/world.json" },
              route: {
                type: "geojson",
                data: {
                  ...curvedRoute(trip.stops),
                },
              },
              points: {
                type: "geojson",
                data: {
                  type: "FeatureCollection",
                  features: trip.stops.map((p, i) => ({
                    type: "Feature",
                    properties: { i },
                    geometry: { type: "Point", coordinates: [p.lon, p.lat] },
                  })),
                },
              },
            },
            layers: [
              {
                id: "ocean",
                type: "background",
                paint: { "background-color": "#05090d" },
              },
              {
                id: "satellite",
                type: "raster",
                source: "imagery",
                paint: { "raster-saturation": -0.12, "raster-contrast": 0.08, "raster-brightness-max": 0.83, "raster-brightness-min": 0.08 },
              },
              {
                id: "land",
                type: "fill",
                source: "world",
                paint: {
                  "fill-color": "rgba(27, 170, 148, 0.24)",
                  "fill-opacity": 0.28,
                  "fill-outline-color": "rgba(236, 245, 247, 0.68)",
                },
              },
              {
                id: "route",
                type: "line",
                source: "route",
                paint: {
                  "line-color": "#24a9ff",
                  "line-width": 2.8,
                  "line-blur": 0.25,
                  "line-opacity": 0.95,
                },
              },
              {
                id: "points",
                type: "circle",
                source: "points",
                paint: { "circle-radius": 3.4, "circle-color": "#f4fbff", "circle-stroke-width": 1.2, "circle-stroke-color": "#168ee8" },
              },
            ],
          },
        });
        gl.current = map;
        map.on("zoom", () => {
          if (live) setCamera((current) => ({ ...current, z: map!.getZoom() }));
        });
        map.on("load", () => {
          map!.setProjection({ type: "globe" });
          setCamera((current) => ({ ...current, z: map!.getZoom() }));
          const el = document.createElement("div");
          el.className = "cinematic-marker";
          traveller.current = new ml.Marker({ element: el, anchor: "center" });
          markerMode.current = "";
          if (all) map!.setLayoutProperty("route", "visibility", "none");
          bump((v) => v + 1);
        });
        map.on("click", "points", (e) => {
          if (e.features?.[0]) pick(e.features[0].properties.i);
        });
      } catch {
        if (live) {
          setErr("WebGL no está disponible en este dispositivo.");
          setGlobe(false);
        }
      }
    })();
    return () => {
      live = false;
      traveller.current?.remove();
      traveller.current = null;
      map?.remove();
      gl.current = null;
    };
  }, [globe, trip]);
  useEffect(() => {
    const map = gl.current;
    if (!map?.getLayer("land")) return;
    const ids = trip.stops
      .slice(0, all ? undefined : idx + 1)
      .map((p) => refs[p.country]?.[4])
      .filter(Boolean);
    map.setPaintProperty("land", "fill-color", [
      "case",
      ["in", ["to-string", ["id"]], ["literal", ids]],
      "rgba(24, 172, 147, 0.48)",
      "rgba(0, 0, 0, 0)",
    ]);
  }, [idx, ready, all, trip]);
  useEffect(() => {
    const map = gl.current, marker = traveller.current;
    if (!map || !marker || !active) return;
    if (overview || all) {
      marker.remove();
      previousTime.current = null;
      lastFollow.current = 0;
      return;
    }
    const next = trip.stops[idx + 1] || active;
    const t = legFraction(trip.stops, start, idx, time);
    const moving = next !== active && t > 0;
    const position = legPoint(active, next, t);
    const mode = moving ? next.mode : "destination";
    const ahead = legPoint(active, next, Math.min(1, t + 0.005));
    const a = map.project(position), b = map.project(ahead);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const key = moving ? mode + Math.round(angle * 40) : `${idx}:${active.city}:${active.country}`;
    if (markerMode.current !== key) {
      const element = marker.getElement();
      element.replaceChildren();
      if (moving) {
        element.append(vehicle(next.mode, angle));
        element.title = next.transportDetail || next.mode;
        element.dataset.transport = next.mode;
      } else {
        const label = document.createElement("div");
        label.className = "cinematic-arrival";
        const name = document.createElement("strong");
        name.textContent = `${flag(active.country)} ${active.city || active.country}`;
        const country = document.createElement("small");
        country.textContent = active.country;
        label.append(name, country);
        element.append(label);
        element.title = active.city || active.country;
        element.dataset.transport = "destino";
      }
      markerMode.current = key;
    }
    marker.setLngLat(position);
    if (!marker.getElement().isConnected) marker.addTo(map);
    const changedTime = previousTime.current !== time;
    previousTime.current = time;
    if (capture) {
      const zoom = followZoom(active, next, t);
      map.jumpTo({ center: position, zoom, pitch: 18 + 24 * Math.min(1, zoom / 8.5) });
      map.once("render", () => capture(map, marker));
      map.triggerRepaint();
      return;
    }
    if (playing) {
      const now = performance.now();
      const elapsed = lastFollow.current ? Math.min(100, now - lastFollow.current) : 16;
      lastFollow.current = now;
      const blend = 1 - Math.exp(-elapsed / 155);
      const current = map.getCenter();
      const delta = ((position[0] - current.lng + 540) % 360) - 180;
      const targetZoom = followZoom(active, next, t);
      map.jumpTo({
        center: moving ? position : [current.lng + delta * blend, current.lat + (position[1] - current.lat) * blend],
        zoom: map.getZoom() + (targetZoom - map.getZoom()) * blend,
        pitch: map.getPitch() + ((18 + 24 * targetZoom / 8.5) - map.getPitch()) * blend,
      });
    } else {
      // Pause holds the current camera; manual timeline changes focus the selected stop.
      if (!lastFollow.current && changedTime) {
        map.jumpTo({ center: position, zoom: followZoom(active, next, t), pitch: 35 });
      }
      lastFollow.current = 0;
    }
  }, [time, idx, ready, overview, playing, active, all, trip, capture]);
  const drag = useRef<{
    x: number;
    y: number;
    c: typeof home;
    moved: boolean;
  } | null>(null);
  const zoom = (amount: number) =>
    globe
      ? gl.current?.zoomTo((gl.current.getZoom() || 0) + amount)
      : setCamera((c) => ({
          ...c,
          z: Math.min(14, Math.max(0.5, c.z * 2 ** amount)),
        }));
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const onwheel = (ev: WheelEvent) => {
      ev.preventDefault();
      setCamera((c) => ({
        ...c,
        z: Math.max(0.5, Math.min(14, c.z * Math.exp(-ev.deltaY * 0.0015))),
      }));
    };
    el.addEventListener("wheel", onwheel, { passive: false });
    return () => el.removeEventListener("wheel", onwheel);
  }, [globe]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div
      ref={box}
      className={"map-stage " + (full ? "map-full" : "")}
      data-camera-zoom={camera.z.toFixed(2)}
    >
      <canvas
        ref={canvas}
        style={{ display: globe ? "none" : "block" }}
        aria-label="Mapa interactivo del recorrido"
        onPointerDown={(e) => {
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            c: camera,
            moved: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y;
          if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
          const { scale } = project(size[0], size[1], d.c);
          if (d.moved)
            setCamera({
              ...d.c,
              x: Math.max(-180, Math.min(180, d.c.x - dx / scale)),
              y: Math.max(-80, Math.min(80, d.c.y + dy / scale)),
            });
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={(e) => {
          if (drag.current && !drag.current.moved) {
            const rect = e.currentTarget.getBoundingClientRect(),
              { point } = project(size[0], size[1], camera);
            const near = trip.stops
              .map((p, i) => {
                const [x, y] = point(p.lon, p.lat);
                return {
                  i,
                  d: Math.hypot(
                    x - e.clientX + rect.left,
                    y - e.clientY + rect.top,
                  ),
                };
              })
              .sort((a, b) => a.d - b.d)[0];
            if (near?.d < 13) pick(near.i);
          }
          drag.current = null;
        }}
      />
      {globe && <div className="gl-map" ref={glBox} />}
      {globe && trip.stops.some((b,i)=>i>0 && road(trip.stops[i-1],b)) && <small className="road-credit">© OpenStreetMap · OSRM</small>}
      <div className="map-badge">
        <i /> MAPA DE RUTA
      </div>
      <div className="map-switch">
        <button
          className={!globe ? "selected" : ""}
          onClick={() => setGlobe(false)}
        >
          <MapIcon />
          2D
        </button>
        <button
          className={globe ? "selected" : ""}
          onClick={() => {
            setErr("");
            setGlobe(true);
          }}
        >
          <Globe2 />
          3D
        </button>
      </div>
      <div className="map-tools">
        <button title="Acercar" onClick={() => zoom(0.45)}>
          <Plus />
        </button>
        <button title="Alejar" onClick={() => zoom(-0.45)}>
          <Minus />
        </button>
        <button
          title="Centrar recorrido"
          onClick={() => {
            const fit = fitRoute();
            setCamera(fit);
            gl.current?.easeTo({
              center: [fit.x, fit.y],
              zoom: Math.log2(fit.z) + 1,
            });
          }}
        >
          <LocateFixed />
        </button>
        <button
          title={full ? "Salir de pantalla completa" : "Pantalla completa"}
          onClick={() => setFull(!full)}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div className="map-legend">
        <span>
          <i />
          Origen
        </span>
        <span>
          <i />
          Destino final
        </span>
        <span>
          <b />
          Recorrido
        </span>
      </div>
      <div className="north">
        N<Navigation2 size={16} />
      </div>
      {inspected && (
        <button className="map-error" onClick={() => inspect("")}>
          {inspected} ×
        </button>
      )}
      {err && (
        <button className="map-error" onClick={() => setErr("")}>
          {err} ×
        </button>
      )}
    </div>
  );
}
