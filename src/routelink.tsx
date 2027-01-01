// Shared place-name Google Maps route link (facilities v2026.12.31-8,
// generalised v2026.12.31-9): link colour + subtle underline + a small
// ↗ so it reads as tappable without clutter; surrounding data stays
// plain text. No coordinates and no name/address = plain text, never a
// dead link. Nearby facilities route as walking; venues and other
// places that can be across town omit travelmode so Google Maps picks
// its default. Origin is never embedded (see placeRouteUrl in lib.ts).

import type { ReactNode } from "react";
import {
  bi,
  placeRouteLabel,
  placeRouteUrl,
  type FacilityItem,
  type Lang,
  type RoutePlace,
} from "./lib";

export function PlaceRouteLink({
  lang,
  place,
  walking = false,
  appendHongKong = false,
  className = "",
  children,
}: {
  lang: Lang;
  place: RoutePlace;
  walking?: boolean;
  appendHongKong?: boolean;
  className?: string;
  /** Display override (e.g. street + section); label still uses place.name. */
  children?: ReactNode;
}) {
  const name = bi(lang, place.name);
  const url = placeRouteUrl(lang, place, {
    travelMode: walking ? "walking" : undefined,
    appendHongKong,
  });
  if (!url) return <span className={className}>{children ?? name}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={placeRouteLabel(lang, name, walking)}
      className={`text-[var(--accent)] underline decoration-[var(--accent)]/50 underline-offset-4 ${className}`}
    >
      {children ?? name}
      <span aria-hidden className="ml-1 align-baseline text-[0.8em] font-semibold">↗</span>
    </a>
  );
}

/** Facility name as a walking-route link (v2026.12.31-8 behaviour). */
export function FacilityRouteLink({
  lang,
  item,
  className = "",
}: {
  lang: Lang;
  item: Pick<FacilityItem, "name" | "address" | "lat" | "lng">;
  className?: string;
}) {
  return <PlaceRouteLink lang={lang} place={item} walking className={className} />;
}
