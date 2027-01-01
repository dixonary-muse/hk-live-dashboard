// v2026.12.31-12 生活資訊 (life information) sections: URBTIX events on
// sale, LCSD recreation programmes, public library RSS, government
// vacancies, RVD property indices, C&SD headline statistics, HKMA
// composite rate / mortgage survey, vaccination + respiratory pathogen
// figures, CLP EV chargers. Every figure comes from the dashboard
// payload; reference periods and single-language labels are shown as
// published, never filled in.

import { useMemo, useState } from "react";
import {
  bi,
  fmtKm,
  fmtTime,
  haversineKm,
  hkToday,
  t,
  type ClpEvData,
  type HealthXData,
  type HkmaXData,
  type Lang,
  type LibraryData,
  type ProgrammesData,
  type PropertyData,
  type StatsData,
  type UrbtixData,
  type VacanciesData,
} from "./lib";
import { PlaceRouteLink } from "./routelink";

const L2 = (lang: Lang) => (zh: string, en: string) => (lang === "zh" ? zh : en);

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "202611" or "11-2026" -> 2026 年 11 月 / Nov 2026. */
export function periodLabel(lang: Lang, period: string | null): string {
  if (!period) return "—";
  const m = /^(\d{4})(\d{2})$/.exec(period) ?? /^(\d{2})-(\d{4})$/.exec(period);
  if (!m) return period;
  const [y, mo] = period.includes("-")
    ? [Number(m[2]), Number(m[1])]
    : [Number(m[1]), Number(m[2])];
  if (!y || !mo || mo < 1 || mo > 12) return period;
  return lang === "zh" ? `${y} 年 ${mo} 月` : `${MONTHS_EN[mo - 1]} ${y}`;
}

/** CHP publishes "27 December 2026"; render in the UI language.
 *  Unparseable text is returned as published. */
export function longDateLabel(lang: Lang, text: string | null): string {
  if (!text) return "—";
  const m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(text.trim());
  if (!m) return text;
  const months = [
    "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december",
  ];
  const mo = months.indexOf((m[2] ?? "").toLowerCase()) + 1;
  if (!mo) return text;
  return lang === "zh"
    ? `${m[3]} 年 ${mo} 月 ${Number(m[1])} 日`
    : `${Number(m[1])} ${MONTHS_EN[mo - 1]} ${m[3]}`;
}

function shiftPeriod(period: string, deltaMonths: number): string {
  const y = Number(period.slice(0, 4));
  const mo = Number(period.slice(4, 6));
  const total = y * 12 + (mo - 1) + deltaMonths;
  const ny = Math.floor(total / 12);
  const nmo = (total % 12) + 1;
  return `${ny}${String(nmo).padStart(2, "0")}`;
}

const fmtNum = (v: number | null, digits = 1): string =>
  v == null ? "—" : v.toLocaleString("en-HK", { maximumFractionDigits: digits });

/** Label-left / numbers-right row; numbers stack on a second
 *  right-aligned line instead of squeezing the label (v2026.12.31-10). */
function NumberRow({
  label,
  main,
  sub,
  strong,
}: {
  label: React.ReactNode;
  main: string;
  sub?: string;
  strong?: boolean;
}) {
  return (
    <li className="flex items-baseline gap-3 border-b border-[var(--border)] py-1.5">
      <span className="min-w-0 flex-1">{label}</span>
      <span className="ml-auto max-w-[60%] shrink-0 text-right tabular-nums">
        <span className={`whitespace-nowrap ${strong ? "font-bold" : "font-semibold"}`}>
          {main}
        </span>
        {sub && <span className="block text-sm text-[var(--dim)]">{sub}</span>}
      </span>
    </li>
  );
}

function ShowMoreButton({
  lang,
  expanded,
  total,
  onClick,
}: {
  lang: Lang;
  expanded: boolean;
  total: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      className="mt-2 w-full rounded-lg border border-[var(--border)] py-2 text-sm font-medium text-[var(--accent)]"
    >
      {expanded ? t(lang, "showLess") : `${t(lang, "showMore")} (${total})`}
    </button>
  );
}

/* ------------------------- URBTIX on sale ------------------------- */

export function UrbtixSection({
  lang,
  data,
  toast,
}: {
  lang: Lang;
  data: UrbtixData | null;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const q = query.trim().toLowerCase();
  const events = (data?.events ?? []).filter(
    (e) =>
      !q ||
      `${e.title.zh} ${e.title.en} ${e.venue.zh} ${e.venue.en} ${e.category.zh} ${e.category.en}`
        .toLowerCase()
        .includes(q),
  );
  const shown = showAll ? events.slice(0, 40) : events.slice(0, 10);
  return (
    <div>
      <h3 className="mt-5 font-semibold">{L("城市售票網公開發售節目", "URBTIX events on sale")}</h3>
      {data ? (
        <>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            {L(
              `康文署每日清單（${data.batchDate.slice(0, 4)}-${data.batchDate.slice(4, 6)}-${data.batchDate.slice(6, 8)} 批次），共 ${data.total} 個公開發售節目，顯示頭 ${data.events.length} 個，按下一場日期排。清單無售罄標示，喺清單入面即係公開發售中；撳節目名去 URBTIX 買飛，撳場地名開 Google Maps 路線。`,
              `LCSD daily list (${data.batchDate.slice(0, 4)}-${data.batchDate.slice(4, 6)}-${data.batchDate.slice(6, 8)} batch): ${data.total} events on sale, first ${data.events.length} shown by next performance. The feed has no sold-out flag — listed means on sale through URBTIX. Tap a title to buy on URBTIX, a venue for Google Maps directions.`,
            )}
          </p>
          <label className="sr-only" htmlFor="urbtix-search">
            {L("搜尋公開發售節目", "Search events on sale")}
          </label>
          <input
            id="urbtix-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowAll(false);
            }}
            placeholder={L("搜尋節目／場地／類別（中英都得）", "Search event / venue / category")}
            className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          />
          <ul className="mt-1 divide-y divide-[var(--border)]">
            {shown.map((e) => (
              <li key={e.id} className="py-2.5">
                {e.link ? (
                  <a
                    href={e.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={L(`去 URBTIX：${bi(lang, e.title)}`, `Open on URBTIX: ${bi(lang, e.title)}`)}
                    className="block py-0.5 font-medium text-[var(--accent)] underline decoration-[var(--accent)]/50 underline-offset-4"
                  >
                    {bi(lang, e.title)}
                    <span aria-hidden className="ml-1 text-[0.8em] font-semibold">↗</span>
                  </a>
                ) : (
                  <p className="font-medium">{bi(lang, e.title)}</p>
                )}
                <p className="text-sm text-[var(--dim)]">
                  {bi(lang, e.venue) ? (
                    <PlaceRouteLink
                      lang={lang}
                      place={{ name: e.venue }}
                      appendHongKong
                      className="py-0.5"
                    />
                  ) : (
                    L("場地未明", "Venue not stated")
                  )}
                  {bi(lang, e.category) ? ` · ${bi(lang, e.category)}` : ""}
                  {bi(lang, e.region) ? ` · ${bi(lang, e.region)}` : ""}
                </p>
                <p className="text-sm tabular-nums">
                  {e.nextPerf
                    ? L(`下一場 ${e.nextPerf}`, `Next performance ${e.nextPerf}`)
                    : L(
                        `演出期 ${e.startDate} 至 ${e.endDate}`,
                        `Run ${e.startDate} to ${e.endDate}`,
                      )}
                  {e.perfCount > 1
                    ? L(`（共 ${e.perfCount} 場）`, ` (${e.perfCount} performances)`)
                    : ""}
                  {" · "}
                  <span className="font-medium text-[var(--accent)]">
                    {L("公開發售中", "On sale")}
                  </span>
                </p>
              </li>
            ))}
            {events.length === 0 && (
              <li className="py-3 text-[var(--dim)]">
                {L("無符合搜尋嘅節目。", "No events match that search.")}
              </li>
            )}
          </ul>
          {events.length > shown.length && (
            <ShowMoreButton
              lang={lang}
              expanded={showAll}
              total={events.length}
              onClick={() => {
                setShowAll((v) => !v);
                toast(
                  showAll
                    ? L("收起城市售票網清單", "URBTIX list collapsed")
                    : L(`顯示頭 40 個（共 ${events.length} 個）`, `Showing first 40 of ${events.length}`),
                );
              }}
            />
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L("城市售票網清單暫時未能取得。", "URBTIX list is unavailable right now.")}
        </p>
      )}
    </div>
  );
}

/* ------------------- LCSD recreation programmes ------------------- */

function enrolStatus(
  lang: Lang,
  item: ProgrammesData["items"][number],
  today: string,
): string {
  const L = L2(lang);
  const inWindow = (a: string, b: string) => a && b && today >= a && today <= b;
  if (item.placesLeft != null && item.placesLeft <= 0 && item.method !== "WALKIN") {
    return L("名額已滿（按來源剩餘名額）", "Full (per source places left)");
  }
  if (inWindow(item.openStart, item.openEnd)) {
    return L(`公開報名中（至 ${item.openEnd}）`, `Open enrolment (until ${item.openEnd})`);
  }
  if (inWindow(item.enrolStart, item.enrolEnd)) {
    return item.method === "BALLOT"
      ? L(`抽籤報名中（至 ${item.enrolEnd}）`, `Ballot enrolment open (until ${item.enrolEnd})`)
      : L(`報名中（至 ${item.enrolEnd}）`, `Enrolment open (until ${item.enrolEnd})`);
  }
  if (item.enrolStart && today < item.enrolStart) {
    return L(`${item.enrolStart} 開始報名`, `Enrolment opens ${item.enrolStart}`);
  }
  if (item.openStart && today < item.openStart) {
    return L(`${item.openStart} 公開報名`, `Open enrolment from ${item.openStart}`);
  }
  if (item.method === "WALKIN") return L("即場參加", "Walk-in");
  return L("報名期已過／見 SmartPLAY 詳情", "Enrolment closed / see SmartPLAY");
}

export function ProgrammesSection({
  lang,
  data,
  toast,
  onLoad,
  loading,
}: {
  lang: Lang;
  data: ProgrammesData | null;
  toast: (msg: string) => void;
  onLoad: () => void;
  loading: boolean;
}) {
  const L = L2(lang);
  const [district, setDistrict] = useState("all");
  const [type, setType] = useState("all");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const today = hkToday();
  const items = data?.items ?? [];
  const districts = useMemo(() => {
    const map = new Map<string, { zh: string; en: string }>();
    for (const i of items) if (i.district.en) map.set(i.district.en, i.district);
    return [...map.values()].sort((a, b) => a.en.localeCompare(b.en));
  }, [items]);
  const types = useMemo(() => {
    const map = new Map<string, { zh: string; en: string }>();
    for (const i of items) if (i.type.en) map.set(i.type.en, i.type);
    return [...map.values()].sort((a, b) => a.en.localeCompare(b.en));
  }, [items]);
  const q = query.trim().toLowerCase();
  const filtered = items.filter((i) => {
    if (district !== "all" && i.district.en !== district) return false;
    if (type !== "all" && i.type.en !== type) return false;
    if (
      q &&
      !`${i.name.zh} ${i.name.en} ${i.venue.zh} ${i.venue.en} ${i.type.zh} ${i.type.en}`
        .toLowerCase()
        .includes(q)
    )
      return false;
    return true;
  });
  const shown = showAll ? filtered.slice(0, 40) : filtered.slice(0, 10);
  return (
    <div>
      <h3 className="mt-5 font-semibold">
        {L("社區康樂體育活動（康文署）", "Community recreation & sports programmes (LCSD)")}
      </h3>
      {data && items.length > 0 ? (
        <>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            {L(
              `SmartPLAY 開放數據：未完結活動共 ${data.totalUpcoming} 個，顯示頭 ${items.length} 個（未開始嘅按開始日期排先，進行中嘅排後）。活動一般喺個半月前嘅 15 號公布；報名狀態按來源公布嘅報名／抽籤／公開報名日期同剩餘名額顯示，撳活動名去 SmartPLAY 報名，撳場地名開 Google Maps 路線。`,
              `SmartPLAY open data: ${data.totalUpcoming} programmes not yet ended, first ${items.length} shown (not-yet-started first by start date, then ongoing). Programmes are published about 1.5 months ahead on the 15th; enrolment status follows the published enrolment / ballot / open-enrolment dates and places left. Tap a programme to enrol on SmartPLAY, a venue for Google Maps directions.`,
            )}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label htmlFor="prog-district" className="font-medium">{L("地區", "District")}</label>
            <select
              id="prog-district"
              value={district}
              onChange={(e) => {
                setDistrict(e.target.value);
                setShowAll(false);
                toast(L(`地區篩選：${e.target.selectedOptions[0]?.text ?? ""}`, `District filter: ${e.target.selectedOptions[0]?.text ?? ""}`));
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
            >
              <option value="all">{L("全部地區", "All districts")}</option>
              {districts.map((d) => (
                <option key={d.en} value={d.en}>{bi(lang, d)}</option>
              ))}
            </select>
            <label htmlFor="prog-type" className="font-medium">{L("活動類別", "Activity")}</label>
            <select
              id="prog-type"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setShowAll(false);
                toast(L(`活動類別：${e.target.selectedOptions[0]?.text ?? ""}`, `Activity filter: ${e.target.selectedOptions[0]?.text ?? ""}`));
              }}
              className="min-w-0 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
            >
              <option value="all">{L("全部類別", "All activities")}</option>
              {types.map((d) => (
                <option key={d.en} value={d.en}>{bi(lang, d)}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor="prog-search">{L("搜尋康體活動", "Search programmes")}</label>
            <input
              id="prog-search"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowAll(false);
              }}
              placeholder={L("搜尋活動／場地（中英都得）", "Search programme / venue")}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            />
          </div>
          <p className="mt-2 text-sm text-[var(--dim)]">
            {L(`共 ${filtered.length} 個符合，顯示 ${shown.length} 個。`, `${filtered.length} match, showing ${shown.length}.`)}
          </p>
          <ul className="mt-1 divide-y divide-[var(--border)]">
            {shown.map((i) => {
              const link = lang === "zh" ? i.linkZh || i.linkEn : i.linkEn || i.linkZh;
              return (
                <li key={i.id} className="py-2.5">
                  {link ? (
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={L(`去 SmartPLAY 報名：${bi(lang, i.name)}`, `Enrol on SmartPLAY: ${bi(lang, i.name)}`)}
                      className="block py-0.5 font-medium text-[var(--accent)] underline decoration-[var(--accent)]/50 underline-offset-4"
                    >
                      {bi(lang, i.name)}
                      <span aria-hidden className="ml-1 text-[0.8em] font-semibold">↗</span>
                    </a>
                  ) : (
                    <p className="font-medium">{bi(lang, i.name)}</p>
                  )}
                  <p className="text-sm text-[var(--dim)]">
                    {bi(lang, i.venue) ? (
                      <PlaceRouteLink
                        lang={lang}
                        place={{ name: i.venue }}
                        appendHongKong
                        className="py-0.5"
                      />
                    ) : (
                      L("場地未明", "Venue not stated")
                    )}
                    {bi(lang, i.district) ? ` · ${bi(lang, i.district)}` : ""}
                    {bi(lang, i.type) ? ` · ${bi(lang, i.type)}` : ""}
                    {bi(lang, i.target) ? ` · ${bi(lang, i.target)}` : ""}
                  </p>
                  <p className="text-sm tabular-nums">
                    {i.startDate}
                    {i.endDate && i.endDate !== i.startDate ? ` – ${i.endDate}` : ""}
                    {bi(lang, i.day) ? ` · ${bi(lang, i.day)}` : ""}
                    {i.startTime ? ` · ${i.startTime}${i.endTime ? `–${i.endTime}` : ""}` : ""}
                    {i.fee != null ? L(` · 費用 HK$${fmtNum(i.fee, 0)}`, ` · Fee HK$${fmtNum(i.fee, 0)}`) : ""}
                    {i.placesLeft != null && i.quota != null
                      ? L(` · 剩餘名額 ${i.placesLeft}/${i.quota}`, ` · Places left ${i.placesLeft}/${i.quota}`)
                      : ""}
                  </p>
                  <p className="text-sm font-medium text-[var(--accent)]">
                    {enrolStatus(lang, i, today)}
                  </p>
                </li>
              );
            })}
            {filtered.length === 0 && (
              <li className="py-3 text-[var(--dim)]">
                {L("呢個篩選無活動，試吓放寬地區／類別。", "No programmes under this filter — widen district/activity.")}
              </li>
            )}
          </ul>
          {filtered.length > shown.length && (
            <ShowMoreButton
              lang={lang}
              expanded={showAll}
              total={filtered.length}
              onClick={() => {
                setShowAll((v) => !v);
                toast(
                  showAll
                    ? L("收起康體活動清單", "Programme list collapsed")
                    : L(`顯示頭 40 個（共 ${filtered.length} 個）`, `Showing first 40 of ${filtered.length}`),
                );
              }}
            />
          )}
        </>
      ) : (
        <div className="mt-1">
          <p className="text-sm text-[var(--dim)]">
            {loading
              ? L("康體活動清單載入中…", "Loading recreation programmes…")
              : L(
                  "康體活動清單（SmartPLAY）未載入；撳下面載入，可按地區同活動類別篩選。",
                  "Recreation programme list (SmartPLAY) not loaded yet — tap to load, then filter by district and activity.",
                )}
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              toast(L("載入康體活動清單中…", "Loading recreation programmes…"));
              onLoad();
            }}
            className="mt-2 rounded-full px-5 py-2 font-bold disabled:opacity-60"
            style={{ background: "var(--accent)", color: "var(--on-accent)" }}
          >
            {L("載入康體活動清單", "Load programme list")}
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------------- public library RSS ---------------------- */

function LibraryList({
  lang,
  items,
  cap,
}: {
  lang: Lang;
  items: LibraryData["noticesZh"];
  cap: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? items : items.slice(0, cap);
  return (
    <>
      <ul className="mt-1 divide-y divide-[var(--border)]">
        {shown.map((i, idx) => (
          <li key={`${i.link}-${idx}`} className="py-2">
            {i.time && (
              <div className="text-xs font-semibold tabular-nums text-[var(--accent)]">
                {fmtTime(i.time, lang)}
              </div>
            )}
            {i.link ? (
              <a
                href={i.link}
                target="_blank"
                rel="noopener noreferrer"
                className="block py-0.5 font-medium text-[var(--accent)] underline decoration-[var(--accent)]/50 underline-offset-4"
              >
                {i.title}
                <span aria-hidden className="ml-1 text-[0.8em] font-semibold">↗</span>
              </a>
            ) : (
              <p className="font-medium">{i.title}</p>
            )}
            {i.desc && <p className="mt-0.5 text-sm text-[var(--dim)]">{i.desc}</p>}
          </li>
        ))}
      </ul>
      {items.length > cap && (
        <ShowMoreButton
          lang={lang}
          expanded={showAll}
          total={items.length}
          onClick={() => setShowAll((v) => !v)}
        />
      )}
    </>
  );
}

export function LibrarySection({
  lang,
  data,
}: {
  lang: Lang;
  data: LibraryData | null;
}) {
  const L = L2(lang);
  const notices = data ? (lang === "zh" ? data.noticesZh : data.noticesEn) : [];
  const eres = data ? (lang === "zh" ? data.eresZh : data.eresEn) : [];
  const newAdd = data ? (lang === "zh" ? data.newZh : data.newEn) : [];
  return (
    <div>
      <h3 className="mt-5 font-semibold">{L("公共圖書館", "Public libraries")}</h3>
      {data ? (
        <>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            {L(
              "香港公共圖書館 RSS（每周更新），跟目前語言顯示，撳標題開圖書館網站原文。",
              "Hong Kong Public Libraries RSS (weekly), in the current language; tap a title for the library website.",
            )}
          </p>
          <h4 className="mt-3 font-medium">{L("圖書館通告", "Library notices")}</h4>
          {notices.length > 0 ? (
            <LibraryList lang={lang} items={notices} cap={5} />
          ) : (
            <p className="mt-1 text-sm text-[var(--dim)]">{L("暫時無通告。", "No notices right now.")}</p>
          )}
          <h4 className="mt-3 font-medium">
            {L("電子資源／電子書推介", "E-resources & e-book highlights")}
          </h4>
          {eres.length > 0 ? (
            <LibraryList lang={lang} items={eres} cap={5} />
          ) : (
            <p className="mt-1 text-sm text-[var(--dim)]">
              {L("暫時無電子資源推介。", "No e-resource highlights right now.")}
            </p>
          )}
          <h4 className="mt-3 font-medium">{L("新書上架（成人外借書）", "New additions (adult lending books)")}</h4>
          {newAdd.length > 0 ? (
            <LibraryList lang={lang} items={newAdd} cap={6} />
          ) : (
            <p className="mt-1 text-sm text-[var(--dim)]">
              {L(
                "圖書館目錄新書 RSS 而家回傳服務暫停頁，暫時攞唔到新書清單；恢復後會自動顯示，唔會用舊資料扮新書。",
                "The catalogue new-additions RSS currently returns a service-suspension page, so the new-books list is unavailable; it will appear automatically when the feed returns — old data is never passed off as new.",
              )}
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L("圖書館 RSS 暫時未能取得。", "Library RSS is unavailable right now.")}
        </p>
      )}
    </div>
  );
}

/* --------------------- government vacancies --------------------- */

export function JobsCard({
  lang,
  data,
  toast,
}: {
  lang: Lang;
  data: VacanciesData;
  toast: (msg: string) => void;
}) {
  const L = L2(lang);
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const today = hkToday();
  const depts = useMemo(() => {
    const map = new Map<string, { zh: string; en: string }>();
    for (const j of data.jobs) if (j.dept.en) map.set(j.dept.en, j.dept);
    return [...map.values()].sort((a, b) => a.en.localeCompare(b.en));
  }, [data]);
  const q = query.trim().toLowerCase();
  const filtered = data.jobs.filter((j) => {
    if (dept !== "all" && j.dept.en !== dept) return false;
    if (
      q &&
      !`${j.title.zh} ${j.title.en} ${j.dept.zh} ${j.dept.en} ${j.division.zh} ${j.division.en}`
        .toLowerCase()
        .includes(q)
    )
      return false;
    return true;
  });
  const shown = showAll ? filtered : filtered.slice(0, 12);
  const daysLeft = (closing: string | null): number | null => {
    if (!closing) return null;
    const ms = Date.parse(`${closing}T00:00:00+08:00`) - Date.parse(`${today}T00:00:00+08:00`);
    return Math.round(ms / 86400_000);
  };
  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        {L(
          `公務員事務局政府職位空缺，每小時更新；現正招聘共 ${data.total} 個，按截止日期排（無特定截止日期嘅排最後）。撳「官方詳情」開招聘原文；薪酬同截止日期以官方公布為準。`,
          `Civil Service Bureau government vacancies, updated hourly; ${data.total} posts now advertised, sorted by closing date (no-specific-closing-date posts last). Tap Official details for the posting; salary and closing dates are as published.`,
        )}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label htmlFor="jobs-dept" className="font-medium">{L("部門", "Department")}</label>
        <select
          id="jobs-dept"
          value={dept}
          onChange={(e) => {
            setDept(e.target.value);
            setShowAll(false);
            toast(L(`部門篩選：${e.target.selectedOptions[0]?.text ?? ""}`, `Department filter: ${e.target.selectedOptions[0]?.text ?? ""}`));
          }}
          className="min-w-0 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2"
        >
          <option value="all">{L("全部部門", "All departments")}</option>
          {depts.map((d) => (
            <option key={d.en} value={d.en}>{bi(lang, d)}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="jobs-search">{L("搜尋職位空缺", "Search vacancies")}</label>
        <input
          id="jobs-search"
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShowAll(false);
          }}
          placeholder={L("關鍵字：職位／部門（中英都得）", "Keyword: post / department")}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">
        {L(`共 ${filtered.length} 個符合，顯示 ${shown.length} 個。`, `${filtered.length} match, showing ${shown.length}.`)}
      </p>
      <ul className="mt-1 divide-y divide-[var(--border)]">
        {shown.map((j) => {
          const left = daysLeft(j.closing);
          const generic = j.link.includes("JVE_001.action");
          return (
            <li key={j.id} className="py-2.5">
              <p className="font-medium leading-relaxed">
                {bi(lang, j.title)}
                <span className="ml-2 rounded-full bg-[var(--mist)] px-2 py-0.5 text-xs font-semibold">
                  {j.isCivilService ? L("公務員職位", "Civil service") : L("非公務員職位", "Non-civil-service")}
                </span>
              </p>
              <p className="text-sm text-[var(--dim)]">
                {bi(lang, j.dept)}
                {bi(lang, j.division) ? ` · ${bi(lang, j.division)}` : ""}
                {j.pubDate ? L(` · ${j.pubDate} 公布`, ` · posted ${j.pubDate}`) : ""}
              </p>
              {bi(lang, j.salary) && (
                <p className="text-sm tabular-nums">{bi(lang, j.salary)}</p>
              )}
              <p className="text-sm">
                {j.noClosing || !j.closing ? (
                  L("無特定截止申請日期", "No specific closing date")
                ) : (
                  <>
                    {L(`截止申請 ${j.closing}`, `Closes ${j.closing}`)}
                    {left != null && left >= 0 && left <= 7 && (
                      <span className="ml-2 font-semibold" style={{ color: "#c73e2e" }}>
                        {left === 0 ? L("今日截止", "Closes today") : L(`仲有 ${left} 日`, `${left} days left`)}
                      </span>
                    )}
                  </>
                )}
                {" · "}
                <a
                  href={j.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={L(
                    `開官方招聘詳情：${bi(lang, j.title)}`,
                    `Open official posting: ${bi(lang, j.title)}`,
                  )}
                  className="py-0.5 font-medium text-[var(--accent)] underline decoration-[var(--accent)]/50 underline-offset-4"
                >
                  {generic
                    ? L("政府職位空缺查詢系統", "Government Vacancies Enquiry System")
                    : L("官方詳情", "Official details")}
                  <span aria-hidden className="ml-1 text-[0.8em] font-semibold">↗</span>
                </a>
              </p>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="py-3 text-[var(--dim)]">
            {L("無符合嘅空缺，試吓改關鍵字或部門。", "No vacancies match — try another keyword or department.")}
          </li>
        )}
      </ul>
      {filtered.length > shown.length && (
        <ShowMoreButton
          lang={lang}
          expanded={showAll}
          total={filtered.length}
          onClick={() => {
            setShowAll((v) => !v);
            toast(
              showAll
                ? L("收起職位空缺清單", "Vacancy list collapsed")
                : L(`顯示全部 ${filtered.length} 個空缺`, `Showing all ${filtered.length} vacancies`),
            );
          }}
        />
      )}
    </div>
  );
}

/* ---------------- property / statistics / HKMA ---------------- */

function IndexRows({
  lang,
  index,
}: {
  lang: Lang;
  index: PropertyData["price"];
}) {
  const L = L2(lang);
  return (
    <ul className="mt-1">
      {index.series.map((s) => {
        const delta =
          s.value != null && s.prevValue != null && s.prevValue !== 0
            ? ((s.value - s.prevValue) / s.prevValue) * 100
            : null;
        return (
          <NumberRow
            key={s.key}
            strong={s.key === "ALL"}
            label={
              <>
                {bi(lang, s.label)}
                {s.remark === "P" && (
                  <span className="text-[var(--dim)]">{L("（臨時數字）", " (provisional)")}</span>
                )}
              </>
            }
            main={fmtNum(s.value, 1)}
            sub={
              delta != null
                ? L(
                    `（較上月 ${delta > 0 ? "+" : ""}${delta.toFixed(2)}%）`,
                    `(${delta > 0 ? "+" : ""}${delta.toFixed(2)}% MoM)`,
                  )
                : undefined
            }
          />
        );
      })}
    </ul>
  );
}

export function PropertySection({
  lang,
  data,
}: {
  lang: Lang;
  data: PropertyData | null;
}) {
  const L = L2(lang);
  return (
    <div>
      <h3 className="mt-5 font-semibold">{L("樓市指數（差餉物業估價署）", "Property indices (Rating and Valuation Dept)")}</h3>
      {data ? (
        <>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            {L(
              `私人住宅售價／租金指數（1999 年 = 100），每月公布；最新參考月份 ${periodLabel(lang, data.price.month)}，最新月份為臨時數字，之後可能修訂。只顯示已公布數字，唔做預測。`,
              `Private domestic price / rental indices (1999 = 100), monthly; latest reference month ${periodLabel(lang, data.price.month)}, provisional and subject to revision. Published figures only — no forecasts.`,
            )}
          </p>
          <h4 className="mt-3 font-medium">
            {L(`售價指數（${periodLabel(lang, data.price.month)}）`, `Price indices (${periodLabel(lang, data.price.month)})`)}
          </h4>
          <IndexRows lang={lang} index={data.price} />
          <h4 className="mt-3 font-medium">
            {L(`租金指數（${periodLabel(lang, data.rent.month)}）`, `Rental indices (${periodLabel(lang, data.rent.month)})`)}
          </h4>
          <IndexRows lang={lang} index={data.rent} />
          {data.sales && (
            <>
              <h4 className="mt-3 font-medium">
                {L(`住宅買賣合約（${periodLabel(lang, data.sales.month)}）`, `Domestic sale & purchase agreements (${periodLabel(lang, data.sales.month)})`)}
              </h4>
              <ul className="mt-1">
                <NumberRow
                  label={L("一手成交宗數", "Primary sales (agreements)")}
                  main={fmtNum(data.sales.primaryNo, 0)}
                  sub={
                    data.sales.prevPrimaryNo != null
                      ? L(`（上月 ${fmtNum(data.sales.prevPrimaryNo, 0)} 宗）`, `(prev month ${fmtNum(data.sales.prevPrimaryNo, 0)})`)
                      : undefined
                  }
                />
                <NumberRow
                  label={L("一手總代價", "Primary total consideration")}
                  main={L(`HK$${fmtNum(data.sales.primaryConsideration, 0)} 百萬`, `HK$${fmtNum(data.sales.primaryConsideration, 0)}m`)}
                />
                <NumberRow
                  label={L("二手成交宗數", "Secondary sales (agreements)")}
                  main={fmtNum(data.sales.secondaryNo, 0)}
                  sub={
                    data.sales.prevSecondaryNo != null
                      ? L(`（上月 ${fmtNum(data.sales.prevSecondaryNo, 0)} 宗）`, `(prev month ${fmtNum(data.sales.prevSecondaryNo, 0)})`)
                      : undefined
                  }
                />
                <NumberRow
                  label={L("二手總代價", "Secondary total consideration")}
                  main={L(`HK$${fmtNum(data.sales.secondaryConsideration, 0)} 百萬`, `HK$${fmtNum(data.sales.secondaryConsideration, 0)}m`)}
                />
              </ul>
            </>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L("樓市指數暫時未能取得。", "Property indices are unavailable right now.")}
        </p>
      )}
    </div>
  );
}

export function StatsSection({
  lang,
  data,
}: {
  lang: Lang;
  data: StatsData | null;
}) {
  const L = L2(lang);
  const popLabel = (period: string) => {
    const y = period.slice(0, 4);
    const mo = period.slice(4, 6);
    if (mo === "06") return L(`${y} 年年中`, `mid-${y}`);
    if (mo === "12") return L(`${y} 年年底`, `end-${y}`);
    return periodLabel(lang, period);
  };
  return (
    <div>
      <h3 className="mt-5 font-semibold">{L("政府統計處主要數字", "Census and Statistics Department headlines")}</h3>
      {data ? (
        <>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            {L(
              "消費物價指數同失業率每月公布（失業率為三個月移動平均），人口每半年公布；每個數字都標明參考期，唔係即時數字。",
              "CPI and unemployment are monthly (unemployment is a 3-month moving average), population half-yearly; every figure carries its reference period — none of this is real-time.",
            )}
          </p>
          <ul className="mt-1">
            {data.cpi && (
              <NumberRow
                label={L(
                  `綜合消費物價指數（${periodLabel(lang, data.cpi.period)}，2019 年 10 月至 2020 年 9 月 = 100）`,
                  `Composite CPI (${periodLabel(lang, data.cpi.period)}, Oct 2019–Sep 2020 = 100)`,
                )}
                main={fmtNum(data.cpi.index, 1)}
                sub={
                  data.cpi.yoy != null
                    ? L(
                        `（按年 ${data.cpi.yoy > 0 ? "+" : ""}${data.cpi.yoy.toFixed(1)}%${data.cpi.prevYoy != null ? `；上月 ${data.cpi.prevYoy > 0 ? "+" : ""}${data.cpi.prevYoy.toFixed(1)}%` : ""}）`,
                        `(YoY ${data.cpi.yoy > 0 ? "+" : ""}${data.cpi.yoy.toFixed(1)}%${data.cpi.prevYoy != null ? `; prev ${data.cpi.prevYoy > 0 ? "+" : ""}${data.cpi.prevYoy.toFixed(1)}%` : ""})`,
                      )
                    : undefined
                }
              />
            )}
            {data.underlying && (
              <NumberRow
                label={L(
                  `基本消費物價指數（${periodLabel(lang, data.underlying.period)}，撇除政府一次性紓緩措施）`,
                  `Underlying Composite CPI (${periodLabel(lang, data.underlying.period)}, netting out one-off relief)`,
                )}
                main={fmtNum(data.underlying.index, 1)}
                sub={
                  data.underlying.yoy != null
                    ? L(
                        `（按年 ${data.underlying.yoy > 0 ? "+" : ""}${data.underlying.yoy.toFixed(1)}%${data.underlying.prevYoy != null ? `；上月 ${data.underlying.prevYoy > 0 ? "+" : ""}${data.underlying.prevYoy.toFixed(1)}%` : ""}）`,
                        `(YoY ${data.underlying.yoy > 0 ? "+" : ""}${data.underlying.yoy.toFixed(1)}%${data.underlying.prevYoy != null ? `; prev ${data.underlying.prevYoy > 0 ? "+" : ""}${data.underlying.prevYoy.toFixed(1)}%` : ""})`,
                      )
                    : undefined
                }
              />
            )}
            {data.unemployment && (
              <NumberRow
                label={L(
                  `失業率（經季節性調整，${periodLabel(lang, shiftPeriod(data.unemployment.period, -2))}至${periodLabel(lang, data.unemployment.period)}${data.unemployment.provisional ? "，臨時數字" : ""}）`,
                  `Unemployment rate, seasonally adjusted (${periodLabel(lang, shiftPeriod(data.unemployment.period, -2))}–${periodLabel(lang, data.unemployment.period)}${data.unemployment.provisional ? ", provisional" : ""})`,
                )}
                main={data.unemployment.saur != null ? `${data.unemployment.saur.toFixed(1)}%` : "—"}
                sub={L(
                  `（未調整 ${data.unemployment.ur != null ? `${data.unemployment.ur.toFixed(1)}%` : "—"}${data.unemployment.prevSaur != null ? `；上期 ${data.unemployment.prevSaur.toFixed(1)}%` : ""}）`,
                  `(unadjusted ${data.unemployment.ur != null ? `${data.unemployment.ur.toFixed(1)}%` : "—"}${data.unemployment.prevSaur != null ? `; prev period ${data.unemployment.prevSaur.toFixed(1)}%` : ""})`,
                )}
              />
            )}
            {data.population && (
              <NumberRow
                label={L(
                  `人口（${popLabel(data.population.period)}${data.population.provisional ? "，臨時數字" : ""}）`,
                  `Population (${popLabel(data.population.period)}${data.population.provisional ? ", provisional" : ""})`,
                )}
                main={
                  data.population.valueThousands != null
                    ? L(
                        `${fmtNum(data.population.valueThousands * 1000, 0)} 人`,
                        fmtNum(data.population.valueThousands * 1000, 0),
                      )
                    : "—"
                }
                sub={
                  data.population.prevValueThousands != null && data.population.prevPeriod
                    ? L(
                        `（${popLabel(data.population.prevPeriod)} ${fmtNum(data.population.prevValueThousands * 1000, 0)} 人）`,
                        `(${popLabel(data.population.prevPeriod)} ${fmtNum(data.population.prevValueThousands * 1000, 0)})`,
                      )
                    : undefined
                }
              />
            )}
          </ul>
        </>
      ) : (
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L("政府統計處數字暫時未能取得。", "C&SD figures are unavailable right now.")}
        </p>
      )}
    </div>
  );
}

export function HkmaXSection({
  lang,
  data,
}: {
  lang: Lang;
  data: HkmaXData | null;
}) {
  const L = L2(lang);
  const pct = (v: number | null, digits = 2) =>
    v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(digits)}%`;
  return (
    <div>
      <h3 className="mt-5 font-semibold">
        {L("綜合利率同住宅按揭統計（金管局）", "Composite rate & residential mortgage survey (HKMA)")}
      </h3>
      {data && (data.composite || data.mortgage) ? (
        <>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            {L(
              "金管局每月統計；參考月份標喺每行，公布會滯後，唔係即時利率，亦唔係個別銀行按揭息率。",
              "HKMA monthly statistics; the reference month is on each row and publication lags — not a live rate and not any bank's mortgage offer.",
            )}
          </p>
          <ul className="mt-1">
            {data.composite && (
              <NumberRow
                label={L(
                  `綜合利率（${periodLabel(lang, data.composite.month.replace("-", ""))}，港元利率敏感負債加權平均）`,
                  `Composite interest rate (${periodLabel(lang, data.composite.month.replace("-", ""))}, weighted average of HKD interest-sensitive liabilities)`,
                )}
                main={data.composite.rate != null ? `${data.composite.rate.toFixed(2)}%` : "—"}
                sub={
                  data.composite.prevRate != null && data.composite.prevMonth
                    ? L(
                        `（${periodLabel(lang, data.composite.prevMonth.replace("-", ""))} ${data.composite.prevRate.toFixed(2)}%）`,
                        `(${periodLabel(lang, data.composite.prevMonth.replace("-", ""))} ${data.composite.prevRate.toFixed(2)}%)`,
                      )
                    : undefined
                }
              />
            )}
            {data.mortgage && (
              <>
                <NumberRow
                  label={L(
                    `未償還住宅按揭貸款（${periodLabel(lang, data.mortgage.month.replace("-", ""))}月底）`,
                    `Outstanding residential mortgage loans (end-${periodLabel(lang, data.mortgage.month.replace("-", ""))})`,
                  )}
                  main={
                    data.mortgage.outstandingAmt != null
                      ? L(
                          `HK$${fmtNum(data.mortgage.outstandingAmt / 1000, 1)} 十億`,
                          `HK$${fmtNum(data.mortgage.outstandingAmt / 1000, 1)}bn`,
                        )
                      : "—"
                  }
                  sub={L(
                    `（按月 ${pct(data.mortgage.outstandingMomPct)}；按年 ${pct(data.mortgage.outstandingYoyPct)}）`,
                    `(MoM ${pct(data.mortgage.outstandingMomPct)}; YoY ${pct(data.mortgage.outstandingYoyPct)})`,
                  )}
                />
                <NumberRow
                  label={L("新批核住宅按揭貸款（該月）", "New residential mortgage loans approved (that month)")}
                  main={
                    data.mortgage.newApprovedAmt != null
                      ? L(
                          `HK$${fmtNum(data.mortgage.newApprovedAmt / 1000, 1)} 十億`,
                          `HK$${fmtNum(data.mortgage.newApprovedAmt / 1000, 1)}bn`,
                        )
                      : "—"
                  }
                  sub={L(
                    `（按月 ${pct(data.mortgage.newApprovedMomPct)}）`,
                    `(MoM ${pct(data.mortgage.newApprovedMomPct)})`,
                  )}
                />
                <NumberRow
                  label={L("按揭拖欠比率（逾期逾 3 個月）", "Mortgage delinquency ratio (overdue > 3 months)")}
                  main={
                    data.mortgage.delinquencyRatio != null
                      ? `${data.mortgage.delinquencyRatio.toFixed(2)}%`
                      : "—"
                  }
                />
                <NumberRow
                  label={L(
                    "新批核貸款利率基準分佈（HIBOR／最優惠利率／定息／其他）",
                    "New loans by interest-rate basis (HIBOR / BLR / fixed / other)",
                  )}
                  main={`${fmtNum(data.mortgage.shareHiborPct, 1)}% / ${fmtNum(data.mortgage.shareBlrPct, 1)}%`}
                  sub={`${fmtNum(data.mortgage.shareFixedPct, 1)}% / ${fmtNum(data.mortgage.shareOtherPct, 1)}%`}
                />
              </>
            )}
          </ul>
        </>
      ) : (
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L("金管局綜合利率／按揭統計暫時未能取得。", "HKMA composite rate / mortgage survey is unavailable right now.")}
        </p>
      )}
    </div>
  );
}

/* --------------- vaccination + respiratory pathogens --------------- */

export function HealthXSection({
  lang,
  data,
}: {
  lang: Lang;
  data: HealthXData | null;
}) {
  const L = L2(lang);
  if (!data || (!data.vaccination && !data.respiratory)) {
    return (
      <div>
        <h3 className="mt-5 font-semibold">
          {L("疫苗接種劑數・呼吸道病原體檢測", "Vaccination doses & respiratory pathogen detection")}
        </h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L("衞生防護中心數字暫時未能取得。", "CHP figures are unavailable right now.")}
        </p>
      </div>
    );
  }
  const v = data.vaccination;
  const r = data.respiratory;
  return (
    <div>
      <h3 className="mt-5 font-semibold">
        {L("疫苗接種劑數・呼吸道病原體檢測", "Vaccination doses & respiratory pathogen detection")}
      </h3>
      {v && (
        <>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            {L(
              `政府防疫注射計劃累計接種劑數（衞生防護中心，每月更新），截至 ${longDateLabel(lang, v.asAt)}；只計目標組別喺計劃下接種嘅劑數，唔包括其他途徑。數字只作資訊，唔係醫療建議。`,
              `Government Vaccination Programme cumulative doses (CHP, monthly), as at ${longDateLabel(lang, v.asAt)}; target groups under the programme only, excluding other sectors. Information only, not medical advice.`,
            )}
          </p>
          <ul className="mt-1">
            <NumberRow
              label={L("季節性流感疫苗累計劑數", "Seasonal influenza vaccine doses (cumulative)")}
              main={fmtNum(v.fluDoses, 0)}
              sub={
                v.prevFluDoses != null && v.prevAsAt
                  ? L(`（上次公布 ${longDateLabel(lang, v.prevAsAt)}：${fmtNum(v.prevFluDoses, 0)}）`, `(previous release ${longDateLabel(lang, v.prevAsAt)}: ${fmtNum(v.prevFluDoses, 0)})`)
                  : undefined
              }
            />
            <NumberRow
              label={L("肺炎球菌疫苗累計劑數", "Pneumococcal vaccine doses (cumulative)")}
              main={fmtNum(v.pneumoDoses, 0)}
              sub={
                v.prevPneumoDoses != null && v.prevAsAt
                  ? L(`（上次公布 ${longDateLabel(lang, v.prevAsAt)}：${fmtNum(v.prevPneumoDoses, 0)}）`, `(previous release ${longDateLabel(lang, v.prevAsAt)}: ${fmtNum(v.prevPneumoDoses, 0)})`)
                  : undefined
              }
            />
          </ul>
        </>
      )}
      {r && (
        <>
          <p className="mt-3 text-sm text-[var(--dim)]">
            {L(
              `呼吸道樣本病原體檢測（衞生防護中心，每季公布逐周數字）：最新公布第 ${r.week ?? "—"} 周（${r.dateRange}），檢測樣本 ${fmtNum(r.tested, 0)} 個。公布會滯後，唔係即時疫情數字。`,
              `Respiratory specimen pathogen detection (CHP, weekly rows published quarterly): latest published week ${r.week ?? "—"} (${r.dateRange}), ${fmtNum(r.tested, 0)} specimens tested. Publication lags — not a real-time picture.`,
            )}
          </p>
          <ul className="mt-1">
            <NumberRow
              label={L("甲型流感陽性", "Influenza A positive")}
              main={r.fluAPct != null ? `${r.fluAPct.toFixed(2)}%` : "—"}
              sub={L(`（${fmtNum(r.fluAPos, 0)} 個）`, `(${fmtNum(r.fluAPos, 0)} specimens)`)}
            />
            <NumberRow
              label={L("乙型流感陽性", "Influenza B positive")}
              main={r.fluBPct != null ? `${r.fluBPct.toFixed(2)}%` : "—"}
              sub={L(`（${fmtNum(r.fluBPos, 0)} 個）`, `(${fmtNum(r.fluBPos, 0)} specimens)`)}
            />
            {r.pathogens.map((p) => (
              <NumberRow
                key={p.key}
                label={L(`${bi(lang, p.label)}陽性`, `${bi(lang, p.label)} positive`)}
                main={p.pct != null ? `${p.pct.toFixed(2)}%` : "—"}
                sub={L(`（${fmtNum(p.pos, 0)} 個）`, `(${fmtNum(p.pos, 0)} specimens)`)}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ------------------------- CLP EV chargers ------------------------- */

export function ClpEvSection({
  lang,
  data,
  error,
  point,
}: {
  lang: Lang;
  data: ClpEvData | null;
  error: string | null;
  point: { lat: number; lng: number } | null;
}) {
  const L = L2(lang);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const q = query.trim().toLowerCase();
  const list = useMemo(() => {
    const rows = (data?.stations ?? [])
      .filter(
        (s) =>
          !q ||
          `${s.name.zh} ${s.name.en} ${s.address.zh} ${s.address.en}`.toLowerCase().includes(q),
      )
      .map((s) => ({
        s,
        km:
          point && s.lat != null && s.lng != null
            ? haversineKm(point.lat, point.lng, s.lat, s.lng)
            : null,
      }));
    rows.sort((a, b) => {
      if (a.km != null && b.km != null) return a.km - b.km;
      return b.s.totalChargers - a.s.totalChargers;
    });
    return rows;
  }, [data, q, point]);
  const shown = showAll ? list.slice(0, 30) : list.slice(0, 8);
  return (
    <div>
      <h3 className="mt-5 font-semibold">{L("中電電動車充電站", "CLP EV charging stations")}</h3>
      {data && data.stations.length > 0 ? (
        <>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            {L(
              `中電 API 共 ${data.total} 個充電站位置（顯示 ${data.stations.length} 個）。每個充電器狀態按中電回傳顯示，唔保證到場一定有位；撳站名開 Google Maps 路線。`,
              `CLP API: ${data.total} charging locations (${data.stations.length} shown). Charger status is as returned by CLP and does not guarantee a space on arrival; tap a station for Google Maps directions.`,
            )}
          </p>
          <label className="sr-only" htmlFor="clp-ev-search">{L("搜尋中電充電站", "Search CLP chargers")}</label>
          <input
            id="clp-ev-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowAll(false);
            }}
            placeholder={L("搜尋中電站名／地址…", "Search CLP station / address…")}
            className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          />
          <ul className="mt-1 divide-y divide-[var(--border)]">
            {shown.map(({ s, km }) => (
              <li key={s.id} className="flex items-start gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <div>
                    <PlaceRouteLink lang={lang} place={s} className="py-0.5 font-semibold" />
                    <span className="ml-2 rounded-full bg-[var(--mist)] px-2 py-0.5 text-xs font-semibold">
                      {L("中電 CLP", "CLP")}
                    </span>
                  </div>
                  <div className="mt-0.5 text-sm text-[var(--dim)]">
                    {bi(lang, s.address)}
                    {km != null ? ` · ${fmtKm(km, lang)}` : ""}
                  </div>
                  {s.chargers.length > 0 && (
                    <div className="mt-0.5 text-xs text-[var(--dim)]">
                      {s.chargers
                        .map((c) => `${c.type || L("充電器", "Charger")}${c.status ? `: ${c.status}` : ""}`)
                        .join(" · ")}
                    </div>
                  )}
                </div>
                <span className="shrink-0 rounded-full bg-[var(--mist)] px-3 py-1 text-right font-bold tabular-nums">
                  {s.totalChargers} {L("個充電器", "chargers")}
                  {s.statusKnown && (
                    <span className="block text-xs font-medium text-[var(--dim)]">
                      {L(`狀態可用 ${s.available} 個`, `${s.available} reported available`)}
                    </span>
                  )}
                </span>
              </li>
            ))}
            {list.length === 0 && (
              <li className="py-3 text-[var(--dim)]">{L("無符合嘅中電充電站。", "No CLP stations match.")}</li>
            )}
          </ul>
          {list.length > shown.length && (
            <ShowMoreButton
              lang={lang}
              expanded={showAll}
              total={list.length}
              onClick={() => setShowAll((v) => !v)}
            />
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-[var(--dim)]">
          {L(
            "中電充電站 API 而家連唔上（新網址同舊網址都回傳拒絕存取），所以呢度只顯示上面環保署季度位置清單，唔會扮有中電即時狀態。連得返會自動顯示中電站同每個充電器狀態。",
            "The CLP charger API is unreachable right now (both the new and old URLs refuse access), so only the EPD quarterly location list above is shown — no CLP live status is faked. CLP stations and per-charger status will appear automatically once it responds.",
          )}
          {error ? ` (${error})` : ""}
        </p>
      )}
    </div>
  );
}
