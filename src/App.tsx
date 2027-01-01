import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "./api";
import {
  AeCard,
  AqhiCard,
  BeachCard,
  BoundaryCard,
  DrivingCard,
  EvCard,
  FoodCard,
  HealthCard,
  HolidaysCard,
  OutdoorsCard,
  ParkingCard,
  RainCard,
  Sparkline,
  TrafficCard,
  WaterCard,
  WeatherCard,
  rainAtPoint,
  rainSummary,
} from "./cards";
import {
  BriefingCard,
  CompareCard,
  CultureCard,
  DepartureCard,
  FacilitiesCard,
  FerryCard,
  FxCard,
  PressCard,
  PricesCard,
  ScoresCard,
  TrendsCard,
  computeScores,
} from "./newcards";
import {
  ClpEvSection,
  HealthXSection,
  HkmaXSection,
  JobsCard,
  LibrarySection,
  ProgrammesSection,
  PropertySection,
  StatsSection,
  UrbtixSection,
} from "./lifecards";
import {
  buildCsv,
  buildPdf,
  GlobalSearchPanel,
  VoiceButton,
} from "./tools";
import {
  buildAlerts,
  CustomisePanel,
  DataHealthPanel,
  generateShareImage,
  MapPanel,
  MyDistrictPanel,
  SOURCE_META,
} from "./panels";
import {
  ageLabel,
  bi,
  errorText,
  CARD_ORDER,
  CARD_SOURCES,
  districtByCode,
  fmtTime,
  mostStaleSource,
  pointName,
  queueLabel,
  SCENARIO_ORDER,
  t,
  toggleInList,
  VERSION,
  type CardId,
  type Dash,
  type Favourites,
  type FontSize,
  type Lang,
  type Scenario,
  type Settings,
  type SourceId,
} from "./lib";

const LS_PREFIX = "hk-live-dashboard-";

function lsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(LS_PREFIX + key);
  } catch {
    return null;
  }
}
function lsSet(key: string, value: string) {
  try {
    window.localStorage.setItem(LS_PREFIX + key, value);
  } catch {
    /* host may block storage; server prefs still persist */
  }
}

const SCENARIOS: { id: Scenario; zh: string; en: string }[] = [
  { id: "all", zh: "全部", en: "All" },
  { id: "commute", zh: "返工", en: "Commute" },
  { id: "driving", zh: "揸車", en: "Driving" },
  { id: "hiking", zh: "行山", en: "Hiking" },
  { id: "border", zh: "過關", en: "Border" },
  { id: "medical", zh: "睇醫生", en: "Medical" },
];

interface SummaryLine {
  card: CardId;
  tone: "ok" | "warn" | "alert" | "muted";
  zh: string;
  en: string;
}

function buildSummary(
  dash: Dash,
  point: { lat: number; lng: number } | null,
  districtKeywords: string[],
  districtLabel: { zh: string; en: string } | null,
): SummaryLine[] {
  const lines: SummaryLine[] = [];
  const w = dash.weather.data;
  if (w) {
    if (w.warnings.length > 0) {
      lines.push({
        card: "weather",
        tone: "alert",
        zh: `天文台警告生效：${w.warnings.map((x) => `${x.name.zh}${x.type.zh ? ` ${x.type.zh}` : ""}`).join("、")}`,
        en: `Observatory warnings in force: ${w.warnings.map((x) => `${x.name.en}${x.type.en ? ` ${x.type.en}` : ""}`).join(", ")}`,
      });
    }
    const hko = w.stations.find((s) => s.name.en === "Hong Kong Observatory");
    const rainMax = w.rainfall.reduce((b, r) => (r.max > (b?.max ?? -1) ? r : b), w.rainfall[0]);
    lines.push({
      card: "weather",
      tone: rainMax && rainMax.max > 0 ? "warn" : "ok",
      zh: `${hko?.temp != null ? `天文台 ${hko.temp}°C` : "天氣"}${w.humidity != null ? `，濕度 ${w.humidity}%` : ""}；${rainMax && rainMax.max > 0 ? `過去一小時${rainMax.place.zh}錄得 ${rainMax.max} mm 雨量` : "過去一小時各區無錄得雨量"}${w.warnings.length === 0 ? "；無生效警告" : ""}`,
      en: `${hko?.temp != null ? `Observatory ${hko.temp}°C` : "Weather"}${w.humidity != null ? `, humidity ${w.humidity}%` : ""}; ${rainMax && rainMax.max > 0 ? `${rainMax.max} mm rain in ${rainMax.place.en} in the past hour` : "no rain recorded in any district in the past hour"}${w.warnings.length === 0 ? "; no warnings in force" : ""}`,
    });
  }
  if (dash.rain.data) {
    const local = point ? rainAtPoint(dash.rain.data, point.lat, point.lng) : null;
    const values = local
      ? local.values
      : dash.rain.data.steps.map((s) => s.territoryMax);
    const wet = values.some((v) => (v ?? 0) >= 0.1);
    lines.push({
      card: "rain",
      tone: wet ? "warn" : "ok",
      zh: `${districtLabel ? `${districtLabel.zh}：` : ""}${rainSummary("zh", values, dash.rain.data.steps.map((s) => s.end))}`,
      en: `${districtLabel ? `${districtLabel.en}: ` : ""}${rainSummary("en", values, dash.rain.data.steps.map((s) => s.end))}`,
    });
  }
  const wind = dash.wind.data;
  if (wind?.lightning) {
    const total = (wind.lightning.cloudGround ?? 0) + (wind.lightning.cloudCloud ?? 0);
    if (total > 0) {
      lines.push({
        card: "weather",
        tone: "alert",
        zh: `⚡ 上一個完整小時錄得閃電 ${total} 次（雲對地 ${wind.lightning.cloudGround ?? "—"}、雲間 ${wind.lightning.cloudCloud ?? "—"}），戶外活動要小心`,
        en: `⚡ ${total} lightning strikes in the last complete hour (cloud-to-ground ${wind.lightning.cloudGround ?? "—"}, cloud-to-cloud ${wind.lightning.cloudCloud ?? "—"}) — take care outdoors`,
      });
    }
  }
  if (wind && wind.stations.length > 0) {
    const gustMax = Math.max(...wind.stations.map((s) => s.gust ?? -1));
    if (gustMax >= 50) {
      const st = wind.stations.find((s) => s.gust === gustMax);
      lines.push({
        card: "outdoors",
        tone: "warn",
        zh: `💨 強陣風：${st?.name.zh ?? ""} ${gustMax} km/h（10 分鐘平均風向 ${st?.direction.zh ?? ""}）`,
        en: `💨 Strong gusts: ${gustMax} km/h at ${st?.name.en ?? ""} (10-min mean direction ${st?.direction.en ?? ""})`,
      });
    }
  }
  if (dash.roadworks.data && dash.roadworks.data.items.length > 0) {
    lines.push({
      card: "traffic",
      tone: "warn",
      zh: `🚧 道路工程 ${dash.roadworks.data.items.length} 項（70 km/h 或以上道路封線工程）：${dash.roadworks.data.items.slice(0, 3).map((r) => r.road.zh).join("、")}`,
      en: `🚧 ${dash.roadworks.data.items.length} roadworks item(s) (lane closures on >=70 km/h roads): ${dash.roadworks.data.items.slice(0, 3).map((r) => r.road.en).join(", ")}`,
    });
  }
  const a = dash.aqhi.data;
  if (a && a.stations.length > 0) {
    const top = [...a.stations].sort((x, y) => (y.aqhi ?? -1) - (x.aqhi ?? -1))[0];
    if (top) {
      lines.push({
        card: "aqhi",
        tone: top.riskLevel >= 4 ? "alert" : top.riskLevel >= 3 ? "warn" : "ok",
        zh: `空氣質素：最高 AQHI ${top.aqhiLabel}（${top.name.zh}，${top.risk.zh}）`,
        en: `Air quality: highest AQHI ${top.aqhiLabel} (${top.name.en}, ${top.risk.en})`,
      });
    }
  }
  const b = dash.boundary.data;
  if (b) {
    const busy = b.points.filter(
      (p) =>
        ((p.resident.arr ?? 0) >= 1 && (p.resident.arr ?? 0) <= 2) ||
        ((p.resident.dep ?? 0) >= 1 && (p.resident.dep ?? 0) <= 2),
    );
    const closed = b.points.filter((p) => p.resident.arr === 99 && p.resident.dep === 99);
    if (busy.length > 0) {
      lines.push({
        card: "boundary",
        tone: busy.some((p) => p.resident.arr === 2 || p.resident.dep === 2) ? "alert" : "warn",
        zh: `口岸（居民）：${busy.map((p) => `${pointName("zh", p.code)}出境${queueLabel("zh", p.resident.dep, "resident").label}／入境${queueLabel("zh", p.resident.arr, "resident").label}`).join("；")}`,
        en: `Boundary (residents): ${busy.map((p) => `${pointName("en", p.code)} out ${queueLabel("en", p.resident.dep, "resident").label} / in ${queueLabel("en", p.resident.arr, "resident").label}`).join("; ")}`,
      });
    } else {
      lines.push({
        card: "boundary",
        tone: "ok",
        zh: `陸路口岸居民通道大致正常${closed.length ? `（${closed.map((p) => pointName("zh", p.code)).join("、")}非服務時間）` : ""}`,
        en: `Land boundary resident channels generally normal${closed.length ? ` (${closed.map((p) => pointName("en", p.code)).join(", ")} outside service hours)` : ""}`,
      });
    }
  }
  const tr = dash.traffic.data;
  if (tr) {
    lines.push({
      card: "traffic",
      tone: tr.messages.length > 0 ? "warn" : "ok",
      zh:
        tr.messages.length > 0
          ? `特別交通消息 ${tr.messages.length} 則，最新：${(tr.messages[0]?.text.zh ?? "").slice(0, 60)}…`
          : "現時無特別交通消息",
      en:
        tr.messages.length > 0
          ? `${tr.messages.length} special traffic news item(s); latest: ${(tr.messages[0]?.text.en ?? "").slice(0, 80)}…`
          : "No special traffic news right now",
    });
  }
  if (dash.journey.data && dash.journey.data.routes.length > 0) {
    const congested = dash.journey.data.routes.filter((r) => r.colour === 1);
    const slowest = [...dash.journey.data.routes]
      .filter((r) => r.minutes != null)
      .sort((x, y) => (y.minutes ?? 0) - (x.minutes ?? 0))[0];
    lines.push({
      card: "driving",
      tone: congested.length > 0 ? "warn" : "ok",
      zh: congested.length > 0
        ? `行車時間：${congested.length} 條路線擠塞${slowest ? `，最耐 ${slowest.from.zh}去${slowest.to.zh} ${slowest.minutes} 分鐘` : ""}`
        : `行車時間大致暢順${slowest ? `，最耐 ${slowest.from.zh}去${slowest.to.zh} ${slowest.minutes} 分鐘` : ""}`,
      en: congested.length > 0
        ? `Journey times: ${congested.length} route(s) congested${slowest ? `; longest ${slowest.from.en} to ${slowest.to.en} ${slowest.minutes} min` : ""}`
        : `Journey times generally smooth${slowest ? `; longest ${slowest.from.en} to ${slowest.to.en} ${slowest.minutes} min` : ""}`,
    });
  }
  if (dash.water.data && districtKeywords.length > 0) {
    const mine = dash.water.data.notices.filter(
      (n) => n.active && districtKeywords.some((k) => n.raw.includes(k)),
    );
    if (mine.length > 0) {
      lines.push({
        card: "water",
        tone: "warn",
        zh: `⚠ ${districtLabel?.zh ?? "你地區"}有 ${mine.length} 則現正／即將停水通告`,
        en: `⚠ ${mine.length} current/upcoming water suspension notice(s) in ${districtLabel?.en ?? "your district"}`,
      });
    }
  }
  const ae = dash.ae.data;
  if (ae && ae.hospitals.length > 0) {
    let best = ae.hospitals[0];
    for (const h of ae.hospitals) {
      if (h.t45p50Min != null && (best?.t45p50Min == null || h.t45p50Min < best.t45p50Min)) best = h;
    }
    if (best) {
      lines.push({
        card: "ae",
        tone: "muted",
        zh: `急症室第4/5類最短：${best.name.zh} ${best.t45p50.zh}`,
        en: `Shortest A&E Cat 4/5 wait: ${best.name.en} ${best.t45p50.en}`,
      });
    }
  }
  const favParks = dash.prefs.favourites.carparks
    .map((id) => dash.parking.data?.carparks.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  if (favParks.length > 0) {
    lines.push({
      card: "parking",
      tone: favParks.some((p) => p.vacancy === 0) ? "warn" : "ok",
      zh: `收藏停車場：${favParks.map((p) => `${p.name.zh} ${p.vacancy == null ? "無資料" : `${p.vacancy} 個空位`}`).join("；")}`,
      en: `Favourite car parks: ${favParks.map((p) => `${p.name.en} ${p.vacancy == null ? "no data" : `${p.vacancy} vacancies`}`).join("; ")}`,
    });
  }
  // Scores need their core inputs; before weather/rain/AQHI arrive a
  // score would read as "all clear" from missing data, so the line
  // waits and the partial-loading note covers it (v2026.12.31-7).
  const scores =
    dash.weather.data && dash.rain.data && dash.aqhi.data
      ? computeScores(dash, null)
      : [];
  if (scores.length > 0) {
    const best = [...scores].sort((a, b) => b.score - a.score)[0];
    const worst = [...scores].sort((a, b) => a.score - b.score)[0];
    if (best && worst) {
      lines.push({
        card: "scores",
        tone: worst.score < 40 ? "warn" : "ok",
        zh: `出門分數：${best.name.zh} ${best.score} 分最適合，${worst.name.zh} ${worst.score} 分${worst.missing.length ? "（部分數據）" : ""}；㩒入去睇逐項扣分`,
        en: `Outing scores: ${best.name.en} ${best.score} best, ${worst.name.en} ${worst.score}${worst.missing.length ? " (partial data)" : ""}; tap for every deduction`,
      });
    }
  }
  const nextFerry = (dash.ferry.data?.routes ?? [])
    .flatMap((r) => r.etas.map((e) => ({ r, e })))
    .sort((a, b) => a.e.eta.localeCompare(b.e.eta))[0];
  if (nextFerry) {
    lines.push({
      card: "ferry",
      tone: "muted",
      zh: `港九小輪下一班 ETA：${nextFerry.r.name.zh} ${fmtTime(nextFerry.e.eta, "zh")} 到`,
      en: `Next HKKF ETA: ${nextFerry.r.name.en} arriving ${fmtTime(nextFerry.e.eta, "en")}`,
    });
  }
  const cny = dash.fx.data?.rates.find((r) => r.code === "CNY");
  if (cny?.rate && dash.fx.data) {
    lines.push({
      card: "fx",
      tone: "muted",
      zh: `匯率參考（${dash.fx.data.date}）：1 人民幣 = HK$${cny.rate.toFixed(4)}（金管局參考價，唔係銀行買賣價）`,
      en: `FX reference (${dash.fx.data.date}): 1 CNY = HK$${cny.rate.toFixed(4)} (HKMA reference, not bank buy/sell)`,
    });
  }
  const failed = CARD_ORDER.filter((c) =>
    CARD_SOURCES[c].some((s) => dash[s].error),
  );
  if (failed.length > 0) {
    lines.push({
      card: failed[0] ?? "weather",
      tone: "warn",
      zh: `以下來源更新失敗，顯示上次成功資料：${failed.map((c) => t("zh", c)).join("、")}`,
      en: `These sources failed to update; showing last good data: ${failed.map((c) => t("en", c)).join(", ")}`,
    });
  }
  return lines;
}

function buildShareText(dash: Dash, lines: SummaryLine[]): string {
  const now = fmtTime(new Date().toISOString(), "zh");
  const uniqueSources = [...new Set(CARD_ORDER.flatMap((c) => CARD_SOURCES[c]))];
  const sourceLines = uniqueSources
    .map((source) => {
      const s = dash[source];
      return `- ${SOURCE_META[source].name.zh} / ${SOURCE_META[source].name.en}: ${s.sourceUpdatedAt ? fmtTime(s.sourceUpdatedAt, "zh") : "—"}`;
    })
    .join("\n");
  return [
    `全港即時生活儀表板 Hong Kong Live Dashboard (${VERSION})`,
    `擷取時間 Fetched: ${now} HKT`,
    "",
    "【而家出門要注意咩】",
    ...lines.map((l) => `• ${l.zh}`),
    "",
    "[Before you head out]",
    ...lines.map((l) => `• ${l.en}`),
    "",
    "來源更新時間 Source update times:",
    sourceLines,
    "",
    "GitHub 版，數據來自 DATA.GOV.HK／各部門開放數據。GitHub version; data from DATA.GOV.HK / department open data.",
  ].join("\n");
}

const DEFAULT_SETTINGS: Settings = {
  districts: { home: null, company: null, frequent: [] },
  activeDistrict: null,
  scenario: "all",
  cardOrder: [],
  hiddenCards: [],
  density: "comfortable",
  theme: "system",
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

const SOURCE_KEYS: SourceId[] = [
  "weather", "aqhi", "ae", "boundary", "parking", "traffic", "rain",
  "journey", "cctv", "street", "water", "outdoors", "food", "ev",
  "beach", "health", "holidays", "places", "facilities", "ferry",
  "crossferry", "fuel", "pricewatch", "culture", "fx",
  "wind", "pollutants", "roadworks", "tdas", "press", "hibor",
  "urbtix", "programmes", "library", "vacancies", "property",
  "stats", "healthx", "hkmax", "clpev",
];

/**
 * Progressive loading order (v2026.12.31-7): summary inputs first so
 * 「而家出門要注意咩」appears early, then the rest; heavy reference
 * lists last. Sources are requested through a small pool in this
 * order and each card fills in as its source returns.
 */
const PRIORITY_SOURCES: SourceId[] = [
  // GitHub port (v20270101c, Dixon's batching direction): the five
  // priority archive-rescued sources (wind/rain/aqhi/pollutants/
  // outdoors) sit in the first batch right after weather; the rest
  // follow in batches through the rescued-source gate in api.ts
  // (max 3 rescued sources at once) and the archive scheduler in
  // feeds.ts (max 3 archive requests at once).
  "weather", "wind", "rain", "aqhi", "pollutants", "outdoors", "traffic",
  "roadworks", "journey", "tdas", "boundary", "ae", "parking", "ferry",
  "crossferry", "water", "street", "food", "cctv", "beach", "health",
  "holidays", "ev", "clpev", "fuel", "fx", "hibor", "hkmax", "press",
  "vacancies", "urbtix", "library", "property", "stats", "healthx",
  "places", "facilities", "pricewatch", "culture", "programmes",
];
const LAZY_SOURCE_IDS: SourceId[] = ["facilities", "pricewatch", "culture", "programmes"];
/** Sources the top summary reads; named in the partial-loading note. */
const SUMMARY_SOURCES: SourceId[] = [
  "weather", "wind", "rain", "aqhi", "boundary", "traffic", "roadworks",
  "journey", "ae", "parking",
];

/**
 * Verification hooks (same spirit as the data-health fault injection):
 * opening with #simulateDelay=beach:8000 delays that source's refresh,
 * #simulateFail=beach fault-injects it, so progressive display can be
 * checked with a deliberately slow/failing source. Bounded server-side.
 */
const TEST_HOOKS: {
  delaySource: SourceId | null;
  delayMs: number;
  failSource: SourceId | null;
} = (() => {
  try {
    const hash = window.location.hash;
    const delay = /simulateDelay=([a-z]+):(\d+)/.exec(hash);
    const fail = /simulateFail=([a-z]+)/.exec(hash);
    const known = (v: string | undefined): SourceId | null =>
      v && SOURCE_KEYS.includes(v as SourceId) ? (v as SourceId) : null;
    return {
      delaySource: known(delay?.[1]),
      delayMs: delay ? Math.min(20000, Number(delay[2])) : 0,
      failSource: known(fail?.[1]),
    };
  } catch {
    return { delaySource: null, delayMs: 0, failSource: null };
  }
})();

/** Per-card loading skeleton: title/badges are real, body reserves
 *  height so cards filling in do not make the page jump violently. */
function CardSkeleton({ lang }: { lang: Lang }) {
  return (
    <div
      role="status"
      aria-label={lang === "zh" ? "載入中" : "Loading"}
      className="min-h-[220px] py-2"
    >
      <div aria-hidden className="space-y-3">
        <div className="h-4 w-2/3 animate-pulse rounded-full bg-[var(--mist)]" />
        <div className="h-4 w-full animate-pulse rounded-full bg-[var(--mist)]" />
        <div className="h-4 w-5/6 animate-pulse rounded-full bg-[var(--mist)]" />
        <div className="h-4 w-1/2 animate-pulse rounded-full bg-[var(--mist)]" />
      </div>
      <p className="mt-4 text-sm text-[var(--dim)]">
        {lang === "zh" ? "載入中…" : "Loading…"}
      </p>
    </div>
  );
}

/**
 * Merge a freshly fetched dashboard into the last good one, per source:
 * a source that comes back empty keeps its last good data (with the new
 * error badge), and an unchanged source keeps its object identity so its
 * card does not re-render. This is what stops the screen blanking or a
 * card vanishing while data updates (v2026.12.31-3).
 */
function mergeDash(prev: Dash | null, next: Dash): Dash {
  if (!prev) return next;
  const merged: Dash = { ...next };
  for (const key of SOURCE_KEYS) {
    const before = prev[key];
    const after = next[key];
    if (after.data == null && before.data != null) {
      merged[key] = { ...before, error: after.error ?? before.error } as never;
    } else if (
      before.fetchedAt != null &&
      after.fetchedAt != null &&
      after.fetchedAt < before.fetchedAt
    ) {
      // A cached snapshot older than what progressive loading already
      // merged in must not roll the card back (v2026.12.31-7).
      merged[key] = { ...before, error: after.error ?? before.error } as never;
    } else if (after.fetchedAt != null && after.fetchedAt === before.fetchedAt) {
      // Same snapshot as before — but a failed refetch also leaves
      // fetchedAt unchanged, so always take the newest error state or
      // the 更新失敗 badge would never appear (v2026.12.31-5).
      merged[key] = { ...before, error: after.error } as never;
    }
  }
  // Lazy reference lists arrive stripped in the main payload; keep the
  // full lists already loaded until getSourceData refreshes them.
  if (prev.facilities.data?.items.length && merged.facilities.data && merged.facilities.data.items.length === 0) {
    merged.facilities = {
      ...merged.facilities,
      data: { ...merged.facilities.data, items: prev.facilities.data.items },
    };
  }
  if (prev.pricewatch.data?.products.length && merged.pricewatch.data && merged.pricewatch.data.products.length === 0) {
    merged.pricewatch = {
      ...merged.pricewatch,
      data: {
        ...merged.pricewatch.data,
        products: prev.pricewatch.data.products,
        previousDay: prev.pricewatch.data.previousDay,
      },
    };
  }
  if (prev.culture.data?.events.length && merged.culture.data && merged.culture.data.events.length === 0) {
    merged.culture = {
      ...merged.culture,
      data: { ...merged.culture.data, events: prev.culture.data.events },
    };
  }
  return merged;
}

/**
 * Per-card error boundary: if one card throws while rendering new data,
 * only that card shows a retry box — the rest of the page stays visible
 * and interactive instead of the whole screen going blank. Auto-resets
 * when the card's data timestamp changes.
 */
class CardBoundary extends Component<
  { resetKey: string; lang: Lang; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    /* contained to this card; retry / next data update recovers it */
  }
  componentDidUpdate(prevProps: { resetKey: string }) {
    if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const zh = this.props.lang === "zh";
    return (
      <div className="py-4 text-center">
        <p className="text-[var(--dim)]">
          {zh
            ? "呢張卡顯示出問題，其餘資料照常。"
            : "This card hit a display problem; everything else is unaffected."}
        </p>
        <button
          type="button"
          onClick={() => this.setState({ failed: false })}
          className="mt-3 rounded-full px-5 py-2 font-bold"
          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
        >
          {zh ? "再試一次" : "Try again"}
        </button>
      </div>
    );
  }
}

export function App() {
  const [lang, setLang] = useState<Lang>(() => (lsGet("lang") === "en" ? "en" : "zh"));
  const [fontSize, setFontSize] = useState<FontSize>(() => {
    const v = lsGet("font");
    return v === "s" || v === "l" ? v : "m";
  });
  const [favourites, setFavourites] = useState<Favourites>({
    pinnedCards: [],
    hospitals: [],
    points: [],
    carparks: [],
    cctv: [],
    journey: [],
    ferry: [],
  });
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [gpsPoint, setGpsPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [toastMsg, setToastMsg] = useState("");
  const [panel, setPanel] = useState<"help" | "map" | "customise" | "health" | "search" | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);
  const [busySource, setBusySource] = useState<SourceId | null>(null);
  const [sharingImage, setSharingImage] = useState(false);
  const prefsAdopted = useRef(false);
  const toastTimer = useRef<number | undefined>(undefined);

  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);

  const toast = (msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(""), 4200);
  };

  // Progressive loading (v2026.12.31-7): the shell, header and card
  // skeletons render immediately; cached snapshots fill in first, then
  // each stale source is refreshed one by one (priority order, small
  // pool) and merged in as it returns — never waiting for the slowest
  // source, never blanking. `dash` is the last-good merged mirror:
  // manual/auto/per-card refresh swaps new data in place per source
  // and can never clear the screen or lose scroll position.
  const [dash, setDash] = useState<Dash | null>(null);
  const dashRef = useRef<Dash | null>(null);
  useEffect(() => {
    dashRef.current = dash;
  }, [dash]);
  const [pendingSources, setPendingSources] = useState<ReadonlySet<SourceId>>(
    () => new Set(SOURCE_KEYS),
  );
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const inFlightRef = useRef<Set<SourceId>>(new Set());

  useEffect(() => {
    if (!dash || prefsAdopted.current) return;
    prefsAdopted.current = true;
    setFavourites(dash.prefs.favourites);
    setSettings(dash.prefs.settings);
    if (!lsGet("lang")) setLang(dash.prefs.lang);
    if (!lsGet("font")) setFontSize(dash.prefs.fontSize);
  }, [dash]);

  useEffect(() => {
    document.documentElement.style.fontSize =
      fontSize === "s" ? "15px" : fontSize === "l" ? "18.5px" : "16px";
    document.documentElement.lang = lang === "zh" ? "zh-Hant-HK" : "en";
  }, [fontSize, lang]);

  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", settings.reduceMotion);
  }, [settings.reduceMotion]);

  useEffect(() => {
    // Manual theme overrides the system; "system" removes the override.
    if (settings.theme === "system") {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = settings.theme;
    }
    lsSet("theme", settings.theme);
  }, [settings.theme]);

  const savePrefs = useMutation({
    mutationFn: (args: {
      lang?: Lang;
      fontSize?: FontSize;
      favourites?: Favourites;
      settings?: Settings;
    }) => api.setPrefs(args),
    onError: () =>
      toast(L("設定未能儲存，下次開啟可能要再揀。", "Settings could not be saved; you may need to choose again next time.")),
  });

  // Heavy reference lists (facilities / price watch / culture) load after
  // first paint through getSourceData; the main payload carries summaries.
  const lazyLoadedAt = useRef<Record<string, string | null>>({});
  const [lazyLoading, setLazyLoading] = useState<Record<string, boolean>>({});
  const loadLazy = async (
    source: "facilities" | "pricewatch" | "culture" | "programmes",
    force = false,
    facilityType?: string,
  ): Promise<Dash | null> => {
    setLazyLoading((prev) => ({ ...prev, [source]: true }));
    try {
      const result = await api.getSourceData({ source, force, facilityType });
      const entry = result[source];
      if (entry) {
        lazyLoadedAt.current[source] = entry.fetchedAt;
        let mergedDash: Dash | null = null;
        setDash((prev) => {
          if (!prev) return prev;
          if (source === "facilities" && facilityType && entry.data && prev.facilities.data) {
            const incoming = entry.data as NonNullable<Dash["facilities"]["data"]>;
            mergedDash = {
              ...prev,
              facilities: {
                ...entry,
                data: {
                  ...incoming,
                  items: [
                    ...prev.facilities.data.items.filter((i) => i.type !== facilityType),
                    ...incoming.items,
                  ],
                },
              },
            } as Dash;
          } else {
            mergedDash = { ...prev, [source]: entry } as Dash;
          }
          return mergedDash;
        });
        return mergedDash;
      }
      return null;
    } catch {
      toast(
        L(
          "參考清單載入失敗，卡上會顯示重試掣。",
          "Reference list failed to load — a retry button is on the card.",
        ),
      );
      return null;
    } finally {
      setLazyLoading((prev) => ({ ...prev, [source]: false }));
    }
  };
  const ensureLazyLoaded = async (): Promise<Dash | null> => {
    if (!dash) return null;
    let current: Dash = dash;
    // Facilities export uses per-type counts from the summary; only the
    // price-watch and culture lists are needed in full for CSV.
    for (const source of ["pricewatch", "culture", "programmes"] as const) {
      const loaded =
        source === "pricewatch"
          ? (current.pricewatch.data?.products.length ?? 0) > 0
          : source === "culture"
            ? (current.culture.data?.events.length ?? 0) > 0
            : (current.programmes.data?.items.length ?? 0) > 0;
      if (!loaded) {
        const next = await loadLazy(source);
        if (next) current = next;
      }
    }
    return current;
  };
  useEffect(() => {
    if (!dash) return;
    if (dash.prefs.settings.dataSaver && !settings.dataSaver) return;
    if (settings.dataSaver) return;
    for (const source of ["pricewatch", "culture", "programmes"] as const) {
      const fetchedAt = dash[source].fetchedAt;
      if (lazyLoadedAt.current[source] !== fetchedAt && !lazyLoading[source]) {
        void loadLazy(source);
      }
    }
    // Facilities: load the default toilet list first; other types load
    // when their chip / map layer / search asks for them.
    if (
      lazyLoadedAt.current.facilities !== dash.facilities.fetchedAt &&
      !lazyLoading.facilities
    ) {
      void loadLazy("facilities", false, "toilet");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dash?.facilities.fetchedAt, dash?.pricewatch.fetchedAt, dash?.culture.fetchedAt, dash?.programmes.fetchedAt, settings.dataSaver]);

  /** Merge one refreshed source entry into the last-good mirror. */
  const mergeEntry = (source: SourceId, entry: Dash[SourceId]) => {
    setDash((prev) =>
      prev ? mergeDash(prev, { ...prev, [source]: entry } as Dash) : prev,
    );
  };

  /**
   * Refresh the given sources progressively: priority order, pool of
   * 6, each card swaps in as its source returns. A source already in
   * flight is skipped (its result will merge when it lands), so
   * language/font/scenario changes and overlapping passes never
   * restart or blank the load. Failures keep last-good data + badge.
   */
  const runPass = async (
    sources: SourceId[],
    force: boolean,
    onDone?: (failed: SourceId[]) => void,
  ): Promise<void> => {
    const queue = PRIORITY_SOURCES.filter(
      (source) => sources.includes(source) && !inFlightRef.current.has(source),
    );
    if (queue.length === 0) {
      onDone?.([]);
      return;
    }
    for (const source of queue) inFlightRef.current.add(source);
    setPendingSources((prev) => new Set([...prev, ...queue]));
    setProgress((prev) =>
      prev
        ? { done: prev.done, total: prev.total + queue.length }
        : { done: 0, total: queue.length },
    );
    const failed: SourceId[] = [];
    let nextIndex = 0;
    const worker = async (): Promise<void> => {
      while (nextIndex < queue.length) {
        const source = queue[nextIndex] as SourceId;
        nextIndex += 1;
        try {
          const result = await api.refreshSource({
            source,
            force,
            simulateFail: TEST_HOOKS.failSource === source,
            simulateDelayMs:
              TEST_HOOKS.delaySource === source ? TEST_HOOKS.delayMs : 0,
          });
          const entry = result[source];
          if (entry) {
            mergeEntry(source, entry as Dash[SourceId]);
            if (entry.error) failed.push(source);
          } else {
            failed.push(source);
          }
        } catch {
          failed.push(source);
          setDash((prev) =>
            prev
              ? ({
                  ...prev,
                  [source]: {
                    ...prev[source],
                    error: "Couldn't refresh: the data couldn't be fetched.",
                  },
                } as Dash)
              : prev,
          );
        } finally {
          inFlightRef.current.delete(source);
          setPendingSources((prev) => {
            const next = new Set(prev);
            next.delete(source);
            return next;
          });
          setProgress((prev) => {
            if (!prev) return prev;
            const done = prev.done + 1;
            return done >= prev.total ? null : { done, total: prev.total };
          });
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(6, queue.length) }, () => worker()),
    );
    onDone?.(failed);
  };

  /**
   * Open / auto-refresh path: cached snapshots render immediately
   * (labelled with fetched times), then only stale/missing sources
   * refresh progressively in place. Force refreshes every live source
   * (heavy reference lists only when stale, as before v7).
   */
  const loadCachedAndPass = async (
    forceAll: boolean,
    onDone?: (failed: SourceId[]) => void,
  ): Promise<void> => {
    try {
      const cached = await api.getDashboardCached({});
      const { pendingSources: pending, ...dashPart } = cached;
      setLoadError(false);
      setDash((prev) => mergeDash(prev, dashPart as Dash));
      setPendingSources(new Set([...pending, ...inFlightRef.current]));
      if (forceAll) {
        const now = Date.now();
        const lazyStale = LAZY_SOURCE_IDS.filter((source) => {
          const fetchedAt = dashPart[source].fetchedAt;
          return !fetchedAt || now - Date.parse(fetchedAt) > 6 * 3600 * 1000;
        });
        await runPass(
          [
            ...SOURCE_KEYS.filter((source) => !LAZY_SOURCE_IDS.includes(source)),
            ...lazyStale,
          ],
          true,
          onDone,
        );
      } else {
        await runPass(pending, false, onDone);
      }
    } catch {
      if (!dashRef.current) setLoadError(true);
      onDone?.(SOURCE_KEYS);
    }
  };

  // First load: shell + skeletons are already on screen; cached data
  // and then each source fill in progressively.
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void loadCachedAndPass(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-refresh about every 5 minutes while open and visible, same
  // progressive path (stale sources only, swapped in per source).
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void loadCachedAndPass(false);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const manualRefresh = () => {
    if (refreshing) {
      toast(L("更新緊，請稍等…", "Already refreshing — please wait…"));
      return;
    }
    setRefreshing(true);
    toast(L("更新緊全部來源…", "Refreshing all sources…"));
    void loadCachedAndPass(true, (failed) => {
      setRefreshing(false);
      const failedCards = CARD_ORDER.filter((card) =>
        CARD_SOURCES[card].some((source) => failed.includes(source)),
      );
      toast(
        failed.length === 0
          ? L("已更新全部來源", "All sources updated")
          : L(
              `已更新；${failedCards.map((c) => t("zh", c)).join("、")}更新失敗，顯示上次資料`,
              `Updated; ${failedCards.map((c) => t("en", c)).join(", ")} failed — showing last good data`,
            ),
      );
    });
  };

  const retrySource = async (source: SourceId) => {
    setBusySource(source);
    setPendingSources((prev) => new Set([...prev, source]));
    try {
      const result = await api.refreshSource({ source, force: true });
      const entry = result[source];
      if (entry) mergeEntry(source, entry as Dash[SourceId]);
      if (source === "facilities" || source === "pricewatch" || source === "culture") {
        await loadLazy(source, true);
      }
      toast(
        entry?.error
          ? L(
              `「${SOURCE_META[source].name.zh}」仍然失敗，顯示上次成功資料`,
              `${SOURCE_META[source].name.en} still failing — showing last good data`,
            )
          : L(`「${SOURCE_META[source].name.zh}」已更新`, `${SOURCE_META[source].name.en} updated`),
      );
    } catch {
      toast(L("重試失敗，請檢查網絡。", "Retry failed — check your connection."));
    } finally {
      setBusySource(null);
      setPendingSources((prev) => {
        const next = new Set(prev);
        next.delete(source);
        return next;
      });
    }
  };

  const faultInject = async (source: SourceId) => {
    setBusySource(source);
    setPendingSources((prev) => new Set([...prev, source]));
    try {
      const result = await api.refreshSource({ source, simulateFail: true });
      const entry = result[source];
      if (entry) mergeEntry(source, entry as Dash[SourceId]);
      const current = dashRef.current;
      const othersOk = current
        ? CARD_ORDER.filter(
            (c) =>
              !CARD_SOURCES[c].includes(source) &&
              CARD_SOURCES[c].every((s) => !current[s].error),
          ).length
        : 0;
      toast(
        L(
          `已模擬「${SOURCE_META[source].name.zh}」失敗：該卡顯示上次資料加警告，其餘 ${othersOk} 張卡正常。㩒「更新」恢復。`,
          `Simulated ${SOURCE_META[source].name.en} failure: its card shows last good data with a badge; ${othersOk} other cards fine. Press Refresh to restore.`,
        ),
      );
    } catch {
      toast(L("模擬失敗測試未能執行。", "Fault-injection test could not run."));
    } finally {
      setBusySource(null);
      setPendingSources((prev) => {
        const next = new Set(prev);
        next.delete(source);
        return next;
      });
    }
  };

  const changeLang = (next: Lang) => {
    setLang(next);
    lsSet("lang", next);
    savePrefs.mutate({ lang: next });
    toast(next === "zh" ? "已切換至中文" : "Switched to English");
  };
  const changeFont = (next: FontSize) => {
    setFontSize(next);
    lsSet("font", next);
    savePrefs.mutate({ fontSize: next });
    toast(
      next === "s"
        ? L("字體：小", "Font size: Small")
        : next === "l"
          ? L("字體：大", "Font size: Large")
          : L("字體：中", "Font size: Medium"),
    );
  };
  const changeFavourites = (next: Favourites) => {
    setFavourites(next);
    savePrefs.mutate({ favourites: next });
  };
  const changeSettings = (next: Settings) => {
    setSettings(next);
    savePrefs.mutate({ settings: next });
  };

  const activeDistrict = districtByCode(settings.activeDistrict);
  const point = gpsPoint ?? (activeDistrict ? { lat: activeDistrict.lat, lng: activeDistrict.lng } : null);
  const pointLabel = gpsPoint
    ? L("你位置", "your location")
    : activeDistrict
      ? bi(lang, activeDistrict.name)
      : "";

  const summary = useMemo(() => {
    if (!dash) return [];
    const lines = buildSummary(
      dash,
      point,
      activeDistrict?.keywords ?? [],
      activeDistrict ? activeDistrict.name : gpsPoint ? { zh: "你位置", en: "your location" } : null,
    );
    const order = SCENARIO_ORDER[settings.scenario];
    return [...lines].sort((a, b) => order.indexOf(a.card) - order.indexOf(b.card));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dash, settings.scenario, settings.activeDistrict, gpsPoint]);

  const alerts = useMemo(
    () => (dash ? buildAlerts(dash, settings, favourites, point) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dash, settings, favourites, gpsPoint],
  );

  const lastFetched = useMemo(() => {
    if (!dash) return null;
    const times = CARD_ORDER.flatMap((c) =>
      CARD_SOURCES[c].map((s) => dash[s].fetchedAt),
    ).filter(Boolean) as string[];
    return times.length ? times.sort().at(-1) ?? null : null;
  }, [dash]);

  const orderedCards = useMemo(() => {
    const base =
      settings.scenario === "all"
        ? [
            ...settings.cardOrder.filter((c): c is CardId => CARD_ORDER.includes(c as CardId)),
            ...CARD_ORDER.filter((c) => !settings.cardOrder.includes(c)),
          ]
        : SCENARIO_ORDER[settings.scenario];
    const visible = base.filter((c) => !settings.hiddenCards.includes(c));
    const pinned = favourites.pinnedCards.filter((c): c is CardId =>
      visible.includes(c as CardId),
    );
    return [...pinned, ...visible.filter((c) => !pinned.includes(c))];
  }, [settings.scenario, settings.cardOrder, settings.hiddenCards, favourites.pinnedCards]);

  const scrollToCard = (card: CardId) => {
    if (settings.hiddenCards.includes(card)) {
      changeSettings({
        ...settings,
        hiddenCards: settings.hiddenCards.filter((c) => c !== card),
      });
      toast(
        L(
          `「${t("zh", card)}」本身隱藏咗，已自動開返並跳過去。`,
          `${t("en", card)} was hidden — unhidden automatically and jumping there.`,
        ),
      );
      window.setTimeout(() => {
        document
          .getElementById(`card-${card}`)
          ?.scrollIntoView({ behavior: settings.reduceMotion ? "auto" : "smooth", block: "start" });
      }, 120);
      return;
    }
    const el = document.getElementById(`card-${card}`);
    if (!el) {
      toast(
        L(
          `「${t("zh", card)}」而家未顯示到，請稍後再試。`,
          `${t("en", card)} is not on screen right now — please try again shortly.`,
        ),
      );
      return;
    }
    el.scrollIntoView({
      behavior: settings.reduceMotion ? "auto" : "smooth",
      block: "start",
    });
    toast(L(`跳到「${t("zh", card)}」`, `Jumped to ${t("en", card)}`));
  };

  const shareSummary = async () => {
    if (!dash) return;
    const text = buildShareText(dash, summary);
    if (navigator.share) {
      try {
        await navigator.share({ title: t(lang, "appTitle"), text });
        toast(L("已開啟分享", "Share sheet opened"));
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") {
          toast(L("已取消分享", "Share cancelled"));
          return;
        }
      }
    }
    await copySummary(text);
  };

  const copySummary = async (preset?: string) => {
    if (!dash && !preset) return;
    const text = preset ?? buildShareText(dash as Dash, summary);
    try {
      await navigator.clipboard.writeText(text);
      toast(L("摘要已複製（中英對照）", "Summary copied (Chinese + English)"));
    } catch {
      setCopyText(text);
      toast(L("自動複製唔到，請長按下面文字手動複製。", "Copy was blocked — long-press the text below to copy manually."));
    }
  };

  const shareImage = async () => {
    if (!dash || sharingImage) return;
    setSharingImage(true);
    toast(L("生成分享圖片中…", "Generating share image…"));
    try {
      const blob = await generateShareImage(
        "全港即時生活儀表板",
        `Hong Kong Live Dashboard · ${VERSION} · ${fmtTime(new Date().toISOString(), lang)} HKT`,
        summary.map((l) => ({ zh: l.zh, en: l.en })),
        "數據來源 DATA.GOV.HK／各部門開放數據。Data: DATA.GOV.HK / department open data. GitHub 版 GitHub version.",
      );
      if (!blob) {
        toast(L("圖片生成失敗，已改為複製文字摘要。", "Image generation failed — copied the text summary instead."));
        await copySummary();
        return;
      }
      const file = new File([blob], "hk-live-dashboard.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ title: t(lang, "appTitle"), files: [file] });
          toast(L("已開啟圖片分享", "Image share sheet opened"));
          return;
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") {
            toast(L("已取消分享", "Share cancelled"));
            return;
          }
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "hk-live-dashboard.png";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(L("分享圖片已下載（PNG，中英對照）", "Share image downloaded (PNG, bilingual)"));
    } catch {
      toast(L("圖片分享失敗，已改為複製文字摘要。", "Image sharing failed — copied the text summary instead."));
      await copySummary();
    } finally {
      setSharingImage(false);
    }
  };

  const copyTextGeneric = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(L("已複製（中英對照）", "Copied (Chinese + English)"));
    } catch {
      setCopyText(text);
      toast(L("自動複製唔到，請長按下面文字手動複製。", "Copy was blocked — long-press the text below to copy manually."));
    }
  };

  const shareLinesImage = async (lines: { zh: string; en: string }[]) => {
    if (sharingImage) return;
    setSharingImage(true);
    toast(L("生成分享圖片中…", "Generating share image…"));
    try {
      const blob = await generateShareImage(
        "今晚／聽日簡報",
        `Tonight / tomorrow briefing · ${VERSION} · ${fmtTime(new Date().toISOString(), lang)} HKT`,
        lines,
        "數據來源 DATA.GOV.HK／各部門開放數據。Data: DATA.GOV.HK / department open data. GitHub 版 GitHub version.",
      );
      if (!blob) {
        toast(L("圖片生成失敗，請用複製簡報。", "Image generation failed — please copy the briefing instead."));
        return;
      }
      const file = new File([blob], "hk-briefing.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ title: t(lang, "briefing"), files: [file] });
          toast(L("已開啟圖片分享", "Image share sheet opened"));
          return;
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") {
            toast(L("已取消分享", "Share cancelled"));
            return;
          }
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "hk-briefing.png";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(L("簡報圖片已下載（PNG，中英對照）", "Briefing image downloaded (PNG, bilingual)"));
    } catch {
      toast(L("圖片分享失敗，請用複製簡報。", "Image sharing failed — please copy the briefing instead."));
    } finally {
      setSharingImage(false);
    }
  };

  const shareOrDownload = async (
    blob: Blob,
    filename: string,
    labelZh: string,
    labelEn: string,
  ): Promise<boolean> => {
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ title: lang === "zh" ? labelZh : labelEn, files: [file] });
        toast(L(`已開啟${labelZh}分享`, `${labelEn} share sheet opened`));
        return true;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") {
          toast(L("已取消分享", "Share cancelled"));
          return true;
        }
      }
    }
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(L(`${labelZh}已下載（${filename}）`, `${labelEn} downloaded (${filename})`));
      return true;
    } catch {
      return false;
    }
  };

  const exportCsv = async () => {
    if (!dash) return;
    toast(L("生成 CSV 中…", "Generating CSV…"));
    try {
      const full = (await ensureLazyLoaded()) ?? dash;
      const csv = buildCsv(full, lang, summary, point);
      const ok = await shareOrDownload(
        new Blob([csv], { type: "text/csv;charset=utf-8" }),
        "hk-live-dashboard.csv",
        "CSV 匯出",
        "CSV export",
      );
      if (!ok) {
        setCopyText(csv);
        toast(L("下載／分享唔到，已彈出 CSV 文字俾你手動複製。", "Download/share unavailable — CSV text shown for manual copy."));
      }
    } catch {
      toast(L("CSV 生成失敗，請再試一次。", "CSV generation failed — please try again."));
    }
  };

  const exportPdf = async () => {
    if (!dash) return;
    toast(L("生成 PDF 中…", "Generating PDF…"));
    try {
      const full = (await ensureLazyLoaded()) ?? dash;
      const blob = await buildPdf(full, lang, summary, point);
      if (!blob) {
        toast(L("PDF 生成失敗，改用 CSV 匯出。", "PDF generation failed — exporting CSV instead."));
        await exportCsv();
        return;
      }
      const ok = await shareOrDownload(blob, "hk-live-dashboard.pdf", "PDF 匯出", "PDF export");
      if (!ok) {
        toast(L("PDF 下載／分享唔到，改用 CSV 匯出。", "PDF download/share unavailable — exporting CSV instead."));
        await exportCsv();
      }
    } catch {
      toast(L("PDF 生成失敗，改用 CSV 匯出。", "PDF generation failed — exporting CSV instead."));
      await exportCsv();
    }
  };

  const cycleTheme = () => {
    const next =
      settings.theme === "system" ? "light" : settings.theme === "light" ? "dark" : "system";
    changeSettings({ ...settings, theme: next });
    toast(
      next === "system"
        ? L("主題：跟系統（已記住）", "Theme: follow system (remembered)")
        : next === "light"
          ? L("主題：淺色（已記住）", "Theme: light (remembered)")
          : L("主題：深色（已記住）", "Theme: dark (remembered)"),
    );
  };

  const trendPoints = (metric: string) =>
    (dash?.trends ?? []).map((p) => ({
      recordedAt: p.recordedAt,
      value: p.metrics[metric] ?? null,
    }));

  const trendBlock = (
    metric: string,
    labelZh: string,
    labelEn: string,
    unit: string,
    invert = false,
  ): ReactNode => (
    <div className="mt-4 border-t border-[var(--border)] pt-3">
      <h3 className="mb-1 text-sm font-semibold">
        {L(`趨勢：${labelZh}（每 15 分鐘記錄）`, `Trend: ${labelEn} (recorded every 15 min)`)}
      </h3>
      <Sparkline points={trendPoints(metric)} lang={lang} unit={unit} invert={invert} />
    </div>
  );

  const lazyPlaceholder = (
    source: "facilities" | "pricewatch" | "culture",
    labelZh: string,
    labelEn: string,
  ): ReactNode => (
    <div className="py-4 text-center">
      <p className="text-[var(--dim)]" role="status">
        {lazyLoading[source]
          ? L(`載入${labelZh}清單中…`, `Loading ${labelEn} list…`)
          : settings.dataSaver
            ? L(`慳數據模式：${labelZh}清單未自動載入。`, `Data saver: ${labelEn} list not auto-loaded.`)
            : L(`${labelZh}清單載入中…`, `${labelEn} list loading…`)}
      </p>
      <button
        type="button"
        disabled={Boolean(lazyLoading[source])}
        onClick={() => {
          toast(L(`載入${labelZh}清單中…`, `Loading ${labelEn} list…`));
          void loadLazy(source, true, source === "facilities" ? "toilet" : undefined);
        }}
        className="mt-3 rounded-full px-5 py-2 font-bold disabled:opacity-60"
        style={{ background: "var(--accent)", color: "var(--on-accent)" }}
      >
        {L(`載入${labelZh}清單`, `Load ${labelEn} list`)}
      </button>
    </div>
  );

  const cardBody = (card: CardId): ReactNode => {
    if (!dash) return null;
    const common = { lang, favourites, onFavourites: changeFavourites, toast };
    switch (card) {
      case "weather":
        return dash.weather.data ? <WeatherCard lang={lang} data={dash.weather.data} wind={dash.wind.data} /> : null;
      case "rain":
        return dash.rain.data ? (
          <RainCard lang={lang} data={dash.rain.data} point={point} pointLabel={pointLabel} />
        ) : null;
      case "aqhi":
        return dash.aqhi.data ? (
          <>
            <AqhiCard lang={lang} data={dash.aqhi.data} pollutants={dash.pollutants.data} />
            {trendBlock("aqhiMax", "全港最高 AQHI", "territory-highest AQHI", "")}
          </>
        ) : null;
      case "ae":
        return dash.ae.data ? (
          <>
            <AeCard {...common} data={dash.ae.data} places={dash.places.data?.hospitals ?? null} />
            {trendBlock("aeShortestMin", "急症室最短第4/5類半數等候", "shortest A&E Cat 4/5 median wait", L(" 分鐘", " min"))}
          </>
        ) : null;
      case "boundary":
        return dash.boundary.data ? (
          <>
            <BoundaryCard
              {...common}
              data={dash.boundary.data}
              places={dash.places.data?.controlPoints ?? null}
            />
            {trendBlock("boundaryMaxResident", "口岸居民通道最差級別（0正常／1繁忙／2非常繁忙）", "worst resident channel band (0 normal / 1 busy / 2 very busy)", "")}
          </>
        ) : null;
      case "parking":
        return dash.parking.data ? (
          <>
            <ParkingCard
              {...common}
              data={dash.parking.data}
              street={dash.street.data}
              point={point}
              districtPresetZh={activeDistrict?.name.zh ?? ""}
            />
            {trendBlock("favParkingVacancy", "收藏停車場總空位", "total favourite parking vacancies", L(" 個", ""), true)}
          </>
        ) : null;
      case "traffic":
        return dash.traffic.data || dash.roadworks.data ? (
          <TrafficCard lang={lang} data={dash.traffic.data ?? { messages: [] }} roadworks={dash.roadworks.data} point={point} />
        ) : null;
      case "driving":
        return dash.journey.data || dash.cctv.data || dash.tdas.data ? (
          <DrivingCard
            {...common}
            journey={dash.journey.data}
            cctv={dash.cctv.data}
            tdas={dash.tdas.data}
            dataSaver={settings.dataSaver}
            point={point}
          />
        ) : null;
      case "water":
        return dash.water.data ? (
          <WaterCard lang={lang} data={dash.water.data} activeDistrictKeywords={activeDistrict?.keywords ?? []} />
        ) : null;
      case "outdoors":
        return dash.outdoors.data ? (
          <OutdoorsCard lang={lang} data={dash.outdoors.data} weather={dash.weather.data} wind={dash.wind.data} />
        ) : null;
      case "food":
        return dash.food.data ? (
          <FoodCard
            lang={lang}
            data={dash.food.data}
            lastSeenAt={settings.lastFoodSeenAt}
            onMarkSeen={() =>
              changeSettings({ ...settings, lastFoodSeenAt: new Date().toISOString() })
            }
            toast={toast}
          />
        ) : null;
      case "ev":
        return dash.ev.data || dash.clpev.data ? (
          <>
            {dash.ev.data ? <EvCard lang={lang} data={dash.ev.data} point={point} /> : null}
            <ClpEvSection
              lang={lang}
              data={dash.clpev.data}
              error={dash.clpev.error}
              point={point}
            />
          </>
        ) : null;
      case "beach":
        return dash.beach.data ? <BeachCard lang={lang} data={dash.beach.data} /> : null;
      case "health":
        return dash.health.data || dash.healthx.data ? (
          <>
            {dash.health.data ? <HealthCard lang={lang} data={dash.health.data} /> : null}
            <HealthXSection lang={lang} data={dash.healthx.data} />
          </>
        ) : null;
      case "holidays":
        return dash.holidays.data ? <HolidaysCard lang={lang} data={dash.holidays.data} /> : null;
      case "scores":
        return (
          <ScoresCard lang={lang} dash={dash} point={point} pointLabel={pointLabel} toast={toast} />
        );
      case "departure":
        return (
          <DepartureCard
            lang={lang}
            dash={dash}
            settings={settings}
            favourites={favourites}
            toast={toast}
          />
        );
      case "facilities":
        return dash.facilities.data && dash.facilities.data.items.length > 0 ? (
          <FacilitiesCard
            lang={lang}
            data={dash.facilities.data}
            point={point}
            pointLabel={pointLabel}
            onLoadType={(type) => void loadLazy("facilities", false, type)}
            onOpenMap={() => {
              setPanel("map");
              toast(L("已開啟地圖，喺圖層揀設施類別", "Map opened — pick a facility layer"));
            }}
            toast={toast}
          />
        ) : dash.facilities.data ? (
          lazyPlaceholder("facilities", "設施", "facilities")
        ) : null;
      case "ferry":
        return dash.ferry.data || dash.crossferry.data ? (
          <FerryCard
            lang={lang}
            ferry={dash.ferry.data}
            cross={dash.crossferry.data}
            favourites={favourites}
            onFavourites={changeFavourites}
            toast={toast}
          />
        ) : null;
      case "prices":
        return dash.fuel.data || dash.pricewatch.data ? (
          <>
            <PricesCard
              lang={lang}
              fuel={dash.fuel.data}
              priceWatch={
                dash.pricewatch.data && dash.pricewatch.data.products.length > 0
                  ? dash.pricewatch.data
                  : null
              }
              scenario={settings.scenario}
              toast={toast}
            />
            {dash.pricewatch.data && dash.pricewatch.data.products.length === 0
              ? lazyPlaceholder("pricewatch", "格價", "price-watch")
              : null}
          </>
        ) : null;
      case "briefing":
        return (
          <BriefingCard
            lang={lang}
            dash={dash}
            favourites={favourites}
            onCopyText={(text) => void copyTextGeneric(text)}
            onShareLines={(lines) => void shareLinesImage(lines)}
            toast={toast}
          />
        );
      case "compare":
        return <CompareCard lang={lang} dash={dash} settings={settings} toast={toast} />;
      case "trends":
        return <TrendsCard lang={lang} dash={dash} />;
      case "culture":
        return dash.culture.data || dash.urbtix.data || dash.library.data || dash.programmes.data ? (
          <>
            {dash.culture.data && dash.culture.data.events.length > 0 ? (
              <CultureCard lang={lang} data={dash.culture.data} toast={toast} />
            ) : dash.culture.data ? (
              lazyPlaceholder("culture", "文化節目", "cultural programmes")
            ) : null}
            <UrbtixSection lang={lang} data={dash.urbtix.data} toast={toast} />
            <ProgrammesSection
              lang={lang}
              data={dash.programmes.data}
              toast={toast}
              loading={Boolean(lazyLoading.programmes)}
              onLoad={() => void loadLazy("programmes", true)}
            />
            <LibrarySection lang={lang} data={dash.library.data} />
          </>
        ) : null;
      case "fx":
        return dash.fx.data || dash.property.data || dash.stats.data ? (
          <>
            {dash.fx.data ? (
              <FxCard lang={lang} data={dash.fx.data} hibor={dash.hibor.data} toast={toast} />
            ) : null}
            <HkmaXSection lang={lang} data={dash.hkmax.data} />
            <PropertySection lang={lang} data={dash.property.data} />
            <StatsSection lang={lang} data={dash.stats.data} />
          </>
        ) : null;
      case "press":
        return dash.press.data ? <PressCard lang={lang} data={dash.press.data} /> : null;
      case "jobs":
        return dash.vacancies.data ? (
          <JobsCard lang={lang} data={dash.vacancies.data} toast={toast} />
        ) : null;
    }
  };

  const compact = settings.density === "compact";
  const updating = refreshing || progress != null || busySource != null || !dash;

  const panelTitle =
    panel === "help"
      ? `${t(lang, "help")} · ${VERSION}`
      : panel === "map"
        ? t(lang, "map")
        : panel === "customise"
          ? t(lang, "customise")
          : panel === "health"
            ? t(lang, "dataHealth")
            : panel === "search"
              ? L("全域搜尋", "Global search")
              : "";

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* GitHub port: no SDK SafeAreaTopScrim — the sticky header
          carries pt-safe (env(safe-area-inset-top)) and index.html
          uses viewport-fit=cover, so content clears the status bar. */}
      {/* Compact single-row sticky header (v2026.12.31-3): refresh,
          version, last-updated time, font size, language, Help. Solid
          background (no backdrop-blur: expensive iOS repaint that
          blanked the page during updates). Secondary actions live in
          the chip row below, which scrolls away. */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)] pt-safe">
        <div
          className="mx-auto flex max-w-5xl flex-nowrap items-center gap-x-1 gap-y-1 px-2 py-1.5"
          style={{ fontSize: 14 }}
        >
          <button
            type="button"
            onClick={manualRefresh}
            disabled={refreshing}
            aria-label={refreshing ? t(lang, "refreshing") : t(lang, "refresh")}
            className="flex shrink-0 items-center rounded-full px-2.5 py-1 text-base font-bold disabled:opacity-70"
            style={{ background: "var(--accent)", color: "var(--on-accent)" }}
          >
            <span aria-hidden className={updating ? "inline-block animate-spin" : "inline-block"}>
              ↻
            </span>
          </button>
          <span
            className="shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums"
            style={{ background: "var(--mist)", color: "var(--text)" }}
            aria-label={`${t(lang, "prototype")} ${VERSION}`}
          >
            {VERSION}
          </span>
          <span
            className="shrink-0 text-xs tabular-nums text-[var(--dim)]"
            aria-label={`${t(lang, "lastRefreshed")} ${fmtTime(lastFetched, lang)}`}
          >
            {updating ? (
              <span role="status" className="font-semibold text-[var(--accent)]">
                {t(lang, "updating")}…
              </span>
            ) : (
              lastFetched
                ? new Intl.DateTimeFormat(lang === "zh" ? "zh-HK" : "en-GB", {
                    timeZone: "Asia/Hong_Kong",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                  }).format(new Date(lastFetched))
                : "—"
            )}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <div
              className="flex overflow-hidden rounded-full border border-[var(--border)]"
              role="group"
              aria-label={L("字體大小", "Font size")}
            >
              {(["s", "m", "l"] as FontSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={fontSize === size}
                  aria-label={
                    size === "s"
                      ? L("小字體", "Small font")
                      : size === "l"
                        ? L("大字體", "Large font")
                        : L("中字體", "Medium font")
                  }
                  onClick={() => changeFont(size)}
                  className="px-2 py-1 font-semibold"
                  style={
                    fontSize === size
                      ? { background: "var(--accent)", color: "var(--on-accent)" }
                      : { background: "var(--surface)", color: "var(--text)" }
                  }
                >
                  {lang === "zh"
                    ? size === "s"
                      ? "小"
                      : size === "l"
                        ? "大"
                        : "中"
                    : size.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => changeLang(lang === "zh" ? "en" : "zh")}
              aria-label={lang === "zh" ? "Switch to English" : "切換至中文"}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold"
            >
              {lang === "zh" ? "EN" : "中文"}
            </button>
            <button
              type="button"
              onClick={() => {
                setPanel("help");
                toast(L("已開啟使用說明", "Help opened"));
              }}
              aria-label={t(lang, "help")}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold"
            >
              {lang === "zh" ? "說明" : "Help"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-3 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-4">
        {/* Secondary actions: one horizontally scrollable chip row that
            scrolls away, instead of a tall sticky header. */}
        <nav
          className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 pt-2 sm:-mx-4 sm:px-4"
          aria-label={L("更多功能", "More features")}
          style={{ fontSize: 14, scrollbarWidth: "none" }}
        >
          <button
            type="button"
            onClick={() => void shareSummary()}
            disabled={!dash}
            className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold disabled:opacity-60"
          >
            {t(lang, "share")}
          </button>
          <button
            type="button"
            onClick={() => void copySummary()}
            disabled={!dash}
            className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold disabled:opacity-60"
          >
            {t(lang, "copy")}
          </button>
          <button
            type="button"
            onClick={() => void shareImage()}
            disabled={!dash || sharingImage}
            className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold disabled:opacity-60"
          >
            {sharingImage ? L("生成圖片中…", "Making image…") : L("分享圖片", "Share image")}
          </button>
          <button
            type="button"
            onClick={() => {
              setPanel("search");
              toast(L("已開啟全域搜尋", "Global search opened"));
              for (const type of ["toilet", "water", "library", "sports", "clinic", "recycling", "postbox", "aed", "restaurant", "pharmacy", "school"]) {
                void loadLazy("facilities", false, type);
              }
              void loadLazy("culture");
            }}
            disabled={!dash}
            className="shrink-0 rounded-full px-3.5 py-1.5 font-semibold disabled:opacity-60"
            style={{ background: "var(--accent)", color: "var(--on-accent)" }}
          >
            🔎 {L("全域搜尋", "Search all")}
          </button>
          <VoiceButton
            lang={lang}
            text={summary.map((line) => (lang === "zh" ? line.zh : line.en)).join("。")}
            toast={toast}
          />
          <button
            type="button"
            onClick={() => scrollToCard("briefing")}
            disabled={!dash}
            className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold disabled:opacity-60"
          >
            🌙 {L("今晚／聽日簡報", "Tonight / tomorrow")}
          </button>
          <button
            type="button"
            onClick={() => void exportCsv()}
            disabled={!dash}
            className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold disabled:opacity-60"
          >
            {L("匯出 CSV", "Export CSV")}
          </button>
          <button
            type="button"
            onClick={() => void exportPdf()}
            disabled={!dash}
            className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold disabled:opacity-60"
          >
            {L("匯出 PDF", "Export PDF")}
          </button>
          <button
            type="button"
            disabled={!dash}
            onClick={cycleTheme}
            aria-label={L("切換主題（跟系統／淺色／深色）", "Switch theme (system / light / dark)")}
            className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-semibold"
          >
            {settings.theme === "dark"
              ? L("🌙 深色", "🌙 Dark")
              : settings.theme === "light"
                ? L("☀️ 淺色", "☀️ Light")
                : L("◐ 跟系統", "◐ System")}
          </button>
          {(
            [
              ["map", t(lang, "map")],
              ["customise", t(lang, "customise")],
              ["health", t(lang, "dataHealth")],
            ] as ["map" | "customise" | "health", string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              disabled={id === "customise" && !dash}
              onClick={() => {
                setPanel(id);
                toast(L(`已開啟「${label}」`, `${label} opened`));
                if (id === "map") void loadLazy("facilities", false, "toilet");
              }}
              className="shrink-0 rounded-full px-3.5 py-1.5 font-semibold"
              style={{ background: "var(--mist)", color: "var(--text)" }}
            >
              {label}
            </button>
          ))}
          {settings.hiddenCards.length > 0 && (
            <span className="shrink-0 self-center text-xs text-[var(--dim)]">
              {L(
                `已隱藏 ${settings.hiddenCards.length} 張卡（自訂主頁可開返）`,
                `${settings.hiddenCards.length} card(s) hidden (re-enable in Customise home)`,
              )}
            </span>
          )}
        </nav>
        {loadError && !dash && (
          <div className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-4 py-4 text-center">
            <p className="text-[var(--dim)]">{t(lang, "loadFailed")}</p>
            <button
              type="button"
              onClick={() => {
                toast(L("重新載入中…", "Reloading…"));
                setLoadError(false);
                void loadCachedAndPass(false);
              }}
              className="mt-3 rounded-full px-5 py-2 font-bold"
              style={{ background: "var(--accent)", color: "var(--on-accent)" }}
            >
              {t(lang, "retry")}
            </button>
          </div>
        )}

        {/* Shell renders immediately (v2026.12.31-7): summary, district
            and card skeletons first, then cached data, then each source
            fills in as it returns. No full-page spinner or blank. */}
        <>
            <section
              aria-label={t(lang, "headOut")}
              className="mt-2 rounded-3xl px-4 py-3"
              style={{ background: "var(--accent)", color: "var(--on-accent)" }}
            >
              <h1 className="text-lg font-bold leading-tight">{t(lang, "headOut")}</h1>
              <div
                className="-mx-4 mt-2 flex gap-1 overflow-x-auto px-4 pb-0.5"
                role="group"
                aria-label={L("情境模式", "Scenario mode")}
              >
                {SCENARIOS.map((s) => {
                  const on = settings.scenario === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={!dash}
                      aria-pressed={on}
                      onClick={() => {
                        changeSettings({ ...settings, scenario: s.id });
                        toast(
                          L(
                            `情境模式：${s.zh}，卡片同摘要已重新排序`,
                            `Scenario: ${s.en} — cards and summary reordered`,
                          ),
                        );
                      }}
                      className="shrink-0 rounded-full px-3 py-1 text-sm font-semibold disabled:opacity-60"
                      style={
                        on
                          ? { background: "#ffffff", color: "var(--accent)" }
                          : { background: "rgba(255,255,255,0.18)", color: "var(--on-accent)" }
                      }
                    >
                      {on ? "✓ " : ""}{lang === "zh" ? s.zh : s.en}
                    </button>
                  );
                })}
              </div>
              {(progress != null || !dash) && (
                <div className="mt-2" role="status" aria-live="polite">
                  <p className="text-sm font-semibold">
                    {progress
                      ? L(
                          `已載入 ${progress.done}/${progress.total} 個來源，其餘一路載入一路顯示`,
                          `${progress.done} of ${progress.total} sources loaded — the rest appear as they arrive`,
                        )
                      : L("載入數據中…", "Loading data…")}
                  </p>
                  <div
                    aria-hidden
                    className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/25"
                  >
                    <div
                      className="h-full rounded-full bg-white transition-[width] duration-300"
                      style={{
                        width: progress
                          ? `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`
                          : "8%",
                      }}
                    />
                  </div>
                </div>
              )}
              {dash && progress != null && SUMMARY_SOURCES.some((source) => pendingSources.has(source)) && (
                <p className="mt-1.5 text-xs opacity-90" role="status">
                  {L(
                    `部分來源仍在載入（${SUMMARY_SOURCES.filter((source) => pendingSources.has(source)).map((source) => SOURCE_META[source].name.zh).join("、")}），摘要會逐步更新；未載入嘅部分唔會當作正常。`,
                    `Some sources are still loading (${SUMMARY_SOURCES.filter((source) => pendingSources.has(source)).map((source) => SOURCE_META[source].name.en).join(", ")}); the summary updates as they arrive and unloaded parts are never treated as normal.`,
                  )}
                </p>
              )}
              {alerts.length > 0 && (
                <ul className="mt-2 space-y-1" aria-label={t(lang, "alerts")}>
                  {alerts.map((alert, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => scrollToCard(alert.card)}
                        className="w-full rounded-xl px-3 py-2 text-left font-semibold leading-relaxed"
                        style={{ background: "#ffc65c", color: "#231a05" }}
                      >
                        {lang === "zh" ? alert.zh : alert.en}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {summary.length === 0 && (progress != null || !dash) && (
                <div aria-hidden className="mt-2 space-y-2 py-1">
                  <div className="h-4 w-4/5 animate-pulse rounded-full bg-white/30" />
                  <div className="h-4 w-3/5 animate-pulse rounded-full bg-white/30" />
                  <div className="h-4 w-2/3 animate-pulse rounded-full bg-white/30" />
                </div>
              )}
              <ul className="mt-2 space-y-0.5">
                {summary.map((line, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => scrollToCard(line.card)}
                      aria-label={`${lang === "zh" ? line.zh : line.en} — ${L("睇詳情", "see details")}`}
                      className="flex w-full items-start gap-2 rounded-xl px-1.5 py-1 text-left leading-snug hover:bg-white/10"
                    >
                      <span
                        aria-hidden
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                        style={{
                          background:
                            line.tone === "alert"
                              ? "#ff7a66"
                              : line.tone === "warn"
                                ? "#ffc65c"
                                : line.tone === "ok"
                                  ? "#7fe0a8"
                                  : "#cfe3de",
                          color: "#10222a",
                        }}
                      >
                        {line.tone === "alert" ? "!" : line.tone === "warn" ? "!" : line.tone === "ok" ? "✓" : "i"}
                      </span>
                      <span className="flex-1">{lang === "zh" ? line.zh : line.en}</span>
                      <span aria-hidden className="opacity-70">›</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs opacity-80">
                {L(
                  "㩒每句睇來源同更新時間；開啟時逐個來源一路載入一路顯示，約每 5 分鐘自動更新，更新時唔會清空畫面。",
                  "Tap a line for its source and update time; sources load and display one by one on open, auto-refresh about every 5 minutes, and never clear the screen.",
                )}
              </p>
            </section>

            <section
              aria-label={t(lang, "myDistrict")}
              className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
            >
              <h2 className="mb-1.5 text-base font-bold">{t(lang, "myDistrict")}</h2>
              {!dash ? (
                <p className="py-2 text-[var(--dim)]" role="status">
                  {L("載入中…", "Loading…")}
                </p>
              ) : (
              <MyDistrictPanel
                lang={lang}
                dash={dash}
                settings={settings}
                onSettings={changeSettings}
                gpsPoint={gpsPoint}
                onGps={setGpsPoint}
                toast={toast}
                scrollToCard={scrollToCard}
              />
              )}
            </section>


            <div className={`mt-3 grid grid-cols-1 lg:grid-cols-2 ${compact ? "gap-3" : "gap-4"}`}>
              {orderedCards.map((card) => {
                const sources = CARD_SOURCES[card];
                const primary = dash ? dash[sources[0] as SourceId] : null;
                const anyError = dash
                  ? sources.some((source) => dash[source].error)
                  : false;
                const pinned = favourites.pinnedCards.includes(card);
                // Per-source staleness (v2026.12.31-5): each source is
                // judged against its own update frequency, so slow
                // sources fetched an hour ago are not flagged.
                const stale = dash
                  ? mostStaleSource(
                      sources.map((source) => ({
                        source,
                        // Archive-route data is judged by its snapshot
                        // age, not when the browser fetched the file.
                        fetchedAt:
                          dash[source].route === "archive" ||
                            dash[source].route === "snapshot"
                            ? (dash[source].archiveTime ?? dash[source].fetchedAt)
                            : dash[source].fetchedAt,
                      })),
                    )
                  : null;
                const body = dash ? cardBody(card) : null;
                // Progressive display (v2026.12.31-7): skeleton while
                // this card has no data yet and its source is still
                // loading; once any of its data is in, the real body
                // shows with an Updating badge for the rest.
                const cardPending = sources.some((source) =>
                  pendingSources.has(source),
                );
                const hasAnyData = dash
                  ? sources.some((source) => dash[source].data != null)
                  : false;
                const showSkeleton =
                  !dash || (cardPending && (!body || !hasAnyData));
                return (
                  <section
                    key={card}
                    id={`card-${card}`}
                    aria-label={t(lang, card)}
                    className={`scroll-mt-20 rounded-3xl border border-[var(--border)] bg-[var(--surface)] ${compact ? "px-4 py-3" : "px-5 py-4"}`}
                  >
                    {/* Card header (v2026.12.31-5): line 1 = title + retry,
                        so badges never squeeze or wrap the title; line 2 =
                        pin + status badges （更新中／資料可能已過時／更新失敗）,
                        left-aligned, wrapping only if truly needed. */}
                    <div className="mb-3">
                      <div className="flex items-center gap-2">
                        <h2 className="min-w-0 flex-1 break-words text-xl font-bold">
                          {t(lang, card)}
                        </h2>
                        <button
                          type="button"
                          disabled={busySource != null}
                          onClick={() => {
                            toast(L(`重試「${t("zh", card)}」中…`, `Retrying ${t("en", card)}…`));
                            void retrySource(sources[0] as SourceId);
                          }}
                          aria-label={`${t(lang, "retryCard")}: ${t(lang, card)}`}
                          className="shrink-0 whitespace-nowrap rounded-full border border-[var(--border)] px-3 py-1.5 text-sm font-semibold disabled:opacity-60"
                        >
                          ↻ {L("重試", "Retry")}
                        </button>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!dash}
                        aria-pressed={pinned}
                        aria-label={`${pinned ? t(lang, "unpin") : t(lang, "pin")} ${t(lang, card)}`}
                        onClick={() => {
                          changeFavourites({
                            ...favourites,
                            pinnedCards: toggleInList(favourites.pinnedCards, card),
                          });
                          toast(
                            pinned
                              ? L(`已取消置頂「${t("zh", card)}」`, `Unpinned ${t("en", card)}`)
                              : L(`已置頂「${t("zh", card)}」去最前`, `Pinned ${t("en", card)} to the top`),
                          );
                        }}
                        className="shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold"
                        style={
                          pinned
                            ? { background: "var(--accent)", color: "var(--on-accent)" }
                            : { background: "var(--mist)", color: "var(--text)" }
                        }
                      >
                        {pinned ? `📌 ${t(lang, "pinned")}` : t(lang, "pin")}
                      </button>
                      {cardPending && (
                        <span
                          className="max-w-full whitespace-normal break-words rounded-full px-2.5 py-0.5 text-xs font-bold"
                          style={{ background: "var(--mist)", color: "var(--accent)" }}
                          role="status"
                        >
                          ↻ {hasAnyData ? t(lang, "updating") : L("載入中", "Loading")}…
                        </span>
                      )}
                      {dash && !showSkeleton && (anyError || stale != null) && (
                        <span
                          className="max-w-full whitespace-normal break-words rounded-full px-2.5 py-0.5 text-xs font-bold"
                          style={{ background: "#e8a13a", color: "#231a05" }}
                          role="status"
                        >
                          ! {anyError ? t(lang, "updateFailedKeep") : `${t(lang, "stale")} · ${ageLabel(stale?.fetchedAt ?? null, lang)}`}
                        </span>
                      )}
                      </div>
                    </div>

                    <CardBoundary
                      lang={lang}
                      resetKey={`${card}-${primary?.fetchedAt ?? ""}-${primary?.error ?? ""}`}
                    >
                    {showSkeleton ? (
                      <CardSkeleton lang={lang} />
                    ) : (
                      body ?? (
                      <div className="py-4 text-center">
                        <p className="text-[var(--dim)]">
                          {t(lang, "noData")}
                          {primary?.error ? `（${errorText(lang, primary.error)}）` : ""}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            toast(L("重試中…", "Retrying…"));
                            void retrySource(sources[0] as SourceId);
                          }}
                          disabled={busySource != null}
                          className="mt-3 rounded-full px-5 py-2 font-bold disabled:opacity-60"
                          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
                        >
                          {t(lang, "retryCard")}
                        </button>
                      </div>
                      )
                    )}
                    </CardBoundary>

                    <footer className="mt-4 border-t border-[var(--border)] pt-2.5 text-xs leading-relaxed text-[var(--dim)]">
                      {sources.length > 2 && (
                        <div>
                          {L(
                            "呢張卡由以下來源推導，逐個來源嘅更新／擷取時間如下：",
                            "Derived from these sources, each with its source/fetched time:",
                          )}
                        </div>
                      )}
                      {sources.map((source) => {
                        const result = dash ? dash[source] : null;
                        const meta = SOURCE_META[source];
                        return (
                          <div key={source}>
                            {t(lang, "source")}：
                            <a
                              href={meta.url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-medium text-[var(--accent)] underline"
                            >
                              {bi(lang, meta.name)}
                            </a>
                            {" · "}
                            {L("更新頻率", "Updates")} {bi(lang, meta.freq)}
                            <br />
                            {t(lang, "sourceUpdated")}：
                            {result?.sourceUpdatedAt
                              ? fmtTime(result.sourceUpdatedAt, lang)
                              : t(lang, "noSourceTime")}
                            {" · "}
                            {t(lang, "fetched")}：{fmtTime(result?.fetchedAt ?? null, lang)} ({ageLabel(result?.fetchedAt ?? null, lang)})
                            {(result?.route === "archive" ||
                              result?.route === "snapshot") && (
                              <>
                                <br />
                                {result.route === "snapshot"
                                  ? L(
                                      `經 GitHub 快照取得（${fmtTime(result.archiveTime ?? null, lang)}），唔係即時`,
                                      `Via GitHub snapshot (${fmtTime(result.archiveTime ?? null, lang)}) — not real-time`,
                                    )
                                  : L(
                                      `經 DATA.GOV.HK 歷史檔案取得（快照 ${fmtTime(result.archiveTime ?? null, lang)}），唔係即時`,
                                      `Via DATA.GOV.HK Historical Archive (snapshot ${fmtTime(result.archiveTime ?? null, lang)}) — not real-time`,
                                    )}
                              </>
                            )}
                            {result?.error ? ` · ! ${errorText(lang, result.error)}` : ""}
                          </div>
                        );
                      })}
                    </footer>
                  </section>
                );
              })}
            </div>
        </>
      </main>

      {panel != null && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={panelTitle}
          onClick={() => setPanel(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-[var(--surface)] px-5 py-5 pb-safe text-[var(--text)] sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center gap-3">
              <h2 className="flex-1 text-xl font-bold">{panelTitle}</h2>
              <button
                type="button"
                onClick={() => {
                  setPanel(null);
                  toast(L("已關閉", "Closed"));
                }}
                className="rounded-full px-4 py-1.5 font-semibold"
                style={{ background: "var(--accent)", color: "var(--on-accent)" }}
              >
                {t(lang, "close")}
              </button>
            </div>
            {panel === "help" && <HelpBody lang={lang} />}
            {panel === "search" &&
              (dash ? (
                <GlobalSearchPanel
                  lang={lang}
                  dash={dash}
                  onJump={(card) => {
                    setPanel(null);
                    window.setTimeout(() => scrollToCard(card), 80);
                  }}
                  toast={toast}
                />
              ) : (
                <p className="text-[var(--dim)]">{t(lang, "loading")}</p>
              ))}
            {panel === "map" &&
              (dash ? (
                <MapPanel
                  lang={lang}
                  dash={dash}
                  point={point}
                  pointLabel={pointLabel}
                  favourites={favourites}
                  onLoadFacilityType={(type) => void loadLazy("facilities", false, type)}
                  toast={toast}
                />
              ) : (
                <p className="text-[var(--dim)]">{t(lang, "loading")}</p>
              ))}
            {panel === "customise" && (
              <CustomisePanel
                lang={lang}
                settings={settings}
                onSettings={changeSettings}
                toast={toast}
              />
            )}
            {panel === "health" &&
              (dash ? (
                <DataHealthPanel
                  lang={lang}
                  dash={dash}
                  busySource={busySource}
                  onRetrySource={(s) => void retrySource(s)}
                  onFaultInject={(s) => void faultInject(s)}
                  toast={toast}
                />
              ) : (
                <p className="text-[var(--dim)]">{t(lang, "loading")}</p>
              ))}
          </div>
        </div>
      )}

      {copyText != null && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, "copy")}
          onClick={() => setCopyText(null)}
        >
          <div
            className="w-full max-w-2xl rounded-t-3xl bg-[var(--surface)] px-5 py-5 pb-safe sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="mb-2 text-lg font-bold">{t(lang, "copy")}</h2>
            <p className="mb-2 text-sm text-[var(--dim)]">
              {L("長按下面文字，全選後複製。", "Long-press the text below, select all, then copy.")}
            </p>
            <label className="sr-only" htmlFor="copy-fallback">
              {t(lang, "copy")}
            </label>
            <textarea
              id="copy-fallback"
              readOnly
              value={copyText}
              rows={12}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-sm"
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              onClick={() => {
                setCopyText(null);
                toast(L("已關閉", "Closed"));
              }}
              className="mt-3 w-full rounded-full py-2 font-bold"
              style={{ background: "var(--accent)", color: "var(--on-accent)" }}
            >
              {t(lang, "close")}
            </button>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-safe-offset-4 z-50 mx-auto max-w-md rounded-2xl px-4 py-3 text-center font-medium shadow-lg"
          style={{ background: "var(--text)", color: "var(--bg)" }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

function HelpBody({ lang }: { lang: Lang }) {
  const sections: { title: { zh: string; en: string }; body: { zh: string; en: string } }[] = [
    {
      title: { zh: "呢個係咩", en: "What this is" },
      body: {
        zh: `全港即時生活儀表板 GitHub 版（${VERSION}），係 Muse 版嘅原樣移植。所有卡用 DATA.GOV.HK／政府部門開放數據，由你部裝置嘅瀏覽器直接擷取，唔經任何伺服器；設定、上次成功資料同趨勢快照只存喺裝置 localStorage。個別來源如果唔容許瀏覽器跨站擷取（CORS），會經 GitHub 快照鏡像攞同一份官方檔案（存喺 hk-live-data 數據 repo，GitHub Actions 每 15 分鐘喺伺服器端擷取一次，慢來源按其更新頻率），卡底標明快照時間，唔係即時；快照攞唔到先至試 DATA.GOV.HK 歷史檔案同直連。口岸排隊快照超過一小時、路邊位空位唔係今日快照嗰陣會寧願唔顯示數字。連快照都攞唔到嘅來源（例如中電充電站 API 回傳 403、水務署主機連唔上時嘅停水通告）嗰張卡會老實顯示更新失敗同上次資料，唔會扮有數據。地圖係示意圖：圖釘喺真座標、無街道底圖，路線連結照開 Google Maps。開啟嗰陣畫面即刻顯示：有上次資料會先出上次資料（標明擷取時間），跟住逐個來源一路擷取一路顯示，唔使等最慢嗰個；摘要上面有「已載入 X/Y 個來源」進度，未載入嘅部分會講明，唔會當作正常。某個來源失敗嗰陣，嗰張卡顯示上次成功資料並標明，其餘卡照常。開啟期間約每 5 分鐘自動更新，每張卡可以逐張重試；趨勢快照喺開啟／更新嗰陣記錄，最多每 15 分鐘一次，唔會通知你。更新（手動、自動、逐卡重試）同樣逐個來源原地換入，保留上次資料同捲動位置，只顯示「載入中／更新中」徽章，唔會清空畫面；載入期間可以捲動、切換語言／字體／情境，唔會中斷載入。頂部係精簡單行 header，分享／地圖／自訂主頁／數據健康喺下面可橫向捲動嘅按鈕列。`,
        en: `The Hong Kong Live Dashboard GitHub version (${VERSION}), an identical port of the Muse version. All cards use DATA.GOV.HK / department open data, fetched directly by your browser with no server in between; settings, last-good data and trend snapshots live only in this device’s localStorage. If a source does not allow browser cross-origin fetching (CORS), the same official file is served from a GitHub snapshot mirror instead (kept in the hk-live-data data repo; GitHub Actions fetches it server-side every 15 minutes, slow sources at their own cadence), labelled with its snapshot time in the card footer — not real-time; the DATA.GOV.HK Historical Archive and a direct fetch remain fallbacks. Boundary queues older than an hour and on-street vacancies that are not today's snapshot are suppressed rather than shown. Sources even the snapshot cannot reach (e.g. the CLP charger API returning 403, or water notices while the WSD host is unreachable) honestly show the update failure and last good data instead of faking figures. The map is schematic: pins at real coordinates with no street base map; route links still open Google Maps. On open the page shows immediately: last good data first when there is any (labelled with its fetched time), then each source loads and displays one by one — no waiting for the slowest. A “X of Y sources loaded” progress line sits above the summary, and parts still loading are named, never treated as normal. If one source fails, its card shows the last good data with a badge while the rest keep working. Auto-refreshes about every 5 minutes while open, each card can be retried individually, and trend snapshots are recorded on open/refresh, at most every 15 minutes, without notifying you. Every refresh (manual, automatic, per-card retry) swaps sources in one by one, keeping last good data and your scroll position — only a Loading/Updating badge shows; the screen never blanks. You can scroll and switch language, font or scenario while loading continues. The header is a slim single row; Share / Map / Customise / Data health live in the horizontally scrollable chip row below it.`,
      },
    },
    {
      title: { zh: "我的地區同情境模式", en: "My district & scenarios" },
      body: {
        zh: "儲存屋企／公司／常用地區（18 區），成版本地化：代表氣溫站（標明係代表站，唔係最近站）、最近 AQHI 站、附近停車場、最近醫院、該區停水同交通消息。地區中心係由地政總署 CSDI 區界計出嘅約數。定位係可選嘅，座標只留喺裝置記憶體，唔上傳唔儲存；瀏覽器攞唔到定位嗰陣，揀地區一樣做到。情境模式（返工／揸車／行山／過關／睇醫生）一㩒重新排序卡片同摘要。",
        en: "Save home / company / frequent districts (18 districts) and the dashboard localises: representative temperature station (labelled representative, not nearest), nearest AQHI station, nearby parking, nearest hospital, and water/traffic notices for the area. District centres are approximate, computed from Lands Department CSDI boundaries. Location is optional; coordinates stay in device memory, never uploaded or stored. If the browser cannot provide location, picking a district works the same. Scenario modes (Commute / Driving / Hiking / Border / Medical) reorder cards and the summary in one tap.",
      },
    },
    {
      title: { zh: "天氣、風速閃電同未來兩小時降雨", en: "Weather, wind, lightning & rain next 2 hours" },
      body: {
        zh: "天氣：分區氣溫、濕度、過去一小時雨量、紫外線、生效警告、地區預報同九天預報，約每 10 分鐘更新。降雨卡用天文台網格臨近預報，每 12 分鐘更新，未來兩小時每半小時累計雨量，格點約 2 公里；係預測，唔係保證，帶遮建議只供參考。無警告只會喺成功擷取後先咁講。天氣卡同戶外卡有分區風速（天文台每 10 分鐘，10 分鐘平均風向／風速同最高陣風，臨時數據；無風站風速顯示「—」，唔扮 0）同閃電次數（上一個完整小時雲對地分區加雲間全港，唔係滾動 60 分鐘）；閃電多過 0 或陣風 50 km/h 或以上會上摘要同提醒，來源失敗唔會當無風無閃電。",
        en: "Weather: station temperatures, humidity, past-hour rainfall, UV, warnings in force, local and 9-day forecasts, about every 10 minutes. The rain card uses the HKO gridded nowcast, updated every 12 minutes, half-hourly accumulated rainfall for the next 2 hours on a ~2 km grid; it is a forecast, not a guarantee, and umbrella advice is indicative. “No warnings” is only stated after a successful fetch. The weather and outdoors cards add district wind (HKO every 10 minutes: 10-minute mean direction/speed and maximum gust, provisional; calm stations show speed as “—”, never a fabricated 0) and lightning counts (last complete clock hour, cloud-to-ground by region plus cloud-to-cloud territory-wide — not a rolling 60 minutes). Lightning above 0 or gusts of 50 km/h or more reach the summary and alerts; a failed source is never read as calm or no lightning.",
      },
    },
    {
      title: { zh: "空氣質素、急症室、口岸", en: "Air quality, A&E, boundary" },
      body: {
        zh: "AQHI 每小時公布，預測每日 00:30、10:30、16:30 更新，顏色同時有文字級別。急症室第 3 類同第 4／5 類半數／九成半等候約每 15 分鐘更新；危急個案永遠優先，緊急打 999。口岸入境處只俾一般評估級別（正常／繁忙／非常繁忙），唔係準確分鐘：居民正常一般少於 15 分鐘，訪客少於 30 分鐘；數據無時間戳，只顯示擷取時間。AQHI 卡撳監測站會展開過去 24 小時污染物濃度（環保署逐小時：PM2.5、PM10、二氧化氮、二氧化硫、臭氧、一氧化碳，單位 µg/m³，連最新一小時同 24 小時最高；「—」即該站無量度），AQHI 仍然係標題，唔會用濃度自己計健康指數。",
        en: "AQHI is hourly, with forecasts at 00:30, 10:30 and 16:30; colours always come with text categories. A&E category 3 and 4/5 median/95th-percentile waits update about every 15 minutes; critical cases always come first — call 999 in an emergency. Boundary queues are Immigration's general assessment bands (Normal / Busy / Very busy), not exact minutes: Normal generally means under 15 minutes for residents and under 30 for visitors. That feed has no timestamp, so only the fetched time is shown. Tapping an AQHI station expands past-24-hour pollutant concentrations (EPD hourly: PM2.5, PM10, nitrogen dioxide, sulphur dioxide, ozone, carbon monoxide in µg/m³, latest hour plus 24-hour maximum; “—” means not measured at that station). AQHI stays the headline — no health index is computed from concentrations.",
      },
    },
    {
      title: { zh: "揸車：行車時間、CCTV、泊車", en: "Driving: journey times, CCTV, parking" },
      body: {
        zh: "行車時間係運輸署顯示器平均時間，每 2 分鐘更新，顏色有文字標籤（擠塞／緩慢／暢順）。CCTV 快拍約每 2 分鐘一張，收藏鏡頭先自動載入，慳數據模式下全部㩒先載入。停車場約 576 個，更新因場而異，逐個標明時間，超過 2 小時標紅。路邊位分咪錶同感應器兩種，更新由每分鐘至每日不等，逐段標明最後變化；感應器「未能使用」即無回報，唔代表有位。出發前以現場為準。駕駛卡有 TDAS 路線車速預測：運輸署交通數據分析系統每 5 分鐘，地區中心之間平均車速同總行車時間預測（預測唔係實測，地區中心係約略位置，唔係確實地址）；幾點出門計算機可以揀即時至 90 分鐘後出發查 TDAS，查詢失敗改用行車時間指標並講明。交通卡同地圖有道路工程（路政署，只涵蓋車速限制 70 km/h 或以上公眾道路封線工程，進行中／預備中；更新不定期，曾因系統維護暫停，來源無紀錄會明講，唔代表全港無工程），按離你地區距離排，撳路名開 Google Maps 路線。",
        en: "Journey times are Transport Department indicator averages, every 2 minutes, with text labels (Congested / Slow / Smooth) alongside colours. CCTV snapshots update about every 2 minutes; favourites auto-load, and in data-saver mode everything loads on tap. About 576 car parks, each with its own update time; over 2 hours old is flagged red. On-street spaces come in metered and sensor kinds, updating from every minute to daily, each section showing its last change; sensor “unavailable” means no report, not a free space. Always trust the situation on arrival. The driving card adds the TDAS route speed forecast: Transport Department Traffic Data Analytics System, every 5 minutes, forecast average speed and total journey time between district centres (a forecast, not measured; centres are approximate, not exact addresses). The departure calculator can query TDAS for departing now to 90 minutes ahead, falling back to journey-time indicators with that stated if the query fails. The traffic card and map add roadworks (Highways Department, lane-closure works on public roads with speed limit 70 km/h or above only, in progress / under preparation; ad-hoc updates, suspended for system maintenance at one point — an empty source is stated as such, never as no roadworks anywhere), sorted by distance from your district, road name tappable for directions.",
      },
    },
    {
      title: { zh: "停水、交通消息、食物警報", en: "Water, traffic news, food alerts" },
      body: {
        zh: "水務署停水通告原檔每 5 分鐘更新，只喺影響你儲存地區時先喺摘要提醒，其餘時間可搜尋。水務署主機連唔上嗰陣，卡會自動改用 GitHub 快照／DATA.GOV.HK 歷史檔案最新版本並標明時間，唔會扮即時。特別交通消息係運輸署原文，最新排最前。食物警報嚟自食安中心，㩒「標記已睇」之後新增嘅會標「新增」。",
        en: "WSD suspension notices (source file updates every 5 minutes) only appear in the summary when they affect your saved district; otherwise they are searchable. If the WSD host is unreachable, the card automatically uses the latest GitHub snapshot / DATA.GOV.HK Historical Archive version and labels its time — never passed off as real-time. Special traffic news is the Transport Department's verbatim text, newest first. Food alerts come from the Centre for Food Safety; after Mark as seen, newer alerts are flagged NEW.",
      },
    },
    {
      title: { zh: "戶外、泳灘、電動車", en: "Outdoors, beaches, EV" },
      body: {
        zh: "紫外線朝早 7 點至傍晚 6 點每 15 分鐘公布；潮汐實測每 5 分鐘，滿／乾潮預報同日出日落嚟自天文台。泳灘水質等級抽樣後 48 小時內公布，唔係即時；公眾泳池即時人流未喺 DATA.GOV.HK 核實到可靠官方來源，所以無加入，唔會扮有。電動車充電站只係位置參考：環保署清單每季更新，全港無完整即時空位，唔好當即時可用。EV 卡下面有中電充電站 API（中電站會標明，每個充電器狀態按中電回傳顯示，唔保證到場有位）；中電數據網址 2026 年 8 月 15 日已改去新網址，舊網址 2027 年 1 月 1 日停用，app 優先用新網址、舊網址做後備。寫呢版嗰陣兩個網址都回傳拒絕存取（HTTP 403），卡上會老實講明連唔上，只顯示環保署清單，唔扮有中電即時狀態；連得返會自動顯示。",
        en: "UV is published 07:00–18:00 every 15 minutes; measured tide every 5 minutes, with high/low tide and sunrise/sunset from the Observatory. Beach grading is posted within 48 hours after sampling, not real-time; public-pool live occupancy has no verified official source on DATA.GOV.HK, so it is omitted rather than faked. EV chargers are a location reference only: the EPD list updates quarterly and there is no complete live occupancy — do not treat it as live availability. Below it, the EV card adds the CLP charging-station API (CLP stations are marked; per-charger status is shown as CLP returns it and does not guarantee a space on arrival). The CLP data URL changed on 15 August 2026 and the old URL stops on 1 January 2027; the app prefers the new URL with the old as fallback. At this version both URLs refused access (HTTP 403), so the card states that plainly and shows only the EPD list rather than faking CLP live status; CLP stations will appear automatically once it responds.",
      },
    },
    {
      title: { zh: "健康、假期農曆", en: "Health, holidays & lunar date" },
      body: {
        zh: "專科門診新症輪候每季公布（1、4、7、10 月），流感速遞每周更新，兩者放喺「睇醫生」情境前面，唔佔主頁。健康卡仲有政府防疫注射計劃累計劑數（季節性流感／肺炎球菌，衞生防護中心每月更新，截至日期照顯示，只計目標組別喺計劃下接種，唔包括其他途徑）同呼吸道樣本病原體檢測（甲／乙型流感、腺病毒、RSV、人類偏肺病毒、新冠病毒、鼻病毒／腸病毒陽性率；逐周數字每季先公布一次，最新公布周同日期照顯示，公布會滯後，唔係即時疫情數字）。呢啲數字只作資訊，唔係醫療建議。公眾假期嚟自 1823 曆（跟憲報），有下一個假期倒數；農曆喺裝置上按曆法換算。",
        en: "Specialist outpatient new-case waits are quarterly (Jan/Apr/Jul/Oct) and Flu Express is weekly; both lead the Medical scenario without dominating home. The health card also adds Government Vaccination Programme cumulative doses (seasonal influenza / pneumococcal, CHP monthly, as-at date shown, target groups under the programme only, excluding other sectors) and respiratory specimen pathogen detection (influenza A/B, adenovirus, RSV, human metapneumovirus, SARS-CoV-2, rhinovirus/enterovirus positivity; weekly rows published quarterly, latest published week and dates shown, publication lags — not a real-time picture). These figures are information only, not medical advice. Public holidays come from the 1823 calendar (following the Gazette) with a next-holiday countdown; the lunar date is converted on-device.",
      },
    },
    {
      title: { zh: "趨勢、提醒、地圖、自訂", en: "Trends, alerts, map, customise" },
      body: {
        zh: "趨勢只用真記錄（每 15 分鐘一次），顯示同一小時前比較同走勢圖；未夠記錄會明講，唔補假數據。門檻提醒只喺 app 入面以橫額顯示（收藏停車場空位、AQHI、口岸非常繁忙、警告生效、就嚟落雨），唔會主動推送。地圖圖層可開關（停車場／AQHI／醫院／口岸／CCTV／停水／道路工程／有座標嘅設施類別，包括學校；持牌食肆同藥房名單無座標，無圖釘），停車場、CCTV 同設施只顯示最近 60 個保速度；停水圖釘喺地區中心係約數；地圖載入唔到會改用清單。自訂主頁可排序、隱藏、揀密度、慳數據同減少動畫，設定會記住。",
        en: "Trends use only real recorded points (every 15 minutes) with change vs about an hour ago and sparklines; until enough history exists it says so and never back-fills. Threshold alerts are in-app banners only (favourite parking, AQHI, boundary very busy, warnings, rain soon) — nothing is pushed proactively. Map layers toggle (parking / AQHI / hospitals / boundary / CCTV / water / roadworks / facility types that carry coordinates, including schools; licensed restaurant and pharmacy lists have no coordinates and no pins), with parking, CCTV and facilities capped at the 60 nearest for speed; water pins sit at approximate district centres; if the map cannot load, the same places appear as a list. Customise home covers order, hiding, density, data saver and reduce motion; settings are remembered.",
      },
    },
    {
      title: { zh: "出門分數同幾點出門", en: "Outing scores & departure calculator" },
      body: {
        zh: "行山／跑步／海灘／揸車／過關分數由 100 分起計，綜合警告、降雨臨近預報、AQHI、紫外線、風力預報、閃電次數（上一個完整小時）、分區陣風（40／50／60 km/h 門檻）、潮汐、泳灘等級、行車時間、口岸級別，逐項扣分原因列明，唔係黑箱；缺輸入（例如夜晚無紫外線）會標「部分數據」。風力用九天預報原文，解析到級數先作數字扣分。幾點出門計算機用 TDAS 地區中心路線預測（可揀出發時間，查詢失敗改用行車時間指標——特定路線，唔係地區對地區車程表）、收藏停車場空位趨勢同口岸級別上限估算，假設逐項列明；無吻合路線會直講數據唔夠，唔扮有準確車程。",
        en: "Hiking / running / beach / driving / border scores start at 100 and combine warnings, rain nowcast, AQHI, UV, wind forecast, lightning count (last complete hour), district gusts (40/50/60 km/h thresholds), tide, beach grade, journey times and boundary bands, with every deduction listed — no black box. Missing inputs (e.g. no UV at night) mark the score partial. Wind uses the 9-day forecast text, deducted numerically only when a force number is present. The departure calculator estimates from the TDAS district-centre route forecast (departure time selectable; falls back to journey-time indicators — specific routes, not a district-to-district matrix — if the query fails), favourite parking vacancy trend and boundary band upper ends, with assumptions listed; with no matching route it says data is insufficient instead of inventing a travel time.",
      },
    },
    {
      title: { zh: "全域搜尋同附近設施", en: "Global search & nearby facilities" },
      body: {
        zh: "全域搜尋一個框搵晒停車場、醫院、口岸、CCTV、停水、食物警報、設施（連食肆／藥房／學校）、渡輪、文化節目、泳灘、電動車充電站、道路工程、政府新聞公報、污染物濃度站、TDAS 路線、HIBOR、城市售票網節目、康體活動、圖書館通告、政府職位空缺、樓市指數、統計處數字、綜合利率按揭、疫苗病原體同中電充電站，中英都配對，㩒結果跳去嗰張卡（隱藏咗自動開返）。設施十一類：公廁（食環署，連流動廁所／旱廁；中文檔較舊，中英文按編號配對，名稱地址跟你揀嘅語言，座標以英文檔為準；少數新紀錄中文檔未有，中文模式會標「只有英文」並排喺中文名之後，唔會成版英文扮中文）、飲水機（只限康文署場地）、圖書館（連流動圖書館）、體育館、診所（只限衞生署轄下，唔包醫管局門診同私家診所）、回收點（只顯示標明公眾使用，屋苑／商場專用已剔除）、郵筒（連最後收信時間）、AED（只涵蓋民安隊辦事處／訓練中心，唔係全港所有 AED，緊急打 999）、持牌食肆（食環署每日上午 9 時更新，只係持牌處所，唔包評分、菜式、營業時間；名單無座標，所以無距離排序同地圖圖釘，撳名用名稱加地址開步行路線）、持牌藥房（衞生署獲授權毒藥銷售商，唔包列載毒藥銷售商／藥行；來源只有英文，中文模式標「只有英文」；同樣無座標）、學校（教育局每月更新，官立／資助／直資／私立／英基／國際學校、幼稚園同幼稚園暨幼兒中心，有座標，可距離排序同地圖圖釘）。開放時間來源寫 N.A. 即無提供。距離係直線距離，地區中心係約數。撳設施名（清單、地圖圖釘、全域搜尋都一樣）會開 Google Maps 步行路線去嗰個設施，起點由 Google Maps 用你裝置而家嘅位置，連結唔會寫入你嘅座標。文化節目場地名、停車場名（連路邊泊車路段）、醫院名、口岸名、泳灘名、電動車充電站名同渡輪碼頭名一樣可以撳，開 Google Maps 路線去嗰度（卡片、地圖圖釘、全域搜尋都一樣）；呢啲地方可能跨區，所以唔指定交通方式，由 Google Maps 決定，設施就固定步行。目的地有座標用座標，無座標用名稱加地址或「香港」搜尋（場地名會去掉括號入面嘅廳名先搜尋，顯示照原文）；「區內場地」呢類泛稱唔係真場地，唔會出連結；起點一樣唔寫入連結。",
        en: "Global search covers car parks, hospitals, boundary points, CCTV, water notices, food alerts, facilities (incl. restaurants/pharmacies/schools), ferries, cultural programmes, beaches, EV chargers, roadworks, government press releases, pollutant stations, TDAS routes, HIBOR, URBTIX events, recreation programmes, library notices, government vacancies, property indices, C&SD statistics, composite rate/mortgage, vaccination/pathogens and CLP chargers in one box, matching Chinese and English; tapping a result jumps to its card (unhidden automatically). Eleven facility types: public toilets (FEHD, incl. portable toilets/aqua privies; the Chinese file is older — records matched by ID, names/addresses follow your language, coordinates from the English file; the few newer records with no Chinese counterpart yet are labelled English-only in Chinese mode and sorted after Chinese names, never passed off as Chinese), water dispensers (LCSD venues only), libraries (incl. mobile libraries), sports centres, clinics (Department of Health only — not HA outpatient or private clinics), recycling points (public-use only; estate/mall-only excluded), post boxes (with last collection time), AED (Civil Aid Service offices/training centres only — not all AEDs in Hong Kong; call 999 in an emergency), licensed restaurants (FEHD, updated daily at 9am; licensed premises only — no ratings, cuisine or opening hours; no coordinates in the list, so no distance sorting or map pins, tap a name for walking directions by name + address), licensed pharmacies (DH Authorized Sellers of Poisons, not Listed Sellers/medicine stores; English-only source, labelled in Chinese mode; also no coordinates), and schools (EDB monthly: government/aided/DSS/private/ESF/international schools, kindergartens and kindergarten-cum-child-care centres, with coordinates for distance sorting and map pins). Opening hours shown as N.A. in a source mean not provided. Distances are straight-line; district centres are approximate. Tapping a facility name (in the list, on a map pin, or in global search) opens walking directions to that facility in Google Maps, starting from your device's current location as Google Maps sees it — your coordinates are never written into the link. Cultural programme venue names, car park names (including on-street parking sections), hospital names, boundary point names, beach names, EV charger names and ferry pier names are tappable the same way (cards, map pins and global search), opening directions in Google Maps; those places can be across town, so no travel mode is forced — Google Maps chooses — while facilities stay walking. The destination uses coordinates when available, otherwise a name-plus-address or name-plus-Hong-Kong search (venue names drop the hall in brackets for the search, display unchanged); generic descriptions like “venues within the district” are not real places and get no link; the origin is never written into the link either.",
      },
    },
    {
      title: { zh: "語言跟足你揀嘅", en: "Language follows your choice" },
      body: {
        zh: "中文模式顯示官方中文名同中文地址，英文模式顯示英文名同英文地址，涵蓋卡片、地圖圖釘、全域搜尋、地區比較、簡報、分享同匯出。來源真係只有一種語言嗰陣（例如食環署中文檔未有嘅新公廁、康文署只有中文標題嘅節目），會直接標「只有英文」或「(Chinese only)」，唔會靜靜雞混入另一種語言；英文欄入面夾雜中文專名會標「(partly Chinese only)」。品牌同建築物本身嘅英文專名（例如 Baker's Choice、K11）兩種語言都係咁寫，照原文顯示。技術錯誤訊息係英文原文，中文模式會標明係英文錯誤訊息。",
        en: "Chinese mode shows official Chinese names and addresses; English mode shows English names and addresses — across cards, map pins, global search, district comparison, briefing, sharing and exports. Where a source genuinely publishes one language only (e.g. new FEHD toilets not yet in the Chinese file, LCSD programmes with a Chinese-only title), it is labelled 「只有英文」 or \"(Chinese only)\" in place, never silently mixed; English fields containing Chinese proper names are marked \"(partly Chinese only)\". Brand and building proper names that are English in both languages (e.g. Baker's Choice, K11) are shown as published. Technical error messages are English originals and are labelled as such in Chinese mode.",
      },
    },
    {
      title: { zh: "渡輪、油價格價、文化節目、匯率 HIBOR、新聞公報", en: "Ferries, prices, culture, FX & HIBOR, press releases" },
      body: {
        zh: "港九小輪 ETA 每分鐘更新，可收藏航線；API 無回傳 ETA 會明講，唔代表無船，唔會用時刻表扮。跨境渡輪（中港碼頭／港澳碼頭）海事處每 5 分鐘更新，即將班次排先。油價係消委會牌價，有變動先更新，唔係折扣價，來源無時間。超市格價每日更新；升跌同前一日記錄嘅最低價比較，未有前一日記錄會明講，唔扮有升跌。文化節目康文署每日更新，可按今個週末／未來七日／地區篩選；場地檔無地區欄，地區只按場地名明示地名推斷，推斷唔到標「地區未明」；撳場地名開 Google Maps 路線去嗰個場地。渡輪 ETA 入面嘅碼頭名同跨境碼頭名一樣可以撳開路線。匯率係金管局每日參考價，匯率日期照顯示，公布可能滯後，唔係銀行買賣價；同一張卡有港元拆息 HIBOR（隔夜至 12 個月，金管局每日定息，定息日期照顯示，公布同樣可能滯後，升跌同上一個公布日比較，數字兩行靠右對齊）。政府新聞公報卡用政府新聞處 RSS（最新 60 則，標題加摘要，可關鍵字篩選，撳標題開官方全文）；DATA.GOV.HK 新聞公報搜尋 API 只可以逐位官員搜尋，唔係全政府最新清單，所以用 RSS 並標明來源。",
        en: "Hong Kong & Kowloon Ferry ETA updates every minute with favourite routes; an empty ETA response is stated plainly (it does not mean no ferry) and never filled from a timetable. Cross-boundary ferries (China Ferry Terminal / HK–Macao Ferry Terminal) update every 5 minutes from the Marine Department, upcoming sailings first. Fuel prices are Consumer Council pump prices, updated as-and-when, not discount prices, with no source timestamp. Supermarket prices update daily; changes compare against the previous day's recorded lowest price, and until that exists the card says so instead of inventing movement. Cultural programmes update daily from LCSD with this-weekend / next-7-days / district filters; the venue file has no district field, so district is inferred only from explicit place names in the venue name, otherwise labelled not stated; tapping a venue name opens directions to it in Google Maps. Ferry pier names in the ETA lines and the cross-boundary terminal names are tappable for directions the same way. Exchange rates are HKMA daily reference rates with the actual rate date shown; publication can lag and they are not bank buy/sell rates. The same card adds HIBOR (overnight to 12 months, HKMA daily fixing with the actual fixing date shown, publication likewise may lag, change vs the previous publication day, numbers in a two-line right-aligned block). The government press releases card uses the ISD RSS feed (latest 60, title plus summary, keyword filter, tap a title for the full official release); the DATA.GOV.HK Press Release Search API only searches per official, not an all-government latest list, so RSS is used and labelled as the source.",
      },
    },
    {
      title: { zh: "生活資訊：售票、康體活動、圖書館、職位空缺、樓市統計", en: "Life information: URBTIX, recreation, library, vacancies, property & statistics" },
      body: {
        zh: "文化卡加咗三段：城市售票網公開發售節目（康文署每日批次，節目／場地／下一場日期，撳節目名去 URBTIX，撳場地名開 Google Maps 路線；來源無售罄標示，喺清單入面即公開發售中）、社區康樂體育活動（SmartPLAY 開放數據，即將舉行活動可按地區同活動類別篩選，費用、剩餘名額、報名／抽籤／公開報名日期照公布顯示，報名狀態按嗰啲日期同名額推算並標明，撳活動名去 SmartPLAY 報名，撳場地名開路線；活動一般喺個半月前嘅 15 號公布）、公共圖書館 RSS（通告同電子資源／電子書推介，每周更新，跟目前語言，撳標題開原文；新書上架目錄 RSS 而家回傳服務暫停頁，卡上會明講攞唔到，恢復後自動顯示，唔用舊資料扮新書）。新卡「政府職位空缺」（公務員事務局，每小時更新）：部門、薪酬、公布同截止日期照官方公布，可關鍵字同部門篩選，七日內截止會標明；「無特定截止日期」係官方講法；撳官方詳情開招聘原文。匯率卡加咗：金管局綜合利率同住宅按揭統計（每月，參考月份照顯示；未償還／新批核貸款、拖欠比率、新批核貸款利率基準分佈，唔係個別銀行息率）、差餉物業估價署樓市指數（私人住宅售價／租金指數按 A 至 E 類同合計，1999 年 = 100，每月公布，最新月份臨時數字可能修訂，連一手／二手成交宗數同總代價；只顯示已公布數字，唔做預測，數字兩行靠右對齊）、政府統計處主要數字（綜合同基本消費物價指數按年升幅每月、經季節性調整失業率三個月移動平均每月、人口每半年，每個數字標明參考期，臨時數字會標明，唔係即時數字）。",
        en: "The culture card gains three sections: URBTIX events on sale (LCSD daily batch — event, venue, next performance; tap a title for URBTIX, a venue for Google Maps directions; the feed has no sold-out flag, listed means on sale), community recreation & sports programmes (SmartPLAY open data — upcoming programmes filterable by district and activity, with fee, places left and enrolment / ballot / open-enrolment dates as published, enrolment status derived from those dates and places and labelled as such; tap a programme to enrol on SmartPLAY, a venue for directions; programmes are published about 1.5 months ahead on the 15th), and public library RSS (notices and e-resource/e-book highlights, weekly, in the current language, tap a title for the original; the new-additions catalogue RSS currently returns a service-suspension page — the card says so and will show new books automatically when it returns, never passing old data off as new). A new Government vacancies card (Civil Service Bureau, hourly) lists department, salary, posted and closing dates as published, with keyword and department filters and closes-within-7-days flagged; “no specific closing date” is the official wording; tap Official details for the posting. The FX card adds: HKMA composite interest rate and residential mortgage survey (monthly, reference month shown — outstanding/newly approved loans, delinquency ratio, new loans by rate basis; not any bank's offer), Rating and Valuation Department property indices (private domestic price/rental indices by Classes A–E and aggregates, 1999 = 100, monthly, latest month provisional and subject to revision, plus primary/secondary agreement counts and total consideration; published figures only, no forecasts, numbers in a two-line right-aligned block), and Census and Statistics Department headlines (Composite and underlying CPI year-on-year monthly, seasonally adjusted unemployment as a 3-month moving average monthly, population half-yearly — every figure with its reference period, provisional figures flagged, none of it real-time).",
      },
    },
    {
      title: { zh: "簡報、地區比較、七日趨勢", en: "Briefing, district comparison, seven-day trends" },
      body: {
        zh: "今晚／聽日簡報一㩒生成：今晚天氣、聽日預報、假期農曆、收藏停車場／口岸／醫院／渡輪現況同變化（變化只用真趨勢記錄，未夠記錄會講明），可複製／分享圖片，中英對照。地區比較揀兩個地區並排睇代表氣溫站、最近 AQHI 站、區內停車場、最近醫院、停水關鍵字配對，方法逐項標明。七日趨勢用每 15 分鐘真記錄畫急症室、口岸、AQHI、收藏停車場走勢，標最高／最低同異常點（偏離平均多過 2 個標準差，非官方定義）；未夠七日會老實顯示涵蓋時數，唔補假數據。",
        en: "The tonight/tomorrow briefing generates in one tap: tonight's weather, tomorrow's forecast, holidays/lunar date, and favourite car parks / boundary points / hospitals / ferries with changes from real trend records only (gaps stated); copyable or shareable as an image, bilingual. District comparison puts two districts side by side — representative temperature station, nearest AQHI station, in-district parking, nearest hospital, water keyword match — with the method labelled per row. Seven-day trends draw A&E, boundary, AQHI and favourite parking from real 15-minute records, marking max/min and anomalies (over 2 standard deviations from the mean, not an official definition); shorter history shows its actual span, never back-filled.",
      },
    },
    {
      title: { zh: "語音朗讀、深色模式、匯出", en: "Voice readout, dark mode, export" },
      body: {
        zh: "朗讀摘要用裝置內置語音（中文揀廣東話 yue／zh-HK，英文揀英文語音），唔上傳任何嘢；裝置無合適語音會明講，唔會用錯語言扮讀。深色模式可跟系統／淺色／深色，喺自訂主頁或按鈕列切換並記住；狀態顏色兩種主題都配圖示同文字。匯出 CSV 包逐項數據同來源／更新／擷取時間，表頭跟你揀嘅語言（中英並列）；PDF 係摘要版。分享／下載唔到會自動改下載／複製文字，唔會無反應。",
        en: "Voice readout uses on-device speech only (Cantonese yue/zh-HK for Chinese, an English voice for English), uploading nothing; if no suitable voice exists it says so instead of reading in the wrong language. Dark mode follows the system or manual light/dark, switchable in Customise home or the chip row and remembered; status colours pair with icons and text in both themes. CSV export carries item-by-item data with source/source-updated/fetched columns and bilingual headers following your language; PDF is a summary edition. If sharing/downloading is unavailable it falls back to download/copy — never a silent button.",
      },
    },
    {
      title: { zh: "數據健康同失敗處理", en: "Data health & failure handling" },
      body: {
        zh: "數據健康頁列出全部 40 個來源嘅狀態、最後成功時間、更新頻率同數據集連結，仲有「模擬失敗」測試：模擬一個來源失敗，驗證其他卡照常、受影響卡顯示上次資料加徽章。弱網時每張卡保留上次成功資料同「幾耐之前」標籤，可逐卡重試。「資料可能已過時」徽章喺卡片標題下面第二行，按每個來源自己嘅更新頻率判斷，唔係一刀切：渡輪 ETA、行車時間、停車場、急症室、口岸等快來源過期好快會標；泳灘水質（抽樣後 48 小時內公布）、假期、電動車清單（每季）、匯率（每日參考價，公布可能滯後）、文化節目同格價（每日）、HIBOR（每日定息，公布可能滯後）、道路工程（不定期）等慢來源；風速閃電約 20 分鐘、污染物濃度約 2 小時、TDAS 約 15 分鐘、新聞公報約 45 分鐘、政府職位空缺約 3 小時（每小時更新）、城市售票網約 36 小時（每日批次）、康體活動約 24 小時、圖書館 RSS 約 8 日（每周）、中電充電站約 14 日、樓市指數／統計處數字／疫苗病原體／綜合利率按揭約 40 日（每月至每季公布，參考期照顯示），擷取咗一小時唔會當過時，要過咗佢哋自己嘅週期加寬限先標。擷取失敗就即刻顯示「更新失敗，顯示上次成功資料」。",
        en: "The data-health page lists all 40 sources with status, last success, update frequency and dataset links, plus a Simulate failure test: one source is made to fail so you can verify the other cards keep working and the affected card shows last good data with a badge. On weak networks each card keeps its last good data with an age label and can be retried individually. The “May be out of date” badge sits on the second line under the card title and is judged per source against its own update frequency, never a blanket cutoff: fast feeds (ferry ETA, journey times, parking, A&E, boundary) flag soon after they are overdue, while slow sources — beach grading (posted within 48 hours after sampling), holidays, the quarterly EV list, exchange rates (daily reference, publication may lag), daily cultural programmes and price watch, HIBOR (daily fixing, publication may lag) and roadworks (ad-hoc) — are not called stale merely for being fetched an hour ago; they flag only past their own cycle plus grace. Wind/lightning flag after about 20 minutes, pollutant concentrations about 2 hours, TDAS about 15 minutes, press releases about 45 minutes, government vacancies about 3 hours (hourly), URBTIX about 36 hours (daily batch), recreation programmes about 24 hours, library RSS about 8 days (weekly), CLP chargers about 14 days, and property indices / C&SD statistics / vaccination & pathogens / composite rate & mortgage about 40 days (monthly-to-quarterly publication, reference periods shown). A failed fetch shows “Update failed — showing last good data” immediately.",
      },
    },
    {
      title: { zh: "分享、無障礙、私隱", en: "Sharing, accessibility, privacy" },
      body: {
        zh: "分享摘要（文字）同分享圖片都係中英對照，包每句出門提示同來源時間；分享唔到會自動改複製／下載，複製都唔到會彈出可長按複製嘅文字框。狀態唔只靠顏色，有圖示同文字；所有掣有 VoiceOver 標籤；減少動畫跟隨系統設定亦可手動開。定位座標只留喺裝置；語言、字體、收藏、地區同設定儲喺呢個 Space 嘅資料庫，方便下次記住。",
        en: "Share summary (text) and Share image are both bilingual, with every head-out line and source times; if sharing is unavailable it falls back to copy/download, and if copying is blocked, a long-press text box appears. Status is never colour-alone — icons and text too; every control has a VoiceOver label; reduce motion follows the system and can be forced on. Location coordinates stay on this device; language, font size, favourites, districts and settings are stored in this Space's database so they are remembered.",
      },
    },
  ];
  return (
    <div className="space-y-4 leading-relaxed">
      {sections.map((s) => (
        <section key={s.title.en}>
          <h3 className="font-bold">{bi(lang, s.title)}</h3>
          <p className="mt-1 text-[var(--dim)]">{bi(lang, s.body)}</p>
        </section>
      ))}
    </div>
  );
}
