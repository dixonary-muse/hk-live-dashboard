import type { ApiResponse } from "./api";
import type { api } from "./api";

export type Lang = "zh" | "en";
export type FontSize = "s" | "m" | "l";
export type Dash = ApiResponse<typeof api, "getDashboard">;
export type WeatherData = NonNullable<Dash["weather"]["data"]>;
export type AqhiData = NonNullable<Dash["aqhi"]["data"]>;
export type AeData = NonNullable<Dash["ae"]["data"]>;
export type BoundaryData = NonNullable<Dash["boundary"]["data"]>;
export type ParkingData = NonNullable<Dash["parking"]["data"]>;
export type TrafficData = NonNullable<Dash["traffic"]["data"]>;
export type RainData = NonNullable<Dash["rain"]["data"]>;
export type JourneyData = NonNullable<Dash["journey"]["data"]>;
export type CctvData = NonNullable<Dash["cctv"]["data"]>;
export type StreetData = NonNullable<Dash["street"]["data"]>;
export type WaterData = NonNullable<Dash["water"]["data"]>;
export type OutdoorsData = NonNullable<Dash["outdoors"]["data"]>;
export type FoodData = NonNullable<Dash["food"]["data"]>;
export type EvData = NonNullable<Dash["ev"]["data"]>;
export type BeachData = NonNullable<Dash["beach"]["data"]>;
export type HealthData = NonNullable<Dash["health"]["data"]>;
export type HolidaysData = NonNullable<Dash["holidays"]["data"]>;
export type PlacesData = NonNullable<Dash["places"]["data"]>;
export type FacilitiesData = NonNullable<Dash["facilities"]["data"]>;
export type FacilityItem = FacilitiesData["items"][number];
export type FerryData = NonNullable<Dash["ferry"]["data"]>;
export type CrossFerryData = NonNullable<Dash["crossferry"]["data"]>;
export type FuelData = NonNullable<Dash["fuel"]["data"]>;
export type PriceWatchData = NonNullable<Dash["pricewatch"]["data"]>;
export type CultureData = NonNullable<Dash["culture"]["data"]>;
export type FxData = NonNullable<Dash["fx"]["data"]>;
export type WindData = NonNullable<Dash["wind"]["data"]>;
export type PollutantsData = NonNullable<Dash["pollutants"]["data"]>;
export type RoadworksData = NonNullable<Dash["roadworks"]["data"]>;
export type TdasData = NonNullable<Dash["tdas"]["data"]>;
export type PressData = NonNullable<Dash["press"]["data"]>;
export type HiborData = NonNullable<Dash["hibor"]["data"]>;
export type UrbtixData = NonNullable<Dash["urbtix"]["data"]>;
export type ProgrammesData = NonNullable<Dash["programmes"]["data"]>;
export type LibraryData = NonNullable<Dash["library"]["data"]>;
export type VacanciesData = NonNullable<Dash["vacancies"]["data"]>;
export type PropertyData = NonNullable<Dash["property"]["data"]>;
export type StatsData = NonNullable<Dash["stats"]["data"]>;
export type HealthXData = NonNullable<Dash["healthx"]["data"]>;
export type HkmaXData = NonNullable<Dash["hkmax"]["data"]>;
export type ClpEvData = NonNullable<Dash["clpev"]["data"]>;
export type Favourites = Dash["prefs"]["favourites"];
export type Settings = Dash["prefs"]["settings"];
export type Scenario = Settings["scenario"];
export type SourceId =
  | "weather" | "aqhi" | "ae" | "boundary" | "parking" | "traffic"
  | "rain" | "journey" | "cctv" | "street" | "water" | "outdoors"
  | "food" | "ev" | "beach" | "health" | "holidays" | "places"
  | "facilities" | "ferry" | "crossferry" | "fuel" | "pricewatch"
  | "culture" | "fx"
  | "wind" | "pollutants" | "roadworks" | "tdas" | "press" | "hibor"
  | "urbtix" | "programmes" | "library" | "vacancies" | "property"
  | "stats" | "healthx" | "hkmax" | "clpev";
export type CardId =
  | "weather" | "rain" | "aqhi" | "ae" | "boundary" | "parking"
  | "traffic" | "driving" | "water" | "outdoors" | "food" | "ev"
  | "beach" | "health" | "holidays"
  | "scores" | "departure" | "facilities" | "ferry" | "prices"
  | "briefing" | "compare" | "trends" | "culture" | "fx" | "press" | "jobs";

export const CARD_ORDER: CardId[] = [
  "scores",
  "weather",
  "rain",
  "aqhi",
  "boundary",
  "traffic",
  "driving",
  "parking",
  "ae",
  "water",
  "outdoors",
  "food",
  "ev",
  "beach",
  "health",
  "holidays",
  "departure",
  "facilities",
  "ferry",
  "prices",
  "briefing",
  "compare",
  "trends",
  "culture",
  "press",
  "jobs",
  "fx",
];

/** Which server source(s) feed each card (for retry + data health). */
export const CARD_SOURCES: Record<CardId, SourceId[]> = {
  weather: ["weather", "wind"],
  rain: ["rain"],
  aqhi: ["aqhi", "pollutants"],
  ae: ["ae"],
  boundary: ["boundary"],
  parking: ["parking", "street"],
  traffic: ["traffic", "roadworks"],
  driving: ["journey", "cctv", "tdas", "roadworks"],
  water: ["water"],
  outdoors: ["outdoors", "weather", "wind"],
  food: ["food"],
  ev: ["ev", "clpev"],
  beach: ["beach"],
  health: ["health", "healthx"],
  holidays: ["holidays"],
  scores: ["weather", "rain", "aqhi", "outdoors", "beach", "journey", "boundary", "wind"],
  departure: ["journey", "parking", "boundary", "tdas"],
  facilities: ["facilities"],
  ferry: ["ferry", "crossferry"],
  prices: ["fuel", "pricewatch"],
  briefing: ["weather", "holidays", "parking", "boundary", "ae"],
  compare: ["weather", "aqhi", "parking", "ae", "water", "places"],
  trends: ["ae", "boundary", "aqhi", "parking"],
  culture: ["culture", "urbtix", "programmes", "library"],
  fx: ["fx", "hibor", "hkmax", "property", "stats"],
  press: ["press"],
  jobs: ["vacancies"],
};

export const SCENARIO_ORDER: Record<Scenario, CardId[]> = {
  all: CARD_ORDER,
  commute: ["scores", "departure", "traffic", "driving", "weather", "rain", "aqhi", "parking", "boundary", "ferry", "facilities", "ae", "water", "outdoors", "food", "prices", "ev", "beach", "health", "holidays", "briefing", "compare", "trends", "culture", "press", "jobs", "fx"],
  driving: ["scores", "departure", "driving", "prices", "parking", "traffic", "ev", "weather", "rain", "boundary", "ferry", "facilities", "aqhi", "ae", "water", "outdoors", "food", "beach", "health", "holidays", "briefing", "compare", "trends", "culture", "press", "jobs", "fx"],
  hiking: ["scores", "weather", "rain", "outdoors", "aqhi", "beach", "facilities", "traffic", "parking", "ferry", "ae", "boundary", "driving", "departure", "water", "food", "ev", "health", "holidays", "briefing", "compare", "trends", "culture", "prices", "press", "jobs", "fx"],
  border: ["scores", "boundary", "ferry", "fx", "departure", "traffic", "driving", "parking", "weather", "rain", "aqhi", "facilities", "ae", "ev", "water", "outdoors", "food", "beach", "health", "holidays", "briefing", "compare", "trends", "culture", "press", "jobs", "prices"],
  medical: ["ae", "health", "facilities", "aqhi", "weather", "rain", "food", "traffic", "parking", "boundary", "driving", "departure", "water", "outdoors", "ev", "beach", "holidays", "scores", "briefing", "compare", "trends", "culture", "prices", "ferry", "press", "jobs", "fx"],
};

export const VERSION = "v20270101g";

/**
 * Per-source "may be out of date" threshold, in minutes since the last
 * successful fetch (v2026.12.31-5). Based on each source's stated update
 * frequency plus the server's refetch budget (fast feeds 5 min, CCTV/food
 * 30 min, slow reference lists 6 h) and a grace margin — never a blanket
 * cutoff. Slow sources (beach grading within 48 h of sampling, quarterly
 * EV/health lists, daily price watch / culture / lagged HKMA reference
 * rates, Gazette holidays) legitimately sit fetched hours or days ago
 * without being stale; fast feeds (ferry ETA 1 min, journey times 2 min,
 * parking, A&E, boundary) flag promptly once overdue. A failed fetch is
 * separate: it shows the error / last-good badge immediately.
 */
export const STALE_AFTER_MINUTES: Record<SourceId, number> = {
  weather: 20, // ~10-min publish, 5-min refetch
  rain: 25, // 12-min nowcast
  aqhi: 90, // hourly
  ae: 30, // ~15-min publish
  boundary: 30, // ~15-min publish
  parking: 20, // varies by car park; 5-min refetch (per-park age labelled in card)
  traffic: 15, // real-time; 5-min refetch
  journey: 10, // 2-min publish
  cctv: 45, // camera locations list; 30-min refetch (images load live)
  street: 20, // 1-min to daily by section; 5-min refetch
  water: 20, // 5-min source file (archive fallback labelled on card)
  outdoors: 20, // tide 5-min, UV 15-min
  food: 120, // issued as-and-when; 30-min refetch
  ev: 30 * 24 * 60, // quarterly locations list
  beach: 72 * 60, // grading within 48 h after sampling
  health: 14 * 24 * 60, // specialist quarterly, Flu Express weekly
  holidays: 30 * 24 * 60, // follows the Gazette
  places: 30 * 24 * 60, // occasional reference layers
  facilities: 14 * 24 * 60, // occasional reference lists
  ferry: 10, // 1-min ETA
  crossferry: 15, // 5-min publish
  fuel: 24 * 60, // as-and-when price changes
  pricewatch: 36 * 60, // daily
  culture: 36 * 60, // daily
  fx: 36 * 60, // daily reference rate, publication may lag (rate date shown)
  wind: 20, // wind 10-min, lightning hourly; 5-min refetch
  pollutants: 2 * 60, // hourly concentrations; 30-min refetch
  roadworks: 24 * 60, // ad-hoc updates (feed may be suspended); 30-min refetch
  tdas: 15, // 5-min forecast publish; 5-min refetch
  press: 45, // releases as issued; 15-min refetch
  hibor: 36 * 60, // daily fixing, publication may lag (fixing date shown)
  urbtix: 36 * 60, // daily batch; 6-h refetch
  programmes: 24 * 60, // SmartPLAY file (catalogue: every 10 min); 6-h refetch, enrolment dates shown
  library: 8 * 24 * 60, // weekly RSS; 6-h refetch
  vacancies: 3 * 60, // hourly; 30-min refetch
  property: 40 * 24 * 60, // monthly indices (reference month shown)
  stats: 40 * 24 * 60, // monthly/quarterly/half-yearly (reference periods shown)
  healthx: 40 * 24 * 60, // vaccination monthly, respiratory quarterly (periods shown)
  hkmax: 40 * 24 * 60, // monthly composite rate / mortgage survey
  clpev: 14 * 24 * 60, // as-and-when CLP list; 6-h refetch
};

/**
 * The most overdue source among a card's sources, or null when none is
 * past its own threshold. Ranked by age ÷ threshold so a fast feed 20
 * minutes old outranks a daily list a day old.
 */
export function mostStaleSource(
  entries: { source: SourceId; fetchedAt: string | null }[],
): { source: SourceId; fetchedAt: string; ageMin: number } | null {
  let worst: { source: SourceId; fetchedAt: string; ageMin: number; ratio: number } | null =
    null;
  for (const entry of entries) {
    const ageMin = ageMinutes(entry.fetchedAt);
    if (ageMin == null || entry.fetchedAt == null) continue;
    const ratio = ageMin / STALE_AFTER_MINUTES[entry.source];
    if (ratio > 1 && (worst == null || ratio > worst.ratio)) {
      worst = { source: entry.source, fetchedAt: entry.fetchedAt, ageMin, ratio };
    }
  }
  return worst;
}

const STRINGS = {
  appTitle: { zh: "全港即時生活儀表板", en: "Hong Kong Live Dashboard" },
  headOut: { zh: "而家出門要注意咩", en: "Before you head out" },
  refresh: { zh: "更新", en: "Refresh" },
  refreshing: { zh: "更新緊…", en: "Refreshing…" },
  updating: { zh: "更新中", en: "Updating" },
  help: { zh: "使用說明", en: "Help" },
  share: { zh: "分享摘要", en: "Share summary" },
  copy: { zh: "複製摘要", en: "Copy summary" },
  close: { zh: "關閉", en: "Close" },
  lastRefreshed: { zh: "上次更新", en: "Last refreshed" },
  loading: { zh: "載入即時數據中…", en: "Loading live data…" },
  loadFailed: {
    zh: "未能載入儀表板，請再試一次。",
    en: "Could not load the dashboard. Please try again.",
  },
  retry: { zh: "再試一次", en: "Try again" },
  source: { zh: "來源", en: "Source" },
  sourceUpdated: { zh: "來源更新", en: "Source updated" },
  fetched: { zh: "擷取時間", en: "Fetched" },
  noSourceTime: { zh: "來源無提供時間", en: "No time from source" },
  stale: { zh: "資料可能已過時", en: "May be out of date" },
  updateFailedKeep: {
    zh: "更新失敗，顯示上次成功資料",
    en: "Update failed — showing last good data",
  },
  noData: { zh: "暫時未能取得資料", en: "Data unavailable right now" },
  pin: { zh: "置頂", en: "Pin" },
  pinned: { zh: "已置頂", en: "Pinned" },
  unpin: { zh: "取消置頂", en: "Unpin" },
  favourite: { zh: "收藏", en: "Favourite" },
  favourited: { zh: "已收藏", en: "Favourited" },
  showMore: { zh: "顯示更多", en: "Show more" },
  showLess: { zh: "收起", en: "Show less" },
  showAll: { zh: "顯示全部", en: "Show all" },
  search: { zh: "搜尋", en: "Search" },
  weather: { zh: "天氣", en: "Weather" },
  aqhi: { zh: "空氣質素健康指數", en: "Air Quality Health Index" },
  ae: { zh: "急症室等候時間", en: "A&E waiting times" },
  boundary: { zh: "陸路口岸等候", en: "Land boundary queues" },
  parking: { zh: "停車場空位", en: "Parking vacancies" },
  traffic: { zh: "特別交通消息", en: "Special traffic news" },
  prototype: { zh: "GitHub 版", en: "GitHub version" },
  rain: { zh: "未來兩小時降雨", en: "Rain next 2 hours" },
  driving: { zh: "行車時間同路況快拍", en: "Journey times & traffic cameras" },
  water: { zh: "暫停供水通告", en: "Water suspension notices" },
  outdoors: { zh: "戶外：紫外線・潮汐・日出日落", en: "Outdoors: UV, tide, sunrise & sunset" },
  food: { zh: "食物警報", en: "Food alerts" },
  ev: { zh: "電動車充電站（位置）", en: "EV chargers (locations)" },
  beach: { zh: "泳灘水質等級", en: "Beach water quality" },
  health: { zh: "專科輪候・流感・疫苗・呼吸道病原體", en: "Specialist waits, flu, vaccination & pathogens" },
  holidays: { zh: "公眾假期同農曆", en: "Public holidays & lunar date" },
  scores: { zh: "出門決策分數", en: "Outing decision scores" },
  departure: { zh: "幾點出門計算機", en: "Departure-time calculator" },
  facilities: { zh: "附近設施一站式", en: "Nearby facilities" },
  ferry: { zh: "渡輪（港九小輪／跨境）", en: "Ferries (HKKF / cross-boundary)" },
  prices: { zh: "油價同超市格價", en: "Fuel & supermarket prices" },
  briefing: { zh: "今晚／聽日簡報", en: "Tonight / tomorrow briefing" },
  compare: { zh: "地區比較", en: "District comparison" },
  trends: { zh: "七日趨勢圖", en: "Seven-day trends" },
  culture: { zh: "文化節目・康體活動・圖書館", en: "Culture, recreation & library" },
  fx: { zh: "匯率・HIBOR・樓市・統計", en: "FX, HIBOR, property & statistics" },
  press: { zh: "政府新聞公報", en: "Government press releases" },
  jobs: { zh: "政府職位空缺", en: "Government vacancies" },
  myDistrict: { zh: "我的地區", en: "My district" },
  map: { zh: "地圖", en: "Map" },
  dataHealth: { zh: "數據健康", en: "Data health" },
  customise: { zh: "自訂主頁", en: "Customise home" },
  alerts: { zh: "提醒", en: "Alerts" },
  retryCard: { zh: "重試呢張卡", en: "Retry this card" },
  hide: { zh: "隱藏", en: "Hide" },
  show: { zh: "顯示", en: "Show" },
  moveUp: { zh: "上移", en: "Move up" },
  moveDown: { zh: "下移", en: "Move down" },
} as const;

export type StringKey = keyof typeof STRINGS;

export function t(lang: Lang, key: StringKey): string {
  return STRINGS[key][lang];
}

export function bi(lang: Lang, value: { zh: string; en: string }): string {
  return value[lang] || value.zh || value.en;
}

/**
 * A place whose name can be a Google Maps route link. `name` is the
 * display text; `query` optionally overrides it for the destination
 * search (e.g. a cultural venue with its hall parenthetical stripped,
 * a ferry pier name plus 碼頭, a boundary point plus 口岸) while the
 * display text stays as published.
 */
export interface RoutePlace {
  name: { zh: string; en: string };
  address?: { zh: string; en: string };
  lat?: number | null;
  lng?: number | null;
  query?: { zh: string; en: string };
}

/**
 * Google Maps directions URL for a place (facilities v2026.12.31-8,
 * generalised to venues / car parks / hospitals / boundary points /
 * beaches / EV chargers / ferry piers in v2026.12.31-9), using the
 * official Maps URL API (api=1). Destination is the place's coordinates
 * when present, else its query/name + address in the current language
 * (plus 香港 / Hong Kong when `appendHongKong` and there is no address
 * to anchor the search). Origin is deliberately omitted so Google Maps
 * starts from the device's current location — the user's coordinates
 * are never embedded in the link. `travelMode` is only set for nearby
 * facilities (walking); places that can be across town omit it so
 * Google Maps picks its default. Returns null when there is nothing to
 * route to (no coordinates and no name/address), so callers render
 * plain text instead of a dead link.
 */
export function placeRouteUrl(
  lang: Lang,
  place: RoutePlace,
  opts?: { travelMode?: "walking"; appendHongKong?: boolean },
): string | null {
  let destination: string;
  if (
    place.lat != null &&
    place.lng != null &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng)
  ) {
    destination = `${place.lat},${place.lng}`;
  } else {
    const address = place.address ? bi(lang, place.address).trim() : "";
    const parts = [bi(lang, place.query ?? place.name).trim(), address].filter(Boolean);
    if (parts.length === 0) return null;
    if (
      opts?.appendHongKong &&
      !address &&
      !/香港|hong kong/i.test(parts.join(" "))
    ) {
      parts.push(lang === "zh" ? "香港" : "Hong Kong");
    }
    destination = parts.join(" ");
  }
  const hl = lang === "zh" ? "zh-HK" : "en";
  return (
    "https://www.google.com/maps/dir/?api=1" +
    `&destination=${encodeURIComponent(destination)}` +
    (opts?.travelMode ? `&travelmode=${opts.travelMode}` : "") +
    `&hl=${hl}`
  );
}

/** Accessible label for a place route link. */
export function placeRouteLabel(lang: Lang, name: string, walking = false): string {
  if (walking) {
    return lang === "zh"
      ? `用 Google Maps 步行路線去${name}`
      : `Walking directions to ${name} in Google Maps`;
  }
  return lang === "zh"
    ? `用 Google Maps 路線去${name}`
    : `Directions to ${name} in Google Maps`;
}

/** Google Maps walking-directions URL for a facility (v2026.12.31-8). */
export function facilityRouteUrl(
  lang: Lang,
  item: {
    name: { zh: string; en: string };
    address: { zh: string; en: string };
    lat: number | null;
    lng: number | null;
  },
): string | null {
  return placeRouteUrl(lang, item, { travelMode: "walking" });
}

/** Accessible label for a facility route link. */
export function facilityRouteLabel(lang: Lang, name: string): string {
  return placeRouteLabel(lang, name, true);
}

/**
 * Cultural venue name with the trailing hall parenthetical stripped for
 * the destination search — 東九文化中心（劇院） → 東九文化中心,
 * "East Kowloon Cultural Centre (Theatre)" → "East Kowloon Cultural
 * Centre" — which matches Google Maps better. Display text keeps the
 * parenthetical. Also drops single-language labels like （只有英文） /
 * "(Chinese only)" from the query.
 */
export function stripVenueHall(venue: { zh: string; en: string }): {
  zh: string;
  en: string;
} {
  const strip = (s: string) => {
    let out = s.trim();
    for (;;) {
      const next = out.replace(/\s*[（(][^（）()]*[）)]\s*$/, "").trim();
      if (!next || next === out) return out;
      out = next;
    }
  };
  return { zh: strip(venue.zh), en: strip(venue.en) };
}

/**
 * Non-specific cultural venue descriptions that do not identify an
 * actual place to travel to — e.g. 「中西區區內場地」 (venues within
 * the district), various venues, to-be-confirmed, online. These render
 * as plain text, never as a route link to an arbitrary destination.
 */
export function isGenericVenue(venue: { zh: string; en: string }): boolean {
  return (
    /區內場地|各區場地|不同場地|場地待定|待定場地|網上舉行|線上舉行/.test(venue.zh) ||
    /venues? in (the |.+ )?district|various venues|different venues|to be (confirmed|announced)|online only/i.test(
      venue.en,
    )
  );
}

/**
 * Best coordinate match for a named place in a reference list (hospital
 * A&E names against the CSDI hospital layer, boundary point names
 * against the control-point layer). Exact name match wins; otherwise
 * containment either way, preferring the shortest candidate name so
 * 落馬洲 picks 落馬洲管制站 over 落馬洲支線管制站. Returns null when
 * nothing plausible matches — callers then fall back to a name search
 * rather than risk routing to the wrong place.
 */
export function matchRoutePlace(
  name: { zh: string; en: string },
  places: PlacesData["hospitals"] | null | undefined,
): PlacesData["hospitals"][number] | null {
  if (!places || places.length === 0) return null;
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[（(][^（）()]*[）)]/g, "")
      .replace(/[\s·・,，.。\-–—/]/g, "");
  const zh = norm(name.zh);
  const en = norm(name.en);
  let best: { place: PlacesData["hospitals"][number]; score: number } | null = null;
  for (const place of places) {
    if (place.lat == null || place.lng == null) continue;
    const pzh = norm(place.name.zh);
    const pen = norm(place.name.en);
    let score: number | null = null;
    if ((zh && pzh === zh) || (en && pen === en)) {
      score = 0;
    } else if (
      (zh.length >= 2 && pzh.includes(zh)) ||
      (en.length >= 4 && pen.includes(en)) ||
      (pzh.length >= 2 && zh.includes(pzh)) ||
      (pen.length >= 4 && en.includes(pen))
    ) {
      // Containment: the closer the lengths, the more likely the same
      // place (管制站 / Control Point suffixes add a few characters).
      score = 1 + Math.min(
        zh && pzh ? Math.abs(pzh.length - zh.length) : 99,
        en && pen ? Math.abs(pen.length - en.length) : 99,
      );
    }
    if (score != null && (best == null || score < best.score)) {
      best = { place, score };
    }
  }
  return best?.place ?? null;
}

/** Server/source error strings are English technical messages; in
 * Chinese mode they are labelled as such instead of mixing silently. */
export function errorText(lang: Lang, error: string): string {
  return lang === "zh" ? `英文錯誤訊息：${error}` : error;
}

/** Format an ISO instant in Hong Kong time, e.g. 31/12 18:15. */
export function fmtTime(iso: string | null, lang: Lang): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "zh" ? "zh-HK" : "en-GB", {
    timeZone: "Asia/Hong_Kong",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function fmtClock(iso: string | null, lang: Lang): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "zh" ? "zh-HK" : "en-GB", {
    timeZone: "Asia/Hong_Kong",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function ageMinutes(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  return Number.isNaN(ms) ? null : Math.round(ms / 60000);
}

/** Official land boundary control point names by feed code. */
export const POINT_NAMES: Record<string, { zh: string; en: string }> = {
  HGP: { zh: "皇崗", en: "Huanggang" },
  HYW: { zh: "香園圍", en: "Heung Yuen Wai" },
  HZM: { zh: "港珠澳大橋", en: "Hong Kong–Zhuhai–Macao Bridge" },
  LMC: { zh: "落馬洲", en: "Lok Ma Chau" },
  LSC: { zh: "落馬洲支線", en: "Lok Ma Chau Spur Line" },
  LWS: { zh: "羅湖", en: "Lo Wu" },
  MKT: { zh: "文錦渡", en: "Man Kam To" },
  SBC: { zh: "深圳灣", en: "Shenzhen Bay" },
  STK: { zh: "沙頭角", en: "Sha Tau Kok" },
};

export function pointName(lang: Lang, code: string): string {
  const name = POINT_NAMES[code];
  return name ? name[lang] : code;
}

/** Boundary queue status label + general band, per Immigration data dictionary. */
export function queueLabel(
  lang: Lang,
  code: number | null,
  traveller: "resident" | "visitor",
): { label: string; band: string; tone: "ok" | "warn" | "alert" | "muted" } {
  const bands =
    traveller === "resident"
      ? { zh: ["一般少於 15 分鐘", "一般少於 30 分鐘", "一般 30 分鐘或以上"], en: ["generally under 15 min", "generally under 30 min", "generally 30 min or more"] }
      : { zh: ["一般少於 30 分鐘", "一般少於 45 分鐘", "一般 45 分鐘或以上"], en: ["generally under 30 min", "generally under 45 min", "generally 45 min or more"] };
  switch (code) {
    case 0:
      return { label: lang === "zh" ? "正常" : "Normal", band: bands[lang][0] ?? "", tone: "ok" };
    case 1:
      return { label: lang === "zh" ? "繁忙" : "Busy", band: bands[lang][1] ?? "", tone: "warn" };
    case 2:
      return { label: lang === "zh" ? "非常繁忙" : "Very busy", band: bands[lang][2] ?? "", tone: "alert" };
    case 4:
      return { label: lang === "zh" ? "系統維護" : "System maintenance", band: "", tone: "muted" };
    case 99:
      return { label: lang === "zh" ? "非服務時間" : "Outside service hours", band: "", tone: "muted" };
    default:
      return { label: lang === "zh" ? "無資料" : "No data", band: "", tone: "muted" };
  }
}

export const RISK_COLORS: Record<number, string> = {
  1: "#2e9e5b",
  2: "#d9a514",
  3: "#e07b24",
  4: "#c73e2e",
  5: "#7b3f8c",
};

export const RISK_ZH: Record<string, string> = {
  Low: "低",
  Moderate: "中",
  High: "高",
  "Very High": "甚高",
  Serious: "嚴重",
};

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function toggleInList(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/* --------------------------- districts --------------------------- */
// 18 districts with centroid coordinates computed from the official CSDI
// district-boundary polygons (Home Affairs Department layer) at build time.
// Centroids are approximate area centres for "nearest" lookups, labelled as
// such in the UI.

export interface District {
  code: string;
  name: { zh: string; en: string };
  lat: number;
  lng: number;
  /** Keywords matching this district in parking/water/traffic text. */
  keywords: string[];
}

export const DISTRICTS: District[] = [
  { code: "CW", name: { zh: "中西區", en: "Central & Western" }, lat: 22.28041, lng: 114.14112, keywords: ["中西", "Central and Western", "Central & Western"] },
  { code: "WC", name: { zh: "灣仔區", en: "Wan Chai" }, lat: 22.27211, lng: 114.18239, keywords: ["灣仔", "Wan Chai"] },
  { code: "EST", name: { zh: "東區", en: "Eastern" }, lat: 22.27389, lng: 114.2259, keywords: ["東區", "Eastern"] },
  { code: "STH", name: { zh: "南區", en: "Southern" }, lat: 22.22796, lng: 114.21201, keywords: ["南區", "Southern"] },
  { code: "YTM", name: { zh: "油尖旺區", en: "Yau Tsim Mong" }, lat: 22.30687, lng: 114.16621, keywords: ["油尖旺", "Yau Tsim Mong"] },
  { code: "SSP", name: { zh: "深水埗區", en: "Sham Shui Po" }, lat: 22.33189, lng: 114.15347, keywords: ["深水埗", "Sham Shui Po"] },
  { code: "KLC", name: { zh: "九龍城區", en: "Kowloon City" }, lat: 22.31817, lng: 114.1923, keywords: ["九龍城", "Kowloon City"] },
  { code: "WTS", name: { zh: "黃大仙區", en: "Wong Tai Sin" }, lat: 22.34402, lng: 114.20418, keywords: ["黃大仙", "Wong Tai Sin"] },
  { code: "KT", name: { zh: "觀塘區", en: "Kwun Tong" }, lat: 22.31225, lng: 114.22597, keywords: ["觀塘", "Kwun Tong"] },
  { code: "KC", name: { zh: "葵青區", en: "Kwai Tsing" }, lat: 22.33631, lng: 114.1113, keywords: ["葵青", "Kwai Tsing"] },
  { code: "TW", name: { zh: "荃灣區", en: "Tsuen Wan" }, lat: 22.36545, lng: 114.07926, keywords: ["荃灣", "Tsuen Wan"] },
  { code: "TM", name: { zh: "屯門區", en: "Tuen Mun" }, lat: 22.37733, lng: 113.94985, keywords: ["屯門", "Tuen Mun"] },
  { code: "YL", name: { zh: "元朗區", en: "Yuen Long" }, lat: 22.45444, lng: 114.02692, keywords: ["元朗", "Yuen Long"] },
  { code: "NTH", name: { zh: "北區", en: "North" }, lat: 22.52113, lng: 114.21223, keywords: ["北區", "North District", "North"] },
  { code: "TP", name: { zh: "大埔區", en: "Tai Po" }, lat: 22.47679, lng: 114.30798, keywords: ["大埔", "Tai Po"] },
  { code: "ST", name: { zh: "沙田區", en: "Sha Tin" }, lat: 22.38947, lng: 114.20157, keywords: ["沙田", "Sha Tin"] },
  { code: "SK", name: { zh: "西貢區", en: "Sai Kung" }, lat: 22.29714, lng: 114.38294, keywords: ["西貢", "Sai Kung"] },
  { code: "ILD", name: { zh: "離島區", en: "Islands" }, lat: 22.22225, lng: 114.01878, keywords: ["離島", "Islands"] },
];

export function districtByCode(code: string | null | undefined): District | null {
  return DISTRICTS.find((d) => d.code === code) ?? null;
}

/** Representative HKO temperature station per district (station names as
 * published in the rhrread feed). Labelled "representative", not nearest. */
export const DISTRICT_WEATHER_STATION: Record<string, string> = {
  CW: "Hong Kong Observatory",
  WC: "Happy Valley",
  EST: "Shau Kei Wan",
  STH: "Wong Chuk Hang",
  YTM: "King's Park",
  SSP: "Sham Shui Po",
  KLC: "Kai Tak Runway Park",
  WTS: "Wong Tai Sin",
  KT: "Kwun Tong",
  KC: "Tsing Yi",
  TW: "Tsuen Wan Ho Koon",
  TM: "Tuen Mun",
  YL: "Wetland Park",
  NTH: "Ta Kwu Ling",
  TP: "Tai Po",
  ST: "Sha Tin",
  SK: "Sai Kung",
  ILD: "Cheung Chau",
};

/* --------------------------- lunar date --------------------------- */
// Standard Chinese lunar calendar conversion (1900–2100 lookup table),
// computed on-device. Cross-checked against HKO conversion in Help notes.

const LUNAR_INFO = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x055c0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0,
  0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252,
  0x0d520,
];

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  isLeap: boolean;
  zh: string;
  en: string;
}

const LUNAR_MONTH_ZH = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "臘月"];
const LUNAR_DAY_ZH = [
  "初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十",
  "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十",
  "廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十",
];
const ZODIAC_ZH = ["鼠", "牛", "虎", "兔", "龍", "蛇", "馬", "羊", "猴", "雞", "狗", "豬"];
const ZODIAC_EN = ["Rat", "Ox", "Tiger", "Rabbit", "Dragon", "Snake", "Horse", "Goat", "Monkey", "Rooster", "Dog", "Pig"];
const STEM_ZH = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
const BRANCH_ZH = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];

function lunarYearDays(y: number): number {
  let sum = 348;
  const info = LUNAR_INFO[y - 1900] ?? 0;
  for (let i = 0x8000; i > 0x8; i >>= 1) sum += info & i ? 1 : 0;
  return sum + (((info & 0xf) && ((info & 0x10000) ? 30 : 29)) || 0);
}
function leapMonth(y: number): number {
  return (LUNAR_INFO[y - 1900] ?? 0) & 0xf;
}
function leapDays(y: number): number {
  if (!leapMonth(y)) return 0;
  return (LUNAR_INFO[y - 1900] ?? 0) & 0x10000 ? 30 : 29;
}
function monthDays(y: number, m: number): number {
  return (LUNAR_INFO[y - 1900] ?? 0) & (0x10000 >> m) ? 30 : 29;
}

/** Lunar date for a Hong Kong calendar day (yyyy-mm-dd). */
export function lunarDateFor(isoDay: string): LunarDate | null {
  const [y = 1970, m = 1, d = 1] = isoDay.split("-").map(Number);
  const base = Date.UTC(1900, 0, 31);
  let offset = Math.round((Date.UTC(y, m - 1, d) - base) / 86400000);
  if (offset < 0) return null;
  let year = 1900;
  while (year < 2100 && offset >= lunarYearDays(year)) {
    offset -= lunarYearDays(year);
    year++;
  }
  const leap = leapMonth(year);
  let isLeap = false;
  let month = 1;
  while (month <= 12) {
    const days = isLeap ? leapDays(year) : monthDays(year, month);
    if (offset < days) break;
    offset -= days;
    if (leap === month && !isLeap) {
      isLeap = true;
    } else {
      if (isLeap) isLeap = false;
      month++;
    }
  }
  const day = offset + 1;
  const zodiac = (year - 4) % 12;
  const ganzhi = `${STEM_ZH[(year - 4) % 10]}${BRANCH_ZH[(year - 4) % 12]}`;
  return {
    year,
    month,
    day,
    isLeap,
    zh: `農曆${ganzhi}${ZODIAC_ZH[zodiac]}年${isLeap ? "閏" : ""}${LUNAR_MONTH_ZH[month - 1]}${LUNAR_DAY_ZH[day - 1]}`,
    en: `Lunar ${year} (${ZODIAC_EN[zodiac]}), ${isLeap ? "leap " : ""}month ${month}, day ${day}`,
  };
}

/** Today's date in Hong Kong as yyyy-mm-dd. */
export function hkToday(offsetDays = 0): string {
  const now = new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400000);
  return now.toISOString().slice(0, 10);
}

/** Nearest item with coordinates to a point, with distance in km. */
export function nearest<T extends { lat: number | null; lng: number | null }>(
  items: T[],
  lat: number,
  lng: number,
): { item: T; km: number } | null {
  let best: { item: T; km: number } | null = null;
  for (const item of items) {
    if (item.lat == null || item.lng == null) continue;
    const km = haversineKm(lat, lng, item.lat, item.lng);
    if (!best || km < best.km) best = { item, km };
  }
  return best;
}

export function fmtKm(km: number, lang: Lang): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km${lang === "zh" ? "" : ""}`;
}

/** Age label like "12 分鐘前" / "12 min ago" (not colour-only status). */
export function ageLabel(iso: string | null, lang: Lang): string {
  const mins = ageMinutes(iso);
  if (mins == null) return lang === "zh" ? "時間不詳" : "time unknown";
  if (mins < 1) return lang === "zh" ? "剛剛" : "just now";
  if (mins < 60) return lang === "zh" ? `${mins} 分鐘前` : `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return lang === "zh" ? `${hours} 小時前` : `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return lang === "zh" ? `${days} 日前` : `${days} d ago`;
}
