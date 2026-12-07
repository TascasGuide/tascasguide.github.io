import { useSignal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { communityEnabled, failureText, sendSuggestion } from "../api/community.ts";
import type { SuggestionDraft } from "../domain/community.ts";
import { checkSuggestion, EMPTY_SUGGESTION, LIMITS } from "../domain/community.ts";
import { DEFAULT_FILTERS } from "../domain/filter.ts";
import { Link } from "./bits.tsx";

type Field = keyof SuggestionDraft;

/** Form order: the first of these with an error takes focus after a failed submit. */
const FIELDS: readonly Field[] = ["name", "town", "why", "dishes", "link", "contact"];

const fieldId = (field: Field): string => `suggest-${field}`;
const errorId = (field: Field): string => `suggest-${field}-error`;

/** `prefill`: the words of a search that found nothing, offered as the name of the house. */
export function SuggestView({ prefill }: { prefill?: string | undefined }) {
  const draft = useSignal<SuggestionDraft>({ ...EMPTY_SUGGESTION, name: prefill ?? "" });
  const errors = useSignal<Partial<Record<Field, string>>>({});
  const sending = useSignal(false);
  const failure = useSignal("");
  const sent = useSignal(false);
  const trap = useSignal("");
  const form = useRef<HTMLFormElement>(null);
  const thanks = useRef<HTMLParagraphElement>(null);

  // The thanks heading takes focus so it is announced and the next Tab starts from it.
  useEffect(() => {
    if (sent.value) thanks.current?.focus();
  }, [sent.value]);

  const set = (field: Field, value: string): void => {
    draft.value = { ...draft.value, [field]: value };
  };

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    if (sending.value) return;
    const checked = checkSuggestion(draft.value);
    if (!checked.ok) {
      errors.value = checked.errors;
      const first = FIELDS.find((field) => checked.errors[field] !== undefined);
      if (first) form.current?.querySelector<HTMLElement>(`#${fieldId(first)}`)?.focus();
      return;
    }
    errors.value = {};
    failure.value = "";
    if (trap.value !== "") {
      sent.value = true;
      return;
    }
    sending.value = true;
    try {
      await sendSuggestion(checked.row);
      sent.value = true;
      draft.value = { ...EMPTY_SUGGESTION };
    } catch (error) {
      failure.value = failureText(error);
    } finally {
      sending.value = false;
    }
  };

  const d = draft.value;
  const e = errors.value;
  const busy = sending.value;

  const error = (field: Field) =>
    e[field] && (
      <span id={errorId(field)} class="field__error" role="alert">
        {e[field]}
      </span>
    );

  const text = (field: Field, label: string, max: number, placeholder = "") => (
    <label class="field">
      <span class="field__label">{label}</span>
      <input
        id={fieldId(field)}
        type="text"
        class="input"
        value={d[field]}
        maxLength={max}
        placeholder={placeholder}
        disabled={busy}
        aria-invalid={e[field] !== undefined}
        aria-describedby={e[field] ? errorId(field) : undefined}
        onInput={(event) => set(field, event.currentTarget.value)}
      />
      {error(field)}
    </label>
  );

  return (
    <div class="page">
      <header class="page__head">
        <p class="overline">Falta aqui uma casa?</p>
        <h1>Sugerir uma casa</h1>
        <p class="standfirst">
          Conheces uma tasca onde se come bem por pouco e que não está no guia? Diz-nos qual. Vamos
          confirmar que está aberta e, se couber no espírito, entra na próxima edição.
        </p>
      </header>

      {!communityEnabled ? (
        <div class="empty">
          <p class="empty__title">Sugestões desligadas.</p>
          <p>Esta cópia do guia foi publicada sem a ligação que recebe sugestões.</p>
        </div>
      ) : sent.value ? (
        <div class="empty">
          <p class="empty__title" tabIndex={-1} ref={thanks}>
            Recebido. Obrigado.
          </p>
          <p>
            Vamos verificar a casa antes de a juntar ao guia. Se deixaste contacto, avisamos quando
            entrar.
          </p>
          <div class="actions">
            <button
              type="button"
              class="btn"
              onClick={() => {
                sent.value = false;
              }}
            >
              Sugerir outra
            </button>
            <Link to={{ view: "explore", filters: { ...DEFAULT_FILTERS } }} class="btn btn--quiet">
              Voltar ao guia
            </Link>
          </div>
        </div>
      ) : (
        <form class="form" ref={form} noValidate onSubmit={(event) => void submit(event)}>
          {text("name", "Nome da casa", LIMITS.name.max)}
          {text("town", "Terra", LIMITS.town.max, "Vila ou cidade, e a freguesia se souberes")}
          <label class="field">
            <span class="field__label">Porque merece entrar</span>
            <textarea
              id={fieldId("why")}
              class="input"
              rows={4}
              value={d.why}
              maxLength={LIMITS.why.max}
              placeholder="Como é a casa, quem lá come, quanto se paga."
              disabled={busy}
              aria-invalid={e.why !== undefined}
              aria-describedby={e.why ? errorId("why") : undefined}
              onInput={(event) => set("why", event.currentTarget.value)}
            />
            {error("why")}
          </label>
          {text("dishes", "O que pedir (opcional)", LIMITS.dishes.max)}
          {text("link", "Link do Google Maps (opcional)", LIMITS.link.max, "https://")}
          {text(
            "contact",
            "Email ou telefone, se quiseres resposta (opcional)",
            LIMITS.contact.max,
          )}

          <label class="form__trap" aria-hidden="true">
            Website
            <input
              type="text"
              tabIndex={-1}
              autocomplete="off"
              value={trap.value}
              onInput={(event) => {
                trap.value = event.currentTarget.value;
              }}
            />
          </label>

          {failure.value && (
            <p class="form__failure" role="alert">
              {failure.value}
            </p>
          )}

          <div class="actions">
            <button type="submit" class="btn btn--primary" disabled={busy}>
              {busy ? "A enviar…" : "Enviar sugestão"}
            </button>
          </div>
          <p class="smallprint">
            O que entra: tascas, adegas, casas de pasto e balcões com clientela da terra, com
            refeição até uns 25&nbsp;€. O contacto só serve para te respondermos e nunca é
            publicado.
          </p>
        </form>
      )}
    </div>
  );
}
