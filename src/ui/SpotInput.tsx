import { useSignal } from "@preact/signals";
import { LocateFixed, X } from "lucide-preact";
import { useEffect, useId, useRef } from "preact/hooks";
import { searchSpots } from "../api/geocode.ts";
import { matchTowns } from "../data/towns.ts";
import type { Spot } from "../domain/moto.ts";
import { locate } from "../state/store.ts";

interface SpotInputProps {
  label: string;
  placeholder: string;
  value: Spot | null;
  onPick: (spot: Spot | null) => void;
}

type Option = { kind: "here" } | { kind: "spot"; spot: Spot };

const MIN_REMOTE_CHARS = 3;
const REMOTE_DELAY_MS = 320;
const FINDING_TEXT = "A localizar…";

/**
 * A town picker: type a name and choose from the list. Towns of the guide are matched at once,
 * with no network; the rest of the map is completed from the geocoder a moment later.
 */
export function SpotInput({ label, placeholder, value, onPick }: SpotInputProps) {
  const id = useId();
  const text = useSignal(value?.name ?? "");
  const open = useSignal(false);
  const active = useSignal(0);
  const remote = useSignal<Spot[]>([]);
  // "Onde estou agora" can take up to ten seconds to answer: say so in the field meanwhile.
  const finding = useSignal(false);
  const input = useRef<HTMLInputElement>(null);

  // The plan can change from outside (a shared link, the swap button): show what it holds.
  useEffect(() => {
    text.value = value?.name ?? "";
  }, [value, text]);

  const query = finding.value ? "" : text.value.trim();
  useEffect(() => {
    remote.value = [];
    if (query.length < MIN_REMOTE_CHARS || query === value?.name) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchSpots(query, controller.signal)
        .then((found) => {
          if (!controller.signal.aborted) remote.value = found;
        })
        .catch(() => undefined);
    }, REMOTE_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, value, remote]);

  const local = matchTowns(query, 5);
  const known = new Set(local.map((spot) => spot.name));
  const spots = [...local, ...remote.value.filter((spot) => !known.has(spot.name))].slice(0, 8);
  const options: Option[] = [
    { kind: "here" },
    ...spots.map((spot): Option => ({ kind: "spot", spot })),
  ];

  // The highlighted option can point past the end when the list shrinks (typing, clearing,
  // refocusing): always read it through this, never `active.value` directly.
  const current = Math.min(active.value, options.length - 1);

  const choose = (option: Option): void => {
    open.value = false;
    active.value = 0;
    if (option.kind === "spot") {
      onPick(option.spot);
      return;
    }
    finding.value = true;
    text.value = FINDING_TEXT;
    void locate().then((here) => {
      finding.value = false;
      if (here) onPick({ ...here, name: "Onde estou" });
      else text.value = value?.name ?? "";
    });
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      open.value = true;
      const step = event.key === "ArrowDown" ? 1 : -1;
      active.value = (current + step + options.length) % options.length;
    } else if (event.key === "Enter" && open.value) {
      event.preventDefault();
      // With something typed, Enter takes the first real match rather than "where I am".
      const option = options[current === 0 && spots.length > 0 ? 1 : current];
      if (option) choose(option);
    } else if (event.key === "Escape" && open.value) {
      event.stopPropagation();
      open.value = false;
    }
  };

  return (
    <div class="spot">
      <label class="field__label" for={id}>
        {label}
      </label>
      <div class="spot__box">
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open.value}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open.value ? `${id}-${current}` : undefined}
          aria-busy={finding.value}
          autocomplete="off"
          spellcheck={false}
          enterkeyhint="search"
          placeholder={placeholder}
          value={text.value}
          onFocus={(event) => {
            open.value = true;
            active.value = 0;
            event.currentTarget.select();
          }}
          onBlur={() => {
            open.value = false;
            // Leaving half a word behind would look like a choice: put back what is selected.
            if (!finding.value) text.value = value?.name ?? "";
          }}
          onInput={(event) => {
            text.value = event.currentTarget.value;
            open.value = true;
            active.value = 0;
          }}
          onKeyDown={onKeyDown}
        />
        {value && (
          <button
            type="button"
            class="icon-btn"
            aria-label={`Limpar ${label.toLowerCase()}`}
            onClick={() => {
              onPick(null);
              text.value = "";
              input.current?.focus();
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <span class="sr-only" role="status">
        {finding.value ? FINDING_TEXT : ""}
      </span>
      {open.value && (
        <ul class="spot__list" id={`${id}-list`} role="listbox" aria-label={label}>
          {options.map((option, index) => (
            <li
              key={option.kind === "here" ? "here" : option.spot.name}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === current}
              class={index === current ? "is-active" : ""}
              // Choosing happens on click, so a screen reader's click (which sends no mousedown)
              // works too. The mousedown only keeps focus in the input: its blur would close the
              // list before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
              onMouseEnter={() => {
                active.value = index;
              }}
            >
              {option.kind === "here" ? (
                <>
                  <LocateFixed size={15} aria-hidden="true" /> Onde estou agora
                </>
              ) : (
                option.spot.name
              )}
            </li>
          ))}
          {query.length > 0 && query.length < MIN_REMOTE_CHARS && spots.length === 0 && (
            <li class="spot__hint" role="presentation">
              Escreve mais uma ou duas letras.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
