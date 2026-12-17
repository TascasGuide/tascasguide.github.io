import { Bookmark, Check, Star } from "lucide-preact";
import type { ComponentChildren } from "preact";
import { formatKm } from "../domain/geo.ts";
import { isOpenOn } from "../domain/hours.ts";
import type { Place } from "../domain/schema.ts";
import { TYPE_LABEL } from "../domain/schema.ts";
import { hoveredId, savedSet, today, toggleSaved, visitedSet } from "../state/store.ts";
import { formatRating, Link, PriceMark } from "./bits.tsx";

interface PlaceRowProps {
  place: Place;
  /** Distance to show after the town, when it means something (near me, near this house). */
  km?: number | null;
  /** Leading stop number, in routes. */
  n?: number;
  /** Extra controls at the end of the row (reorder, remove). */
  tools?: ComponentChildren;
  /** A line of context under the dishes: where the house sits on a ride. */
  extra?: ComponentChildren;
}

/** One listing: the unit every list in the guide is made of. */
export function PlaceRow({ place, km, n, tools, extra }: PlaceRowProps) {
  const isSaved = savedSet.value.has(place.id);
  const isVisited = visitedSet.value.has(place.id);
  const isHovered = hoveredId.value === place.id;

  return (
    <li
      class={`row${isHovered ? " is-hover" : ""}`}
      onMouseEnter={() => {
        hoveredId.value = place.id;
      }}
      onMouseLeave={() => {
        if (hoveredId.value === place.id) hoveredId.value = null;
      }}
    >
      {n !== undefined && (
        <span class="row__n" aria-hidden="true">
          {n}
        </span>
      )}
      <Link to={{ view: "place", id: place.id }} class="row__main">
        <span class="row__name">
          {place.name}
          {isVisited && (
            <span class="row__visited" title="Já fui">
              <Check size={13} strokeWidth={3} aria-label="Já fui" />
            </span>
          )}
        </span>
        <span class="row__meta">
          {place.city}
          {place.country ? `, ${place.country}` : ""}
          <span class="sep" aria-hidden="true">
            /
          </span>
          {TYPE_LABEL[place.type]}
          {km !== undefined && km !== null && (
            <>
              <span class="sep" aria-hidden="true">
                /
              </span>
              a {formatKm(km)}
            </>
          )}
          {isOpenOn(place, today.value) === false && (
            <>
              <span class="sep" aria-hidden="true">
                /
              </span>
              <b class="row__rest">Folga hoje</b>
            </>
          )}
        </span>
        <span class="row__dishes">{place.dishes.join(", ")}</span>
        {extra !== undefined && <span class="row__ride">{extra}</span>}
        {place.special && <span class="tag tag--yellow">Experiência diferente</span>}
      </Link>
      <div class="row__side">
        {place.rating !== undefined ? (
          <span class="rating" title={`${formatRating(place.rating)} no Google Maps`}>
            {formatRating(place.rating)}
            <Star size={12} aria-hidden="true" />
          </span>
        ) : (
          <span class="rating rating--none" title="Sem nota registada">
            —
          </span>
        )}
        <PriceMark place={place} />
      </div>
      <button
        type="button"
        class={`row__save${isSaved ? " is-on" : ""}`}
        aria-pressed={isSaved}
        aria-label={isSaved ? `Retirar ${place.name} dos guardados` : `Guardar ${place.name}`}
        title={isSaved ? "Retirar dos guardados" : "Guardar em Quero ir"}
        onClick={() => toggleSaved(place.id)}
      >
        <Bookmark size={18} aria-hidden="true" />
      </button>
      {tools !== undefined && <div class="row__tools">{tools}</div>}
    </li>
  );
}
