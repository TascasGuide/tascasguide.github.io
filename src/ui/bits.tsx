import type { ComponentChildren, TargetedMouseEvent } from "preact";
import type { Place } from "../domain/schema.ts";
import { formatPriceRange, PRICE_BAND } from "../domain/schema.ts";
import type { Loc } from "../domain/url.ts";
import { sharePageUrl } from "../domain/share.ts";
import { toHash } from "../domain/url.ts";
import { go, notify, openPlace } from "../state/store.ts";

interface LinkProps {
  to: Loc;
  children: ComponentChildren;
  class?: string;
  "aria-label"?: string;
  "aria-current"?: "page" | undefined;
  /** Runs before navigating; call `preventDefault()` on the event to cancel the navigation. */
  onClick?: (event: TargetedMouseEvent<HTMLAnchorElement>) => void;
}

/** An in-guide link: a real anchor (so it can be opened in a new tab) that navigates in place. */
export function Link({ to, children, onClick, class: className, ...aria }: LinkProps) {
  const handle = (event: TargetedMouseEvent<HTMLAnchorElement>): void => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (to.view === "place") openPlace(to.id);
    else go(to);
  };
  return (
    <a
      href={toHash(to)}
      class={className}
      aria-label={aria["aria-label"]}
      aria-current={aria["aria-current"]}
      onClick={handle}
    >
      {children}
    </a>
  );
}

/** The guide's mark: one azulejo tile. */
export function Tile({ size = 28 }: { size?: number }) {
  return (
    <svg class="tile" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <rect width="20" height="20" class="tile__ground" />
      <path
        class="tile__blue"
        d="M0 0h6a6 6 0 0 1-6 6zM20 0v6a6 6 0 0 1-6-6zM20 20h-6a6 6 0 0 1 6-6zM0 20v-6a6 6 0 0 1 6 6z"
      />
      <path class="tile__blue" d="M10 3.5 16.5 10 10 16.5 3.5 10z" />
      <circle class="tile__yellow" cx="10" cy="10" r="2.2" />
    </svg>
  );
}

/** The typical bill in euros where we know it ("12–18 €"); otherwise the tier, "€" or "€€". */
export function PriceMark({ place }: { place: Pick<Place, "price" | "priceRange"> }) {
  const range = place.priceRange;
  if (range) {
    const [low, high] = range;
    return (
      <span
        class="price price--range"
        role="img"
        aria-label={
          low === high
            ? `Preço: cerca de ${low} euros por pessoa`
            : `Preço: ${low} a ${high} euros por pessoa`
        }
      >
        {formatPriceRange(range)}
      </span>
    );
  }
  return (
    <span class="price" role="img" aria-label={`Preço: ${PRICE_BAND[place.price]} por pessoa`}>
      {"€".repeat(place.price)}
    </span>
  );
}

/** "4,6" — Portuguese decimal comma. */
export function formatRating(rating: number): string {
  return rating.toFixed(1).replace(".", ",");
}

/** "1 461" — thin space as thousands separator, as set in Portuguese print. */
export function formatCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function plural(n: number, one: string, many: string): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

/** Share through the system sheet where there is one; otherwise copy the link. */
export async function share(title: string, loc: Loc): Promise<void> {
  const url = absoluteUrl(loc);
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url });
    } catch {
      // The person closed the share sheet: nothing to report.
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    notify("Link copiado.");
  } catch {
    notify("Não foi possível copiar o link.");
  }
}

/** Hands the person a file made in the browser (a GPX track, for instance). */
export function download(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The full address of a screen of the guide, for messages and share sheets.
    Houses, routes, roads and ride plans have a small page of their own (see
    scripts/share-pages.ts) whose only job is to give the link a proper preview card before
    forwarding here; anything else is shared by its address inside the guide. */
export function absoluteUrl(loc: Loc): string {
  const here = `${window.location.origin}${window.location.pathname}`;
  // The dev server has no built pages to forward from.
  const page = import.meta.env.DEV ? null : sharePageUrl(loc, here);
  return page ?? `${here}${toHash(loc)}`;
}
