import { useMemo, useState } from "react";
import {
  ageLabel,
  ageMinutes,
  bi, fmtClock,
  fmtKm,
  fmtTime,
  haversineKm,
  hkToday,
  lunarDateFor, matchRoutePlace, pointName,
  queueLabel,
  RISK_COLORS,
  RISK_ZH,
  t,
  toggleInList,
  type AeData,
  type AqhiData,
  type BeachData,
  type BoundaryData,
  type CctvData,
  type EvData,
  type Favourites,
  type FoodData,
  type HealthData,
  type HolidaysData,
  type JourneyData,
  type Lang,
  type OutdoorsData,
  type ParkingData,
  type PlacesData,
  type RainData,
  type StreetData,
  type PollutantsData,
  type RoadworksData,
  type TdasData,
  type TrafficData,
  type WaterData,
  type WeatherData,
  type WindData
} from "./lib";
import { PlaceRouteLink } from "./routelink";

export interface CardProps {
  lang: Lang;
  favourites: Favourites;
  onFavourites: (next: Favourites) => void;
  toast: (msg: string) => void;
}

function StarButton({
  lang,
  active,
  name,
  onToggle,
}: {
  lang: Lang;
  active: boolean;
  name: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${active ? t(lang, "favourited") : t(lang, "favourite")} ${name}`}
      aria-pressed={active}
      onClick={onToggle}
      className="shrink-0 rounded-full px-2 py-1 text-lg leading-none"
      style={{ color: active ? "#e8a13a" : "var(--dim)", minWidth: 36, minHeight: 36 }}
    >
      {active ? "★" : "☆"}
    </button>
  );
}

function MoreButton({
  lang,
  expanded,
  onClick,
  total,
}: {
  lang: Lang;
  expanded: boolean;
  onClick: () => void;
  total: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-3 w-full rounded-lg border border-[var(--border)] py-2 text-sm font-medium text-[var(--accent)]"
    >
      {expanded
        ? t(lang, "showLess")
        : `${t(lang, "showAll")} (${total})`}
    </button>
  );
}


/* ---------- v2026.12.31-11: wind + lightning / roadworks / TDAS ---------- */

export const TDAS_TUNNEL_NAMES: Record<string, { zh: string; en: string }> = {
  cht: { zh: "紅磡海底隧道", en: "Cross-Harbour Tunnel" },
  eht: { zh: "東區海底隧道", en: "Eastern Harbour Crossing" },
  wht: { zh: "西區海底隧道", en: "Western Harbour Crossing" },
};

/** District wind (10-min mean + gust) and past-hour lightning count. */
export function WindSection({ lang, wind }: { lang: Lang; wind: WindData | null }) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [showAll, setShowAll] = useState(false);
  if (!wind) {
    return (
      <p className="mt-3 text-sm text-[var(--dim)]">
        {L("分區風速同閃電次數暫時未能取得，唔代表無風或無閃電。",
           "District wind and lightning counts are unavailable right now — that does not mean calm or no lightning.")}
      </p>
    );
  }
  const sorted = [...wind.stations].sort((a, b) => (b.gust ?? -1) - (a.gust ?? -1));
  const strongest = sorted[0];
  const ltn = wind.lightning;
  const total = (ltn?.cloudGround ?? 0) + (ltn?.cloudCloud ?? 0);
  return (
    <div className="mt-4 border-t border-[var(--border)] pt-3">
      <h3 className="font-semibold">{L("分區風速同閃電", "District wind & lightning")}</h3>
      {ltn ? (
        <p className={`mt-1 ${total > 0 ? "font-semibold" : "text-[var(--dim)]"}`} role={total > 0 ? "alert" : undefined}>
          ⚡ {L(
            `上一個完整小時（${fmtClock(ltn.periodStart, lang)}–${fmtClock(ltn.periodEnd, lang)}）閃電：雲對地 ${ltn.cloudGround ?? "—"} 次、雲間 ${ltn.cloudCloud ?? "—"} 次`,
            `Lightning in the last complete hour (${fmtClock(ltn.periodStart, lang)}–${fmtClock(ltn.periodEnd, lang)}): cloud-to-ground ${ltn.cloudGround ?? "—"}, cloud-to-cloud ${ltn.cloudCloud ?? "—"}`,
          )}
          {total > 0 && ltn.regions.length > 0 && (
            <span className="block text-sm font-normal text-[var(--dim)]">
              {ltn.regions.map((r) => `${bi(lang, r.name)} ${r.count}`).join(lang === "zh" ? "、" : ", ")}
            </span>
          )}
        </p>
      ) : (
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L("閃電次數暫時未能取得。", "Lightning count unavailable right now.")}
        </p>
      )}
      {strongest && strongest.gust != null && (
        <p className="mt-1 text-sm">
          {L("最強陣風：", "Strongest gust: ")}
          <span className="font-semibold tabular-nums">
            {bi(lang, strongest.name)} {strongest.gust} km/h
          </span>
          <span className="text-[var(--dim)]">
            {L(`（10 分鐘平均風向 ${bi(lang, strongest.direction)}，每 10 分鐘更新，臨時數據）`,
               ` (10-min mean direction ${bi(lang, strongest.direction)}; updated every 10 min, provisional)`)}
          </span>
        </p>
      )}
      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        aria-expanded={showAll}
        className="mt-2 w-full rounded-lg border border-[var(--border)] py-2 text-sm font-medium text-[var(--accent)]"
      >
        {showAll ? t(lang, "showLess") : `${L("各站風向風速", "Wind by station")} (${wind.stations.length})`}
      </button>
      {showAll && (
        <ul className="mt-2 divide-y divide-[var(--border)] text-sm">
          {sorted.map((st) => (
            <li key={st.name.en} className="flex items-baseline justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate">{bi(lang, st.name)}</span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="font-semibold">
                  {bi(lang, st.direction)} {st.speed != null ? `${st.speed}` : "—"} km/h
                </span>
                <span className="block text-xs text-[var(--dim)]">
                  {L("陣風", "Gust")} {st.gust != null ? `${st.gust}` : "—"} km/h
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** TD/HyD roadworks: lane-closure works on >=70 km/h roads only. An
 * empty feed is stated as such (update was suspended for system
 * maintenance at probe time), never as "no roadworks anywhere". */
export function RoadworksSection({
  lang,
  roadworks,
  point,
}: {
  lang: Lang;
  roadworks: RoadworksData | null;
  point: { lat: number; lng: number } | null;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [showAll, setShowAll] = useState(false);
  const items = useMemo(() => {
    if (!roadworks) return [];
    return [...roadworks.items]
      .map((r) => ({
        r,
        km:
          point && r.lat != null && r.lng != null
            ? haversineKm(point.lat, point.lng, r.lat, r.lng)
            : null,
      }))
      .sort((a, b) => {
        if (a.km != null && b.km != null) return a.km - b.km;
        return String(a.r.start ?? "").localeCompare(String(b.r.start ?? ""));
      });
  }, [roadworks, point]);
  return (
    <div className="mt-4 border-t border-[var(--border)] pt-3">
      <h3 className="font-semibold">{L("道路工程（進行中／預備中）", "Roadworks (in progress / under preparation)")}</h3>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {L("路政署：只涵蓋車速限制 70 km/h 或以上公眾道路上涉及封閉行車線嘅工程，唔係全港所有工程。",
           "Highways Department: only lane-closure works on public roads with speed limit 70 km/h or above — not every works site in Hong Kong.")}
      </p>
      {!roadworks ? (
        <p className="mt-2 text-sm text-[var(--dim)]">{t(lang, "noData")}</p>
      ) : items.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--dim)]">
          {L("來源今次無回傳任何紀錄（數據更新曾因系統維護暫停），唔代表全港無道路工程。",
             "The source returned no records this time (updates were suspended for system maintenance) — that does not mean there are no roadworks in Hong Kong.")}
        </p>
      ) : (
        <>
          <ul className="mt-1 divide-y divide-[var(--border)]">
            {(showAll ? items : items.slice(0, 5)).map(({ r, km }) => (
              <li key={r.id} className="py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-medium">
                    <PlaceRouteLink
                      lang={lang}
                      place={{ name: r.road, lat: r.lat, lng: r.lng }}
                      appendHongKong
                    />
                    {bi(lang, r.status) && (
                      <span className="ml-2 rounded-full bg-[var(--mist)] px-2 py-0.5 text-xs font-semibold">
                        {bi(lang, r.status)}
                      </span>
                    )}
                  </span>
                  {km != null && (
                    <span className="shrink-0 text-sm tabular-nums text-[var(--dim)]">{fmtKm(km, lang)}</span>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-[var(--dim)]">
                  {[bi(lang, r.district), bi(lang, r.description), bi(lang, r.bound), bi(lang, r.lane)]
                    .filter(Boolean)
                    .join(lang === "zh" ? " · " : " · ")}
                </p>
                {(r.start || r.end) && (
                  <p className="text-sm tabular-nums text-[var(--dim)]">
                    {r.start ?? "—"} → {r.end ?? "—"}
                  </p>
                )}
                {bi(lang, r.remark) && <p className="text-sm text-[var(--dim)]">{bi(lang, r.remark)}</p>}
              </li>
            ))}
          </ul>
          {items.length > 5 && (
            <MoreButton lang={lang} expanded={showAll} total={items.length} onClick={() => setShowAll((v) => !v)} />
          )}
        </>
      )}
    </div>
  );
}

/** TDAS forecast corridors between labelled district centres. */
export function TdasSection({ lang, tdas }: { lang: Lang; tdas: TdasData | null }) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  if (!tdas) return null;
  return (
    <div className="mt-4 border-t border-[var(--border)] pt-3">
      <h3 className="font-semibold">{L("TDAS 路線車速預測", "TDAS route speed forecast")}</h3>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {L("運輸署交通數據分析系統：地區中心之間嘅平均車速同總行車時間預測（預測，唔係實測），每 5 分鐘更新。地區中心係約略位置，唔係確實地址。",
           "Transport Department TDAS: forecast average speed and total journey time between district centres (a forecast, not measured), updated every 5 minutes. District centres are approximate, not exact addresses.")}
      </p>
      <ul className="mt-1 divide-y divide-[var(--border)]">
        {tdas.corridors.map((c, i) => (
          <li key={i} className="flex items-baseline justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="font-medium">{bi(lang, c.from)} → {bi(lang, c.to)}</span>
              {c.route?.tunnel && TDAS_TUNNEL_NAMES[c.route.tunnel] && (
                <span className="block text-xs text-[var(--dim)]">
                  {L("經", "via")} {bi(lang, TDAS_TUNNEL_NAMES[c.route.tunnel]!)}
                  {c.route.alternates.length > 0 &&
                    " · " +
                      c.route.alternates
                        .map((a) =>
                          `${a.tunnel && TDAS_TUNNEL_NAMES[a.tunnel] ? bi(lang, TDAS_TUNNEL_NAMES[a.tunnel]!) : ""} ${a.minutes ?? "—"} ${L("分鐘", "min")}`,
                        )
                        .join(" · ")}
                </span>
              )}
              {!c.route && (
                <span className="block text-xs text-[var(--dim)]">
                  {L("呢對地區今次查詢失敗。", "Query failed for this pair this time.")}
                </span>
              )}
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className="font-semibold">
                {c.route?.minutes != null ? `${c.route.minutes} ${L("分鐘", "min")}` : "—"}
              </span>
              <span className="block text-xs text-[var(--dim)]">
                {c.route?.speedKmh != null ? `${c.route.speedKmh} km/h` : "—"}
                {c.route?.distanceKm != null ? ` · ${c.route.distanceKm} km` : ""}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------ Weather ------------------------------ */

export function WeatherCard({ lang, data, wind }: { lang: Lang; data: WeatherData; wind?: WindData | null }) {
  const [showStations, setShowStations] = useState(false);
  const [show9, setShow9] = useState(false);
  const temps = data.stations.filter((s) => s.temp != null);
  const hko =
    data.stations.find((s) => s.name.en === "Hong Kong Observatory") ?? temps[0];
  const min = temps.length ? Math.min(...temps.map((s) => s.temp ?? 99)) : null;
  const max = temps.length ? Math.max(...temps.map((s) => s.temp ?? -99)) : null;
  const rainMax = data.rainfall.reduce(
    (best, r) => (r.max > (best?.max ?? -1) ? r : best),
    data.rainfall[0],
  );
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);

  return (
    <div>
      {data.warnings.length > 0 ? (
        <div
          className="mb-3 rounded-xl px-3 py-2.5 font-semibold text-white"
          style={{ background: "#c73e2e" }}
          role="alert"
        >
          {L("生效警告：", "Warnings in force: ")}
          {data.warnings
            .map((w) => `${bi(lang, w.name)}${bi(lang, w.type) ? ` ${bi(lang, w.type)}` : ""}`)
            .join(lang === "zh" ? "、" : ", ")}
        </div>
      ) : (
        <p className="mb-3 inline-block rounded-full bg-[var(--mist)] px-3 py-1 text-sm font-medium text-[var(--accent)]">
          {L("天文台現時無生效警告", "No Observatory warnings in force")}
        </p>
      )}
      {bi(lang, data.warningMessage) && (
        <p className="mb-3 text-sm text-[var(--dim)]">{bi(lang, data.warningMessage)}</p>
      )}

      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <div>
          <div className="text-5xl font-bold tabular-nums leading-none">
            {hko?.temp != null ? `${hko.temp}°` : "—"}
          </div>
          <div className="mt-1 text-sm text-[var(--dim)]">
            {hko ? bi(lang, hko.name) : ""}
            {min != null && max != null
              ? ` · ${L("全港", "Territory")} ${min}–${max}°C`
              : ""}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-5 gap-y-1 text-sm">
          <div>
            <dt className="text-[var(--dim)]">{L("相對濕度", "Humidity")}</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {data.humidity != null ? `${data.humidity}%` : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--dim)]">
              {L("過去一小時雨量", "Rain past hour")}
            </dt>
            <dd className="text-lg font-semibold tabular-nums">
              {rainMax && rainMax.max > 0
                ? `${rainMax.max} mm · ${bi(lang, rainMax.place)}`
                : L("各區無錄得", "None recorded")}
            </dd>
          </div>
          {data.uv && data.uv.value != null && (
            <div>
              <dt className="text-[var(--dim)]">
                {L("紫外線指數", "UV index")} · {bi(lang, data.uv.place)}
              </dt>
              <dd className="text-lg font-semibold tabular-nums">
                {data.uv.value} {bi(lang, data.uv.desc)}
              </dd>
            </div>
          )}
        </dl>
      </div>

      <div className="mt-4 border-t border-[var(--border)] pt-3">
        <h3 className="font-semibold">{bi(lang, data.localForecast.period)}</h3>
        <p className="mt-1 leading-relaxed">{bi(lang, data.localForecast.desc)}</p>
        {bi(lang, data.localForecast.outlook) && (
          <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
            <span className="font-medium">{L("展望：", "Outlook: ")}</span>
            {bi(lang, data.localForecast.outlook)}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => setShowStations((v) => !v)}
        className="mt-3 w-full rounded-lg border border-[var(--border)] py-2 text-sm font-medium text-[var(--accent)]"
        aria-expanded={showStations}
      >
        {showStations
          ? t(lang, "showLess")
          : `${L("各區氣溫", "Temperatures by station")} (${data.stations.length})`}
      </button>
      {showStations && (
        <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
          {data.stations.map((s) => (
            <li key={s.name.en} className="flex justify-between gap-2 py-0.5">
              <span className="min-w-0 truncate">{bi(lang, s.name)}</span>
              <span className="shrink-0 font-semibold tabular-nums">
                {s.temp != null ? `${s.temp}°` : "—"}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-4 font-semibold">{L("九天天氣預報", "9-day forecast")}</h3>
      <ul className="mt-1 divide-y divide-[var(--border)]">
        {(show9 ? data.forecast9 : data.forecast9.slice(0, 3)).map((f) => (
          <li key={f.date} className="py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="shrink-0 whitespace-nowrap font-medium">
                {f.date.slice(4, 6)}/{f.date.slice(6, 8)} {bi(lang, f.week)}
              </span>
              <span className="shrink-0 whitespace-nowrap text-right font-semibold tabular-nums">
                {f.minTemp ?? "—"}–{f.maxTemp ?? "—"}°C
                {f.minRh != null && f.maxRh != null && (
                  <span className="block text-sm font-medium text-[var(--dim)] sm:inline sm:text-base sm:font-semibold sm:text-[var(--text)]">
                    <span className="hidden sm:inline"> · </span>
                    {f.minRh}–{f.maxRh}%
                  </span>
                )}
              </span>
            </div>
            <p className="mt-0.5 text-sm text-[var(--dim)]">{bi(lang, f.weather)}</p>
            <p className="text-sm text-[var(--dim)]">
              {L("風：", "Wind: ")}
              {bi(lang, f.wind)}
            </p>
          </li>
        ))}
      </ul>
      {data.forecast9.length > 3 && (
        <MoreButton
          lang={lang}
          expanded={show9}
          total={data.forecast9.length}
          onClick={() => setShow9((v) => !v)}
        />
      )}
      <WindSection lang={lang} wind={wind ?? null} />
    </div>
  );
}

/* ------------------------------- AQHI ------------------------------- */

export const POLLUTANT_NAMES: { zh: string; en: string }[] = [
  { zh: "二氧化氮 NO₂", en: "Nitrogen dioxide NO₂" },
  { zh: "臭氧 O₃", en: "Ozone O₃" },
  { zh: "二氧化硫 SO₂", en: "Sulphur dioxide SO₂" },
  { zh: "一氧化碳 CO", en: "Carbon monoxide CO" },
  { zh: "可吸入懸浮粒子 PM10", en: "Respirable particles PM10" },
  { zh: "細顆粒物 PM2.5", en: "Fine particles PM2.5" },
];

export function AqhiCard({
  lang,
  data,
  pollutants,
}: {
  lang: Lang;
  data: AqhiData;
  pollutants?: PollutantsData | null;
}) {
  const [openStation, setOpenStation] = useState<string | null>(null);
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const sorted = [...data.stations].sort(
    (a, b) => (b.aqhi ?? -1) - (a.aqhi ?? -1),
  );
  const top = sorted[0];
  const riskLabel = (en: string) => (lang === "zh" ? (RISK_ZH[en] ?? en) : en);
  return (
    <div>
      {top && (
        <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
          <div>
            <div
              className="text-5xl font-bold tabular-nums leading-none"
              style={{ color: RISK_COLORS[top.riskLevel] ?? "var(--text)" }}
            >
              {top.aqhiLabel || "—"}
            </div>
            <div className="mt-1 text-sm text-[var(--dim)]">
              {L("最高：", "Highest: ")}
              {bi(lang, top.name)} · {bi(lang, top.risk)}
            </div>
          </div>
          {data.forecast.length > 0 && (
            <div className="text-sm">
              <div className="text-[var(--dim)]">{L("預測健康風險", "Forecast health risk")}</div>
              <ul className="mt-1 space-y-0.5">
                {data.forecast.map((f, i) => (
                  <li key={i}>
                    {f.date.slice(5)} {f.time === "A.M." ? L("上午", "AM") : L("下午", "PM")} ·{" "}
                    {f.type === "general" ? L("一般", "General") : L("路邊", "Roadside")}：
                    <span className="font-semibold">
                      {f.riskMin === f.riskMax
                        ? riskLabel(f.riskMax)
                        : `${riskLabel(f.riskMin)}–${riskLabel(f.riskMax)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-sm text-[var(--dim)]">
        {pollutants
          ? L("撳監測站睇過去 24 小時污染物濃度（環保署，逐小時）。",
              "Tap a station for past-24-hour pollutant concentrations (EPD, hourly).")
          : L("污染物濃度暫時未能取得。", "Pollutant concentrations are unavailable right now.")}
      </p>
      <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {sorted.map((s) => {
          const pol = pollutants?.stations.find((p) => p.name.en === s.name.en);
          const open = openStation === s.name.en;
          return (
            <li key={s.name.en} className={`rounded-lg bg-[var(--mist)] px-3 py-1.5 ${open ? "sm:col-span-2" : ""}`}>
              <button
                type="button"
                disabled={!pol}
                aria-expanded={open}
                aria-label={L(
                  `${bi(lang, s.name)} AQHI ${s.aqhiLabel}，撳睇污染物濃度`,
                  `${bi(lang, s.name)} AQHI ${s.aqhiLabel}, tap for pollutant concentrations`,
                )}
                onClick={() => setOpenStation(open ? null : s.name.en)}
                className="flex w-full items-center justify-between gap-2 text-left disabled:opacity-100"
              >
                <span className="min-w-0 flex-1 truncate text-sm">
                  {bi(lang, s.name)}
                  <span className="ml-1.5 text-xs text-[var(--dim)]">
                    {s.type === "roadside" ? L("路邊", "Roadside") : L("一般", "General")}
                  </span>
                  {pol && <span aria-hidden className="ml-1 text-xs text-[var(--accent)]">{open ? "▾" : "▸"}</span>}
                </span>
                <span
                  className="shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums text-white"
                  style={{ background: RISK_COLORS[s.riskLevel] ?? "#888" }}
                >
                  {s.aqhiLabel || "—"} {bi(lang, s.risk)}
                </span>
              </button>
              {open && pol && (
                <div className="mt-2 border-t border-[var(--border)] pt-2">
                  <p className="text-xs text-[var(--dim)]">
                    {L(
                      `最新一小時 ${fmtTime(pol.latestTime, lang)}；單位 µg/m³；「—」即該站無量度。右邊細字係過去 24 小時最高。`,
                      `Latest hour ${fmtTime(pol.latestTime, lang)}; unit µg/m³; "—" means not measured at this station. Small figure = past-24h maximum.`,
                    )}
                  </p>
                  <ul className="mt-1 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                    {POLLUTANT_NAMES.map((name, i) => {
                      const vals = pol.hours.map((h) => h.values[i]).filter((v): v is number => v != null);
                      const max24 = vals.length ? Math.max(...vals) : null;
                      return (
                        <li key={name.en} className="flex items-baseline justify-between gap-3 py-1 text-sm">
                          <span className="min-w-0">{bi(lang, name)}</span>
                          <span className="shrink-0 text-right tabular-nums">
                            <span className="font-semibold">{pol.latest[i] ?? "—"}</span>
                            <span className="block text-xs text-[var(--dim)]">
                              {L("24 小時最高", "24h max")} {max24 ?? "—"}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* -------------------------------- A&E -------------------------------- */

export function AeCard({
  lang,
  data,
  places,
  favourites,
  onFavourites,
  toast,
}: CardProps & { data: AeData; places?: PlacesData["hospitals"] | null }) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"t45" | "t3" | "name">("t45");
  const [showAll, setShowAll] = useState(false);

  const shortest = useMemo(() => {
    let best: AeData["hospitals"][number] | null = null;
    for (const h of data.hospitals) {
      if (h.t45p50Min != null && (best?.t45p50Min == null || h.t45p50Min < best.t45p50Min)) {
        best = h;
      }
    }
    return best;
  }, [data]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = data.hospitals.filter(
      (h) =>
        !q ||
        h.name.zh.includes(query.trim()) ||
        h.name.en.toLowerCase().includes(q),
    );
    const by = {
      t45: (a: AeData["hospitals"][number], b: AeData["hospitals"][number]) =>
        (a.t45p50Min ?? 9999) - (b.t45p50Min ?? 9999),
      t3: (a: AeData["hospitals"][number], b: AeData["hospitals"][number]) =>
        (a.t3p50Min ?? 9999) - (b.t3p50Min ?? 9999),
      name: (a: AeData["hospitals"][number], b: AeData["hospitals"][number]) =>
        bi(lang, a.name).localeCompare(bi(lang, b.name), lang === "zh" ? "zh-HK" : "en"),
    }[sort];
    return [...filtered].sort((a, b) => {
      const fa = favourites.hospitals.includes(a.id) ? 0 : 1;
      const fb = favourites.hospitals.includes(b.id) ? 0 : 1;
      return fa - fb || by(a, b);
    });
  }, [data, query, sort, favourites.hospitals, lang]);

  const visible = showAll ? list : list.slice(0, 8);

  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          "第 4／5 類（次緊急／非緊急）半數病人等候時間；醫管局約每 15 分鐘更新。危急個案會優先處理。",
          "Median wait for triage categories 4/5 (semi-urgent / non-urgent); HA updates about every 15 minutes. Critical cases are seen first.",
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="ae-search">
          {L("搜尋醫院", "Search hospitals")}
        </label>
        <input
          id="ae-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={L("搜尋醫院…", "Search hospitals…")}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
        <label className="sr-only" htmlFor="ae-sort">
          {L("排序", "Sort")}
        </label>
        <select
          id="ae-sort"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
        >
          <option value="t45">{L("第4/5類最短", "Shortest Cat 4/5")}</option>
          <option value="t3">{L("第3類最短", "Shortest Cat 3")}</option>
          <option value="name">{L("醫院名稱", "Hospital name")}</option>
        </select>
      </div>
      {list.length === 0 && (
        <p className="mt-3 text-sm text-[var(--dim)]">
          {L("無符合嘅醫院。", "No hospitals match.")}
        </p>
      )}
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {visible.map((h) => {
          const fav = favourites.hospitals.includes(h.id);
          const isShortest = shortest?.id === h.id;
          const matched = matchRoutePlace(h.name, places);
          return (
            <li key={h.id} className="flex items-start gap-1 py-2.5">
              <StarButton
                lang={lang}
                active={fav}
                name={bi(lang, h.name)}
                onToggle={() => {
                  onFavourites({
                    ...favourites,
                    hospitals: toggleInList(favourites.hospitals, h.id),
                  });
                  toast(
                    fav
                      ? L(`已取消收藏 ${h.name.zh}`, `Removed ${h.name.en} from favourites`)
                      : L(`已收藏 ${h.name.zh}`, `Favourited ${h.name.en}`),
                  );
                }}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <PlaceRouteLink
                    lang={lang}
                    place={{
                      name: h.name,
                      address: matched?.address,
                      lat: matched?.lat,
                      lng: matched?.lng,
                    }}
                    appendHongKong
                    className="py-0.5 font-semibold"
                  />
                  {isShortest && (
                    <span
                      className="rounded-full px-2 py-0.5 text-xs font-bold text-white"
                      style={{ background: "#2e9e5b" }}
                    >
                      {L("現時最短", "Shortest now")}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-sm text-[var(--dim)]">
                  {L("第3類", "Cat 3")} {bi(lang, h.t3p50)}（{L("九成半", "95th")} {bi(lang, h.t3p95)}）
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-xl font-bold tabular-nums">{bi(lang, h.t45p50)}</div>
                <div className="text-xs text-[var(--dim)]">
                  {L("第4/5類 · 九成半", "Cat 4/5 · 95th")} {bi(lang, h.t45p95)}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {list.length > 8 && (
        <MoreButton lang={lang} expanded={showAll} total={list.length} onClick={() => setShowAll((v) => !v)} />
      )}
    </div>
  );
}

/* ------------------------------ Boundary ------------------------------ */

export function BoundaryCard({
  lang,
  data,
  places,
  favourites,
  onFavourites,
  toast,
}: CardProps & { data: BoundaryData; places?: PlacesData["controlPoints"] | null }) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [traveller, setTraveller] = useState<"resident" | "visitor">("resident");
  const points = [...data.points].sort((a, b) => {
    const fa = favourites.points.includes(a.code) ? 0 : 1;
    const fb = favourites.points.includes(b.code) ? 0 : 1;
    return fa - fb;
  });
  const toneStyle = (tone: string) =>
    tone === "ok"
      ? { background: "#2e9e5b", color: "#fff" }
      : tone === "warn"
        ? { background: "#e8a13a", color: "#231a05" }
        : tone === "alert"
          ? { background: "#c73e2e", color: "#fff" }
          : { background: "var(--mist)", color: "var(--dim)" };

  const pill = (code: number | null, dirLabel: string) => {
    const q = queueLabel(lang, code, traveller);
    return (
      <span className="inline-flex flex-col items-start gap-0.5">
        <span className="rounded-full px-2.5 py-0.5 text-sm font-bold" style={toneStyle(q.tone)}>
          {dirLabel} {q.label}
        </span>
        {q.band && <span className="pl-1 text-xs text-[var(--dim)]">{q.band}</span>}
      </span>
    );
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={L("旅客類別", "Traveller type")}>
        {(["resident", "visitor"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={traveller === kind}
            onClick={() => {
              setTraveller(kind);
              toast(
                kind === "resident"
                  ? L("顯示香港居民通道", "Showing Hong Kong resident channels")
                  : L("顯示訪客通道", "Showing visitor channels"),
              );
            }}
            className="rounded-full px-4 py-1.5 font-medium"
            style={
              traveller === kind
                ? { background: "var(--accent)", color: "var(--on-accent)" }
                : { background: "var(--mist)", color: "var(--text)" }
            }
          >
            {kind === "resident" ? L("香港居民", "HK residents") : L("訪客", "Visitors")}
          </button>
        ))}
        <span className="text-sm text-[var(--dim)]">
          {L("入境處約每 15 分鐘更新；屬一般評估，唔係準確分鐘", "Immigration updates about every 15 min; general assessment, not exact minutes")}
        </span>
      </div>
      <ul className="mt-3 divide-y divide-[var(--border)]">
        {points.map((p) => {
          const fav = favourites.points.includes(p.code);
          const q = traveller === "resident" ? p.resident : p.visitor;
          const pointBi = { zh: pointName("zh", p.code), en: pointName("en", p.code) };
          const matched = matchRoutePlace(pointBi, places);
          return (
            <li key={p.code} className="flex items-start gap-1 py-2.5">
              <StarButton
                lang={lang}
                active={fav}
                name={pointName(lang, p.code)}
                onToggle={() => {
                  onFavourites({
                    ...favourites,
                    points: toggleInList(favourites.points, p.code),
                  });
                  toast(
                    fav
                      ? L(`已取消收藏 ${pointName("zh", p.code)}`, `Removed ${pointName("en", p.code)} from favourites`)
                      : L(`已收藏 ${pointName("zh", p.code)}`, `Favourited ${pointName("en", p.code)}`),
                  );
                }}
              />
              <div className="min-w-0 flex-1">
                <div>
                  <PlaceRouteLink
                    lang={lang}
                    place={{
                      name: pointBi,
                      query: {
                        zh: `${pointBi.zh}口岸`,
                        en: `${pointBi.en} control point`,
                      },
                      address: matched?.address,
                      lat: matched?.lat,
                      lng: matched?.lng,
                    }}
                    appendHongKong
                    className="py-0.5 font-semibold"
                  />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
                  {pill(q.dep, L("出境", "Out"))}
                  {pill(q.arr, L("入境", "In"))}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------ Parking ------------------------------ */

export function ParkingCard({
  lang,
  data,
  street,
  point,
  districtPresetZh,
  favourites,
  onFavourites,
  toast,
}: CardProps & {
  data: ParkingData;
  street: StreetData | null;
  point: { lat: number; lng: number } | null;
  districtPresetZh: string;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [kind, setKind] = useState<"carpark" | "metered" | "sensor">("carpark");
  const [query, setQuery] = useState("");
  const [district, setDistrict] = useState("");
  const [presetApplied, setPresetApplied] = useState("");
  if (districtPresetZh && districtPresetZh !== presetApplied) {
    setPresetApplied(districtPresetZh);
    setDistrict(districtPresetZh);
  }
  const [sort, setSort] = useState<"vacancy" | "distance" | "name">("vacancy");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [limit, setLimit] = useState(20);

  const districts = useMemo(() => {
    const map = new Map<string, { zh: string; en: string }>();
    for (const p of data.carparks) {
      if (p.district.zh) map.set(p.district.zh, p.district);
    }
    return [...map.values()].sort((a, b) => a.zh.localeCompare(b.zh, "zh-HK"));
  }, [data]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = data.carparks.filter((p) => {
      if (district && p.district.zh !== district) return false;
      if (!q) return true;
      return (
        p.name.zh.includes(query.trim()) ||
        p.name.en.toLowerCase().includes(q) ||
        p.address.zh.includes(query.trim()) ||
        p.address.en.toLowerCase().includes(q) ||
        p.district.zh.includes(query.trim()) ||
        p.district.en.toLowerCase().includes(q)
      );
    });
    const origin = coords ?? point;
    const dist = (p: ParkingData["carparks"][number]) =>
      origin && p.lat != null && p.lng != null
        ? haversineKm(origin.lat, origin.lng, p.lat, p.lng)
        : null;
    return filtered
      .map((p) => ({ p, d: dist(p) }))
      .sort((a, b) => {
        const fa = favourites.carparks.includes(a.p.id) ? 0 : 1;
        const fb = favourites.carparks.includes(b.p.id) ? 0 : 1;
        if (fa !== fb) return fa - fb;
        if (sort === "distance") return (a.d ?? 9999) - (b.d ?? 9999);
        if (sort === "name")
          return bi(lang, a.p.name).localeCompare(bi(lang, b.p.name), lang === "zh" ? "zh-HK" : "en");
        return (b.p.vacancy ?? -1) - (a.p.vacancy ?? -1);
      });
  }, [data, query, district, sort, coords, point, favourites.carparks, lang]);

  const locate = () => {
    if (!("geolocation" in navigator)) {
      toast(L("呢部裝置／瀏覽器唔支援定位，請用搜尋或地區篩選。", "Location is not supported here — please search or filter by district."));
      return;
    }
    setLocating(true);
    toast(L("定位中…請容許位置權限", "Locating… please allow location access"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSort("distance");
        toast(L("已按距離排序（位置只喺裝置上用）", "Sorted by distance (location stays on this device)"));
      },
      (err) => {
        setLocating(false);
        toast(
          err.code === err.PERMISSION_DENIED
            ? L("位置權限被拒。瀏覽器可能攞唔到定位，請用搜尋或地區篩選。", "Location permission denied. The browser may not provide location — please search or filter by district.")
            : L("暫時攞唔到位置，請用搜尋或地區篩選。", "Location unavailable right now — please search or filter by district."),
        );
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  };

  const vacancyStyle = (v: number | null) =>
    v == null
      ? { background: "var(--mist)", color: "var(--dim)" }
      : v === 0
        ? { background: "#c73e2e", color: "#fff" }
        : v < 10
          ? { background: "#e8a13a", color: "#231a05" }
          : { background: "#2e9e5b", color: "#fff" };

  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          `共 ${data.carparks.length} 個停車場（私家車位）。更新頻率因停車場而異，每個都標明最後更新時間。`,
          `${data.carparks.length} car parks (private car spaces). Update frequency varies by car park; each shows its last update.`,
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="parking-search">
          {L("搜尋停車場", "Search car parks")}
        </label>
        <input
          id="parking-search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(20);
          }}
          placeholder={L("搜尋名稱／地址／地區…", "Search name / address / district…")}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
        <button
          type="button"
          onClick={locate}
          disabled={locating}
          className="rounded-lg px-4 py-2 font-medium disabled:opacity-60"
          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
        >
          {locating ? L("定位中…", "Locating…") : L("附近停車場", "Near me")}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={L("泊車類型", "Parking type")}>
        {(
          [
            ["carpark", L("停車場", "Car parks")],
            ["metered", L("咪錶位", "Metered")],
            ["sensor", L("感應器路邊位", "Sensor on-street")],
          ] as ["carpark" | "metered" | "sensor", string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              toast(L(`泊車類型：${label}`, `Parking type: ${label}`));
            }}
            className="rounded-full px-4 py-1.5 font-medium"
            style={
              kind === k
                ? { background: "var(--accent)", color: "var(--on-accent)" }
                : { background: "var(--mist)", color: "var(--text)" }
            }
          >
            {label}
          </button>
        ))}
      </div>
      {kind !== "carpark" &&
        (street ? (
          <div className="mt-3">
            <StreetParkingList
              lang={lang}
              data={street}
              kind={kind}
              query={query}
              districtZh={district}
              point={coords ?? point}
            />
          </div>
        ) : (
          <p className="mt-3 text-sm text-[var(--dim)]">
            {L(
              "路邊泊車位來源暫時攞唔到，停車場資料照常顯示。",
              "On-street parking source is temporarily unavailable; car-park data still works.",
            )}
          </p>
        ))}
      {kind === "carpark" && (
        <>
      <div className="mt-2 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="parking-district">
          {L("地區", "District")}
        </label>
        <select
          id="parking-district"
          value={district}
          onChange={(e) => {
            setDistrict(e.target.value);
            setLimit(20);
          }}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
        >
          <option value="">{L("全部地區", "All districts")}</option>
          {districts.map((d) => (
            <option key={d.zh} value={d.zh}>
              {bi(lang, d)}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="parking-sort">
          {L("排序", "Sort")}
        </label>
        <select
          id="parking-sort"
          value={sort}
          onChange={(e) => {
            const v = e.target.value as typeof sort;
            setSort(v);
            if (v === "distance" && !coords) locate();
          }}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
        >
          <option value="vacancy">{L("空位最多", "Most vacancies")}</option>
          <option value="distance">{L("距離最近", "Nearest")}</option>
          <option value="name">{L("名稱", "Name")}</option>
        </select>
        <span className="self-center text-sm text-[var(--dim)]">
          {L(`顯示 ${Math.min(limit, list.length)} / ${list.length}`, `Showing ${Math.min(limit, list.length)} of ${list.length}`)}
        </span>
      </div>
      {list.length === 0 && (
        <p className="mt-3 text-sm text-[var(--dim)]">{L("無符合嘅停車場。", "No car parks match.")}</p>
      )}
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {list.slice(0, limit).map(({ p, d }) => {
          const fav = favourites.carparks.includes(p.id);
          const age = ageMinutes(p.lastUpdate);
          const stalePark = age != null && age > 120;
          return (
            <li key={p.id} className="flex items-start gap-1 py-2.5">
              <StarButton
                lang={lang}
                active={fav}
                name={bi(lang, p.name)}
                onToggle={() => {
                  onFavourites({
                    ...favourites,
                    carparks: toggleInList(favourites.carparks, p.id),
                  });
                  toast(
                    fav
                      ? L(`已取消收藏 ${p.name.zh}`, `Removed ${p.name.en} from favourites`)
                      : L(`已收藏 ${p.name.zh}`, `Favourited ${p.name.en}`),
                  );
                }}
              />
              <div className="min-w-0 flex-1">
                <div>
                  <PlaceRouteLink lang={lang} place={p} className="py-0.5 font-semibold" />
                </div>
                <div className="mt-0.5 text-sm text-[var(--dim)]">
                  {bi(lang, p.address)}
                  {d != null ? ` · ${d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`}` : ""}
                  {p.height != null ? ` · ${L("限高", "Height limit")} ${p.height} m` : ""}
                  {p.status && p.status !== "OPEN"
                    ? ` · ${p.status === "CLOSED" ? L("已關閉", "Closed") : p.status}`
                    : ""}
                </div>
                <div className="mt-0.5 text-xs" style={{ color: stalePark ? "#c73e2e" : "var(--dim)" }}>
                  {L("空位更新", "Vacancy updated")} {fmtTime(p.lastUpdate, lang)}
                  {stalePark ? ` · ${L("資料較舊，請留意", "older data — take care")}` : ""}
                  {p.ev != null && p.ev > 0 ? ` · EV ${p.ev}` : ""}
                  {p.dis != null && p.dis > 0 ? ` · ${L("傷殘人士位", "Accessible")} ${p.dis}` : ""}
                </div>
              </div>
              <span
                className="shrink-0 rounded-full px-3 py-1 font-bold tabular-nums"
                style={vacancyStyle(p.vacancy)}
                aria-label={
                  p.vacancy == null
                    ? L("空位無資料", "Vacancy unknown")
                    : L(`${p.vacancy} 個空位`, `${p.vacancy} vacancies`)
                }
              >
                {p.vacancy == null ? L("無資料", "N/A") : p.vacancy}
              </span>
            </li>
          );
        })}
      </ul>
      {list.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((v) => v + 30)}
          className="mt-3 w-full rounded-lg border border-[var(--border)] py-2 text-sm font-medium text-[var(--accent)]"
        >
          {t(lang, "showMore")} ({list.length - limit})
        </button>
      )}
        </>
      )}
    </div>
  );
}

/* ------------------------------ Traffic ------------------------------ */

export function TrafficCard({
  lang,
  data,
  roadworks,
  point,
}: {
  lang: Lang;
  data: TrafficData;
  roadworks?: RoadworksData | null;
  point?: { lat: number; lng: number } | null;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? data.messages : data.messages.slice(0, 5);
  return (
    <div>
      {data.messages.length === 0 && (
        <p className="text-[var(--dim)]">
          {L("運輸署現時無特別交通消息。", "No special traffic news from the Transport Department right now.")}
        </p>
      )}
      <ul className="divide-y divide-[var(--border)]">
        {visible.map((m) => (
          <li key={m.id} className="py-2.5">
            <div className="text-xs font-semibold tabular-nums text-[var(--accent)]">
              {fmtTime(m.time, lang)}
            </div>
            <p className="mt-0.5 leading-relaxed">{bi(lang, m.text)}</p>
          </li>
        ))}
      </ul>
      {data.messages.length > 5 && (
        <MoreButton
          lang={lang}
          expanded={showAll}
          total={data.messages.length}
          onClick={() => setShowAll((v) => !v)}
        />
      )}
      <RoadworksSection lang={lang} roadworks={roadworks ?? null} point={point ?? null} />
    </div>
  );
}

/* --------------------------- trend sparkline --------------------------- */

export function Sparkline({
  points,
  lang,
  unit,
  invert = false,
}: {
  points: { recordedAt: string; value: number | null }[];
  lang: Lang;
  unit: string;
  invert?: boolean;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const valid = points.filter(
    (p): p is { recordedAt: string; value: number } => p.value != null,
  );
  if (valid.length < 2) {
    return (
      <p className="text-sm text-[var(--dim)]">
        {L(
          "趨勢記錄累積中——每 15 分鐘記錄一次，夠數據先顯示走勢，唔會補假數據。",
          "Trend history is still building — recorded every 15 minutes; shown once there are enough real points, never back-filled.",
        )}
      </p>
    );
  }
  const values = valid.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 260;
  const h = 48;
  const coords = valid.map((p, i) => {
    const x = (i / (valid.length - 1)) * (w - 8) + 4;
    const y = h - 6 - ((p.value - min) / range) * (h - 14);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const latest = valid.at(-1);
  const hourAgoTarget = latest
    ? new Date(latest.recordedAt).getTime() - 3600 * 1000
    : 0;
  let hourAgo: { recordedAt: string; value: number } | null = null;
  for (const p of valid) {
    if (Math.abs(new Date(p.recordedAt).getTime() - hourAgoTarget) < 20 * 60 * 1000) {
      if (
        !hourAgo ||
        Math.abs(new Date(p.recordedAt).getTime() - hourAgoTarget) <
          Math.abs(new Date(hourAgo.recordedAt).getTime() - hourAgoTarget)
      ) {
        hourAgo = p;
      }
    }
  }
  const delta = latest && hourAgo ? latest.value - hourAgo.value : null;
  const arrow = delta == null || delta === 0 ? "→" : delta > 0 ? "↑" : "↓";
  const good = delta == null || delta === 0 ? null : invert ? delta > 0 : delta < 0;
  return (
    <div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full max-w-xs"
        role="img"
        aria-label={L(
          `趨勢圖：由 ${valid[0]?.value}${unit} 到 ${latest?.value}${unit}，共 ${valid.length} 個記錄點`,
          `Trend chart: from ${valid[0]?.value}${unit} to ${latest?.value}${unit}, ${valid.length} recorded points`,
        )}
      >
        <polyline
          points={coords.join(" ")}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {valid.map((p, i) => {
          const [x = "0", y = "0"] = (coords[i] ?? "0,0").split(",");
          return <circle key={i} cx={x} cy={y} r="2" fill="var(--accent)" />;
        })}
      </svg>
      <p className="text-sm">
        {L("最新", "Latest")} <strong className="tabular-nums">{latest?.value}{unit}</strong>
        {delta != null && hourAgo ? (
          <span style={{ color: good == null ? "var(--dim)" : good ? "#2e9e5b" : "#c73e2e" }}>
            {" "}{arrow} {delta > 0 ? "+" : ""}{Math.round(delta * 10) / 10}{unit}{" "}
            {L("對比約一小時前", "vs about 1 hour ago")} ({fmtClock(hourAgo.recordedAt, lang)})
          </span>
        ) : (
          <span className="text-[var(--dim)]">
            {" "}{L("（未夠一小時記錄，暫時未有對比）", "(less than an hour of history — no comparison yet)")}
          </span>
        )}
      </p>
    </div>
  );
}

/* ------------------------------ rain ------------------------------ */

export function rainAtPoint(
  data: RainData,
  lat: number,
  lng: number,
): { values: (number | null)[]; km: number } | null {
  let best: { values: (number | null)[]; km: number } | null = null;
  for (const point of data.grid) {
    const plat = point[0];
    const plng = point[1];
    if (plat == null || plng == null) continue;
    const km = haversineKm(lat, lng, plat, plng);
    if (!best || km < best.km) best = { values: point.slice(2), km };
  }
  return best;
}

export function rainSummary(
  lang: Lang,
  values: (number | null)[],
  ends: (string | null)[],
): string {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const wet = values.map((v) => (v ?? 0) >= 0.1);
  if (!wet.some(Boolean)) {
    return L(
      "未來兩小時預計無雨，唔使帶遮（臨近預報，唔係保證）。",
      "No rain expected in the next 2 hours — no umbrella needed (nowcast, not a guarantee).",
    );
  }
  const firstWet = wet.indexOf(true);
  const lastWet = wet.lastIndexOf(true);
  const max = Math.max(...values.map((v) => v ?? 0));
  const startLabel = firstWet === 0 ? L("而家", "now") : fmtClock(ends[firstWet - 1] ?? null, lang);
  const stopLabel =
    lastWet === values.length - 1
      ? L("兩小時後仍可能落雨", "rain may continue beyond 2 hours")
      : L(`約 ${fmtClock(ends[lastWet] ?? null, lang)} 停雨`, `easing by about ${fmtClock(ends[lastWet] ?? null, lang)}`);
  return L(
    `預計${startLabel}開始落雨，半小時最多約 ${max} mm，${stopLabel}——帶遮穩陣（臨近預報，唔係保證）。`,
    `Rain expected from ${startLabel}, up to about ${max} mm per half hour, ${stopLabel} — take an umbrella (nowcast, not a guarantee).`,
  );
}

export function RainCard({
  lang,
  data,
  point,
  pointLabel,
}: {
  lang: Lang;
  data: RainData;
  point: { lat: number; lng: number } | null;
  pointLabel: string;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const local = point ? rainAtPoint(data, point.lat, point.lng) : null;
  const values = local ? local.values : data.steps.map((s) => s.territoryMax);
  const ends = data.steps.map((s) => s.end);
  const maxBar = Math.max(1, ...values.map((v) => v ?? 0));
  return (
    <div>
      <p className="font-medium leading-relaxed">
        {rainSummary(lang, values, ends)}
      </p>
      <p className="mt-1 text-sm text-[var(--dim)]">
        {local
          ? L(
              `以${pointLabel}最近格點計（約 ${fmtKm(local.km, lang)} 外，格點約 2 公里）`,
              `Nearest grid point to ${pointLabel} (about ${fmtKm(local.km, lang)} away; grid ≈2 km)`,
            )
          : L(
              "未揀地區，顯示全港格點最大值；喺「我的地區」揀區或定位會本地化。",
              "No district chosen — showing the territory-wide grid maximum; pick a district or locate in My District to localise.",
            )}
      </p>
      <ul className="mt-3 space-y-1.5" aria-label={L("未來兩小時每半小時雨量", "Half-hourly rainfall, next 2 hours")}>
        {data.steps.map((step, i) => {
          const v = values[i] ?? 0;
          return (
            <li key={i} className="flex items-center gap-2 text-sm">
              <span className="w-20 shrink-0 tabular-nums text-[var(--dim)]">
                {L("至", "to")} {fmtClock(step.end, lang)}
              </span>
              <span
                className="h-4 rounded"
                style={{
                  width: `${Math.max(2, (v / maxBar) * 55)}%`,
                  background: v >= 0.1 ? "#2a7fa8" : "var(--mist)",
                }}
                aria-hidden
              />
              <span className="font-semibold tabular-nums">{v} mm</span>
              <span className="text-[var(--dim)]">
                {v >= 2.5
                  ? L("大雨", "heavy")
                  : v >= 0.5
                    ? L("中雨", "moderate")
                    : v >= 0.1
                      ? L("微雨", "light")
                      : L("無雨", "dry")}
                {" · "}
                {L(`全港 ${step.wetPct}% 格點有雨`, `${step.wetPct}% of HK grid wet`)}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-sm text-[var(--dim)]">
        {L(
          "天文台網格降雨臨近預報，每 12 分鐘更新，未來兩小時每半小時累計雨量。係預測，唔係保證。",
          "HKO gridded rainfall nowcast, updated every 12 minutes: half-hourly accumulated rainfall for the next 2 hours. A forecast, not a guarantee.",
        )}
      </p>
    </div>
  );
}

/* ----------------------------- driving ----------------------------- */

export function DrivingCard({
  lang,
  journey,
  cctv,
  tdas,
  favourites,
  onFavourites,
  toast,
  dataSaver,
  point,
}: CardProps & {
  journey: JourneyData | null;
  cctv: CctvData | null;
  tdas?: TdasData | null;
  dataSaver: boolean;
  point: { lat: number; lng: number } | null;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [query, setQuery] = useState("");
  const [showAllRoutes, setShowAllRoutes] = useState(false);
  const [camQuery, setCamQuery] = useState("");
  const [loadedCams, setLoadedCams] = useState<string[]>([]);
  const [camTick, setCamTick] = useState(0);

  const routes = useMemo(() => {
    if (!journey) return [];
    const q = query.trim().toLowerCase();
    const filtered = journey.routes.filter(
      (r) =>
        !q ||
        r.from.zh.includes(query.trim()) ||
        r.to.zh.includes(query.trim()) ||
        r.from.en.toLowerCase().includes(q) ||
        r.to.en.toLowerCase().includes(q),
    );
    return [...filtered].sort((a, b) => {
      const fa = favourites.journey.includes(a.id) ? 0 : 1;
      const fb = favourites.journey.includes(b.id) ? 0 : 1;
      if (fa !== fb) return fa - fb;
      return (b.minutes ?? -1) - (a.minutes ?? -1);
    });
  }, [journey, query, favourites.journey]);

  const cameras = useMemo(() => {
    if (!cctv) return [];
    const q = camQuery.trim().toLowerCase();
    const filtered = cctv.cameras.filter(
      (c) =>
        !q ||
        c.desc.zh.includes(camQuery.trim()) ||
        c.desc.en.toLowerCase().includes(q) ||
        c.district.zh.includes(camQuery.trim()) ||
        c.district.en.toLowerCase().includes(q),
    );
    return [...filtered]
      .map((c) => ({
        c,
        km:
          point && c.lat != null && c.lng != null
            ? haversineKm(point.lat, point.lng, c.lat, c.lng)
            : null,
      }))
      .sort((a, b) => {
        const fa = favourites.cctv.includes(a.c.key) ? 0 : 1;
        const fb = favourites.cctv.includes(b.c.key) ? 0 : 1;
        if (fa !== fb) return fa - fb;
        if (a.km != null && b.km != null) return a.km - b.km;
        return 0;
      });
  }, [cctv, camQuery, favourites.cctv, point]);

  const colourMeta = (colour: number) =>
    colour === 1
      ? { bg: "#c73e2e", label: L("擠塞", "Congested") }
      : colour === 2
        ? { bg: "#e8a13a", label: L("緩慢", "Slow") }
        : colour === 3
          ? { bg: "#2e9e5b", label: L("暢順", "Smooth") }
          : { bg: "var(--mist)", label: L("不適用", "N/A") };

  const favCams = cameras.filter(({ c }) => favourites.cctv.includes(c.key));

  return (
    <div>
      <h3 className="font-semibold">{L("主要幹道同過海隧道行車時間", "Journey times: major roads & cross-harbour tunnels")}</h3>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {L(
          "運輸署行車時間顯示器平均行車時間，每兩分鐘更新。顏色同時有文字標籤，唔只靠顏色。",
          "Average journey times from Transport Department indicators, updated every 2 minutes. Colours always come with text labels.",
        )}
      </p>
      {!journey && <p className="mt-2 text-sm text-[var(--dim)]">{t(lang, "noData")}</p>}
      {journey && (
        <>
          <label className="sr-only" htmlFor="journey-search">
            {L("搜尋路線", "Search routes")}
          </label>
          <input
            id="journey-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L("搜尋起點／目的地，例如：紅磡海底隧道…", "Search origin / destination, e.g. Cross Harbour Tunnel…")}
            className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          />
          <ul className="mt-2 divide-y divide-[var(--border)]">
            {(showAllRoutes ? routes : routes.slice(0, 8)).map((r) => {
              const fav = favourites.journey.includes(r.id);
              const meta = colourMeta(r.colour);
              return (
                <li key={r.id} className="flex items-start gap-1 py-2">
                  <StarButton
                    lang={lang}
                    active={fav}
                    name={`${bi(lang, r.from)} → ${bi(lang, r.to)}`}
                    onToggle={() => {
                      onFavourites({
                        ...favourites,
                        journey: toggleInList(favourites.journey, r.id),
                      });
                      toast(
                        fav
                          ? L("已取消收藏呢條路線", "Route removed from favourites")
                          : L("已收藏呢條路線", "Route favourited"),
                      );
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">
                      {bi(lang, r.from)} → {bi(lang, r.to)}
                    </div>
                    <div className="text-xs text-[var(--dim)]">
                      {L("擷取", "Captured")} {fmtClock(r.capture, lang)}
                    </div>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-sm font-bold text-white"
                    style={{ background: meta.bg, color: r.colour === 2 ? "#231a05" : undefined }}
                  >
                    {r.minutes != null ? `${r.minutes} ${L("分鐘", "min")}` : "—"} · {meta.label}
                  </span>
                </li>
              );
            })}
          </ul>
          {routes.length > 8 && (
            <MoreButton
              lang={lang}
              expanded={showAllRoutes}
              total={routes.length}
              onClick={() => setShowAllRoutes((v) => !v)}
            />
          )}
        </>
      )}

      <TdasSection lang={lang} tdas={tdas ?? null} />
      <h3 className="mt-5 font-semibold">{L("路況快拍 CCTV", "Traffic camera snapshots")}</h3>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {L(
          `共 ${cctv?.cameras.length ?? 0} 部鏡頭，快拍約每兩分鐘更新。${dataSaver ? "慳數據模式開咗：圖片唔會自動載入，㩒「載入快拍」先載入。" : "收藏嘅鏡頭會自動載入，其餘㩒先載入，慳數據。"}`,
          `${cctv?.cameras.length ?? 0} cameras; snapshots update about every 2 minutes. ${dataSaver ? "Data saver is on: images never auto-load — tap Load snapshot." : "Favourite cameras load automatically; others load on tap to save data."}`,
        )}
      </p>
      {!cctv && <p className="mt-2 text-sm text-[var(--dim)]">{t(lang, "noData")}</p>}
      {cctv && (
        <>
          <div className="mt-2 flex flex-wrap gap-2">
            <label className="sr-only" htmlFor="cctv-search">
              {L("搜尋鏡頭", "Search cameras")}
            </label>
            <input
              id="cctv-search"
              value={camQuery}
              onChange={(e) => setCamQuery(e.target.value)}
              placeholder={L("搜尋鏡頭位置／地區…", "Search camera location / district…")}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            />
            <button
              type="button"
              onClick={() => {
                setCamTick((v) => v + 1);
                toast(L("快拍重新載入中…", "Reloading snapshots…"));
              }}
              className="rounded-lg border border-[var(--border)] px-3 py-2 font-medium"
            >
              {L("重新載入快拍", "Reload snapshots")}
            </button>
          </div>
          {favCams.length === 0 && (
            <p className="mt-2 text-sm text-[var(--dim)]">
              {L("未收藏鏡頭——喺下面㩒 ☆ 收藏常用路段。", "No favourite cameras yet — tap ☆ below to save your usual roads.")}
            </p>
          )}
          <ul className="mt-2 space-y-3">
            {cameras.slice(0, 12).map(({ c, km }) => {
              const fav = favourites.cctv.includes(c.key);
              const shouldLoad = loadedCams.includes(c.key) || (fav && !dataSaver);
              return (
                <li key={c.key} className="rounded-xl bg-[var(--mist)] px-3 py-2.5">
                  <div className="flex items-start gap-1">
                    <StarButton
                      lang={lang}
                      active={fav}
                      name={bi(lang, c.desc)}
                      onToggle={() => {
                        onFavourites({
                          ...favourites,
                          cctv: toggleInList(favourites.cctv, c.key),
                        });
                        toast(
                          fav
                            ? L(`已取消收藏鏡頭 ${c.key}`, `Camera ${c.key} removed from favourites`)
                            : L(`已收藏鏡頭 ${c.key}`, `Camera ${c.key} favourited`),
                        );
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{bi(lang, c.desc)}</div>
                      <div className="text-xs text-[var(--dim)]">
                        {bi(lang, c.district)} · {c.key}
                        {km != null ? ` · ${fmtKm(km, lang)}` : ""}
                      </div>
                    </div>
                  </div>
                  {shouldLoad ? (
                    <img
                      src={`${c.url}?t=${camTick}`}
                      alt={L(`路況快拍：${c.desc.zh}`, `Traffic snapshot: ${c.desc.en}`)}
                      loading="lazy"
                      className="mt-2 w-full max-w-sm rounded-lg"
                      onLoad={() => toast(L(`快拍 ${c.key} 已載入`, `Snapshot ${c.key} loaded`))}
                      onError={() =>
                        toast(
                          L(
                            `快拍 ${c.key} 載入失敗，鏡頭可能暫時無影像。`,
                            `Snapshot ${c.key} failed to load — the camera may be temporarily unavailable.`,
                          ),
                        )
                      }
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setLoadedCams((prev) => [...prev, c.key]);
                        toast(L(`載入快拍 ${c.key} 中…`, `Loading snapshot ${c.key}…`));
                      }}
                      className="mt-2 rounded-lg px-4 py-2 font-medium"
                      style={{ background: "var(--accent)", color: "var(--on-accent)" }}
                      aria-label={`${L("載入快拍", "Load snapshot")} ${bi(lang, c.desc)}`}
                    >
                      {L("載入快拍", "Load snapshot")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {cameras.length > 12 && (
            <p className="mt-2 text-sm text-[var(--dim)]">
              {L(
                `顯示首 12 部（共 ${cameras.length} 部符合），用搜尋收窄。`,
                `Showing first 12 of ${cameras.length} matches — search to narrow down.`,
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------ water ------------------------------ */

export function WaterCard({
  lang,
  data,
  activeDistrictKeywords,
}: {
  lang: Lang;
  data: WaterData;
  activeDistrictKeywords: string[];
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [query, setQuery] = useState("");
  const [district, setDistrict] = useState("");
  const [showAll, setShowAll] = useState(false);
  const districts = useMemo(() => {
    const byEn = new Map<string, { zh: string; en: string }>();
    for (const n of data.notices) {
      if (n.district.en) byEn.set(n.district.en, n.district);
    }
    return [...byEn.values()].sort((a, b) => a.en.localeCompare(b.en));
  }, [data]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.notices.filter((n) => {
      if (district && n.district.en !== district) return false;
      if (!q) return true;
      return n.raw.toLowerCase().includes(q);
    });
  }, [data, query, district]);
  const mine = activeDistrictKeywords.length
    ? data.notices.filter(
        (n) => n.active && activeDistrictKeywords.some((k) => n.raw.includes(k)),
      )
    : [];
  const activeCount = data.notices.filter((n) => n.active).length;
  const shown = showAll ? list : list.slice(0, 20);
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {data.route === "snapshot"
          ? L(
              `水務署暫停供水通告（原檔每五分鐘更新）。現顯示 GitHub 快照版本（${fmtTime(data.archiveTime, lang)}），唔係即時；現正停水／未開始嘅排最前。摘要只會喺影響你儲存地區時先提醒。`,
              `Water Supplies Department suspension notices (source file updates every 5 minutes). This shows the GitHub snapshot version (${fmtTime(data.archiveTime, lang)}) — not real-time. Current/upcoming suspensions are listed first. The summary only flags notices affecting your saved districts.`,
            )
          : data.route === "archive"
          ? L(
              `水務署暫停供水通告（原檔每五分鐘更新）。水務署主機暫時連唔上，現顯示 DATA.GOV.HK 歷史檔案最新版本（${fmtTime(data.archiveTime, lang)}），唔係即時；現正停水／未開始嘅排最前。摘要只會喺影響你儲存地區時先提醒。`,
              `Water Supplies Department suspension notices (source file updates every 5 minutes). The WSD host is currently unreachable, so this shows the latest DATA.GOV.HK Historical Archive version (${fmtTime(data.archiveTime, lang)}) — not real-time. Current/upcoming suspensions are listed first. The summary only flags notices affecting your saved districts.`,
            )
          : L(
              "水務署暫停供水通告，每五分鐘更新。現正停水／未開始嘅排最前。摘要只會喺影響你儲存地區時先提醒。",
              "Water Supplies Department suspension notices, updated every 5 minutes. Current/upcoming suspensions are listed first. The summary only flags notices affecting your saved districts.",
            )}
      </p>
      <p className="mt-1 text-sm font-medium">
        {L(
          `共 ${data.notices.length} 則，其中 ${activeCount} 則現正停水或未開始。`,
          `${data.notices.length} notice(s), ${activeCount} current or upcoming.`,
        )}
      </p>
      {mine.length > 0 && (
        <p
          className="mt-2 rounded-xl px-3 py-2 font-semibold"
          style={{ background: "#e8a13a", color: "#231a05" }}
          role="alert"
        >
          ⚠ {L(`你地區有 ${mine.length} 則現正／即將停水通告`, `${mine.length} current/upcoming suspension notice(s) in your district`)}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="water-search">
          {L("搜尋停水通告", "Search suspension notices")}
        </label>
        <input
          id="water-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={L("搜尋地址／地區…", "Search address / district…")}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
        {districts.length > 0 && (
          <>
            <label className="sr-only" htmlFor="water-district">
              {L("地區", "District")}
            </label>
            <select
              id="water-district"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
            >
              <option value="">{L("全部地區", "All districts")}</option>
              {districts.map((d) => (
                <option key={d.en} value={d.en}>
                  {bi(lang, d)}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {list.length === 0 ? (
        <p className="mt-3 text-[var(--dim)]">
          {data.notices.length === 0
            ? L("現時無暫停供水通告。", "No water suspension notices right now.")
            : L("無符合嘅通告。", "No notices match.")}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--border)]">
          {shown.map((n) => (
            <li key={n.id} className={`py-2.5 ${n.active ? "" : "opacity-60"}`}>
              <div className="font-medium">
                {bi(lang, n.address) || n.raw}
                {n.active && (
                  <span
                    className="ml-2 rounded-full px-2 py-0.5 text-xs font-semibold"
                    style={{ background: "#e8a13a", color: "#231a05" }}
                  >
                    {bi(lang, n.status)}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-sm text-[var(--dim)]">
                {[
                  bi(lang, n.district),
                  bi(lang, n.type),
                  bi(lang, n.cause),
                  n.start && `${L("由", "from")} ${n.start}`,
                  n.end
                    ? `${L("恢復", "resumed")} ${n.end}`
                    : n.active
                      ? L("恢復時間未定", "resumption time not yet known")
                      : "",
                  !n.active && bi(lang, n.status),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.length > 20 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-2 rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm font-medium"
          aria-expanded={showAll}
        >
          {showAll
            ? L("收起", "Show fewer")
            : L(`顯示全部 ${list.length} 則`, `Show all ${list.length} notices`)}
        </button>
      )}
    </div>
  );
}

/* ----------------------------- outdoors ----------------------------- */

export function OutdoorsCard({
  lang,
  data,
  weather,
  wind,
}: {
  lang: Lang;
  data: OutdoorsData;
  weather: WeatherData | null;
  wind?: WindData | null;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const uv = weather?.uv;
  const sortedExtremes = [...data.extremes].sort((a, b) => a.time.localeCompare(b.time));
  const labelled = sortedExtremes.map((e, i) => {
    const prev = sortedExtremes[i - 1];
    const next = sortedExtremes[i + 1];
    const isHigh =
      (e.height ?? 0) >= (prev?.height ?? -99) && (e.height ?? 0) >= (next?.height ?? -99);
    return { ...e, isHigh };
  });
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-[var(--mist)] px-3 py-2.5">
          <div className="text-sm text-[var(--dim)]">{L("紫外線指數", "UV index")}</div>
          <div className="text-2xl font-bold tabular-nums">
            {uv?.value != null ? uv.value : "—"}
          </div>
          <div className="text-xs text-[var(--dim)]">
            {uv?.value != null
              ? `${bi(lang, uv.place)} · ${bi(lang, uv.desc)}`
              : L("朝早 7 點至傍晚 6 點每 15 分鐘公布，現時無讀數", "Published 07:00–18:00 every 15 min; no reading now")}
          </div>
        </div>
        <div className="rounded-xl bg-[var(--mist)] px-3 py-2.5">
          <div className="text-sm text-[var(--dim)]">{L("日出", "Sunrise")}</div>
          <div className="text-2xl font-bold tabular-nums">{data.sunToday?.rise ?? "—"}</div>
          <div className="text-xs text-[var(--dim)]">
            {L("聽日", "Tomorrow")} {data.sunTomorrow?.rise ?? "—"}
          </div>
        </div>
        <div className="rounded-xl bg-[var(--mist)] px-3 py-2.5">
          <div className="text-sm text-[var(--dim)]">{L("日落", "Sunset")}</div>
          <div className="text-2xl font-bold tabular-nums">{data.sunToday?.set ?? "—"}</div>
          <div className="text-xs text-[var(--dim)]">
            {L("聽日", "Tomorrow")} {data.sunTomorrow?.set ?? "—"}
          </div>
        </div>
        <div className="rounded-xl bg-[var(--mist)] px-3 py-2.5">
          <div className="text-sm text-[var(--dim)]">{L("鰂魚涌潮汐預報", "Quarry Bay tide forecast")}</div>
          <ul className="mt-1 space-y-0.5 text-sm">
            {labelled.map((e, i) => (
              <li key={i} className="tabular-nums">
                {e.isHigh ? L("滿潮", "High") : L("乾潮", "Low")} {e.time}
                {e.height != null ? ` · ${e.height} m` : ""}
              </li>
            ))}
            {labelled.length === 0 && <li>—</li>}
          </ul>
        </div>
      </div>
      <h3 className="mt-4 font-semibold">{L("最新實測潮高", "Latest measured tide heights")}</h3>
      <p className="text-sm text-[var(--dim)]">
        {L("天文台每五分鐘更新。", "Observatory updates every 5 minutes.")}
      </p>
      <ul className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {data.stations.map((s) => (
          <li
            key={s.name.en}
            className="flex items-center justify-between gap-2 rounded-lg bg-[var(--mist)] px-3 py-1.5 text-sm"
          >
            <span className="min-w-0">{bi(lang, s.name)}</span>
            <span className="shrink-0 font-semibold tabular-nums">
              {s.height != null ? `${s.height} m` : L("無讀數", "no reading")}
            </span>
          </li>
        ))}
      </ul>
      <WindSection lang={lang} wind={wind ?? null} />
    </div>
  );
}

/* ------------------------------- food ------------------------------- */

export function FoodCard({
  lang,
  data,
  lastSeenAt,
  onMarkSeen,
  toast,
}: {
  lang: Lang;
  data: FoodData;
  lastSeenAt: string | null;
  onMarkSeen: () => void;
  toast: (msg: string) => void;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [showAll, setShowAll] = useState(false);
  const isNew = (date: string | null) =>
    Boolean(date && lastSeenAt && date > lastSeenAt);
  const newCount = data.alerts.filter((a) => isNew(a.date)).length;
  const visible = showAll ? data.alerts : data.alerts.slice(0, 5);
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          "食物安全中心食物／致敏物警報。",
          "Centre for Food Safety food / allergy alerts.",
        )}
        {lastSeenAt
          ? L(
              `上次睇完之後新增 ${newCount} 則。`,
              ` ${newCount} new since you last looked.`,
            )
          : L("第一次睇，㩒「標記已睇」之後新增嘅會標明。", " First visit — after Mark as seen, new alerts are flagged.")}
      </p>
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {visible.map((a) => (
          <li key={a.id} className="py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold tabular-nums text-[var(--accent)]">
                {fmtTime(a.date, lang)}
              </span>
              {isNew(a.date) && (
                <span
                  className="rounded-full px-2 py-0.5 text-xs font-bold text-white"
                  style={{ background: "#c73e2e" }}
                >
                  {L("新增", "NEW")}
                </span>
              )}
            </div>
            <a
              href={bi(lang, a.link)}
              target="_blank"
              rel="noreferrer"
              className="mt-0.5 block font-medium text-[var(--accent)] underline"
            >
              {bi(lang, a.title)}
            </a>
            {bi(lang, a.desc) && (
              <p className="mt-0.5 text-sm text-[var(--dim)]">
                {bi(lang, a.desc).slice(0, 220)}
                {bi(lang, a.desc).length > 220 ? "…" : ""}
              </p>
            )}
          </li>
        ))}
      </ul>
      {data.alerts.length > 5 && (
        <MoreButton
          lang={lang}
          expanded={showAll}
          total={data.alerts.length}
          onClick={() => setShowAll((v) => !v)}
        />
      )}
      <button
        type="button"
        onClick={() => {
          onMarkSeen();
          toast(L("已標記全部食物警報為已睇", "All food alerts marked as seen"));
        }}
        className="mt-3 rounded-full border border-[var(--border)] px-4 py-2 font-medium"
      >
        {L("標記已睇", "Mark as seen")}
      </button>
    </div>
  );
}

/* -------------------------------- EV -------------------------------- */

export function EvCard({
  lang,
  data,
  point,
}: {
  lang: Lang;
  data: EvData;
  point: { lat: number; lng: number } | null;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [query, setQuery] = useState("");
  const [district, setDistrict] = useState("");
  const districts = useMemo(() => {
    const map = new Map<string, { zh: string; en: string }>();
    for (const c of data.chargers) {
      if (c.district.en) map.set(c.district.en, c.district);
    }
    return [...map.values()].sort((a, b) => a.en.localeCompare(b.en));
  }, [data]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.chargers
      .filter((c) => {
        if (district && c.district.en !== district) return false;
        if (!q) return true;
        return (
          c.name.zh.includes(query.trim()) ||
          c.name.en.toLowerCase().includes(q) ||
          c.address.zh.includes(query.trim()) ||
          c.address.en.toLowerCase().includes(q)
        );
      })
      .map((c) => ({
        c,
        km:
          point && c.lat != null && c.lng != null
            ? haversineKm(point.lat, point.lng, c.lat, c.lng)
            : null,
      }))
      .sort((a, b) => {
        if (a.km != null && b.km != null) return a.km - b.km;
        return b.c.total - a.c.total;
      });
  }, [data, query, district, point]);
  return (
    <div>
      <p
        className="rounded-xl px-3 py-2 text-sm font-medium"
        style={{ background: "#e8a13a", color: "#231a05" }}
        role="note"
      >
        ⚠{" "}
        {L(
          "只係位置參考：環保署清單每季更新，全港無完整即時空位數據，唔好當即時可用。",
          "Location reference only: the EPD list updates quarterly and there is no complete territory-wide live occupancy — do not treat this as live availability.",
        )}
      </p>
      <p className="mt-2 text-sm text-[var(--dim)]">
        {L(
          `共 ${data.chargers.length} 個公眾充電站位置。`,
          `${data.chargers.length} public charging locations.`,
        )}
        {point
          ? L("已按距離排序。", " Sorted by distance.")
          : L("揀地區或定位後可按距離排。", " Pick a district or locate to sort by distance.")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="ev-search">
          {L("搜尋充電站", "Search chargers")}
        </label>
        <input
          id="ev-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={L("搜尋名稱／地址…", "Search name / address…")}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
        <label className="sr-only" htmlFor="ev-district">
          {L("地區", "District")}
        </label>
        <select
          id="ev-district"
          value={district}
          onChange={(e) => setDistrict(e.target.value)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
        >
          <option value="">{L("全部地區", "All districts")}</option>
          {districts.map((d) => (
            <option key={d.en} value={d.en}>
              {bi(lang, d)}
            </option>
          ))}
        </select>
      </div>
      {list.length === 0 && (
        <p className="mt-3 text-sm text-[var(--dim)]">{L("無符合嘅充電站。", "No chargers match.")}</p>
      )}
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {list.slice(0, 15).map(({ c, km }) => (
          <li key={c.id} className="flex items-start gap-2 py-2.5">
            <div className="min-w-0 flex-1">
              <div>
                <PlaceRouteLink lang={lang} place={c} className="py-0.5 font-semibold" />
              </div>
              <div className="mt-0.5 text-sm text-[var(--dim)]">
                {bi(lang, c.address)}
                {km != null ? ` · ${fmtKm(km, lang)}` : ""}
              </div>
              {c.breakdown.length > 0 && (
                <div className="mt-0.5 text-xs text-[var(--dim)]">
                  {c.breakdown
                    .map(
                      (b) =>
                        `${lang === "zh" ? b.type.replace(/^STANDARD\b/, "標準").replace(/^MEDIUM\b/, "中速").replace(/^QUICK\b/, "快速").replace(/^FAST\b/, "高速") : b.type}: ${b.count}`,
                    )
                    .join(" · ")}
                </div>
              )}
            </div>
            <span className="shrink-0 rounded-full bg-[var(--mist)] px-3 py-1 font-bold tabular-nums">
              {c.total} {L("個充電器", "chargers")}
            </span>
          </li>
        ))}
      </ul>
      {list.length > 15 && (
        <p className="mt-2 text-sm text-[var(--dim)]">
          {L(`顯示首 15 個，共 ${list.length} 個符合。`, `Showing first 15 of ${list.length} matches.`)}
        </p>
      )}
    </div>
  );
}

/* ------------------------------- beach ------------------------------- */

export function BeachCard({ lang, data }: { lang: Lang; data: BeachData }) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const gradeMeta = (grade: number | null) =>
    grade === 1
      ? { bg: "#2e9e5b", icon: "✓" }
      : grade === 2
        ? { bg: "#7fb069", icon: "✓" }
        : grade === 3
          ? { bg: "#e8a13a", icon: "!" }
          : grade === 4
            ? { bg: "#c73e2e", icon: "✕" }
            : { bg: "#888", icon: "?" };
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          "環保署泳灘水質等級，抽樣後 48 小時內公布，唔係即時水質。等級按最近五次抽樣大腸桿菌幾何平均數計；四級即上次讀數超標，應避免落水。",
          "EPD beach grading, posted within 48 hours after sampling — not real-time. Grades use the geometric mean of E. coli counts from the five most recent samples; Grade 4 means the last reading exceeded the threshold — avoid swimming.",
        )}
      </p>
      <ul className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {data.beaches.map((b) => {
          const meta = gradeMeta(b.grade);
          return (
            <li
              key={b.id}
              className="flex items-center justify-between gap-2 rounded-lg bg-[var(--mist)] px-3 py-2"
            >
              <PlaceRouteLink
                lang={lang}
                place={b}
                appendHongKong
                className="min-w-0 py-0.5 font-medium"
              />
              <span
                className="shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold text-white"
                style={{ background: meta.bg }}
              >
                {meta.icon} {b.grade != null ? `${L("第", "Grade ")}${b.grade}${L("級", "")}` : "—"}
                {bi(lang, b.label) ? ` · ${bi(lang, b.label)}` : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-sm text-[var(--dim)]">
        {L(
          `環保署現時公布 ${data.beaches.length} 個泳灘等級（泳季外較少）。公眾泳池即時人流未喺 DATA.GOV.HK 核實到可靠官方來源，所以無加入，唔會扮有。`,
          `EPD currently publishes grades for ${data.beaches.length} beaches (fewer outside the swimming season). Public-pool live occupancy has no verified official source on DATA.GOV.HK, so it is omitted rather than faked.`,
        )}
      </p>
    </div>
  );
}

/* ------------------------------- health ------------------------------- */

export function HealthCard({ lang, data }: { lang: Lang; data: HealthData }) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const [specialty, setSpecialty] = useState("");
  const specialties = useMemo(() => {
    const map = new Map<string, { zh: string; en: string }>();
    for (const r of data.sop) map.set(r.specialty.en, r.specialty);
    return [...map.values()];
  }, [data]);
  const rows = data.sop.filter(
    (r) => !specialty || r.specialty.en === specialty,
  );
  const flu = data.flu;
  const delta = (now: number | null, prev: number | null) =>
    now != null && prev != null
      ? `${now > prev ? "↑" : now < prev ? "↓" : "→"} ${L("上周", "prev")} ${prev}`
      : "";
  return (
    <div>
      <h3 className="font-semibold">{L("專科門診新症輪候", "Specialist outpatient new-case waits")}</h3>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {L(
          `醫院管理局每季公布（1、4、7、10 月）。統計期 ${data.sopFrom ?? "—"} 至 ${data.sopTo ?? "—"}，按醫院聯網同專科分。`,
          `Hospital Authority, published quarterly (Jan/Apr/Jul/Oct). Period ${data.sopFrom ?? "—"} to ${data.sopTo ?? "—"}, by cluster and specialty.`,
        )}
      </p>
      <label className="sr-only" htmlFor="sop-specialty">
        {L("專科", "Specialty")}
      </label>
      <select
        id="sop-specialty"
        value={specialty}
        onChange={(e) => setSpecialty(e.target.value)}
        className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
      >
        <option value="">{L("全部專科", "All specialties")}</option>
        {specialties.map((s) => (
          <option key={s.en} value={s.en}>
            {bi(lang, s)}
          </option>
        ))}
      </select>
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {rows.slice(0, 24).map((r, i) => (
          <li key={i} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
            <span className="min-w-0 flex-1">
              <strong>{bi(lang, r.specialty)}</strong> · {bi(lang, r.cluster)}
              <span className="block text-xs text-[var(--dim)]">{bi(lang, r.category)}</span>
            </span>
            <span className="shrink-0 whitespace-nowrap text-right font-semibold tabular-nums">{bi(lang, r.value)}</span>
          </li>
        ))}
      </ul>
      {rows.length > 24 && (
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L(`顯示首 24 行，共 ${rows.length} 行；揀專科收窄。`, `Showing first 24 of ${rows.length} rows; pick a specialty to narrow.`)}
        </p>
      )}

      <h3 className="mt-5 font-semibold">{L("流感速遞（每周）", "Flu Express (weekly)")}</h3>
      {flu ? (
        <div>
          <p className="text-sm text-[var(--dim)]">
            {L(
              `衞生防護中心第 ${flu.week} 周（${flu.from} 至 ${flu.to}）。`,
              `Centre for Health Protection week ${flu.week} (${flu.from} to ${flu.to}).`,
            )}
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[var(--mist)] px-3 py-2.5">
              <dt className="text-sm text-[var(--dim)]">
                {L("家庭醫學診所流感樣求診率（每千人次）", "ILI consultation rate, family medicine clinics (per 1,000)")}
              </dt>
              <dd className="text-xl font-bold tabular-nums">
                {flu.iliFmc ?? "—"}{" "}
                <span className="text-sm font-medium text-[var(--dim)]">
                  {delta(flu.iliFmc, flu.iliFmcPrev)}
                </span>
              </dd>
            </div>
            <div className="rounded-xl bg-[var(--mist)] px-3 py-2.5">
              <dt className="text-sm text-[var(--dim)]">
                {L("私家醫生流感樣求診率（每千人次）", "ILI rate, private practitioners (per 1,000)")}
              </dt>
              <dd className="text-xl font-bold tabular-nums">
                {flu.iliPmp ?? "—"}{" "}
                <span className="text-sm font-medium text-[var(--dim)]">
                  {delta(flu.iliPmp, flu.iliPmpPrev)}
                </span>
              </dd>
            </div>
            <div className="rounded-xl bg-[var(--mist)] px-3 py-2.5">
              <dt className="text-sm text-[var(--dim)]">
                {L("呼吸道樣本流感陽性率", "Influenza positivity in respiratory specimens")}
              </dt>
              <dd className="text-xl font-bold tabular-nums">
                {flu.positivity != null ? `${(flu.positivity * 100).toFixed(1)}%` : "—"}{" "}
                <span className="text-sm font-medium text-[var(--dim)]">
                  {flu.positivityPrev != null
                    ? `${(flu.positivity ?? 0) > flu.positivityPrev ? "↑" : "↓"} ${L("上周", "prev")} ${(flu.positivityPrev * 100).toFixed(1)}%`
                    : ""}
                </span>
              </dd>
            </div>
            <div className="rounded-xl bg-[var(--mist)] px-3 py-2.5">
              <dt className="text-sm text-[var(--dim)]">
                {L("公立醫院流感入院率（每萬人口）／嚴重個案（該周）", "Flu admission rate (per 10,000) / severe cases (that week)")}
              </dt>
              <dd className="text-xl font-bold tabular-nums">
                {flu.admAll ?? "—"} / {flu.severe}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <p className="mt-1 text-sm text-[var(--dim)]">{t(lang, "noData")}</p>
      )}
    </div>
  );
}

/* ----------------------------- holidays ----------------------------- */

export function HolidaysCard({ lang, data }: { lang: Lang; data: HolidaysData }) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const today = hkToday(0);
  const lunar = lunarDateFor(today);
  const upcoming = data.holidays.filter((h) => h.date >= today);
  const next = upcoming[0];
  const daysUntil = next
    ? Math.round(
        (Date.parse(`${next.date}T00:00:00+08:00`) -
          Date.parse(`${today}T00:00:00+08:00`)) /
          86400000,
      )
    : null;
  const weekday = (iso: string) =>
    new Intl.DateTimeFormat(lang === "zh" ? "zh-HK" : "en-GB", {
      timeZone: "Asia/Hong_Kong",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(`${iso}T00:00:00+08:00`));
  return (
    <div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <div className="text-sm text-[var(--dim)]">{L("今日農曆", "Lunar date today")}</div>
          <div className="text-2xl font-bold">{lunar ? (lang === "zh" ? lunar.zh : lunar.en) : "—"}</div>
          <div className="text-sm text-[var(--dim)]">{weekday(today)}</div>
        </div>
        {next && (
          <div>
            <div className="text-sm text-[var(--dim)]">{L("下一個公眾假期", "Next public holiday")}</div>
            <div className="text-2xl font-bold">
              {bi(lang, next.name)}
              {daysUntil != null && (
                <span className="ml-2 text-lg font-semibold text-[var(--accent)]">
                  {daysUntil === 0
                    ? L("就係今日", "today")
                    : L(`仲有 ${daysUntil} 日`, `in ${daysUntil} day(s)`)}
                </span>
              )}
            </div>
            <div className="text-sm text-[var(--dim)]">{weekday(next.date)}</div>
          </div>
        )}
      </div>
      <ul className="mt-3 divide-y divide-[var(--border)]">
        {upcoming.slice(0, 8).map((h) => (
          <li key={h.date} className="flex items-baseline justify-between gap-3 py-1.5">
            <span className="min-w-0 flex-1 font-medium">{bi(lang, h.name)}</span>
            <span className="shrink-0 whitespace-nowrap text-right text-sm tabular-nums text-[var(--dim)]">
              {weekday(h.date)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-[var(--dim)]">
        {L(
          "假期嚟自 1823 公眾假期曆（跟政府憲報）；農曆喺裝置上按曆法換算。",
          "Holidays from the 1823 public-holiday calendar (following the Gazette); lunar date converted on-device.",
        )}
      </p>
    </div>
  );
}

/* ------------------------- street parking list ------------------------- */

export function StreetParkingList({
  lang,
  data,
  kind,
  query,
  districtZh,
  point,
}: {
  lang: Lang;
  data: StreetData;
  kind: "metered" | "sensor";
  query: string;
  districtZh: string;
  point: { lat: number; lng: number } | null;
}) {
  const L = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const groups = kind === "metered" ? data.metered : data.sensor;
  const q = query.trim().toLowerCase();
  const list = groups
    .filter((g) => {
      if (districtZh && !g.district.zh.includes(districtZh.replace(/區$/, ""))) return false;
      if (!q) return true;
      return (
        g.street.zh.includes(query.trim()) ||
        g.street.en.toLowerCase().includes(q) ||
        g.section.zh.includes(query.trim()) ||
        g.section.en.toLowerCase().includes(q) ||
        g.district.zh.includes(query.trim()) ||
        g.district.en.toLowerCase().includes(q)
      );
    })
    .map((g) => ({
      g,
      km:
        point && g.lat != null && g.lng != null
          ? haversineKm(point.lat, point.lng, g.lat, g.lng)
          : null,
    }))
    .sort((a, b) => {
      if (a.km != null && b.km != null) return a.km - b.km;
      return b.g.vacant - a.g.vacant;
    });
  const suppressed = data.occupancySuppressed === true;
  return (
    <div>
      {suppressed && (
        <p className="mb-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm" role="status">
          {L(
            `路邊位空位數字暫時未能即時取得（歷史檔案快照 ${fmtTime(data.occupancyArchiveTime ?? null, lang)}，唔係今日嘅空位），下面只顯示泊車位位置，唔顯示空位數。`,
            `On-street vacancy counts are not available live right now (Historical Archive snapshot ${fmtTime(data.occupancyArchiveTime ?? null, lang)}, not today's vacancies) — locations only below, no vacancy numbers.`,
          )}
        </p>
      )}
      <p className="text-sm text-[var(--dim)]">
        {kind === "metered"
          ? L(
              `新咪錶泊車位共 ${data.meteredSpaces} 個，按街道路段合併顯示。更新頻率由每分鐘至每日不等，逐段標明最後變化時間。`,
              `${data.meteredSpaces} metered spaces with new meters, grouped by street section. Updates range from every minute to daily; each section shows its last change.`,
            )
          : L(
              `感應器非咪錶路邊位共 ${data.sensorSpaces} 個（試驗計劃），按街道路段合併。更新頻率由每分鐘至每日不等；「未能使用」即感應器無回報，唔代表有位。`,
              `${data.sensorSpaces} sensor non-metered on-street spaces (trial scheme), grouped by street section. Updates range from every minute to daily; "unavailable" means no sensor report, not a free space.`,
            )}
      </p>
      {list.length === 0 && (
        <p className="mt-3 text-sm text-[var(--dim)]">{L("無符合嘅路段。", "No street sections match.")}</p>
      )}
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {list.slice(0, 20).map(({ g, km }) => (
          <li key={g.id} className="flex items-start gap-2 py-2.5">
            <div className="min-w-0 flex-1">
              <div>
                <PlaceRouteLink
                  lang={lang}
                  place={{
                    name: g.street,
                    address: {
                      zh: [g.section.zh, g.district.zh].filter(Boolean).join(" "),
                      en: [g.section.en, g.district.en].filter(Boolean).join(" "),
                    },
                    lat: g.lat,
                    lng: g.lng,
                  }}
                  className="py-0.5 font-semibold"
                >
                  {bi(lang, g.street)}
                  {bi(lang, g.section) && bi(lang, g.section) !== bi(lang, g.street)
                    ? ` · ${bi(lang, g.section)}`
                    : ""}
                </PlaceRouteLink>
              </div>
              <div className="mt-0.5 text-sm text-[var(--dim)]">
                {bi(lang, g.district)}
                {km != null ? ` · ${fmtKm(km, lang)}` : ""}
                {!suppressed && (
                  <>
                    {" · "}
                    {L("空位", "Vacant")} {g.vacant} / {L("已泊", "Occupied")} {g.occupied}
                    {g.unavailable > 0 ? ` / ${L("未能使用", "Unavailable")} ${g.unavailable}` : ""}
                  </>
                )}
              </div>
              <div className="mt-0.5 text-xs text-[var(--dim)]">
                {L("最後變化", "Last change")} {fmtTime(g.updated, lang)} ({ageLabel(g.updated, lang)})
              </div>
            </div>
            <span
              className="shrink-0 rounded-full px-3 py-1 font-bold tabular-nums text-white"
              style={{
                background: suppressed
                  ? "var(--mist)"
                  : g.vacant === 0
                    ? "#c73e2e"
                    : g.vacant < 3
                      ? "#e8a13a"
                      : "#2e9e5b",
                color: suppressed
                  ? "var(--dim)"
                  : g.vacant > 0 && g.vacant < 3
                    ? "#231a05"
                    : undefined,
              }}
              aria-label={
                suppressed
                  ? L("空位數字未能即時取得", "Vacancy count not available live")
                  : L(`${g.vacant} 個空位`, `${g.vacant} vacant spaces`)
              }
            >
              {suppressed ? "—" : g.vacant}
            </span>
          </li>
        ))}
      </ul>
      {list.length > 20 && (
        <p className="mt-2 text-sm text-[var(--dim)]">
          {L(`顯示首 20 段，共 ${list.length} 段符合。`, `Showing first 20 of ${list.length} sections.`)}
        </p>
      )}
    </div>
  );
}

