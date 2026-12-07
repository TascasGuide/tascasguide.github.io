import { useSignal } from "@preact/signals";
import { Star } from "lucide-preact";
import { useEffect } from "preact/hooks";
import { communityEnabled, failureText, fetchReviews, sendReview } from "../api/community.ts";
import type { Review, ReviewDraft } from "../domain/community.ts";
import { checkReview, EMPTY_REVIEW, LIMITS, monthOf, summarize } from "../domain/community.ts";
import type { Place } from "../domain/schema.ts";
import { formatRating, plural } from "./bits.tsx";

type Loaded = { status: "loading" } | { status: "failed" } | { status: "ready"; reviews: Review[] };

function Stars({ value }: { value: number }) {
  return (
    <span class="stars" role="img" aria-label={`${value} em 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={14} class={n <= value ? "is-on" : ""} aria-hidden="true" />
      ))}
    </span>
  );
}

function ReviewForm({ place, onDone }: { place: Place; onDone: () => void }) {
  const draft = useSignal<ReviewDraft>({ ...EMPTY_REVIEW });
  const errors = useSignal<Partial<Record<"author" | "rating" | "body", string>>>({});
  const sending = useSignal(false);
  const failure = useSignal("");
  // Left empty by people; filled in by scripts that complete every field they find.
  const trap = useSignal("");

  const set = (patch: Partial<ReviewDraft>): void => {
    draft.value = { ...draft.value, ...patch };
  };

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    if (sending.value) return;
    const checked = checkReview(place.id, draft.value);
    if (!checked.ok) {
      errors.value = checked.errors;
      return;
    }
    errors.value = {};
    failure.value = "";
    if (trap.value !== "") {
      onDone();
      return;
    }
    sending.value = true;
    try {
      await sendReview(checked.row);
      onDone();
    } catch (error) {
      failure.value = failureText(error);
    } finally {
      sending.value = false;
    }
  };

  const d = draft.value;
  const e = errors.value;

  return (
    <form class="form" noValidate onSubmit={(event) => void submit(event)}>
      <label class="field">
        <span class="field__label">O teu nome ou alcunha</span>
        <input
          type="text"
          class="input"
          value={d.author}
          maxLength={LIMITS.author.max}
          autocomplete="nickname"
          aria-invalid={e.author !== undefined}
          onInput={(event) => set({ author: event.currentTarget.value })}
        />
        {e.author && <span class="field__error">{e.author}</span>}
      </label>

      <div class="field">
        <span class="field__label" id="rating-label">
          Nota
        </span>
        <div class="rate" role="radiogroup" aria-labelledby="rating-label">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={d.rating === n}
              aria-label={`${n} em 5`}
              class={n <= d.rating ? "is-on" : ""}
              onClick={() => set({ rating: n })}
            >
              <Star size={22} aria-hidden="true" />
            </button>
          ))}
        </div>
        {e.rating && <span class="field__error">{e.rating}</span>}
      </div>

      <label class="field">
        <span class="field__label">Como foi</span>
        <textarea
          class="input"
          rows={4}
          value={d.body}
          maxLength={LIMITS.body.max}
          placeholder="O que comeste, quanto pagaste, se voltavas."
          aria-invalid={e.body !== undefined}
          onInput={(event) => set({ body: event.currentTarget.value })}
        />
        {e.body && <span class="field__error">{e.body}</span>}
      </label>

      <label class="check">
        <input
          type="checkbox"
          checked={d.motoParking}
          onChange={(event) => set({ motoParking: event.currentTarget.checked })}
        />
        <span>Há onde deixar as motas à vista</span>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={d.goodForGroups}
          onChange={(event) => set({ goodForGroups: event.currentTarget.checked })}
        />
        <span>Aguenta um grupo grande</span>
      </label>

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
          {sending.value ? "A enviar…" : "Enviar opinião"}
        </button>
      </div>
      <p class="smallprint">
        Lemos cada opinião antes de a publicar. Não pedimos email nem conta: só fica guardado o que
        escreveres aqui.
      </p>
    </form>
  );
}

/** What people who went there have to say, and the form to add to it. */
export function Reviews({ place }: { place: Place }) {
  const loaded = useSignal<Loaded>({ status: "loading" });
  const writing = useSignal(false);
  const sent = useSignal(false);

  useEffect(() => {
    if (!communityEnabled) return;
    const controller = new AbortController();
    loaded.value = { status: "loading" };
    writing.value = false;
    sent.value = false;
    fetchReviews(place.id, controller.signal)
      .then((reviews) => {
        if (!controller.signal.aborted) loaded.value = { status: "ready", reviews };
      })
      .catch(() => {
        if (!controller.signal.aborted) loaded.value = { status: "failed" };
      });
    return () => controller.abort();
  }, [place.id, loaded, writing, sent]);

  if (!communityEnabled) return null;

  const state = loaded.value;
  const reviews = state.status === "ready" ? state.reviews : [];
  const summary = summarize(reviews);
  const writeButton = (
    <button
      type="button"
      class="btn"
      onClick={() => {
        writing.value = true;
      }}
    >
      Escrever opinião
    </button>
  );

  return (
    <section class="block reviews">
      <h2 class="label">Quem lá foi</h2>

      {state.status === "loading" && <p class="reviews__status">A carregar opiniões…</p>}
      {state.status === "failed" && (
        <p class="reviews__status">
          Não foi possível carregar as opiniões agora. Podes escrever a tua na mesma.
        </p>
      )}

      {summary.average !== null && (
        <p class="reviews__summary">
          <b>{formatRating(summary.average)}</b> em 5 ·{" "}
          {plural(summary.count, "opinião", "opiniões")}
          {summary.motoParking > 0 && (
            <span class="tag tag--line">
              {summary.motoParking === 1 ? "1 diz" : `${summary.motoParking} dizem`} que há sítio
              para as motas
            </span>
          )}
          {summary.goodForGroups > 0 && (
            <span class="tag tag--line">
              {summary.goodForGroups === 1 ? "1 diz" : `${summary.goodForGroups} dizem`} que aguenta
              grupos
            </span>
          )}
        </p>
      )}

      {reviews.length > 0 && (
        <ul class="reviews__list">
          {reviews.map((review) => (
            <li key={review.id}>
              <p class="reviews__by">
                <b>{review.author}</b>
                <Stars value={review.rating} />
                <span>{monthOf(review.created_at)}</span>
              </p>
              <p class="reviews__body">{review.body}</p>
            </li>
          ))}
        </ul>
      )}

      {sent.value ? (
        <p class="form__thanks" role="status">
          <b>Obrigado.</b> Recebemos a tua opinião; aparece aqui depois de lida.
        </p>
      ) : writing.value ? (
        <ReviewForm
          place={place}
          onDone={() => {
            sent.value = true;
            writing.value = false;
          }}
        />
      ) : (
        <>
          <div
            class={state.status === "ready" && summary.count === 0 ? "reviews__empty" : undefined}
          >
            {state.status === "ready" && summary.count === 0 && (
              <>
                <b>Sê o primeiro a contar como foi.</b>
                <p>
                  Esta secção é escrita por quem lá comeu: o que pediste, quanto pagaste, se
                  voltavas. Duas linhas chegam.
                </p>
              </>
            )}
            {writeButton}
          </div>
          <p class="smallprint reviews__how">
            Não é preciso conta nem email. Cada opinião é lida por uma pessoa antes de aparecer
            aqui.
          </p>
        </>
      )}
    </section>
  );
}
