import { createClient } from "@supabase/supabase-js";
import { type Trip, importTrip } from "./data";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const cloud = url && key ? createClient(url, key) : null;
const detailedTripId = "viaje-2026-detallado";
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open("atlastrack", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("atlas");
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
export async function readTrips(): Promise<Trip[]> {
  const d = await db;
  const list = await new Promise<Trip[] | undefined>((ok, no) => {
    const r = d.transaction("atlas").objectStore("atlas").get("trips");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  if (list) return includeDetailedSeed(list);
  const res = await fetch("/paises_y_dias_2026_v2.csv");
  if (!res.ok) throw Error("No se pudo cargar el recorrido inicial.");
  const t = importTrip(await res.text(), "viaje.csv");
  t.id = "recorrido-2026";
  t.title = "De Tailandia a Mendoza";
  t.year = 2026;
  Object.assign(t.stops.at(-1)!, {
    city: "Mendoza",
    lat: -32.8895,
    lon: -68.8458,
  });
  return includeDetailedSeed([t]);
}
async function includeDetailedSeed(list: Trip[]) {
  const remaining = list.filter(
    (item) =>
      !(
        item.id === "recorrido-2026" &&
        item.title === "De Tailandia a Mendoza" &&
        item.stops.length === 19 &&
        item.stops.slice(0, -1).every((stop) => !stop.city) &&
        item.stops.at(-1)?.city === "Mendoza"
      ),
  );
  const res = await fetch("/itinerario_2026_detallado.json");
  if (!res.ok) throw Error("No se pudo cargar el itinerario detallado de 2026.");
  const trip = (await res.json()) as Trip;
  const current = remaining.find(item => item.id === detailedTripId);
  if (current?.seedRevision === trip.seedRevision) return remaining;
  const updated = current
    ? remaining.map(item => item.id === detailedTripId ? trip : item)
    : [...remaining, trip];
  if (current) await saveTrips(updated);
  return updated;
}
export async function saveTrips(trips: Trip[]) {
  const d = await db;
  await new Promise<void>((ok, no) => {
    const tx = d.transaction("atlas", "readwrite");
    tx.objectStore("atlas").put(trips, "trips");
    tx.oncomplete = () => ok();
    tx.onerror = () => no(tx.error);
    tx.onabort = () => no(tx.error);
  });
}
export function shareLink(t: Trip) {
  const raw = JSON.stringify({
    ...t,
    stops: t.stops.map((s) => ({ ...s, media: [], notes: "" })),
  });
  const bytes = new TextEncoder().encode(raw);
  return (
    location.origin +
    location.pathname +
    "#viaje=" +
    btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(
      /=+$/,
      "",
    )
  );
}
export function sharedTrip() {
  if (!location.hash.startsWith("#viaje=")) return null;
  return importTrip(
    new TextDecoder().decode(
      Uint8Array.from(atob(location.hash.slice(7)), (c) => c.charCodeAt(0)),
    ),
    "viaje.json",
  );
}
export async function backup(trips: Trip[]) {
  if (!cloud) throw Error("Configura Supabase para sincronizar.");
  const {
    data: { user },
  } = await cloud.auth.getUser();
  if (!user) throw Error("Inicia sesión para sincronizar.");
  const copy = structuredClone(trips);
  for (const t of copy)
    for (const s of t.stops)
      for (const m of s.media) {
        if (!m.url.startsWith("data:")) continue;
        const blob = await (await fetch(m.url)).blob();
        const digest = await crypto.subtle.digest(
          "SHA-256",
          await blob.arrayBuffer(),
        );
        const path =
          user.id +
          "/" +
          Array.from(new Uint8Array(digest), (v) =>
            v.toString(16).padStart(2, "0"),
          ).join("");
        const { error } = await cloud.storage
          .from("atlas-media")
          .upload(path, blob, { upsert: true, contentType: blob.type });
        if (error) throw error;
        m.path = path;
        m.url = "";
      }
  const { error } = await cloud
    .from("atlas_libraries")
    .upsert({ owner: user.id, trips: copy });
  if (error) throw error;
}
export async function restore(): Promise<Trip[]> {
  if (!cloud) throw Error("Configura Supabase.");
  const {
    data: { user },
  } = await cloud.auth.getUser();
  if (!user) throw Error("Inicia sesión.");
  const { data, error } = await cloud
    .from("atlas_libraries")
    .select("trips")
    .eq("owner", user.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw Error("Todavía no hay una copia en la nube.");
  for (const t of data.trips)
    for (const s of t.stops)
      for (const m of s.media) {
        if (!m.path) continue;
        const r = await cloud.storage.from("atlas-media").download(m.path);
        if (r.error) throw r.error;
        m.url = await fileUrl(r.data);
      }
  return data.trips;
}
export function fileUrl(file: Blob): Promise<string> {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(r.error);
    r.readAsDataURL(file);
  });
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}
