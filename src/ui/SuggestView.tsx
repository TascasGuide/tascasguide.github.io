import { useSignal } from "@preact/signals";
import { communityEnabled, failureText, sendSuggestion } from "../api/community.ts";
import type { SuggestionDraft } from "../domain/community.ts";
import { checkSuggestion, EMPTY_SUGGESTION, LIMITS } from "../domain/community.ts";
import { DEFAULT_FILTERS } from "../domain/filter.ts";
import { Link } from "./bits.tsx";

type Field = keyof SuggestionDraft;

export function SuggestView() {
  const draft = useSignal<SuggestionDraft>({ ...EMPTY_SUGGESTION });
  const errors = useSignal<Partial<Record<Field, string>>>({});
  const sending = useSignal(false);
  const failure = useSignal("");
  const sent = useSignal(false);
  const trap = useSignal("");

  const set = (field: Field, value: string): void => {
    draft.value = { ...draft.value, [field]: value };
  };

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    if (sending.value) return;
    const checked = checkSuggestion(draft.value);
    if (!checked.ok) {
      errors.value = checked.errors;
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

  const text = (field: Field, label: string, max: number, placeholder = "") => (
    <label class="field">
      <span class="field__label">{label}</span>
      <input
        type="text"
        class="input"
        value={d[field]}
        maxLength={max}
        placeholder={placeholder}
        aria-invalid={e[field] !== undefined}
        onInput={(event) => set(field, event.currentTarget.value)}
      />
      {e[field] && <span class="field__error">{e[field]}</span>}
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
          <p class="empty__title">Recebido. Obrigado.</p>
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
        <form class="form" noValidate onSubmit={(event) => void submit(event)}>
          {text("name", "Nome da casa", LIMITS.name.max)}
          {text("town", "Terra", LIMITS.town.max, "Vila ou cidade, e a freguesia se souberes")}
          <label class="field">
            <span class="field__label">Porque merece entrar</span>
            <textarea
              class="input"
              rows={4}
              value={d.why}
              maxLength={LIMITS.why.max}
              placeholder="Como é a casa, quem lá come, quanto se paga."
              aria-invalid={e.why !== undefined}
              onInput={(event) => set("why", event.currentTarget.value)}
            />
            {e.why && <span class="field__error">{e.why}</span>}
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
            <button type="submit" class="btn btn--primary" disabled={sending.value}>
              {sending.value ? "A enviar…" : "Enviar sugestão"}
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
