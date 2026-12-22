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
import { type Trip, frameOffsets, refs, legFraction } from "./data";
import type { Map as GLMap } from "maplibre-gl";
type Props = {
  trip: Trip;
  time: number;
  overview: boolean;
  playing: boolean;
  select: (i: number) => void;
  all?: boolean;
};
export default function TravelMap({
  trip,
  time,
  overview,
  playing,
  select,
  all = false,
}: Props) {
  const box = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    glBox = useRef<HTMLDivElement>(null),
    gl = useRef<GLMap | null>(null);
  const [inspected, inspect] = useState("");
  const pulseQueue = useRef<number[]>([]),
    pulseRunning = useRef(false),
    pulseVersion = useRef(0),
    lastPlaybackIndex = useRef(0),
    wasPlaying = useRef(false);
  const [size, setSize] = useState([800, 420]),
    [camera, setCamera] = useState(home),
    [globe, setGlobe] = useState(false),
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
    if (!active || overview || !playing) {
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
          if (globe)
            gl.current?.easeTo({
              center: [close.x, close.y],
              zoom: 5,
              duration: 320,
            });
          await tweenCamera(close, 320, version);
          if (version !== pulseVersion.current) break;
          if (globe)
            gl.current?.easeTo({
              center: [routeCamera.x, routeCamera.y],
              zoom: 1.25,
              duration: 460,
            });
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
          attributionControl: false,
          center: [active?.lon ?? 20, active?.lat ?? 15],
          zoom: 1.2,
          style: {
            version: 8,
            sources: {
              world: { type: "geojson", data: "/world.json" },
              route: {
                type: "geojson",
                data: {
                  type: "Feature",
                  properties: {},
                  geometry: {
                    type: "LineString",
                    coordinates: trip.stops.map((p) => [p.lon, p.lat]),
                  },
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
                paint: { "background-color": "#0d1b29" },
              },
              {
                id: "land",
                type: "fill",
                source: "world",
                paint: {
                  "fill-color": "#354b5a",
                  "fill-outline-color": "#586a76",
                },
              },
              {
                id: "route",
                type: "line",
                source: "route",
                paint: {
                  "line-color": "#56d8c5",
                  "line-width": 2,
                  "line-dasharray": [2, 2],
                },
              },
              {
                id: "points",
                type: "circle",
                source: "points",
                paint: { "circle-radius": 4, "circle-color": "#8beed9" },
              },
            ],
          },
        });
        gl.current = map;
        map.on("load", () => {
          map!.setProjection({ type: "globe" });
          map!.addSource("traveller", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map!.addLayer({
            id: "traveller",
            type: "circle",
            source: "traveller",
            paint: {
              "circle-radius": 7,
              "circle-color": "#8af6dd",
              "circle-stroke-width": 3,
              "circle-stroke-color": "#417e73",
            },
          });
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
      "#29695f",
      "#354b5a",
    ]);
  }, [idx, ready, all, trip]);
  useEffect(() => {
    const map = gl.current,
      source = map?.getSource("traveller") as
        | import("maplibre-gl").GeoJSONSource
        | undefined;
    if (!source || !active) return;
    const next = trip.stops[idx + 1] || active,
      t = overview ? 0 : legFraction(trip.stops, start, idx, time);
    const lon = active.lon + (((next.lon - active.lon + 540) % 360) - 180) * t,
      lat = active.lat + (next.lat - active.lat) * t;
    source.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "Point", coordinates: [lon, lat] },
    });
    if (playing) map?.setCenter([lon, lat]);
  }, [time, idx, ready, overview, playing, active]);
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
