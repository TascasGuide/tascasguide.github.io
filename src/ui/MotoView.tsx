import { ArrowLeft, ArrowUpDown, ArrowUpRight, Download, Share2 } from "lucide-preact";
import { ROAD_BY_ID, ROAD_REACH_KM, ROADS } from "../data/roads.ts";
import { formatDuration, formatKm } from "../domain/geo.ts";
import type { Detour } from "../domain/moto.ts";
import { clockOf, DETOURS, GROUP_PACE, isLunchtime, minutesOfDay } from "../domain/moto.ts";
import { mapsPathUrl } from "../domain/route.ts";
import type { RideStop } from "../state/store.ts";
import { plan, retryRide, ride, rideStops, setPlan } from "../state/store.ts";
import { Link, plural, share } from "./bits.tsx";
import { gpxPoint, saveGpx } from "./gpxExport.ts";
import { PlaceRow } from "./PlaceRow.tsx";
import { RouteGlyph } from "./RouteViews.tsx";
import { SpotInput } from "./SpotInput.tsx";

function RideLine({ stop }: { stop: RideStop }) {
  return (
    <>
      km {Math.round(stop.atKm)}
      <span class="sep" aria-hidden="true">
        /
      </span>
      {stop.offKm < 0.3 ? "à beira da estrada" : `a ${formatKm(stop.offKm)} do percurso`}
      {stop.arrival !== null && (
        <>
          <span class="sep" aria-hidden="true">
            /
          </span>
          <b class={isLunchtime(stop.arrival) ? "is-lunch" : ""}>chegada {clockOf(stop.arrival)}</b>
        </>
      )}
    </>
  );
}

function Planner() {
  const p = plan.value;
  const hasTime = minutesOfDay(p.depart) !== null;

  return (
    <form class="planner" onSubmit={(event) => event.preventDefault()}>
      <div class="planner__ends">
        <SpotInput
          label="De"
          placeholder="Onde se junta o grupo"
          value={p.from}
          onPick={(from) => setPlan({ from })}
        />
        <button
          type="button"
          class="icon-btn icon-btn--box planner__swap"
          aria-label="Trocar partida e chegada"
          title="Trocar partida e chegada"
          disabled={!p.from && !p.to}
          onClick={() => setPlan({ from: p.to, to: p.from })}
        >
          <ArrowUpDown size={16} aria-hidden="true" />
        </button>
        <SpotInput
          label="Para"
          placeholder="Destino ou ponto mais distante"
          value={p.to}
          onPick={(to) => setPlan({ to })}
        />
      </div>

      <div class="planner__options">
        <label class="field">
          <span class="field__label">Hora de saída</span>
          <input
            type="time"
            class="time"
            value={p.depart}
            onChange={(event) => setPlan({ depart: event.currentTarget.value })}
          />
        </label>
        <div class="field" role="group" aria-label="Desvio máximo">
          <span class="field__label">Desvio até</span>
          <div class="seg">
            {DETOURS.map((km: Detour) => (
              <button
                key={km}
                type="button"
                aria-pressed={p.detour === km}
                onClick={() => setPlan({ detour: km })}
              >
                {km} km
              </button>
            ))}
          </div>
        </div>
      </div>

      <label class="check">
        <input
          type="checkbox"
          checked={p.backRoads}
          onChange={(event) => setPlan({ backRoads: event.currentTarget.checked })}
        />
        <span>Evitar autoestradas e portagens</span>
      </label>
      <label class={`check${hasTime ? "" : " is-off"}`}>
        <input
          type="checkbox"
          checked={p.lunchOnly}
          disabled={!hasTime}
          onChange={(event) => setPlan({ lunchOnly: event.currentTarget.checked })}
        />
        <span>
          Só casas onde chegamos à hora de almoço
          {!hasTime && <small> — indica a hora de saída</small>}
        </span>
      </label>
    </form>
  );
}

function RideResult() {
  const state = ride.value;
  const p = plan.value;
  const stops = rideStops.value;

  if (state.status === "idle") {
    return (
      <p class="planner__hint">
        Escolhe a partida e a chegada. Para uma volta, põe como chegada o ponto mais distante do
        passeio.
      </p>
    );
  }
  if (state.status === "same") {
    return (
      <p class="planner__hint">
        A partida e a chegada são o mesmo sítio. Para uma volta, põe como chegada o ponto mais
        distante do passeio.
      </p>
    );
  }
  if (state.status === "loading") {
    return (
      <p class="planner__hint" role="status">
        A traçar o percurso…
      </p>
    );
  }

  const found = state.ride;
  const title = `${p.from?.name ?? "Partida"} → ${p.to?.name ?? "Chegada"}`;
  const hidden = stops.total - stops.shown.length;

  return (
    <section aria-label="Casas a caminho">
      <dl class="facts">
        <div>
          <dt>Percurso</dt>
          <dd>
            <b>≈ {formatKm(found.km)}</b>
          </dd>
        </div>
        <div>
          <dt>Em grupo</dt>
          <dd>
            <b>≈ {formatDuration(found.minutes * GROUP_PACE)}</b>
          </dd>
        </div>
        <div>
          <dt>A caminho</dt>
          <dd>
            <b>{stops.shown.length}</b>
          </dd>
        </div>
      </dl>

      {!found.routed && (
        <ul class="notices notices--page">
          <li>
            <b>Percurso em linha reta.</b> O serviço de rotas não respondeu, por isso as casas e as
            distâncias são medidas à linha reta entre os dois pontos. Tenta de novo daqui a pouco.
            <div class="actions">
              <button type="button" class="btn btn--small" onClick={retryRide}>
                Tentar de novo
              </button>
            </div>
          </li>
        </ul>
      )}

      {stops.shown.length > 0 ? (
        <ol class="list list--route">
          {stops.shown.map((stop) => (
            <PlaceRow key={stop.place.id} place={stop.place} extra={<RideLine stop={stop} />} />
          ))}
        </ol>
      ) : (
        <div class="empty">
          <p class="empty__title">Nada a caminho.</p>
          <p>
            {hidden > 0
              ? `Há ${plural(hidden, "casa", "casas")} no percurso, mas nenhuma à hora de almoço. Muda a hora de saída, alarga o desvio ou tira esse filtro.`
              : `Não há casas do guia a menos de ${p.detour} km deste percurso. Alarga o desvio.`}
          </p>
        </div>
      )}

      {hidden > 0 && stops.shown.length > 0 && (
        <p class="smallprint">
          Mais {plural(hidden, "casa", "casas")} no percurso fora da hora de almoço (12h00–14h30).
        </p>
      )}

      <div class="actions">
        <button
          type="button"
          class="btn"
          onClick={() => void share(`Almoço a caminho: ${title}`, { view: "moto", plan: p })}
        >
          <Share2 size={16} aria-hidden="true" />
          Enviar plano ao grupo
        </button>
        {stops.shown.length > 0 && (
          <button
            type="button"
            class="btn"
            onClick={() =>
              saveGpx(title, {
                points: stops.shown.map((stop) => gpxPoint(stop.place)),
                asRoute: false,
                track: found.routed ? found.path : [],
              })
            }
          >
            <Download size={16} aria-hidden="true" />
            GPX para o GPS
          </button>
        )}
      </div>
      <p class="smallprint">
        Tempos com dez minutos de paragem por cada hora de estrada, que é o que um grupo costuma
        gastar. Percurso calculado para moto sobre dados do OpenStreetMap.
      </p>
    </section>
  );
}

export function MotoView() {
  return (
    <div class="page">
      <header class="page__head">
        <p class="overline">Moto</p>
        <h1>Almoço a caminho</h1>
        <p class="standfirst">
          Diz de onde sai o grupo e para onde vai. Mostramos as casas do guia que ficam no percurso,
          pela ordem em que lá chegam.
        </p>
      </header>

      <Planner />
      <RideResult />

      <aside class="tip">
        <h2 class="label">Em grupo</h2>
        <p>
          Liga a marcar mesa assim que escolherem a casa: muitas destas salas têm vinte lugares e
          enchem ao meio-dia e meia. O telefone está na ficha do Google Maps de cada casa. Algumas
          só aceitam dinheiro — vem assinalado na ficha.
        </p>
      </aside>

      {ROADS.length > 0 && (
        <section class="block block--page">
          <h2 class="label">Estradas que valem a viagem</h2>
          <ol class="routes">
            {ROADS.map(({ road, path, stops }) => (
              <li key={road.id}>
                <Link to={{ view: "road", id: road.id }} class="route-card">
                  <RouteGlyph days={[path]} dots={false} />
                  <span class="route-card__text">
                    <span class="overline">
                      {road.ref} · {road.region}
                    </span>
                    <span class="route-card__title">{road.title}</span>
                    <span class="route-card__facts">
                      {road.km} km · {plural(stops.length, "casa", "casas")} a caminho
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

export function RoadDetailView({ id }: { id: string }) {
  const entry = ROAD_BY_ID.get(id);
  if (!entry) {
    return (
      <div class="page">
        <div class="empty">
          <p class="empty__title">Estrada não encontrada.</p>
          <Link to={{ view: "moto", plan: plan.value }} class="btn">
            Ver todas as estradas
          </Link>
        </div>
      </div>
    );
  }
  const { road, path, stops } = entry;
  const title = `${road.ref} ${road.title}`;
  const mapsUrl = mapsPathUrl(road.waypoints);
  const vias = road.waypoints.slice(1, -1).map((point) => point.name);

  return (
    <div class="page">
      <Link to={{ view: "moto", plan: plan.value }} class="back">
        <ArrowLeft size={18} aria-hidden="true" />
        Moto
      </Link>
      <header class="page__head">
        <p class="overline">
          {road.ref} · {road.region}
        </p>
        <h1>{road.title}</h1>
        <p class="standfirst">{road.summary}</p>
      </header>

      <dl class="facts">
        <div>
          <dt>Extensão</dt>
          <dd>
            <b>{road.km} km</b>
          </dd>
        </div>
        <div>
          <dt>A caminho</dt>
          <dd>
            <b>{stops.length}</b>
          </dd>
        </div>
        <div>
          <dt>{vias.length > 0 ? "Passa por" : "Região"}</dt>
          <dd>
            <small class="facts__date">{vias.length > 0 ? vias.join(", ") : road.region}</small>
          </dd>
        </div>
      </dl>

      {road.caution && (
        <ul class="notices notices--page">
          <li>
            <b>Atenção.</b> {road.caution}
          </li>
        </ul>
      )}

      <section class="day">
        <h2 class="day__head">Onde comer nesta estrada</h2>
        {stops.length > 0 ? (
          <ol class="list list--route">
            {stops.map((stop, index) => (
              <PlaceRow
                key={stop.item.id}
                place={stop.item}
                n={index + 1}
                extra={
                  <>
                    km {Math.round(stop.atKm)}
                    <span class="sep" aria-hidden="true">
                      /
                    </span>
                    {stop.offKm < 0.3
                      ? "à beira da estrada"
                      : `a ${formatKm(stop.offKm)} da estrada`}
                  </>
                }
              />
            ))}
          </ol>
        ) : (
          <p class="smallprint">
            Ainda não há casas do guia a menos de {ROAD_REACH_KM} km desta estrada.
          </p>
        )}
      </section>

      <div class="actions">
        {mapsUrl && (
          <a class="btn btn--primary" href={mapsUrl} target="_blank" rel="noopener">
            Abrir no Google Maps
            <ArrowUpRight size={18} aria-hidden="true" />
          </a>
        )}
        <button
          type="button"
          class="btn"
          onClick={() =>
            saveGpx(title, {
              points: stops.map((stop) => gpxPoint(stop.item)),
              asRoute: false,
              track: path,
            })
          }
        >
          <Download size={16} aria-hidden="true" />
          GPX para o GPS
        </button>
        <button
          type="button"
          class="btn"
          onClick={() => void share(title, { view: "road", id: road.id })}
        >
          <Share2 size={16} aria-hidden="true" />
          Partilhar
        </button>
      </div>
      <p class="smallprint">
        As casas estão pela ordem em que aparecem, de {road.waypoints[0]?.name} para{" "}
        {road.waypoints.at(-1)?.name}. O ficheiro GPX leva o traçado da estrada e as casas como
        pontos de interesse.
      </p>

      <section class="block block--page">
        <h2 class="label">Fontes</h2>
        <ul class="sources sources--page">
          {road.sources.map((url) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noopener" class="textlink">
                {new URL(url).hostname.replace(/^www\./, "")}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
