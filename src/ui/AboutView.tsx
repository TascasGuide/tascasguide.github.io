import { communityEnabled } from "../api/community.ts";
import { EDITION, monthLabel, PLACES, REGION_COUNT, REGIONS } from "../data/index.ts";
import { DEFAULT_FILTERS } from "../domain/filter.ts";
import { Link } from "./bits.tsx";
import { InstallHelp } from "./Install.tsx";

const RATED = PLACES.filter((p) => p.rating !== undefined).length;
const ADDED = PLACES.filter((p) => p.checked === "2026-12").length;
const SOURCED = PLACES.filter((p) => p.sources !== undefined && p.sources.length > 0).length;
const RANGED = PLACES.filter((p) => p.priceRange !== undefined).length;

export function AboutView() {
  return (
    <div class="page prose">
      <header class="page__head">
        <p class="overline">Sobre</p>
        <h1>Como é feito este guia</h1>
        <p class="standfirst">
          Uma lista pessoal de sítios onde se come bem e barato de Coimbra para cima, feita para ser
          usada na estrada.
        </p>
      </header>

      <h2 class="label">O que entra</h2>
      <p>
        Tascas, adegas, tabernas, casas de pasto e balcões de bifanas com clientela da terra, onde
        uma refeição fica, em regra, entre 5 e 25&nbsp;€ por pessoa. Ficam de fora os restaurantes
        de autor, as casas viradas para o turismo e as cadeias. Há também um punhado de casas
        galegas, logo a seguir à fronteira, para quem atravessa o Minho.
      </p>

      <h2 class="label">Como se verifica</h2>
      <p>
        Cada casa é confirmada uma a uma antes de entrar e as que fecham saem da lista. A data de
        verificação aparece na ficha de cada casa; a edição atual é de {monthLabel(EDITION)}.
      </p>
      <p>
        As casas da primeira edição foram vistas diretamente no Google Maps em novembro de 2026. As{" "}
        {ADDED} acrescentadas em dezembro foram confirmadas em imprensa e listagens recentes, e a
        sua nota Google foi lida através do Wanderlog, pelo que pode ter uns dias de atraso. As
        páginas que lemos para confirmar cada casa e o seu preço — ementas, imprensa, críticas de
        clientes — estão no fim da ficha, em «Fontes» ({SOURCED} das {PLACES.length} casas).
      </p>

      <h2 class="label">Nota e preço</h2>
      <p>
        A nota é a avaliação no Google Maps na data de verificação, com o número de críticas ao lado
        ({RATED} das {PLACES.length} casas têm nota registada). A ordem «Recomendadas» não usa a
        nota em bruto: pondera-a pelo número de críticas, para que uma casa com 4,9 em 30 críticas
        não passe à frente de outra com 4,8 em 2300.
      </p>
      <p>
        O preço é indicativo, por pessoa e sem vinho. Em regra: € até uns 12&nbsp;€, €€ até uns
        25&nbsp;€. Onde sabemos o intervalo real, mostramo-lo em euros ({RANGED} das {PLACES.length}{" "}
        casas). Em dezembro de 2026 os preços foram revistos casa a casa, com base em ementas e em
        contas de clientes recentes, sempre que as encontrámos: as casas que passavam claramente dos
        25&nbsp;€ saíram do guia.
      </p>

      <h2 class="label">Antes de ir</h2>
      <p>
        Muitas destas casas são pequenas e fecham para férias sem aviso. Sempre que os conseguimos
        confirmar, a morada, o telefone, o dia de folga e os avisos de «só almoços» e «só dinheiro»
        estão na ficha de cada casa. Ainda assim, confirma o horário no Google Maps — o botão em
        cada ficha leva-te lá — antes de fazer quilómetros.
      </p>

      <h2 class="label">Rotas e distâncias</h2>
      <p>
        As distâncias e os tempos das rotas são estimativas calculadas a partir da linha reta entre
        paragens, corrigida para estradas com curvas. Servem para planear; o trajeto real é o que o
        Google Maps te der quando abrires a rota.
      </p>

      <h2 class="label">De moto</h2>
      <p>
        O percurso de «Almoço a caminho» é calculado para moto pelo Valhalla, um serviço público
        sobre dados do OpenStreetMap, e a pesquisa de terras pelo Photon. São gratuitos e sem
        garantias: se não responderem, o guia mede as casas à linha reta e avisa. Para isso, a
        partida e a chegada que escolheres são enviadas a esses serviços — nada mais.
      </p>
      <p>
        As horas de chegada contam dez minutos de paragem por cada hora de estrada. O ficheiro GPX
        abre no Garmin, TomTom Rider, Calimoto, Kurviger e OsmAnd.
      </p>

      {communityEnabled && (
        <>
          <h2 class="label">Opiniões e sugestões</h2>
          <p>
            Qualquer pessoa pode escrever sobre uma casa onde foi, ou{" "}
            <Link to={{ view: "suggest" }} class="textlink">
              sugerir uma que falte
            </Link>
            . Lemos tudo antes de publicar. Fica guardado o nome ou alcunha que indicares, a nota e
            o texto; o contacto que deixares numa sugestão serve só para te respondermos e nunca é
            publicado. Não há contas nem rastreio.
          </p>
          <p>
            <Link to={{ view: "suggest" }} class="btn">
              Sugerir uma casa
            </Link>
          </p>
        </>
      )}

      <h2 class="label">Instalar no telemóvel</h2>
      <InstallHelp />

      <h2 class="label">As tuas listas</h2>
      <p>
        «Quero ir», «Já fui» e a tua rota ficam guardados apenas neste navegador, sem conta nem
        registo.
      </p>

      <h2 class="label">Casas por região</h2>
      <table class="regions">
        <tbody>
          {REGIONS.map((region) => (
            <tr key={region}>
              <th scope="row">
                <Link
                  to={{ view: "explore", filters: { ...DEFAULT_FILTERS, region } }}
                  class="textlink"
                >
                  {region}
                </Link>
              </th>
              <td>{REGION_COUNT.get(region) ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 class="label">Fontes</h2>
      <p>
        Google Maps (fichas e críticas), Time Out Porto, Expresso / Boa Cama Boa Mesa, NiT, SIC
        Notícias, Gastropiço, TripAdvisor, TheFork, Restaurant Guru, Wanderlog e OpenStreetMap; as
        de cada casa estão na sua ficha. Mapa:{" "}
        <a class="textlink" href="https://openfreemap.org" target="_blank" rel="noopener">
          OpenFreeMap
        </a>
        , ©{" "}
        <a class="textlink" href="https://www.openmaptiles.org/" target="_blank" rel="noopener">
          OpenMapTiles
        </a>
        , dados ©{" "}
        <a
          class="textlink"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener"
        >
          OpenStreetMap
        </a>
        .
      </p>
    </div>
  );
}
