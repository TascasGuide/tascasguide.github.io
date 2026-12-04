import { useSignal } from "@preact/signals";
import { Route } from "lucide-preact";
import { PLACES, placesOf } from "../data/index.ts";
import { DEFAULT_FILTERS } from "../domain/filter.ts";
import { go, myRoute, notify, optimizeMyRoute, saved, setRoute, visited } from "../state/store.ts";
import { Link, plural } from "./bits.tsx";
import { PlaceRow } from "./PlaceRow.tsx";

export function SavedView() {
  const tab = useSignal<"saved" | "visited">("saved");
  const wantIds = saved.value;
  const beenIds = visited.value;
  const items = placesOf(tab.value === "saved" ? wantIds : beenIds);
  const progress = Math.round((beenIds.length / PLACES.length) * 100);

  return (
    <div class="page">
      <header class="page__head">
        <p class="overline">Guardados</p>
        <h1>As tuas casas</h1>
        <p class="standfirst">
          O que queres provar e onde já te sentaste. Fica guardado neste dispositivo, sem conta nem
          registo.
        </p>
      </header>

      <div class="progress" aria-label={`Já foste a ${beenIds.length} de ${PLACES.length} casas`}>
        <div class="progress__text">
          <b>{beenIds.length}</b> de {PLACES.length} casas visitadas
        </div>
        <div class="progress__bar">
          <span style={{ width: `${Math.max(progress, beenIds.length > 0 ? 1 : 0)}%` }} />
        </div>
      </div>

      <div class="tabs" role="tablist" aria-label="Listas">
        <button
          type="button"
          role="tab"
          aria-selected={tab.value === "saved"}
          onClick={() => {
            tab.value = "saved";
          }}
        >
          Quero ir <sup>{wantIds.length}</sup>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab.value === "visited"}
          onClick={() => {
            tab.value = "visited";
          }}
        >
          Já fui <sup>{beenIds.length}</sup>
        </button>
      </div>

      {items.length > 0 ? (
        <>
          <ol class="list">
            {items.map((place) => (
              <PlaceRow key={place.id} place={place} />
            ))}
          </ol>
          {tab.value === "saved" && wantIds.length > 1 && (
            <div class="actions">
              <button
                type="button"
                class="btn btn--primary"
                onClick={() => {
                  const before = myRoute.value;
                  setRoute(wantIds);
                  optimizeMyRoute();
                  go({ view: "my-route", shared: null });
                  // It replaces whatever route was there: say so, and offer the way back. This
                  // toast takes the place of the one from optimizeMyRoute, whose undo would only
                  // restore the saved order, not the route that was lost.
                  if (before.length > 0 && before.join() !== myRoute.value.join()) {
                    notify("Rota feita com os teus guardados. Substituiu a anterior.", {
                      label: "Anular",
                      run: () => setRoute(before),
                    });
                  }
                }}
              >
                <Route size={16} aria-hidden="true" />
                Fazer uma rota com {plural(wantIds.length, "casa", "casas")}
              </button>
            </div>
          )}
        </>
      ) : (
        <div class="empty">
          <p class="empty__title">
            {tab.value === "saved" ? "Ainda não guardaste nenhuma casa." : "Ainda sem visitas."}
          </p>
          <p>
            {tab.value === "saved"
              ? "Carrega no marcador ao lado de uma casa para a guardar aqui."
              : "Na ficha de cada casa, marca «Já fui» depois de lá comeres."}
          </p>
          <Link to={{ view: "explore", filters: { ...DEFAULT_FILTERS } }} class="btn">
            Explorar casas
          </Link>
        </div>
      )}
    </div>
  );
}
