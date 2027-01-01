// Local replacement for @hatch/space-sdk/map's MapViewer (GitHub
// Pages port). The Muse version renders a hosted street map; the
// static port deliberately has no external tile dependency, so this
// is a schematic pin plot with the same props and behaviour surface:
// places/center/zoom in, selectedIndex + onSelectPlace out, drag to
// pan, +/- buttons (or double-click / Ctrl-wheel) to zoom, fit-all
// button, pins tappable with their labels. It is labelled schematic
// on the map itself — pins sit at their real coordinates on a
// lat/lng grid, but there are no streets; route links under the map
// (unchanged from the Muse version) open Google Maps for directions.
// onUnavailable is accepted for prop parity and never called: a
// local plot cannot fail to load.

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";

export interface MapPlace {
  label: string;
  lat: number;
  lng: number;
}

interface View {
  centerLat: number;
  centerLng: number;
  spanLng: number; // degrees of longitude across the viewport
}

const spanForZoom = (zoom: number) => 720 / 2 ** zoom;
const clampSpan = (span: number) => Math.min(2.5, Math.max(0.004, span));

export function MapViewer({
  places,
  center,
  zoom,
  selectedIndex,
  onSelectPlace,
  style,
}: {
  places: MapPlace[];
  center: { lat: number; lng: number };
  zoom: number;
  selectedIndex: number | null;
  onSelectPlace: (index: number | null) => void;
  onUnavailable?: () => void;
  style?: CSSProperties;
}) {
  const [view, setView] = useState<View>({
    centerLat: center.lat,
    centerLng: center.lng,
    spanLng: clampSpan(spanForZoom(zoom)),
  });
  const [size, setSize] = useState({ w: 0, h: 380 });
  const boxRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    view: View;
    moved: boolean;
  } | null>(null);

  // Follow centre/zoom changes from the panel (district/GPS change),
  // as the hosted map did.
  const centerKey = `${center.lat},${center.lng},${zoom}`;
  const lastCenterKey = useRef(centerKey);
  useEffect(() => {
    if (lastCenterKey.current !== centerKey) {
      lastCenterKey.current = centerKey;
      setView({
        centerLat: center.lat,
        centerLng: center.lng,
        spanLng: clampSpan(spanForZoom(zoom)),
      });
    }
  }, [centerKey, center.lat, center.lng, zoom]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () =>
      setSize({ w: el.clientWidth, h: el.clientHeight || 380 });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const pxPerDegLng = w > 0 ? w / view.spanLng : 0;
  const pxPerDegLat = pxPerDegLng / Math.cos((view.centerLat * Math.PI) / 180);
  const project = (lat: number, lng: number) => ({
    x: w / 2 + (lng - view.centerLng) * pxPerDegLng,
    y: h / 2 - (lat - view.centerLat) * pxPerDegLat,
  });

  const zoomBy = (factor: number, atX?: number, atY?: number) => {
    setView((v) => {
      const spanLng = clampSpan(v.spanLng * factor);
      if (atX == null || atY == null || w === 0) return { ...v, spanLng };
      // Keep the geo point under the cursor fixed.
      const pxLng = w / v.spanLng;
      const pxLat = pxLng / Math.cos((v.centerLat * Math.PI) / 180);
      const lngAt = v.centerLng + (atX - w / 2) / pxLng;
      const latAt = v.centerLat - (atY - h / 2) / pxLat;
      const pxLng2 = w / spanLng;
      const pxLat2 = pxLng2 / Math.cos((v.centerLat * Math.PI) / 180);
      return {
        spanLng,
        centerLng: lngAt - (atX - w / 2) / pxLng2,
        centerLat: latAt + (atY - h / 2) / pxLat2,
      };
    });
  };

  const fitAll = () => {
    if (places.length === 0 || w === 0) return;
    const lats = places.map((p) => p.lat);
    const lngs = places.map((p) => p.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const cosLat = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
    const spanForLat = ((maxLat - minLat) * cosLat * w) / Math.max(h, 1);
    setView({
      centerLat: (minLat + maxLat) / 2,
      centerLng: (minLng + maxLng) / 2,
      spanLng: clampSpan(Math.max(maxLng - minLng, spanForLat, 0.01) * 1.15),
    });
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = { x: e.clientX, y: e.clientY, view, moved: false };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || w === 0) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    const pxLng = w / drag.view.spanLng;
    const pxLat = pxLng / Math.cos((drag.view.centerLat * Math.PI) / 180);
    setView({
      ...drag.view,
      centerLng: drag.view.centerLng - dx / pxLng,
      centerLat: drag.view.centerLat + dy / pxLat,
    });
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  // Lat/lng gridlines every 0.05° (finer when zoomed right in).
  const gridStep = view.spanLng > 0.4 ? 0.1 : view.spanLng > 0.08 ? 0.05 : 0.01;
  const gridLines: { x?: number; y?: number; label: string }[] = [];
  if (w > 0) {
    const startLng = Math.floor((view.centerLng - view.spanLng / 2) / gridStep) * gridStep;
    for (let lng = startLng; lng < view.centerLng + view.spanLng / 2; lng += gridStep) {
      gridLines.push({ x: project(view.centerLat, lng).x, label: lng.toFixed(2) });
    }
    const spanLat = h / Math.max(pxPerDegLat, 1);
    const startLat = Math.floor((view.centerLat - spanLat / 2) / gridStep) * gridStep;
    for (let lat = startLat; lat < view.centerLat + spanLat / 2; lat += gridStep) {
      gridLines.push({ y: project(lat, view.centerLng).y, label: lat.toFixed(2) });
    }
  }

  const btnClass =
    "flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-base font-bold text-[var(--text)] shadow-sm";

  return (
    <div
      ref={boxRef}
      role="application"
      aria-label="示意地圖 Schematic map"
      className="relative touch-none select-none overflow-hidden bg-[var(--mist)]"
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => {
        const rect = boxRef.current?.getBoundingClientRect();
        if (rect) zoomBy(0.5, e.clientX - rect.left, e.clientY - rect.top);
      }}
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        const rect = boxRef.current?.getBoundingClientRect();
        if (rect) {
          zoomBy(e.deltaY < 0 ? 0.8 : 1.25, e.clientX - rect.left, e.clientY - rect.top);
        }
      }}
    >
      <svg className="absolute inset-0 h-full w-full" aria-hidden>
        {gridLines.map((g, i) =>
          g.x != null ? (
            <g key={i}>
              <line x1={g.x} y1={0} x2={g.x} y2={h} stroke="var(--border)" strokeWidth={1} />
              <text x={g.x + 3} y={12} fontSize={9} fill="var(--dim)">
                {g.label}°E
              </text>
            </g>
          ) : (
            <g key={i}>
              <line x1={0} y1={g.y} x2={w} y2={g.y} stroke="var(--border)" strokeWidth={1} />
              <text x={4} y={(g.y ?? 0) - 3} fontSize={9} fill="var(--dim)">
                {g.label}°N
              </text>
            </g>
          ),
        )}
      </svg>
      <span
        className="absolute right-2 top-2 rounded bg-[var(--surface)] px-1.5 py-0.5 text-xs font-bold text-[var(--dim)]"
        aria-hidden
      >
        N ↑
      </span>
      {w > 0 &&
        places.map((p, i) => {
          const { x, y } = project(p.lat, p.lng);
          if (x < -80 || x > w + 80 || y < -40 || y > h + 40) return null;
          const selected = i === selectedIndex;
          return (
            <button
              key={i}
              type="button"
              aria-label={p.label}
              aria-pressed={selected}
              title={p.label}
              className="absolute flex max-w-[9rem] -translate-x-1/2 -translate-y-full items-center gap-0.5 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[11px] font-semibold shadow-sm"
              style={{
                left: x,
                top: y,
                zIndex: selected ? 20 : 10,
                background: selected ? "var(--accent)" : "var(--surface)",
                color: selected ? "var(--on-accent)" : "var(--text)",
                borderColor: selected ? "var(--accent)" : "var(--border)",
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPlace(selected ? null : i);
              }}
            >
              <span aria-hidden>{selected ? "📍" : "•"}</span>
              <span className="overflow-hidden text-ellipsis">{p.label}</span>
            </button>
          );
        })}
      <div className="absolute bottom-2 right-2 z-30 flex flex-col gap-1.5">
        <button type="button" className={btnClass} aria-label="放大 Zoom in" onClick={() => zoomBy(0.5)} onPointerDown={(e) => e.stopPropagation()}>
          +
        </button>
        <button type="button" className={btnClass} aria-label="縮小 Zoom out" onClick={() => zoomBy(2)} onPointerDown={(e) => e.stopPropagation()}>
          −
        </button>
        <button type="button" className={btnClass} aria-label="顯示全部圖釘 Fit all pins" onClick={fitAll} onPointerDown={(e) => e.stopPropagation()}>
          ⤢
        </button>
      </div>
      <span className="absolute bottom-2 left-2 z-30 rounded bg-[var(--surface)] px-1.5 py-0.5 text-[11px] text-[var(--dim)]">
        示意圖（真座標、無街道）· Schematic — real coordinates, no streets
      </span>
    </div>
  );
}
