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
  const input = useRef<HTMLInputElement>(null);

  // The plan can change from outside (a shared link, the swap button): show what it holds.
  useEffect(() => {
    text.value = value?.name ?? "";
  }, [value, text]);

  const query = text.value.trim();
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

  const choose = (option: Option): void => {
    open.value = false;
    if (option.kind === "spot") {
      onPick(option.spot);
      return;
    }
    void locate().then((here) => {
      if (here) onPick({ ...here, name: "Onde estou" });
    });
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      open.value = true;
      const step = event.key === "ArrowDown" ? 1 : -1;
      active.value = (active.value + step + options.length) % options.length;
    } else if (event.key === "Enter" && open.value) {
      event.preventDefault();
      // With something typed, Enter takes the first real match rather than "where I am".
      const option = options[active.value === 0 && spots.length > 0 ? 1 : active.value];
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
          aria-activedescendant={open.value ? `${id}-${active.value}` : undefined}
          autocomplete="off"
          spellcheck={false}
          enterkeyhint="search"
          placeholder={placeholder}
          value={text.value}
          onFocus={(event) => {
            open.value = true;
            event.currentTarget.select();
          }}
          onBlur={() => {
            open.value = false;
            // Leaving half a word behind would look like a choice: put back what is selected.
            text.value = value?.name ?? "";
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
      {open.value && (
        <ul class="spot__list" id={`${id}-list`} role="listbox" aria-label={label}>
          {options.map((option, index) => (
            <li
              key={option.kind === "here" ? "here" : option.spot.name}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active.value}
              class={index === active.value ? "is-active" : ""}
              // mousedown, not click: the input's blur would close the list before a click lands.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(option);
              }}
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
