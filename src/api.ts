// Local implementation of the Muse space's action API for the
// GitHub Pages port. Same method names, argument shapes and return
// shapes as server/src/actions.ts (v2026.12.31-12); instead of RPC to
// a server, the browser fetches the official open-data feeds directly
// through the ported fetchers (./fetchers-core.ts + ./feeds.ts) and
// snapshots / prefs / trend points persist in localStorage under
// hk-live-dashboard- keys (namespaced: sibling apps share the
// dixonary-muse.github.io origin). A failed source keeps its last
// good snapshot and records the error, exactly as on the server;
// sources whose host blocks browser fetches (CORS) therefore show
// their card's error / last-good badge while the rest keep working.
//
// Oversized snapshots (the lazy reference lists can be megabytes) are
// kept in memory for the session but not persisted when they exceed
// the size guard or the storage quota — never a crash.

import {
  fetchSource,
  LAZY_SOURCES,
  NORM_VERSION,
  SOURCES,
  STALE_BY_SOURCE,
  STALE_MS,
  type SourceId,
} from "./fetchers-core";
import { queryTdasRoute } from "./feeds";
import type {
  AeShape,
  AqhiShape,
  BoundaryShape,
  BeachShape,
  ClpevShape,
  CrossFerryShape,
  CultureShape,
  EvShape,
  FacilitiesShape,
  FavouritesShape,
  FerryShape,
  FoodShape,
  FuelShape,
  FxShape,
  HealthShape,
  HealthxShape,
  HiborShape,
  HkmaxShape,
  HolidaysShape,
  JourneyShape,
  LibraryShape,
  OutdoorsShape,
  ParkingShape,
  PlacesShape,
  PollutantsShape,
  PressShape,
  PriceWatchShape,
  ProgrammesShape,
  PropertyShape,
  RainShape,
  RoadworksShape,
  SettingsShape,
  StatsShape,
  StreetShape,
  TdasRouteShape,
  TdasShape,
  TrafficShape,
  UrbtixShape,
  VacanciesShape,
  WaterShape,
  WeatherShape,
  WindShape,
  CctvShape,
} from "./types";

export type { SourceId };

/** Per-source data shapes (the zod schemas, as types — see types.ts). */
export interface SourceDataMap {
  weather: WeatherShape;
  aqhi: AqhiShape;
  ae: AeShape;
  boundary: BoundaryShape;
  parking: ParkingShape;
  traffic: TrafficShape;
  rain: RainShape;
  journey: JourneyShape;
  cctv: CctvShape;
  street: StreetShape;
  water: WaterShape;
  outdoors: OutdoorsShape;
  food: FoodShape;
  ev: EvShape;
  beach: BeachShape;
  health: HealthShape;
  holidays: HolidaysShape;
  places: PlacesShape;
  facilities: FacilitiesShape;
  ferry: FerryShape;
  crossferry: CrossFerryShape;
  fuel: FuelShape;
  pricewatch: PriceWatchShape;
  culture: CultureShape;
  fx: FxShape;
  wind: WindShape;
  pollutants: PollutantsShape;
  roadworks: RoadworksShape;
  tdas: TdasShape;
  press: PressShape;
  hibor: HiborShape;
  urbtix: UrbtixShape;
  programmes: ProgrammesShape;
  library: LibraryShape;
  vacancies: VacanciesShape;
  property: PropertyShape;
  stats: StatsShape;
  healthx: HealthxShape;
  hkmax: HkmaxShape;
  clpev: ClpevShape;
}

export interface SourceEntry<T> {
  data: T | null;
  sourceUpdatedAt: string | null;
  fetchedAt: string | null;
  error: string | null;
  // GitHub port: "archive" when the data came via the DATA.GOV.HK
  // Historical Archive route; archiveTime is the snapshot time (HKT).
  route?: "direct" | "archive" | "snapshot";
  archiveTime?: string | null;
}

/** Same shape as the SDK's refreshStatusSchema result. */
export interface RefreshStatus {
  key: string;
  asOf: string | null;
  attemptedAt: string | null;
  running: boolean;
  late: boolean;
  runningUntil: string | null;
  error: string | null;
  items: Record<string, { asOf: string | null; error: string | null }>;
}

export interface Prefs {
  lang: "zh" | "en";
  fontSize: "s" | "m" | "l";
  favourites: FavouritesShape;
  settings: SettingsShape;
}

export interface TrendPoint {
  recordedAt: string;
  metrics: Record<string, number | null>;
}

export type Dashboard = {
  [K in SourceId]: SourceEntry<SourceDataMap[K]>;
} & {
  trends: TrendPoint[];
  prefs: Prefs;
  status: RefreshStatus;
};

export type CachedDashboard = Dashboard & { pendingSources: SourceId[] };

export type RefreshSourceResult = {
  [K in SourceId]: SourceEntry<SourceDataMap[K]> | null;
} & { source: SourceId; status: RefreshStatus };

export type LazySource = (typeof LAZY_SOURCES)[number];

export interface SourceDataResult {
  source: LazySource;
  facilities: SourceEntry<FacilitiesShape> | null;
  pricewatch: SourceEntry<PriceWatchShape> | null;
  culture: SourceEntry<CultureShape> | null;
  programmes: SourceEntry<ProgrammesShape> | null;
}

/* --------------------------- local storage --------------------------- */

const LS_PREFIX = "hk-live-dashboard-";
const snapshotKey = (source: SourceId) => `${LS_PREFIX}snapshot-${source}`;
const PREFS_KEY = `${LS_PREFIX}prefs`;
const TRENDS_KEY = `${LS_PREFIX}trends`;
// Snapshots larger than this stay memory-only (facilities with the
// restaurant/school lists is several MB; localStorage quotas are
// typically ~5 MB per origin, shared with sibling apps).
const PERSIST_MAX_CHARS = 1_500_000;

interface SnapshotRecord {
  data: unknown;
  sourceUpdatedAt: string | null;
  fetchedAt: string | null;
  error: string | null;
  norm: number;
  route?: "direct" | "archive" | "snapshot";
  archiveTime?: string | null;
}

const memory = new Map<SourceId, SnapshotRecord>();
let memoryLoaded = false;
let lastAttemptedAt: string | null = null;

function lsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable; memory copy still works */
  }
}

function loadMemory(): void {
  if (memoryLoaded) return;
  memoryLoaded = true;
  for (const source of SOURCES) {
    const raw = lsGet(snapshotKey(source));
    if (!raw) continue;
    try {
      const rec = JSON.parse(raw) as SnapshotRecord;
      if (rec && typeof rec === "object") memory.set(source, rec);
    } catch {
      /* corrupt snapshot: treated as missing, refetched */
    }
  }
}

function persistSnapshot(source: SourceId, rec: SnapshotRecord): void {
  try {
    const raw = JSON.stringify(rec);
    if (raw.length > PERSIST_MAX_CHARS) {
      // Too large to persist: drop any older persisted copy so a
      // later session refetches instead of resurrecting stale data.
      lsRemove(snapshotKey(source));
      return;
    }
    window.localStorage.setItem(snapshotKey(source), raw);
  } catch {
    lsRemove(snapshotKey(source));
  }
}

function snapshotCurrent(rec: SnapshotRecord | undefined): boolean {
  return Boolean(rec && rec.norm === NORM_VERSION && rec.data != null);
}

function isStale(source: SourceId, rec: SnapshotRecord | undefined, now: number): boolean {
  return (
    !rec ||
    !snapshotCurrent(rec) ||
    !rec.fetchedAt ||
    now - Date.parse(rec.fetchedAt) > STALE_BY_SOURCE[source]
  );
}

/* -------------------------------- prefs -------------------------------- */

// Defaults from settingsSchema / favouritesSchema .default(...) values.
const DEFAULT_SETTINGS: SettingsShape = {
  districts: { home: null, company: null, frequent: [] },
  activeDistrict: null,
  scenario: "all",
  cardOrder: [],
  hiddenCards: [],
  theme: "system",
  density: "comfortable",
  dataSaver: false,
  reduceMotion: false,
  thresholds: {
    parkingBelow: null,
    aqhiAtLeast: null,
    boundaryWorsen: true,
    warningInForce: true,
    rainSoon: true,
  },
  lastFoodSeenAt: null,
};
const DEFAULT_FAVOURITES: FavouritesShape = {
  pinnedCards: [],
  hospitals: [],
  points: [],
  carparks: [],
  cctv: [],
  journey: [],
  ferry: [],
};

let prefsCache: Prefs | null = null;

function loadPrefs(): Prefs {
  if (prefsCache) return prefsCache;
  let prefs: Prefs = {
    lang: "zh",
    fontSize: "m",
    favourites: { ...DEFAULT_FAVOURITES },
    settings: {
      ...DEFAULT_SETTINGS,
      districts: { ...DEFAULT_SETTINGS.districts },
      thresholds: { ...DEFAULT_SETTINGS.thresholds },
    },
  };
  const raw = lsGet(PREFS_KEY);
  if (raw) {
    try {
      const stored = JSON.parse(raw) as Partial<Prefs>;
      prefs = {
        lang: stored.lang === "en" ? "en" : "zh",
        fontSize:
          stored.fontSize === "s" || stored.fontSize === "l" ? stored.fontSize : "m",
        favourites: { ...DEFAULT_FAVOURITES, ...(stored.favourites ?? {}) },
        settings: {
          ...DEFAULT_SETTINGS,
          ...(stored.settings ?? {}),
          districts: {
            ...DEFAULT_SETTINGS.districts,
            ...(stored.settings?.districts ?? {}),
          },
          thresholds: {
            ...DEFAULT_SETTINGS.thresholds,
            ...(stored.settings?.thresholds ?? {}),
          },
        },
      };
    } catch {
      /* keep defaults */
    }
  }
  prefsCache = prefs;
  return prefs;
}

/* -------------------------------- trends -------------------------------- */

let trendsCache: TrendPoint[] | null = null;

function loadTrends(): TrendPoint[] {
  if (trendsCache) return trendsCache;
  let trends: TrendPoint[] = [];
  const raw = lsGet(TRENDS_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as TrendPoint[];
      if (Array.isArray(parsed)) {
        trends = parsed.filter(
          (p) => p && typeof p.recordedAt === "string" && p.metrics,
        );
      }
    } catch {
      trends = [];
    }
  }
  trendsCache = trends;
  return trends;
}

function persistTrends(): void {
  try {
    window.localStorage.setItem(TRENDS_KEY, JSON.stringify(trendsCache ?? []));
  } catch {
    /* trends are best-effort; memory copy still shows this session */
  }
}

/** Key metrics for trend recording, derived only from stored snapshots.
 *  Ported from computeTrendMetrics in actions.ts. */
function computeTrendMetrics(): Record<string, number | null> {
  const parse = <T,>(source: SourceId): T | null => {
    const rec = memory.get(source);
    return rec?.data != null ? (rec.data as T) : null;
  };
  const ae = parse<AeShape>("ae");
  const aeWaits = (ae?.hospitals ?? [])
    .map((h) => h.t45p50Min)
    .filter((v): v is number => v != null)
    .sort((a, b) => a - b);
  const boundary = parse<BoundaryShape>("boundary");
  const boundaryCodes = (boundary?.points ?? []).flatMap((p) =>
    [p.resident.arr, p.resident.dep].filter(
      (v): v is number => v != null && v <= 2,
    ),
  );
  const aqhi = parse<AqhiShape>("aqhi");
  const aqhiValues = (aqhi?.stations ?? [])
    .map((s) => s.aqhi)
    .filter((v): v is number => v != null);
  const weather = parse<WeatherShape>("weather");
  const rain = parse<RainShape>("rain");
  const parking = parse<ParkingShape>("parking");
  const favCarparks = loadPrefs().favourites.carparks ?? [];
  const favVacancies = favCarparks
    .map((id) => parking?.carparks.find((p) => p.id === id)?.vacancy)
    .filter((v): v is number => v != null);
  const median = (sorted: number[]) =>
    sorted.length ? (sorted[Math.floor(sorted.length / 2)] ?? null) : null;
  return {
    aeShortestMin: aeWaits[0] ?? null,
    aeMedianMin: median(aeWaits),
    boundaryMaxResident: boundaryCodes.length ? Math.max(...boundaryCodes) : null,
    aqhiMax: aqhiValues.length ? Math.max(...aqhiValues) : null,
    aqhiAvg: aqhiValues.length
      ? Math.round((aqhiValues.reduce((a, b) => a + b, 0) / aqhiValues.length) * 10) / 10
      : null,
    favParkingVacancy: favVacancies.length
      ? favVacancies.reduce((a, b) => a + b, 0)
      : null,
    warningsCount: weather ? weather.warnings.length : null,
    rainMaxNext2h: rain?.steps.length
      ? Math.max(...rain.steps.map((s) => s.territoryMax))
      : null,
  };
}

/** The server recorded trend snapshots on a 15-minute cron; the
 *  static port records on dashboard load/refresh, at most every
 *  15 minutes, kept seven days (max 720 points), never back-filled. */
function maybeRecordTrend(): void {
  loadMemory();
  const trends = loadTrends();
  const now = Date.now();
  const last = trends[trends.length - 1];
  if (last && now - Date.parse(last.recordedAt) < 15 * 60 * 1000) return;
  const metrics = computeTrendMetrics();
  // Wait until enough inputs have landed (the server cron refreshed
  // the fast sources first); a near-empty first point would poison
  // the 15-minute slot.
  if (Object.values(metrics).filter((v) => v != null).length < 3) return;
  trends.push({ recordedAt: new Date(now).toISOString(), metrics });
  const cutoff = now - 7 * 86400 * 1000;
  trendsCache = trends
    .filter((p) => Date.parse(p.recordedAt) >= cutoff)
    .slice(-720);
  persistTrends();
}

/* ----------------------------- refresh engine ----------------------------- */

// Per-source in-flight refreshes (v2026.12.31-7): progressive loading
// refreshes sources one by one in parallel, so dedupe is per source —
// a source already refreshing is awaited, never fetched twice, and one
// slow source never blocks the others.
const inFlightBySource = new Map<SourceId, Promise<void>>();

/* Rescued-source batching (GitHub port v20270101c, Dixon: "If there
 * are too many API calls in parallel, try limit it and do them in
 * separate batches"). Sources whose files fall back to the
 * DATA.GOV.HK Historical Archive (app.data.gov.hk) are fetched in
 * batches: at most 3 rescued sources at a time, priority batch
 * (aqhi/rain/wind/outdoors/pollutants) first, the rest FIFO.
 * Direct sources are not gated. Inside a rescued source, the
 * archive scheduler in feeds.ts additionally caps archive
 * requests at 3 concurrent. */
const ARCHIVE_PRIORITY_SOURCES: ReadonlySet<SourceId> = new Set([
  "aqhi", "rain", "wind", "outdoors", "pollutants",
]);
const ARCHIVE_BATCH_SOURCES: ReadonlySet<SourceId> = new Set([
  ...ARCHIVE_PRIORITY_SOURCES,
  "boundary", "street", "water", "food", "beach", "holidays",
  "fuel", "pricewatch", "culture", "press", "vacancies",
  "property", "healthx", "facilities", "crossferry", "stats",
  "urbtix", "programmes", "clpev",
]);
const ARCHIVE_BATCH_MAX = 3;
let archiveBatchActive = 0;
const archiveBatchWaiters: Array<{ grant: () => void; priority: boolean }> = [];

async function archiveBatchAcquire(source: SourceId): Promise<void> {
  if (!ARCHIVE_BATCH_SOURCES.has(source)) return;
  if (archiveBatchActive < ARCHIVE_BATCH_MAX) {
    archiveBatchActive++;
    return;
  }
  const priority = ARCHIVE_PRIORITY_SOURCES.has(source);
  await new Promise<void>((resolve) => {
    const entry = {
      priority,
      grant: () => {
        archiveBatchActive++;
        resolve();
      },
    };
    if (priority) {
      const firstNormal = archiveBatchWaiters.findIndex((w) => !w.priority);
      if (firstNormal === -1) archiveBatchWaiters.push(entry);
      else archiveBatchWaiters.splice(firstNormal, 0, entry);
    } else {
      archiveBatchWaiters.push(entry);
    }
  });
}

function archiveBatchRelease(source: SourceId): void {
  if (!ARCHIVE_BATCH_SOURCES.has(source)) return;
  archiveBatchActive--;
  archiveBatchWaiters.shift()?.grant();
}

async function refreshOne(
  source: SourceId,
  simulateFail: boolean,
): Promise<void> {
  lastAttemptedAt = new Date().toISOString();
  try {
    if (simulateFail) {
      // Fault injection for the data-health page: proves one failing
      // source keeps its last good snapshot and does not break others.
      throw new Error("Simulated failure (data-health fault-injection test)");
    }
    await archiveBatchAcquire(source);
    let result;
    try {
      result = await fetchSource(source, new AbortController().signal);
    } finally {
      archiveBatchRelease(source);
    }
    const existing = memory.get(source);
    let data = result.data;
    // Facilities: a dataset that failed this round keeps its last-good
    // items (labelled in parts) instead of vanishing from the card.
    if (source === "facilities" && existing?.data) {
      try {
        const next = data as FacilitiesShape;
        const prev = existing.data as FacilitiesShape;
        const failedTypes = new Set(
          next.parts.filter((p) => p.error).map((p) => p.type),
        );
        if (failedTypes.size > 0) {
          const kept = prev.items.filter((i) => failedTypes.has(i.type));
          next.items = [...next.items, ...kept];
          for (const part of next.parts) {
            if (part.error) {
              part.count = kept.filter((i) => i.type === part.type).length;
              part.note = {
                zh: "今次更新失敗，顯示上次成功資料。",
                en: "This update failed — showing last good data.",
              };
            }
          }
        }
      } catch {
        /* previous payload unusable; keep the fresh one as-is */
      }
    }
    // Price Watch: retain the previous day's lowest prices so the card
    // can show a real day-to-day change; never invented from one file.
    if (source === "pricewatch" && existing?.data) {
      try {
        const next = data as PriceWatchShape;
        const prev = existing.data as PriceWatchShape;
        if (prev.date < next.date) {
          const minPrices: Record<string, number> = {};
          for (const product of prev.products) {
            if (product.minPrice != null) minPrices[product.code] = product.minPrice;
          }
          next.previousDay = { date: prev.date, minPrices };
        } else {
          next.previousDay = prev.previousDay;
        }
      } catch {
        /* previous payload unusable; comparison stays unavailable */
      }
    }
    const rec: SnapshotRecord = {
      data,
      sourceUpdatedAt: result.sourceUpdatedAt,
      fetchedAt: new Date().toISOString(),
      error: null,
      norm: NORM_VERSION,
      route: result.route ?? "direct",
      archiveTime: result.archiveTime ?? null,
    };
    memory.set(source, rec);
    persistSnapshot(source, rec);
  } catch (e) {
    // Browsers report network/CORS failures as a bare "Failed to
    // fetch" TypeError; spell out what it means on this port (the
    // card still shows last-good data with the error badge).
    const raw = e instanceof Error ? e.message : "Fetch failed";
    const message =
      raw === "Failed to fetch" || /^Fetch failed: https?:\/\//.test(raw)
        ? "Fetch failed in browser (network error, or the source does not allow cross-origin fetching / CORS)"
        : raw;
    const existing = memory.get(source);
    const rec: SnapshotRecord = existing
      ? { ...existing, error: message }
      : {
          data: null,
          sourceUpdatedAt: null,
          fetchedAt: null,
          error: message,
          norm: NORM_VERSION,
        };
    memory.set(source, rec);
    persistSnapshot(source, rec);
  }
}

async function refreshAll(
  sources: SourceId[],
  simulateFail?: SourceId,
): Promise<void> {
  loadMemory();
  // A fault injection must actually run: if that source is already
  // refreshing for real, wait for it, then run the simulated failure.
  if (simulateFail && inFlightBySource.has(simulateFail)) {
    await inFlightBySource.get(simulateFail)?.catch(() => undefined);
  }
  const waiting: Promise<void>[] = [];
  const runs: Promise<void>[] = [];
  for (const source of sources) {
    const existing = inFlightBySource.get(source);
    if (existing && source !== simulateFail) {
      waiting.push(existing);
      continue;
    }
    const run = refreshOne(source, source === simulateFail).finally(() => {
      if (inFlightBySource.get(source) === run) {
        inFlightBySource.delete(source);
      }
    });
    inFlightBySource.set(source, run);
    runs.push(run);
  }
  await Promise.allSettled([...waiting, ...runs]);
  maybeRecordTrend();
}

/* --------------------------- dashboard assembly --------------------------- */

function buildStatus(): RefreshStatus {
  loadMemory();
  const items: RefreshStatus["items"] = {};
  let asOf: string | null = null;
  for (const source of SOURCES) {
    const rec = memory.get(source);
    items[source] = { asOf: rec?.fetchedAt ?? null, error: rec?.error ?? null };
    if (rec?.fetchedAt && (!asOf || rec.fetchedAt > asOf)) asOf = rec.fetchedAt;
  }
  return {
    key: "dashboard",
    asOf,
    attemptedAt: lastAttemptedAt,
    running: inFlightBySource.size > 0,
    late: false,
    runningUntil: null,
    error: null,
    items,
  };
}

/** Read one source's stored entry (lazy lists stripped to summaries). */
function pickEntry<K extends SourceId>(source: K): SourceEntry<SourceDataMap[K]> {
  loadMemory();
  const rec = memory.get(source);
  let data: unknown = rec?.data ?? null;
  if (data && source === "facilities") {
    data = { ...(data as object), items: [] };
  } else if (data && source === "pricewatch") {
    data = { ...(data as object), products: [], previousDay: null };
  } else if (data && source === "culture") {
    data = { ...(data as object), events: [] };
  } else if (data && source === "programmes") {
    data = { ...(data as object), items: [] };
  }
  return {
    data: data as SourceDataMap[K] | null,
    sourceUpdatedAt: rec?.sourceUpdatedAt ?? null,
    fetchedAt: rec?.fetchedAt ?? null,
    error: rec?.error ?? null,
    route: rec?.route ?? "direct",
    archiveTime: rec?.archiveTime ?? null,
  };
}

/** Assemble the dashboard response from stored snapshots; never fetches. */
function buildDashboard(): Dashboard {
  loadMemory();
  const dash = {} as Record<string, unknown>;
  for (const source of SOURCES) dash[source] = pickEntry(source);
  dash.trends = [...loadTrends()];
  dash.prefs = loadPrefs();
  dash.status = buildStatus();
  return dash as Dashboard;
}

/* --------------------------------- api --------------------------------- */

export const api = {
  async getDashboard(args: {
    force?: boolean;
    source?: SourceId;
    simulateFail?: SourceId;
  }): Promise<Dashboard> {
    loadMemory();
    const now = Date.now();
    let toRefresh: SourceId[];
    if (args.source) {
      toRefresh = [args.source];
    } else if (args.force) {
      // Force refreshes live sources; slow reference lists refresh on
      // their own schedule through getSourceData.
      toRefresh = SOURCES.filter(
        (s) =>
          !(LAZY_SOURCES as readonly string[]).includes(s) ||
          isStale(s, memory.get(s), now),
      );
    } else {
      toRefresh = SOURCES.filter((s) => {
        if ((LAZY_SOURCES as readonly string[]).includes(s)) return false;
        return isStale(s, memory.get(s), now);
      });
    }
    if (args.simulateFail && !toRefresh.includes(args.simulateFail)) {
      toRefresh = [...toRefresh, args.simulateFail];
    }
    if (toRefresh.length > 0) {
      await refreshAll(toRefresh, args.simulateFail).catch(() => undefined);
    }
    return buildDashboard();
  },

  async getDashboardCached(_args: Record<string, never>): Promise<CachedDashboard> {
    loadMemory();
    const now = Date.now();
    const pendingSources = SOURCES.filter((source) =>
      isStale(source, memory.get(source), now),
    );
    return { ...buildDashboard(), pendingSources };
  },

  async refreshSource(args: {
    source: SourceId;
    force?: boolean;
    simulateFail?: boolean;
    simulateDelayMs?: number;
  }): Promise<RefreshSourceResult> {
    loadMemory();
    if (args.simulateDelayMs && args.simulateDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, args.simulateDelayMs));
    }
    if (
      args.force ||
      args.simulateFail ||
      isStale(args.source, memory.get(args.source), Date.now())
    ) {
      await refreshAll(
        [args.source],
        args.simulateFail ? args.source : undefined,
      ).catch(() => undefined);
    }
    const blank = Object.fromEntries(SOURCES.map((source) => [source, null]));
    return {
      ...blank,
      source: args.source,
      [args.source]: pickEntry(args.source),
      status: buildStatus(),
    } as RefreshSourceResult;
  },

  async getSourceData(args: {
    source: LazySource;
    force?: boolean;
    facilityType?: string;
  }): Promise<SourceDataResult> {
    loadMemory();
    const rec = memory.get(args.source);
    if (args.force || isStale(args.source, rec, Date.now())) {
      await refreshAll([args.source]).catch(() => undefined);
    }
    const fresh = memory.get(args.source);
    const entry = {
      data: (fresh?.data ?? null) as never,
      sourceUpdatedAt: fresh?.sourceUpdatedAt ?? null,
      fetchedAt: fresh?.fetchedAt ?? null,
      error: fresh?.error ?? null,
      route: fresh?.route ?? ("direct" as const),
      archiveTime: fresh?.archiveTime ?? null,
    };
    let facilitiesResult: SourceEntry<FacilitiesShape> | null =
      args.source === "facilities"
        ? (entry as SourceEntry<FacilitiesShape>)
        : null;
    if (facilitiesResult?.data && args.facilityType) {
      facilitiesResult = {
        ...facilitiesResult,
        data: {
          ...facilitiesResult.data,
          items: facilitiesResult.data.items.filter(
            (i) => i.type === args.facilityType,
          ),
        },
      };
    }
    return {
      source: args.source,
      facilities: facilitiesResult,
      pricewatch:
        args.source === "pricewatch"
          ? (entry as SourceEntry<PriceWatchShape>)
          : null,
      culture:
        args.source === "culture" ? (entry as SourceEntry<CultureShape>) : null,
      programmes:
        args.source === "programmes"
          ? (entry as SourceEntry<ProgrammesShape>)
          : null,
    };
  },

  async tdasRoute(args: {
    fromLat: number;
    fromLng: number;
    toLat: number;
    toLng: number;
    departIn?: 0 | 15 | 30 | 45 | 60 | 75 | 90;
  }): Promise<{ ok: boolean; route: TdasRouteShape | null; error: string | null }> {
    try {
      const route = await queryTdasRoute(
        { lat: args.fromLat, lng: args.fromLng },
        { lat: args.toLat, lng: args.toLng },
        args.departIn ?? 0,
        new AbortController().signal,
      );
      return { ok: true, route, error: null };
    } catch (e) {
      return {
        ok: false,
        route: null,
        error: e instanceof Error ? e.message : "TDAS query failed",
      };
    }
  },

  async setPrefs(args: {
    lang?: "zh" | "en";
    fontSize?: "s" | "m" | "l";
    favourites?: FavouritesShape;
    settings?: SettingsShape;
  }): Promise<{ ok: boolean }> {
    const cur = loadPrefs();
    const next: Prefs = {
      lang: args.lang ?? cur.lang,
      fontSize: args.fontSize ?? cur.fontSize,
      favourites: args.favourites ?? cur.favourites,
      settings: args.settings ?? cur.settings,
    };
    prefsCache = next;
    // Persist; a storage failure throws so the UI shows its
    // "settings could not be saved" toast instead of silently
    // losing them on next open (memory copy still applies now).
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    return { ok: true };
  },
};

// Type helpers kept from the RPC client so lib.ts compiles unchanged:
//   type Dash = ApiResponse<typeof api, "getDashboard">;
export type ApiResponse<
  T,
  K extends keyof T,
> = T[K] extends (...args: never[]) => Promise<infer R> ? R : never;
export type ApiRequest<
  T,
  K extends keyof T,
> = T[K] extends (args: infer A) => Promise<unknown> ? A : never;

// STALE_MS is part of the ported staleness logic (fast-source budget
// inside STALE_BY_SOURCE); re-exported for parity checks.
export { STALE_MS };
