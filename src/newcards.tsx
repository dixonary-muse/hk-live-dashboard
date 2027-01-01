// v2026.12.31-4 cards (P1 + P2): outing scores, departure calculator,
// facilities, ferries, fuel/price watch, briefing, district comparison,
// seven-day trends, cultural programmes, exchange rates. Every figure
// comes from the dashboard payload; estimates and missing inputs are
// labelled, never filled in.

import { useMemo, useState } from "react";
import {
  ageLabel,
  bi,
  errorText,
  DISTRICTS,
  DISTRICT_WEATHER_STATION,
  districtByCode,
  fmtClock,
  fmtKm,
  fmtTime,
  haversineKm,
  hkToday,
  lunarDateFor,
  nearest,
  pointName,
  queueLabel,
  isGenericVenue,
  stripVenueHall,
  t,
  toggleInList,
  VERSION,
  type CardId,
  type CrossFerryData,
  type CultureData,
  type Dash,
  type FacilitiesData,
  type Favourites,
  type FerryData,
  type FuelData,
  type FxData,
  type HiborData,
  type Lang,
  type PressData,
  type PriceWatchData,
  type Scenario,
  type Settings,
} from "./lib";
import { rainAtPoint, rainSummary, TDAS_TUNNEL_NAMES } from "./cards";
import { api } from "./api";
import { FacilityRouteLink, PlaceRouteLink } from "./routelink";

type Bi = { zh: string; en: string };
const L2 = (lang: Lang) => (zh: string, en: string) => (lang === "zh" ? zh : en);

function Chip({
  on,
  onClick,
  children,
  label,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium"
      style={
        on
          ? { background: "var(--accent)", color: "var(--on-accent)" }
          : { background: "var(--mist)", color: "var(--text)" }
      }
    >
      {on ? "✓ " : ""}
      {children}
    </button>
  );
}

function Star({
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

/* ------------------------- outing scores ------------------------- */

interface Deduction {
  points: number;
  zh: string;
  en: string;
}
interface ActivityScore {
  id: string;
  name: Bi;
  icon: string;
  score: number;
  deductions: Deduction[];
  inputs: Bi[];
  missing: Bi[];
}

export function computeScores(
  dash: Dash,
  point: { lat: number; lng: number } | null,
): ActivityScore[] {
  const w = dash.weather.data;
  const rainLocal =
    dash.rain.data && point ? rainAtPoint(dash.rain.data, point.lat, point.lng) : null;
  const rainValues = rainLocal
    ? rainLocal.values
    : (dash.rain.data?.steps.map((s) => s.territoryMax) ?? []);
  const rainMax = rainValues.length ? Math.max(...rainValues.map((v) => v ?? 0)) : null;
  const aqhiMax = dash.aqhi.data?.stations.length
    ? Math.max(...dash.aqhi.data.stations.map((s) => s.aqhi ?? 0))
    : null;
  const uv = w?.uv?.value ?? null;
  const windText = w?.forecast9[0]?.wind ?? null;
  const windForce = windText
    ? Number(/(\d+)\s*(?:級|force)/i.exec(`${windText.zh} ${windText.en}`)?.[1] ?? NaN)
    : NaN;
  const tempMax = w?.stations.length
    ? Math.max(...w.stations.map((s) => s.temp ?? -99))
    : null;
  const beachGrades = (dash.beach.data?.beaches ?? [])
    .map((b) => b.grade)
    .filter((g): g is number => g != null);
  const beachWorst = beachGrades.length ? Math.max(...beachGrades) : null;
  const beachPoor = beachGrades.filter((g) => g >= 3).length;
  const tideNext = dash.outdoors.data?.extremes[0] ?? null;
  const congested = dash.journey.data?.routes.filter((r) => r.colour === 1).length ?? null;
  const slowest = dash.journey.data?.routes.length
    ? Math.max(...dash.journey.data.routes.map((r) => r.minutes ?? 0))
    : null;
  const boundaryWorst = dash.boundary.data?.points.length
    ? Math.max(
        ...dash.boundary.data.points.flatMap((p) =>
          [p.resident.arr, p.resident.dep].filter(
            (v): v is number => v != null && v <= 2,
          ),
        ),
        0,
      )
    : null;
  const warningText = (w?.warnings ?? [])
    .map((x) => `${x.name.zh}${x.type.zh} ${x.name.en} ${x.type.en}`)
    .join(" ");
  const severeWarning =
    /黑色暴雨|八號|九號|十號|山泥傾瀉|Black Rainstorm|No\. ?[89]|No\. ?10|Landslip/i.test(
      warningText,
    );
  const anyWarning = (w?.warnings.length ?? 0) > 0;
  const lightningTotal = dash.wind.data?.lightning
    ? (dash.wind.data.lightning.cloudGround ?? 0) + (dash.wind.data.lightning.cloudCloud ?? 0)
    : null;
  const gustMax = dash.wind.data?.stations.length
    ? Math.max(...dash.wind.data.stations.map((s) => s.gust ?? -1))
    : null;
  const gustStation = dash.wind.data?.stations.find((s) => s.gust === gustMax);

  const build = (
    id: string,
    name: Bi,
    icon: string,
    relevant: string[],
  ): ActivityScore => {
    const deductions: Deduction[] = [];
    const inputs: Bi[] = [];
    const missing: Bi[] = [];
    const outdoor = ["hiking", "running", "beach"].includes(id);
    const deduct = (points: number, zh: string, en: string) => {
      if (points > 0) deductions.push({ points, zh, en });
    };
    if (relevant.includes("warnings")) {
      if (!w) missing.push({ zh: "天氣警告", en: "weather warnings" });
      else if (severeWarning)
        deduct(
          outdoor ? 55 : id === "driving" ? 30 : 20,
          `嚴重天氣警告生效（${w.warnings.map((x) => x.name.zh).join("、")}）`,
          `Severe weather warning in force (${w.warnings.map((x) => x.name.en).join(", ")})`,
        );
      else if (anyWarning)
        deduct(
          outdoor ? 20 : 10,
          `天氣警告生效（${w.warnings.map((x) => `${x.name.zh}${x.type.zh}`).join("、")}）`,
          `Weather warning in force (${w.warnings.map((x) => `${x.name.en} ${x.type.en}`).join(", ")})`,
        );
      else inputs.push({ zh: "無生效天氣警告", en: "No weather warnings in force" });
    }
    if (relevant.includes("rain")) {
      if (rainMax == null) missing.push({ zh: "降雨臨近預報", en: "rain nowcast" });
      else if (rainMax >= 10)
        deduct(outdoor ? 35 : 18, `未來兩小時半小時雨量最高約 ${rainMax} mm（大雨）`, `Up to about ${rainMax} mm per half hour in the next 2 hours (heavy rain)`);
      else if (rainMax >= 2.5)
        deduct(outdoor ? 25 : 12, `未來兩小時半小時雨量最高約 ${rainMax} mm`, `Up to about ${rainMax} mm per half hour in the next 2 hours`);
      else if (rainMax >= 0.5)
        deduct(outdoor ? 15 : 6, `未來兩小時預計有雨，半小時最高約 ${rainMax} mm`, `Rain expected in the next 2 hours, up to about ${rainMax} mm per half hour`);
      else if (rainMax >= 0.1)
        deduct(outdoor ? 8 : 3, `未來兩小時可能微雨（半小時最高約 ${rainMax} mm）`, `Light rain possible in the next 2 hours (up to about ${rainMax} mm per half hour)`);
      else inputs.push({ zh: "未來兩小時預計無雨（臨近預報）", en: "No rain expected in the next 2 hours (nowcast)" });
    }
    if (relevant.includes("aqhi")) {
      if (aqhiMax == null) missing.push({ zh: "AQHI", en: "AQHI" });
      else if (aqhiMax >= 8) deduct(35, `最高 AQHI ${aqhiMax}（甚高／嚴重）`, `Highest AQHI ${aqhiMax} (very high / serious)`);
      else if (aqhiMax >= 7) deduct(25, `最高 AQHI ${aqhiMax}（高）`, `Highest AQHI ${aqhiMax} (high)`);
      else if (aqhiMax >= 6) deduct(15, `最高 AQHI ${aqhiMax}（中至高）`, `Highest AQHI ${aqhiMax} (moderate to high)`);
      else if (aqhiMax >= 4) deduct(8, `最高 AQHI ${aqhiMax}（中）`, `Highest AQHI ${aqhiMax} (moderate)`);
      else inputs.push({ zh: `最高 AQHI ${aqhiMax}（低）`, en: `Highest AQHI ${aqhiMax} (low)` });
    }
    if (relevant.includes("uv")) {
      if (uv == null)
        missing.push({ zh: "紫外線（只喺 07:00–18:00 公布）", en: "UV index (published 07:00–18:00 only)" });
      else if (uv >= 11) deduct(25, `紫外線指數 ${uv}（極高）`, `UV index ${uv} (extreme)`);
      else if (uv >= 8) deduct(18, `紫外線指數 ${uv}（甚高）`, `UV index ${uv} (very high)`);
      else if (uv >= 6) deduct(10, `紫外線指數 ${uv}（高）`, `UV index ${uv} (high)`);
      else if (uv >= 3) deduct(5, `紫外線指數 ${uv}（中）`, `UV index ${uv} (moderate)`);
      else inputs.push({ zh: `紫外線指數 ${uv}（低）`, en: `UV index ${uv} (low)` });
    }
    if (relevant.includes("wind")) {
      if (!windText) missing.push({ zh: "風力預報", en: "wind forecast" });
      else if (Number.isFinite(windForce) && windForce >= 8)
        deduct(30, `預報風力 ${windForce} 級（烈風程度）`, `Forecast wind force ${windForce} (gale)`);
      else if (Number.isFinite(windForce) && windForce >= 6)
        deduct(18, `預報風力 ${windForce} 級（強風）`, `Forecast wind force ${windForce} (strong)`);
      else if (Number.isFinite(windForce) && windForce >= 5)
        deduct(10, `預報風力 ${windForce} 級（清勁）`, `Forecast wind force ${windForce} (fresh)`);
      else
        inputs.push({
          zh: `風力預報（原文，未作數字扣分）：${windText.zh}`,
          en: `Wind forecast (verbatim, no numeric deduction): ${windText.en}`,
        });
    }
    if (relevant.includes("lightning")) {
      if (lightningTotal == null)
        missing.push({ zh: "閃電次數", en: "lightning count" });
      else if (lightningTotal > 0)
        deduct(
          outdoor ? 40 : id === "driving" ? 10 : 15,
          `上一個完整小時錄得閃電 ${lightningTotal} 次（雲對地＋雲間）`,
          `${lightningTotal} lightning strikes in the last complete hour (cloud-to-ground + cloud-to-cloud)`,
        );
      else inputs.push({ zh: "上一個完整小時無閃電", en: "No lightning in the last complete hour" });
    }
    if (relevant.includes("gust")) {
      if (gustMax == null || gustMax < 0)
        missing.push({ zh: "分區陣風", en: "district gusts" });
      else if (gustMax >= 60)
        deduct(outdoor ? 30 : 15, `最強陣風 ${gustMax} km/h（${gustStation?.name.zh ?? ""}）`, `Strongest gust ${gustMax} km/h (${gustStation?.name.en ?? ""})`);
      else if (gustMax >= 50)
        deduct(outdoor ? 20 : 10, `最強陣風 ${gustMax} km/h（${gustStation?.name.zh ?? ""}）`, `Strongest gust ${gustMax} km/h (${gustStation?.name.en ?? ""})`);
      else if (gustMax >= 40)
        deduct(outdoor ? 10 : 5, `最強陣風 ${gustMax} km/h（${gustStation?.name.zh ?? ""}）`, `Strongest gust ${gustMax} km/h (${gustStation?.name.en ?? ""})`);
      else inputs.push({ zh: `最強陣風 ${gustMax} km/h`, en: `Strongest gust ${gustMax} km/h` });
    }
    if (relevant.includes("temp")) {
      if (tempMax == null || tempMax < -50) missing.push({ zh: "氣溫", en: "temperature" });
      else if (tempMax >= 33) deduct(15, `最高氣溫 ${tempMax}°C（酷熱）`, `Highest temperature ${tempMax}°C (very hot)`);
      else if (tempMax <= 10 && id !== "running") deduct(10, `最高氣溫只得 ${tempMax}°C（寒冷）`, `Highest temperature only ${tempMax}°C (cold)`);
      else inputs.push({ zh: `最高氣溫 ${tempMax}°C`, en: `Highest temperature ${tempMax}°C` });
    }
    if (relevant.includes("beach")) {
      if (beachWorst == null) missing.push({ zh: "泳灘水質等級", en: "beach water grade" });
      else if (beachWorst >= 4)
        deduct(40, `有泳灘水質 4 級（欠佳），${beachPoor} 個泳灘 3 級或以上（抽樣後 48 小時內公布）`, `Some beaches grade 4 (poor); ${beachPoor} beaches grade 3+ (posted within 48h of sampling)`);
      else if (beachWorst >= 3)
        deduct(25, `${beachPoor} 個泳灘水質 3 級或以上（一般至欠佳）`, `${beachPoor} beaches grade 3+ (fair to poor)`);
      else if (beachWorst >= 2) deduct(10, "泳灘水質最高 2 級（一般）", "Worst beach grade 2 (fair)");
      else inputs.push({ zh: "泳灘水質 1 級（良好）", en: "Beach water grade 1 (good)" });
    }
    if (relevant.includes("tide")) {
      if (!tideNext) missing.push({ zh: "潮汐預報", en: "tide prediction" });
      else
        inputs.push({
          zh: `下一個滿／乾潮 ${tideNext.time}，潮高 ${tideNext.height ?? "—"} 米（只作參考，唔扣分）`,
          en: `Next high/low tide ${tideNext.time}, height ${tideNext.height ?? "—"} m (reference only, no deduction)`,
        });
    }
    if (relevant.includes("journey")) {
      if (congested == null) missing.push({ zh: "行車時間", en: "journey times" });
      else {
        if (congested >= 5) deduct(25, `${congested} 條行車路線擠塞`, `${congested} journey routes congested`);
        else if (congested >= 1) deduct(12, `${congested} 條行車路線擠塞`, `${congested} journey route(s) congested`);
        else inputs.push({ zh: "行車路線無擠塞", en: "No congested journey routes" });
        if (slowest != null && slowest >= 45) deduct(15, `最耐路線 ${slowest} 分鐘`, `Longest route ${slowest} min`);
        else if (slowest != null && slowest >= 30) deduct(8, `最耐路線 ${slowest} 分鐘`, `Longest route ${slowest} min`);
      }
    }
    if (relevant.includes("boundary")) {
      if (boundaryWorst == null) missing.push({ zh: "口岸等候", en: "boundary queues" });
      else if (boundaryWorst >= 2)
        deduct(id === "border" ? 35 : 12, "有口岸居民通道非常繁忙（一般 30 分鐘或以上）", "Some resident boundary channels very busy (generally 30 min+)");
      else if (boundaryWorst >= 1)
        deduct(id === "border" ? 18 : 6, "有口岸居民通道繁忙（一般少於 30 分鐘）", "Some resident boundary channels busy (generally under 30 min)");
      else inputs.push({ zh: "口岸居民通道大致正常", en: "Resident boundary channels generally normal" });
    }
    const score = Math.max(0, Math.min(100, 100 - deductions.reduce((a, d) => a + d.points, 0)));
    return { id, name, icon, score, deductions, inputs, missing };
  };

  return [
    build("hiking", { zh: "行山", en: "Hiking" }, "⛰", ["warnings", "rain", "aqhi", "uv", "wind", "temp", "lightning", "gust"]),
    build("running", { zh: "跑步", en: "Running" }, "🏃", ["warnings", "rain", "aqhi", "uv", "temp", "lightning", "gust"]),
    build("beach", { zh: "海灘", en: "Beach" }, "🏖", ["warnings", "rain", "aqhi", "uv", "wind", "temp", "beach", "tide", "lightning", "gust"]),
    build("driving", { zh: "揸車", en: "Driving" }, "🚗", ["warnings", "rain", "journey", "boundary", "lightning", "gust"]),
    build("border", { zh: "過關", en: "Border crossing" }, "🛂", ["warnings", "rain", "boundary", "journey", "lightning"]),
  ];
}

export function ScoresCard({
  lang,
  dash,
  point,
  pointLabel,
  toast,
}: {
  lang: Lang;
  dash: Dash;
  point: { lat: number; lng: number } | null;
  pointLabel: string;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [open, setOpen] = useState<string | null>(null);
  const scores = useMemo(() => computeScores(dash, point), [dash, point]);
  const verdict = (score: number) =>
    score >= 80
      ? L("好適合", "Good")
      : score >= 60
        ? L("可以", "OK")
        : score >= 40
          ? L("謹慎", "Caution")
          : L("唔建議", "Not advised");
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          `100 分起計，逐項扣分原因全部列明，唔係黑箱分數。降雨以${pointLabel || "全港最大值"}計；缺輸入會標明「部分數據」。㩒活動睇扣分明細。`,
          `Starts at 100 with every deduction listed — no black box. Rain uses ${pointLabel || "the territory maximum"}; missing inputs are marked partial. Tap an activity for the breakdown.`,
        )}
      </p>
      <ul className="mt-3 space-y-2">
        {scores.map((s) => {
          const expanded = open === s.id;
          return (
            <li key={s.id} className="rounded-2xl bg-[var(--mist)] px-3 py-2.5">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => {
                  setOpen(expanded ? null : s.id);
                  toast(
                    expanded
                      ? L(`已收起${s.name.zh}扣分明細`, `${s.name.en} breakdown hidden`)
                      : L(`${s.name.zh} ${s.score} 分：${s.deductions.length} 項扣分`, `${s.name.en} ${s.score}: ${s.deductions.length} deduction(s)`),
                  );
                }}
                className="flex w-full items-center gap-2 text-left"
              >
                <span aria-hidden className="text-xl">{s.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-bold">{bi(lang, s.name)}</span>{" "}
                  <span className="text-sm text-[var(--dim)]">
                    {verdict(s.score)}
                    {s.missing.length > 0 ? L(" · 部分數據", " · partial data") : ""}
                  </span>
                  <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-[var(--surface)]" aria-hidden>
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${s.score}%`,
                        background: s.score >= 80 ? "#2e9e5b" : s.score >= 60 ? "#d9a514" : s.score >= 40 ? "#e07b24" : "#c73e2e",
                      }}
                    />
                  </span>
                </span>
                <span className="shrink-0 text-2xl font-bold tabular-nums">
                  {s.score}
                  <span className="text-sm font-medium text-[var(--dim)]">/100</span>
                </span>
                <span aria-hidden>{expanded ? "▾" : "›"}</span>
              </button>
              {expanded && (
                <div className="mt-2 space-y-1 text-sm leading-relaxed">
                  {s.deductions.length === 0 && (
                    <p>{L("無扣分項。", "No deductions.")}</p>
                  )}
                  {s.deductions.map((d, i) => (
                    <p key={i}>
                      <strong className="tabular-nums" style={{ color: "#c73e2e" }}>−{d.points}</strong>{" "}
                      {lang === "zh" ? d.zh : d.en}
                    </p>
                  ))}
                  {s.inputs.map((input, i) => (
                    <p key={`in-${i}`} className="text-[var(--dim)]">
                      ✓ {bi(lang, input)}
                    </p>
                  ))}
                  {s.missing.map((m, i) => (
                    <p key={`miss-${i}`} className="font-medium" style={{ color: "#b97a1a" }}>
                      ! {L("缺輸入，唔扣分但分數只屬部分：", "Missing input — no deduction, score is partial: ")}{bi(lang, m)}
                    </p>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ----------------------- departure calculator ----------------------- */

export function DepartureCard({
  lang,
  dash,
  settings,
  favourites,
  toast,
}: {
  lang: Lang;
  dash: Dash;
  settings: Settings;
  favourites: Favourites;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const defaultOrigin = settings.activeDistrict ?? settings.districts.home ?? "CW";
  const [origin, setOrigin] = useState(defaultOrigin);
  const [dest, setDest] = useState(settings.districts.company ?? "YTM");
  const [date, setDate] = useState(hkToday());
  const [time, setTime] = useState(() => {
    const d = new Date(Date.now() + 3600 * 1000 + 8 * 3600 * 1000);
    return d.toISOString().slice(11, 16);
  });
  const [crossBorder, setCrossBorder] = useState(false);
  const [departIn, setDepartIn] = useState(0);
  const [calculating, setCalculating] = useState(false);
  const [pointCode, setPointCode] = useState("SBC");
  const [result, setResult] = useState<React.ReactNode>(null);

  const districtSelect = (
    id: string,
    label: string,
    value: string,
    onChange: (v: string) => void,
  ) => (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="w-20 shrink-0 font-medium">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          const d = districtByCode(e.target.value);
          toast(L(`${label}：${d?.name.zh ?? e.target.value}`, `${label}: ${d?.name.en ?? e.target.value}`));
        }}
        className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
      >
        {DISTRICTS.map((d) => (
          <option key={d.code} value={d.code}>{bi(lang, d.name)}</option>
        ))}
      </select>
    </div>
  );

  const calculate = async () => {
    const originD = districtByCode(origin);
    const destD = districtByCode(dest);
    const arrival = new Date(`${date}T${time}:00+08:00`);
    if (!originD || !destD || Number.isNaN(arrival.getTime())) {
      toast(L("請揀齊地區同到達時間", "Please choose districts and an arrival time"));
      return;
    }
    // TDAS forecast for the chosen district-centre pair (5-min publish,
    // forecast not measured). Failure falls back to journey indicators.
    setCalculating(true);
    toast(L("查詢 TDAS 路線預測中…", "Querying the TDAS route forecast…"));
    let tdas: Awaited<ReturnType<typeof api.tdasRoute>> | null = null;
    try {
      tdas = await api.tdasRoute({
        fromLat: originD.lat,
        fromLng: originD.lng,
        toLat: destD.lat,
        toLng: destD.lng,
        departIn: departIn as 0 | 15 | 30 | 45 | 60 | 75 | 90,
      });
    } catch {
      tdas = null;
    }
    setCalculating(false);
    const matches = (text: Bi, d: (typeof DISTRICTS)[number]) =>
      d.keywords.some((k) => text.zh.includes(k) || text.en.toLowerCase().includes(k.toLowerCase()));
    const routes = (dash.journey.data?.routes ?? []).filter(
      (r) => r.minutes != null && matches(r.to, destD),
    );
    const originRoutes = routes.filter((r) => matches(r.from, originD));
    const used = originRoutes.length > 0 ? originRoutes : routes;
    const lines: { zh: string; en: string }[] = [];
    let total = 10;
    lines.push({ zh: "基本緩衝 10 分鐘（假設）", en: "Base buffer 10 min (assumption)" });
    let insufficient = false;
    if (tdas?.ok && tdas.route?.minutes != null) {
      total += tdas.route.minutes;
      const tunnel =
        tdas.route.tunnel && TDAS_TUNNEL_NAMES[tdas.route.tunnel]
          ? `（經${TDAS_TUNNEL_NAMES[tdas.route.tunnel]!.zh}）`
          : "";
      const tunnelEn =
        tdas.route.tunnel && TDAS_TUNNEL_NAMES[tdas.route.tunnel]
          ? ` (via ${TDAS_TUNNEL_NAMES[tdas.route.tunnel]!.en})`
          : "";
      lines.push({
        zh: `TDAS 預測車程 ${tdas.route.minutes} 分鐘${tunnel}：${originD.name.zh}中心 → ${destD.name.zh}中心，平均車速預測 ${tdas.route.speedKmh ?? "—"} km/h、距離 ${tdas.route.distanceKm ?? "—"} km，${departIn === 0 ? "即時出發" : `${departIn} 分鐘後出發`}。係預測唔係實測，地區中心係約略位置。`,
        en: `TDAS forecast journey ${tdas.route.minutes} min${tunnelEn}: ${originD.name.en} centre → ${destD.name.en} centre, forecast average speed ${tdas.route.speedKmh ?? "—"} km/h, distance ${tdas.route.distanceKm ?? "—"} km, departing ${departIn === 0 ? "now" : `in ${departIn} min`}. A forecast, not measured; district centres are approximate.`,
      });
      if (used.length > 0) {
        lines.push({
          zh: `行車時間指標參考（唔另加）：${used.slice(0, 3).map((r) => `${r.from.zh}→${r.to.zh} ${r.minutes} 分鐘`).join("；")}。`,
          en: `Journey-time indicators for reference (not added again): ${used.slice(0, 3).map((r) => `${r.from.en}→${r.to.en} ${r.minutes} min`).join("; ")}.`,
        });
      }
    } else if (used.length === 0) {
      insufficient = true;
      lines.push({
        zh: `行車時間指標無去${destD.name.zh}方向嘅路線，數據唔夠，唔會扮有準確車程。請睇「行車時間同路況快拍」卡揀最接近路線。`,
        en: `No journey-time indicator route heads toward ${destD.name.en}; data is insufficient and no travel time is invented. See the Journey times card for the closest route.`,
      });
    } else {
      lines.push({
        zh: "TDAS 路線預測今次查詢失敗，改用行車時間指標估算。",
        en: "The TDAS route forecast query failed this time; falling back to journey-time indicators.",
      });
      const journeyMin = Math.max(...used.map((r) => r.minutes ?? 0));
      total += journeyMin;
      lines.push({
        zh: `行車時間 ${journeyMin} 分鐘：用${originRoutes.length > 0 ? "起點同目的地都吻合" : "目的地吻合（起點未必吻合）"}嘅 ${used.length} 條指標路線中最耐一條（${used.map((r) => `${r.from.zh}→${r.to.zh} ${r.minutes} 分鐘`).slice(0, 3).join("；")}）。指標係顯示器平均時間，唔係門到門車程。`,
        en: `Journey time ${journeyMin} min: the longest of ${used.length} indicator route(s) ${originRoutes.length > 0 ? "matching both origin and destination" : "matching the destination (origin may differ)"} (${used.map((r) => `${r.from.en}→${r.to.en} ${r.minutes} min`).slice(0, 3).join("; ")}). Indicators are display averages, not door-to-door time.`,
      });
    }
    const favInDest = favourites.carparks
      .map((id) => dash.parking.data?.carparks.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .filter((p) => matches(p.district, destD) || matches(p.address, destD));
    if (favInDest.length > 0) {
      const minVacancy = Math.min(...favInDest.map((p) => p.vacancy ?? 999));
      const trend = dash.trends
        .map((p) => p.metrics.favParkingVacancy)
        .filter((v): v is number => v != null);
      const declining = trend.length >= 2 && (trend.at(-1) ?? 0) < (trend[0] ?? 0);
      const buffer = minVacancy === 0 ? 15 : minVacancy < 10 ? 10 : declining ? 5 : 0;
      total += buffer;
      lines.push({
        zh: `目的地收藏停車場 ${favInDest.map((p) => `${p.name.zh} ${p.vacancy ?? "無資料"} 個空位`).join("；")}；收藏總空位趨勢${declining ? "下跌中" : "未見下跌"}，加泊車緩衝 ${buffer} 分鐘（假設）。`,
        en: `Favourite parking at destination: ${favInDest.map((p) => `${p.name.en} ${p.vacancy ?? "no data"} vacancies`).join("; ")}; favourite vacancy trend ${declining ? "falling" : "not falling"} — parking buffer ${buffer} min (assumption).`,
      });
    } else {
      lines.push({
        zh: "目的地無收藏停車場，未計泊車緩衝（喺停車場卡收藏目的地停車場會自動計）。",
        en: "No favourite car park at the destination, so no parking buffer is included (favourite one in the Parking card to include it).",
      });
    }
    if (crossBorder) {
      const point = dash.boundary.data?.points.find((p) => p.code === pointCode);
      const code = point?.resident.dep ?? null;
      if (code === 99 || code === 4 || code == null) {
        insufficient = true;
        lines.push({
          zh: `${pointName("zh", pointCode)}居民出境而家${queueLabel("zh", code, "resident").label}，未能估算過關緩衝。`,
          en: `${pointName("en", pointCode)} resident departures are currently ${queueLabel("en", code, "resident").label}; no crossing buffer can be estimated.`,
        });
      } else {
        const buffer = code === 2 ? 45 : code === 1 ? 30 : 15;
        total += buffer;
        lines.push({
          zh: `過關緩衝 ${buffer} 分鐘：${pointName("zh", pointCode)}居民出境「${queueLabel("zh", code, "resident").label}」（${queueLabel("zh", code, "resident").band}），用級別上限作假設，唔係準確分鐘。`,
          en: `Crossing buffer ${buffer} min: ${pointName("en", pointCode)} resident departures "${queueLabel("en", code, "resident").label}" (${queueLabel("en", code, "resident").band}), using the band's upper end as an assumption, not exact minutes.`,
        });
      }
    }
    const departure = new Date(arrival.getTime() - total * 60000);
    const past = departure.getTime() < Date.now();
    setResult(
      <div className="mt-3 rounded-2xl bg-[var(--mist)] px-4 py-3" role="status">
        {insufficient ? (
          <p className="font-bold">
            {L("數據唔夠，未能可靠建議出門時間。", "Insufficient data for a reliable departure suggestion.")}
          </p>
        ) : (
          <p className="text-lg">
            {L("建議最遲出門（估算）：", "Latest suggested departure (estimate): ")}
            <strong className="tabular-nums">{fmtTime(departure.toISOString(), lang)}</strong>
            {past && (
              <span className="font-bold" style={{ color: "#c73e2e" }}>
                {L("（已經過咗，趕唔切就改遲到達時間）", " (already past — move the arrival time later)")}
              </span>
            )}
          </p>
        )}
        <p className="mt-1 text-sm">
          {L(
            `${originD.name.zh} → ${destD.name.zh}，想 ${fmtTime(arrival.toISOString(), "zh")} 到，總預留 ${total} 分鐘。`,
            `${originD.name.en} → ${destD.name.en}, arriving ${fmtTime(arrival.toISOString(), "en")}, total allowance ${total} min.`,
          )}
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
          {lines.map((line, i) => (
            <li key={i}>{lang === "zh" ? line.zh : line.en}</li>
          ))}
        </ul>
      </div>,
    );
    toast(
      insufficient
        ? L("數據唔夠，未能可靠建議出門時間", "Insufficient data for a reliable suggestion")
        : L(`建議最遲 ${fmtTime(departure.toISOString(), "zh")} 出門（估算）`, `Leave by ${fmtTime(departure.toISOString(), "en")} (estimate)`),
    );
  };

  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          "用運輸署 TDAS 路線車速／車程預測（地區中心之間，預測唔係實測；查詢失敗改用行車時間指標）、收藏停車場空位趨勢同口岸級別估算。所有假設逐項列明；數據唔夠會直講。",
          "Estimated from the Transport Department TDAS route speed/journey forecast between district centres (a forecast, not measured; falls back to journey-time indicators if the query fails), favourite parking vacancy trend and boundary bands. Every assumption is listed; insufficient data is stated plainly.",
        )}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {districtSelect("dep-origin", L("出發地區", "From district"), origin, setOrigin)}
        {districtSelect("dep-dest", L("目的地地區", "To district"), dest, setDest)}
        <div className="flex items-center gap-2">
          <label htmlFor="dep-date" className="w-20 shrink-0 font-medium">{L("到達日期", "Arrival date")}</label>
          <input
            id="dep-date"
            type="date"
            value={date}
            onChange={(e) => { setDate(e.target.value); toast(L(`到達日期：${e.target.value}`, `Arrival date: ${e.target.value}`)); }}
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
          />
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="dep-time" className="w-20 shrink-0 font-medium">{L("想幾點到", "Arrive by")}</label>
          <input
            id="dep-time"
            type="time"
            value={time}
            onChange={(e) => { setTime(e.target.value); toast(L(`想 ${e.target.value} 到`, `Arrive by ${e.target.value}`)); }}
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Chip
          on={crossBorder}
          onClick={() => {
            setCrossBorder(!crossBorder);
            toast(!crossBorder ? L("會加過關緩衝", "Boundary crossing buffer included") : L("唔計過關緩衝", "Boundary buffer excluded"));
          }}
        >
          {L("要過關", "Crossing the boundary")}
        </Chip>
        {crossBorder && (
          <>
            <label htmlFor="dep-point" className="font-medium">{L("口岸", "Control point")}</label>
            <select
              id="dep-point"
              value={pointCode}
              onChange={(e) => {
                setPointCode(e.target.value);
                toast(L(`口岸：${pointName("zh", e.target.value)}`, `Control point: ${pointName("en", e.target.value)}`));
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
            >
              {(dash.boundary.data?.points ?? []).map((p) => (
                <option key={p.code} value={p.code}>{pointName(lang, p.code)}</option>
              ))}
            </select>
          </>
        )}
        <label htmlFor="dep-departin" className="font-medium">{L("幾時出發（TDAS）", "Depart (TDAS)")}</label>
        <select
          id="dep-departin"
          value={departIn}
          onChange={(e) => {
            setDepartIn(Number(e.target.value));
            toast(L(`TDAS 出發時間：${Number(e.target.value) === 0 ? "即時" : `${e.target.value} 分鐘後`}`, `TDAS departure: ${Number(e.target.value) === 0 ? "now" : `in ${e.target.value} min`}`));
          }}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
        >
          {[0, 15, 30, 45, 60, 75, 90].map((m) => (
            <option key={m} value={m}>{m === 0 ? L("即時", "Now") : L(`${m} 分鐘後`, `In ${m} min`)}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void calculate()}
          disabled={calculating}
          className="rounded-full px-5 py-2 font-bold disabled:opacity-60"
          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
        >
          {calculating ? L("計算中…", "Calculating…") : L("計最遲出門時間", "Calculate latest departure")}
        </button>
      </div>
      {result}
    </div>
  );
}

/* --------------------------- facilities --------------------------- */

export const FACILITY_TYPE_META: Record<string, { name: Bi; icon: string }> = {
  toilet: { name: { zh: "公廁", en: "Public toilets" }, icon: "🚻" },
  water: { name: { zh: "飲水機", en: "Water dispensers" }, icon: "🚰" },
  library: { name: { zh: "圖書館", en: "Libraries" }, icon: "📚" },
  sports: { name: { zh: "體育館", en: "Sports centres" }, icon: "🏸" },
  clinic: { name: { zh: "診所", en: "Clinics" }, icon: "🩺" },
  recycling: { name: { zh: "回收點", en: "Recycling points" }, icon: "♻️" },
  postbox: { name: { zh: "郵筒", en: "Post boxes" }, icon: "📮" },
  aed: { name: { zh: "AED（民安隊）", en: "AED (CAS only)" }, icon: "❤️" },
  restaurant: { name: { zh: "持牌食肆", en: "Licensed restaurants" }, icon: "🍽️" },
  pharmacy: { name: { zh: "持牌藥房", en: "Licensed pharmacies" }, icon: "💊" },
  school: { name: { zh: "學校", en: "Schools" }, icon: "🏫" },
};

export function FacilitiesCard({
  lang,
  data,
  point,
  pointLabel,
  onLoadType,
  onOpenMap,
  toast,
}: {
  lang: Lang;
  data: FacilitiesData;
  point: { lat: number; lng: number } | null;
  pointLabel: string;
  onLoadType: (type: string) => void;
  onOpenMap: () => void;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [type, setType] = useState("toilet");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const part = data.parts.find((p) => p.type === type);
  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = data.items.filter(
      (i) =>
        i.type === type &&
        (!q ||
          `${i.name.zh} ${i.name.en} ${i.address.zh} ${i.address.en} ${i.district.zh} ${i.district.en}`
            .toLowerCase()
            .includes(q)),
    );
    const withKm = filtered.map((i) => ({
      i,
      km:
        point && i.lat != null && i.lng != null
          ? haversineKm(point.lat, point.lng, i.lat, i.lng)
          : null,
    }));
    // Name sort puts names in the selected language first: English-only
    // records (labelled 「只有英文」) must not fill the top of the
    // Chinese list just because Latin letters sort before Chinese
    // (v2026.12.31-6 screenshot), and vice versa in English mode.
    const scriptRank = (name: string) => {
      // Strip the single-language label first: 「…（只有英文）」 contains
      // Chinese characters but the name itself is English-only.
      const bare = name
        .replace(/（只有英文）$/, "")
        .replace(/ \((?:partly )?Chinese only\)$/, "");
      return lang === "zh"
        ? /[\u3400-\u9fff]/.test(bare)
          ? 0
          : 1
        : /[A-Za-z]/.test(bare)
          ? 0
          : 1;
    };
    withKm.sort((a, b) =>
      a.km != null && b.km != null
        ? a.km - b.km
        : scriptRank(bi(lang, a.i.name)) - scriptRank(bi(lang, b.i.name)) ||
          bi(lang, a.i.name).localeCompare(bi(lang, b.i.name), lang === "zh" ? "zh-HK" : "en"),
    );
    return withKm;
  }, [data, type, query, point, lang]);
  const shown = showAll ? items.slice(0, 100) : items.slice(0, 20);
  return (
    <div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={L("設施類別", "Facility type")}>
        {Object.entries(FACILITY_TYPE_META).map(([id, meta]) => {
          const count = data.parts.find((p) => p.type === id)?.count ?? 0;
          return (
            <Chip
              key={id}
              on={type === id}
              label={`${bi(lang, meta.name)} (${count})`}
              onClick={() => {
                setType(id);
                setShowAll(false);
                if (!data.items.some((i) => i.type === id)) onLoadType(id);
                toast(L(`${meta.name.zh}：${count} 個`, `${meta.name.en}: ${count}`));
              }}
            >
              {meta.icon} {bi(lang, meta.name)} {count}
            </Chip>
          );
        })}
      </div>
      {type === "aed" && (
        <p className="mt-2 rounded-xl px-3 py-2 font-semibold" style={{ background: "#ffc65c", color: "#231a05" }} role="alert">
          {L(
            "⚠ 呢個 AED 清單只涵蓋民安隊辦事處／訓練中心，唔係全港所有 AED。緊急打 999，唔好靠呢張卡搵最近 AED。",
            "⚠ This AED list covers Civil Aid Service offices / training centres only — not all AEDs in Hong Kong. Call 999 in an emergency; do not rely on this card for the nearest AED.",
          )}
        </p>
      )}
      {part && (part.note.zh || part.error) && (
        <p className="mt-2 text-sm text-[var(--dim)]">
          {bi(lang, part.note)}
          {part.error ? ` (${errorText(lang, part.error)})` : ""}
          {part.updatedAt
            ? L(` 來源更新：${fmtTime(part.updatedAt, "zh")}。`, ` Source updated: ${fmtTime(part.updatedAt, "en")}.`)
            : L(" 來源無提供更新時間。", " No update time from source.")}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="facility-search">{L("搜尋設施", "Search facilities")}</label>
        <input
          id="facility-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={L("搜尋名稱／地址／地區（中英都得）", "Search name / address / district (Chinese or English)")}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
        <button
          type="button"
          onClick={onOpenMap}
          className="rounded-full px-4 py-2 font-semibold"
          style={{ background: "var(--mist)", color: "var(--text)" }}
        >
          {L("喺地圖睇", "View on map")}
        </button>
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">
        {type === "restaurant" || type === "pharmacy"
          ? L("呢類來源無座標，按名稱排序，無距離同地圖圖釘；用搜尋搵地區／街道。", "This source has no coordinates — sorted by name, no distances or map pins; search by district or street.")
          : point
            ? L(`按離${pointLabel}距離排序（直線距離，地區中心係約數）。`, `Sorted by straight-line distance from ${pointLabel} (district centre is approximate).`)
            : L("未揀地區／定位，按名稱排序，無距離。喺「我的地區」揀區或定位會顯示距離。", "No district/location chosen — sorted by name, no distances. Pick a district or locate in My District for distances.")}
        {L(` 共 ${items.length} 個符合。`, ` ${items.length} match.`)}
        {L(" 撳設施名開 Google Maps 步行路線。", " Tap a facility name for walking directions in Google Maps.")}
      </p>
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {shown.map(({ i, km }) => (
          <li key={i.id} className="py-2">
            <div className="flex items-baseline gap-2">
              <FacilityRouteLink lang={lang} item={i} className="min-w-0 flex-1 py-0.5 font-medium" />
              {km != null && <span className="shrink-0 font-semibold tabular-nums">{fmtKm(km, lang)}</span>}
            </div>
            <p className="text-sm text-[var(--dim)]">
              {[bi(lang, i.address), bi(lang, i.district)].filter(Boolean).join(" · ")}
            </p>
            {(bi(lang, i.hours) || bi(lang, i.detail)) && (
              <p className="text-sm">
                {[bi(lang, i.hours), bi(lang, i.detail)].filter(Boolean).join(" · ")}
              </p>
            )}
          </li>
        ))}
        {items.length === 0 && (
          <li className="py-3 text-[var(--dim)]">
            {data.items.some((i) => i.type === type)
              ? L("無符合嘅設施，試吓改搜尋字。", "No matching facilities — try a different search.")
              : L("呢類設施清單載入中…", "Loading this facility list…")}
          </li>
        )}
      </ul>
      {items.length > shown.length && (
        <button
          type="button"
          onClick={() => {
            setShowAll(true);
            toast(L(`顯示頭 100 個（共 ${items.length} 個），用搜尋收窄。`, `Showing first 100 of ${items.length}; search to narrow down.`));
          }}
          className="mt-2 w-full rounded-lg border border-[var(--border)] py-2 text-sm font-medium text-[var(--accent)]"
        >
          {t(lang, "showMore")} ({items.length})
        </button>
      )}
    </div>
  );
}

/* ------------------------------ ferries ------------------------------ */

export function FerryCard({
  lang,
  ferry,
  cross,
  favourites,
  onFavourites,
  toast,
}: {
  lang: Lang;
  ferry: FerryData | null;
  cross: CrossFerryData | null;
  favourites: Favourites;
  onFavourites: (next: Favourites) => void;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [terminal, setTerminal] = useState("all");
  const [showRecent, setShowRecent] = useState(false);
  const routes = [...(ferry?.routes ?? [])].sort(
    (a, b) =>
      Number(favourites.ferry.includes(b.id)) - Number(favourites.ferry.includes(a.id)),
  );
  const now = Date.now();
  const sailings = (cross?.sailings ?? []).filter(
    (s) => terminal === "all" || s.terminal === terminal,
  );
  const upcoming = sailings.filter((s) => new Date(s.time).getTime() >= now - 15 * 60000);
  const recent = sailings.filter((s) => new Date(s.time).getTime() < now - 15 * 60000);
  const shownSailings = showRecent ? [...recent.slice(-8), ...upcoming.slice(0, 12)] : upcoming.slice(0, 12);
  return (
    <div>
      <h3 className="font-bold">{L("港九小輪 ETA（每分鐘更新）", "Hong Kong & Kowloon Ferry ETA (every minute)")}</h3>
      {routes.length === 0 && <p className="mt-1 text-[var(--dim)]">{t(lang, "noData")}</p>}
      <ul className="mt-2 space-y-2">
        {routes.map((r) => {
          const fav = favourites.ferry.includes(r.id);
          return (
            <li key={r.id} className="rounded-2xl bg-[var(--mist)] px-3 py-2.5">
              <div className="flex items-center gap-1">
                <span className="min-w-0 flex-1 font-bold">{bi(lang, r.name)}</span>
                <Star
                  lang={lang}
                  active={fav}
                  name={bi(lang, r.name)}
                  onToggle={() => {
                    onFavourites({ ...favourites, ferry: toggleInList(favourites.ferry, r.id) });
                    toast(fav ? L(`已取消收藏${r.name.zh}`, `Unfavourited ${r.name.en}`) : L(`已收藏${r.name.zh}，會排最前`, `Favourited ${r.name.en} — shown first`));
                  }}
                />
              </div>
              {r.etas.length === 0 ? (
                <p className="text-sm text-[var(--dim)]">
                  {r.etaError
                    ? L(`ETA 擷取失敗（${errorText(lang, r.etaError)}），顯示唔到到達時間。`, `ETA fetch failed (${r.etaError}).`)
                    : L("API 而家無回傳 ETA（唔代表無船，只係未有預計到達時間）。", "The API returned no ETA right now (that does not mean no ferry — just no estimated arrival).")}
                </p>
              ) : (
                <ul className="mt-1 space-y-0.5 text-sm">
                  {r.etas.map((eta, i) => {
                    const mins = Math.round((new Date(eta.eta).getTime() - now) / 60000);
                    const from = eta.direction === "outbound" ? r.origin : r.destination;
                    const to = eta.direction === "outbound" ? r.destination : r.origin;
                    return (
                      <li key={i}>
                        <PlaceRouteLink
                          lang={lang}
                          place={{
                            name: from,
                            query: { zh: `${from.zh}碼頭`, en: `${from.en} Ferry Pier` },
                          }}
                          appendHongKong
                          className="py-0.5"
                        />{" "}
                        →{" "}
                        <PlaceRouteLink
                          lang={lang}
                          place={{
                            name: to,
                            query: { zh: `${to.zh}碼頭`, en: `${to.en} Ferry Pier` },
                          }}
                          appendHongKong
                          className="py-0.5"
                        />
                        ：{L("班次", "sailing")} {eta.session.slice(0, 5)}，
                        {L("預計", "ETA")} <strong className="tabular-nums">{fmtClock(eta.eta, lang)}</strong>
                        {mins >= 0 ? L(`（約 ${mins} 分鐘後）`, ` (in about ${mins} min)`) : L("（已過）", " (passed)")}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <h3 className="mt-4 font-bold">
        {L("跨境渡輪抵／離港（每 5 分鐘更新）", "Cross-boundary ferries (every 5 minutes)")}
      </h3>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={L("碼頭", "Terminal")}>
        {[
          ["all", L("全部碼頭", "All terminals")],
          ["CFT", L("中港碼頭", "China Ferry Terminal")],
          ["MFT", L("港澳碼頭", "HK–Macao Ferry Terminal")],
        ].map(([id, label]) => (
          <Chip
            key={id}
            on={terminal === id}
            onClick={() => {
              setTerminal(id ?? "all");
              toast(L(`碼頭：${label}`, `Terminal: ${label}`));
            }}
          >
            {label}
          </Chip>
        ))}
        <Chip
          on={showRecent}
          onClick={() => {
            setShowRecent(!showRecent);
            toast(!showRecent ? L("顯示埋最近已開出／抵達班次", "Recent departed/arrived sailings shown") : L("只顯示即將班次", "Upcoming sailings only"));
          }}
        >
          {L("包括最近班次", "Include recent")}
        </Chip>
      </div>
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {shownSailings.map((s, i) => (
          <li key={i} className="flex flex-wrap items-baseline gap-x-2 py-2">
            <span className="font-bold tabular-nums">{fmtClock(s.time, lang)}</span>
            <span
              className="rounded-full px-2 py-0.5 text-xs font-bold"
              style={
                s.kind === "arr"
                  ? { background: "#2e9e5b", color: "#fff" }
                  : { background: "var(--accent)", color: "var(--on-accent)" }
              }
            >
              {s.kind === "arr" ? L("抵達", "Arrival") : L("開出", "Departure")}
            </span>
            <span className="min-w-0 flex-1">
              {bi(lang, s.place)} · {bi(lang, s.operator)}
              <span className="block text-sm text-[var(--dim)]">
                <PlaceRouteLink
                  lang={lang}
                  place={{ name: s.terminalName }}
                  appendHongKong
                  className="py-0.5"
                />{" "}
                {L("泊位", "berth")} {s.berth} · {bi(lang, s.status)}
              </span>
            </span>
          </li>
        ))}
        {shownSailings.length === 0 && (
          <li className="py-3 text-[var(--dim)]">
            {L("呢個碼頭暫時無即將班次資料（來源只俾滾動時段）。", "No upcoming sailings from this terminal in the source's rolling window.")}
          </li>
        )}
      </ul>
    </div>
  );
}

/* --------------------------- fuel + prices --------------------------- */

const SHOP_NAMES: Record<string, Bi> = {
  PARKNSHOP: { zh: "百佳", en: "PARKnSHOP" },
  WELLCOME: { zh: "惠康", en: "Wellcome" },
  JASONS: { zh: "Jasons", en: "Jasons" },
  AEON: { zh: "AEON", en: "AEON" },
  WATSONS: { zh: "屈臣氏", en: "Watsons" },
  MANNINGS: { zh: "萬寧", en: "Mannings" },
  LUNGFUNG: { zh: "龍豐", en: "Lung Fung" },
  DCHFOOD: { zh: "大昌食品", en: "DCH Food" },
  SASA: { zh: "莎莎", en: "Sa Sa" },
};
const shopName = (lang: Lang, code: string) =>
  SHOP_NAMES[code] ? bi(lang, SHOP_NAMES[code] as Bi) : code;

export function PricesCard({
  lang,
  fuel,
  priceWatch,
  scenario,
  toast,
}: {
  lang: Lang;
  fuel: FuelData | null;
  priceWatch: PriceWatchData | null;
  scenario: Scenario;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<"change" | "price" | "name">("change");
  const categories = useMemo(() => {
    const map = new Map<string, Bi>();
    for (const p of priceWatch?.products ?? []) map.set(p.category.en, p.category);
    return [...map.entries()];
  }, [priceWatch]);
  const products = useMemo(() => {
    const q = query.trim().toLowerCase();
    const prev = priceWatch?.previousDay?.minPrices ?? null;
    const rows = (priceWatch?.products ?? [])
      .filter(
        (p) =>
          (category === "all" || p.category.en === category) &&
          (!q ||
            `${p.brand.zh} ${p.brand.en} ${p.name.zh} ${p.name.en} ${p.category.zh} ${p.category.en}`
              .toLowerCase()
              .includes(q)),
      )
      .map((p) => ({
        p,
        delta:
          prev && p.minPrice != null && prev[p.code] != null
            ? Math.round((p.minPrice - (prev[p.code] as number)) * 100) / 100
            : null,
      }));
    rows.sort((a, b) =>
      sort === "price"
        ? (a.p.minPrice ?? 1e9) - (b.p.minPrice ?? 1e9)
        : sort === "name"
          ? bi(lang, a.p.name).localeCompare(bi(lang, b.p.name))
          : Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0) ||
            (a.p.minPrice ?? 1e9) - (b.p.minPrice ?? 1e9),
    );
    return rows;
  }, [priceWatch, query, category, sort, lang]);
  const changeCounts = useMemo(() => {
    const prev = priceWatch?.previousDay?.minPrices;
    if (!prev || !priceWatch) return null;
    let up = 0;
    let down = 0;
    let flat = 0;
    for (const p of priceWatch.products) {
      const before = prev[p.code];
      if (before == null || p.minPrice == null) continue;
      if (p.minPrice > before) up++;
      else if (p.minPrice < before) down++;
      else flat++;
    }
    return { up, down, flat };
  }, [priceWatch]);

  const fuelSection = (
    <section aria-label={L("車用燃油牌價", "Pump prices")}>
      <h3 className="font-bold">{L("車用燃油牌價（消委會油價資訊通）", "Pump prices (Consumer Council Oil Price Watch)")}</h3>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {L("牌價，有變動先更新，唔係折扣／會員價；來源無提供更新時間。", "Pump prices, updated as-and-when they change — not discount/member prices; the source provides no update time.")}
      </p>
      {(fuel?.fuels ?? []).map((f) => {
        const min = Math.min(...f.prices.map((p) => p.price ?? 1e9));
        return (
          <div key={f.type.en} className="mt-2">
            <p className="font-medium">{bi(lang, f.type)}</p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {f.prices.map((p) => (
                <li
                  key={p.vendor.en}
                  className="rounded-full px-3 py-1 text-sm tabular-nums"
                  style={
                    p.price === min
                      ? { background: "#2e9e5b", color: "#fff", fontWeight: 700 }
                      : { background: "var(--mist)", color: "var(--text)" }
                  }
                >
                  {bi(lang, p.vendor)} ${p.price?.toFixed(2) ?? "—"}/L
                  {p.price === min ? L(" 最低", " lowest") : ""}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {!fuel && <p className="mt-1 text-[var(--dim)]">{t(lang, "noData")}</p>}
    </section>
  );

  const priceSection = (
    <section aria-label={L("超市格價", "Supermarket prices")} className="mt-4">
      <h3 className="font-bold">{L("超市格價（消委會每日格價資訊通）", "Supermarket prices (Consumer Council Online Price Watch, daily)")}</h3>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {priceWatch
          ? L(
              `共 ${priceWatch.products.length} 件貨品（${priceWatch.date} 擷取）。`,
              `${priceWatch.products.length} products (fetched ${priceWatch.date}).`,
            )
          : t(lang, "noData")}
        {priceWatch && !priceWatch.previousDay
          ? L(
              " 價格變化要等有前一日記錄先比較到——而家未有前一日快照，唔會扮有升跌。",
              " Price changes need a previous day's record — none stored yet, so no up/down is invented.",
            )
          : priceWatch?.previousDay && changeCounts
            ? L(
                ` 同 ${priceWatch.previousDay.date} 記錄比較（最低價）：升 ${changeCounts.up} 件、跌 ${changeCounts.down} 件、無變 ${changeCounts.flat} 件。`,
                ` Vs the ${priceWatch.previousDay.date} record (lowest price): ${changeCounts.up} up, ${changeCounts.down} down, ${changeCounts.flat} unchanged.`,
              )
            : ""}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="price-search">{L("搜尋貨品", "Search products")}</label>
        <input
          id="price-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={L("搜尋品牌／貨品（中英都得）", "Search brand / product (Chinese or English)")}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
        <label className="sr-only" htmlFor="price-category">{L("類別", "Category")}</label>
        <select
          id="price-category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            toast(L(`類別：${e.target.value === "all" ? "全部" : e.target.value}`, `Category: ${e.target.value}`));
          }}
          className="max-w-44 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
        >
          <option value="all">{L("全部類別", "All categories")}</option>
          {categories.map(([en, name]) => (
            <option key={en} value={en}>{bi(lang, name)}</option>
          ))}
        </select>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={L("排序", "Sort")}>
        {(
          [
            ["change", L("變化最大", "Biggest change")],
            ["price", L("最低價", "Lowest price")],
            ["name", L("名稱", "Name")],
          ] as ["change" | "price" | "name", string][]
        ).map(([id, label]) => (
          <Chip
            key={id}
            on={sort === id}
            onClick={() => {
              setSort(id);
              toast(L(`排序：${label}`, `Sort: ${label}`));
            }}
          >
            {label}
          </Chip>
        ))}
        <span className="self-center text-sm text-[var(--dim)]">
          {L(`顯示頭 30 件（共 ${products.length} 件符合）`, `First 30 of ${products.length} matches`)}
        </span>
      </div>
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {products.slice(0, 30).map(({ p, delta }) => (
          <li key={p.code} className="py-2">
            <div className="flex items-baseline gap-x-3">
              <span className="min-w-0 flex-1 font-medium">
                {bi(lang, p.brand)} {bi(lang, p.name)}
              </span>
              <span className="shrink-0 text-right font-bold tabular-nums">
                ${p.minPrice?.toFixed(2) ?? "—"}
                {delta != null && delta !== 0 && (
                  <span style={{ color: delta > 0 ? "#c73e2e" : "#2e9e5b" }}>
                    {" "}{delta > 0 ? "↑" : "↓"} ${Math.abs(delta).toFixed(2)}
                  </span>
                )}
                {delta === 0 && <span className="text-[var(--dim)]"> → {L("無變", "unchanged")}</span>}
              </span>
            </div>
            <p className="text-sm text-[var(--dim)]">
              {p.prices
                .map((pr) => `${shopName(lang, pr.shop)} $${pr.price.toFixed(2)}`)
                .join(" · ")}
              {p.offers.length > 0
                ? ` · ${L("優惠", "Offers")}: ${p.offers.map((o) => `${shopName(lang, o.shop)} ${bi(lang, o.text)}`).join("；")}`
                : ""}
            </p>
          </li>
        ))}
        {products.length === 0 && (
          <li className="py-3 text-[var(--dim)]">{L("無符合貨品，試吓改搜尋字。", "No matching products — try a different search.")}</li>
        )}
      </ul>
    </section>
  );

  return scenario === "driving" ? (
    <div>
      {fuelSection}
      {priceSection}
    </div>
  ) : (
    <div>
      {priceSection}
      <div className="mt-4">{fuelSection}</div>
    </div>
  );
}

/* ----------------------------- briefing ----------------------------- */

export interface Briefing {
  lines: { zh: string; en: string }[];
  text: string;
}

export function buildBriefing(dash: Dash, favourites: Favourites): Briefing {
  const lines: { zh: string; en: string }[] = [];
  const w = dash.weather.data;
  const tomorrow = hkToday(1);
  if (w) {
    lines.push({
      zh: `今晚天氣：${w.localForecast.period.zh} ${w.localForecast.desc.zh}`,
      en: `Tonight: ${w.localForecast.period.en} ${w.localForecast.desc.en}`,
    });
    if (w.warnings.length > 0) {
      lines.push({
        zh: `警告生效：${w.warnings.map((x) => `${x.name.zh}${x.type.zh}`).join("、")}`,
        en: `Warnings in force: ${w.warnings.map((x) => `${x.name.en} ${x.type.en}`).join(", ")}`,
      });
    }
    const tmr = w.forecast9.find((f) => f.date === tomorrow.replace(/-/g, "")) ?? w.forecast9[0];
    if (tmr) {
      lines.push({
        zh: `聽日（${tmr.week.zh}）：${tmr.weather.zh}，${tmr.minTemp ?? "—"}–${tmr.maxTemp ?? "—"}°C，濕度 ${tmr.minRh ?? "—"}–${tmr.maxRh ?? "—"}%，${tmr.wind.zh}`,
        en: `Tomorrow (${tmr.week.en}): ${tmr.weather.en}, ${tmr.minTemp ?? "—"}–${tmr.maxTemp ?? "—"}°C, humidity ${tmr.minRh ?? "—"}–${tmr.maxRh ?? "—"}%, ${tmr.wind.en}`,
      });
    }
    if (w.localForecast.outlook.zh) {
      lines.push({
        zh: `展望：${w.localForecast.outlook.zh}`,
        en: `Outlook: ${w.localForecast.outlook.en}`,
      });
    }
  } else {
    lines.push({ zh: "天氣來源暫時攞唔到。", en: "Weather source unavailable right now." });
  }
  if (dash.rain.data) {
    const values = dash.rain.data.steps.map((s) => s.territoryMax);
    lines.push({
      zh: `未來兩小時降雨（全港）：${rainSummary("zh", values, dash.rain.data.steps.map((s) => s.end))}`,
      en: `Rain next 2 hours (territory): ${rainSummary("en", values, dash.rain.data.steps.map((s) => s.end))}`,
    });
  }
  const lunar = lunarDateFor(tomorrow);
  const holidayTmr = dash.holidays.data?.holidays.find((h) => h.date === tomorrow);
  const nextHoliday = dash.holidays.data?.holidays.find((h) => h.date >= hkToday());
  lines.push({
    zh: `聽日 ${tomorrow}${lunar ? `，${lunar.zh}` : ""}${holidayTmr ? `，公眾假期：${holidayTmr.name.zh}` : nextHoliday ? `，下一個公眾假期 ${nextHoliday.date} ${nextHoliday.name.zh}` : ""}。`,
    en: `Tomorrow ${tomorrow}${lunar ? `, ${lunar.en}` : ""}${holidayTmr ? `, public holiday: ${holidayTmr.name.en}` : nextHoliday ? `, next public holiday ${nextHoliday.date} ${nextHoliday.name.en}` : ""}.`,
  });
  // Favourite changes from real recorded trend points only.
  const trendDelta = (metric: string, hoursAgo: number) => {
    const points = dash.trends.filter((p) => p.metrics[metric] != null);
    const latest = points.at(-1);
    if (!latest) return null;
    const target = new Date(latest.recordedAt).getTime() - hoursAgo * 3600 * 1000;
    let best: (typeof points)[number] | null = null;
    for (const p of points) {
      if (Math.abs(new Date(p.recordedAt).getTime() - target) < 90 * 60000) {
        if (!best || Math.abs(new Date(p.recordedAt).getTime() - target) < Math.abs(new Date(best.recordedAt).getTime() - target)) best = p;
      }
    }
    if (!best) return null;
    return {
      from: best.metrics[metric] as number,
      to: latest.metrics[metric] as number,
      at: best.recordedAt,
    };
  };
  const favParks = favourites.carparks
    .map((id) => dash.parking.data?.carparks.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  if (favParks.length > 0) {
    const delta = trendDelta("favParkingVacancy", 24) ?? trendDelta("favParkingVacancy", 1);
    lines.push({
      zh: `收藏停車場：${favParks.map((p) => `${p.name.zh} ${p.vacancy ?? "無資料"} 個空位`).join("；")}${delta ? `；收藏總空位由 ${delta.from} 變 ${delta.to}（對比 ${fmtTime(delta.at, "zh")} 記錄）` : "；未夠趨勢記錄比較變化"}`,
      en: `Favourite car parks: ${favParks.map((p) => `${p.name.en} ${p.vacancy ?? "no data"} vacancies`).join("; ")}${delta ? `; total favourite vacancies ${delta.from} → ${delta.to} (vs record at ${fmtTime(delta.at, "en")})` : "; not enough trend history to compare"}`,
    });
  }
  if (favourites.points.length > 0 && dash.boundary.data) {
    const pts = favourites.points
      .map((code) => dash.boundary.data?.points.find((p) => p.code === code))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (pts.length > 0) {
      lines.push({
        zh: `收藏口岸（居民）：${pts.map((p) => `${pointName("zh", p.code)}出境${queueLabel("zh", p.resident.dep, "resident").label}／入境${queueLabel("zh", p.resident.arr, "resident").label}`).join("；")}`,
        en: `Favourite boundary points (residents): ${pts.map((p) => `${pointName("en", p.code)} out ${queueLabel("en", p.resident.dep, "resident").label} / in ${queueLabel("en", p.resident.arr, "resident").label}`).join("; ")}`,
      });
    }
  }
  if (favourites.hospitals.length > 0 && dash.ae.data) {
    const hosps = favourites.hospitals
      .map((id) => dash.ae.data?.hospitals.find((h) => h.id === id))
      .filter((h): h is NonNullable<typeof h> => Boolean(h));
    if (hosps.length > 0) {
      lines.push({
        zh: `收藏醫院急症室第4/5類半數等候：${hosps.map((h) => `${h.name.zh} ${h.t45p50.zh}`).join("；")}`,
        en: `Favourite hospitals A&E Cat 4/5 median wait: ${hosps.map((h) => `${h.name.en} ${h.t45p50.en}`).join("; ")}`,
      });
    }
  }
  if (favourites.ferry.length > 0 && dash.ferry.data) {
    const routes = favourites.ferry
      .map((id) => dash.ferry.data?.routes.find((r) => r.id === id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (routes.length > 0) {
      lines.push({
        zh: `收藏渡輪：${routes.map((r) => `${r.name.zh} ${r.etas[0] ? `下一班預計 ${fmtClock(r.etas[0].eta, "zh")} 到` : "暫無 ETA"}`).join("；")}`,
        en: `Favourite ferries: ${routes.map((r) => `${r.name.en} ${r.etas[0] ? `next ETA ${fmtClock(r.etas[0].eta, "en")}` : "no ETA right now"}`).join("; ")}`,
      });
    }
  }
  if (
    favParks.length === 0 &&
    favourites.points.length === 0 &&
    favourites.hospitals.length === 0 &&
    favourites.ferry.length === 0
  ) {
    lines.push({
      zh: "未收藏停車場／口岸／醫院／渡輪——收藏之後簡報會加埋佢哋嘅變化。",
      en: "No favourite car parks / boundary points / hospitals / ferries yet — favourite some and their changes join the briefing.",
    });
  }
  const text = [
    `今晚／聽日簡報 Tonight / tomorrow briefing (${VERSION})`,
    `生成時間 Generated: ${fmtTime(new Date().toISOString(), "zh")} HKT`,
    "",
    "【中文】",
    ...lines.map((l) => `• ${l.zh}`),
    "",
    "[English]",
    ...lines.map((l) => `• ${l.en}`),
    "",
    "來源：香港天文台、1823、運輸署、入境處、醫管局、港九小輪（DATA.GOV.HK／部門開放數據）。Sources: HKO, 1823, Transport Dept, Immigration Dept, HA, HKKF (DATA.GOV.HK / department open data).",
  ].join("\n");
  return { lines, text };
}

export function BriefingCard({
  lang,
  dash,
  favourites,
  onCopyText,
  onShareLines,
  toast,
}: {
  lang: Lang;
  dash: Dash;
  favourites: Favourites;
  onCopyText: (text: string) => void;
  onShareLines: (lines: { zh: string; en: string }[]) => void;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const generate = () => {
    setBriefing(buildBriefing(dash, favourites));
    setGeneratedAt(new Date().toISOString());
    toast(L("簡報已生成（中英對照）", "Briefing generated (bilingual)"));
  };
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          "一㩒生成今晚天氣＋聽日預報＋假期農曆＋收藏項目現況／變化（變化只用真記錄，未夠記錄會講明）。可複製或分享圖片，跟你揀嘅語言顯示，複製／分享係中英對照。",
          "One tap for tonight's weather, tomorrow's forecast, holidays/lunar date and favourite items' status/changes (changes use real records only; gaps are stated). Copyable or shareable as an image; display follows your language, copy/share are bilingual.",
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={generate}
          className="rounded-full px-5 py-2 font-bold"
          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
        >
          {briefing ? L("重新生成簡報", "Regenerate briefing") : L("生成今晚／聽日簡報", "Generate tonight / tomorrow briefing")}
        </button>
        {briefing && (
          <>
            <button
              type="button"
              onClick={() => onCopyText(briefing.text)}
              className="rounded-full border border-[var(--border)] px-4 py-2 font-semibold"
            >
              {L("複製簡報", "Copy briefing")}
            </button>
            <button
              type="button"
              onClick={() => onShareLines(briefing.lines)}
              className="rounded-full border border-[var(--border)] px-4 py-2 font-semibold"
            >
              {L("分享簡報圖片", "Share briefing image")}
            </button>
          </>
        )}
      </div>
      {briefing && (
        <div className="mt-3 rounded-2xl bg-[var(--mist)] px-4 py-3" role="status">
          <p className="text-xs text-[var(--dim)]">
            {L(`生成時間 ${fmtTime(generatedAt, "zh")} HKT`, `Generated ${fmtTime(generatedAt, "en")} HKT`)}
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-5 leading-relaxed">
            {briefing.lines.map((line, i) => (
              <li key={i}>{lang === "zh" ? line.zh : line.en}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ------------------------- district comparison ------------------------- */

function districtSnapshot(dash: Dash, code: string) {
  const d = districtByCode(code);
  if (!d) return null;
  const stationEn = DISTRICT_WEATHER_STATION[code];
  const station = dash.weather.data?.stations.find((s) => s.name.en === stationEn);
  const rainfall = dash.weather.data?.rainfall.find((r) =>
    d.keywords.some((k) => r.place.zh.includes(k) || r.place.en.includes(k)),
  );
  const nearAqhiStation = dash.places.data
    ? nearest(dash.places.data.aqhiStations, d.lat, d.lng)
    : null;
  const aqhiReading = nearAqhiStation
    ? dash.aqhi.data?.stations.find(
        (s) =>
          s.name.en.toLowerCase().includes(nearAqhiStation.item.name.en.toLowerCase()) ||
          nearAqhiStation.item.name.en.toLowerCase().includes(s.name.en.toLowerCase()),
      )
    : null;
  const parks = (dash.parking.data?.carparks ?? []).filter((p) =>
    d.keywords.some((k) => p.district.zh.includes(k) || p.district.en.includes(k)),
  );
  const parksWithVacancy = parks.filter((p) => p.vacancy != null);
  const nearHosp = dash.places.data ? nearest(dash.places.data.hospitals, d.lat, d.lng) : null;
  const aeReading = nearHosp
    ? dash.ae.data?.hospitals.find(
        (h) =>
          h.name.en.toLowerCase().includes(nearHosp.item.name.en.toLowerCase().split(" (")[0] ?? "") ||
          nearHosp.item.name.en.toLowerCase().includes(h.name.en.toLowerCase()),
      )
    : null;
  const waterCount = (dash.water.data?.notices ?? []).filter(
    (n) => n.active && d.keywords.some((k) => n.raw.includes(k)),
  ).length;
  return { d, station, rainfall, nearAqhiStation, aqhiReading, parks, parksWithVacancy, nearHosp, aeReading, waterCount };
}

export function CompareCard({
  lang,
  dash,
  settings,
  toast,
}: {
  lang: Lang;
  dash: Dash;
  settings: Settings;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [a, setA] = useState(settings.activeDistrict ?? settings.districts.home ?? "CW");
  const [b, setB] = useState(settings.districts.company ?? "ST");
  const snapA = districtSnapshot(dash, a);
  const snapB = districtSnapshot(dash, b);
  const select = (id: string, label: string, value: string, onChange: (v: string) => void) => (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <label htmlFor={id} className="shrink-0 font-medium">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          const d = districtByCode(e.target.value);
          toast(L(`比較地區：${d?.name.zh ?? e.target.value}`, `Comparing: ${d?.name.en ?? e.target.value}`));
        }}
        className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
      >
        {DISTRICTS.map((d) => (
          <option key={d.code} value={d.code}>{bi(lang, d.name)}</option>
        ))}
      </select>
    </div>
  );
  type Snap = NonNullable<ReturnType<typeof districtSnapshot>>;
  const rows: { label: Bi; value: (s: Snap) => string }[] = [
    {
      label: { zh: "代表氣溫站", en: "Representative temperature station" },
      value: (s) =>
        s.station
          ? `${bi(lang, s.station.name)} ${s.station.temp != null ? `${s.station.temp}°C` : L("無讀數", "no reading")}`
          : L("無資料", "No data"),
    },
    {
      label: { zh: "過去一小時雨量（分區）", en: "Past-hour rainfall (district)" },
      value: (s) => (s.rainfall ? `${s.rainfall.max} mm` : L("無對應分區讀數", "No matching district reading")),
    },
    {
      label: { zh: "最近 AQHI 站", en: "Nearest AQHI station" },
      value: (s) =>
        s.nearAqhiStation
          ? `${bi(lang, s.nearAqhiStation.item.name)}（${fmtKm(s.nearAqhiStation.km, lang)}）${s.aqhiReading ? ` AQHI ${s.aqhiReading.aqhiLabel} ${bi(lang, s.aqhiReading.risk)}` : L(" 無對應讀數", " no matching reading")}`
          : L("無資料", "No data"),
    },
    {
      label: { zh: "停車場（區內）", en: "Car parks (in district)" },
      value: (s) =>
        s.parks.length === 0
          ? L("區內無停車場資料", "No car-park data in district")
          : L(
              `${s.parks.length} 個，總空位 ${s.parksWithVacancy.reduce((sum, p) => sum + (p.vacancy ?? 0), 0)}（${s.parksWithVacancy.length} 個有空位數據）`,
              `${s.parks.length} car parks, ${s.parksWithVacancy.reduce((sum, p) => sum + (p.vacancy ?? 0), 0)} total vacancies (${s.parksWithVacancy.length} reporting)`,
            ),
    },
    {
      label: { zh: "最近醫院急症室", en: "Nearest hospital A&E" },
      value: (s) =>
        s.nearHosp
          ? `${bi(lang, s.nearHosp.item.name)}（${fmtKm(s.nearHosp.km, lang)}）${s.aeReading ? ` ${L("第4/5類半數等候", "Cat 4/5 median")} ${bi(lang, s.aeReading.t45p50)}` : ""}`
          : L("無資料", "No data"),
    },
    {
      label: { zh: "現正／即將停水通告", en: "Current/upcoming water notices" },
      value: (s) =>
        dash.water.data
          ? L(`${s.waterCount} 則（關鍵字配對）`, `${s.waterCount} (keyword match)`)
          : L("停水來源無資料", "Water source unavailable"),
    },
  ];
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          "氣溫用代表站（唔係最近站）、AQHI／醫院用離地區中心最近（中心係約數）、停車用區內停車場、停水用關鍵字配對——方法逐項標明。",
          "Temperature uses the representative station (not nearest), AQHI/hospital the nearest to the approximate district centre, parking in-district car parks, water keyword matching — method labelled per row.",
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {select("compare-a", L("地區一", "District 1"), a, setA)}
        {select("compare-b", L("地區二", "District 2"), b, setB)}
      </div>
      {snapA && snapB && (
        <div className="mt-3 overflow-hidden rounded-2xl border border-[var(--border)]">
          <div className="grid grid-cols-2 text-center font-bold">
            <div className="bg-[var(--mist)] px-2 py-2">{bi(lang, snapA.d.name)}</div>
            <div className="bg-[var(--mist)] px-2 py-2">{bi(lang, snapB.d.name)}</div>
          </div>
          {rows.map((row) => (
            <div key={row.label.en} className="border-t border-[var(--border)]">
              <p className="px-3 pt-2 text-sm font-semibold text-[var(--dim)]">{bi(lang, row.label)}</p>
              <div className="grid grid-cols-2">
                <p className="px-3 py-1.5 leading-relaxed">{row.value(snapA)}</p>
                <p className="border-l border-[var(--border)] px-3 py-1.5 leading-relaxed">{row.value(snapB)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* --------------------------- seven-day trends --------------------------- */

function TrendChart({
  lang,
  title,
  unit,
  points,
  anomalyNote,
}: {
  lang: Lang;
  title: string;
  unit: string;
  points: { recordedAt: string; value: number | null }[];
  anomalyNote: string;
}) {
  const L = L2(lang);
  const valid = points.filter(
    (p): p is { recordedAt: string; value: number } => p.value != null,
  );
  if (valid.length < 2) {
    return (
      <div className="mt-3">
        <h3 className="font-semibold">{title}</h3>
        <p className="text-sm text-[var(--dim)]">
          {L(
            `記錄累積中（而家 ${valid.length} 個有效點，每 15 分鐘記錄一次），唔會補假數據。`,
            `History building (${valid.length} valid point(s) so far, recorded every 15 min); never back-filled.`,
          )}
        </p>
      </div>
    );
  }
  const values = valid.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const minPoint = valid.find((p) => p.value === min);
  const maxPoint = valid.find((p) => p.value === max);
  const mean = values.reduce((a, v) => a + v, 0) / values.length;
  const sd = Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length);
  const anomalies =
    sd > 0 ? valid.filter((p) => Math.abs(p.value - mean) > 2 * sd) : [];
  const w = 320;
  const h = 90;
  const range = max - min || 1;
  const t0 = new Date(valid[0]?.recordedAt ?? 0).getTime();
  const t1 = new Date(valid.at(-1)?.recordedAt ?? 0).getTime();
  const x = (iso: string) =>
    t1 === t0 ? w / 2 : 6 + ((new Date(iso).getTime() - t0) / (t1 - t0)) * (w - 12);
  const y = (v: number) => h - 10 - ((v - min) / range) * (h - 24);
  const spanHours = Math.round(((t1 - t0) / 3600000) * 10) / 10;
  return (
    <div className="mt-4">
      <h3 className="font-semibold">{title}</h3>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full"
        role="img"
        aria-label={L(
          `${title}走勢圖：${valid.length} 個記錄點，最高 ${max}${unit}，最低 ${min}${unit}`,
          `${title} chart: ${valid.length} recorded points, max ${max}${unit}, min ${min}${unit}`,
        )}
      >
        <polyline
          points={valid.map((p) => `${x(p.recordedAt).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ")}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {maxPoint && <circle cx={x(maxPoint.recordedAt)} cy={y(max)} r="4" fill="#c73e2e" />}
        {minPoint && <circle cx={x(minPoint.recordedAt)} cy={y(min)} r="4" fill="#2e9e5b" />}
        {anomalies.slice(0, 20).map((p, i) => (
          <circle key={i} cx={x(p.recordedAt)} cy={y(p.value)} r="3" fill="none" stroke="#e07b24" strokeWidth="2" />
        ))}
      </svg>
      <p className="text-sm leading-relaxed">
        <span style={{ color: "#c73e2e" }}>●</span> {L("最高", "Max")} <strong className="tabular-nums">{max}{unit}</strong>
        {maxPoint ? ` (${fmtTime(maxPoint.recordedAt, lang)})` : ""} ·{" "}
        <span style={{ color: "#2e9e5b" }}>●</span> {L("最低", "Min")} <strong className="tabular-nums">{min}{unit}</strong>
        {minPoint ? ` (${fmtTime(minPoint.recordedAt, lang)})` : ""} ·{" "}
        {L("最新", "Latest")} <strong className="tabular-nums">{valid.at(-1)?.value}{unit}</strong>
      </p>
      <p className="text-sm text-[var(--dim)]">
        {L(
          `${valid.length} 個記錄點，涵蓋約 ${spanHours} 小時${spanHours < 24 * 7 ? "（未夠七日，記錄累積中）" : ""}。`,
          `${valid.length} recorded points covering about ${spanHours} hours${spanHours < 24 * 7 ? " (less than seven days — history still building)" : ""}.`,
        )}{" "}
        {anomalies.length > 0
          ? L(
              `橙圈係異常點（偏離平均多過 2 個標準差，非官方定義）：${anomalies.slice(0, 3).map((p) => `${p.value}${unit} @ ${fmtTime(p.recordedAt, "zh")}`).join("；")}${anomalies.length > 3 ? ` 等 ${anomalies.length} 個` : ""}。${anomalyNote}`,
              `Orange rings are anomalies (over 2 standard deviations from the mean; not an official definition): ${anomalies.slice(0, 3).map((p) => `${p.value}${unit} @ ${fmtTime(p.recordedAt, "en")}`).join("; ")}${anomalies.length > 3 ? ` and ${anomalies.length - 3} more` : ""}. ${anomalyNote}`,
            )
          : L("無異常點（偏離平均多過 2 個標準差）。", "No anomalies (over 2 standard deviations from the mean).")}
      </p>
    </div>
  );
}

export function TrendsCard({ lang, dash }: { lang: Lang; dash: Dash }) {
  const L = L2(lang);
  const points = (metric: string) =>
    dash.trends.map((p) => ({ recordedAt: p.recordedAt, value: p.metrics[metric] ?? null }));
  const first = dash.trends[0]?.recordedAt;
  const last = dash.trends.at(-1)?.recordedAt;
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          `用每 15 分鐘真記錄快照畫，保留七日，唔補假數據。${first && last ? `現有記錄：${fmtTime(first, "zh")} 至 ${fmtTime(last, "zh")}（${dash.trends.length} 點）。` : "未有記錄。"}`,
          `Drawn from real snapshots recorded every 15 minutes, kept for seven days, never back-filled. ${first && last ? `Current history: ${fmtTime(first, "en")} to ${fmtTime(last, "en")} (${dash.trends.length} points).` : "No records yet."}`,
        )}
      </p>
      <TrendChart
        lang={lang}
        title={L("急症室最短第4/5類半數等候", "Shortest A&E Cat 4/5 median wait")}
        unit={L(" 分鐘", " min")}
        points={points("aeShortestMin")}
        anomalyNote={L("急症室等候受個案輕重影響，異常唔代表出錯。", "A&E waits vary with case mix; an anomaly is not necessarily an error.")}
      />
      <TrendChart
        lang={lang}
        title={L("口岸居民通道最差級別（0正常／1繁忙／2非常繁忙）", "Worst resident boundary band (0 normal / 1 busy / 2 very busy)")}
        unit=""
        points={points("boundaryMaxResident")}
        anomalyNote={L("級別係一般評估，唔係準確分鐘。", "Bands are general assessments, not exact minutes.")}
      />
      <TrendChart
        lang={lang}
        title={L("全港最高 AQHI", "Territory-highest AQHI")}
        unit=""
        points={points("aqhiMax")}
        anomalyNote=""
      />
      <TrendChart
        lang={lang}
        title={L("收藏停車場總空位", "Total favourite parking vacancies")}
        unit={L(" 個", "")}
        points={points("favParkingVacancy")}
        anomalyNote={L("改收藏停車場會令總數跳變，唔係真異常。", "Changing favourite car parks makes the total jump — not a real anomaly.")}
      />
    </div>
  );
}

/* ------------------------- cultural programmes ------------------------- */

export function CultureCard({
  lang,
  data,
  toast,
}: {
  lang: Lang;
  data: CultureData;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [district, setDistrict] = useState("all");
  const [when, setWhen] = useState<"weekend" | "7days" | "all">("weekend");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const weekendDates = useMemo(() => {
    const dates: string[] = [];
    for (let offset = 0; offset < 9 && dates.length < 2; offset++) {
      const iso = hkToday(offset);
      const [y = 1970, m = 1, d = 1] = iso.split("-").map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      if (dow === 6 || dow === 0) dates.push(iso);
    }
    return dates;
  }, []);
  const events = useMemo(() => {
    const q = query.trim().toLowerCase();
    const in7 = hkToday(7);
    return data.events.filter((e) => {
      if (district === "unknown" && e.district != null) return false;
      if (district !== "all" && district !== "unknown" && e.district?.en !== district) return false;
      if (when === "weekend" && !e.nextDates.some((d) => weekendDates.includes(d)) && !(e.nextDates[0] && e.nextDates[0] < (weekendDates[0] ?? "") && e.lastDate >= (weekendDates.at(-1) ?? ""))) return false;
      if (when === "7days" && !(e.nextDates[0] && e.nextDates[0] <= in7)) return false;
      if (q && !`${e.title.zh} ${e.title.en} ${e.venue.zh} ${e.venue.en}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, district, when, query, weekendDates]);
  const shown = showAll ? events.slice(0, 60) : events.slice(0, 15);
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          `康文署文化節目，每日更新；未來 90 日共 ${data.totalUpcoming} 個節目，顯示頭 ${Math.min(400, data.totalUpcoming)} 個。場地檔無地區欄，地區只按場地名入面明示嘅地區／地名推斷（${data.districtMatched}/${data.totalUpcoming} 個推斷到），其餘標「地區未明」，唔會亂估。`,
          `LCSD cultural programmes, updated daily; ${data.totalUpcoming} programmes in the next 90 days, first ${Math.min(400, data.totalUpcoming)} shown. The venue file has no district field, so district is inferred only from explicit district/area names in the venue name (${data.districtMatched}/${data.totalUpcoming} matched); the rest are labelled district not stated, never guessed.`,
        )}{" "}
        {L(
          "撳場地名開 Google Maps 路線（交通方式由 Google Maps 決定）。",
          "Tap a venue name for directions in Google Maps (travel mode is Google Maps' choice).",
        )}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={L("日期篩選", "Date filter")}>
        {(
          [
            ["weekend", L(`今個週末（${weekendDates.join("、")}）`, `This weekend (${weekendDates.join(", ")})`)],
            ["7days", L("未來七日", "Next 7 days")],
            ["all", L("全部即將舉行", "All upcoming")],
          ] as ["weekend" | "7days" | "all", string][]
        ).map(([id, label]) => (
          <Chip
            key={id}
            on={when === id}
            onClick={() => {
              setWhen(id);
              setShowAll(false);
              toast(L(`日期篩選：${label}`, `Date filter: ${label}`));
            }}
          >
            {label}
          </Chip>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label htmlFor="culture-district" className="font-medium">{L("地區", "District")}</label>
        <select
          id="culture-district"
          value={district}
          onChange={(e) => {
            setDistrict(e.target.value);
            setShowAll(false);
            toast(L(`地區篩選：${e.target.selectedOptions[0]?.text ?? e.target.value}`, `District filter: ${e.target.selectedOptions[0]?.text ?? e.target.value}`));
          }}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
        >
          <option value="all">{L("全部地區", "All districts")}</option>
          {DISTRICTS.map((d) => (
            <option key={d.code} value={d.name.en}>{bi(lang, d.name)}</option>
          ))}
          <option value="unknown">{L("地區未明（場地名推斷唔到）", "District not stated (not inferable from venue name)")}</option>
        </select>
        <label className="sr-only" htmlFor="culture-search">{L("搜尋節目", "Search programmes")}</label>
        <input
          id="culture-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={L("搜尋節目／場地（中英都得）", "Search programme / venue (Chinese or English)")}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">
        {L(`共 ${events.length} 個符合，顯示 ${shown.length} 個。`, `${events.length} match, showing ${shown.length}.`)}
      </p>
      <ul className="mt-1 divide-y divide-[var(--border)]">
        {shown.map((e) => (
          <li key={e.id} className="py-2.5">
            <p className="font-medium leading-relaxed">{bi(lang, e.title)}</p>
            <p className="text-sm text-[var(--dim)]">
              {bi(lang, e.venue) && !isGenericVenue(e.venue) ? (
                <PlaceRouteLink
                  lang={lang}
                  place={{ name: e.venue, query: stripVenueHall(e.venue) }}
                  appendHongKong
                  className="py-0.5"
                />
              ) : (
                bi(lang, e.venue) || L("場地未明", "Venue not stated")
              )}
              {e.district ? ` · ${bi(lang, e.district)}` : L(" · 地區未明", " · district not stated")}
              {bi(lang, e.price) ? ` · ${bi(lang, e.price)}` : ""}
              {bi(lang, e.ageLimit) ? ` · ${bi(lang, e.ageLimit)}` : ""}
            </p>
            <p className="text-sm">
              {bi(lang, e.predate)}
              {e.dateCount > 1
                ? L(`（共 ${e.dateCount} 日，至 ${e.lastDate}）`, ` (${e.dateCount} dates, until ${e.lastDate})`)
                : ""}
            </p>
            {bi(lang, e.desc) && (
              <p className="mt-0.5 text-sm text-[var(--dim)]">{bi(lang, e.desc)}…</p>
            )}
          </li>
        ))}
        {events.length === 0 && (
          <li className="py-3 text-[var(--dim)]">
            {L("呢個篩選無節目，試吓「全部即將舉行」或「地區未明」。", "No programmes under this filter — try All upcoming or District not stated.")}
          </li>
        )}
      </ul>
      {events.length > shown.length && (
        <button
          type="button"
          onClick={() => {
            setShowAll(true);
            toast(L(`顯示頭 60 個（共 ${events.length} 個）`, `Showing first 60 of ${events.length}`));
          }}
          className="mt-2 w-full rounded-lg border border-[var(--border)] py-2 text-sm font-medium text-[var(--accent)]"
        >
          {t(lang, "showMore")} ({events.length})
        </button>
      )}
    </div>
  );
}

/* --------------------------- exchange rates --------------------------- */

export function FxCard({
  lang,
  data,
  hibor,
  toast,
}: {
  lang: Lang;
  data: FxData;
  hibor?: HiborData | null;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [code, setCode] = useState("CNY");
  const [amount, setAmount] = useState("100");
  const [direction, setDirection] = useState<"toHkd" | "fromHkd">("toHkd");
  const rate = data.rates.find((r) => r.code === code) ?? data.rates[0];
  const value = Number(amount);
  const converted =
    rate?.rate && Number.isFinite(value)
      ? direction === "toHkd"
        ? value * rate.rate
        : value / rate.rate
      : null;
  const fmtRate = (r: number) =>
    r >= 1 ? r.toFixed(4) : r >= 0.01 ? r.toFixed(5) : r.toFixed(7);
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          `金管局每日參考匯率，匯率日期 ${data.date}${data.prevDate ? `（上一個公布日 ${data.prevDate}）` : ""}。公布可能滯後，唔一定係今日匯率；係參考價，唔係銀行買賣價。`,
          `HKMA daily reference rates, rate date ${data.date}${data.prevDate ? ` (previous publication ${data.prevDate})` : ""}. Publication can lag, so this may not be today's rate; reference only, not bank buy/sell rates.`,
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor="fx-amount" className="font-medium">{L("金額", "Amount")}</label>
        <input
          id="fx-amount"
          type="number"
          inputMode="decimal"
          min={0}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-32 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 tabular-nums"
        />
        <label htmlFor="fx-currency" className="font-medium">{L("貨幣", "Currency")}</label>
        <select
          id="fx-currency"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            toast(L(`貨幣：${e.target.value}`, `Currency: ${e.target.value}`));
          }}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
        >
          {data.rates.map((r) => (
            <option key={r.code} value={r.code}>
              {r.code} {bi(lang, r.name)}
            </option>
          ))}
        </select>
        <Chip
          on={direction === "toHkd"}
          onClick={() => {
            setDirection("toHkd");
            toast(L(`換算：${code} → 港元`, `Converting ${code} to HKD`));
          }}
        >
          {code} → HKD
        </Chip>
        <Chip
          on={direction === "fromHkd"}
          onClick={() => {
            setDirection("fromHkd");
            toast(L(`換算：港元 → ${code}`, `Converting HKD to ${code}`));
          }}
        >
          HKD → {code}
        </Chip>
      </div>
      <p className="mt-3 rounded-2xl bg-[var(--mist)] px-4 py-3 text-lg" role="status">
        {converted != null && rate
          ? direction === "toHkd"
            ? L(
                `${amount || 0} ${code} ≈ HK$${converted.toLocaleString("en-HK", { maximumFractionDigits: 2 })}（1 ${code} = HK$${fmtRate(rate.rate ?? 0)}）`,
                `${amount || 0} ${code} ≈ HK$${converted.toLocaleString("en-HK", { maximumFractionDigits: 2 })} (1 ${code} = HK$${fmtRate(rate.rate ?? 0)})`,
              )
            : L(
                `HK$${amount || 0} ≈ ${converted.toLocaleString("en-HK", { maximumFractionDigits: 2 })} ${code}（1 ${code} = HK$${fmtRate(rate.rate ?? 0)}）`,
                `HK$${amount || 0} ≈ ${converted.toLocaleString("en-HK", { maximumFractionDigits: 2 })} ${code} (1 ${code} = HK$${fmtRate(rate.rate ?? 0)})`,
              )
          : L("請輸入有效金額。", "Enter a valid amount.")}
      </p>
      {/* Two columns only while the card itself is full-width; at lg the
          cards sit two-abreast, so FX rows go single-column again rather
          than squeezing labels (v2026.12.31-10). */}
      <ul className="mt-3 grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-1">
        {data.rates.map((r) => {
          const delta =
            r.rate != null && r.prevRate != null ? r.rate - r.prevRate : null;
          return (
            <li key={r.code} className="flex items-baseline gap-3 border-b border-[var(--border)] py-1.5">
              {/* v2026.12.31-10: the label keeps its line (never squeezed
                  into vertical letter-by-letter wrapping); long numbers
                  stack in a right-aligned two-line block instead. The
                  label truncates with an ellipsis only when a long
                  English name at 大 font would otherwise overflow the
                  row (code always visible; full name in the converter). */}
              <span className="min-w-0 truncate">
                <strong>{r.code}</strong> {bi(lang, r.name)}
              </span>
              <span className="ml-auto shrink-0 text-right tabular-nums">
                <span className="whitespace-nowrap">
                  HK${r.rate != null ? fmtRate(r.rate) : "—"}
                  {/* Fixed-width arrow slot so rates align down the column
                      whether or not a row moved. */}
                  <span
                    aria-hidden={delta == null || delta === 0}
                    className="ml-1 inline-block w-4 text-right text-sm"
                    style={
                      delta != null && delta !== 0
                        ? { color: delta > 0 ? "#c73e2e" : "#2e9e5b" }
                        : undefined
                    }
                  >
                    {delta != null && delta !== 0 ? (delta > 0 ? "↑" : "↓") : " "}
                  </span>
                </span>
                {r.rate != null && r.rate < 0.1 && (
                  <span className="block whitespace-nowrap text-sm text-[var(--dim)]">
                    {L(
                      `（100 ${r.code} = HK$${(r.rate * 100).toFixed(2)}）`,
                      `(100 ${r.code} = HK$${(r.rate * 100).toFixed(2)})`,
                    )}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-sm text-[var(--dim)]">
        {L("箭嘴係同上一個公布日比較（港元兌該貨幣升／跌）。", "Arrows compare with the previous publication day (HKD per unit up/down).")}
      </p>
      <h3 className="mt-4 font-semibold">{L("港元拆息 HIBOR", "HIBOR (HKD interbank rates)")}</h3>
      {hibor ? (
        <>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            {L(
              `金管局每日定息，定息日期 ${hibor.date}${hibor.prevDate ? `（上一個公布日 ${hibor.prevDate}）` : ""}。公布可能滯後，唔一定係今日利率。`,
              `HKMA daily fixing, fixing date ${hibor.date}${hibor.prevDate ? ` (previous publication ${hibor.prevDate})` : ""}. Publication can lag, so this may not be today's rate.`,
            )}
          </p>
          <ul className="mt-2 grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-1">
            {hibor.rates.map((r) => {
              const delta =
                r.rate != null && r.prevRate != null ? r.rate - r.prevRate : null;
              return (
                <li key={r.key} className="flex items-baseline gap-3 border-b border-[var(--border)] py-1.5">
                  <span className="min-w-0 truncate">{bi(lang, r.name)}</span>
                  <span className="ml-auto shrink-0 text-right tabular-nums">
                    <span className="whitespace-nowrap font-semibold">
                      {r.rate != null ? `${r.rate.toFixed(5)}%` : "—"}
                      <span
                        aria-hidden={delta == null || delta === 0}
                        className="ml-1 inline-block w-4 text-right text-sm"
                        style={
                          delta != null && delta !== 0
                            ? { color: delta > 0 ? "#c73e2e" : "#2e9e5b" }
                            : undefined
                        }
                      >
                        {delta != null && delta !== 0 ? (delta > 0 ? "↑" : "↓") : " "}
                      </span>
                    </span>
                    {delta != null && delta !== 0 && (
                      <span className="block whitespace-nowrap text-sm text-[var(--dim)]">
                        {L(
                          `（較上個公布日 ${delta > 0 ? "+" : ""}${delta.toFixed(5)} 個百分點）`,
                          `(${delta > 0 ? "+" : ""}${delta.toFixed(5)} pp vs previous publication)`,
                        )}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L("HIBOR 暫時未能取得。", "HIBOR is unavailable right now.")}
        </p>
      )}
    </div>
  );
}

/* --------------------- government press releases --------------------- */

export function PressCard({ lang, data }: { lang: Lang; data: PressData }) {
  const L = L2(lang);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const q = query.trim().toLowerCase();
  const list = lang === "zh" ? data.itemsZh : data.itemsEn;
  const filtered = list.filter(
    (i) => !q || `${i.title} ${i.desc}`.toLowerCase().includes(q),
  );
  const shown = showAll ? filtered : filtered.slice(0, 10);
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          "政府新聞處新聞公報（最新在先，顯示頭 60 則）。撳標題開官方公報全文；呢度只顯示標題同摘要。",
          "Information Services Department press releases (latest first, up to 60 shown). Tap a title for the full official release; only title and summary are shown here.",
        )}
      </p>
      <label className="sr-only" htmlFor="press-search">{L("搜尋新聞公報關鍵字", "Search press releases by keyword")}</label>
      <input
        id="press-search"
        type="search"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setShowAll(false); }}
        placeholder={L("關鍵字篩選（中英都得）…", "Keyword filter (Chinese or English)…")}
        className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
      />
      <ul className="mt-1 divide-y divide-[var(--border)]">
        {shown.map((i) => {
          const link = i.link;
          return (
            <li key={i.id} className="py-2.5">
              <div className="text-xs font-semibold tabular-nums text-[var(--accent)]">
                {fmtTime(i.time, lang)}
              </div>
              {link ? (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={L(`開官方公報：${i.title}`, `Open official release: ${i.title}`)}
                  className="mt-0.5 block py-0.5 font-medium text-[var(--accent)] underline decoration-[var(--accent)]/50 underline-offset-4"
                >
                  {i.title}
                  <span aria-hidden className="ml-1 text-[0.8em] font-semibold">↗</span>
                </a>
              ) : (
                <p className="mt-0.5 font-medium">{i.title}</p>
              )}
              {i.desc && (
                <p className="mt-0.5 text-sm leading-relaxed text-[var(--dim)]">{i.desc}</p>
              )}
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="py-3 text-[var(--dim)]">
            {L("無符合關鍵字嘅公報，試吓改關鍵字。", "No releases match that keyword — try another.")}
          </li>
        )}
      </ul>
      {filtered.length > 10 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-2 w-full rounded-lg border border-[var(--border)] py-2 text-sm font-medium text-[var(--accent)]"
        >
          {showAll ? t(lang, "showLess") : `${t(lang, "showAll")} (${filtered.length})`}
        </button>
      )}
    </div>
  );
}

export { ageLabel, fmtTime };
export type { CardId };
