import {
  type Trip,
  frameOffsets,
  totalDays,
  duration,
  endTime,
  legFraction,
  refs,
  km,
  number,
  dateNum,
  distance,
  flag,
} from "./data";
type XY = [number, number];
export type Camera = { x: number; y: number; z: number };
export const home: Camera = { x: 18, y: 12, z: 1 };
export const terrain = new Image();
terrain.src = "/atlas.webp";
export const continents: [string, number, number][] = [
  ["EUROPA", 11, 62],
  ["ASIA", 85, 57],
  ["ÁFRICA", 19, 2],
  ["AMÉRICA DEL SUR", -65, -18],
  ["AMÉRICA DEL NORTE", -104, 48],
  ["OCEANÍA", 134, -25],
];
export function project(w: number, h: number, c: Camera) {
  const scale = Math.min(w / 226, h / 114) * c.z;
  return {
    scale,
    point: (lon: number, lat: number): XY => [
      w * 0.5 + (lon - c.x) * scale,
      h * 0.5 - (lat - c.y) * scale,
    ],
  };
}
function curve(a: XY, b: XY, t: number) {
  const lift = Math.min(78, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.24);
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t - 4 * t * (1 - t) * lift,
  ] as XY;
}
let bounds: import("geojson").FeatureCollection | undefined;
export const boundaries = fetch("/world.json")
  .then((r) => r.json())
  .then((v: import("geojson").FeatureCollection) => (bounds = v));
export function paint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  trip: Trip,
  time: number,
  c: Camera,
  overview: boolean,
  all = false,
) {
  const { point, scale } = project(w, h, c),
    s = trip.stops,
    starts = frameOffsets(s),
    idx = Math.max(
      0,
      starts.findLastIndex((v) => v <= time),
    ),
    progress = legFraction(s, starts, idx, time);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#09111a";
  ctx.fillRect(0, 0, w, h);
  const [left, top] = point(-180, 90);
  if (terrain.complete && terrain.naturalWidth)
    ctx.drawImage(terrain, left, top, 360 * scale, 180 * scale);
  ctx.save();
  ctx.strokeStyle = "rgba(108,148,177,.07)";
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  for (let x = -180; x <= 180; x += 15) {
    const [px] = point(x, 0);
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
  }
  for (let y = -75; y <= 90; y += 15) {
    const [, py] = point(0, y);
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
  }
  ctx.stroke();
  ctx.restore();
  const visited = new Set(
    s
      .slice(0, all ? s.length : idx + 1)
      .map((p) => refs[p.country]?.[4])
      .filter(Boolean),
  );
  if (bounds)
    for (const f of bounds.features) {
      if (!visited.has(String(f.id))) continue;
      const g = f.geometry;
      if (g.type !== "Polygon" && g.type !== "MultiPolygon") continue;
      ctx.beginPath();
      for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates)
        for (const ring of poly) {
          ring.forEach(([x, y], j) => {
            const p = point(x, y);
            if (j === 0) ctx.moveTo(...p);
            else ctx.lineTo(...p);
          });
          ctx.closePath();
        }
      ctx.fillStyle = "rgba(66,216,203,.15)";
      ctx.fill("evenodd");
    }
  ctx.textAlign = "center";
  ctx.font = '600 11px "Segoe UI",sans-serif';
  ctx.fillStyle = "#647584";
  for (const [l, x, y] of continents) {
    ctx.fillText(l.split("").join(" "), ...point(x, y));
  }
  ctx.font = "italic 12px Georgia";
  ctx.fillStyle = "#536677";
  for (const [l, x, y] of [
    ["Océano Atlántico", -30, 11],
    ["Océano Índico", 73, -24],
    ["Océano Pacífico", -122, 0],
  ] as [string, number, number][])
    ctx.fillText(l, ...point(x, y));
  const pts = s.map((p) => point(p.lon, p.lat));
  function line(
    a: XY,
    b: XY,
    t: number,
    color: string,
    width: number,
    dash: number[],
  ) {
    ctx.beginPath();
    ctx.moveTo(...a);
    for (let j = 1; j <= 50; j++) ctx.lineTo(...curve(a, b, (j / 50) * t));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (let i = 1; !all && i < pts.length; i++) {
    const longLeg =
      Math.abs(s[i].lon - s[i - 1].lon) > 45 || i === pts.length - 1;
    const color = longLeg ? "#b590fd" : "#56d9c9";
    ctx.save();
    ctx.globalAlpha = overview ? 0.95 : 0.6;
    ctx.shadowColor = color;
    ctx.shadowBlur = overview ? 5 : 0;
    line(
      pts[i - 1],
      pts[i],
      1,
      color,
      overview ? 1.65 : 1.3,
      overview ? (longLeg ? [5, 3] : []) : [4, 4],
    );
    ctx.restore();
    if (!overview && (i <= idx || i === idx + 1))
      line(pts[i - 1], pts[i], i <= idx ? 1 : progress, "#64f2d9", 2, []);
  }
  if (!overview && pts[idx + 1]) {
    const pos = curve(pts[idx], pts[idx + 1], progress);
    ctx.shadowColor = "#67f8db";
    ctx.shadowBlur = 13;
    ctx.beginPath();
    ctx.arc(...pos, 4, 0, 7);
    ctx.fillStyle = "#aaffed";
    ctx.fill();
    ctx.shadowBlur = 0;
    const glyph = {
      avión: "✈",
      tren: "🚆",
      moto: "🏍",
      coche: "🚗",
      barco: "⛴",
      caminata: "🚶",
      "sin registrar": "",
    }[s[idx + 1].mode];
    if (glyph) {
      ctx.font = "18px sans-serif";
      ctx.fillText(glyph, pos[0], pos[1] - 7);
    }
  }
  const labels: { x: number; y: number; w: number }[] = [];
  const order = [idx, 0, s.length - 1, ...s.map((_, i) => i)].filter(
    (v, i, a) => v >= 0 && v < s.length && a.indexOf(v) === i,
  );
  for (const i of [...order].reverse()) {
    const [x, y] = pts[i],
      col = i === s.length - 1 ? "#bd9afa" : "#59d7c7";
    ctx.fillStyle = col;
    if (i === idx || i === s.length - 1) {
      ctx.beginPath();
      ctx.arc(x, y, i === idx ? 12 : 8, 0, 7);
      ctx.globalAlpha = 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(x, y, i === idx ? 9 : 7, 0, 7);
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = col;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, i === idx ? 4.5 : 2.8, 0, 7);
    ctx.fill();
    ctx.strokeStyle = "#0c2025";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  for (const i of order) {
    const [x, y] = pts[i],
      txt = s[i].city || s[i].country,
      major = i === idx || i === s.length - 1;
    ctx.font = (major ? "600 11px" : "500 10px") + ' "Segoe UI",sans-serif';
    const tw = ctx.measureText(txt).width + 16,
      tx = x + 9,
      ty = y + (i === 1 ? 8 : -11);
    if (
      !major &&
      labels.some(
        (l) =>
          Math.abs(ty - l.y) < 18 && tx < l.x + l.w + 4 && tx + tw > l.x - 4,
      )
    )
      continue;
    labels.push({ x: tx, y: ty, w: tw });
    ctx.fillStyle = major ? "#11252c" : "rgba(10,17,24,.78)";
    ctx.beginPath();
    ctx.roundRect(tx, ty, tw, 19, 4);
    ctx.fill();
    if (major) {
      ctx.strokeStyle = i === s.length - 1 ? "#80659f" : "#39776e";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    ctx.fillStyle = major ? "#e1efee" : "#b5c6cb";
    ctx.textAlign = "left";
    ctx.fillText(txt, tx + 8, ty + 13);
  }
}
export async function makeVideo(
  trip: Trip,
  ratio: string,
  fields: string[],
  update: (n: number) => void,
) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream)
    throw Error("Este navegador no admite la grabación de vídeo.");
  await terrain.decode();
  await boundaries;
  const canvas = document.createElement("canvas"),
    [w, h] =
      ratio === "16:9"
        ? [1280, 720]
        : ratio === "9:16"
          ? [720, 1280]
          : [900, 900];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!,
    stream = canvas.captureStream(30),
    mime = ["video/webm;codecs=vp9", "video/mp4", "video/webm"].find((m) =>
      MediaRecorder.isTypeSupported(m),
    );
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : {}),
    parts: BlobPart[] = [];
  const done = new Promise<Blob>((resolve, reject) => {
    rec.ondataavailable = (e) => parts.push(e.data);
    rec.onstop = () => resolve(new Blob(parts, { type: rec.mimeType }));
    rec.onerror = () => reject(Error("No se pudo grabar el vídeo."));
  });
  const starts = frameOffsets(trip.stops),
    last = endTime(trip.stops),
    days = Math.max(1, totalDays(trip.stops)),
    weights = trip.stops.map((stop) => 1 + (duration(stop) / days) * 5),
    stageStarts = weights.map((_, i) =>
      weights.slice(0, i).reduce((sum, weight) => sum + weight, 0),
    ),
    totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const { createRoot } = await import("react-dom/client");
  const { createElement } = await import("react");
  const { default: TravelMap } = await import("./TravelMap");
  const host = document.createElement("div");
  host.className = "film-stage";
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:"+w+"px;height:"+h+"px";
  document.body.append(host);
  const root = createRoot(host);
  type Capture = (map: import("maplibre-gl").Map, marker: import("maplibre-gl").Marker) => void;
  function render(t: number) {
    return new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(Error("El globo 3D no pudo renderizarse. Comprueba WebGL y la conexión.")), 20000);
      const capture: Capture = (map, marker) => {
        clearTimeout(timer);
        try {
          ctx.drawImage(map.getCanvas(), 0, 0, w, h);
          const icon = marker.getElement().querySelector("canvas");
          const point = map.project(marker.getLngLat());
          ctx.save();
          ctx.shadowColor = "#00172b";
          ctx.shadowBlur = 10;
          if (icon) ctx.drawImage(icon, point.x-48, point.y-48, 96, 96);
          else {
            const element = marker.getElement();
            const name = element.querySelector("strong")?.textContent || "";
            ctx.font = "600 25px sans-serif";
            const width = Math.min(w-64, ctx.measureText(name).width+52);
            ctx.fillStyle = "#101820e8";
            ctx.beginPath();
            ctx.roundRect(point.x-width/2,point.y-102,width,84,16);
            ctx.fill();
            ctx.textAlign = "center";
            ctx.fillStyle = "white";
            ctx.fillText(name,point.x,point.y-66,width-28);
            ctx.font = "19px sans-serif";
            ctx.fillText(element.querySelector("small")?.textContent || "",point.x,point.y-36,width-28);
          }
          ctx.restore();
          const shade = ctx.createLinearGradient(0,0,0,h);
          shade.addColorStop(0,"#030912ef");
          shade.addColorStop(.22,"transparent");
          shade.addColorStop(.79,"transparent");
          shade.addColorStop(1,"#030912ef");
          ctx.fillStyle = shade;
          ctx.fillRect(0,0,w,h);
          resolve();
        } catch (error) { reject(error); }
      };
      root.render(createElement(TravelMap, {trip,time:t,overview:false,playing:false,select:()=>{},capture}));
    });
  }
  try {
    await render(0);
    rec.start();
    let elapsed = 0;
    const length = Math.max(5000, totalWeight * 1850);
    while (true) {
      const before = performance.now();
      const p = Math.min(1, elapsed / length);
      const stage = p * totalWeight;
      const idx = Math.max(0,stageStarts.findLastIndex(value => value <= stage));
      const within = Math.min(1,(stage-stageStarts[idx])/weights[idx]);
      const end = starts[idx+1] ?? last;
      const departure = Math.max(starts[idx], Math.min(end,starts[idx]+duration(trip.stops[idx]))-1);
      const t = idx === trip.stops.length-1 ? starts[idx]+within*(end-starts[idx])
        : within < .32 ? starts[idx]+(departure-starts[idx])*within/.32
        : departure+(end-departure)*(within-.32)/.68;
      const seen = trip.stops.slice(0, idx+1);
      const stop = trip.stops[idx], next = trip.stops[idx+1] || stop;
      const fraction = legFraction(trip.stops, starts, idx, t);
      await render(t);
      ctx.fillStyle = "#e8f3f4";
      ctx.textAlign = "left";
      ctx.font = "600 30px sans-serif";
      ctx.fillText(trip.title, 30, 52, w - 60);
      ctx.font = "19px sans-serif";
      const label = stop.city ? stop.city + " · " + stop.country : stop.country;
      const calendar = trip.stops[0].arrival
        ? new Date(
            (dateNum(trip.stops[0].arrival) + Math.floor(t)) * 86400000,
          ).toLocaleDateString("es", { timeZone: "UTC" })
        : "";
      ctx.fillText(
        [flag(stop.country), label, calendar].filter(Boolean).join("   "),
        30,
        82,
        w - 60,
      );
      ctx.font = "20px sans-serif";
      ctx.fillStyle = "#69dbc9";
      ctx.fillText(
        [
          fields.includes("Días") ? "Día " + (1 + Math.floor(t)) : null,
          fields.includes("Países")
            ? new Set(
                seen
                  .filter((s) => s.country !== "Por identificar")
                  .map((s) => s.country),
              ).size + " países"
            : null,
          fields.includes("Ciudades")
            ? new Set(seen.filter((s) => s.city).map((s) => s.city + s.country))
                .size + " ciudades"
            : null,
          fields.includes("Kilómetros")
            ? number(km(seen) + (stop.approximateLocation || next.approximateLocation ? 0 : distance(stop, next) * fraction)) + " km"
            : null,
        ]
          .filter(Boolean)
          .join("  ·  "),
        30,
        h - 32,
        w - 60,
      );
      ctx.font = "13px sans-serif";
      ctx.fillStyle = "#dce3ed";
      ctx.fillText("Imagery © Esri, Maxar, Earthstar Geographics, GIS User Community · © OpenStreetMap / OSRM",30,h-10,w-60);
      update(Math.round(p * 100));
      await new Promise(requestAnimationFrame);
      if (p === 1) break;
      elapsed += Math.min(140, performance.now()-before);
    }
    rec.stop();
    return await done;
  } finally {
    if (rec.state !== "inactive") rec.stop();
    root.unmount();
    host.remove();
    stream.getTracks().forEach(track => track.stop());
  }
}
