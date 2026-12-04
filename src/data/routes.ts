import type { TravelMode } from "../domain/route.ts";

export interface RouteDay {
  title: string;
  /** Place ids, in the order to visit them. */
  stops: string[];
}

/** A suggested itinerary through houses already in the guide. */
export interface CuratedRoute {
  id: string;
  title: string;
  /** One line under the title: where it goes. */
  area: string;
  intro: string;
  mode: TravelMode;
  days: RouteDay[];
  /** Practical advice: where to sleep, what to book. */
  tip: string;
}

export const ROUTES: readonly CuratedRoute[] = [
  {
    id: "classico",
    title: "O clássico do Norte",
    area: "Porto, costa até Viana, Minho e Trás-os-Montes",
    intro:
      "Dois dias para quem quer o essencial: balcões do Porto, peixe em Matosinhos, cozinha minhota e o primeiro prato transmontano.",
    mode: "car",
    days: [
      {
        title: "Porto, Matosinhos e costa até Viana",
        stops: [
          "adega-rio-douro-casa-piedade-porto",
          "conga-casa-das-bifanas-porto",
          "restaurante-a-taska-porto",
          "adega-stadium-ze-papagaio-matosinhos",
          "o-tasco-regional-viana-do-castelo",
          "casa-primavera-taberna-soares-viana-do-castelo",
        ],
      },
      {
        title: "Braga, Guimarães, Amarante e subida a Chaves",
        stops: [
          "tasquinha-do-fujacal-braga",
          "adega-dos-caquinhos-guimaraes",
          "tasquinha-do-tio-julio-guimaraes",
          "adega-kilowatt-amarante",
          "chaxoila-casa-de-pasto-vila-real",
          "taberna-tipica-benito-chaves",
        ],
      },
    ],
    tip: "Dorme em Viana ou em Braga no fim do primeiro dia. Com um terceiro dia, segue para Bragança, Mirandela ou Moncorvo.",
  },
  {
    id: "porto-a-pe",
    title: "Porto de balcão em balcão",
    area: "Baixa do Porto, a pé",
    intro:
      "Uma tarde sem carro: bifana, cachorrinho, presunto e petiscos de balcão, todos a poucos minutos uns dos outros.",
    mode: "foot",
    days: [
      {
        title: "Da Rua da Alegria à Cordoaria",
        stops: [
          "murca-no-porto-porto",
          "tasca-casa-louro-porto",
          "snack-bar-gazela-porto",
          "adega-viseu-porto",
          "conga-casa-das-bifanas-porto",
          "restaurante-a-taska-porto",
          "tasquinha-ze-povinho-porto",
        ],
      },
    ],
    tip: "Pede meia dose ou uma sandes em cada casa — sete paragens a prato cheio não se aguentam. Várias fecham a meio da tarde.",
  },
  {
    id: "douro",
    title: "Douro, de tasca em tasca",
    area: "Amarante, Baião, Régua, Pinhão e Alijó",
    intro:
      "O vale visto da mesa: anho de Baião, vitela na Régua e petiscos com vinho do Douro, sempre longe das quintas de prova.",
    mode: "car",
    days: [
      {
        title: "Amarante, Baião e Régua",
        stops: [
          "taberna-memorias-amarante",
          "tasquinha-do-fumo-baiao",
          "pensao-borges-baiao",
          "taberna-do-ze-peso-da-regua",
          "tasca-da-quinta-peso-da-regua",
        ],
      },
      {
        title: "Margem sul, Pinhão e planalto de Alijó",
        stops: [
          "o-cantinho-da-manuela-armamar",
          "taverna-a-tarraxa-tabuaco",
          "cantiflas-sao-joao-da-pesqueira",
          "oporco-wine-tapas-pinhao",
          "taberna-a-fonte-alijo",
        ],
      },
    ],
    tip: "Dorme na Régua. As estradas do vale são lentas e cheias de curvas: conta com mais tempo do que a estimativa indica.",
  },
  {
    id: "alto-minho",
    title: "Alto Minho e um pé na Galiza",
    area: "Viana, Lima, Melgaço, Monção, Tui e Cerveira",
    intro:
      "Subir o Lima, descer o Minho: bacalhau e broa com alvarinho, carne cachena e, do outro lado da ponte, parrillada galega.",
    mode: "car",
    days: [
      {
        title: "Viana, Ponte de Lima, Arcos e Melgaço",
        stops: [
          "tasca-d-alice-viana-do-castelo",
          "taverna-vaca-das-cordas-ponte-de-lima",
          "o-pote-arcos-de-valdevez",
          "tasquinha-da-portela-melgaco",
          "copita-moncao",
        ],
      },
      {
        title: "Rio Minho abaixo, pelas duas margens",
        stops: [
          "a-cantinera-salvaterra-de-mino",
          "parrillada-taperia-a-muralla-tui",
          "a-taberna-do-canico-valenca",
          "curtisso-taberna-bar-vila-nova-de-cerveira",
          "cafe-cacana-viana-do-castelo",
        ],
      },
    ],
    tip: "Dorme em Monção ou Melgaço. Em Espanha almoça-se e janta-se mais tarde: acerta o relógio pela hora de lá.",
  },
  {
    id: "tras-os-montes",
    title: "Trás-os-Montes a fundo",
    area: "Vila Real, Chaves, Bragança, Miranda e Moncorvo",
    intro:
      "Três dias pelo reino maravilhoso: tripas e cabidela, alheira, posta mirandesa e tabernas onde a conta ainda assusta pela positiva.",
    mode: "car",
    days: [
      {
        title: "Vila Real, Boticas e Chaves",
        stops: [
          "chaxoila-casa-de-pasto-vila-real",
          "taberna-ti-joao-boticas",
          "biclaque-trajano-chaves",
          "taberna-tipica-benito-chaves",
        ],
      },
      {
        title: "Vinhais, Bragança, Macedo e Mirandela",
        stops: [
          "taberna-toto-vinhais",
          "o-copinhos-braganca",
          "o-montanhes-macedo-de-cavaleiros",
          "tasca-da-zabel-mirandela",
        ],
      },
      {
        title: "Planalto mirandês e Douro Internacional",
        stops: [
          "tasquinha-mogadouro",
          "mercearia-tome-miranda-do-douro",
          "cinta-douro-freixo-de-espada-a-cinta",
          "adega-o-caneco-torre-de-moncorvo",
        ],
      },
    ],
    tip: "Dorme em Chaves e em Mirandela. As distâncias são grandes e há poucas bombas de gasolina entre vilas: atesta antes de sair.",
  },
  {
    id: "beiras",
    title: "Da ria à Beira Alta",
    area: "Coimbra, Bairrada, Aveiro, Lafões, Viseu e Trancoso",
    intro:
      "Dos ossos de Coimbra ao leitão da Bairrada, das enguias da ria à vitela de Lafões, a acabar dentro das muralhas de Trancoso.",
    mode: "car",
    days: [
      {
        title: "Coimbra, Bairrada e Aveiro",
        stops: [
          "ze-manel-dos-ossos-coimbra",
          "taberna-belo-mealhada",
          "restaurante-marinhas-aveiro",
          "o-telheiro-aveiro",
        ],
      },
      {
        title: "Lafões, Viseu e Trancoso",
        stops: [
          "tasquinha-de-lafoes-vouzela",
          "tasquinha-do-brasileiro-viseu",
          "tasca-do-castelo-trancoso",
        ],
      },
    ],
    tip: "Dorme em Aveiro. No Zé Manel dos Ossos chega antes da hora de abrir, ou esperas na rua.",
  },
];

export const ROUTE_BY_ID: ReadonlyMap<string, CuratedRoute> = new Map(ROUTES.map((r) => [r.id, r]));

/** Titles of the curated routes that pass through a given house. */
export function routesThrough(placeId: string): CuratedRoute[] {
  return ROUTES.filter((route) => route.days.some((day) => day.stops.includes(placeId)));
}
