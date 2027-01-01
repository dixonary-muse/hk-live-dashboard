// Core source fetchers extracted verbatim from the Muse space's
// server/src/actions.ts (v2026.12.31-12) for the GitHub Pages port:
// the SOURCES list, per-source staleness budgets, the fetchSource
// dispatch and the six fetchers that lived in actions.ts (weather,
// aqhi, ae, boundary, parking, traffic) with their helpers. The other
// 34 fetchers are in ./feeds.ts, copied unchanged apart from the
// browser adaptations noted there. Server-only pieces (zod schemas,
// drizzle snapshots, refresh engine) are replaced by ./types.ts and
// the localStorage implementation in ./api.ts.
//
// Browser adaptation (only change to the code below): the custom
// User-Agent header is dropped — browsers forbid setting it. Timeouts
// still apply via AbortSignal.timeout in fetchText.

import {
  ARCHIVE_ROUTES,
  biPair,
  fetchViaArchive,
  fetchViaMirror,
  mirrorKeyFor,
  peekArchiveHit,
  withArchiveRoute,
  fetchBeach,
  fetchCrossFerry,
  fetchCulture,
  fetchFacilities,
  fetchFerry,
  fetchFuel,
  fetchFx,
  fetchCctv,
  fetchEv,
  fetchFood,
  fetchHealth,
  fetchHolidays,
  fetchJourney,
  fetchOutdoors,
  fetchPlaces,
  fetchPriceWatch,
  fetchRain,
  fetchStreetParking,
  fetchWater,
  fetchWind,
  fetchPollutants,
  fetchRoadworks,
  fetchTdas,
  fetchPress,
  fetchHibor,
  fetchUrbtix,
  fetchProgrammes,
  fetchLibrary,
  fetchVacancies,
  fetchProperty,
  fetchStats,
  fetchHealthX,
  fetchHkmaX,
  fetchClpEv,
  type SourceResult,
} from "./feeds";

// Bump when snapshot normalization changes (v2026.12.31-6: bilingual
// pairing labels). Snapshots saved by older code count as stale even
// inside their refresh budget, so the fix is visible on first open
// instead of up to 6 hours later for slow reference lists.
// v10: Historical Archive rescue route — snapshots saved before it
// (error / no-data for the 17 CORS-blocked sources) refetch on open.
export const NORM_VERSION = 11;
// Heavy reference lists are lazy-loaded through getSourceData after first
// paint (facilities ~9k items, price watch ~2.8k products, culture ~400
// events) so the main dashboard payload stays phone-friendly. Their
// snapshots, last-good behaviour and data-health status work the same.
export const LAZY_SOURCES = ["facilities", "pricewatch", "culture", "programmes"] as const;
export const STALE_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 12_000;

export const SOURCES = [
  "weather",
  "aqhi",
  "ae",
  "boundary",
  "parking",
  "traffic",
  "rain",
  "journey",
  "cctv",
  "street",
  "water",
  "outdoors",
  "food",
  "ev",
  "beach",
  "health",
  "holidays",
  "places",
  "facilities",
  "ferry",
  "crossferry",
  "fuel",
  "pricewatch",
  "culture",
  "fx",
  "wind",
  "pollutants",
  "roadworks",
  "tdas",
  "press",
  "hibor",
  "urbtix",
  "programmes",
  "library",
  "vacancies",
  "property",
  "stats",
  "healthx",
  "hkmax",
  "clpev",
] as const;
export type SourceId = (typeof SOURCES)[number];

// Per-source staleness budget: fast feeds refresh on open when older than
// 5 minutes; slow reference lists (quarterly/weekly) only every few hours.
export const STALE_BY_SOURCE: Record<SourceId, number> = {
  weather: STALE_MS,
  aqhi: STALE_MS,
  ae: STALE_MS,
  boundary: STALE_MS,
  parking: STALE_MS,
  traffic: STALE_MS,
  rain: STALE_MS,
  journey: STALE_MS,
  water: STALE_MS,
  outdoors: STALE_MS,
  cctv: 30 * 60 * 1000,
  street: STALE_MS,
  food: 30 * 60 * 1000,
  ev: 6 * 3600 * 1000,
  beach: 6 * 3600 * 1000,
  health: 6 * 3600 * 1000,
  holidays: 6 * 3600 * 1000,
  places: 6 * 3600 * 1000,
  facilities: 6 * 3600 * 1000,
  ferry: STALE_MS,
  crossferry: STALE_MS,
  fuel: 6 * 3600 * 1000,
  pricewatch: 6 * 3600 * 1000,
  culture: 6 * 3600 * 1000,
  fx: 6 * 3600 * 1000,
  wind: STALE_MS,
  pollutants: 30 * 60 * 1000,
  roadworks: 30 * 60 * 1000,
  tdas: STALE_MS,
  press: 15 * 60 * 1000,
  hibor: 6 * 3600 * 1000,
  urbtix: 6 * 3600 * 1000,
  programmes: 6 * 3600 * 1000,
  library: 6 * 3600 * 1000,
  vacancies: 30 * 60 * 1000,
  property: 6 * 3600 * 1000,
  stats: 6 * 3600 * 1000,
  healthx: 6 * 3600 * 1000,
  hkmax: 6 * 3600 * 1000,
  clpev: 6 * 3600 * 1000,
};

/* ------------------------------ schemas ------------------------------ */

export function fetchSource(source: SourceId, signal: AbortSignal): Promise<SourceResult> {
  switch (source) {
    case "weather":
      return fetchWeather(signal);
    case "aqhi":
      return fetchAqhi(signal);
    case "ae":
      return fetchAe(signal);
    case "boundary":
      return fetchBoundary(signal);
    case "parking":
      return fetchParking(signal);
    case "traffic":
      return fetchTraffic(signal);
    case "rain":
      return fetchRain(signal);
    case "journey":
      return fetchJourney(signal);
    case "cctv":
      return fetchCctv(signal);
    case "street":
      return fetchStreetParking(signal);
    case "water":
      return fetchWater(signal);
    case "outdoors":
      return fetchOutdoors(signal);
    case "food":
      return fetchFood(signal);
    case "ev":
      return fetchEv(signal);
    case "beach":
      return fetchBeach(signal);
    case "health":
      return fetchHealth(signal);
    case "holidays":
      return fetchHolidays(signal);
    case "places":
      return fetchPlaces(signal);
    case "facilities":
      return fetchFacilities(signal);
    case "ferry":
      return fetchFerry(signal);
    case "crossferry":
      return fetchCrossFerry(signal);
    case "fuel":
      return fetchFuel(signal);
    case "pricewatch":
      return fetchPriceWatch(signal);
    case "culture":
      return fetchCulture(signal);
    case "fx":
      return fetchFx(signal);
    case "wind":
      return fetchWind(signal);
    case "pollutants":
      return fetchPollutants(signal);
    case "roadworks":
      return fetchRoadworks(signal);
    case "tdas":
      return fetchTdas(signal);
    case "press":
      return fetchPress(signal);
    case "hibor":
      return fetchHibor(signal);
    case "urbtix":
      return fetchUrbtix(signal);
    case "programmes":
      return fetchProgrammes(signal);
    case "library":
      return fetchLibrary(signal);
    case "vacancies":
      return fetchVacancies(signal);
    case "property":
      return fetchProperty(signal);
    case "stats":
      return fetchStats(signal);
    case "healthx":
      return fetchHealthX(signal);
    case "hkmax":
      return fetchHkmaX(signal);
    case "clpev":
      return fetchClpEv(signal);
  }
}

async function fetchText(url: string, signal: AbortSignal): Promise<string> {
  // Same-origin snapshot mirror first (hk-live-data repo): AQHI + boundary
  // live in this file's verbatim server fetchText, which bypassed the
  // mirror wiring in feeds.ts fetchBytes — mirror, then archive/direct
  // below, same as fetchBytes.
  if (mirrorKeyFor(url)) {
    try {
      const buf = await fetchViaMirror(url, signal);
      return new TextDecoder("utf-8").decode(buf);
    } catch (e) {
      if (signal.aborted) throw e;
    }
  }
  let lastError: unknown = null;
  // Archive-route files (AQHI, boundary): one direct attempt, then the
  // Historical Archive fallback in feeds.ts — see ARCHIVE_ROUTES there.
  const attempts = ARCHIVE_ROUTES[url] ? 1 : 2;
  // Known CORS-blocked files: cap the direct attempt at 6 s so a
  // hanging/full-download blocked response cannot delay the archive
  // fallback (v20270101b; same cap as fetchBytes in feeds.ts).
  const directTimeoutMs = ARCHIVE_ROUTES[url] ? 6_000 : FETCH_TIMEOUT_MS;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json, text/xml, */*" },
        signal: AbortSignal.any([signal, AbortSignal.timeout(directTimeoutMs)]),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
      return await res.text();
    } catch (e) {
      lastError = e;
      if (signal.aborted) throw e;
      if (attempt + 1 < attempts) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }
  if (ARCHIVE_ROUTES[url]) {
    const buf = await fetchViaArchive(url, signal);
    return new TextDecoder("utf-8").decode(buf);
  }
  throw lastError instanceof Error ? lastError : new Error(`Fetch failed: ${url}`);
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  return JSON.parse(await fetchText(url, signal)) as T;
}

/* ------------------------------ weather ------------------------------ */

interface HkoRhr {
  temperature?: { data?: { place: string; value: number }[] };
  humidity?: { data?: { value: number }[] };
  rainfall?: {
    data?: { place: string; max: number }[];
    startTime?: string;
    endTime?: string;
  };
  warningMessage?: string | string[];
  uvindex?: { data?: { place: string; value: number; desc: string }[] };
  updateTime?: string;
}
interface HkoFlw {
  forecastPeriod?: string;
  forecastDesc?: string;
  outlook?: string;
  generalSituation?: string;
  updateTime?: string;
}
interface HkoFnd {
  weatherForecast?: {
    forecastDate: string;
    week: string;
    forecastWind: string;
    forecastWeather: string;
    forecastMaxtemp?: { value: number };
    forecastMintemp?: { value: number };
    forecastMaxrh?: { value: number };
    forecastMinrh?: { value: number };
  }[];
}
type HkoWarn = Record<
  string,
  { name?: string; type?: string; code?: string; issueTime?: string }
>;

async function fetchWeather(signal: AbortSignal): Promise<SourceResult> {
  const base = "https://data.weather.gov.hk/weatherAPI/opendata/weather.php";
  const [rhrZh, rhrEn, warnZh, warnEn, flwZh, flwEn, fndZh, fndEn] =
    await Promise.all([
      fetchJson<HkoRhr>(`${base}?dataType=rhrread&lang=tc`, signal),
      fetchJson<HkoRhr>(`${base}?dataType=rhrread&lang=en`, signal),
      fetchJson<HkoWarn>(`${base}?dataType=warnsum&lang=tc`, signal),
      fetchJson<HkoWarn>(`${base}?dataType=warnsum&lang=en`, signal),
      fetchJson<HkoFlw>(`${base}?dataType=flw&lang=tc`, signal),
      fetchJson<HkoFlw>(`${base}?dataType=flw&lang=en`, signal),
      fetchJson<HkoFnd>(`${base}?dataType=fnd&lang=tc`, signal),
      fetchJson<HkoFnd>(`${base}?dataType=fnd&lang=en`, signal),
    ]);
  const tempsZh = rhrZh.temperature?.data ?? [];
  const tempsEn = rhrEn.temperature?.data ?? [];
  const rainZh = rhrZh.rainfall?.data ?? [];
  const rainEn = rhrEn.rainfall?.data ?? [];
  const warnMsg = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v.join(" ") : (v ?? "");
  const uvZh = rhrZh.uvindex?.data?.[0];
  const uvEn = rhrEn.uvindex?.data?.[0];
  const f9Zh = fndZh.weatherForecast ?? [];
  const f9En = fndEn.weatherForecast ?? [];
  const data = {
    stations: tempsZh.map((t, i) => ({
      name: biPair(t.place, tempsEn[i]?.place ?? ""),
      temp: typeof t.value === "number" ? t.value : null,
    })),
    humidity: rhrZh.humidity?.data?.[0]?.value ?? null,
    rainfall: rainZh.map((r, i) => ({
      place: biPair(r.place, rainEn[i]?.place ?? ""),
      max: typeof r.max === "number" ? r.max : 0,
    })),
    rainStart: rhrZh.rainfall?.startTime ?? null,
    rainEnd: rhrZh.rainfall?.endTime ?? null,
    warningMessage: biPair(
      warnMsg(rhrZh.warningMessage),
      warnMsg(rhrEn.warningMessage),
    ),
    warnings: Object.entries(warnZh).map(([key, w]) => ({
      code: w.code ?? key,
      name: biPair(w.name ?? "", warnEn[key]?.name ?? ""),
      type: biPair(w.type ?? "", warnEn[key]?.type ?? ""),
      issueTime: w.issueTime ?? null,
    })),
    localForecast: {
      period: biPair(flwZh.forecastPeriod ?? "", flwEn.forecastPeriod ?? ""),
      desc: biPair(flwZh.forecastDesc ?? "", flwEn.forecastDesc ?? ""),
      outlook: biPair(flwZh.outlook ?? "", flwEn.outlook ?? ""),
      general: biPair(
        flwZh.generalSituation ?? "",
        flwEn.generalSituation ?? "",
      ),
    },
    forecast9: f9Zh.map((f, i) => ({
      date: f.forecastDate,
      week: biPair(f.week, f9En[i]?.week ?? ""),
      wind: biPair(f.forecastWind, f9En[i]?.forecastWind ?? ""),
      weather: biPair(f.forecastWeather, f9En[i]?.forecastWeather ?? ""),
      minTemp: f.forecastMintemp?.value ?? null,
      maxTemp: f.forecastMaxtemp?.value ?? null,
      minRh: f.forecastMinrh?.value ?? null,
      maxRh: f.forecastMaxrh?.value ?? null,
    })),
    uv:
      uvZh || uvEn
        ? {
            place: biPair(uvZh?.place ?? "", uvEn?.place ?? ""),
            value: uvZh?.value ?? uvEn?.value ?? null,
            desc: biPair(uvZh?.desc ?? "", uvEn?.desc ?? ""),
          }
        : null,
  };
  return { data, sourceUpdatedAt: rhrZh.updateTime ?? null };
}

/* ------------------------------- AQHI ------------------------------- */

const RISK_LEVEL: Record<string, number> = {
  Low: 1,
  Moderate: 2,
  High: 3,
  "Very High": 4,
  Serious: 5,
  低: 1,
  中: 2,
  高: 3,
  甚高: 4,
  嚴重: 5,
};

interface AqhiStationRaw {
  name: string;
  type: "general" | "roadside";
  aqhiLabel: string;
  risk: string;
}

function parseAqhiRss(xml: string): { stations: AqhiStationRaw[]; pubDate: string | null } {
  const pub = /<channel>[\s\S]*?<pubDate>([^<]+)<\/pubDate>/.exec(xml);
  const stations: AqhiStationRaw[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = m[1] ?? "";
    const title = decodeXml(/<title>([^<]*)<\/title>/.exec(item)?.[1] ?? "").trim();
    const desc = decodeXml(
      /<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/.exec(item)?.[1] ??
        "",
    ).trim();
    // "Mong Kok - Roadside Stations: 2 Low - ..." / "旺角 - 路邊監測站: 2 低 - ..."
    const parsed = /:\s*(\d+\+?)\s+([A-Za-z ]+?|[^\s-]+)\s*-/.exec(desc);
    stations.push({
      name: title,
      type: /Roadside|路邊/.test(desc) ? "roadside" : "general",
      aqhiLabel: parsed?.[1] ?? "",
      risk: (parsed?.[2] ?? "").trim(),
    });
  }
  return { stations, pubDate: pub?.[1]?.trim() ?? null };
}

async function fetchAqhi(signal: AbortSignal): Promise<SourceResult> {
  const [xmlZh, xmlEn, forecast] = await Promise.all([
    fetchText("https://www.aqhi.gov.hk/epd/ddata/html/out/aqhi_ind_rss_ChT.xml", signal),
    fetchText("https://www.aqhi.gov.hk/epd/ddata/html/out/aqhi_ind_rss_Eng.xml", signal),
    fetchJson<
      {
        type: string;
        date: string;
        time: string;
        health_risk_min: string;
        health_risk_max: string;
      }[]
    >("https://static.data.gov.hk/opendata/dataset/aqhi/aqhi-forecast.json", signal).catch(
      () => [],
    ),
  ]);
  const zh = parseAqhiRss(xmlZh);
  const en = parseAqhiRss(xmlEn);
  if (zh.stations.length === 0 && en.stations.length === 0) {
    throw new Error("AQHI feed returned no stations");
  }
  const count = Math.max(zh.stations.length, en.stations.length);
  const stations = Array.from({ length: count }, (_, i) => {
    const z = zh.stations[i];
    const e = en.stations[i];
    const label = e?.aqhiLabel || z?.aqhiLabel || "";
    return {
      name: biPair(z?.name ?? "", e?.name ?? ""),
      type: e?.type ?? z?.type ?? ("general" as const),
      aqhi: label ? Number.parseInt(label, 10) : null,
      aqhiLabel: label,
      risk: biPair(z?.risk ?? "", e?.risk ?? ""),
      riskLevel: RISK_LEVEL[e?.risk ?? ""] ?? RISK_LEVEL[z?.risk ?? ""] ?? 0,
    };
  });
  const pub = en.pubDate ?? zh.pubDate;
  const parsedPub = pub ? new Date(pub) : null;
  return withArchiveRoute({
    data: {
      stations,
      forecast: forecast.map((f) => ({
        type: f.type,
        date: f.date,
        time: f.time,
        riskMin: f.health_risk_min,
        riskMax: f.health_risk_max,
      })),
    },
    sourceUpdatedAt:
      parsedPub && !Number.isNaN(parsedPub.getTime()) ? parsedPub.toISOString() : null,
  }, [
    "https://www.aqhi.gov.hk/epd/ddata/html/out/aqhi_ind_rss_ChT.xml",
    "https://www.aqhi.gov.hk/epd/ddata/html/out/aqhi_ind_rss_Eng.xml",
  ]);
}

/* -------------------------------- A&E -------------------------------- */

interface HaFeed {
  waitTime?: {
    hospName: string;
    t1wt: string;
    t2wt: string;
    t3p50: string;
    t3p95: string;
    t45p50: string;
    t45p95: string;
  }[];
  updateTime?: string;
}

function waitToMinutes(s: string): number | null {
  const m = /([\d.]+)\s*(hours?|minutes?|小時|分鐘)/.exec(s);
  if (!m) return null;
  const value = Number.parseFloat(m[1] ?? "");
  if (Number.isNaN(value)) return null;
  return /hour|小時/.test(m[2] ?? "") ? value * 60 : value;
}

async function fetchAe(signal: AbortSignal): Promise<SourceResult> {
  const [zh, en] = await Promise.all([
    fetchJson<HaFeed>("https://www.ha.org.hk/opendata/aed/aedwtdata2-tc.json", signal),
    fetchJson<HaFeed>("https://www.ha.org.hk/opendata/aed/aedwtdata2-en.json", signal),
  ]);
  const zhList = zh.waitTime ?? [];
  const enList = en.waitTime ?? [];
  if (zhList.length === 0 && enList.length === 0) {
    throw new Error("A&E feed returned no hospitals");
  }
  const count = Math.max(zhList.length, enList.length);
  const hospitals = Array.from({ length: count }, (_, i) => {
    const z = zhList[i];
    const e = enList[i];
    const pair = (zv: string | undefined, ev: string | undefined) =>
      biPair(zv ?? "", ev ?? "");
    return {
      id: e?.hospName ?? z?.hospName ?? `hospital-${i}`,
      name: pair(z?.hospName, e?.hospName),
      t1: pair(z?.t1wt, e?.t1wt),
      t2: pair(z?.t2wt, e?.t2wt),
      t3p50: pair(z?.t3p50, e?.t3p50),
      t3p95: pair(z?.t3p95, e?.t3p95),
      t45p50: pair(z?.t45p50, e?.t45p50),
      t45p95: pair(z?.t45p95, e?.t45p95),
      t3p50Min: waitToMinutes(e?.t3p50 ?? z?.t3p50 ?? ""),
      t45p50Min: waitToMinutes(e?.t45p50 ?? z?.t45p50 ?? ""),
    };
  });
  // "31/12/2026 6:15PM" (HKT)
  let sourceUpdatedAt: string | null = null;
  const um = /(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(
    en.updateTime ?? zh.updateTime ?? "",
  );
  if (um) {
    let hour = Number(um[4]);
    if (/PM/i.test(um[6] ?? "") && hour < 12) hour += 12;
    if (/AM/i.test(um[6] ?? "") && hour === 12) hour = 0;
    sourceUpdatedAt = `${um[3]}-${um[2]}-${um[1]}T${String(hour).padStart(2, "0")}:${um[5]}:00+08:00`;
  }
  return { data: { hospitals }, sourceUpdatedAt };
}

/* ------------------------------ boundary ------------------------------ */

type QueueFeed = Record<string, { arrQueue?: number; depQueue?: number }>;

async function fetchBoundary(signal: AbortSignal): Promise<SourceResult> {
  const [resident, visitor] = await Promise.all([
    fetchJson<QueueFeed>(
      "https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeR.json",
      signal,
    ),
    fetchJson<QueueFeed>(
      "https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeV.json",
      signal,
    ),
  ]);
  const codes = [...new Set([...Object.keys(resident), ...Object.keys(visitor)])];
  if (codes.length === 0) throw new Error("Boundary feed returned no control points");
  const pair = (v: { arrQueue?: number; depQueue?: number } | undefined) => ({
    arr: typeof v?.arrQueue === "number" ? v.arrQueue : null,
    dep: typeof v?.depQueue === "number" ? v.depQueue : null,
  });
  // Archive route: snapshots exist only ~5x/day (0015/0645/0715/2215/
  // 2245). A queue snapshot over an hour old shown as current would
  // mislead, so suppress to the honest error state instead; the card
  // shows data only near a snapshot time. Direct data never suppresses.
  const archiveTimes = [
    peekArchiveHit("https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeR.json"),
    peekArchiveHit("https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeV.json"),
  ].filter((v): v is string => Boolean(v));
  const oldestArchive = archiveTimes.sort()[0];
  if (oldestArchive && Date.now() - Date.parse(oldestArchive) > 3600 * 1000) {
    throw new Error(
      `Boundary queue archive snapshot too old to show (${oldestArchive}); direct feed blocks browser fetching`,
    );
  }
  return withArchiveRoute(
    {
      data: {
        points: codes.map((code) => ({
          code,
          resident: pair(resident[code]),
          visitor: pair(visitor[code]),
        })),
      },
      // The feed carries no timestamp; the card shows fetched time and the
      // published 15-minute update frequency instead. Via archive, the
      // snapshot time becomes the source time (withArchiveRoute).
      sourceUpdatedAt: null,
    },
    [
      "https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeR.json",
      "https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeV.json",
    ],
  );
}

/* ------------------------------ parking ------------------------------ */

interface CarparkInfo {
  park_Id: string;
  name?: string;
  district?: string;
  displayAddress?: string;
  latitude?: number;
  longitude?: number;
  opening_status?: string;
  heightLimits?: { height?: number }[];
}
interface CarparkVacancy {
  park_Id: string;
  privateCar?: {
    vacancy?: number;
    vacancyEV?: number;
    vacancyDIS?: number;
    lastupdate?: string;
  }[];
}

async function fetchParking(signal: AbortSignal): Promise<SourceResult> {
  const base = "https://api.data.gov.hk/v1/carpark-info-vacancy";
  const [infoZh, infoEn, vacancy] = await Promise.all([
    fetchJson<{ results: CarparkInfo[] }>(
      `${base}?data=info&vehicleTypes=privateCar&lang=zh_TW`,
      signal,
    ),
    fetchJson<{ results: CarparkInfo[] }>(
      `${base}?data=info&vehicleTypes=privateCar&lang=en_US`,
      signal,
    ),
    fetchJson<{ results: CarparkVacancy[] }>(
      `${base}?data=vacancy&vehicleTypes=privateCar&lang=en_US`,
      signal,
    ),
  ]);
  const enById = new Map((infoEn.results ?? []).map((p) => [p.park_Id, p]));
  const vacById = new Map((vacancy.results ?? []).map((p) => [p.park_Id, p]));
  const carparks = (infoZh.results ?? []).map((p) => {
    const e = enById.get(p.park_Id);
    const v = vacById.get(p.park_Id)?.privateCar?.[0];
    const heights = (p.heightLimits ?? [])
      .map((h) => h.height)
      .filter((h): h is number => typeof h === "number" && h > 0);
    return {
      id: p.park_Id,
      name:
        p.name || e?.name
          ? biPair(p.name ?? "", e?.name ?? "")
          : { zh: p.park_Id, en: p.park_Id },
      district: biPair(p.district ?? "", e?.district ?? ""),
      address: biPair(p.displayAddress ?? "", e?.displayAddress ?? ""),
      lat: typeof p.latitude === "number" ? p.latitude : null,
      lng: typeof p.longitude === "number" ? p.longitude : null,
      height: heights.length ? Math.min(...heights) : null,
      status: p.opening_status ?? "",
      vacancy: typeof v?.vacancy === "number" ? v.vacancy : null,
      ev: typeof v?.vacancyEV === "number" ? v.vacancyEV : null,
      dis: typeof v?.vacancyDIS === "number" ? v.vacancyDIS : null,
      // "2026-12-31 18:06:10" HKT → ISO with offset
      lastUpdate: v?.lastupdate ? `${v.lastupdate.replace(" ", "T")}+08:00` : null,
    };
  });
  if (carparks.length === 0) throw new Error("Car park feed returned no car parks");
  return { data: { carparks }, sourceUpdatedAt: null };
}

/* ------------------------------ traffic ------------------------------ */

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function tagText(block: string, tag: string): string {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block);
  return m ? decodeXml(m[1] ?? "") : "";
}

// "2026/12/31 下午 06:14:05" (HKT)
function parseTrafficDate(s: string): string | null {
  const m = /(\d{4})\/(\d{2})\/(\d{2})\s*(上午|下午|AM|PM)?\s*(\d{1,2}):(\d{2}):(\d{2})/.exec(s);
  if (!m) return null;
  let hour = Number(m[5]);
  const period = m[4] ?? "";
  if ((period === "下午" || period === "PM") && hour < 12) hour += 12;
  if ((period === "上午" || period === "AM") && hour === 12) hour = 0;
  return `${m[1]}-${m[2]}-${m[3]}T${String(hour).padStart(2, "0")}:${m[6]}:${m[7]}+08:00`;
}

async function fetchTraffic(signal: AbortSignal): Promise<SourceResult> {
  const xml = await fetchText(
    "https://resource.data.one.gov.hk/td/en/specialtrafficnews.xml",
    signal,
  );
  const byId = new Map<string, { id: string; text: { zh: string; en: string }; time: string | null }>();
  for (const m of xml.matchAll(/<message>([\s\S]*?)<\/message>/g)) {
    const block = m[1] ?? "";
    const id = tagText(block, "msgID");
    const zh = tagText(block, "ChinText").replace(/\s+/g, " ");
    const en = tagText(block, "EngText").replace(/\s+/g, " ");
    if (!id || (!zh && !en)) continue;
    const time = parseTrafficDate(tagText(block, "ReferenceDate"));
    const existing = byId.get(id);
    if (!existing || (time ?? "") > (existing.time ?? "")) {
      byId.set(id, { id, text: biPair(zh, en), time });
    }
  }
  const messages = [...byId.values()].sort((a, b) =>
    (b.time ?? "").localeCompare(a.time ?? ""),
  );
  return {
    data: { messages },
    sourceUpdatedAt: messages[0]?.time ?? null,
  };
}
