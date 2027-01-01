// Additional live feeds for v2026.12.31-2, each verified live 2026-12-31.
// Every fetcher returns normalized bilingual data plus the source's own
// update time (null when the feed carries none — never invented).

const FETCH_TIMEOUT_MS = 20_000;
// GitHub port: the server version sent a custom User-Agent header;
// browsers forbid setting it, so it is dropped (fetchBytes and the
// TDAS POST below). Everything else in this file is unchanged.

export interface SourceResult {
  data: unknown;
  sourceUpdatedAt: string | null;
  // GitHub port only: "archive" when any of the source's files came
  // from the DATA.GOV.HK Historical Archive route below (archiveTime
  // is the newest snapshot time used, HKT ISO). Absent = direct.
  route?: "direct" | "archive" | "snapshot";
  archiveTime?: string | null;
}

export interface BiPair {
  zh: string;
  en: string;
}

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;
const LATIN_WORD_RE = /[A-Za-z]{3,}/;

/**
 * Pair a Chinese and an English string from a source, honestly.
 * - One side missing: the other side is shown with an explicit
 *   「只有英文」 / "(Chinese only)" label instead of silently mixing
 *   languages (v2026.12.31-6, after English-only FEHD toilet names
 *   surfaced at the top of the Chinese facilities list).
 * - Both sides present but the zh field is English-only text that
 *   differs from the en field, or the en field still contains Chinese:
 *   labelled as single-language / partly Chinese only.
 * - Swapped fields (zh field holds English, en field holds Chinese,
 *   seen in the EV charger list) are swapped back.
 * - The same string in both source fields (proper names like
 *   "Baker's Choice", "K11", codes, numbers) is the official name in
 *   both languages and is left unlabelled.
 */
export function biPair(zhRaw: string, enRaw: string): BiPair {
  const zh = (zhRaw ?? "").trim();
  const en = (enRaw ?? "").trim();
  if (zh && en) {
    const zhEnglishOnly = !CJK_RE.test(zh) && LATIN_WORD_RE.test(zh);
    const enChineseOnly = CJK_RE.test(en) && !LATIN_WORD_RE.test(en);
    if (zhEnglishOnly && enChineseOnly) return { zh: en, en: zh };
    if (zh === en) {
      // Same Chinese (or mixed) string in both source fields — e.g. an
      // LCSD programme whose English title field repeats the Chinese
      // title. English mode labels it instead of silently showing
      // Chinese. Same English string in both fields is left alone:
      // those are overwhelmingly proper names (brands, buildings).
      if (CJK_RE.test(zh) && !/Chinese only/i.test(en)) {
        return {
          zh,
          en: LATIN_WORD_RE.test(en)
            ? `${en} (partly Chinese only)`
            : `${en} (Chinese only)`,
        };
      }
      return { zh, en };
    }
    let outZh = zh;
    let outEn = en;
    if (zhEnglishOnly) outZh = `${zh}（只有英文）`;
    const cjkCount = (en.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length;
    if (
      cjkCount >= 2 &&
      !/not available in English|no .* in English|Chinese only/i.test(en)
    ) {
      outEn = `${en} (partly Chinese only)`;
    }
    return { zh: outZh, en: outEn };
  }
  if (zh) {
    return { zh, en: CJK_RE.test(zh) ? `${zh} (Chinese only)` : zh };
  }
  if (en) {
    return { zh: LATIN_WORD_RE.test(en) ? `${en}（只有英文）` : en, en };
  }
  return { zh: "", en: "" };
}

export async function fetchBytes(
  url: string,
  signal: AbortSignal,
  opts: { timeoutMs?: number; attempts?: number } = {},
): Promise<ArrayBuffer> {
  // Same-origin snapshot mirror first (v20270101f): files whose hosts
  // block browser fetches are mirrored by GitHub Actions every
  // 15 minutes into the hk-live-data repo (tools/snapshot.mjs there;
  // ./data/ is the legacy in-repo mirror, kept as fallback until the
  // cleanup commit removes it). Then the Historical Archive
  // route, then a direct attempt (freshest if the host ever allows
  // browser fetches). Same bytes, same parsers — only the route is a
  // platform adaptation, labelled with the snapshot time.
  const errors: string[] = [];
  if (mirrorKeyFor(url)) {
    try {
      return await fetchViaMirror(url, signal, opts);
    } catch (e) {
      if (signal.aborted) throw e;
      errors.push(`snapshot: ${e instanceof Error ? e.message : "failed"}`);
    }
  }
  if (ARCHIVE_ROUTES[url]) {
    try {
      return await fetchViaArchive(url, signal, opts);
    } catch (e) {
      if (signal.aborted) throw e;
      errors.push(`archive: ${e instanceof Error ? e.message : "failed"}`);
    }
  }
  let lastError: unknown = null;
  const attempts = errors.length > 0 ? 1 : (opts.attempts ?? 2);
  const directTimeoutMs = errors.length > 0
    ? Math.min(opts.timeoutMs ?? FETCH_TIMEOUT_MS, 6_000)
    : (opts.timeoutMs ?? FETCH_TIMEOUT_MS);
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "*/*" },
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(directTimeoutMs),
        ]),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
      return await res.arrayBuffer();
    } catch (e) {
      lastError = e;
      if (signal.aborted) throw e;
      if (attempt + 1 < attempts) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }
  if (errors.length > 0) {
    throw new Error(
      `Fetch failed: ${url} (${errors.join("; ")}; direct: ${lastError instanceof Error ? lastError.message : "failed"})`,
    );
  }
  throw lastError instanceof Error ? lastError : new Error(`Fetch failed: ${url}`);
}

export async function fetchText2(
  url: string,
  signal: AbortSignal,
  opts: { timeoutMs?: number; attempts?: number } = {},
): Promise<string> {
  const buf = await fetchBytes(url, signal, opts);
  return new TextDecoder("utf-8").decode(buf);
}

export async function fetchJson2<T>(url: string, signal: AbortSignal): Promise<T> {
  return JSON.parse(await fetchText2(url, signal)) as T;
}

/* ------------- Same-origin snapshot mirror (GitHub port) -------------
 * The archive route above also fails from real browsers (verified
 * 2027-01-01 in cloud Chromium and on iPhone, despite curl showing
 * 200 + ACAO), so blocked files are mirrored same-origin instead:
 * GitHub Actions runs tools/snapshot.mjs every 15 minutes, fetching
 * the raw official files server-side into data/<key> plus
 * data/manifest.json (per-file fetchedAt/status/bytes). Since
 * v20270101f the mirror lives in its own repo (hk-live-data, same
 * dixonary-muse.github.io origin) so the ~96 snapshot commits a day
 * stay out of this code repo; the legacy ./data/ mirror in this repo
 * remains a fallback until its cleanup commit. The client fetches
 * the freshest available snapshot first and labels its time
 * (經 GitHub 快照取得，唔係即時); archive and direct remain fallbacks.
 * Keys must match tools/snapshot.mjs in hk-live-data. */
export const MIRROR_KEYS: Record<string, string> = {
  "https://www.aqhi.gov.hk/epd/ddata/html/out/aqhi_ind_rss_ChT.xml": "aqhi-cht.xml",
  "https://www.aqhi.gov.hk/epd/ddata/html/out/aqhi_ind_rss_Eng.xml": "aqhi-eng.xml",
  "https://www.aqhi.gov.hk/epd/ddata/html/out/24pc_Eng.xml": "pollutants-eng.xml",
  "https://www.aqhi.gov.hk/epd/ddata/html/out/24pc_ChT.xml": "pollutants-cht.xml",
  "https://data.weather.gov.hk/weatherAPI/hko_data/F3/Gridded_rainfall_nowcast.csv": "rain-nowcast.csv",
  "https://data.weather.gov.hk/weatherAPI/hko_data/tide/ALL_en.csv": "tide.csv",
  "https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather/latest_10min_wind.csv": "wind-en.csv",
  "https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather/latest_10min_wind_uc.csv": "wind-tc.csv",
  "https://www.csb.gov.hk/datagovhk/gov-vacancies/gov-job-vacancies-tc.json": "vacancies-tc.json",
  "https://www.csb.gov.hk/datagovhk/gov-vacancies/gov-job-vacancies-en.json": "vacancies-en.json",
  "https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeR.json": "boundary-r.json",
  "https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeV.json": "boundary-v.json",
  "https://resource.data.one.gov.hk/td/psiparkingspaces/spaceinfo/parkingspaces.csv": "street-info.csv",
  "https://resource.data.one.gov.hk/td/psiparkingspaces/occupancystatus/occupancystatus.csv": "street-occupancy.csv",
  "https://data.nmospiot.gov.hk/api/pvds/Download/parkingspace": "sensor-info.json",
  "https://data.nmospiot.gov.hk/api/pvds/Download/occupancystatus": "sensor-occupancy.json",
  "https://www.cfs.gov.hk/filemanager/foodalert/tc_chi/foodalert_datagovhk.xml": "food-tc.xml",
  "https://www.cfs.gov.hk/filemanager/foodalert/english/foodalert_datagovhk.xml": "food-en.xml",
  "https://cd.epic.epd.gov.hk/beachpsi/tc/beach2.rss": "beach-tc.rss",
  "https://cd.epic.epd.gov.hk/beachpsi/en/beach2.rss": "beach-en.rss",
  "https://www.1823.gov.hk/common/ical/en.json": "holidays-en.json",
  "https://www.1823.gov.hk/common/ical/tc.json": "holidays-tc.json",
  "https://www.consumer.org.hk/pricewatch/oilwatch/opendata/oilprice.json": "fuel.json",
  "https://online-price-watch.consumer.org.hk/opw/opendata/pricewatch.json": "pricewatch.json",
  "https://www.lcsd.gov.hk/datagovhk/event/events.xml": "culture-events.xml",
  "https://www.lcsd.gov.hk/datagovhk/event/venues.xml": "culture-venues.xml",
  "https://www.lcsd.gov.hk/datagovhk/event/eventDates.xml": "culture-dates.xml",
  "https://www.info.gov.hk/gia/rss/general_en.xml": "press-en.xml",
  "https://www.info.gov.hk/gia/rss/general_zh.xml": "press-zh.xml",
  "https://www.rvd.gov.hk/datagovhk/1.4M.csv": "property-price.csv",
  "https://www.rvd.gov.hk/datagovhk/1.3M.csv": "property-rent.csv",
  "https://www.rvd.gov.hk/datagovhk/7.3.csv": "property-sales.csv",
  "https://www.chp.gov.hk/files/misc/statistics-gvp.csv": "vaccination.csv",
  "https://www.chp.gov.hk/files/misc/detection_of_influenza_viruses_in_respiratory_specimens_in_2026_en.csv": "resp-flu-2026.csv",
  "https://www.chp.gov.hk/files/misc/detection_of_other_respiratory_viruses_in_respiratory_specimens_in_2026_en.csv": "resp-other-2026.csv",
  "https://www.chp.gov.hk/files/misc/detection_of_influenza_viruses_in_respiratory_specimens_in_2027_en.csv": "resp-flu-2027.csv",
  "https://www.chp.gov.hk/files/misc/detection_of_other_respiratory_viruses_in_respiratory_specimens_in_2027_en.csv": "resp-other-2027.csv",
  "https://www.esd.wsd.gov.hk/wsms_open_data/WSMS_OPEN_DATA(all).csv": "water.csv",
  "https://www.mardep.gov.hk/e_files/en/opendata/arrival_en.csv": "crossferry-arrival-en.csv",
  "https://www.mardep.gov.hk/e_files/hk/opendata/arrival_tc.csv": "crossferry-arrival-tc.csv",
  "https://www.mardep.gov.hk/e_files/en/opendata/depart_en.csv": "crossferry-depart-en.csv",
  "https://www.mardep.gov.hk/e_files/hk/opendata/depart_tc.csv": "crossferry-depart-tc.csv",
  "https://www.censtatd.gov.hk/api/get.php?id=510-60001&lang=en&full_series=1": "stats-cpi.json",
  "https://www.censtatd.gov.hk/api/get.php?id=510-60002&lang=en&full_series=1": "stats-underlying.json",
  "https://www.censtatd.gov.hk/api/get.php?id=210-06101&lang=en&full_series=1": "stats-labour.json",
  "https://www.censtatd.gov.hk/api/get.php?id=110-01001&lang=en&full_series=1": "stats-population.json",
  "https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/activity-prog/file": "programmes.json",
  "https://www.fehd.gov.hk/english/map/fehd_map_e.xml": "fehd-toilets-en.xml",
  "https://www.fehd.gov.hk/tc_chi/map/fehd_map_c.xml": "fehd-toilets-tc.xml",
  "https://www.fehd.gov.hk/english/licensing/license/text/LP_Restaurants_EN.XML": "restaurants-en.xml",
  "https://www.fehd.gov.hk/tc_chi/licensing/license/text/LP_Restaurants_TC.XML": "restaurants-tc.xml",
  "https://www.drugoffice.gov.hk/eps/psi/LicPharmacyList.xml": "pharmacy.xml",
};

export function mirrorKeyFor(url: string): string | null {
  if (MIRROR_KEYS[url]) return MIRROR_KEYS[url];
  if (/URBTIX_eventBatch_\d{8}\.xml$/.test(url)) return "urbtix.xml";
  if (url.startsWith("https://api.clp.com.hk/")) return "clp.json";
  return null;
}

interface MirrorManifest {
  generatedAt?: string;
  files?: Record<
    string,
    { fetchedAt?: string | null; status?: string; bytes?: number | null }
  >;
}

/* Mirror bases in preference order: the hk-live-data repo (same
 * origin) first, then this repo's legacy ./data/. The freshest
 * manifest entry wins, so a stalled loop on either side falls back
 * to the other instead of serving older data. */
const MIRROR_BASES: string[] = [
  "https://dixonary-muse.github.io/hk-live-data/data/",
];

function mirrorBases(): string[] {
  return [...MIRROR_BASES, new URL("data/", window.location.href).href];
}

/* GitHub Pages serves data/ with Cache-Control: max-age=600, and the
 * CDN ignores the browser's cache:"no-store" — a fresh snapshot commit
 * stayed invisible for up to 10 minutes (Dixon saw the 17:34 snapshot
 * at 17:52 after the 17:49 commit). Bust the CDN cache with a 5-minute
 * bucket query: worst-case staleness ~5 minutes, while repeated loads
 * inside one bucket still share the CDN/browser cache entry. */
function mirrorBucket(): number {
  return Math.floor(Date.now() / 300_000);
}
function mirrorUrl(base: string, key: string): URL {
  const u = new URL(key, base);
  u.searchParams.set("t", String(mirrorBucket()));
  return u;
}

const mirrorManifestPromises = new Map<
  string,
  Promise<MirrorManifest | null>
>();
function loadMirrorManifest(base: string): Promise<MirrorManifest | null> {
  // Keyed by bucket too: a successful manifest must not be pinned for
  // the whole session, or the 5-minute auto-refresh never sees newer
  // snapshots.
  const cacheKey = `${base}|${mirrorBucket()}`;
  let promise = mirrorManifestPromises.get(cacheKey);
  if (!promise) {
    promise = (async () => {
      try {
        const res = await fetch(mirrorUrl(base, "manifest.json"), {
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) return null;
        return (await res.json()) as MirrorManifest;
      } catch {
        return null;
      }
    })();
    mirrorManifestPromises.set(cacheKey, promise);
    // A failed manifest load should not poison the whole session:
    // allow the next refresh round to try again.
    promise.then((m) => {
      if (!m) mirrorManifestPromises.delete(cacheKey);
    });
  }
  return promise;
}

export async function fetchViaMirror(
  url: string,
  signal: AbortSignal,
  opts: { timeoutMs?: number } = {},
): Promise<ArrayBuffer> {
  const key = mirrorKeyFor(url);
  if (!key) throw new Error(`No snapshot mirror for ${url}`);
  const bases = mirrorBases();
  const manifests = await Promise.all(bases.map(loadMirrorManifest));
  const candidates = bases
    .map((base, i) => ({ base, entry: manifests[i]?.files?.[key] }))
    .filter(
      (c): c is { base: string; entry: NonNullable<typeof c.entry> } =>
        Boolean(c.entry && c.entry.status !== "error" && c.entry.fetchedAt),
    )
    .sort((a, b) =>
      String(b.entry.fetchedAt).localeCompare(String(a.entry.fetchedAt)),
    );
  if (candidates.length === 0) {
    throw new Error(`no snapshot for ${key}`);
  }
  const timeoutMs = Math.max(opts.timeoutMs ?? FETCH_TIMEOUT_MS, 30_000);
  let lastError: unknown = null;
  for (const { base, entry } of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(mirrorUrl(base, key), {
          cache: "no-store",
          signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${base}${key}`);
        const buf = await res.arrayBuffer();
        if (buf.byteLength === 0) throw new Error(`empty snapshot ${base}${key}`);
        archiveHits.set(url, { route: "snapshot", time: entry.fetchedAt! });
        return buf;
      } catch (e) {
        lastError = e;
        if (signal.aborted) throw e;
        if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`snapshot fetch failed for ${key}`);
}

/* ------------- Historical Archive rescue route (GitHub port) -------------
 * 17 of the 40 sources publish files whose hosts send no
 * Access-Control-Allow-Origin, so a browser cannot fetch them directly
 * (the Muse version fetches them server-side). The same official files
 * are archived by DATA.GOV.HK: app.data.gov.hk serves get-file snapshots
 * with ACAO, including today's at the exact snapshot minute, and
 * list-file-versions for yesterday (start/end = today is rejected).
 * So each blocked file keeps its direct attempt first, then falls back
 * to the archive: probe today's candidate snapshot minutes from the
 * file's known cadence (capped), else list yesterday's versions and
 * take the latest. Same bytes, same parsers — only the fetch route is
 * a platform adaptation. Archive data is labelled with its snapshot
 * time on the card footer and never presented as real-time; boundary
 * queues and street occupancy are suppressed when the snapshot is too
 * old to show honestly (see fetchBoundary / fetchStreetParking).
 * Evidence: workspace/proactivity/2027-01-01-dashboard-cors-rescue/. */

type ArchiveCadence =
  | { kind: "hourly"; minutes: number[] }
  | { kind: "grid"; stepMin: number; offsets: number[] }
  | { kind: "fixed"; times: [number, number][] }
  | { kind: "daily" };

const HOURLY_5_10: ArchiveCadence = { kind: "hourly", minutes: [5, 6, 7, 8, 9, 10] };
const DAILY: ArchiveCadence = { kind: "daily" };

export const ARCHIVE_ROUTES: Record<string, ArchiveCadence> = {
  // Near-live (archive cadence minutes-to-hourly)
  "https://www.aqhi.gov.hk/epd/ddata/html/out/aqhi_ind_rss_ChT.xml": HOURLY_5_10,
  "https://www.aqhi.gov.hk/epd/ddata/html/out/aqhi_ind_rss_Eng.xml": HOURLY_5_10,
  "https://www.aqhi.gov.hk/epd/ddata/html/out/24pc_Eng.xml": HOURLY_5_10,
  "https://www.aqhi.gov.hk/epd/ddata/html/out/24pc_ChT.xml": HOURLY_5_10,
  "https://data.weather.gov.hk/weatherAPI/hko_data/F3/Gridded_rainfall_nowcast.csv":
    { kind: "grid", stepMin: 15, offsets: [0, 1, 2] },
  "https://data.weather.gov.hk/weatherAPI/hko_data/tide/ALL_en.csv":
    { kind: "grid", stepMin: 5, offsets: [0, 1] },
  "https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather/latest_10min_wind.csv":
    { kind: "grid", stepMin: 10, offsets: [8, 9, 0] },
  "https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather/latest_10min_wind_uc.csv":
    { kind: "grid", stepMin: 10, offsets: [8, 9, 0] },
  "https://www.csb.gov.hk/datagovhk/gov-vacancies/gov-job-vacancies-tc.json":
    { kind: "hourly", minutes: [7, 8, 9, 10, 11] },
  "https://www.csb.gov.hk/datagovhk/gov-vacancies/gov-job-vacancies-en.json":
    { kind: "hourly", minutes: [7, 8, 9, 10, 11] },
  // Fixed-times (boundary queues; suppressed when >1 h old)
  "https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeR.json":
    { kind: "fixed", times: [[0, 15], [6, 45], [7, 15], [22, 15], [22, 45]] },
  "https://secure1.info.gov.hk/immd/mobileapps/2bb9ae17/data/CPQueueTimeV.json":
    { kind: "fixed", times: [[0, 15], [6, 45], [7, 15], [22, 15], [22, 45]] },
  // Daily / slower (deterministic list route; labelled snapshot time)
  "https://resource.data.one.gov.hk/td/psiparkingspaces/spaceinfo/parkingspaces.csv": DAILY,
  "https://resource.data.one.gov.hk/td/psiparkingspaces/occupancystatus/occupancystatus.csv": DAILY,
  "https://data.nmospiot.gov.hk/api/pvds/Download/parkingspace": DAILY,
  "https://data.nmospiot.gov.hk/api/pvds/Download/occupancystatus": DAILY,
  "https://www.cfs.gov.hk/filemanager/foodalert/tc_chi/foodalert_datagovhk.xml": DAILY,
  "https://www.cfs.gov.hk/filemanager/foodalert/english/foodalert_datagovhk.xml": DAILY,
  "https://cd.epic.epd.gov.hk/beachpsi/tc/beach2.rss": DAILY,
  "https://cd.epic.epd.gov.hk/beachpsi/en/beach2.rss": DAILY,
  "https://www.1823.gov.hk/common/ical/en.json": DAILY,
  "https://www.1823.gov.hk/common/ical/tc.json": DAILY,
  "https://www.consumer.org.hk/pricewatch/oilwatch/opendata/oilprice.json": DAILY,
  "https://online-price-watch.consumer.org.hk/opw/opendata/pricewatch.json": DAILY,
  "https://www.lcsd.gov.hk/datagovhk/event/events.xml": DAILY,
  "https://www.lcsd.gov.hk/datagovhk/event/venues.xml": DAILY,
  "https://www.lcsd.gov.hk/datagovhk/event/eventDates.xml": DAILY,
  "https://www.info.gov.hk/gia/rss/general_en.xml": DAILY,
  "https://www.info.gov.hk/gia/rss/general_zh.xml": DAILY,
  "https://www.rvd.gov.hk/datagovhk/1.4M.csv": DAILY,
  "https://www.rvd.gov.hk/datagovhk/1.3M.csv": DAILY,
  "https://www.rvd.gov.hk/datagovhk/7.3.csv": DAILY,
  "https://www.chp.gov.hk/files/misc/statistics-gvp.csv": DAILY,
  "https://www.chp.gov.hk/files/misc/detection_of_influenza_viruses_in_respiratory_specimens_in_2026_en.csv": DAILY,
  "https://www.chp.gov.hk/files/misc/detection_of_other_respiratory_viruses_in_respiratory_specimens_in_2026_en.csv": DAILY,
  "https://www.chp.gov.hk/files/misc/detection_of_influenza_viruses_in_respiratory_specimens_in_2027_en.csv": DAILY,
  "https://www.chp.gov.hk/files/misc/detection_of_other_respiratory_viruses_in_respiratory_specimens_in_2027_en.csv": DAILY,
};

// Archive snapshot time (HKT ISO) of the most recent archive fetch per
// URL, so the owning fetcher can label its result. URLs are unique per
// source, so parallel sources never claim each other's hits.
const archiveHits = new Map<string, { route: "archive" | "snapshot"; time: string }>();
// Snapshot minutes already probed 404 this session, per URL — refreshes
// do not re-probe known-missing minutes.
const archiveMisses = new Map<string, Set<string>>();

export function peekArchiveHit(url: string): string | null {
  return archiveHits.get(url)?.time ?? null;
}

export function peekRouteHit(
  url: string,
): { route: "archive" | "snapshot"; time: string } | null {
  return archiveHits.get(url) ?? null;
}

/** Attach route/archiveTime to a fetcher result from its files' hits. */
export function withArchiveRoute(result: SourceResult, urls: string[]): SourceResult {
  const hits = urls
    .map((u) => archiveHits.get(u))
    .filter((v): v is { route: "archive" | "snapshot"; time: string } => Boolean(v))
    .sort((a, b) => a.time.localeCompare(b.time));
  for (const u of urls) archiveHits.delete(u);
  if (hits.length === 0) return result;
  const archiveTime = hits.at(-1)?.time ?? null;
  return {
    ...result,
    route: hits.some((h) => h.route === "snapshot") ? "snapshot" : "archive",
    archiveTime,
    sourceUpdatedAt: result.sourceUpdatedAt ?? archiveTime,
  };
}

const pad2 = (n: number) => String(n).padStart(2, "0");
/** HKT wall-clock parts for a Date (archive stamps are HKT). */
function hkParts(d: Date): { y: number; m: number; day: number; hh: number; mm: number } {
  const hk = new Date(d.getTime() + 8 * 3600 * 1000);
  return {
    y: hk.getUTCFullYear(),
    m: hk.getUTCMonth() + 1,
    day: hk.getUTCDate(),
    hh: hk.getUTCHours(),
    mm: hk.getUTCMinutes(),
  };
}
function stampOf(d: Date): string {
  const p = hkParts(d);
  return `${p.y}${pad2(p.m)}${pad2(p.day)}-${pad2(p.hh)}${pad2(p.mm)}`;
}
function isoOfStamp(stamp: string): string {
  return `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${stamp.slice(9, 11)}:${stamp.slice(11, 13)}:00+08:00`;
}

/** Today's candidate snapshot stamps, newest first, capped. */
function archiveCandidates(cadence: ArchiveCadence, now: Date): string[] {
  const p = hkParts(now);
  const at = (hh: number, mm: number) =>
    new Date(Date.UTC(p.y, p.m - 1, p.day, hh, mm) - 8 * 3600 * 1000);
  const out: Date[] = [];
  if (cadence.kind === "hourly") {
    // Typical snapshot minute first within each hour (AQHI archives
    // at :08, vacancies at :09): sequential probing then usually
    // hits on the first or second candidate instead of walking down
    // from :10 through guaranteed misses.
    const typicalMinute =
      cadence.minutes[Math.floor(cadence.minutes.length / 2)] ?? 7;
    const orderedMinutes = [...cadence.minutes].sort(
      (a, b) =>
        Math.abs(a - typicalMinute) - Math.abs(b - typicalMinute) || b - a,
    );
    for (let h = 0; h < 2; h++) {
      for (const m of orderedMinutes) {
        const t = at(p.hh - h, m);
        if (t <= now) out.push(t);
      }
    }
    // This hour's typical minute, then last hour's, then the rest:
    // on a crawler-lag hour the previous snapshot is found second
    // instead of after six guaranteed misses.
    const typicalStamps = [at(p.hh, typicalMinute), at(p.hh - 1, typicalMinute)]
      .filter((t) => t <= now)
      .map((t) => t.getTime());
    out.sort((a, b) => {
      const ai = typicalStamps.indexOf(a.getTime());
      const bi = typicalStamps.indexOf(b.getTime());
      if (ai !== -1 || bi !== -1) {
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      }
      return 0;
    });
    // Keep the primary candidates, then crawler-lag backfill: one
    // probe per earlier hour at the cadence's typical minute (e.g.
    // vacancies snapshots stopped after 08:09 on 2027-01-01; that
    // morning snapshot is still today's freshest). The previous
    // hour's typical minute is always included — it is the likeliest
    // hit when this hour's snapshot has not landed yet.
    out.splice(6);
    for (let h = 1; h < 6; h++) {
      const t = at(p.hh - h, typicalMinute);
      if (t <= now && !out.some((d) => d.getTime() === t.getTime())) {
        out.push(t);
      }
    }
  } else if (cadence.kind === "grid") {
    const baseMin = p.mm - (p.mm % cadence.stepMin);
    for (let k = 0; k < 6; k++) {
      for (const o of [...cadence.offsets].sort((a, b) => b - a)) {
        const t = at(p.hh, baseMin - k * cadence.stepMin + o);
        if (t <= now) out.push(t);
      }
    }
  } else if (cadence.kind === "fixed") {
    for (const [hh, mm] of cadence.times) {
      const t = at(hh, mm);
      if (t <= now) out.push(t);
    }
    out.sort((a, b) => b.getTime() - a.getTime());
  }
  return [...new Set(out.map(stampOf))].slice(0, 10);
}

function archiveCacheKey(url: string): string {
  let h = 5381;
  for (let i = 0; i < url.length; i++) h = ((h << 5) + h + url.charCodeAt(i)) >>> 0;
  return `hk-live-dashboard-archive-${h.toString(36)}`;
}

/* Archive request scheduler (v20270101b, cap lowered in
 * v20270101c). app.data.gov.hk is
 * HTTP/1.1, so Chromium allows ~6 connections to it; the first
 * version fired up to 10 candidate probes per file in parallel —
 * ~70 archive requests at once from the first six sources, 160 over
 * a full load. Queued requests burned their AbortSignal.timeout
 * budget waiting for a connection, so in a real browser the rescued
 * cards timed out in the queue and showed errors, while a jsdom
 * simulation with no connection limit passed 34/40. Every archive
 * request now goes through this scheduler: at most 3 in flight
 * (below the browser's ~6 per-host limit — under load the archive
 * host intermittently closes connections without responding, and
 * fewer concurrent requests plus same-stamp retries below ride
 * that out), and
 * the timeout clock starts when the request is actually dispatched,
 * not while it waits its turn. Probing below is sequential
 * newest-first and stops at the first hit, so a typical file costs
 * ~3 requests instead of 10 fired blind. */
const ARCHIVE_MAX_CONCURRENT = 3;
let archiveActive = 0;
// Two lanes: deterministic requests (version list, known-stamp
// get-file) jump ahead of speculative candidate probes, so daily
// cards are not stuck behind near-live probing.
const archiveWaiters: Array<{ grant: () => void; priority: boolean }> = [];

async function archiveAcquire(
  signal: AbortSignal,
  priority: boolean,
): Promise<void> {
  if (archiveActive < ARCHIVE_MAX_CONCURRENT) {
    archiveActive++;
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const entry = {
      priority,
      grant: () => {
        signal.removeEventListener("abort", onAbort);
        archiveActive++;
        resolve();
      },
    };
    const onAbort = () => {
      const i = archiveWaiters.indexOf(entry);
      if (i >= 0) archiveWaiters.splice(i, 1);
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (priority) {
      const firstNormal = archiveWaiters.findIndex((w) => !w.priority);
      if (firstNormal === -1) archiveWaiters.push(entry);
      else archiveWaiters.splice(firstNormal, 0, entry);
    } else {
      archiveWaiters.push(entry);
    }
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
}

function archiveRelease(): void {
  archiveActive--;
  archiveWaiters.shift()?.grant();
}

/** One scheduled archive request; the slot is held until the body is
 *  fully read so large snapshots count against the cap too. */
async function archiveRequest(
  url: string,
  signal: AbortSignal,
  timeoutMs: number,
  priority = false,
): Promise<{ status: number; buf: ArrayBuffer }> {
  await archiveAcquire(signal, priority);
  try {
    const res = await fetch(url, {
      headers: { Accept: "*/*" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
    return { status: res.status, buf: await res.arrayBuffer() };
  } finally {
    archiveRelease();
  }
}

export async function archiveGetFile(
  url: string,
  stamp: string,
  signal: AbortSignal,
  timeoutMs: number = FETCH_TIMEOUT_MS,
  priority = false,
): Promise<ArrayBuffer | null> {
  const { status, buf } = await archiveRequest(
    `https://app.data.gov.hk/v1/historical-archive/get-file?time=${stamp}&url=${encodeURIComponent(url)}`,
    signal,
    timeoutMs,
    priority,
  );
  if (status === 404) return null;
  if (status < 200 || status >= 300) {
    throw new Error(`HTTP ${status} from app.data.gov.hk`);
  }
  return buf;
}

/** Retryable archive failure: connection closed without response
 *  (browser "Failed to fetch"), timeout, or 429/5xx. A 404 is a
 *  definitive miss (archiveGetFile returns null) and is never
 *  retried; other 4xx are definitive too. */
function isRetryableArchiveError(e: unknown): boolean {
  if (e instanceof Error) {
    const m = /^HTTP (\d+) from app\.data\.gov\.hk$/.exec(e.message);
    if (m) {
      const status = Number(m[1]);
      return status === 429 || status >= 500;
    }
  }
  return true; // network error / timeout / aborted body read
}

const archiveSleep = (ms: number) =>
  new Promise((r) => setTimeout(r, ms));

/** get-file with same-stamp retries on network failure
 *  (v20270101c). Under load app.data.gov.hk intermittently closes
 *  the connection without responding; the same stamp succeeds
 *  seconds later. The old code treated that as a candidate miss
 *  and burned the next stamps the same way, so whole cards
 *  errored in a real browser. Only a 404 returns null (a true
 *  miss, safe to session-cache); network failures are retried
 *  here and never recorded as misses. */
export async function archiveGetFileRetry(
  url: string,
  stamp: string,
  signal: AbortSignal,
  timeoutMs: number = FETCH_TIMEOUT_MS,
  priority = false,
): Promise<ArrayBuffer | null> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await archiveGetFile(url, stamp, signal, timeoutMs, priority);
    } catch (e) {
      if (signal.aborted) throw e;
      lastError = e;
      if (!isRetryableArchiveError(e) || attempt === 2) throw e;
      await archiveSleep(attempt === 0 ? 1000 : 3000);
      if (signal.aborted) throw e;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Archive get-file failed");
}

/** Normalise one archive timestamp to "YYYYMMDD-HHMM", or null.
 *  The list endpoint has been observed returning both
 *  "20261231-2307" strings and bare 202612312307 numbers (and
 *  get-file URLs / filenames embedding either form); accept all. */
export function normalizeArchiveStamp(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    value = String(Math.trunc(value));
  }
  if (typeof value !== "string") return null;
  const dashed = /(\d{8})-(\d{4})/.exec(value);
  if (dashed) return `${dashed[1]}-${dashed[2]}`;
  const bare = /^(\d{8})(\d{4})$/.exec(value.trim());
  if (bare) return `${bare[1]}-${bare[2]}`;
  // get-file URL: ...?time=20261231-2307&... or time=202612312307
  const inUrl = /[?&]time=(\d{8})-?(\d{4})/.exec(value);
  if (inUrl) return `${inUrl[1]}-${inUrl[2]}`;
  return null;
}

/** Extract every snapshot stamp from a list-file-versions payload,
 *  tolerating both observed shapes:
 *  - { timestamps: ["20261231-2307", ...],
 *      "latest-file-before-start-date": { timestamp: "20261231-2307" } }
 *  - { timestamps: [202612312307, ...],
 *      "latest-file-before": { url: "...get-file?time=...",
 *                              timestamp: 202612312307 },
 *      "data-files": ["...get-file?time=...", ...] }
 *  Date-only entries (zip bundles, "20261231") carry no HHMM and
 *  are rejected by normalizeArchiveStamp. */
export function parseArchiveVersionStamps(payload: unknown): string[] {
  const stamps = new Set<string>();
  const add = (v: unknown) => {
    const stamp = normalizeArchiveStamp(v);
    if (stamp) stamps.add(stamp);
  };
  const addEntry = (v: unknown) => {
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      add(o.timestamp);
      add(o.url);
      add(o.filename);
    } else {
      add(v);
    }
  };
  if (payload && typeof payload === "object") {
    const o = payload as Record<string, unknown>;
    if (Array.isArray(o.timestamps)) o.timestamps.forEach(addEntry);
    if (Array.isArray(o["data-files"])) o["data-files"].forEach(addEntry);
    addEntry(o["latest-file-before"]);
    addEntry(o["latest-file-before-start-date"]);
    add(o["latest-doc-date-before-start-date"]);
  }
  return [...stamps].sort();
}

/** list-file-versions for one day, through the same scheduler
 *  (it used to queue behind the probe storm and time out).
 *  Returns normalised snapshot stamps, oldest first. Retries
 *  connection-close/5xx with backoff (v20270101c); a 400 (e.g.
 *  start=end=today) is definitive and not retried. */
export async function archiveListVersions(
  url: string,
  day: string,
  signal: AbortSignal,
): Promise<string[]> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { status, buf } = await archiveRequest(
        `https://app.data.gov.hk/v1/historical-archive/list-file-versions?start=${day}&end=${day}&url=${encodeURIComponent(url)}`,
        signal,
        FETCH_TIMEOUT_MS,
        true,
      );
      if (status < 200 || status >= 300) {
        throw new Error(`HTTP ${status} from app.data.gov.hk`);
      }
      return parseArchiveVersionStamps(
        JSON.parse(new TextDecoder("utf-8").decode(buf)) as unknown,
      );
    } catch (e) {
      lastError = e;
      if (signal.aborted) throw e;
      if (!isRetryableArchiveError(e) || attempt === 2) throw e;
      await archiveSleep(attempt === 0 ? 1000 : 3000);
      if (signal.aborted) throw e;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Archive version list failed");
}

/**
 * Fetch a blocked file's latest archived snapshot. Records the winning
 * snapshot time in archiveHits (and localStorage, so a refresh inside
 * the cadence window probes the known-good minute first).
 */
export async function fetchViaArchive(
  url: string,
  signal: AbortSignal,
  opts: { timeoutMs?: number } = {},
): Promise<ArrayBuffer> {
  const cadence = ARCHIVE_ROUTES[url];
  if (!cadence) throw new Error(`No archive route for ${url}`);
  const timeoutMs = opts.timeoutMs ?? FETCH_TIMEOUT_MS;
  const now = new Date();
  const misses = archiveMisses.get(url) ?? new Set<string>();
  archiveMisses.set(url, misses);
  const candidates = archiveCandidates(cadence, now).filter((s) => !misses.has(s));
  // Known-good snapshot from a previous load: probe it third, after
  // today's typical-minute candidates (freshness first) but inside
  // the probe cap and before the list fallback.
  try {
    const cached = window.localStorage.getItem(archiveCacheKey(url));
    if (cached && /^\d{8}-\d{4}$/.test(cached) && !candidates.includes(cached)) {
      candidates.splice(Math.min(2, candidates.length), 0, cached);
    }
  } catch {
    /* storage unavailable; probing still works */
  }
  let lastError: unknown = null;
  // Probe candidates sequentially, newest first, stopping at the
  // first hit (v20270101b; parallel probing flooded the archive
  // host's ~6 browser connections — see the scheduler note above).
  // The scheduler caps archive concurrency across all sources, so
  // sequential probing per file still overlaps between files.
  // Cap speculative probing at 6 stamps (typical minute current +
  // previous hour first); beyond that the deterministic list
  // fallback below is cheaper than more guesses.
  for (const stamp of candidates.slice(0, 6)) {
    let buf: ArrayBuffer | null = null;
    try {
      buf = await archiveGetFileRetry(url, stamp, signal, timeoutMs);
    } catch (e) {
      if (signal.aborted) throw e;
      lastError = e;
      continue;
    }
    if (buf) {
      archiveHits.set(url, { route: "archive", time: isoOfStamp(stamp) });
      try {
        window.localStorage.setItem(archiveCacheKey(url), stamp);
      } catch {
        /* best-effort */
      }
      return buf;
    }
    // Only a definitive 404 reaches here (network failures throw
    // after retries) — safe to session-cache as a miss.
    misses.add(stamp);
  }
  // Deterministic fallback (primary route for daily files): list
  // yesterday's versions, then the day before; latest-file-before
  // covers sparse files (holidays, property, healthx). Stamps are
  // normalised by archiveListVersions (both payload shapes). Try
  // the newest few stamps in case the very latest 404s.
  for (const offset of [-1, -2]) {
    try {
      const d = hkParts(new Date(now.getTime() + offset * 86400 * 1000));
      const day = `${d.y}${pad2(d.m)}${pad2(d.day)}`;
      const stamps = await archiveListVersions(url, day, signal);
      for (const stamp of stamps.slice(-3).reverse()) {
        if (misses.has(stamp)) continue;
        const buf = await archiveGetFileRetry(
          url,
          stamp,
          signal,
          timeoutMs,
          true,
        );
        if (buf) {
          archiveHits.set(url, { route: "archive", time: isoOfStamp(stamp) });
          try {
            window.localStorage.setItem(archiveCacheKey(url), stamp);
          } catch {
            /* best-effort */
          }
          return buf;
        }
        misses.add(stamp);
      }
    } catch (e) {
      if (signal.aborted) throw e;
      lastError = e;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`No archived snapshot for ${new URL(url).host}`);
}

export function decodeXml2(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
}

export function tagText2(block: string, tag: string): string {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block);
  return m ? decodeXml2(m[1] ?? "") : "";
}

/** Minimal RFC4180 CSV parser (quoted fields, embedded commas/newlines). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i] ?? "";
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || (row[0] ?? "") !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const num = (v: string | undefined): number | null => {
  if (v == null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
};

/* ------------------------- rainfall nowcast ------------------------- */
// HKO gridded rainfall nowcast: half-hourly accumulated rainfall forecast
// for the next 2 hours on a ~2 km grid, updated every 12 minutes.

export async function fetchRain(signal: AbortSignal): Promise<SourceResult> {
  // The nowcast CSV is ~1 MB from a slow host (30 s observed); give it a
  // longer single attempt so it does not time out at the default 20 s.
  const csv = await fetchText2(
    "https://data.weather.gov.hk/weatherAPI/hko_data/F3/Gridded_rainfall_nowcast.csv",
    signal,
    { timeoutMs: 55_000, attempts: 1 },
  );
  const rows = parseCsv(csv).slice(1);
  if (rows.length === 0) throw new Error("Rainfall nowcast returned no rows");
  const updatedRaw = rows[0]?.[0] ?? "";
  const toIso = (s: string) =>
    /^\d{12}$/.test(s)
      ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:00+08:00`
      : null;
  const ends = [...new Set(rows.map((r) => r[1] ?? ""))].sort();
  // Keep only the Hong Kong bounding box; grid points keyed by lat/lng with
  // one value per half-hour step.
  const grid = new Map<string, { lat: number; lng: number; values: (number | null)[] }>();
  const stepStats = ends.map(() => ({ max: 0, wet: 0, total: 0 }));
  for (const r of rows) {
    const lat = num(r[2]);
    const lng = num(r[3]);
    const v = num(r[4]);
    if (lat == null || lng == null) continue;
    if (lat < 22.13 || lat > 22.58 || lng < 113.82 || lng > 114.45) continue;
    const step = ends.indexOf(r[1] ?? "");
    if (step < 0) continue;
    const key = `${lat},${lng}`;
    let point = grid.get(key);
    if (!point) {
      point = { lat, lng, values: ends.map(() => null) };
      grid.set(key, point);
    }
    point.values[step] = v;
    const st = stepStats[step];
    if (st && v != null) {
      st.total++;
      if (v > st.max) st.max = v;
      if (v >= 0.1) st.wet++;
    }
  }
  if (grid.size === 0) throw new Error("Rainfall nowcast had no Hong Kong grid points");
  return withArchiveRoute({
    data: {
      steps: ends.map((end, i) => ({
        end: toIso(end),
        territoryMax: stepStats[i]?.max ?? 0,
        wetPct:
          stepStats[i] && stepStats[i].total > 0
            ? Math.round((stepStats[i].wet / stepStats[i].total) * 100)
            : 0,
      })),
      // Compact grid: [lat, lng, step1, step2, ...] rounded to keep payload small.
      grid: [...grid.values()].map((p) => [
        Math.round(p.lat * 1000) / 1000,
        Math.round(p.lng * 1000) / 1000,
        ...p.values.map((v) => (v == null ? null : Math.round(v * 100) / 100)),
      ]),
    },
    sourceUpdatedAt: toIso(updatedRaw),
  }, ["https://data.weather.gov.hk/weatherAPI/hko_data/F3/Gridded_rainfall_nowcast.csv"]);
}

/* --------------------------- journey time --------------------------- */
// Transport Department Journey Time Indicators (2nd generation), every
// 2 minutes. Location/destination names from the official data
// specification (EN + TC PDFs on static.data.gov.hk).

const JTI_LOCATIONS: Record<string, { zh: string; en: string }> = {
  H1: { zh: "告士打道東行近稅務大樓", en: "Gloucester Road eastbound near Revenue Tower" },
  H2: { zh: "堅拿道天橋北行近香港仔隧道出口", en: "Canal Road Flyover northbound near exit of Aberdeen Tunnel" },
  H3: { zh: "東區走廊西行近城市花園", en: "Island Eastern Corridor westbound near City Garden" },
  H4: { zh: "黃泥涌道北行近皇后大道東", en: "Wong Nai Chung Road northbound near Queen's Road East" },
  H5: { zh: "興發街北行近維多利亞公園", en: "Hing Fat Street northbound near Victoria Park" },
  H6: { zh: "淺水灣道北行近香島道", en: "Repulse Bay Road northbound near Island Road" },
  H7: { zh: "黃竹坑道北行近香港鄉村俱樂部", en: "Wong Chuk Hang Road northbound near the Hong Kong Country Club" },
  H8: { zh: "黃竹坑道東行近香港仔運動場", en: "Wong Chuk Hang Road eastbound near Aberdeen Sports Ground" },
  H9: { zh: "鴨脷洲橋道北行近黃竹坑道", en: "Ap Lei Chau Bridge Road northbound near Wong Chuk Hang Road" },
  H11: { zh: "東區走廊西行近鯉景灣", en: "Island Eastern Corridor westbound near Lei King Wan" },
  K01: { zh: "渡船街南行近富榮花園", en: "Ferry Street southbound near Charming Garden" },
  K02: { zh: "加士居道東行近香港理工大學", en: "Gascoigne Road eastbound near the Hong Kong Polytechnic University" },
  K03: { zh: "窩打老道南行近九龍醫院", en: "Waterloo Road southbound near Kowloon Hospital" },
  K04: { zh: "公主道南行近愛民邨", en: "Princess Margaret Road southbound near Oi Man Estate" },
  K05: { zh: "啟福道北行近油站", en: "Kai Fuk Road northbound near the petrol stations" },
  K06: { zh: "漆咸道北南行近佛光街遊樂場", en: "Chatham Road North southbound near Fat Kwong Street Playground" },
  K07: { zh: "西九龍公路西行近港鐵南昌站", en: "West Kowloon Highway westbound near MTR Nam Cheong Station" },
  K08: { zh: "啟祥道西行近九龍灣消防總局", en: "Kai Cheung Road westbound near Kowloon Bay Divisional Fire Station" },
  N01: { zh: "洪天路南行近洪志路", en: "Hung Tin Road southbound near junction with Hung Chi Road" },
  N02: { zh: "朗天路南行近柏麗豪園", en: "Long Tin Road southbound near Parkside Villa" },
  N03: { zh: "元朗公路東行近十八鄉交匯處", en: "Yuen Long Highway eastbound near Shap Pat Heung Interchange" },
  N05: { zh: "大埔公路東行近廣福邨", en: "Tai Po Road eastbound near Kwong Fuk Estate" },
  N06: { zh: "青沙公路西行近城門河道", en: "Tsing Sha Highway westbound near Shing Mun River Channel" },
  N07: { zh: "福民路北行近普通道", en: "Fuk Man Road northbound near Po Tung Road" },
  N08: { zh: "寶順路南行近頌明苑", en: "Po Shun Road southbound near Chung Ming Court" },
  N09: { zh: "環保大道西行近香港單車館", en: "Wan Po Road westbound near Hong Kong Velodrome" },
  N10: { zh: "寶康路南行近九巴將軍澳車廠", en: "Po Hong Road southbound near KMB Tseung Kwan O Depot" },
  N11: { zh: "寶邑路西行近調景嶺體育館", en: "Po Yap Road westbound near Tiu Keng Leng Sports Centre" },
  N12: { zh: "寶順路南行近調景嶺體育館", en: "Po Shun Road southbound near Tiu Keng Leng Sports Centre" },
  N13: { zh: "翠嶺路東行近調景嶺體育館", en: "Chui Ling Road eastbound near Tiu Keng Leng Sports Centre" },
  SJ1: { zh: "大埔公路南行近沙田馬場", en: "Tai Po Road southbound near Sha Tin Racecourse" },
  SJ2: { zh: "大老山隧道公路南行近石門", en: "Tate's Cairn Highway southbound near Shek Mun" },
  SJ3: { zh: "吐露港公路南行近科學園", en: "Tolo Highway southbound near the Science Park" },
  SJ4: { zh: "新田公路南行近錦綉花園", en: "San Tin Highway southbound near Fairview Park" },
  SJ5: { zh: "屯門公路南行近井財街", en: "Tuen Mun Road southbound near Tseng Choi Street" },
};

const JTI_DESTINATIONS: Record<string, { zh: string; en: string }> = {
  CH: { zh: "紅磡海底隧道", en: "Cross Harbour Tunnel" },
  EH: { zh: "東區海底隧道", en: "Eastern Harbour Crossing" },
  WH: { zh: "西區海底隧道", en: "Western Harbour Crossing" },
  ABT: { zh: "灣仔經香港仔隧道", en: "Wan Chai via Aberdeen Tunnel" },
  WNCG: { zh: "灣仔經黃泥涌峽道", en: "Wan Chai via Wong Nai Chung Gap Road" },
  PFL: { zh: "中區經薄扶林道", en: "Central via Pok Fu Lam Road" },
  ACTT: { zh: "機場經三號幹線", en: "Airport via Route 3" },
  TMCLK: { zh: "機場經屯門赤鱲角隧道", en: "Airport via Tuen Mun Chek Lap Kok Tunnel" },
  ATL: { zh: "機場經大欖隧道", en: "Airport via Tai Lam Tunnel" },
  ATSCA: { zh: "機場經八號幹線", en: "Airport via Route 8" },
  SSCPR: { zh: "上水經青山公路", en: "Sheung Shui via Castle Peak Road" },
  SSYLH: { zh: "上水經九號幹線", en: "Sheung Shui via Route 9" },
  LRT: { zh: "九龍（中）經獅子山隧道", en: "Kowloon (Central) via Lion Rock Tunnel" },
  SMT: { zh: "荃灣經城門隧道", en: "Tsuen Wan via Shing Mun Tunnel" },
  TCT: { zh: "九龍（東）經大老山隧道", en: "Kowloon (East) via Tate's Cairn Tunnel" },
  TKTL: { zh: "汀九經大欖隧道", en: "Ting Kau via Tai Lam Tunnel" },
  TKTM: { zh: "汀九經屯門公路", en: "Ting Kau via Tuen Mun Road" },
  TLH: { zh: "沙田經吐露港公路", en: "Sha Tin via Tolo Highway" },
  TPR: { zh: "沙田經大埔公路", en: "Sha Tin via Tai Po Road" },
  KTPR: { zh: "九龍經大埔公路", en: "Kowloon via Tai Po Road" },
  TSCA: { zh: "九龍（西）經八號幹線", en: "Kowloon (West) via Route 8" },
  TWCP: { zh: "荃灣（西）經青山公路", en: "Tsuen Wan (West) via Castle Peak Road" },
  TWTM: { zh: "荃灣（西）經屯門公路", en: "Tsuen Wan (West) via Tuen Mun Road" },
  CWBR: { zh: "九龍經清水灣道", en: "Kowloon via Clear Water Bay Road" },
  MOS: { zh: "九龍經二號幹線", en: "Kowloon via Route 2" },
  TKOLTT: { zh: "九龍經將軍澳藍田隧道", en: "Kowloon via Tseung Kwan O–Lam Tin Tunnel" },
  TKOT: { zh: "九龍經將軍澳隧道", en: "Kowloon via Tseung Kwan O Tunnel" },
};

export async function fetchJourney(signal: AbortSignal): Promise<SourceResult> {
  const xml = await fetchText2(
    "https://resource.data.one.gov.hk/td/jss/Journeytimev2.xml",
    signal,
  );
  const routes: {
    id: string;
    from: { zh: string; en: string };
    to: { zh: string; en: string };
    minutes: number | null;
    colour: number;
    capture: string | null;
  }[] = [];
  let latest: string | null = null;
  for (const m of xml.matchAll(/<jtis_journey_time>([\s\S]*?)<\/jtis_journey_time>/g)) {
    const block = m[1] ?? "";
    const loc = tagText2(block, "LOCATION_ID");
    const dest = tagText2(block, "DESTINATION_ID");
    const type = tagText2(block, "JOURNEY_TYPE");
    const data = tagText2(block, "JOURNEY_DATA");
    const colour = Number(tagText2(block, "COLOUR_ID")) || -1;
    const captureRaw = tagText2(block, "CAPTURE_DATE");
    const capture = captureRaw ? `${captureRaw}+08:00` : null;
    if (capture && (!latest || capture > latest)) latest = capture;
    routes.push({
      id: `${loc}-${dest}`,
      from: JTI_LOCATIONS[loc] ?? { zh: loc, en: loc },
      to: JTI_DESTINATIONS[dest] ?? { zh: dest, en: dest },
      minutes: type === "1" ? num(data) : null,
      colour,
      capture,
    });
  }
  if (routes.length === 0) throw new Error("Journey time feed returned no routes");
  return { data: { routes }, sourceUpdatedAt: latest };
}

/* ------------------------------ CCTV ------------------------------ */
// Transport Department traffic snapshot camera locations (UTF-16 TSV,
// English + Traditional Chinese). Images themselves load lazily on the
// client from tdcctv.data.one.gov.hk (updated about every 2 minutes).

function parseCctvTsv(buf: ArrayBuffer): Map<string, string[]> {
  const text = new TextDecoder("utf-16le").decode(buf).replace(/^\uFEFF/, "");
  const map = new Map<string, string[]>();
  for (const line of text.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const cols = line.split("\t");
    if (cols[0]) map.set(cols[0].trim(), cols);
  }
  return map;
}

export async function fetchCctv(signal: AbortSignal): Promise<SourceResult> {
  const base = "https://static.data.gov.hk/td/traffic-snapshot-images/code";
  const [enBuf, tcBuf] = await Promise.all([
    fetchBytes(`${base}/Traffic_Camera_Locations_En.csv`, signal),
    fetchBytes(`${base}/Traffic_Camera_Locations_Tc.csv`, signal),
  ]);
  const en = parseCctvTsv(enBuf);
  const tc = parseCctvTsv(tcBuf);
  const cameras = [...en.entries()].map(([key, cols]) => {
    const t = tc.get(key);
    const strip = (s: string) => s.replace(/\s*\[[^\]]+\]\s*$/, "").trim();
    return {
      key,
      region: biPair(t?.[1]?.trim() ?? "", cols[1]?.trim() ?? ""),
      district: biPair(t?.[2]?.trim() ?? "", cols[2]?.trim() ?? ""),
      desc: biPair(strip(t?.[3] ?? ""), strip(cols[3] ?? key)),
      lat: num(cols[6]),
      lng: num(cols[7]),
      url: cols[8]?.trim() ?? `https://tdcctv.data.one.gov.hk/${key}.JPG`,
    };
  });
  if (cameras.length === 0) throw new Error("CCTV location list was empty");
  // The location list itself carries no timestamp; images update ~2-minutely.
  return { data: { cameras }, sourceUpdatedAt: null };
}

/* ------------------------- on-street parking ------------------------- */
// Metered spaces (new parking meters) + sensor non-metered spaces.
// Occupancy status: V = vacant, O = occupied, NU = not in use / unavailable.
// Update frequency per DATA.GOV.HK: from every minute to daily.

interface StreetAgg {
  id: string;
  kind: "metered" | "sensor";
  street: { zh: string; en: string };
  section: { zh: string; en: string };
  district: { zh: string; en: string };
  vacant: number;
  occupied: number;
  unavailable: number;
  lat: number | null;
  lng: number | null;
  updated: string | null;
}

function parseMeteredDate(s: string): string | null {
  // "12/31/2026 09:06:55 AM" (HKT)
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)/i.exec(s);
  if (!m) return null;
  let hour = Number(m[4]);
  if (/PM/i.test(m[7] ?? "") && hour < 12) hour += 12;
  if (/AM/i.test(m[7] ?? "") && hour === 12) hour = 0;
  return `${m[3]}-${(m[1] ?? "").padStart(2, "0")}-${(m[2] ?? "").padStart(2, "0")}T${String(hour).padStart(2, "0")}:${m[5]}:${m[6]}+08:00`;
}

function parseSensorDate(s: string): string | null {
  // "2/7/2026 9:9:40" (d/m/yyyy, HKT)
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})/.exec(s);
  if (!m) return null;
  const pad = (v: string | undefined) => (v ?? "").padStart(2, "0");
  return `${m[3]}-${pad(m[2])}-${pad(m[1])}T${pad(m[4])}:${pad(m[5])}:${pad(m[6])}+08:00`;
}

function aggregateStreets(
  kind: "metered" | "sensor",
  infoRows: string[][],
  headerIndex: number,
  occupancy: Map<string, { status: string; changed: string | null }>,
): StreetAgg[] {
  const header = infoRows[headerIndex] ?? [];
  const col = (name: string) => header.indexOf(name);
  const iSpace = col("ParkingSpaceId");
  const iDistrict = col("District");
  const iDistrictTc = col("District_tc");
  const iStreet = col("Street");
  const iStreetTc = col("Street_tc");
  const iSection = col("SectionOfStreet");
  const iSectionTc = col("SectionOfStreet_tc");
  const iLat = col("Latitude");
  const iLng = col("Longitude");
  const groups = new Map<
    string,
    StreetAgg & { latSum: number; lngSum: number; coordCount: number }
  >();
  for (const r of infoRows.slice(headerIndex + 1)) {
    const spaceId = r[iSpace]?.trim();
    if (!spaceId) continue;
    const streetEn = r[iStreet]?.trim() ?? "";
    const sectionEn = r[iSection]?.trim() ?? "";
    const districtEn = r[iDistrict]?.trim() ?? "";
    // A few metered groups publish no Chinese fields at all; district
    // names are known, street/section stay labelled English-only.
    const DISTRICT_ZH: Record<string, string> = {
      "CENTRAL AND WESTERN": "中西區", "CENTRAL WESTERN": "中西區",
      "WAN CHAI": "灣仔區", EASTERN: "東區", SOUTHERN: "南區",
      "YAU TSIM MONG": "油尖旺區", "SHAM SHUI PO": "深水埗區",
      "KOWLOON CITY": "九龍城區", "WONG TAI SIN": "黃大仙區",
      "KWUN TONG": "觀塘區", "KWAI TSING": "葵青區", "TSUEN WAN": "荃灣區",
      "TUEN MUN": "屯門區", "YUEN LONG": "元朗區", NORTH: "北區",
      "TAI PO": "大埔區", "SHA TIN": "沙田區", "SAI KUNG": "西貢區",
      ISLANDS: "離島區",
    };
    const districtZh =
      r[iDistrictTc]?.trim() || DISTRICT_ZH[districtEn.toUpperCase()] || "";
    const key = `${kind}|${districtEn}|${streetEn}|${sectionEn}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        id: key,
        kind,
        street: biPair(r[iStreetTc]?.trim() ?? "", streetEn),
        section: biPair(r[iSectionTc]?.trim() ?? "", sectionEn),
        district: biPair(districtZh, districtEn),
        vacant: 0,
        occupied: 0,
        unavailable: 0,
        lat: null,
        lng: null,
        updated: null,
        latSum: 0,
        lngSum: 0,
        coordCount: 0,
      };
      groups.set(key, g);
    }
    // Later rows in the group may carry the Chinese fields the first
    // row lacked; upgrade the labelled fallback when they do.
    if (r[iStreetTc]?.trim() && g.street.zh.endsWith("（只有英文）"))
      g.street = biPair(r[iStreetTc].trim(), streetEn);
    if (r[iSectionTc]?.trim() && g.section.zh.endsWith("（只有英文）"))
      g.section = biPair(r[iSectionTc].trim(), sectionEn);
    if (districtZh && g.district.zh.endsWith("（只有英文）"))
      g.district = biPair(districtZh, districtEn);
    const occ = occupancy.get(spaceId);
    if (occ?.status === "V") g.vacant++;
    else if (occ?.status === "O") g.occupied++;
    else g.unavailable++;
    if (occ?.changed && (!g.updated || occ.changed > g.updated)) g.updated = occ.changed;
    const lat = num(r[iLat]);
    const lng = num(r[iLng]);
    if (lat != null && lng != null) {
      g.latSum += lat;
      g.lngSum += lng;
      g.coordCount++;
    }
  }
  return [...groups.values()].map((g) => ({
    id: g.id,
    kind: g.kind,
    street: g.street,
    section: g.section,
    district: g.district,
    vacant: g.vacant,
    occupied: g.occupied,
    unavailable: g.unavailable,
    lat: g.coordCount ? Math.round((g.latSum / g.coordCount) * 100000) / 100000 : null,
    lng: g.coordCount ? Math.round((g.lngSum / g.coordCount) * 100000) / 100000 : null,
    updated: g.updated,
  }));
}

export async function fetchStreetParking(signal: AbortSignal): Promise<SourceResult> {
  const [meterInfo, meterOcc, sensorInfo, sensorOcc] = await Promise.all([
    fetchText2(
      "https://resource.data.one.gov.hk/td/psiparkingspaces/spaceinfo/parkingspaces.csv",
      signal,
    ),
    fetchText2(
      "https://resource.data.one.gov.hk/td/psiparkingspaces/occupancystatus/occupancystatus.csv",
      signal,
    ),
    fetchText2("https://data.nmospiot.gov.hk/api/pvds/Download/parkingspace", signal),
    fetchText2("https://data.nmospiot.gov.hk/api/pvds/Download/occupancystatus", signal),
  ]);
  const meterOccMap = new Map<string, { status: string; changed: string | null }>();
  for (const r of parseCsv(meterOcc).slice(1)) {
    if (r[0]) {
      meterOccMap.set(r[0].trim(), {
        status: (r[2] ?? "").trim(),
        changed: parseMeteredDate(r[3] ?? ""),
      });
    }
  }
  const sensorOccMap = new Map<string, { status: string; changed: string | null }>();
  for (const r of parseCsv(sensorOcc).slice(1)) {
    if (r[1]) {
      sensorOccMap.set(r[1].trim(), {
        status: (r[2] ?? "").trim(),
        changed: parseSensorDate(r[3] ?? ""),
      });
    }
  }
  const meterRows = parseCsv(meterInfo);
  const meterHeader = meterRows.findIndex((r) => r.includes("ParkingSpaceId"));
  const sensorRows = parseCsv(sensorInfo);
  const sensorHeader = sensorRows.findIndex((r) => r.includes("ParkingSpaceId"));
  const metered =
    meterHeader >= 0 ? aggregateStreets("metered", meterRows, meterHeader, meterOccMap) : [];
  const sensor =
    sensorHeader >= 0 ? aggregateStreets("sensor", sensorRows, sensorHeader, sensorOccMap) : [];
  if (metered.length === 0 && sensor.length === 0) {
    throw new Error("On-street parking feeds returned no spaces");
  }
  const latest = [...metered, ...sensor]
    .map((g) => g.updated)
    .filter(Boolean)
    .sort()
    .at(-1);
  // Archive route: occupancy snapshots are once-daily, so yesterday's
  // vacant/occupied counts shown today would mislead. Suppress the
  // occupancy numbers unless the snapshot is from today (HKT); the
  // space locations stay. Direct data is never suppressed.
  const occArchiveTimes = [
    peekArchiveHit("https://resource.data.one.gov.hk/td/psiparkingspaces/occupancystatus/occupancystatus.csv"),
    peekArchiveHit("https://data.nmospiot.gov.hk/api/pvds/Download/occupancystatus"),
  ].filter((v): v is string => Boolean(v));
  const todayHk = (() => { const d = hkParts(new Date()); return `${d.y}-${pad2(d.m)}-${pad2(d.day)}`; })();
  const occupancySuppressed =
    occArchiveTimes.length > 0 &&
    occArchiveTimes.some((t) => t.slice(0, 10) !== todayHk);
  return withArchiveRoute(
    {
      data: {
        metered,
        sensor,
        meteredSpaces: meterOccMap.size,
        sensorSpaces: sensorOccMap.size,
        occupancySuppressed,
        occupancyArchiveTime: occArchiveTimes.sort().at(-1) ?? null,
      },
      sourceUpdatedAt: latest ?? null,
    },
    [
      "https://resource.data.one.gov.hk/td/psiparkingspaces/spaceinfo/parkingspaces.csv",
      "https://resource.data.one.gov.hk/td/psiparkingspaces/occupancystatus/occupancystatus.csv",
      "https://data.nmospiot.gov.hk/api/pvds/Download/parkingspace",
      "https://data.nmospiot.gov.hk/api/pvds/Download/occupancystatus",
    ],
  );
}

/* ------------------------ water suspension ------------------------ */
// WSD temporary water suspension notices. The official all-districts CSV
// (DATA.GOV.HK resource, updated every 5 minutes) lives on
// www.esd.wsd.gov.hk, which is unreachable from this server's egress
// (empty reply / timeout on every variant tried 2026-12-31: encoded
// parentheses, http, isit.esd.wsd.gov.hk, browser headers). The CSDI
// spatial dataset wsd_rcd_1696485865245_52313 only carries 18 district
// polygons linking back to that same CSV host, and the DATA.GOV.HK Data
// Filtering API v2 rejects the resource (422 "Not a valid resource").
// Working official route: the DATA.GOV.HK Historical Archive API, which
// archives the same CSV through the day and publishes it the next day.
// So: try the direct CSV first (freshest if the host recovers), then fall
// back to the archive's latest version, labelled with its archive time —
// never presented as real-time.

const WSD_CSV_URL =
  "https://www.esd.wsd.gov.hk/wsms_open_data/WSMS_OPEN_DATA(all).csv";

interface WaterNotice {
  id: string;
  district: { zh: string; en: string };
  address: { zh: string; en: string };
  type: { zh: string; en: string };
  cause: { zh: string; en: string };
  status: { zh: string; en: string };
  active: boolean;
  start: string;
  end: string;
  raw: string;
}

function decodeWsdCsv(buf: ArrayBuffer): string {
  // The file is Big5 (with HKSCS characters); ASCII fields are unaffected.
  // If WSD ever switches to UTF-8, the fatal decode succeeds and wins.
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("big5").decode(buf);
  }
}

function parseWaterCsv(text: string): WaterNotice[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const header = (lines[0] ?? "").split("|").map((h) => h.trim());
  if (!header.includes("SUSPENSION_ID")) {
    throw new Error("Water suspension feed has unexpected header");
  }
  const col = (name: string) => header.indexOf(name);
  const notices: WaterNotice[] = [];
  for (const line of lines.slice(1)) {
    let r = line.split("|").map((c) => c.trim());
    if (r.length === header.length - 1) {
      // Known feed quirk: some rows miss the pipe between DISTRICT_ZHT and
      // NATURE_DESCRIPTION (e.g. "深水埗區Planned"), shifting the rest.
      const merged = r[col("DISTRICT_ZHT")] ?? "";
      const m = /(Planned|Emergency)$/.exec(merged);
      if (m) {
        r = [
          ...r.slice(0, col("DISTRICT_ZHT")),
          merged.slice(0, merged.length - (m[1] ?? "").length),
          m[1] ?? "",
          ...r.slice(col("DISTRICT_ZHT") + 1),
        ];
      }
    }
    if (r.length < header.length) continue;
    const get = (name: string) => r[col(name)] ?? "";
    const statusEn = get("STATUS");
    const statusZh = get("STATUS_ZHT");
    notices.push({
      id: get("SUSPENSION_ID") || `water-${notices.length}`,
      district: biPair(get("DISTRICT_ZHT"), get("DISTRICT_ENG")),
      address: biPair(get("LONG_ADDRESS_ZHT"), get("LONG_ADDRESS")),
      type: biPair(
        [get("NATURE_DESCRIPTION_ZHT"), get("WATER_TYPE_DESCRIPTION_ZHT")]
          .filter(Boolean)
          .join(" · "),
        [get("NATURE_DESCRIPTION"), get("WATER_TYPE_DESCRIPTION")]
          .filter(Boolean)
          .join(" · "),
      ),
      cause: biPair(get("CAUSE_ZHT"), get("CAUSE")),
      status: biPair(statusZh, statusEn),
      active: statusEn !== "Supply resumed" && statusZh !== "供水已恢復",
      start: get("SUSPENSION_DATE_TIME"),
      end: get("ACTUAL_RESUMPTION_DATE_TIME"),
      raw: r.filter(Boolean).join(" · "),
    });
  }
  const startMs = (n: WaterNotice) => {
    const m = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})/.exec(n.start);
    return m
      ? Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4]), Number(m[5]))
      : 0;
  };
  // Current/upcoming first (soonest first), then resumed (latest first).
  notices.sort((a, b) =>
    a.active !== b.active
      ? a.active
        ? -1
        : 1
      : a.active
        ? startMs(a) - startMs(b)
        : startMs(b) - startMs(a),
  );
  return notices;
}

export async function fetchWater(signal: AbortSignal): Promise<SourceResult> {
  let directError: unknown = null;
  try {
    const buf = await fetchBytes(WSD_CSV_URL, signal, {
      timeoutMs: 6_000,
      attempts: 1,
    });
    const notices = parseWaterCsv(decodeWsdCsv(buf));
    const hit = peekRouteHit(WSD_CSV_URL);
    archiveHits.delete(WSD_CSV_URL);
    return {
      data: {
        notices,
        route: hit?.route ?? "direct",
        archiveTime: hit?.time ?? null,
      },
      // The CSV carries no source timestamp; snapshot/fetched time shown.
      sourceUpdatedAt: hit?.time ?? null,
      ...(hit ? { route: hit.route, archiveTime: hit.time } : {}),
    };
  } catch (e) {
    directError = e;
    if (signal.aborted) throw e;
  }
  // Historical Archive fallback: latest archived version of the same CSV.
  // The archive publishes yesterday's versions; try yesterday, then the
  // day before (e.g. just after midnight before publishing completes).
  const pad = (n: number) => String(n).padStart(2, "0");
  let archiveError: unknown = null;
  for (const offset of [-1, -2]) {
    try {
      const d = hkDateParts(offset);
      const day = `${d.y}${pad(d.m)}${pad(d.d)}`;
      const stamps = await archiveListVersions(WSD_CSV_URL, day, signal);
      const latest = stamps.at(-1);
      if (!latest) throw new Error(`No archived water file for ${day}`);
      const buf = await archiveGetFileRetry(WSD_CSV_URL, latest, signal, FETCH_TIMEOUT_MS, true);
      if (!buf) throw new Error(`No archived water file for ${day}`);
      const notices = parseWaterCsv(decodeWsdCsv(buf));
      const iso = `${latest.slice(0, 4)}-${latest.slice(4, 6)}-${latest.slice(6, 8)}T${latest.slice(9, 11)}:${latest.slice(11, 13)}:00+08:00`;
      return {
        data: { notices, route: "archive", archiveTime: iso },
        sourceUpdatedAt: iso,
      };
    } catch (e) {
      archiveError = e;
      if (signal.aborted) throw e;
    }
  }
  throw new Error(
    `Water notices unavailable (direct: ${directError instanceof Error ? directError.message : "failed"}; archive: ${archiveError instanceof Error ? archiveError.message : "failed"})`,
  );
}

/* ----------------------------- outdoors ----------------------------- */
// UV index comes with the weather card (HKO rhrread, 07:00–18:00 every
// 15 minutes). Here: latest measured tide (every 5 minutes), predicted
// high/low tides for Quarry Bay, and sunrise/sunset (HKO SRS).

function hkDateParts(offsetDays = 0): { y: number; m: number; d: number } {
  const now = new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return { y: now.getUTCFullYear(), m: now.getUTCMonth() + 1, d: now.getUTCDate() };
}

const TIDE_STATIONS_ZH: Record<string, string> = {
  "Quarry Bay": "鰂魚涌",
  "Shek Pik": "石壁",
  "Tsim Bei Tsui": "尖鼻咀",
  "Tai Miu Wan": "大廟灣",
  "Tai Po Kau": "大埔滘",
  "Tai O": "大澳",
  "Waglan Island": "橫瀾島",
  "Cheung Chau": "長洲",
  "Ko Lau Wan": "高流灣",
  "Lok On Pai": "樂安排",
  "Ma Wan": "馬灣",
};

export async function fetchOutdoors(signal: AbortSignal): Promise<SourceResult> {
  const today = hkDateParts(0);
  const tomorrow = hkDateParts(1);
  const pad = (n: number) => String(n).padStart(2, "0");
  const [tideCsv, hlt, srsToday, srsTomorrow] = await Promise.all([
    fetchText2("https://data.weather.gov.hk/weatherAPI/hko_data/tide/ALL_en.csv", signal),
    fetchJson2<{ data?: string[][] }>(
      `https://data.weather.gov.hk/weatherAPI/opendata/opendata.php?dataType=HLT&station=QUB&year=${today.y}&month=${today.m}&day=${today.d}&rformat=json&lang=en`,
      signal,
    ).catch(() => ({ data: [] as string[][] })),
    fetchJson2<{ data?: string[][] }>(
      `https://data.weather.gov.hk/weatherAPI/opendata/opendata.php?dataType=SRS&lang=en&rformat=json&year=${today.y}&month=${today.m}&day=${today.d}`,
      signal,
    ).catch(() => ({ data: [] as string[][] })),
    fetchJson2<{ data?: string[][] }>(
      `https://data.weather.gov.hk/weatherAPI/opendata/opendata.php?dataType=SRS&lang=en&rformat=json&year=${tomorrow.y}&month=${tomorrow.m}&day=${tomorrow.d}`,
      signal,
    ).catch(() => ({ data: [] as string[][] })),
  ]);
  const tideRows = parseCsv(tideCsv).slice(1).filter((r) => r[0]);
  const stations = tideRows.map((r) => ({
    name: biPair(TIDE_STATIONS_ZH[r[0]?.trim() ?? ""] ?? "", r[0]?.trim() ?? ""),
    date: r[1]?.trim() ?? "",
    time: r[2]?.trim() ?? "",
    height: num(r[3]),
  }));
  if (stations.length === 0) throw new Error("Tide feed returned no stations");
  const hltRow = hlt.data?.[0] ?? [];
  const extremes: { time: string; height: number | null }[] = [];
  for (let i = 2; i + 1 < hltRow.length; i += 2) {
    const t = hltRow[i] ?? "";
    if (/^\d{3,4}$/.test(t)) {
      extremes.push({
        time: `${t.padStart(4, "0").slice(0, 2)}:${t.padStart(4, "0").slice(2)}`,
        height: num(hltRow[i + 1]),
      });
    }
  }
  const sun = (rows: string[][] | undefined) => {
    const r = rows?.[0];
    return r ? { date: r[0] ?? "", rise: r[1] ?? "", transit: r[2] ?? "", set: r[3] ?? "" } : null;
  };
  const first = stations[0];
  return withArchiveRoute({
    data: {
      stations,
      extremes,
      sunToday: sun(srsToday.data),
      sunTomorrow: sun(srsTomorrow.data),
      todayLabel: `${today.y}-${pad(today.m)}-${pad(today.d)}`,
    },
    sourceUpdatedAt:
      first && first.date && first.time ? `${first.date}T${first.time}:00+08:00` : null,
  }, ["https://data.weather.gov.hk/weatherAPI/hko_data/tide/ALL_en.csv"]);
}

/* ---------------------------- food alerts ---------------------------- */

export async function fetchFood(signal: AbortSignal): Promise<SourceResult> {
  const [xmlZh, xmlEn] = await Promise.all([
    fetchText2(
      "https://www.cfs.gov.hk/filemanager/foodalert/tc_chi/foodalert_datagovhk.xml",
      signal,
    ),
    fetchText2(
      "https://www.cfs.gov.hk/filemanager/foodalert/english/foodalert_datagovhk.xml",
      signal,
    ),
  ]);
  const parse = (xml: string) =>
    [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
      const block = m[1] ?? "";
      return {
        title: tagText2(block, "title"),
        desc: tagText2(block, "description")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
        link: tagText2(block, "link"),
        pubDate: tagText2(block, "pubDate"),
      };
    });
  const zh = parse(xmlZh);
  const en = parse(xmlEn);
  if (zh.length === 0 && en.length === 0) {
    throw new Error("Food alert feed returned no items");
  }
  // Match by the alert id in the link (…/2026_639.html), not by row
  // order, so a one-sided update never pairs two different alerts.
  const linkId = (link: string) => /(\d{4}_\d+)\.html/.exec(link)?.[1] ?? link;
  const zhById = new Map(zh.map((item) => [linkId(item.link), item]));
  const seen = new Set<string>();
  const pairs: { z?: (typeof zh)[number]; e?: (typeof en)[number] }[] = [];
  for (const e of en) {
    const id = linkId(e.link);
    seen.add(id);
    pairs.push({ z: zhById.get(id), e });
  }
  for (const z of zh) {
    if (!seen.has(linkId(z.link))) pairs.push({ z });
  }
  const alerts = pairs.map(({ z, e }, i) => {
    const pub = e?.pubDate || z?.pubDate || "";
    const parsed = pub ? new Date(pub) : null;
    return {
      id: e?.link || z?.link || `food-${i}`,
      title: biPair(z?.title ?? "", e?.title ?? ""),
      desc: biPair(z?.desc ?? "", e?.desc ?? ""),
      link: { zh: z?.link ?? "", en: e?.link ?? "" },
      date:
        parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null,
    };
  });
  return withArchiveRoute(
    { data: { alerts }, sourceUpdatedAt: alerts[0]?.date ?? null },
    [
      "https://www.cfs.gov.hk/filemanager/foodalert/tc_chi/foodalert_datagovhk.xml",
      "https://www.cfs.gov.hk/filemanager/foodalert/english/foodalert_datagovhk.xml",
    ],
  );
}

/* ------------------------------- EV ------------------------------- */
// EPD "Electric Vehicle Chargers for Public Access" via CSDI GeoJSON.
// Quarterly location reference only — no territory-wide live occupancy.

interface CsdiFeature {
  geometry?: { type?: string; coordinates?: unknown };
  properties?: Record<string, unknown>;
}

async function fetchCsdi(
  datasetId: string,
  signal: AbortSignal,
  opts: { where?: string; outFields?: string; maxRecords?: number } = {},
): Promise<CsdiFeature[]> {
  // Paginated: some layers (public recycling points, ~5,300) exceed one
  // 3,000-record page; never silently present the first page as complete.
  const pageSize = 3000;
  const maxRecords = opts.maxRecords ?? 12000;
  const features: CsdiFeature[] = [];
  for (let offset = 0; offset < maxRecords; offset += pageSize) {
    const params = new URLSearchParams({
      f: "geojson",
      where: opts.where ?? "1=1",
      outFields: opts.outFields ?? "*",
      resultRecordCount: String(pageSize),
      resultOffset: String(offset),
    });
    const url =
      `https://portal.csdi.gov.hk/server/rest/services/common/${datasetId}` +
      `/FeatureServer/0/query?${params.toString()}`;
    const json = await fetchJson2<{ features?: CsdiFeature[] }>(url, signal);
    const page = json.features ?? [];
    features.push(...page);
    if (page.length < pageSize) break;
  }
  return features;
}

const propStr = (p: Record<string, unknown>, key: string): string => {
  const v = p[key];
  return v == null ? "" : String(v).trim();
};

export async function fetchEv(signal: AbortSignal): Promise<SourceResult> {
  const features = await fetchCsdi("epd_rcd_1631080339740_69941", signal);
  if (features.length === 0) throw new Error("EV charger list was empty");
  const chargers = features.map((f, i) => {
    const p = f.properties ?? {};
    const coords = (f.geometry?.coordinates ?? []) as number[];
    const countKeys = Object.keys(p).filter((k) => /_no$/i.test(k));
    const total = countKeys.reduce((sum, k) => sum + (num(propStr(p, k)) ?? 0), 0);
    const breakdown = countKeys
      .map((k) => ({ type: k.replace(/_no$/i, "").replace(/_/g, " "), count: num(propStr(p, k)) ?? 0 }))
      .filter((b) => b.count > 0);
    return {
      id: `ev-${i}`,
      name: biPair(propStr(p, "LOCATION_TC"), propStr(p, "LOCATION_EN")),
      address: biPair(propStr(p, "ADDRESS_TC"), propStr(p, "ADDRESS_EN")),
      district: biPair(
        propStr(p, "NAME_OF_DISTRICT_COUNCIL_DISTRICT_TC"),
        propStr(p, "NAME_OF_DISTRICT_COUNCIL_DISTRICT_EN"),
      ),
      lat: typeof coords[1] === "number" ? coords[1] : null,
      lng: typeof coords[0] === "number" ? coords[0] : null,
      total,
      breakdown,
    };
  });
  return { data: { chargers }, sourceUpdatedAt: null };
}

/* ------------------------------ beach ------------------------------ */
// EPD beach water quality grading RSS. Grades are posted within 48 hours
// after sampling — not real-time.

export async function fetchBeach(signal: AbortSignal): Promise<SourceResult> {
  const [rssZh, rssEn] = await Promise.all([
    fetchText2("https://cd.epic.epd.gov.hk/beachpsi/tc/beach2.rss", signal),
    fetchText2("https://cd.epic.epd.gov.hk/beachpsi/en/beach2.rss", signal),
  ]);
  const parse = (rss: string) =>
    [...rss.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
      const block = m[1] ?? "";
      const title = tagText2(block, "title");
      const desc = decodeXml2(tagText2(block, "description"));
      const latM = /Latitude \(N\):<\/td><td[^>]*>(\d+)°\s*(\d+)'\s*([\d.]+)"/.exec(desc);
      const lngM = /Longitude \(E\):<\/td><td[^>]*>(\d+)°\s*(\d+)'\s*([\d.]+)"/.exec(desc);
      const dms = (mm: RegExpExecArray | null) =>
        mm ? Number(mm[1]) + Number(mm[2]) / 60 + Number(mm[3]) / 3600 : null;
      return {
        title,
        link: tagText2(block, "link"),
        lat: dms(latM),
        lng: dms(lngM),
      };
    });
  const zh = parse(rssZh);
  const en = parse(rssEn);
  if (zh.length === 0 && en.length === 0) {
    throw new Error("Beach grading feed returned no beaches");
  }
  // Match by the grading-report code in the link (…/gradingreport/CAS/),
  // not by row order.
  const beachCode = (link: string) =>
    /gradingreport\/([^/]+)\//.exec(link)?.[1] ?? link;
  const zhByCode = new Map(zh.map((item) => [beachCode(item.link), item]));
  const seenCodes = new Set<string>();
  const beachPairs: { z?: (typeof zh)[number]; e?: (typeof en)[number] }[] = [];
  for (const e of en) {
    const code = beachCode(e.link);
    seenCodes.add(code);
    beachPairs.push({ z: zhByCode.get(code), e });
  }
  for (const z of zh) {
    if (!seenCodes.has(beachCode(z.link))) beachPairs.push({ z });
  }
  const beaches = beachPairs.map(({ z, e }, i) => {
    const gradeM = /Grade\s*(\d)/.exec(e?.title ?? "") ?? /第(\d)級/.exec(z?.title ?? "");
    const nameEn = (e?.title ?? "").replace(/\s+water quality was rated as.*$/, "");
    const nameZh = (z?.title ?? "").replace(/的水質被評為.*$/, "");
    const labelEn = /rated as\s+(.+)$/.exec(e?.title ?? "")?.[1] ?? "";
    const labelZh = /被評為(.+)$/.exec(z?.title ?? "")?.[1] ?? "";
    return {
      id: e?.link || z?.link || `beach-${i}`,
      name: biPair(nameZh, nameEn),
      grade: gradeM ? Number(gradeM[1]) : null,
      label: biPair(labelZh, labelEn),
      lat: e?.lat ?? z?.lat ?? null,
      lng: e?.lng ?? z?.lng ?? null,
      link: e?.link ?? z?.link ?? "",
    };
  });
  const pub = /<pubDate>([^<]+)<\/pubDate>/.exec(rssEn)?.[1];
  const parsedPub = pub ? new Date(`${pub} +0800`) : null;
  return withArchiveRoute(
    {
      data: { beaches },
      sourceUpdatedAt:
        parsedPub && !Number.isNaN(parsedPub.getTime()) ? parsedPub.toISOString() : null,
    },
    [
      "https://cd.epic.epd.gov.hk/beachpsi/tc/beach2.rss",
      "https://cd.epic.epd.gov.hk/beachpsi/en/beach2.rss",
    ],
  );
}

/* ------------------------------ health ------------------------------ */
// Specialist outpatient new-case waiting times (HA, quarterly) + Flu
// Express figures (CHP, weekly CSV).

interface SopRow {
  date_id_from?: number;
  date_id_to?: number;
  cluster?: string;
  specialty?: string;
  Category?: string;
  Value?: string;
}

export async function fetchHealth(signal: AbortSignal): Promise<SourceResult> {
  const [sopZh, sopEn, fluCsv] = await Promise.all([
    fetchJson2<SopRow[]>("https://www.ha.org.hk/opendata/sop/sop-waiting-time-tc.json", signal),
    fetchJson2<SopRow[]>("https://www.ha.org.hk/opendata/sop/sop-waiting-time-en.json", signal),
    fetchText2("https://www.chp.gov.hk/files/misc/flux_data.csv", signal).catch(() => ""),
  ]);
  if (!Array.isArray(sopEn) || sopEn.length === 0) {
    throw new Error("Specialist outpatient feed returned no rows");
  }
  const rows = sopEn.map((e, i) => {
    const z = sopZh[i] ?? {};
    return {
      cluster: biPair(z.cluster ?? "", e.cluster ?? ""),
      specialty: biPair(z.specialty ?? "", e.specialty ?? ""),
      category: biPair(z.Category ?? "", e.Category ?? ""),
      value: biPair(z.Value ?? "", e.Value ?? ""),
    };
  });
  const from = sopEn[0]?.date_id_from;
  const to = sopEn[0]?.date_id_to;
  const fmtDateId = (v: number | undefined) =>
    v ? `${String(v).slice(0, 4)}-${String(v).slice(4, 6)}-${String(v).slice(6, 8)}` : null;

  let flu: unknown = null;
  if (fluCsv) {
    const fluRows = parseCsv(fluCsv);
    const header = fluRows[0] ?? [];
    const dataRows = fluRows.slice(1).filter((r) => r[0] && r[1]);
    const last = dataRows.at(-1);
    const prev = dataRows.at(-2);
    if (last) {
      const get = (row: string[], name: string) => num(row[header.indexOf(name)]);
      flu = {
        year: num(last[0]),
        week: num(last[1]),
        from: last[2] ?? "",
        to: last[3] ?? "",
        iliFmc: get(last, "ILI_FMC"),
        iliFmcPrev: prev ? get(prev, "ILI_FMC") : null,
        iliPmp: get(last, "ILI_PMP"),
        iliPmpPrev: prev ? get(prev, "ILI_PMP") : null,
        positivity: get(last, "AandB_proportion"),
        positivityPrev: prev ? get(prev, "AandB_proportion") : null,
        admAll: get(last, "Adm_All"),
        admAllPrev: prev ? get(prev, "Adm_All") : null,
        severe:
          (get(last, "SevereCase_0_17") ?? 0) +
          (get(last, "SevereCase_18_49") ?? 0) +
          (get(last, "SevereCase_50_64") ?? 0) +
          (get(last, "SevereCase_65_higher") ?? 0),
      };
    }
  }
  return {
    data: { sop: rows, sopFrom: fmtDateId(from), sopTo: fmtDateId(to), flu },
    sourceUpdatedAt: fmtDateId(to) ? `${fmtDateId(to)}T00:00:00+08:00` : null,
  };
}

/* ----------------------------- holidays ----------------------------- */
// 1823 Hong Kong public holidays (JSON, EN + TC). Lunar date is computed
// on the client with the standard Chinese calendar algorithm.

interface HolidayFeed {
  vcalendar?: { vevent?: { dtstart?: [string, unknown]; summary?: string }[] }[];
}

export async function fetchHolidays(signal: AbortSignal): Promise<SourceResult> {
  const [en, tc] = await Promise.all([
    fetchJson2<HolidayFeed>("https://www.1823.gov.hk/common/ical/en.json", signal),
    fetchJson2<HolidayFeed>("https://www.1823.gov.hk/common/ical/tc.json", signal),
  ]);
  const enEvents = en.vcalendar?.[0]?.vevent ?? [];
  const tcEvents = tc.vcalendar?.[0]?.vevent ?? [];
  const tcByDate = new Map(
    tcEvents.map((e) => [e.dtstart?.[0] ?? "", e.summary ?? ""]),
  );
  const holidays = enEvents
    .map((e) => {
      const raw = e.dtstart?.[0] ?? "";
      return {
        date: /^\d{8}$/.test(raw)
          ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`
          : raw,
        name: biPair(tcByDate.get(raw) ?? "", e.summary ?? ""),
      };
    })
    .filter((h) => h.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (holidays.length === 0) throw new Error("Public holiday feed returned no holidays");
  return withArchiveRoute({ data: { holidays }, sourceUpdatedAt: null }, [
    "https://www.1823.gov.hk/common/ical/en.json",
    "https://www.1823.gov.hk/common/ical/tc.json",
  ]);
}

/* ------------------------------ places ------------------------------ */
// Coordinates for AQHI stations, HA hospitals/institutions and boundary
// control points from CSDI (official spatial data), refreshed slowly.

export async function fetchPlaces(signal: AbortSignal): Promise<SourceResult> {
  const [aqhiStations, hospitals, controlPoints] = await Promise.all([
    fetchCsdi("epd_rcd_1629267205214_40635", signal).catch(() => [] as CsdiFeature[]),
    fetchCsdi("fhb_rcd_1637028364270_14638", signal).catch(() => [] as CsdiFeature[]),
    fetchCsdi("immd_rcd_1633320081376_19895", signal).catch(() => [] as CsdiFeature[]),
  ]);
  const mapPlace = (f: CsdiFeature) => {
    const p = f.properties ?? {};
    const coords = (f.geometry?.coordinates ?? []) as number[];
    return {
      name: biPair(propStr(p, "NameTC"), propStr(p, "NameEN")),
      address: biPair(propStr(p, "AddressTC"), propStr(p, "AddressEN")),
      lat: num(propStr(p, "Latitude")) ?? (typeof coords[1] === "number" ? coords[1] : null),
      lng: num(propStr(p, "Longitude")) ?? (typeof coords[0] === "number" ? coords[0] : null),
    };
  };
  const data = {
    aqhiStations: aqhiStations.map(mapPlace).filter((p) => p.lat != null),
    hospitals: hospitals.map(mapPlace).filter((p) => p.lat != null),
    controlPoints: controlPoints.map(mapPlace).filter((p) => p.lat != null),
  };
  if (
    data.aqhiStations.length === 0 &&
    data.hospitals.length === 0 &&
    data.controlPoints.length === 0
  ) {
    throw new Error("CSDI place lists were empty");
  }
  return { data, sourceUpdatedAt: null };
}

/* ================================================================== */
/* v2026.12.31-4 additions (P1 + P2), each verified live 2026-12-31.   */
/* ================================================================== */

type Bi = { zh: string; en: string };
const biOf = biPair;
const cleanNA = (s: string): string =>
  /^(n\.?\/?a\.?|not applicable|不適用|無|-|—)$/i.test(s.trim()) ? "" : s.trim();
const stripHtml = (s: string): string =>
  decodeXml2(s.replace(/<br\s*\/?>/gi, "；").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
const round6 = (v: number | null): number | null =>
  v == null ? null : Math.round(v * 1e6) / 1e6;
const csdiCoords = (f: CsdiFeature): { lat: number | null; lng: number | null } => {
  const coords = (f.geometry?.coordinates ?? []) as number[];
  return {
    lat: round6(typeof coords[1] === "number" ? coords[1] : null),
    lng: round6(typeof coords[0] === "number" ? coords[0] : null),
  };
};
const epochMsIso = (v: unknown): string | null => {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  const d = new Date(n);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/* ------------------------- nearby facilities ------------------------ */
// One grouped source, eight verified official datasets. Each part is
// fetched independently; a failed part keeps its last-good items (the
// save step in actions.ts merges by type) and is labelled in partStatus,
// so one dataset failing never blanks the others.
//  toilet    FEHD facility XML (toilets / portable toilets / aqua privies)
//  water     LCSD water dispensers in LCSD venues only (CSDI)
//  library   LCSD libraries incl. mobile libraries (CSDI)
//  sports    LCSD sports centres (CSDI)
//  clinic    Department of Health clinics / health centres only (CSDI)
//  recycling EPD collection points marked "for public use" only (CSDI)
//  postbox   Hongkong Post street posting boxes (CSDI)
//  aed       Civil Aid Service offices / training centres ONLY (CSDI) —
//            not all Hong Kong AEDs; stated in UI and Help.

export interface FacilityItem {
  id: string;
  type: string;
  name: Bi;
  address: Bi;
  district: Bi;
  hours: Bi;
  detail: Bi;
  lat: number | null;
  lng: number | null;
}

const FEHD_DISTRICTS: Record<string, Bi> = {
  CW: { zh: "中西區", en: "Central & Western" },
  Wch: { zh: "灣仔區", en: "Wan Chai" },
  E: { zh: "東區", en: "Eastern" },
  S: { zh: "南區", en: "Southern" },
  YT: { zh: "油尖旺區", en: "Yau Tsim Mong" },
  MK: { zh: "油尖旺區", en: "Yau Tsim Mong" },
  SSP: { zh: "深水埗區", en: "Sham Shui Po" },
  KwT: { zh: "葵青區", en: "Kwai Tsing" },
  WTS: { zh: "黃大仙區", en: "Wong Tai Sin" },
  KT: { zh: "觀塘區", en: "Kwun Tong" },
  KC: { zh: "九龍城區", en: "Kowloon City" },
  TW: { zh: "荃灣區", en: "Tsuen Wan" },
  TM: { zh: "屯門區", en: "Tuen Mun" },
  YL: { zh: "元朗區", en: "Yuen Long" },
  N: { zh: "北區", en: "North" },
  TP: { zh: "大埔區", en: "Tai Po" },
  ST: { zh: "沙田區", en: "Sha Tin" },
  SK: { zh: "西貢區", en: "Sai Kung" },
  Is: { zh: "離島區", en: "Islands" },
};

async function fetchFehdToilets(
  signal: AbortSignal,
): Promise<{ items: FacilityItem[]; updatedAt: string | null; note: Bi }> {
  const [xmlEn, xmlTc] = await Promise.all([
    fetchText2("https://www.fehd.gov.hk/english/map/fehd_map_e.xml", signal),
    fetchText2("https://www.fehd.gov.hk/tc_chi/map/fehd_map_c.xml", signal).catch(() => ""),
  ]);
  const parse = (xml: string, lang: "e" | "c") => {
    const map = new Map<string, Record<string, string>>();
    for (const m of xml.matchAll(/<map>([\s\S]*?)<\/map>/g)) {
      const block = m[1] ?? "";
      const id = tagText2(block, "mapID");
      if (!id) continue;
      map.set(id, {
        district: tagText2(block, "districtID"),
        type: tagText2(block, "map_type"),
        name: tagText2(block, `name_${lang}`),
        address: tagText2(block, `address_${lang}`),
        hours: tagText2(block, `openHr_${lang}`),
        coord: tagText2(block, "map_coordinate"),
        remarks: tagText2(block, `remarks_${lang}`),
        update: tagText2(block, "updateDate"),
      });
    }
    return map;
  };
  const en = parse(xmlEn, "e");
  const tc = parse(xmlTc, "c");
  const genEn = tagText2(xmlEn, "generation_date");
  const genTc = tagText2(xmlTc, "generation_date");
  const subtype: Record<string, Bi> = {
    toilet: { zh: "公廁", en: "Public toilet" },
    portable_toilet: { zh: "流動廁所", en: "Portable toilet" },
    ap: { zh: "旱廁", en: "Aqua privy" },
    bath: { zh: "浴室", en: "Bathhouse" },
  };
  const items: FacilityItem[] = [];
  let englishOnlyNames = 0;
  // Chinese records whose ID no longer exists in the English file: a
  // facility can be renumbered between files (Kam Sheung Road Station
  // PTI toilet is English ID 1851 but Chinese ID 925 「錦上路公廁」,
  // same PTI address, ~140 m apart). An English record with no ID
  // match therefore falls back to the nearest same-type Chinese-only
  // record within 250 m before being labelled English-only.
  const tcOnly = [...tc.entries()].filter(
    ([tcId, record]) => !en.has(tcId) && subtype[record.type ?? ""],
  );
  const usedTcOnly = new Set<string>();
  const coordOf = (record: Record<string, string>) => {
    const [lat, lng] = (record.coord ?? "").split(",").map(Number);
    return lat != null && lng != null && !Number.isNaN(lat) && !Number.isNaN(lng)
      ? { lat, lng }
      : null;
  };
  for (const [id, e] of en) {
    if (!subtype[e.type ?? ""]) continue;
    // Match the Chinese record by mapID (verified: IDs align across the
    // two files), then by coordinates for renumbered records. Records
    // only in the newer English file with no Chinese counterpart yet
    // are labelled 「只有英文」 by biPair in Chinese mode instead of
    // silently mixing languages (v2026.12.31-6).
    let z = tc.get(id);
    if (!z) {
      const here = coordOf(e);
      if (here) {
        let best: { tcId: string; record: Record<string, string>; metres: number } | null =
          null;
        for (const [tcId, record] of tcOnly) {
          if (usedTcOnly.has(tcId) || record.type !== e.type) continue;
          const there = coordOf(record);
          if (!there) continue;
          const metres = Math.hypot(
            (here.lat - there.lat) * 111_000,
            (here.lng - there.lng) * 102_000,
          );
          if (metres <= 250 && (!best || metres < best.metres)) {
            best = { tcId, record, metres };
          }
        }
        if (best) {
          usedTcOnly.add(best.tcId);
          z = best.record;
        }
      }
    }
    if (!z?.name) englishOnlyNames++;
    const [latRaw, lngRaw] = (e.coord ?? "").split(",");
    // Remarks (mostly suspension periods) go stale in the older Chinese
    // file: when the English record's updateDate is newer, its remarks
    // win — a removed English remark means the suspension is over, so
    // the old Chinese remark is dropped in BOTH languages rather than
    // shown as current (or copied into English). A newer English
    // suspension remark with an older Chinese one shows in Chinese mode
    // labelled English-only, never with the stale Chinese dates.
    const remarksZh = cleanNA(z?.remarks ?? "");
    const remarksEn = cleanNA(e.remarks ?? "");
    const enRecordNewer = Boolean(z && (e.update ?? "") > (z.update ?? ""));
    const suspension = /suspension|暫停服務|永久關閉|permanently closed/i;
    let remarks: Bi;
    if (enRecordNewer && suspension.test(`${remarksZh} ${remarksEn}`)) {
      remarks = remarksEn
        ? biPair("", remarksEn)
        : { zh: "", en: "" };
    } else {
      remarks = biPair(remarksZh, remarksEn);
    }
    // All portable toilets carry districtID "CW" in the source regardless
    // of location; their remarks field carries the district name instead.
    // Use it only when it matches a known district, else not stated.
    const remarksDistrict = Object.values(FEHD_DISTRICTS).find(
      (d) => d.zh === remarksZh || d.en === remarksEn,
    );
    const district =
      e.type === "portable_toilet"
        ? (remarksDistrict ?? { zh: "地區未明（來源未分區）", en: "District not stated in source" })
        : (FEHD_DISTRICTS[e.district ?? ""] ??
          biPair("", e.district ?? ""));
    if (remarksDistrict && e.type === "portable_toilet") {
      remarks = { zh: "", en: "" };
    }
    const sub = subtype[e.type ?? ""] as Bi;
    items.push({
      id: `toilet-${id}`,
      type: "toilet",
      name: biOf(z?.name ?? "", e.name ?? ""),
      address: biOf(z?.address ?? "", e.address ?? ""),
      district,
      hours: biOf(
        cleanNA(z?.hours ?? "") ||
          (cleanNA(e.hours ?? "") === "24 hours" ? "24 小時" : ""),
        cleanNA(e.hours ?? ""),
      ),
      detail: {
        zh: [sub.zh, remarks.zh].filter(Boolean).join("；"),
        en: [sub.en, remarks.en].filter(Boolean).join("; "),
      },
      lat: round6(num((latRaw ?? "").trim())),
      lng: round6(num((lngRaw ?? "").trim())),
    });
  }
  if (items.length === 0) throw new Error("FEHD toilet list was empty");
  return {
    items,
    updatedAt: genEn ? `${genEn}T00:00:00+08:00` : null,
    note: {
      zh: `食環署設施檔：英文檔生成 ${genEn || "不詳"}、中文檔生成 ${genTc || "不詳"}（中文檔較舊；中英文按編號配對，名稱地址跟你揀嘅語言，座標以英文檔為準${englishOnlyNames ? `；其中 ${englishOnlyNames} 個新紀錄中文檔未有，中文模式會標「只有英文」` : ""}）。`,
      en: `FEHD facility files: English file generated ${genEn || "unknown"}, Chinese file ${genTc || "unknown"} (Chinese file is older; records matched by ID, names/addresses follow your language, coordinates from the English file${englishOnlyNames ? `; ${englishOnlyNames} newer record(s) have no Chinese counterpart yet and are labelled English-only in Chinese mode` : ""}).`,
    },
  };
}

const RECYCLING_LEGEND_ZH: Record<string, string> = {
  "Recycling Bins at Public Place": "公共地方回收箱",
  "Recycling Spots": "回收點",
  "NGO Collection Points": "非政府機構回收點",
  "Recycling Stations/Recycling Stores": "回收環保站／回收便利點",
  "Street Corner Recycling Shops": "街角回收店",
  "Smart Bin": "智能回收箱",
  "Private Collection Points (e.g. housing estates, shopping centres)": "私人回收點（屋苑／商場等）",
};
const WASTE_ZH: Record<string, string> = {
  Paper: "廢紙",
  Plastics: "塑膠",
  "Plastic Bottle": "膠樽",
  Metals: "金屬",
  Glass: "玻璃",
  "Glass Bottles": "玻璃樽",
  "Food Waste": "廚餘",
  "Rechargeable Batteries": "充電池",
  "Fluorescent Lamp": "光管",
  "Fluorescent Lamps": "光管",
  "Electrical Appliances": "電器",
  "Regulated Electrical Equipment": "受規管電器",
  "Small Electrical and Electronic Equipment": "小型電器及電子設備",
  "Printer Cartridges": "打印機碳粉盒／墨盒",
  Computers: "電腦",
  "Barbeque Fork": "燒烤叉",
  "Other Description": "其他（來源未說明）",
  Clothing: "衣物",
  Clothes: "衣物",
  "Beverage Cartons": "飲品紙包",
};


/* ---- v2026.12.31-11 facility types: restaurants / pharmacies / schools ---- */

// FEHD licensed restaurants (daily XML, EN + TC). The licence lists
// carry no coordinates, so distance sorting and map pins are honestly
// unavailable for this type; the name still route-links by name+address.
const RESTAURANT_DISTRICTS: Record<string, Bi> = {
  "11": { zh: "東區", en: "Eastern" }, "12": { zh: "灣仔區", en: "Wan Chai" },
  "15": { zh: "南區", en: "Southern" }, "17": { zh: "離島區", en: "Islands" },
  "18": { zh: "中西區", en: "Central & Western" }, "31": { zh: "美食車", en: "Food truck" },
  "51": { zh: "觀塘區", en: "Kwun Tong" }, "52": { zh: "九龍城區", en: "Kowloon City" },
  "53": { zh: "黃大仙區", en: "Wong Tai Sin" }, "61": { zh: "油尖區", en: "Yau Tsim" },
  "62": { zh: "旺角區", en: "Mong Kok" }, "63": { zh: "深水埗區", en: "Sham Shui Po" },
  "91": { zh: "葵青區", en: "Kwai Tsing" }, "92": { zh: "荃灣區", en: "Tsuen Wan" },
  "93": { zh: "屯門區", en: "Tuen Mun" }, "94": { zh: "元朗區", en: "Yuen Long" },
  "95": { zh: "大埔區", en: "Tai Po" }, "96": { zh: "北區", en: "North" },
  "97": { zh: "沙田區", en: "Sha Tin" }, "98": { zh: "西貢區", en: "Sai Kung" },
};
const RESTAURANT_TYPES: Record<string, Bi> = {
  RL: { zh: "普通食肆牌照", en: "General restaurant licence" },
  RR: { zh: "小食食肆牌照", en: "Light refreshment restaurant licence" },
  MR: { zh: "水上食肆牌照", en: "Marine restaurant licence" },
};

async function fetchRestaurants(
  signal: AbortSignal,
): Promise<{ items: FacilityItem[]; updatedAt: string | null; note: Bi }> {
  const [xmlEn, xmlTc] = await Promise.all([
    fetchText2("https://www.fehd.gov.hk/english/licensing/license/text/LP_Restaurants_EN.XML", signal, { timeoutMs: 30_000 }),
    fetchText2("https://www.fehd.gov.hk/tc_chi/licensing/license/text/LP_Restaurants_TC.XML", signal, { timeoutMs: 30_000 }).catch(() => ""),
  ]);
  const parse = (xml: string) => {
    const map = new Map<string, Record<string, string>>();
    for (const m of xml.matchAll(/<LP>([\s\S]*?)<\/LP>/g)) {
      const block = m[1] ?? "";
      const lic = tagText2(block, "LICNO");
      if (!lic) continue;
      map.set(lic, {
        type: tagText2(block, "TYPE"), dist: tagText2(block, "DIST"),
        name: tagText2(block, "SS"), address: tagText2(block, "ADR"),
        exp: tagText2(block, "EXPDATE"),
      });
    }
    return map;
  };
  const en = parse(xmlEn);
  const tc = parse(xmlTc);
  const gen = tagText2(xmlEn, "GENERATION_DATE");
  const items: FacilityItem[] = [];
  for (const [lic, e] of en) {
    const z = tc.get(lic);
    const typeBi = RESTAURANT_TYPES[e.type ?? ""] ?? biPair("", e.type ?? "");
    items.push({
      id: `restaurant-${lic}`,
      type: "restaurant",
      name: (e.name || z?.name)
        ? biOf(z?.name ?? "", e.name ?? "")
        : { zh: `牌照 ${lic}（來源無店名）`, en: `Licence ${lic} (no shop sign in source)` },
      address: biOf(z?.address ?? "", e.address ?? ""),
      district: RESTAURANT_DISTRICTS[e.dist ?? ""] ?? biPair("", e.dist ?? ""),
      hours: { zh: "", en: "" },
      detail: {
        zh: [typeBi.zh, e.exp ? `牌照到期 ${e.exp}` : ""].filter(Boolean).join("；"),
        en: [typeBi.en, e.exp ? `Licence expires ${e.exp}` : ""].filter(Boolean).join("; "),
      },
      lat: null,
      lng: null,
    });
  }
  if (items.length === 0) throw new Error("FEHD restaurant list was empty");
  return {
    items,
    updatedAt: gen ? `${gen}T00:00:00+08:00` : null,
    note: {
      zh: `食環署持牌食肆名單（每日上午 9 時更新，生成日期 ${gen || "不詳"}）：只係持牌處所，唔包括評分、菜式或營業時間（來源無提供）。名單無座標，所以呢類無距離排序同地圖圖釘；撳名用名稱加地址開 Google Maps 步行路線。`,
      en: `FEHD licensed restaurants (updated daily at 9am, generated ${gen || "unknown"}): licensed premises only — no ratings, cuisine or opening hours (not in the source). The list carries no coordinates, so this type has no distance sorting or map pins; tap a name for walking directions by name + address.`,
    },
  };
}

// DH licensed pharmacies (Authorized Sellers of Poisons), English-only
// source, no coordinates. Chinese mode labels names/addresses
// 「只有英文」 via biPair (v2026.12.31-6 rule).
async function fetchPharmacies(
  signal: AbortSignal,
): Promise<{ items: FacilityItem[]; updatedAt: string | null; note: Bi }> {
  const xml = await fetchText2("https://www.drugoffice.gov.hk/eps/psi/LicPharmacyList.xml", signal);
  const items: FacilityItem[] = [];
  let i = 0;
  for (const m of xml.matchAll(/<licPharmacy>([\s\S]*?)<\/licPharmacy>/g)) {
    const block = m[1] ?? "";
    const name = tagText2(block, "companyName");
    if (!name) continue;
    const tel = tagText2(block, "telNo");
    items.push({
      id: `pharmacy-${i++}`,
      type: "pharmacy",
      name: biOf("", name),
      address: biOf("", tagText2(block, "companyAddress")),
      district: biOf("", tagText2(block, "district")),
      hours: { zh: "", en: "" },
      detail: {
        zh: ["獲授權毒藥銷售商（藥房）", tel ? `電話 ${tel}` : ""].filter(Boolean).join("；"),
        en: ["Authorized Seller of Poisons (pharmacy)", tel ? `Tel ${tel}` : ""].filter(Boolean).join("; "),
      },
      lat: null,
      lng: null,
    });
  }
  if (items.length === 0) throw new Error("DH pharmacy list was empty");
  return {
    items,
    updatedAt: null,
    note: {
      zh: "衞生署持牌藥房（獲授權毒藥銷售商）名單，來源只有英文，中文模式會標「只有英文」；唔包括列載毒藥銷售商（藥行）。名單無座標，所以呢類無距離排序同地圖圖釘；撳名用名稱加地址開 Google Maps 步行路線。",
      en: "Department of Health licensed pharmacies (Authorized Sellers of Poisons); the source is English only and is labelled as such in Chinese mode. Listed Sellers of Poisons (medicine stores) are not included. No coordinates in the source, so no distance sorting or map pins; tap a name for walking directions by name + address.",
    },
  };
}

// EDB school location & information (monthly CSV, bilingual, with
// coordinates): government/aided/DSS/private/ESF/international schools,
// kindergartens and kindergarten-cum-child-care centres.
async function fetchSchools(
  signal: AbortSignal,
): Promise<{ items: FacilityItem[]; updatedAt: string | null; note: Bi }> {
  const csv = await fetchText2(
    "https://www.edb.gov.hk/attachment/en/student-parents/sch-info/sch-search/sch-location-info/SCH_LOC_EDB.csv",
    signal,
    { timeoutMs: 30_000 },
  );
  const rows = parseCsv(csv);
  const header = rows[0] ?? [];
  const col = (name: string) => header.findIndex((h) => h.trim() === name);
  const idx = {
    no: col("SCHOOL NO."), catEn: col("ENGLISH CATEGORY"), catZh: col("中文類別"),
    nameEn: col("ENGLISH NAME"), nameZh: col("中文名稱"),
    addrEn: col("ENGLISH ADDRESS"), addrZh: col("中文地址"),
    lng: col("LONGITUDE"), lat: col("LATITUDE"),
    genderEn: col("STUDENTS GENDER"), genderZh: col("就讀學生性別"),
    sessionEn: col("SESSION"), sessionZh: col("學校授課時間"),
    distEn: col("DISTRICT"), distZh: col("分區"),
    finEn: col("FINANCE TYPE"), finZh: col("資助種類"),
    levelEn: col("SCHOOL LEVEL"), levelZh: col("學校類型"),
    tel: col("TELEPHONE"),
  };
  const get = (row: string[], i: number) => (i >= 0 ? cleanNA((row[i] ?? "").trim()) : "");
  const items: FacilityItem[] = [];
  for (const row of rows.slice(1)) {
    const nameEn = get(row, idx.nameEn);
    const nameZh = get(row, idx.nameZh);
    if (!nameEn && !nameZh) continue;
    const tel = get(row, idx.tel);
    items.push({
      id: `school-${get(row, idx.no) || items.length}`,
      type: "school",
      name: biOf(nameZh, nameEn),
      address: biOf(get(row, idx.addrZh), get(row, idx.addrEn)),
      district: biOf(get(row, idx.distZh), get(row, idx.distEn)),
      hours: { zh: "", en: "" },
      detail: {
        zh: [get(row, idx.catZh), get(row, idx.levelZh), get(row, idx.finZh),
          get(row, idx.genderZh), get(row, idx.sessionZh), tel ? `電話 ${tel}` : ""]
          .filter(Boolean).join("；"),
        en: [get(row, idx.catEn), get(row, idx.levelEn), get(row, idx.finEn),
          get(row, idx.genderEn), get(row, idx.sessionEn), tel ? `Tel ${tel}` : ""]
          .filter(Boolean).join("; "),
      },
      lat: round6(num(get(row, idx.lat))),
      lng: round6(num(get(row, idx.lng))),
    });
  }
  if (items.length === 0) throw new Error("EDB school list was empty");
  return {
    items,
    updatedAt: null,
    note: {
      zh: "教育局學校位置及資料（每月更新）：官立、資助、直資、私立、英基、國際學校、幼稚園及幼稚園暨幼兒中心嘅名稱、地址、座標同基本資料，以教育局公布為準。",
      en: "Education Bureau school location & information (monthly): names, addresses, coordinates and basic information for government, aided, DSS, private, ESF and international schools, kindergartens and kindergarten-cum-child-care centres, as published by EDB.",
    },
  };
}

async function fetchFacilityPart(
  type: string,
  signal: AbortSignal,
): Promise<{ items: FacilityItem[]; updatedAt: string | null; note: Bi }> {
  if (type === "toilet") return fetchFehdToilets(signal);
  if (type === "restaurant") return fetchRestaurants(signal);
  if (type === "pharmacy") return fetchPharmacies(signal);
  if (type === "school") return fetchSchools(signal);
  const generic = (
    features: CsdiFeature[],
    map: (f: CsdiFeature, p: Record<string, unknown>, i: number) => FacilityItem,
    updatedKey: string | null,
    note: Bi,
  ) => {
    if (features.length === 0) throw new Error(`${type} list was empty`);
    let updatedAt: string | null = null;
    if (updatedKey) {
      for (const f of features) {
        const iso = epochMsIso((f.properties ?? {})[updatedKey]);
        if (iso && (!updatedAt || iso > updatedAt)) updatedAt = iso;
      }
    }
    return { items: features.map((f, i) => map(f, f.properties ?? {}, i)), updatedAt, note };
  };
  switch (type) {
    case "water": {
      const features = await fetchCsdi("lcsd_rcd_1671530248519_33416", signal, {
        outFields:
          "Name_of_Building_or_Facility_EN,Street_EN,District_EN,Location_EN,Type_of_Water_Dispenser_EN,Number_of_Water_Dispenser,Service_Hours_From,Service_Hours_To,Service_Hours_Exception_EN,Water_Temperature_EN,Indoor_Outdoor_EN,Name_of_Building_or_Facility_TC,Street_TC,District_TC,Location_TC,Type_of_Water_Dispenser_TC,Service_Hours_Exception_TC,Water_Temperature_TC,Indoor_Outdoor_TC",
      });
      return generic(
        features,
        (f, p, i) => ({
          id: `water-${i}`,
          type,
          name: biOf(propStr(p, "Name_of_Building_or_Facility_TC"), propStr(p, "Name_of_Building_or_Facility_EN")),
          address: biOf(propStr(p, "Street_TC"), propStr(p, "Street_EN")),
          district: biOf(propStr(p, "District_TC"), propStr(p, "District_EN")),
          hours: biOf(
            [propStr(p, "Service_Hours_From") && propStr(p, "Service_Hours_To")
              ? `${propStr(p, "Service_Hours_From")}–${propStr(p, "Service_Hours_To")}`
              : "", propStr(p, "Service_Hours_Exception_TC")].filter(Boolean).join("；"),
            [propStr(p, "Service_Hours_From") && propStr(p, "Service_Hours_To")
              ? `${propStr(p, "Service_Hours_From")}–${propStr(p, "Service_Hours_To")}`
              : "", propStr(p, "Service_Hours_Exception_EN")].filter(Boolean).join("; "),
          ),
          detail: biOf(
            [propStr(p, "Location_TC"), propStr(p, "Type_of_Water_Dispenser_TC"),
             propStr(p, "Number_of_Water_Dispenser") ? `${propStr(p, "Number_of_Water_Dispenser")} 部` : "",
             propStr(p, "Water_Temperature_TC"), propStr(p, "Indoor_Outdoor_TC")].filter(Boolean).join("；"),
            [propStr(p, "Location_EN"), propStr(p, "Type_of_Water_Dispenser_EN"),
             propStr(p, "Number_of_Water_Dispenser") ? `${propStr(p, "Number_of_Water_Dispenser")} unit(s)` : "",
             propStr(p, "Water_Temperature_EN"), propStr(p, "Indoor_Outdoor_EN")].filter(Boolean).join("; "),
          ),
          ...csdiCoords(f),
        }),
        null,
        { zh: "只涵蓋康文署場地內飲水機，唔係全港所有飲水機。", en: "Water dispensers in LCSD venues only — not every dispenser in Hong Kong." },
      );
    }
    case "library": {
      const features = await fetchCsdi("lcsd_rcd_1629267205214_44807", signal, {
        outFields: "NameEN,AddressEN,NameTC,AddressTC,LibraryTypeEN,LibraryTypeTC,DistrictEN,DistrictTC,OpeningHoursEN,OpeningHoursTC,LASTUPDATE",
      });
      return generic(
        features,
        (f, p, i) => ({
          id: `library-${i}`,
          type,
          name: biOf(propStr(p, "NameTC"), propStr(p, "NameEN")),
          address: biOf(propStr(p, "AddressTC"), propStr(p, "AddressEN")),
          district: biOf(propStr(p, "DistrictTC"), propStr(p, "DistrictEN")),
          hours: biOf(cleanNA(propStr(p, "OpeningHoursTC")), cleanNA(propStr(p, "OpeningHoursEN"))),
          detail: biOf(propStr(p, "LibraryTypeTC"), propStr(p, "LibraryTypeEN")),
          ...csdiCoords(f),
        }),
        "LASTUPDATE",
        { zh: "康文署圖書館，包括流動圖書館停靠點；開放時間「N.A.」即來源無提供。", en: "LCSD libraries including mobile-library stops; opening hours shown as N.A. in the source are treated as not provided." },
      );
    }
    case "sports": {
      const features = await fetchCsdi("lcsd_rcd_1629267205215_31341", signal, {
        outFields: "NameEN,AddressEN,NameTC,AddressTC,DistrictEN,DistrictTC,FacilityTypeEN,FacilityTypeTC,OpeningHoursEN,OpeningHoursTC,LASTUPDATE",
      });
      return generic(
        features,
        (f, p, i) => ({
          id: `sports-${i}`,
          type,
          name: biOf(propStr(p, "NameTC"), propStr(p, "NameEN")),
          address: biOf(propStr(p, "AddressTC"), propStr(p, "AddressEN")),
          district: biOf(propStr(p, "DistrictTC"), propStr(p, "DistrictEN")),
          hours: biOf(cleanNA(propStr(p, "OpeningHoursTC")), cleanNA(propStr(p, "OpeningHoursEN"))),
          detail: biOf(propStr(p, "FacilityTypeTC"), propStr(p, "FacilityTypeEN")),
          ...csdiCoords(f),
        }),
        "LASTUPDATE",
        { zh: "康文署體育館；開放時間「N.A.」即來源無提供。", en: "LCSD sports centres; opening hours shown as N.A. in the source are treated as not provided." },
      );
    }
    case "clinic": {
      const features = await fetchCsdi("dh_rcd_1629267205213_98466", signal, {
        outFields: "NameEN,AddressEN,NameTC,AddressTC,CategoryEN,CategoryTC,DistrictEN,DistrictTC,OpeningHoursEN,OpeningHoursTC,LastUpdate",
      });
      return generic(
        features,
        (f, p, i) => ({
          id: `clinic-${i}`,
          type,
          name: biOf(propStr(p, "NameTC"), propStr(p, "NameEN")),
          address: biOf(propStr(p, "AddressTC"), propStr(p, "AddressEN")),
          district: biOf(propStr(p, "DistrictTC"), propStr(p, "DistrictEN")),
          hours: biOf(
            stripHtml(propStr(p, "OpeningHoursTC")).slice(0, 240),
            stripHtml(propStr(p, "OpeningHoursEN")).slice(0, 240),
          ),
          detail: biOf(propStr(p, "CategoryTC"), propStr(p, "CategoryEN")),
          ...csdiCoords(f),
        }),
        "LastUpdate",
        { zh: "只涵蓋衞生署轄下診所及健康中心，唔包括醫管局普通科門診同私家診所。", en: "Department of Health clinics / health centres only — not HA general outpatient clinics or private clinics." },
      );
    }
    case "recycling": {
      const features = await fetchCsdi("epd_rcd_1630899452408_9505", signal, {
        where: "cp_state='Accepted' AND accessibilty_notes='Note: For public use'",
        outFields: "cp_id,district_id,address_en,address2_en,address_tc,address2_tc,waste_type,legend,openhour_en,openhour_tc",
      });
      return generic(
        features,
        (f, p, i) => {
          const legendEn = propStr(p, "legend");
          const wasteEn = propStr(p, "waste_type");
          const wasteZh = wasteEn
            .split(",")
            .map((w) => WASTE_ZH[w.trim()] ?? `${w.trim()}（只有英文）`)
            .filter(Boolean)
            .join("、");
          return {
            id: `recycling-${propStr(p, "cp_id") || i}`,
            type,
            name: biOf(propStr(p, "address_tc"), propStr(p, "address_en")),
            address: biOf(propStr(p, "address2_tc"), propStr(p, "address2_en")),
            district: (() => {
              const raw = propStr(p, "district_id").replace(/_/g, " ");
              const zhMap: Record<string, string> = {
                // district_id publishes "Central_Western", not
                // "Central_and_Western" (186 points showed English
                // district in Chinese mode before v2026.12.31-6).
                "Central Western": "中西區",
                "Central and Western": "中西區", "Wan Chai": "灣仔區", Eastern: "東區",
                Southern: "南區", "Yau Tsim Mong": "油尖旺區", "Sham Shui Po": "深水埗區",
                "Kowloon City": "九龍城區", "Wong Tai Sin": "黃大仙區", "Kwun Tong": "觀塘區",
                "Kwai Tsing": "葵青區", "Tsuen Wan": "荃灣區", "Tuen Mun": "屯門區",
                "Yuen Long": "元朗區", North: "北區", "Tai Po": "大埔區",
                "Sha Tin": "沙田區", "Sai Kung": "西貢區", Islands: "離島區",
              };
              return biOf(
                zhMap[raw] ?? "",
                raw === "Central Western" ? "Central & Western" : raw,
              );
            })(),
            hours: biOf(cleanNA(propStr(p, "openhour_tc")), cleanNA(propStr(p, "openhour_en"))),
            detail: biOf(
              [RECYCLING_LEGEND_ZH[legendEn] ?? (legendEn ? `${legendEn}（只有英文）` : ""), wasteZh ? `回收：${wasteZh}` : ""].filter(Boolean).join("；"),
              [legendEn, wasteEn ? `Accepts: ${wasteEn}` : ""].filter(Boolean).join("; "),
            ),
            ...csdiCoords(f),
          };
        },
        null,
        { zh: "只顯示標明「公眾使用」嘅回收點；屋苑／商場住戶或職員專用點已剔除，唔係全部回收點。", en: "Only collection points marked for public use; residents'/staff-only points are excluded — not every recycling point." },
      );
    }
    case "postbox": {
      const features = await fetchCsdi("hkpo_rcd_1638773801007_13653", signal, {
        outFields: "NameEN,AddressEN,NameTC,AddressTC,DistrictEN,DistrictTC,SubDistrictEN,SubDistrictTC,LastCollectionTimeEN,LastCollectionTimeTC,LastUpdate",
      });
      return generic(
        features,
        (f, p, i) => ({
          id: `postbox-${i}`,
          type,
          name: biOf(propStr(p, "NameTC"), propStr(p, "NameEN")),
          address: biOf(propStr(p, "AddressTC"), propStr(p, "AddressEN")),
          district: biOf(propStr(p, "DistrictTC"), propStr(p, "DistrictEN")),
          hours: biOf(
            propStr(p, "LastCollectionTimeTC") ? `最後收信：${propStr(p, "LastCollectionTimeTC")}` : "",
            propStr(p, "LastCollectionTimeEN") ? `Last collection: ${propStr(p, "LastCollectionTimeEN")}` : "",
          ),
          detail: biOf(propStr(p, "SubDistrictTC"), propStr(p, "SubDistrictEN")),
          ...csdiCoords(f),
        }),
        "LastUpdate",
        { zh: "香港郵政街頭郵箱，顯示最後收信時間。", en: "Hongkong Post street posting boxes, with last collection time." },
      );
    }
    case "aed": {
      const features = await fetchCsdi("cas_rcd_1760514953940_75632", signal, {
        outFields: "Premise,Premise_TC,Address,Address_TC,Location,Location_T",
      });
      return generic(
        features,
        (f, p, i) => ({
          id: `aed-${i}`,
          type,
          name: biOf(propStr(p, "Premise_TC"), propStr(p, "Premise")),
          address: biOf(propStr(p, "Address_TC"), propStr(p, "Address")),
          district: { zh: "", en: "" },
          hours: { zh: "", en: "" },
          detail: biOf(propStr(p, "Location_T"), propStr(p, "Location")),
          ...csdiCoords(f),
        }),
        null,
        { zh: "只涵蓋民安隊辦事處／訓練中心嘅 AED，唔係全港所有 AED。緊急打 999。", en: "AEDs at Civil Aid Service offices / training centres only — not all AEDs in Hong Kong. Call 999 in an emergency." },
      );
    }
    default:
      throw new Error(`Unknown facility type ${type}`);
  }
}

export const FACILITY_TYPES = [
  "toilet", "water", "library", "sports", "clinic", "recycling", "postbox", "aed",
  "restaurant", "pharmacy", "school",
] as const;

export async function fetchFacilities(signal: AbortSignal): Promise<SourceResult> {
  const settled = await Promise.allSettled(
    FACILITY_TYPES.map((type) => fetchFacilityPart(type, signal)),
  );
  const items: FacilityItem[] = [];
  const parts = settled.map((result, i) => {
    const type = FACILITY_TYPES[i] as string;
    if (result.status === "fulfilled") {
      items.push(...result.value.items);
      return {
        type,
        count: result.value.items.length,
        updatedAt: result.value.updatedAt,
        error: null as string | null,
        note: result.value.note,
      };
    }
    return {
      type,
      count: 0,
      updatedAt: null,
      error: result.reason instanceof Error ? result.reason.message : String(result.reason),
      note: { zh: "", en: "" },
    };
  });
  if (items.length === 0) {
    throw new Error("All facility datasets failed to load");
  }
  const updated = parts
    .map((p) => p.updatedAt)
    .filter((v): v is string => Boolean(v))
    .sort()
    .at(-1);
  return { data: { items, parts }, sourceUpdatedAt: updated ?? null };
}

/* ------------------------------ ferries ----------------------------- */
// Hong Kong & Kowloon Ferry ETA API (1-minute updates). An empty ETA
// list means the API returned no ETA at fetch time — shown as such,
// never filled with timetable guesses.

interface HkkfRoute {
  route_id: number;
  route_name_en?: string;
  route_name_tc?: string;
  origin_en?: string;
  origin_tc?: string;
  destination_en?: string;
  destination_tc?: string;
}

export async function fetchFerry(signal: AbortSignal): Promise<SourceResult> {
  const routeJson = await fetchJson2<{ generated_timestamp?: string; data?: HkkfRoute[] }>(
    "https://www.hkkfeta.com/opendata/route",
    signal,
  );
  const routesRaw = routeJson.data ?? [];
  if (routesRaw.length === 0) throw new Error("HKKF route list was empty");
  const routes = await Promise.all(
    routesRaw.map(async (r) => {
      const etas: { direction: string; session: string; eta: string }[] = [];
      let etaError: string | null = null;
      for (const direction of ["outbound", "inbound"]) {
        try {
          const json = await fetchJson2<{
            data?: { session_time?: string; ETA?: string }[];
          }>(`https://www.hkkfeta.com/opendata/eta/${r.route_id}/${direction}`, signal);
          for (const row of json.data ?? []) {
            if (row.ETA) {
              etas.push({ direction, session: row.session_time ?? "", eta: row.ETA });
            }
          }
        } catch (e) {
          etaError = e instanceof Error ? e.message : String(e);
        }
      }
      etas.sort((a, b) => a.eta.localeCompare(b.eta));
      return {
        id: String(r.route_id),
        name: biOf(r.route_name_tc ?? "", r.route_name_en ?? ""),
        origin: biOf(r.origin_tc ?? "", r.origin_en ?? ""),
        destination: biOf(r.destination_tc ?? "", r.destination_en ?? ""),
        etas,
        etaError,
      };
    }),
  );
  return {
    data: { routes },
    sourceUpdatedAt: routeJson.generated_timestamp ?? null,
  };
}

// Cross-boundary ferries (Marine Department, 5-minute updates):
// China Ferry Terminal (CFT) and HK–Macao Ferry Terminal (MFT).
// English/Chinese files align row-for-row; verified live 2026-12-31.

export async function fetchCrossFerry(signal: AbortSignal): Promise<SourceResult> {
  const parse = (text: string) =>
    text
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.split("|").map((c) => c.trim()))
      .filter((cols) => cols.length >= 6 && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(cols[0] ?? ""));
  const load = async (kind: "arrival" | "depart") => {
    const [en, tc] = await Promise.all([
      fetchText2(`https://www.mardep.gov.hk/e_files/en/opendata/${kind}_en.csv`, signal),
      fetchText2(`https://www.mardep.gov.hk/e_files/hk/opendata/${kind}_tc.csv`, signal).catch(() => ""),
    ]);
    const enRows = parse(en);
    const tcRows = parse(tc);
    // Match Chinese rows by time + terminal + berth, not by row order:
    // the two files update minutes apart, and the old length-equality
    // check dropped ALL Chinese arrival names whenever the counts
    // differed by one sailing (v2026.12.31-6).
    const TERMINAL_ZH: Record<string, string> = {
      中港碼頭: "CFT",
      港澳碼頭: "MFT",
    };
    const tcByKey = new Map<string, string[][]>();
    for (const cols of tcRows) {
      const key = `${cols[0]}|${TERMINAL_ZH[cols[3] ?? ""] ?? cols[3]}|${cols[4]}`;
      const queue = tcByKey.get(key) ?? [];
      queue.push(cols);
      tcByKey.set(key, queue);
    }
    return enRows.map((cols) => {
      const z = tcByKey.get(`${cols[0]}|${cols[3]}|${cols[4]}`)?.shift();
      return {
        kind: kind === "arrival" ? "arr" : "dep",
        time: `${(cols[0] ?? "").replace(" ", "T")}:00+08:00`,
        place: biOf(z?.[1] ?? "", cols[1] ?? ""),
        operator: biOf(z?.[2] ?? "", cols[2] ?? ""),
        terminal: cols[3] ?? "",
        terminalName:
          cols[3] === "CFT"
            ? { zh: "中港碼頭", en: "China Ferry Terminal" }
            : cols[3] === "MFT"
              ? { zh: "港澳碼頭", en: "Hong Kong–Macao Ferry Terminal" }
              : biOf(z?.[3] ?? "", cols[3] ?? ""),
        berth: cols[4] ?? "",
        status: biOf(z?.[5] ?? "", cols[5] ?? ""),
      };
    });
  };
  const [arrivals, departures] = await Promise.all([load("arrival"), load("depart")]);
  const sailings = [...arrivals, ...departures].sort((a, b) => a.time.localeCompare(b.time));
  if (sailings.length === 0) throw new Error("Cross-boundary ferry list was empty");
  return withArchiveRoute({ data: { sailings }, sourceUpdatedAt: null }, [
    "https://www.mardep.gov.hk/e_files/en/opendata/arrival_en.csv",
    "https://www.mardep.gov.hk/e_files/hk/opendata/arrival_tc.csv",
    "https://www.mardep.gov.hk/e_files/en/opendata/depart_en.csv",
    "https://www.mardep.gov.hk/e_files/hk/opendata/depart_tc.csv",
  ]);
}

/* --------------------------- fuel + prices -------------------------- */
// Consumer Council Oil Price Watch pump prices (as-and-when updates;
// the feed carries no timestamp, so sourceUpdatedAt stays null).

export async function fetchFuel(signal: AbortSignal): Promise<SourceResult> {
  const json = await fetchJson2<
    {
      type?: { en?: string; tc?: string };
      prices?: { vendor?: { en?: string; tc?: string }; price?: string }[];
    }[]
  >("https://www.consumer.org.hk/pricewatch/oilwatch/opendata/oilprice.json", signal);
  const fuels = (Array.isArray(json) ? json : []).map((row) => ({
    type: biOf(row.type?.tc ?? "", row.type?.en ?? ""),
    prices: (row.prices ?? []).map((p) => ({
      vendor: biOf(p.vendor?.tc ?? "", p.vendor?.en ?? ""),
      price: num(p.price),
    })),
  }));
  if (fuels.length === 0) throw new Error("Fuel price list was empty");
  return withArchiveRoute({ data: { fuels }, sourceUpdatedAt: null }, [
    "https://www.consumer.org.hk/pricewatch/oilwatch/opendata/oilprice.json",
  ]);
}

// Consumer Council Online Price Watch (daily). Trimmed server-side:
// bilingual brand/name/category, per-supermarket prices, offers, and
// the lowest price. Day-to-day change is computed against the previous
// day's snapshot retained by the save step in actions.ts (previousDay);
// until a previous day exists the UI says comparison is unavailable.

export async function fetchPriceWatch(signal: AbortSignal): Promise<SourceResult> {
  const json = await fetchJson2<
    {
      code?: string;
      brand?: { en?: string; "zh-Hant"?: string };
      name?: { en?: string; "zh-Hant"?: string };
      cat1Name?: { en?: string; "zh-Hant"?: string };
      prices?: { supermarketCode?: string; price?: string }[];
      offers?: { supermarketCode?: string; en?: string; "zh-Hant"?: string }[];
    }[]
  >("https://online-price-watch.consumer.org.hk/opw/opendata/pricewatch.json", signal);
  const products = (Array.isArray(json) ? json : [])
    .map((p) => {
      const prices = (p.prices ?? [])
        .map((pr) => ({ shop: pr.supermarketCode ?? "", price: num(pr.price) }))
        .filter((pr): pr is { shop: string; price: number } => pr.price != null && pr.shop !== "");
      const minPrice = prices.length ? Math.min(...prices.map((pr) => pr.price)) : null;
      return {
        code: p.code ?? "",
        brand: biOf(p.brand?.["zh-Hant"] ?? "", p.brand?.en ?? ""),
        name: biOf(p.name?.["zh-Hant"] ?? "", p.name?.en ?? ""),
        category: biOf(p.cat1Name?.["zh-Hant"] ?? "", p.cat1Name?.en ?? ""),
        prices,
        offers: (p.offers ?? []).map((o) => {
          // A few offers publish the English sentence in the Chinese
          // field too ("Buy 2 to save $60.00"); translate that fixed
          // pattern instead of showing English in Chinese mode.
          const zhOffer = (o["zh-Hant"] ?? "").replace(
            /^Buy (\d+) to save \$([\d.]+)$/i,
            "買 $1 件慳 $$$2",
          );
          return {
            shop: o.supermarketCode ?? "",
            text: biOf(zhOffer, o.en ?? ""),
          };
        }),
        minPrice,
      };
    })
    .filter((p) => p.code !== "" && p.prices.length > 0);
  if (products.length === 0) throw new Error("Online Price Watch list was empty");
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  const archiveHit = peekArchiveHit(
    "https://online-price-watch.consumer.org.hk/opw/opendata/pricewatch.json",
  );
  return withArchiveRoute(
    {
      data: {
        products,
        // Archive route: the snapshot's date, not today — the card and
        // the day-to-day comparison must not call yesterday's prices
        // today's.
        date: archiveHit ? archiveHit.slice(0, 10) : now.toISOString().slice(0, 10),
        previousDay: null as { date: string; minPrices: Record<string, number> } | null,
      },
      sourceUpdatedAt: null,
    },
    ["https://online-price-watch.consumer.org.hk/opw/opendata/pricewatch.json"],
  );
}

/* ------------------------- cultural programmes ---------------------- */
// LCSD cultural events (daily): events.xml + venues.xml + eventDates.xml.
// Venues carry no district/coordinate fields in the feed, so district is
// inferred only from explicit district/area names in the venue name and
// labelled as name-based; unmatched venues stay "district not stated".

const VENUE_DISTRICT_KEYWORDS: { district: Bi; keywords: string[] }[] = [
  { district: { zh: "中西區", en: "Central & Western" }, keywords: ["中西區", "Central and Western", "Central & Western", "上環", "Sheung Wan", "香港大會堂", "Hong Kong City Hall", "西營盤", "Sai Ying Pun", "堅尼地城", "Kennedy Town"] },
  { district: { zh: "灣仔區", en: "Wan Chai" }, keywords: ["灣仔", "Wan Chai", "銅鑼灣", "Causeway Bay", "跑馬地", "Happy Valley", "香港會議展覽", "Convention and Exhibition"] },
  { district: { zh: "東區", en: "Eastern" }, keywords: ["東區", "Eastern District", "西灣河", "Sai Wan Ho", "筲箕灣", "Shau Kei Wan", "柴灣", "Chai Wan", "北角", "North Point", "鰂魚涌", "Quarry Bay"] },
  { district: { zh: "南區", en: "Southern" }, keywords: ["南區", "Southern District", "香港仔", "Aberdeen", "鴨脷洲", "Ap Lei Chau", "赤柱", "Stanley"] },
  { district: { zh: "油尖旺區", en: "Yau Tsim Mong" }, keywords: ["油尖旺", "Yau Tsim Mong", "尖沙咀", "Tsim Sha Tsui", "油麻地", "Yau Ma Tei", "旺角", "Mong Kok", "香港文化中心", "Hong Kong Cultural Centre", "太空館", "Space Museum", "藝術館", "Museum of Art", "科學館", "Science Museum", "歷史博物館", "Museum of History"] },
  { district: { zh: "深水埗區", en: "Sham Shui Po" }, keywords: ["深水埗", "Sham Shui Po", "長沙灣", "Cheung Sha Wan", "石硤尾", "Shek Kip Mei"] },
  { district: { zh: "九龍城區", en: "Kowloon City" }, keywords: ["九龍城", "Kowloon City", "紅磡", "Hung Hom", "高山劇場", "Ko Shan Theatre", "土瓜灣", "To Kwa Wan", "何文田", "Ho Man Tin"] },
  { district: { zh: "黃大仙區", en: "Wong Tai Sin" }, keywords: ["黃大仙", "Wong Tai Sin", "牛池灣", "Ngau Chi Wan", "鑽石山", "Diamond Hill", "慈雲山", "Tsz Wan Shan"] },
  { district: { zh: "觀塘區", en: "Kwun Tong" }, keywords: ["觀塘", "Kwun Tong", "牛頭角", "Ngau Tau Kok", "油塘", "Yau Tong", "藍田", "Lam Tin"] },
  { district: { zh: "葵青區", en: "Kwai Tsing" }, keywords: ["葵青", "Kwai Tsing", "葵涌", "Kwai Chung", "青衣", "Tsing Yi"] },
  { district: { zh: "荃灣區", en: "Tsuen Wan" }, keywords: ["荃灣", "Tsuen Wan"] },
  { district: { zh: "屯門區", en: "Tuen Mun" }, keywords: ["屯門", "Tuen Mun"] },
  { district: { zh: "元朗區", en: "Yuen Long" }, keywords: ["元朗", "Yuen Long", "天水圍", "Tin Shui Wai"] },
  { district: { zh: "北區", en: "North" }, keywords: ["北區", "North District", "上水", "Sheung Shui", "粉嶺", "Fanling"] },
  { district: { zh: "大埔區", en: "Tai Po" }, keywords: ["大埔", "Tai Po"] },
  { district: { zh: "沙田區", en: "Sha Tin" }, keywords: ["沙田", "Sha Tin", "馬鞍山", "Ma On Shan", "文化博物館", "Heritage Museum"] },
  { district: { zh: "西貢區", en: "Sai Kung" }, keywords: ["西貢", "Sai Kung", "將軍澳", "Tseung Kwan O", "坑口", "Hang Hau"] },
  { district: { zh: "離島區", en: "Islands" }, keywords: ["離島", "Islands District", "東涌", "Tung Chung", "長洲", "Cheung Chau", "梅窩", "Mui Wo", "大澳", "Tai O"] },
];

export async function fetchCulture(signal: AbortSignal): Promise<SourceResult> {
  const [eventsXml, venuesXml, datesXml] = await Promise.all([
    fetchText2("https://www.lcsd.gov.hk/datagovhk/event/events.xml", signal),
    fetchText2("https://www.lcsd.gov.hk/datagovhk/event/venues.xml", signal),
    fetchText2("https://www.lcsd.gov.hk/datagovhk/event/eventDates.xml", signal),
  ]);
  const venues = new Map<string, Bi>();
  for (const m of venuesXml.matchAll(/<venue id="(\d+)">([\s\S]*?)<\/venue>/g)) {
    const block = m[2] ?? "";
    venues.set(m[1] ?? "", biOf(tagText2(block, "venuec"), tagText2(block, "venuee")));
  }
  const hkNow = new Date(Date.now() + 8 * 3600 * 1000);
  const today = hkNow.toISOString().slice(0, 10).replace(/-/g, "");
  const horizonDate = new Date(hkNow.getTime() + 90 * 86400 * 1000);
  const horizon = horizonDate.toISOString().slice(0, 10).replace(/-/g, "");
  const datesByEvent = new Map<string, string[]>();
  for (const m of datesXml.matchAll(/<event id="(\d+)">([\s\S]*?)<\/event>/g)) {
    const dates = [...(m[2] ?? "").matchAll(/<indate>(?:<!\[CDATA\[)?(\d{8})/g)]
      .map((d) => d[1] ?? "")
      .filter((d) => d >= today && d <= horizon)
      .sort();
    if (dates.length > 0) datesByEvent.set(m[1] ?? "", [...new Set(dates)]);
  }
  const events = [];
  for (const m of eventsXml.matchAll(/<event id="(\d+)">([\s\S]*?)<\/event>/g)) {
    const id = m[1] ?? "";
    const block = m[2] ?? "";
    const dates = datesByEvent.get(id);
    if (!dates || dates.length === 0) continue;
    const venue = venues.get(tagText2(block, "venueid")) ?? { zh: "", en: "" };
    const venueText = `${venue.zh} ${venue.en}`;
    // Longest keyword wins so e.g. 屯門大會堂 matches 屯門, not a generic
    // hall name; unmatched venues stay district-not-stated.
    let district: Bi | null = null;
    let bestKeywordLength = 0;
    for (const candidate of VENUE_DISTRICT_KEYWORDS) {
      for (const keyword of candidate.keywords) {
        if (venueText.includes(keyword) && keyword.length > bestKeywordLength) {
          bestKeywordLength = keyword.length;
          district = candidate.district;
        }
      }
    }
    const fmtDate = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    events.push({
      id,
      title: biOf(tagText2(block, "titlec"), tagText2(block, "titlee")),
      venue,
      district,
      predate: biOf(tagText2(block, "predateC"), tagText2(block, "predateE")),
      price: biOf(tagText2(block, "pricec"), tagText2(block, "pricee")),
      ageLimit: biOf(tagText2(block, "agelimitc"), tagText2(block, "agelimite")),
      presenter: biOf(tagText2(block, "presenterorgc"), tagText2(block, "presenterorge")),
      desc: biOf(
        tagText2(block, "descc").slice(0, 200),
        tagText2(block, "desce").slice(0, 200),
      ),
      nextDates: dates.slice(0, 8).map(fmtDate),
      lastDate: fmtDate(dates.at(-1) ?? today),
      dateCount: dates.length,
    });
  }
  events.sort((a, b) => (a.nextDates[0] ?? "").localeCompare(b.nextDates[0] ?? ""));
  if (events.length === 0) throw new Error("LCSD cultural events list was empty");
  return withArchiveRoute(
    {
      data: {
        events: events.slice(0, 400),
        totalUpcoming: events.length,
        districtMatched: events.filter((e) => e.district != null).length,
      },
      sourceUpdatedAt: null,
    },
    [
      "https://www.lcsd.gov.hk/datagovhk/event/events.xml",
      "https://www.lcsd.gov.hk/datagovhk/event/venues.xml",
      "https://www.lcsd.gov.hk/datagovhk/event/eventDates.xml",
    ],
  );
}

/* --------------------------- exchange rates ------------------------- */
// HKMA daily reference rates (HKD per unit of foreign currency).
// Publication can lag — the actual rate date is always shown, and the
// card never calls these today's or bank buy/sell rates.

const FX_CURRENCIES: { code: string; name: Bi }[] = [
  { code: "usd", name: { zh: "美元", en: "US dollar" } },
  { code: "cny", name: { zh: "人民幣", en: "Chinese yuan" } },
  { code: "eur", name: { zh: "歐元", en: "Euro" } },
  { code: "gbp", name: { zh: "英鎊", en: "Pound sterling" } },
  { code: "jpy", name: { zh: "日圓", en: "Japanese yen" } },
  { code: "aud", name: { zh: "澳元", en: "Australian dollar" } },
  { code: "cad", name: { zh: "加元", en: "Canadian dollar" } },
  { code: "sgd", name: { zh: "新加坡元", en: "Singapore dollar" } },
  { code: "twd", name: { zh: "新台幣", en: "Taiwan dollar" } },
  { code: "krw", name: { zh: "韓圜", en: "Korean won" } },
  { code: "thb", name: { zh: "泰銖", en: "Thai baht" } },
  { code: "myr", name: { zh: "馬來西亞令吉", en: "Malaysian ringgit" } },
  { code: "chf", name: { zh: "瑞士法郎", en: "Swiss franc" } },
  { code: "php", name: { zh: "菲律賓披索", en: "Philippine peso" } },
  { code: "inr", name: { zh: "印度盧比", en: "Indian rupee" } },
  { code: "idr", name: { zh: "印尼盾", en: "Indonesian rupiah" } },
  { code: "zar", name: { zh: "南非蘭特", en: "South African rand" } },
];

export async function fetchFx(signal: AbortSignal): Promise<SourceResult> {
  const json = await fetchJson2<{
    result?: { records?: Record<string, unknown>[] };
  }>(
    "https://api.hkma.gov.hk/public/market-data-and-statistics/monthly-statistical-bulletin/er-ir/er-eeri-daily?pagesize=5",
    signal,
  );
  const records = json.result?.records ?? [];
  const latest = records[0];
  if (!latest || typeof latest.end_of_day !== "string") {
    throw new Error("HKMA exchange-rate list was empty");
  }
  const previous = records[1];
  const rates = FX_CURRENCIES.map(({ code, name }) => ({
    code: code.toUpperCase(),
    name,
    rate: typeof latest[code] === "number" ? (latest[code] as number) : null,
    prevRate:
      previous && typeof previous[code] === "number" ? (previous[code] as number) : null,
  })).filter((r) => r.rate != null);
  if (rates.length === 0) throw new Error("HKMA exchange rates were empty");
  return {
    data: {
      date: latest.end_of_day,
      prevDate: typeof previous?.end_of_day === "string" ? previous.end_of_day : null,
      rates,
    },
    sourceUpdatedAt: `${latest.end_of_day}T00:00:00+08:00`,
  };
}

/* ---------------- v2026.12.31-11 new sources ----------------
   Lightning + district wind (HKO), pollutant concentrations (EPD),
   roadworks (TD/HyD), TDAS route forecast (TD), government press
   releases (ISD RSS), HIBOR (HKMA). All probed live 2026-12-31. */

/** "202612312310" (HKT) -> ISO with +08:00. */
const hktStamp = (s: string): string | null => {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(s.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00` : null;
};

/* District wind: 10-minute mean direction/speed + max gust per station
   (HKO regional weather CSV, every 10 min, provisional). Blank speed
   (calm) stays null — never a fabricated zero. Lightning: count for
   the last complete clock hour (hourly, provisional), cloud-to-ground
   by region + cloud-to-cloud territory-wide. */
export async function fetchWind(signal: AbortSignal): Promise<SourceResult> {
  const [csvEn, csvTc, lhlEn, lhlTc] = await Promise.all([
    fetchText2("https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather/latest_10min_wind.csv", signal),
    fetchText2("https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather/latest_10min_wind_uc.csv", signal).catch(() => ""),
    fetchText2("https://data.weather.gov.hk/weatherAPI/opendata/opendata.php?dataType=LHL&lang=en&rformat=json", signal).catch(() => ""),
    fetchText2("https://data.weather.gov.hk/weatherAPI/opendata/opendata.php?dataType=LHL&lang=tc&rformat=json", signal).catch(() => ""),
  ]);
  const rowsEn = parseCsv(csvEn).slice(1).filter((r) => (r[1] ?? "").trim());
  const rowsTc = parseCsv(csvTc).slice(1).filter((r) => (r[1] ?? "").trim());
  if (rowsEn.length === 0) throw new Error("HKO wind list was empty");
  const stations = rowsEn.map((r, i) => {
    const z = rowsTc[i];
    return {
      name: biPair((z?.[1] ?? "").trim(), (r[1] ?? "").trim()),
      direction: biPair((z?.[2] ?? "").trim(), (r[2] ?? "").trim()),
      speed: num(r[3]),
      gust: num(r[4]),
    };
  });
  const windTime = hktStamp(rowsEn[0]?.[0] ?? "");
  let lightning: unknown = null;
  try {
    const en = JSON.parse(lhlEn) as { data?: string[][] };
    const tc = JSON.parse(lhlTc || "{}") as { data?: string[][] };
    const rows = en.data ?? [];
    if (rows.length > 0) {
      const period = rows[0]?.[0] ?? "";
      const [pStart = "", pEnd = ""] = period.split("-");
      const regions: { name: BiPair; count: number }[] = [];
      let cloudGround: number | null = null;
      let cloudCloud: number | null = null;
      rows.forEach((r, i) => {
        const count = Number(r[3] ?? "");
        if (Number.isNaN(count)) return;
        const regionEn = r[2] ?? "";
        if (r[1] === "Cloud-to-ground") {
          if (regionEn === "Hong Kong territory") cloudGround = count;
          else regions.push({ name: biPair(tc.data?.[i]?.[2] ?? "", regionEn), count });
        } else if (r[1] === "Cloud-to-cloud") cloudCloud = count;
      });
      lightning = {
        periodStart: hktStamp(pStart),
        periodEnd: hktStamp(pEnd),
        cloudGround,
        cloudCloud,
        regions,
      };
    }
  } catch {
    lightning = null; // wind still ships; lightning shown as unavailable
  }
  return withArchiveRoute(
    { data: { windTime, stations, lightning }, sourceUpdatedAt: windTime },
    [
      "https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather/latest_10min_wind.csv",
      "https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather/latest_10min_wind_uc.csv",
    ],
  );
}

/* Pollutant concentrations: past 24 hours, hourly, per AQHI station
   (EPD). "-" means not measured -> null. Values in µg/m³ as published.
   Chinese file names the stations; values come from the English file
   and are matched by station order after a count check, else by name
   position within each file's station sequence. */
const POLLUTANT_TAGS_EN = ["NO2", "O3", "SO2", "CO", "PM10", "PM2.5"] as const;
export async function fetchPollutants(signal: AbortSignal): Promise<SourceResult> {
  const [xmlEn, xmlTc] = await Promise.all([
    fetchText2("https://www.aqhi.gov.hk/epd/ddata/html/out/24pc_Eng.xml", signal),
    fetchText2("https://www.aqhi.gov.hk/epd/ddata/html/out/24pc_ChT.xml", signal).catch(() => ""),
  ]);
  const zhNames: string[] = [];
  for (const m of xmlTc.matchAll(/<PollutantConcentration>([\s\S]*?)<\/PollutantConcentration>/g)) {
    const name = tagText2(m[1] ?? "", "StationName");
    if (name && !zhNames.includes(name)) zhNames.push(name);
  }
  const byStation = new Map<string, { time: string; values: (number | null)[] }[]>();
  for (const m of xmlEn.matchAll(/<PollutantConcentration>([\s\S]*?)<\/PollutantConcentration>/g)) {
    const block = m[1] ?? "";
    const name = tagText2(block, "StationName");
    const dt = tagText2(block, "DateTime");
    const when = dt ? new Date(dt) : null;
    if (!name || !when || Number.isNaN(when.getTime())) continue;
    const values = POLLUTANT_TAGS_EN.map((tag) => {
      const raw = tagText2(block, tag.replace(".", "\\."));
      return raw === "-" || raw === "" ? null : num(raw);
    });
    const list = byStation.get(name) ?? [];
    list.push({ time: when.toISOString(), values });
    byStation.set(name, list);
  }
  if (byStation.size === 0) throw new Error("EPD pollutant list was empty");
  const enNames = [...byStation.keys()];
  const stations = enNames.map((nameEn, i) => {
    const hours = (byStation.get(nameEn) ?? []).sort((a, b) => a.time.localeCompare(b.time));
    const latest = hours[hours.length - 1];
    return {
      name: biPair(zhNames.length === enNames.length ? (zhNames[i] ?? "") : "", nameEn),
      latestTime: latest?.time ?? null,
      latest: latest?.values ?? [null, null, null, null, null, null],
      hours: hours.map((h) => ({ time: h.time, values: h.values })),
    };
  });
  const build = tagText2(xmlEn, "lastBuildDate");
  const buildDate = build ? new Date(build) : null;
  return withArchiveRoute(
    {
      data: { stations },
      sourceUpdatedAt:
        buildDate && !Number.isNaN(buildDate.getTime()) ? buildDate.toISOString() : null,
    },
    [
      "https://www.aqhi.gov.hk/epd/ddata/html/out/24pc_Eng.xml",
      "https://www.aqhi.gov.hk/epd/ddata/html/out/24pc_ChT.xml",
    ],
  );
}

/* Roadworks (TD/HyD): works involving lane closure on public roads
   with speed limit >= 70 km/h, in progress or under preparation.
   Ad-hoc updates; DATA.GOV.HK noted update suspension for system
   maintenance at probe time (2026-12-31) and the feed returned [].
   An empty list is reported as "source returned no records", never
   as "no roadworks in Hong Kong". */
export async function fetchRoadworks(signal: AbortSignal): Promise<SourceResult> {
  const json = await fetchJson2<Record<string, unknown>[]>(
    "https://resource.data.one.gov.hk/td/roadworks-location/get_all_the_roadworks.json",
    signal,
  );
  if (!Array.isArray(json)) throw new Error("Roadworks feed was not a list");
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v));
  const items = json.map((r, i) => ({
    id: str(r.roadworks_id) || `roadwork-${i}`,
    road: biPair(str(r.roadname_tc), str(r.roadname)),
    district: biPair(str(r.district_tc), str(r.district)),
    description: biPair(str(r.locdesc_tc), str(r.locdesc)),
    worksType: biPair(str(r.workstype_tc), str(r.workstype)),
    status: biPair(str(r.worksstatus_tc), str(r.worksstatus)),
    bound: biPair(str(r.bound_tc), str(r.bound)),
    lane: biPair(str(r.lane_tc), str(r.lane)),
    remark: biPair(str(r.remark_tc), str(r.remark)),
    start: str(r.starttime) || null,
    end: str(r.endtime) || null,
    lat: round6(typeof r.latitude === "number" ? r.latitude : num(str(r.latitude))),
    lng: round6(typeof r.longitude === "number" ? r.longitude : num(str(r.longitude))),
  }));
  const updated = json.map((r) => str(r.lastupdatetime)).filter(Boolean).sort().pop();
  return {
    // count/note keep an honestly-empty feed a valid result (the
    // refresh engine treats a bare empty list as "no data" failure).
    data: {
      items,
      count: items.length,
      note:
        items.length === 0
          ? "Source returned no records (updates suspended for system maintenance at probe time)"
          : "",
    },
    sourceUpdatedAt: updated ? updated.replace(" ", "T") + "+08:00" : null,
  };
}

/* TDAS (Transport Department Traffic Data Analytics System): route
   average-speed + journey-time FORECAST from predictive traffic
   conditions, updated every 5 minutes, no API key. Snapshot queries a
   small set of labelled district-centre pairs (approximate centres,
   500 m buffer); the departure calculator queries the user's chosen
   district pair through queryTdasRoute. Speeds/times are the API's
   forecast for those exact endpoints — never presented as measured. */
export interface TdasRoute {
  speedKmh: number | null;
  distanceKm: number | null;
  minutes: number | null;
  tunnel: string | null;
  alternates: { tunnel: string | null; distanceKm: number | null; minutes: number | null }[];
}

const TDAS_TUNNELS: Record<string, BiPair> = {
  cht: { zh: "紅磡海底隧道", en: "Cross-Harbour Tunnel" },
  eht: { zh: "東區海底隧道", en: "Eastern Harbour Crossing" },
  wht: { zh: "西區海底隧道", en: "Western Harbour Crossing" },
};

export async function queryTdasRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  departIn: number,
  signal: AbortSignal,
): Promise<TdasRoute> {
  // Some district centres sit >500 m from a road centreline (Tuen Mun
  // centre returns HTTP 400 at 500 m); widen the search buffer before
  // giving up. Endpoints stay labelled approximate district centres.
  let res: Response | null = null;
  for (const buffer of [500, 1000, 2000]) {
    res = await fetch("https://tdas-api.hkemobility.gov.hk/tdas/api/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        start: { lat: from.lat, long: from.lng, buffer },
        end: { lat: to.lat, long: to.lng, buffer },
        departIn,
        lang: "en",
        type: "ST",
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
    });
    if (res.ok) break;
    if (res.status !== 400) break;
  }
  if (!res || !res.ok) throw new Error(`HTTP ${res?.status ?? "?"} from TDAS`);
  const j = (await res.json()) as Record<string, unknown>;
  const parseEta = (v: unknown): number | null => {
    const m = /^(\d+):(\d{2})$/.exec(typeof v === "string" ? v : "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const parseSpeed = (v: unknown): number | null => {
    const m = /([\d.]+)/.exec(typeof v === "string" ? v : "");
    return m ? Number(m[1]) : null;
  };
  const distKm = (v: unknown): number | null =>
    typeof v === "number" ? Math.round((v / 1000) * 100) / 100 : null;
  const tunnelOf = (o: Record<string, unknown>): string | null => {
    for (const code of ["cht", "eht", "wht"]) if (o[code]) return code;
    return null;
  };
  const alternates = Array.isArray(j.ar)
    ? (j.ar as Record<string, unknown>[]).map((a) => ({
        tunnel: typeof a.name === "string" ? a.name : tunnelOf(a),
        distanceKm:
          distKm(a.distM) ??
          (typeof a.distU === "string" ? parseSpeed(a.distU) : null),
        minutes: parseEta(a.eta),
      }))
    : [];
  return {
    speedKmh: parseSpeed(j.jSpeed),
    distanceKm: distKm(j.distM),
    minutes: parseEta(j.eta),
    tunnel: tunnelOf(j),
    alternates,
  };
}

export { TDAS_TUNNELS };

const TDAS_CORRIDORS: { from: BiPair; to: BiPair; a: [number, number]; b: [number, number] }[] = [
  { from: { zh: "中西區中心", en: "Central & Western centre" }, to: { zh: "油尖旺區中心", en: "Yau Tsim Mong centre" }, a: [22.28041, 114.14112], b: [22.30687, 114.16621] },
  { from: { zh: "油尖旺區中心", en: "Yau Tsim Mong centre" }, to: { zh: "沙田區中心", en: "Sha Tin centre" }, a: [22.30687, 114.16621], b: [22.38947, 114.20157] },
  { from: { zh: "荃灣區中心", en: "Tsuen Wan centre" }, to: { zh: "油尖旺區中心", en: "Yau Tsim Mong centre" }, a: [22.36545, 114.07926], b: [22.30687, 114.16621] },
  { from: { zh: "屯門區中心", en: "Tuen Mun centre" }, to: { zh: "中西區中心", en: "Central & Western centre" }, a: [22.37733, 113.94985], b: [22.28041, 114.14112] },
  { from: { zh: "觀塘區中心", en: "Kwun Tong centre" }, to: { zh: "中西區中心", en: "Central & Western centre" }, a: [22.31225, 114.22597], b: [22.28041, 114.14112] },
  { from: { zh: "元朗區中心", en: "Yuen Long centre" }, to: { zh: "油尖旺區中心", en: "Yau Tsim Mong centre" }, a: [22.45444, 114.02692], b: [22.30687, 114.16621] },
];

export async function fetchTdas(signal: AbortSignal): Promise<SourceResult> {
  const settled = await Promise.allSettled(
    TDAS_CORRIDORS.map((c) =>
      queryTdasRoute({ lat: c.a[0], lng: c.a[1] }, { lat: c.b[0], lng: c.b[1] }, 0, signal),
    ),
  );
  const corridors = TDAS_CORRIDORS.map((c, i) => {
    const r = settled[i];
    return {
      from: c.from,
      to: c.to,
      route: r && r.status === "fulfilled" ? r.value : null,
      error: r && r.status === "rejected" ? "TDAS query failed for this pair" : null,
    };
  });
  if (corridors.every((c) => c.route == null)) {
    throw new Error("All TDAS corridor queries failed");
  }
  return { data: { corridors }, sourceUpdatedAt: null };
}

/* Government press releases: ISD RSS (all HKSAR Government releases).
   The DATA.GOV.HK Press Release Search API only searches per official
   (official parameter required, comma list rejected), so the RSS feed
   is the honest all-government latest list. Chinese/English feeds use separate
   release IDs, so lists stay per-language; title/description only, capped. */
export async function fetchPress(signal: AbortSignal): Promise<SourceResult> {
  const [xmlEn, xmlZh] = await Promise.all([
    fetchText2("https://www.info.gov.hk/gia/rss/general_en.xml", signal, { timeoutMs: 30_000 }),
    fetchText2("https://www.info.gov.hk/gia/rss/general_zh.xml", signal, { timeoutMs: 30_000 }).catch(() => ""),
  ]);
  // The Chinese and English feeds carry separate release IDs (zero
  // overlap verified live), so the two lists are kept apart and the
  // card shows the current language's own list — never a merged list
  // of single-language titles.
  const parse = (xml: string) => {
    const items: { id: string; title: string; desc: string; link: string; time: string | null }[] = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const block = m[1] ?? "";
      const link = tagText2(block, "link");
      const idm = /(P\d{13,})/.exec(link) ?? /(P\d{13,})/.exec(tagText2(block, "guid"));
      const pub = tagText2(block, "pubDate");
      const d = pub ? new Date(pub) : null;
      const title = tagText2(block, "title").replace(/\s+/g, " ").trim();
      if (!title) continue;
      items.push({
        id: idm?.[1] ?? link,
        title,
        desc: stripHtml(tagText2(block, "description"))
          .replace(/&nbsp;/g, " ")
          .replace(/&mdash;/g, "—")
          .replace(/&ndash;/g, "–")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 300),
        link,
        time: d && !Number.isNaN(d.getTime()) ? d.toISOString() : null,
      });
    }
    items.sort((a, b) => String(b.time ?? "").localeCompare(String(a.time ?? "")));
    return items.slice(0, 60);
  };
  const itemsEn = parse(xmlEn);
  const itemsZh = parse(xmlZh);
  if (itemsEn.length === 0 && itemsZh.length === 0) {
    throw new Error("ISD press RSS was empty");
  }
  const latest = [itemsEn[0]?.time, itemsZh[0]?.time]
    .filter((v): v is string => Boolean(v))
    .sort()
    .pop() ?? null;
  return withArchiveRoute({ data: { itemsZh, itemsEn }, sourceUpdatedAt: latest }, [
    "https://www.info.gov.hk/gia/rss/general_en.xml",
    "https://www.info.gov.hk/gia/rss/general_zh.xml",
  ]);
}

/* HIBOR (HKMA daily fixing, publication lags like the FX reference
   rates — actual date always shown, never called today's rate). */
export async function fetchHibor(signal: AbortSignal): Promise<SourceResult> {
  const json = await fetchJson2<{ result?: { records?: Record<string, unknown>[] } }>(
    "https://api.hkma.gov.hk/public/market-data-and-statistics/monthly-statistical-bulletin/er-ir/hk-interbank-ir-daily?pagesize=5",
    signal,
  );
  const records = json.result?.records ?? [];
  const latest = records[0];
  if (!latest || typeof latest.end_of_day !== "string") {
    throw new Error("HKMA HIBOR list was empty");
  }
  const previous = records[1];
  const tenors: [string, BiPair][] = [
    ["ir_overnight", { zh: "隔夜", en: "Overnight" }],
    ["ir_1w", { zh: "1 星期", en: "1 week" }],
    ["ir_1m", { zh: "1 個月", en: "1 month" }],
    ["ir_3m", { zh: "3 個月", en: "3 months" }],
    ["ir_6m", { zh: "6 個月", en: "6 months" }],
    ["ir_9m", { zh: "9 個月", en: "9 months" }],
    ["ir_12m", { zh: "12 個月", en: "12 months" }],
  ];
  const rates = tenors
    .map(([key, name]) => ({
      key,
      name,
      rate: typeof latest[key] === "number" ? (latest[key] as number) : null,
      prevRate:
        previous && typeof previous[key] === "number" ? (previous[key] as number) : null,
    }))
    .filter((r) => r.rate != null);
  if (rates.length === 0) throw new Error("HKMA HIBOR rates were empty");
  return {
    data: {
      date: latest.end_of_day,
      prevDate: typeof previous?.end_of_day === "string" ? previous.end_of_day : null,
      rates,
    },
    sourceUpdatedAt: `${latest.end_of_day}T00:00:00+08:00`,
  };
}

/* ================= v2026.12.31-12: 生活資訊 (life information) =================
   URBTIX, LCSD recreation programmes, public library RSS, government
   vacancies, RVD property statistics, C&SD headline statistics,
   vaccination / respiratory pathogen figures, HKMA composite rate +
   residential mortgage survey, CLP EV chargers. Each verified live
   2026-12-31; unreachable sources throw so the card keeps last-good
   data with an honest badge instead of invented figures. */

const hkTodayYmd = (offsetDays = 0): string => {
  const d = new Date(Date.now() + offsetDays * 86400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
};

/* URBTIX events on sale (LCSD, daily dated XML batch). The file name
   carries the publish date; try today then the two previous days so a
   late batch does not blank the section. No sold-out flag exists in
   the feed — presence in the batch means on sale through URBTIX. */
export async function fetchUrbtix(signal: AbortSignal): Promise<SourceResult> {
  let xml = "";
  let batchDate = "";
  for (const offset of [0, -1, -2]) {
    const ymd = hkTodayYmd(offset).replace(/-/g, "");
    try {
      xml = await fetchText2(
        `https://fs-open-1304240968.cos.ap-hongkong.myqcloud.com/prod/gprd/URBTIX_eventBatch_${ymd}.xml`,
        signal,
        { timeoutMs: 30_000, attempts: 1 },
      );
      if (xml.includes("<EVENT>")) {
        batchDate = ymd;
        break;
      }
      xml = "";
    } catch {
      /* try the previous day's batch */
    }
  }
  if (!xml) throw new Error("URBTIX daily batch unreachable (today and previous 2 days)");
  const today = hkTodayYmd().replace(/-/g, "");
  const events: {
    id: string;
    title: BiPair;
    venue: BiPair;
    category: BiPair;
    region: BiPair;
    startDate: string;
    endDate: string;
    nextPerf: string | null;
    perfCount: number;
    link: string;
  }[] = [];
  for (const m of xml.matchAll(/<EVENT>([\s\S]*?)<\/EVENT>/g)) {
    const block = m[1] ?? "";
    const endDate = tagText2(block, "ED_DATE");
    if (endDate && endDate < today) continue;
    const perfs = [...block.matchAll(/<PERFORMANCE_DATETIME>([^<]+)<\/PERFORMANCE_DATETIME>/g)]
      .map((p) => (p[1] ?? "").trim())
      .filter(Boolean)
      .sort();
    const todayIso = hkTodayYmd();
    const nextPerf = perfs.find((p) => p.slice(0, 10) >= todayIso) ?? null;
    const mainCat = /<MAIN_CAT>([\s\S]*?)<\/MAIN_CAT>/.exec(block)?.[1] ?? "";
    const loc = /<LOCATION>([\s\S]*?)<\/LOCATION>/.exec(block)?.[1] ?? "";
    events.push({
      id: tagText2(block, "EVENT_CODE"),
      title: biPair(tagText2(block, "EVENT_TC"), tagText2(block, "EVENT_EG")),
      venue: biPair(tagText2(loc, "VENUE_TC"), tagText2(loc, "VENUE_EG")),
      category: biPair(tagText2(mainCat, "TC"), tagText2(mainCat, "EG")),
      region: biPair(tagText2(loc, "REGION_TC"), tagText2(loc, "REGION_EG")),
      startDate: tagText2(block, "ST_DATE"),
      endDate,
      nextPerf,
      perfCount: perfs.length,
      link: tagText2(block, "REFERENCE_LINK"),
    });
  }
  if (events.length === 0) throw new Error("URBTIX batch had no upcoming events");
  events.sort((a, b) =>
    String(a.nextPerf ?? a.startDate).localeCompare(String(b.nextPerf ?? b.startDate)),
  );
  const total = events.length;
  return withArchiveRoute({
    data: { batchDate, total, events: events.slice(0, 120) },
    sourceUpdatedAt: `${batchDate.slice(0, 4)}-${batchDate.slice(4, 6)}-${batchDate.slice(6, 8)}T00:00:00+08:00`,
  }, [`https://fs-open-1304240968.cos.ap-hongkong.myqcloud.com/prod/gprd/URBTIX_eventBatch_${batchDate}.xml`]);
}

/* LCSD community recreation & sports programmes via SmartPLAY open
   data (catalogue: every 10 minutes; activities are published about
   1.5 months ahead on the 15th). The file is ~14 MB, so this is a lazy
   source: trimmed server-side to upcoming programmes, soonest first. */
export async function fetchProgrammes(signal: AbortSignal): Promise<SourceResult> {
  const buf = await fetchBytes(
    "https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/activity-prog/file",
    signal,
    { timeoutMs: 60_000, attempts: 1 },
  );
  const rows = JSON.parse(new TextDecoder("utf-8").decode(buf)) as Record<string, unknown>[];
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("SmartPLAY programme list was empty");
  }
  const today = hkTodayYmd();
  const s = (r: Record<string, unknown>, k: string): string =>
    r[k] == null ? "" : String(r[k]).trim();
  const n = (r: Record<string, unknown>, k: string): number | null =>
    typeof r[k] === "number" ? (r[k] as number) : num(s(r, k));
  const upcoming = rows
    .filter((r) => s(r, "PGM_END_DATE") >= today)
    .sort((a, b) => {
      const aStarted = s(a, "PGM_START_DATE") < today ? 1 : 0;
      const bStarted = s(b, "PGM_START_DATE") < today ? 1 : 0;
      return (
        aStarted - bStarted ||
        s(a, "PGM_START_DATE").localeCompare(s(b, "PGM_START_DATE"))
      );
    });
  const items = upcoming.slice(0, 1500).map((r) => ({
    id: s(r, "ACTIVITY_NO"),
    name: biPair(s(r, "TC_PGM_NAME"), s(r, "EN_PGM_NAME")),
    type: biPair(s(r, "TC_ACT_TYPE_NAME"), s(r, "EN_ACT_TYPE_NAME")),
    district: biPair(s(r, "TC_DISTRICT"), s(r, "EN_DISTRICT")),
    venue: biPair(s(r, "TC_VENUE"), s(r, "EN_VENUE")),
    day: biPair(s(r, "TC_DAY"), s(r, "EN_DAY")),
    target: biPair(s(r, "TC_TARGET_GRP"), s(r, "EN_TARGET_GRP")),
    startDate: s(r, "PGM_START_DATE"),
    endDate: s(r, "PGM_END_DATE"),
    startTime: s(r, "PGM_START_TIME"),
    endTime: s(r, "PGM_END_TIME"),
    fee: n(r, "FEE"),
    quota: n(r, "QUOTA"),
    placesLeft: n(r, "PLACES_LEFT"),
    method: s(r, "ENROL_METHOD"),
    enrolStart: s(r, "ENROL_START_DATE"),
    enrolEnd: s(r, "ENROL_END_DATE"),
    ballotStart: s(r, "BALLOT_START_DATE"),
    ballotEnd: s(r, "BALLOT_END_DATE"),
    openStart: s(r, "OPEN_ENROL_START_DATE"),
    openEnd: s(r, "OPEN_ENROL_END_DATE"),
    linkZh: s(r, "TC_URL"),
    linkEn: s(r, "EN_URL"),
  }));
  if (items.length === 0) throw new Error("No upcoming LCSD programmes in SmartPLAY file");
  return withArchiveRoute(
    { data: { totalUpcoming: upcoming.length, items }, sourceUpdatedAt: null },
    ["https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/activity-prog/file"],
  );
}

/* Hong Kong Public Libraries RSS: library notices + e-resources
   highlights (weekly), plus catalogue new additions. The webcat
   syndication endpoint currently returns a service-suspension page
   instead of RSS (verified 2026-12-31), so new additions are reported
   unavailable rather than faked; the section lights up automatically
   if the feed returns. */
export async function fetchLibrary(signal: AbortSignal): Promise<SourceResult> {
  const get = (url: string) =>
    fetchText2(url, signal, { timeoutMs: 25_000, attempts: 1 }).catch(() => "");
  const [noticesZh, noticesEn, eresZh, eresEn, newZh, newEn] = await Promise.all([
    get("https://www.hkpl.gov.hk/tc/library-notices/rss.xml"),
    get("https://www.hkpl.gov.hk/en/library-notices/rss.xml"),
    get("https://www.hkpl.gov.hk/tc/e-resources/highlights/rss.xml"),
    get("https://www.hkpl.gov.hk/en/e-resources/highlights/rss.xml"),
    get("http://webcat.hkpl.gov.hk/search/syndication?facet_format=book&facet_item_class=3&facet_lang=chi&sort=dateNewest&syndication=true&theme=WEB"),
    get("http://webcat.hkpl.gov.hk/search/syndication?facet_format=book&facet_item_class=3&facet_lang=eng&sort=dateNewest&syndication=true&theme=WEB"),
  ]);
  const parse = (xml: string, cap: number) => {
    const items: { title: string; link: string; desc: string; time: string | null }[] = [];
    if (!xml.includes("<item>")) return items;
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const block = m[1] ?? "";
      const title = tagText2(block, "title").replace(/\s+/g, " ").trim();
      if (!title) continue;
      const pub = tagText2(block, "pubDate") || tagText2(block, "dc:date");
      const d = pub ? new Date(pub) : null;
      items.push({
        title,
        link: tagText2(block, "link"),
        desc: stripHtml(tagText2(block, "description")).replace(/\s+/g, " ").trim().slice(0, 220),
        time: d && !Number.isNaN(d.getTime()) ? d.toISOString() : null,
      });
      if (items.length >= cap) break;
    }
    return items;
  };
  const data = {
    noticesZh: parse(noticesZh, 15),
    noticesEn: parse(noticesEn, 15),
    eresZh: parse(eresZh, 10),
    eresEn: parse(eresEn, 10),
    newZh: parse(newZh, 12),
    newEn: parse(newEn, 12),
  };
  if (
    data.noticesZh.length + data.noticesEn.length + data.eresZh.length + data.eresEn.length ===
    0
  ) {
    throw new Error("HKPL RSS feeds were empty");
  }
  const latest =
    [...data.noticesZh, ...data.noticesEn]
      .map((i) => i.time)
      .filter((v): v is string => Boolean(v))
      .sort()
      .pop() ?? null;
  return { data, sourceUpdatedAt: latest };
}

/* Government vacancies (Civil Service Bureau, hourly JSON, tc+en
   matched by jobid). enddate 2099-12-31 means no specific closing
   date, as the posting text itself states. */
export async function fetchVacancies(signal: AbortSignal): Promise<SourceResult> {
  const parseFile = async (lang: string) => {
    const text = await fetchText2(
      `https://www.csb.gov.hk/datagovhk/gov-vacancies/gov-job-vacancies-${lang}.json`,
      signal,
      { timeoutMs: 30_000 },
    );
    const json = JSON.parse(text.replace(/^\uFEFF/, "")) as {
      common?: { vacancies?: Record<string, unknown>[]; timestamp?: string }[];
    };
    return {
      vacancies: json.common?.[0]?.vacancies ?? [],
      timestamp: json.common?.[1]?.timestamp ?? "",
    };
  };
  const [tc, en] = await Promise.all([parseFile("tc"), parseFile("en")]);
  if (tc.vacancies.length === 0 && en.vacancies.length === 0) {
    throw new Error("CSB vacancies list was empty");
  }
  const enById = new Map(en.vacancies.map((v) => [String(v.jobid ?? ""), v]));
  const s = (r: Record<string, unknown> | undefined, k: string): string =>
    !r || r[k] == null || r[k] === "None" ? "" : String(r[k]).trim();
  const jobs = tc.vacancies.map((v) => {
    const e = enById.get(String(v.jobid ?? ""));
    const closingRaw = s(v, "enddate") || s(e, "enddate");
    const noClosing = closingRaw.startsWith("2099");
    return {
      id: String(v.jobid ?? ""),
      title: biPair(s(v, "jobname"), s(e, "jobname")),
      dept: biPair(s(v, "deptnamejve"), s(e, "deptnamejve")),
      division: biPair(s(v, "division"), s(e, "division")),
      salary: biPair(s(v, "entrypay").replace(/\s+/g, " "), s(e, "entrypay").replace(/\s+/g, " ")),
      minPayMonthly: num(s(v, "minpaym")) ?? num(s(e, "minpaym")),
      closing: noClosing ? null : closingRaw.slice(0, 10) || null,
      noClosing,
      pubDate: s(v, "pubdate") || s(e, "pubdate"),
      isCivilService: s(v, "iscs") === "Y",
      link:
        s(v, "onlineformurl") ||
        s(e, "onlineformurl") ||
        "https://csboa.csb.gov.hk/csboa/jve/JVE_001.action",
    };
  });
  jobs.sort((a, b) => {
    if (a.closing && b.closing) return a.closing.localeCompare(b.closing);
    if (a.closing) return -1;
    if (b.closing) return 1;
    return b.pubDate.localeCompare(a.pubDate);
  });
  const ts = tc.timestamp || en.timestamp;
  return withArchiveRoute(
    {
      data: { total: jobs.length, jobs },
      sourceUpdatedAt: ts ? `${ts.replace(" ", "T")}+08:00` : null,
    },
    [
      "https://www.csb.gov.hk/datagovhk/gov-vacancies/gov-job-vacancies-tc.json",
      "https://www.csb.gov.hk/datagovhk/gov-vacancies/gov-job-vacancies-en.json",
    ],
  );
}

/* RVD property market statistics (monthly CSVs): private domestic
   price / rental indices by class (1999 = 100) + primary/secondary
   sales agreements. Latest months are provisional (remark P). */
export async function fetchProperty(signal: AbortSignal): Promise<SourceResult> {
  const [priceCsv, rentCsv, salesCsv] = await Promise.all([
    fetchText2("https://www.rvd.gov.hk/datagovhk/1.4M.csv", signal, { timeoutMs: 30_000 }),
    fetchText2("https://www.rvd.gov.hk/datagovhk/1.3M.csv", signal, { timeoutMs: 30_000 }),
    fetchText2("https://www.rvd.gov.hk/datagovhk/7.3.csv", signal, { timeoutMs: 30_000 }).catch(() => ""),
  ]);
  const classLabels: [string, BiPair][] = [
    ["A", { zh: "A 類（細單位）", en: "Class A (small units)" }],
    ["B", { zh: "B 類", en: "Class B" }],
    ["C", { zh: "C 類", en: "Class C" }],
    ["D", { zh: "D 類", en: "Class D" }],
    ["E", { zh: "E 類（大單位）", en: "Class E (large units)" }],
    ["ABC", { zh: "A、B、C 類合計", en: "Classes A, B & C" }],
    ["DE", { zh: "D、E 類合計", en: "Classes D & E" }],
    ["ALL", { zh: "所有類別", en: "All classes" }],
  ];
  const parseIndices = (csv: string) => {
    const rows = parseCsv(csv).filter((r) => /^\d{2}-\d{4}$/.test((r[0] ?? "").trim()));
    const latest = rows.at(-1);
    const prev = rows.at(-2);
    if (!latest) throw new Error("RVD index CSV had no data rows");
    // Columns: Month, then (value, remarks) pairs for A,B,C,D,E,ABC,DE,ALL.
    const series = classLabels.map(([key, label], i) => ({
      key,
      label,
      value: num(latest[1 + i * 2]),
      prevValue: prev ? num(prev[1 + i * 2]) : null,
      remark: (latest[2 + i * 2] ?? "").trim(),
    }));
    return {
      month: (latest[0] ?? "").trim(),
      prevMonth: prev ? (prev[0] ?? "").trim() : null,
      series,
    };
  };
  const price = parseIndices(priceCsv);
  const rent = parseIndices(rentCsv);
  let sales: {
    month: string;
    primaryNo: number | null;
    primaryConsideration: number | null;
    secondaryNo: number | null;
    secondaryConsideration: number | null;
    prevMonth: string | null;
    prevPrimaryNo: number | null;
    prevSecondaryNo: number | null;
  } | null = null;
  if (salesCsv) {
    const rows = parseCsv(salesCsv).filter((r) => /^\d{2}-\d{4}$/.test((r[0] ?? "").trim()));
    const latest = rows.at(-1);
    const prev = rows.at(-2);
    if (latest) {
      sales = {
        month: (latest[0] ?? "").trim(),
        primaryNo: num(latest[1]),
        primaryConsideration: num(latest[2]),
        secondaryNo: num(latest[3]),
        secondaryConsideration: num(latest[4]),
        prevMonth: prev ? (prev[0] ?? "").trim() : null,
        prevPrimaryNo: prev ? num(prev[1]) : null,
        prevSecondaryNo: prev ? num(prev[3]) : null,
      };
    }
  }
  return withArchiveRoute({ data: { price, rent, sales }, sourceUpdatedAt: null }, [
    "https://www.rvd.gov.hk/datagovhk/1.4M.csv",
    "https://www.rvd.gov.hk/datagovhk/1.3M.csv",
    "https://www.rvd.gov.hk/datagovhk/7.3.csv",
  ]);
}

/* C&SD headline statistics via the web-table API: Composite CPI +
   underlying CPI (monthly), unemployment (3-month moving), population
   (half-yearly). Reference periods always shown; provisional flagged. */
export async function fetchStats(signal: AbortSignal): Promise<SourceResult> {
  interface CsdRow {
    freq: string;
    period: string;
    sv: string;
    svDesc: string;
    figure: unknown;
    sd_value: string;
    SEX?: string;
    AGE?: string;
  }
  const table = async (id: string): Promise<CsdRow[]> => {
    const json = await fetchJson2<{ dataSet?: CsdRow[] }>(
      `https://www.censtatd.gov.hk/api/get.php?id=${id}&lang=en&full_series=1`,
      signal,
    );
    return json.dataSet ?? [];
  };
  const latestTwo = (
    rows: CsdRow[],
    sv: string,
    svDesc: string,
    freq: string,
    extra?: (r: CsdRow) => boolean,
  ) => {
    const matched = rows
      .filter(
        (r) =>
          r.sv === sv &&
          r.svDesc === svDesc &&
          r.freq === freq &&
          typeof r.figure === "number" &&
          (!extra || extra(r)),
      )
      .sort((a, b) => a.period.localeCompare(b.period));
    return { latest: matched.at(-1) ?? null, prev: matched.at(-2) ?? null };
  };
  const [cpiRows, underlyingRows, labourRows, popRows] = await Promise.all([
    table("510-60001"),
    table("510-60002"),
    table("210-06101"),
    table("110-01001"),
  ]);
  const cpiIndex = latestTwo(cpiRows, "CC_CM_1920", "Index", "M");
  const cpiYoy = latestTwo(cpiRows, "CC_CM_1920", "Year-on-year % change", "M");
  const uIndex = latestTwo(underlyingRows, "UCC_CM_1920", "Index", "M");
  const uYoy = latestTwo(underlyingRows, "UCC_CM_1920", "Year-on-year % change", "M");
  const saur = latestTwo(labourRows, "SAUR", "(%)", "M3M");
  const ur = latestTwo(labourRows, "UR", "(%)", "M3M", (r) => (r.SEX ?? "") === "");
  const pop = latestTwo(
    popRows,
    "POP",
    "Number ('000)",
    "H",
    (r) => (r.SEX ?? "") === "" && (r.AGE ?? "") === "",
  );
  if (!cpiIndex.latest && !saur.latest && !pop.latest) {
    throw new Error("C&SD tables returned no headline figures");
  }
  const fig = (r: CsdRow | null): number | null =>
    r && typeof r.figure === "number" ? r.figure : null;
  return withArchiveRoute({
    data: {
      cpi: cpiIndex.latest
        ? {
            period: cpiIndex.latest.period,
            index: fig(cpiIndex.latest),
            yoy: fig(cpiYoy.latest),
            prevPeriod: cpiYoy.prev?.period ?? null,
            prevYoy: fig(cpiYoy.prev),
          }
        : null,
      underlying: uIndex.latest
        ? {
            period: uIndex.latest.period,
            index: fig(uIndex.latest),
            yoy: fig(uYoy.latest),
            prevPeriod: uYoy.prev?.period ?? null,
            prevYoy: fig(uYoy.prev),
          }
        : null,
      unemployment: saur.latest
        ? {
            period: saur.latest.period,
            saur: fig(saur.latest),
            ur: fig(ur.latest),
            prevPeriod: saur.prev?.period ?? null,
            prevSaur: fig(saur.prev),
            provisional: saur.latest.sd_value === "p",
          }
        : null,
      population: pop.latest
        ? {
            period: pop.latest.period,
            valueThousands: fig(pop.latest),
            prevPeriod: pop.prev?.period ?? null,
            prevValueThousands: fig(pop.prev),
            provisional: pop.latest.sd_value === "p",
          }
        : null,
    },
    sourceUpdatedAt: null,
  }, [
    "https://www.censtatd.gov.hk/api/get.php?id=510-60001&lang=en&full_series=1",
    "https://www.censtatd.gov.hk/api/get.php?id=510-60002&lang=en&full_series=1",
    "https://www.censtatd.gov.hk/api/get.php?id=210-06101&lang=en&full_series=1",
    "https://www.censtatd.gov.hk/api/get.php?id=110-01001&lang=en&full_series=1",
  ]);
}

/* Health extras: Government Vaccination Programme doses (monthly,
   cumulative within the season) + respiratory pathogen detection
   (quarterly CSVs, weekly rows). Periods labelled; no medical advice. */
export async function fetchHealthX(signal: AbortSignal): Promise<SourceResult> {
  const get = (url: string) =>
    fetchText2(url, signal, { timeoutMs: 25_000, attempts: 1 }).catch(() => "");
  const year = Number(hkTodayYmd().slice(0, 4));
  const [gvpCsv, fluCsv, otherCsv] = await Promise.all([
    get("https://www.chp.gov.hk/files/misc/statistics-gvp.csv"),
    (async () => {
      const cur = await get(
        `https://www.chp.gov.hk/files/misc/detection_of_influenza_viruses_in_respiratory_specimens_in_${year}_en.csv`,
      );
      return cur.includes("Week")
        ? cur
        : get(
            `https://www.chp.gov.hk/files/misc/detection_of_influenza_viruses_in_respiratory_specimens_in_${year - 1}_en.csv`,
          );
    })(),
    (async () => {
      const cur = await get(
        `https://www.chp.gov.hk/files/misc/detection_of_other_respiratory_viruses_in_respiratory_specimens_in_${year}_en.csv`,
      );
      return cur.includes("Week")
        ? cur
        : get(
            `https://www.chp.gov.hk/files/misc/detection_of_other_respiratory_viruses_in_respiratory_specimens_in_${year - 1}_en.csv`,
          );
    })(),
  ]);
  let vaccination: {
    asAt: string;
    fluDoses: number | null;
    pneumoDoses: number | null;
    prevAsAt: string | null;
    prevFluDoses: number | null;
    prevPneumoDoses: number | null;
  } | null = null;
  if (gvpCsv) {
    const rows = parseCsv(gvpCsv).filter((r) => /as at/i.test(r[0] ?? ""));
    const latest = rows.at(-1);
    const prev = rows.at(-2);
    if (latest) {
      const doses = (v: string | undefined) => num((v ?? "").replace(/,/g, ""));
      vaccination = {
        asAt: (latest[0] ?? "").replace(/.*as at\s*/i, "").trim(),
        fluDoses: doses(latest[1]),
        pneumoDoses: doses(latest[2]),
        prevAsAt: prev ? (prev[0] ?? "").replace(/.*as at\s*/i, "").trim() : null,
        prevFluDoses: prev ? doses(prev[1]) : null,
        prevPneumoDoses: prev ? doses(prev[2]) : null,
      };
    }
  }
  const latestWeek = (csv: string): string[] | null => {
    if (!csv) return null;
    const rows = parseCsv(csv).filter((r) => /^\d+$/.test((r[0] ?? "").trim()));
    return rows.at(-1) ?? null;
  };
  const fluRow = latestWeek(fluCsv);
  const otherRow = latestWeek(otherCsv);
  let respiratory: {
    week: number | null;
    dateRange: string;
    tested: number | null;
    fluAPos: number | null;
    fluAPct: number | null;
    fluBPos: number | null;
    fluBPct: number | null;
    pathogens: { key: string; label: BiPair; pos: number | null; pct: number | null }[];
  } | null = null;
  if (fluRow || otherRow) {
    const base = fluRow ?? otherRow ?? [];
    const pathogens: { key: string; label: BiPair; pos: number | null; pct: number | null }[] = [];
    if (otherRow) {
      // Columns: week, date, tested, then (No., %) pairs:
      // adenovirus, RSV, hMPV, SARS-CoV-2, rhinovirus/enterovirus.
      const defs: [string, BiPair][] = [
        ["adenovirus", { zh: "腺病毒", en: "Adenovirus" }],
        ["rsv", { zh: "呼吸道合胞病毒（RSV）", en: "RSV" }],
        ["hmpv", { zh: "人類偏肺病毒", en: "Human metapneumovirus" }],
        ["sarscov2", { zh: "新冠病毒（SARS-CoV-2）", en: "SARS-CoV-2" }],
        ["rhinoentero", { zh: "鼻病毒／腸病毒", en: "Rhinovirus / enterovirus" }],
      ];
      defs.forEach(([key, label], i) => {
        pathogens.push({
          key,
          label,
          pos: num(otherRow[3 + i * 2]),
          pct: num(otherRow[4 + i * 2]),
        });
      });
    }
    respiratory = {
      week: num(base[0]),
      dateRange: (base[1] ?? "").trim(),
      tested: num(base[2]),
      fluAPos: fluRow ? num(fluRow[3]) : null,
      fluAPct: fluRow ? num(fluRow[4]) : null,
      fluBPos: fluRow ? num(fluRow[11]) : null,
      fluBPct: fluRow ? num(fluRow[12]) : null,
      pathogens,
    };
  }
  // Archive route: the respiratory files' latest archived snapshot is
  // frozen months back (Apr 2026 at probe time) while the current-year
  // files are not archived. Showing that as the latest published week
  // in a later season would mislead, so omit the section when the
  // archive snapshot is over 120 days old; vaccination (monthly) stays.
  const respiratoryArchiveTimes = [year, year - 1].flatMap((y) => [
    peekArchiveHit(
      `https://www.chp.gov.hk/files/misc/detection_of_influenza_viruses_in_respiratory_specimens_in_${y}_en.csv`,
    ),
    peekArchiveHit(
      `https://www.chp.gov.hk/files/misc/detection_of_other_respiratory_viruses_in_respiratory_specimens_in_${y}_en.csv`,
    ),
  ]).filter((v): v is string => Boolean(v));
  if (
    respiratory &&
    respiratoryArchiveTimes.length > 0 &&
    respiratoryArchiveTimes.every(
      (t) => Date.now() - Date.parse(t) > 120 * 86400 * 1000,
    )
  ) {
    respiratory = null;
  }
  if (!vaccination && !respiratory) {
    throw new Error("CHP vaccination / respiratory files unreachable");
  }
  return withArchiveRoute({ data: { vaccination, respiratory }, sourceUpdatedAt: null }, [
    "https://www.chp.gov.hk/files/misc/statistics-gvp.csv",
    `https://www.chp.gov.hk/files/misc/detection_of_influenza_viruses_in_respiratory_specimens_in_${year}_en.csv`,
    `https://www.chp.gov.hk/files/misc/detection_of_other_respiratory_viruses_in_respiratory_specimens_in_${year}_en.csv`,
    `https://www.chp.gov.hk/files/misc/detection_of_influenza_viruses_in_respiratory_specimens_in_${year - 1}_en.csv`,
    `https://www.chp.gov.hk/files/misc/detection_of_other_respiratory_viruses_in_respiratory_specimens_in_${year - 1}_en.csv`,
  ]);
}

/* HKMA extras: composite interest rate + residential mortgage survey
   (both monthly; reference month always shown). */
export async function fetchHkmaX(signal: AbortSignal): Promise<SourceResult> {
  const get = async (path: string, pagesize: number) => {
    try {
      const json = await fetchJson2<{ result?: { records?: Record<string, unknown>[] } }>(
        `https://api.hkma.gov.hk/public/market-data-and-statistics/monthly-statistical-bulletin/${path}?pagesize=${pagesize}`,
        signal,
      );
      return json.result?.records ?? [];
    } catch {
      return [];
    }
  };
  const [compositeRows, mortgageRows] = await Promise.all([
    get("er-ir/composite-ir", 3),
    get("banking/residential-mortgage-survey", 2),
  ]);
  const numField = (r: Record<string, unknown> | undefined, k: string): number | null =>
    r && typeof r[k] === "number" ? (r[k] as number) : null;
  const strField = (r: Record<string, unknown> | undefined, k: string): string | null =>
    r && typeof r[k] === "string" ? (r[k] as string) : null;
  const composite = compositeRows[0]
    ? {
        month: strField(compositeRows[0], "end_of_month") ?? "",
        rate: numField(compositeRows[0], "interest_rate"),
        prevMonth: strField(compositeRows[1], "end_of_month"),
        prevRate: numField(compositeRows[1], "interest_rate"),
      }
    : null;
  const m = mortgageRows[0];
  const pct = (v: number | null): number | null =>
    v == null ? null : Math.round(v * 10000) / 100;
  const mortgage = m
    ? {
        month: strField(m, "end_of_month") ?? "",
        outstandingAmt: numField(m, "outstanding_loans_amt"),
        outstandingMomPct: pct(numField(m, "outstanding_loans_amt_mom")),
        outstandingYoyPct: pct(numField(m, "outstanding_loans_amt_yoy")),
        newApprovedAmt: numField(m, "new_loans_approved_amt"),
        newApprovedMomPct: pct(numField(m, "new_loans_approved_amt_mom")),
        delinquencyRatio: numField(m, "delinquency_ratio"),
        shareHiborPct: pct(numField(m, "ir_new_loans_approved_hibor")),
        shareBlrPct: pct(numField(m, "ir_new_loans_approved_blr")),
        shareFixedPct: pct(numField(m, "ir_new_loans_approved_fixed")),
        shareOtherPct: pct(numField(m, "ir_new_loans_approved_other")),
      }
    : null;
  if (!composite && !mortgage) throw new Error("HKMA composite / mortgage lists were empty");
  return { data: { composite, mortgage }, sourceUpdatedAt: null };
}

/* CLP EV charging stations. The dataset URL moved on 2026-08-15 to
   .../transDist/mgmtEVChargeInfra/v1/getEVChargerList and the old
   .../evcharger/list stops on 2027-01-01, so the new URL is tried
   first. Both returned HTTP 403 (Akamai) from the builder on
   2026-12-31; if that persists the EV card states it plainly and the
   EPD list remains the location reference. Charger status is shown
   only as returned — never presented as guaranteed availability. */
export async function fetchClpEv(signal: AbortSignal): Promise<SourceResult> {
  const urls = [
    "https://api.clp.com.hk/transDist/mgmtEVChargeInfra/v1/getEVChargerList",
    "https://api.clp.com.hk/evcharger/list",
  ];
  let lastError = "";
  for (const url of urls) {
    try {
      const json = await fetchJson2<{
        data?: {
          totalSearchResult?: number;
          geoLocationResult?: Record<string, unknown>[];
        };
      }>(url, signal);
      const rows = json.data?.geoLocationResult ?? [];
      if (rows.length === 0) {
        lastError = `CLP API returned no stations (${url})`;
        continue;
      }
      const s = (r: Record<string, unknown>, k: string): string =>
        r[k] == null ? "" : String(r[k]).trim();
      let latestUpdate: string | null = null;
      const stations = rows.slice(0, 400).map((r, i) => {
        const chargerList = Array.isArray(r.chargerList)
          ? (r.chargerList as Record<string, unknown>[])
          : [];
        const chargers = chargerList.map((c) => {
          const lastUpdate = s(c, "lastUpdate");
          if (lastUpdate && (!latestUpdate || lastUpdate > latestUpdate)) {
            latestUpdate = lastUpdate;
          }
          return {
            type: s(c, "chargerType"),
            status: s(c, "cpStatus"),
            lastUpdate: lastUpdate || null,
          };
        });
        return {
          id: s(r, "itemId") || `clp-${i}`,
          name: biPair("", s(r, "title")),
          address: biPair("", s(r, "detailedAddress")),
          lat: num(s(r, "latitude")),
          lng: num(s(r, "longitude")),
          totalChargers:
            typeof r.totalNumberOfCharger === "number"
              ? (r.totalNumberOfCharger as number)
              : chargers.length,
          available: chargers.filter((c) => /available|idle|free/i.test(c.status)).length,
          statusKnown: chargers.some((c) => c.status !== ""),
          chargers: chargers.slice(0, 12),
        };
      });
      return withArchiveRoute(
        {
          data: { total: json.data?.totalSearchResult ?? rows.length, stations },
          sourceUpdatedAt: latestUpdate,
        },
        [url],
      );
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`CLP EV API unreachable (new URL first, old URL fallback): ${lastError}`);
}
