import catalog from "./countries.json" with { type: "json" };
import Papa from "papaparse";
export type Mode =
  | "avión"
  | "moto"
  | "coche"
  | "tren"
  | "barco"
  | "caminata"
  | "sin registrar";
export type Media = { url: string; type: string; path?: string };
export type Stop = {
  country: string;
  city: string;
  lat: number;
  lon: number;
  days: number;
  relativeDay?: number;
  arrival?: string;
  departure?: string;
  mode: Mode;
  transportDetail?: string;
  approximateLocation?: boolean;
  cityUnassigned?: boolean;
  notes: string;
  media: Media[];
};
export type Trip = { id: string; title: string; year: number; seedRevision?: string; stops: Stop[] };
export const modes: Mode[] = [
  "sin registrar",
  "avión",
  "moto",
  "coche",
  "tren",
  "barco",
  "caminata",
];
export const refs: Record<string, [string, string, number, number, string]> = {
  ...(catalog as unknown as Record<
    string,
    [string, string, number, number, string]
  >),
  Tailandia: ["TH", "Asia", 15, 101, "764"],
  Malasia: ["MY", "Asia", 4.2, 102, "458"],
  India: ["IN", "Asia", 22, 79, "356"],
  Nepal: ["NP", "Asia", 28.4, 84, "524"],
  China: ["CN", "Asia", 35, 104, "156"],
  España: ["ES", "Europa", 40, -3.7, "724"],
  Alemania: ["DE", "Europa", 51, 10, "276"],
  Moldavia: ["MD", "Europa", 47, 29, "498"],
  Rumanía: ["RO", "Europa", 46, 25, "642"],
  Bulgaria: ["BG", "Europa", 43, 25, "100"],
  "Macedonia del Norte": ["MK", "Europa", 41.6, 21.7, "807"],
  Serbia: ["RS", "Europa", 44, 21, "688"],
  Kosovo: ["XK", "Europa", 42.6, 20.9, "-1"],
  Albania: ["AL", "Europa", 41, 20, "008"],
  Montenegro: ["ME", "Europa", 42.8, 19.2, "499"],
  Eslovenia: ["SI", "Europa", 46, 15, "705"],
  Italia: ["IT", "Europa", 43, 12, "380"],
  Brasil: ["BR", "América del Sur", -10, -52, "076"],
  Argentina: ["AR", "América del Sur", -34, -64, "032"],
};
export const number = (v: number) => Math.round(v).toLocaleString("es-AR");
export const dateNum = (s: string) => Date.parse(s + "T00:00:00Z") / 86400000;
export const duration = (s: Stop) =>
  s.arrival && s.departure
    ? dateNum(s.departure) - dateNum(s.arrival) + 1
    : s.days;
export function offsets(stops: Stop[]) {
  let next = 0;
  const base = stops[0]?.arrival;
  return stops.map((s) => {
    const start =
      base && s.arrival
        ? dateNum(s.arrival) - dateNum(base)
        : (s.relativeDay ?? next);
    next = start + duration(s);
    return start;
  });
}
export function totalDays(stops: Stop[]) {
  return stops.length
    ? Math.max(...offsets(stops).map((d, i) => d + duration(stops[i])))
    : 0;
}
export function frameOffsets(stops: Stop[]) {
  const offsetsByDay = offsets(stops);
  const result = [...offsetsByDay];
  for (let i = 0; i < result.length; ) {
    let end = i + 1;
    while (end < result.length && result[end] === result[i]) end++;
    for (let j = i + 1; j < end; j++) result[j] += (j - i) / (end - i);
    i = end;
  }
  return result;
}
export function endTime(stops: Stop[]) {
  return Math.max(0, totalDays(stops) - 1, frameOffsets(stops).at(-1) ?? 0);
}
export function legFraction(
  stops: Stop[],
  starts: number[],
  idx: number,
  time: number,
) {
  if (idx >= stops.length - 1) return 0;
  const departure =
    Math.min(starts[idx + 1], starts[idx] + duration(stops[idx])) - 1;
  const from = Math.max(starts[idx], departure);
  return Math.max(
    0,
    Math.min(1, (time - from) / Math.max(0.000001, starts[idx + 1] - from)),
  );
}
export function distance(a: Stop, b: Stop) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) *
      Math.cos(b.lat * r) *
      Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export const km = (s: Stop[]) =>
  s.reduce(
    (v, p, i) =>
      v +
      (i && !p.approximateLocation && !s[i - 1].approximateLocation
        ? distance(s[i - 1], p)
        : 0),
    0,
  );
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const registries: Record<string, string> = {};
for (const [name, [iso]] of Object.entries(refs)) registries[norm(name)] = iso;
const display = new Intl.DisplayNames(["es"], { type: "region" });
for (let a = 65; a <= 90; a++)
  for (let b = 65; b <= 90; b++) {
    const iso = String.fromCharCode(a, b);
    const n = display.of(iso);
    if (n && n !== iso) registries[norm(n)] ??= iso;
  }
export function code(c: string) {
  return registries[norm(c)] || "";
}
export function flag(c: string) {
  return (
    [...code(c)]
      .map((l) => String.fromCodePoint(127397 + l.charCodeAt(0)))
      .join("") || "◌"
  );
}
export function validate(raw: any): Stop {
  const country = String(raw.country ?? raw.pais ?? raw["país"] ?? "").trim(),
    city = String(raw.city ?? raw.ciudad ?? raw.name ?? "").trim();
  const ref = refs[country],
    latRaw = raw.lat ?? raw.latitude ?? raw.latitud ?? ref?.[2],
    lonRaw = raw.lon ?? raw.lng ?? raw.longitude ?? raw.longitud ?? ref?.[3];
  const lat = Number(latRaw),
    lon = Number(lonRaw);
  if (
    !country ||
    latRaw === "" ||
    lonRaw === "" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  )
    throw Error("Indica un país y coordenadas válidas para cada destino.");
  const arrival = raw.arrival || raw.llegada || raw.fecha_llegada || undefined,
    departure = raw.departure || raw.salida || raw.fecha_salida || undefined;
  if (
    Boolean(arrival) !== Boolean(departure) ||
    [arrival, departure].some(
      (v) =>
        v &&
        (!/^\d{4}-\d\d-\d\d$/.test(v) ||
          !Number.isFinite(dateNum(v)) ||
          new Date(dateNum(v) * 86400000).toISOString().slice(0, 10) !== v),
    ) ||
    (arrival && departure < arrival)
  )
    throw Error("Comprueba las fechas de llegada y salida.");
  const days = arrival
    ? dateNum(departure) - dateNum(arrival) + 1
    : Number(raw.days ?? raw.dias ?? raw["días"] ?? 1);
  if (!Number.isSafeInteger(days) || days < 1 || days > 36525)
    throw Error("La estancia debe tener entre 1 y 36.525 días.");
  const mode = raw.mode || raw.transporte || "sin registrar";
  if (!modes.includes(mode)) throw Error("Medio de transporte desconocido.");
  const relativeDay =
    raw.relativeDay == null ? undefined : Number(raw.relativeDay);
  if (
    relativeDay !== undefined &&
    (!Number.isInteger(relativeDay) || relativeDay < 0)
  )
    throw Error("Día relativo inválido.");
  return {
    country,
    city,
    lat,
    lon,
    arrival,
    departure,
    days,
    relativeDay,
    mode,
    transportDetail: String(
      raw.transportDetail ?? raw.transport_detail ?? raw.detalle_transporte ?? "",
    ).trim() || undefined,
    approximateLocation: Boolean(raw.approximateLocation ?? raw.ubicacion_aproximada),
    cityUnassigned: Boolean(raw.cityUnassigned ?? raw.ciudad_sin_asignar),
    notes: String(raw.notes ?? raw.experiencias ?? ""),
    media: Array.isArray(raw.media)
      ? raw.media.filter(
          (m: Media) =>
            m &&
            typeof m.url === "string" &&
            /^(data:(image|video)\/|https:\/\/)/.test(m.url),
        )
      : [],
  };
}
export function importTrip(input: string, filename: string): Trip {
  let rows: any[],
    title = filename.replace(/\.[^.]+$/, ""),
    year = new Date().getFullYear();
  if (/\.csv$/i.test(filename)) {
    const result = Papa.parse(input.trim(), {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => norm(h.trim()),
    });
    if (result.errors.length)
      throw Error("El CSV contiene filas o columnas incompletas.");
    rows = result.data;
  } else if (/\.gpx$/i.test(filename)) {
    const xml = new DOMParser().parseFromString(input, "application/xml");
    if (xml.querySelector("parsererror")) throw Error("El GPX no es válido.");
    rows = Array.from(xml.querySelectorAll("wpt,rtept,trkpt")).map((e) => {
      const day = e.querySelector("time")?.textContent?.slice(0, 10);
      return {
        lat: e.getAttribute("lat") ?? "",
        lon: e.getAttribute("lon") ?? "",
        city: e.querySelector("name")?.textContent || "",
        country: e.querySelector("country")?.textContent || "Por identificar",
        relativeDay: day ? undefined : 0,
        arrival: day,
        departure: day,
      };
    });
  } else {
    const raw = JSON.parse(input);
    rows = Array.isArray(raw)
      ? raw
      : (raw.stops ?? raw.destinos ?? raw.itinerario);
    title = raw.title || raw.nombre || title;
    year = Number(raw.year) || year;
  }
  if (!Array.isArray(rows) || !rows.length)
    throw Error("El itinerario debe incluir al menos un destino.");
  const stops = rows.map(validate);
  if (stops.every((s) => s.arrival))
    stops.sort((a, b) => a.arrival!.localeCompare(b.arrival!));
  return {
    id: crypto.randomUUID(),
    title,
    year: stops[0].arrival ? Number(stops[0].arrival.slice(0, 4)) : year,
    stops,
  };
}
export function countryDays(stops: Stop[], until = Infinity) {
  const starts = offsets(stops),
    ranges = new Map<string, [number, number][]>(),
    totals = new Map<string, number>();
  stops.forEach((stop, i) => {
    const start = starts[i],
      end = Math.min(start + duration(stop) - 1, Math.floor(until));
    if (end < start) return;
    const list = ranges.get(stop.country) ?? [];
    list.push([start, end]);
    ranges.set(stop.country, list);
  });
  for (const [country, list] of ranges) {
    let last = -Infinity,
      days = 0;
    for (const [start, end] of list.sort((a, b) => a[0] - b[0])) {
      days += Math.max(0, end - Math.max(start, last + 1) + 1);
      last = Math.max(last, end);
    }
    totals.set(country, days);
  }
  return totals;
}
export type CountryRun = {
  country: string;
  items: { stop: Stop; index: number }[];
};
export function countryRuns(stops: Stop[]): CountryRun[] {
  const result: CountryRun[] = [];
  stops.forEach((stop, index) => {
    let group = result.at(-1);
    if (!group || group.country !== stop.country) {
      group = { country: stop.country, items: [] };
      result.push(group);
    }
    group.items.push({ stop, index });
  });
  return result;
}
