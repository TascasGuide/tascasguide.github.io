import type { Locator, Page, Route } from "@playwright/test";
import { monthOf } from "../../src/domain/community.ts";
import { approveReviews, reviewsBy, suggestionsFrom, suggestionsNamed } from "./support/db.ts";
import { API_URL, expect, nav, openApp, test } from "./support/app.ts";
import { detail, expectHash, fieldError, openHouse, place, uniqueName } from "./support/guide.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Accept, apikey, Authorization, Prefer",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

type PostHandler = (route: Route) => Promise<void> | void;

function textField(scope: Page | Locator, label: string) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return scope.getByRole("textbox", { name: new RegExp(`^${escaped}`) });
}

async function fillRaw(field: Locator, value: string): Promise<void> {
  await field.evaluate((element: HTMLInputElement | HTMLTextAreaElement, text: string) => {
    element.value = text;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}

const created: PostHandler = (route) => route.fulfill({ status: 201, body: "", headers: CORS });

async function mockTable(
  page: Parameters<typeof openApp>[0],
  table: "reviews" | "suggestions",
  options: { post?: PostHandler; getStatus?: number } = {},
): Promise<void> {
  await page.route(`${API_URL}/${table}**`, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, body: "", headers: CORS });
      return;
    }
    if (route.request().method() === "POST") {
      await (options.post ?? created)(route);
      return;
    }
    const status = options.getStatus ?? 200;
    await route.fulfill({
      status,
      json: status === 200 ? [] : { error: "stubbed" },
      headers: CORS,
    });
  });
}

async function reviewForm(page: Parameters<typeof openApp>[0], id: string) {
  await openHouse(page, id);
  const section = page.locator(".reviews");
  await expect(section).toContainText("Quem lá foi");
  await section.getByRole("button", { name: "Escrever opinião" }).click();
  await expect(section.locator("form")).toBeVisible();
  return section;
}

async function fillReview(
  section: ReturnType<typeof detail>,
  author: string,
  rating: number,
  body: string,
  options: { moto?: boolean; groups?: boolean } = {},
): Promise<void> {
  await textField(section, "O teu nome ou alcunha").fill(author);
  await section.getByRole("radio", { name: `${rating} em 5`, exact: true }).click();
  await textField(section, "Como foi").fill(body);
  if (options.moto) await section.getByLabel("Há onde deixar as motas à vista").check();
  if (options.groups) await section.getByLabel("Aguenta um grupo grande").check();
}

async function fillSuggestion(
  page: Parameters<typeof openApp>[0],
  values: {
    name: string;
    town: string;
    why: string;
    dishes?: string;
    link?: string;
    contact?: string;
  },
  options: { raw?: boolean } = {},
): Promise<void> {
  const put = async (label: string, value: string): Promise<void> => {
    const field = textField(page, label);
    if (options.raw) await fillRaw(field, value);
    else await field.fill(value);
  };
  await put("Nome da casa", values.name);
  await put("Terra", values.town);
  await put("Porque merece entrar", values.why);
  if (values.dishes !== undefined) await put("O que pedir (opcional)", values.dishes);
  if (values.link !== undefined) await put("Link do Google Maps (opcional)", values.link);
  if (values.contact !== undefined) {
    await put("Email ou telefone, se quiseres resposta (opcional)", values.contact);
  }
}

test("review form validates missing, short and long name, rating and text", async ({ page }) => {
  const p = place("ze-manel-dos-ossos-coimbra");
  await mockTable(page, "reviews");
  const section = await reviewForm(page, p.id);
  const submit = section.getByRole("button", { name: "Enviar opinião" });
  await submit.click();
  await expect(fieldError(page, "Diz-nos como te chamas (ou uma alcunha).")).toBeVisible();
  await expect(fieldError(page, "Escolhe uma nota de 1 a 5.")).toBeVisible();
  await expect(fieldError(page, "Conta um pouco mais: o que comeste, como foi.")).toBeVisible();

  await fillReview(section, "A", 1, "curto");
  await submit.click();
  await expect(fieldError(page, "Diz-nos como te chamas (ou uma alcunha).")).toBeVisible();
  await expect(fieldError(page, "Conta um pouco mais: o que comeste, como foi.")).toBeVisible();
  await expect(fieldError(page, "Escolhe uma nota de 1 a 5.")).toHaveCount(0);

  await fillRaw(textField(section, "O teu nome ou alcunha"), "x".repeat(41));
  await fillRaw(textField(section, "Como foi"), "x".repeat(1001));
  await submit.click();
  await expect(fieldError(page, "O nome não pode passar de 40 letras.")).toBeVisible();
  await expect(fieldError(page, "O texto não pode passar de 1000 caracteres.")).toBeVisible();
  await expect(textField(section, "O teu nome ou alcunha")).toHaveAttribute("aria-invalid", "true");
  await expect(textField(section, "Como foi")).toHaveAttribute("aria-invalid", "true");
});

test("review stars work by click and keyboard and both checkboxes toggle", async ({ page }) => {
  const p = place("ze-manel-dos-ossos-coimbra");
  await mockTable(page, "reviews");
  const section = await reviewForm(page, p.id);
  const three = section.getByRole("radio", { name: "3 em 5", exact: true });
  await three.click();
  await expect(three).toHaveAttribute("aria-checked", "true");
  const four = section.getByRole("radio", { name: "4 em 5", exact: true });
  await four.focus();
  await page.keyboard.press("Space");
  await expect(four).toHaveAttribute("aria-checked", "true");
  const two = section.getByRole("radio", { name: "2 em 5", exact: true });
  await two.focus();
  await page.keyboard.press("Enter");
  await expect(two).toHaveAttribute("aria-checked", "true");
  const moto = section.getByLabel("Há onde deixar as motas à vista");
  const groups = section.getByLabel("Aguenta um grupo grande");
  await moto.check();
  await groups.check();
  await expect(moto).toBeChecked();
  await expect(groups).toBeChecked();
  await moto.uncheck();
  await groups.uncheck();
  await expect(moto).not.toBeChecked();
  await expect(groups).not.toBeChecked();
});

test("a real review is pending, hidden until approval, then shown with its summary", async ({
  page,
}, testInfo) => {
  const placesByProject: Record<string, readonly [string, string]> = {
    "chromium-390": ["a-gruta-coimbra", "ze-manel-dos-ossos-coimbra"],
    "chromium-1366": ["casa-bastos-lamego", "chaxoila-casa-de-pasto-vila-real"],
    "firefox-390": ["adega-kilowatt-amarante", "tasca-noz-braganca"],
    "firefox-1366": ["tasca-da-zabel-mirandela", "restaurante-jordao-miranda-do-douro"],
    "webkit-390": ["o-lameirinho-torre-de-moncorvo", "casa-de-pasto-da-palmeira-porto"],
    "webkit-1366": ["tasquinha-do-fujacal-braga", "tasca-do-brito-braga"],
  };
  const ids = placesByProject[testInfo.project.name] ?? [
    "a-gruta-coimbra",
    "ze-manel-dos-ossos-coimbra",
  ];
  const p = place(ids[testInfo.retry] ?? ids[0]);
  const author = uniqueName(testInfo, "review");
  const body = "Comida caseira excelente, serviço simpático e uma conta muito justa.";
  await openHouse(page, p.id);
  const section = page.locator(".reviews");
  const empty = section.locator(".reviews__empty");
  await expect(empty).toContainText("Sê o primeiro a contar como foi.");
  await expect(empty).toContainText("Duas linhas chegam.");
  await expect(section.locator(".reviews__how")).toHaveText(
    "Não é preciso conta nem email. Cada opinião é lida por uma pessoa antes de aparecer aqui.",
  );
  await empty.getByRole("button", { name: "Escrever opinião" }).click();
  // While the form is open the invitation and the small print make way for it.
  await expect(empty).toHaveCount(0);
  await expect(section.locator(".reviews__how")).toHaveCount(0);
  await fillReview(section, author, 5, body, { moto: true, groups: true });
  const responsePromise = page.waitForResponse(
    (response) => response.url() === `${API_URL}/reviews` && response.request().method() === "POST",
  );
  await section.getByRole("button", { name: "Enviar opinião" }).click();
  expect((await responsePromise).status()).toBe(201);
  await expect(section.getByRole("status")).toContainText("Obrigado.");
  await expect(section.getByRole("status")).toContainText(
    "Recebemos a tua opinião; aparece aqui depois de lida.",
  );
  await expect(section.locator(".reviews__how")).toHaveCount(0);
  await expect(section.locator(".reviews__list")).toHaveCount(0);
  await expect(section.getByText(author, { exact: true })).toHaveCount(0);
  await expect
    .poll(() => reviewsBy(author))
    .toEqual([
      {
        place_id: p.id,
        author,
        rating: 5,
        body,
        moto_parking: true,
        good_for_groups: true,
        status: "pending",
      },
    ]);

  expect(await approveReviews(p.id)).toBeGreaterThanOrEqual(1);
  await page.reload();
  await expect(detail(page)).toBeVisible();
  const approved = section.locator(".reviews__list li").filter({ hasText: author });
  await expect(approved).toHaveCount(1);
  await expect(approved.locator(".reviews__by")).toContainText(author);
  await expect(approved.locator(".stars")).toHaveAttribute("aria-label", "5 em 5");
  await expect(approved.locator(".reviews__by")).toContainText(monthOf(new Date().toISOString()));
  await expect(approved.locator(".reviews__body")).toHaveText(body);
  await expect(section.locator(".reviews__summary")).toContainText("5,0");
  await expect(section.locator(".reviews__summary")).toContainText("1 opinião");
  await expect(section.locator(".reviews__summary")).toContainText(
    "1 diz que há sítio para as motas",
  );
  await expect(section.locator(".reviews__summary")).toContainText("1 diz que aguenta grupos");
});

test("the review honeypot pretends success without posting or storing a row", async ({
  page,
}, testInfo) => {
  const p = place("tasca-casa-louro-porto");
  const author = uniqueName(testInfo, "bot");
  let posts = 0;
  await mockTable(page, "reviews", {
    post: (route) => {
      posts += 1;
      return created(route);
    },
  });
  const section = await reviewForm(page, p.id);
  await fillReview(section, author, 4, "Este texto é suficientemente comprido para passar.");
  await section.locator(".form__trap input").evaluate((input: HTMLInputElement) => {
    input.value = "https://spam.invalid";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await section.getByRole("button", { name: "Enviar opinião" }).click();
  await expect(section.getByRole("status")).toContainText("Obrigado.");
  expect(posts).toBe(0);
  await expect.poll(() => reviewsBy(author)).toEqual([]);
});

const reviewFailures = [
  {
    label: "429",
    status: 429,
    text: "Recebemos muitas mensagens na última hora. Tenta outra vez daqui a pouco.",
  },
  { label: "500", status: 500, text: "Algo falhou do nosso lado. Tenta outra vez daqui a pouco." },
  {
    label: "network",
    status: 0,
    text: "Sem ligação. O que escreveste continua aqui: tenta de novo quando tiveres rede.",
  },
] as const;

test.describe("deliberate review API failures", () => {
  // These tests deliberately stub HTTP/network errors; Firefox reports the aborted CORS request.
  test.use({ allowPageErrors: true });
  for (const failure of reviewFailures) {
    test(`review ${failure.label} failure keeps the draft and allows a successful retry`, async ({
      page,
    }, testInfo) => {
      const p = place("adega-viseu-porto");
      const author = uniqueName(testInfo, `fail-${failure.label}`);
      const body = "Uma opinião com texto suficiente para sobreviver ao erro.";
      let failing = true;
      await mockTable(page, "reviews", {
        post: (route) => {
          if (!failing) return created(route);
          if (failure.status === 0) return route.abort("failed");
          return route.fulfill({ status: failure.status, body: "stubbed", headers: CORS });
        },
      });
      const section = await reviewForm(page, p.id);
      await fillReview(section, author, 4, body);
      const submit = section.getByRole("button", { name: "Enviar opinião" });
      await submit.click();
      await expect(section.getByRole("alert")).toHaveText(failure.text);
      await expect(textField(section, "O teu nome ou alcunha")).toHaveValue(author);
      await expect(textField(section, "Como foi")).toHaveValue(body);
      await expect(section.getByRole("radio", { name: "4 em 5", exact: true })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      failing = false;
      await submit.click();
      await expect(section.getByRole("status")).toContainText("Obrigado.");
    });
  }
});

test("reviews that fail to load show the fallback and still allow writing", async ({ page }) => {
  const p = place("adega-rio-douro-casa-piedade-porto");
  await mockTable(page, "reviews", { getStatus: 500 });
  await openHouse(page, p.id);
  const section = page.locator(".reviews");
  await expect(section).toContainText("Não foi possível carregar as opiniões agora.");
  await expect(section).toContainText("Podes escrever a tua na mesma.");
  await section.getByRole("button", { name: "Escrever opinião" }).click();
  await expect(section.locator("form")).toBeVisible();
});

test("suggestion form validates required, oversized and non-http fields", async ({ page }) => {
  await mockTable(page, "suggestions");
  await openApp(page, "#/sugerir");
  const submit = page.getByRole("button", { name: "Enviar sugestão" });
  await submit.click();
  await expect(fieldError(page, "Falta o nome da casa.")).toBeVisible();
  await expect(fieldError(page, "Diz-nos em que terra fica.")).toBeVisible();
  await expect(fieldError(page, "Conta porque merece entrar no guia.")).toBeVisible();

  await fillSuggestion(page, { name: "A", town: "B", why: "curto" });
  await submit.click();
  await expect(fieldError(page, "Falta o nome da casa.")).toBeVisible();
  await expect(fieldError(page, "Diz-nos em que terra fica.")).toBeVisible();
  await expect(fieldError(page, "Conta porque merece entrar no guia.")).toBeVisible();

  await fillSuggestion(
    page,
    {
      name: "x".repeat(81),
      town: "x".repeat(81),
      why: "x".repeat(1001),
      dishes: "x".repeat(201),
      link: "ftp://example.com/tasca",
      contact: "x".repeat(121),
    },
    { raw: true },
  );
  await submit.click();
  await expect(fieldError(page, "O nome é demasiado comprido.")).toBeVisible();
  await expect(fieldError(page, "O nome da terra é demasiado comprido.")).toBeVisible();
  await expect(fieldError(page, "O texto não pode passar de 1000 caracteres.")).toBeVisible();
  await expect(fieldError(page, "Lista demasiado comprida.")).toBeVisible();
  await expect(fieldError(page, "O link tem de começar por https://")).toBeVisible();
  await expect(fieldError(page, "Contacto demasiado comprido.")).toBeVisible();
});

test("a real suggestion accepts http links and stores status new with every entered value", async ({
  page,
}, testInfo) => {
  const name = uniqueName(testInfo, "Casa");
  const values = {
    name,
    town: "Braga",
    why: "Uma casa tradicional com comida excelente e preços acessíveis.",
    dishes: "Bacalhau à Braga, rojões",
    link: "http://example.com/tasca",
    contact: "e2e@example.com",
  };
  await openApp(page, "#/sugerir");
  await fillSuggestion(page, values);
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url() === `${API_URL}/suggestions` && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Enviar sugestão" }).click();
  expect((await responsePromise).status()).toBe(201);
  await expect(page.getByText("Recebido. Obrigado.", { exact: true })).toBeVisible();
  await expect.poll(() => suggestionsNamed(name)).toEqual([{ ...values, status: "new" }]);
  await page.getByRole("button", { name: "Sugerir outra" }).click();
  await expect(textField(page, "Nome da casa")).toHaveValue("");
  await expect(textField(page, "Terra")).toHaveValue("");
  await expect(textField(page, "Porque merece entrar")).toHaveValue("");
});

test("suggestion success can return to the guide", async ({ page }, testInfo) => {
  await mockTable(page, "suggestions");
  await openApp(page, "#/sugerir");
  await fillSuggestion(page, {
    name: uniqueName(testInfo, "Voltar"),
    town: "Porto",
    why: "Uma sugestão válida para verificar o regresso ao guia.",
  });
  await page.getByRole("button", { name: "Enviar sugestão" }).click();
  await expect(page.getByText("Recebido. Obrigado.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Voltar ao guia" }).click();
  await expectHash(page, "#/");
  await expect(
    page.getByRole("heading", { name: "Comer bem e barato, de Coimbra para cima." }),
  ).toBeVisible();
});

test.describe("deliberate suggestion API failures", () => {
  // These tests deliberately stub HTTP/network errors; Firefox reports the aborted CORS request.
  test.use({ allowPageErrors: true });
  for (const failure of reviewFailures) {
    test(`suggestion ${failure.label} failure keeps the draft and allows a successful retry`, async ({
      page,
    }, testInfo) => {
      let failing = true;
      await mockTable(page, "suggestions", {
        post: (route) => {
          if (!failing) return created(route);
          if (failure.status === 0) return route.abort("failed");
          return route.fulfill({ status: failure.status, body: "stubbed", headers: CORS });
        },
      });
      await openApp(page, "#/sugerir");
      const values = {
        name: uniqueName(testInfo, `Sugestão-${failure.label}`),
        town: "Guimarães",
        why: "Texto suficientemente longo para testar o envio e a recuperação.",
        dishes: "Prato do dia",
        link: "https://example.com/casa",
        contact: "912345678",
      };
      await fillSuggestion(page, values);
      const submit = page.getByRole("button", { name: "Enviar sugestão" });
      await submit.click();
      await expect(page.getByRole("alert")).toHaveText(failure.text);
      await expect(textField(page, "Nome da casa")).toHaveValue(values.name);
      await expect(textField(page, "Terra")).toHaveValue(values.town);
      await expect(textField(page, "Porque merece entrar")).toHaveValue(values.why);
      await expect(textField(page, "O que pedir (opcional)")).toHaveValue(values.dishes);
      await expect(textField(page, "Link do Google Maps (opcional)")).toHaveValue(values.link);
      await expect(
        textField(page, "Email ou telefone, se quiseres resposta (opcional)"),
      ).toHaveValue(values.contact);
      failing = false;
      await submit.click();
      await expect(page.getByText("Recebido. Obrigado.", { exact: true })).toBeVisible();
    });
  }
});

test("the suggestion honeypot pretends success without storing a suggestion", async ({
  page,
}, testInfo) => {
  const name = uniqueName(testInfo, "Sugestão-bot");
  let posts = 0;
  await mockTable(page, "suggestions", {
    post: (route) => {
      posts += 1;
      return created(route);
    },
  });
  await openApp(page, "#/sugerir");
  await fillSuggestion(page, {
    name,
    town: "Braga",
    why: "Texto válido que não deve chegar à base de dados.",
  });
  await page.locator(".form__trap input").evaluate((input: HTMLInputElement) => {
    input.value = "bot";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.getByRole("button", { name: "Enviar sugestão" }).click();
  await expect(page.getByText("Recebido. Obrigado.", { exact: true })).toBeVisible();
  expect(posts).toBe(0);
  await expect.poll(() => suggestionsNamed(name)).toEqual([]);
});

test("the Explore colophon is an entry point to the suggestion form", async ({ page }) => {
  await openApp(page);
  await page.getByRole("link", { name: "Sugerir uma casa", exact: true }).click();
  await expectHash(page, "#/sugerir");
  await expect(page.getByRole("heading", { name: "Sugerir uma casa" })).toBeVisible();
});

test("the masthead Sugerir link opens the form and lights itself up, not Sobre", async ({
  page,
}) => {
  await openApp(page);
  const suggest = page.locator(".masthead").getByRole("link", { name: "Sugerir", exact: true });
  await expect(suggest).toBeVisible();
  await expect(suggest).not.toHaveAttribute("aria-current", "page");
  await suggest.click();
  await expectHash(page, "#/sugerir");
  await expect(page.getByRole("heading", { name: "Sugerir uma casa" })).toBeVisible();
  await expect(suggest).toHaveAttribute("aria-current", "page");
  await expect(nav(page).getByRole("link", { name: "Sobre", exact: true })).not.toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(0);

  await nav(page).getByRole("link", { name: "Sobre", exact: true }).click();
  await expectHash(page, "#/sobre");
  await expect(suggest).not.toHaveAttribute("aria-current", "page");
  await expect(nav(page).getByRole("link", { name: "Sobre", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.locator(".page").getByRole("link", { name: "Sugerir uma casa", exact: true }).click();
  await expectHash(page, "#/sugerir");
});

test("a search that finds nothing pre-fills the name of the house to suggest", async ({ page }) => {
  await mockTable(page, "suggestions");
  await openApp(page);
  await page
    .getByRole("searchbox", { name: "Procurar casa, terra ou prato" })
    .fill("Bem Haja Velho");
  await expect(page.getByText("Nada por aqui.", { exact: true })).toBeVisible();
  const cta = page.getByRole("link", { name: "Sugerir «Bem Haja Velho»", exact: true });
  await expect(cta).toHaveAttribute("href", "#/sugerir?q=Bem+Haja+Velho");
  await cta.click();
  await expectHash(page, "#/sugerir?q=Bem+Haja+Velho");
  await expect(textField(page, "Nome da casa")).toHaveValue("Bem Haja Velho");
  await expect(textField(page, "Terra")).toHaveValue("");

  // The masthead link starts a clean form, and a shared link pre-fills on a fresh load too.
  await page.locator(".masthead").getByRole("link", { name: "Sugerir", exact: true }).click();
  await expectHash(page, "#/sugerir");
  await expect(textField(page, "Nome da casa")).toHaveValue("");
  await openApp(page, "#/sugerir?q=Tasca%20do%20Z%C3%A9");
  await expect(textField(page, "Nome da casa")).toHaveValue("Tasca do Zé");
});

test("an invalid suggestion focuses the first field in error and links its message", async ({
  page,
}) => {
  await mockTable(page, "suggestions");
  await openApp(page, "#/sugerir?q=Casa%20Boa");
  await page.getByRole("button", { name: "Enviar sugestão" }).click();
  const town = textField(page, "Terra");
  await expect(town).toBeFocused();
  await expect(town).toHaveAttribute("aria-invalid", "true");
  await expect(town).toHaveAttribute("aria-describedby", "suggest-town-error");
  await expect(page.locator("#suggest-town-error")).toHaveText("Diz-nos em que terra fica.");
  await expect(page.locator("#suggest-town-error")).toHaveAttribute("role", "alert");
  await expect(textField(page, "Nome da casa")).not.toHaveAttribute("aria-invalid", "true");

  await textField(page, "Nome da casa").fill("");
  await page.getByRole("button", { name: "Enviar sugestão" }).click();
  await expect(textField(page, "Nome da casa")).toBeFocused();

  await fillSuggestion(page, {
    name: "Casa Boa",
    town: "Braga",
    why: "Comida caseira a bom preço e balcão sempre cheio.",
  });
  await page.getByRole("button", { name: "Enviar sugestão" }).click();
  await expect(page.getByText("Recebido. Obrigado.", { exact: true })).toBeFocused();
});

/* ---------- "Assinalar erro ou fecho" ---------- */

function reportTrigger(page: Page) {
  return detail(page).getByRole("button", { name: "Assinalar erro ou fecho" });
}

test("a real correction report validates, is sent as a private suggestion and says thanks", async ({
  page,
}, testInfo) => {
  const p = place("tasca-casa-louro-porto");
  const contact = `${uniqueName(testInfo, "correcao")}@example.com`.replace(/\s+/g, "-");
  await openHouse(page, p.id);
  await expect(detail(page).locator(".report")).toHaveText(
    "Porta fechada ou ficha errada? Assinalar erro ou fecho",
  );
  // It sits under the opening-hours warning and above the opinions.
  const order = await detail(page).evaluate((root) => {
    const at = (selector: string) =>
      [...root.querySelectorAll("*")].indexOf(root.querySelector(selector) as Element);
    return [at(":scope > .smallprint"), at(".report"), at(".reviews")];
  });
  expect(order[0]).toBeLessThan(order[1] ?? 0);
  expect(order[1]).toBeLessThan(order[2] ?? 0);

  const trigger = reportTrigger(page);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const form = page.locator("#report-form");
  await expect(form).toBeVisible();
  const kind = form.getByRole("combobox", { name: "O que se passa" });
  await expect(kind).toBeFocused();
  await expect(form).toContainText(
    "Vai direto a quem mantém o guia e não fica público. Confirmamos antes de mexer na ficha.",
  );

  const submit = form.getByRole("button", { name: "Enviar aviso" });
  await submit.click();
  await expect(fieldError(page, "Escolhe o que está errado.")).toBeVisible();
  await kind.selectOption({ label: "Outra coisa" });
  await submit.click();
  await expect(fieldError(page, "Conta o que está errado, em duas linhas.")).toBeVisible();
  await textField(form, "O que viste").fill("Fechado para obras até à primavera.");
  await textField(form, "Email ou telefone, se quiseres resposta (opcional)").fill(contact);

  const responsePromise = page.waitForResponse(
    (response) =>
      response.url() === `${API_URL}/suggestions` && response.request().method() === "POST",
  );
  await submit.click();
  expect((await responsePromise).status()).toBe(201);
  const thanks = detail(page).locator(".report__thanks");
  await expect(thanks).toHaveText("Obrigado. Vamos confirmar e corrigir a ficha.");
  await expect(thanks).toHaveAttribute("role", "status");
  await expect(thanks).toBeFocused();
  await expect(reportTrigger(page)).toHaveCount(0);
  await expect(form).toHaveCount(0);
  await expect
    .poll(() => suggestionsFrom(contact))
    .toEqual([
      {
        name: `Correção · ${p.name}`,
        town: p.city,
        why: `Outra coisa.\nFechado para obras até à primavera.\nFicha: ${p.id}`,
        dishes: null,
        link: null,
        contact,
        status: "new",
      },
    ]);
});

test("the correction form closes with Cancelar and gives focus back to its link", async ({
  page,
}) => {
  let posts = 0;
  await mockTable(page, "suggestions", {
    post: (route) => {
      posts += 1;
      return created(route);
    },
  });
  await openHouse(page, place("adega-viseu-porto").id);
  const trigger = reportTrigger(page);
  await trigger.click();
  await page.locator("#report-form").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.locator("#report-form")).toHaveCount(0);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();

  // A script that fills every field gets the thanks and sends nothing.
  await trigger.click();
  const form = page.locator("#report-form");
  await form.getByRole("combobox", { name: "O que se passa" }).selectOption("closed");
  await form.locator(".form__trap input").evaluate((input: HTMLInputElement) => {
    input.value = "bot";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await form.getByRole("button", { name: "Enviar aviso" }).click();
  await expect(detail(page).locator(".report__thanks")).toBeVisible();
  expect(posts).toBe(0);
});

test.describe("deliberate correction API failure", () => {
  test.use({ allowPageErrors: true });

  test("a failed correction keeps what was written and can be sent again", async ({ page }) => {
    let failing = true;
    let sent: unknown = null;
    await mockTable(page, "suggestions", {
      post: (route) => {
        if (failing) return route.fulfill({ status: 500, body: "stubbed", headers: CORS });
        sent = route.request().postDataJSON();
        return created(route);
      },
    });
    const p = place("adega-viseu-porto");
    await openHouse(page, p.id);
    await reportTrigger(page).click();
    const form = page.locator("#report-form");
    await form.getByRole("combobox", { name: "O que se passa" }).selectOption("price");
    await textField(form, "O que viste (opcional)").fill("O prato do dia já custa 16 €.");
    const submit = form.getByRole("button", { name: "Enviar aviso" });
    await submit.click();
    await expect(form.getByRole("alert")).toHaveText(
      "Algo falhou do nosso lado. Tenta outra vez daqui a pouco.",
    );
    await expect(form.getByRole("combobox", { name: "O que se passa" })).toHaveValue("price");
    await expect(textField(form, "O que viste (opcional)")).toHaveValue(
      "O prato do dia já custa 16 €.",
    );
    failing = false;
    await submit.click();
    await expect(detail(page).locator(".report__thanks")).toBeVisible();
    expect(sent).toEqual({
      name: `Correção · ${p.name}`,
      town: p.city,
      why: `O preço já não é este.\nO prato do dia já custa 16 €.\nFicha: ${p.id}`,
      dishes: null,
      link: null,
      contact: null,
    });
  });
});
