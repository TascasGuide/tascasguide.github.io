import { useSignal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { failureText, sendSuggestion } from "../api/community.ts";
import type { CorrectionDraft, CorrectionKind } from "../domain/community.ts";
import {
  checkCorrection,
  CORRECTION_DETAIL_MAX,
  CORRECTION_KINDS,
  CORRECTION_LABEL,
  EMPTY_CORRECTION,
  LIMITS,
} from "../domain/community.ts";
import type { Place } from "../domain/schema.ts";

type Field = "kind" | "detail" | "contact";

/** "Porta fechada ou ficha errada?": a short private note to whoever keeps the guide. */
export function ReportForm({ place }: { place: Place }) {
  const open = useSignal(false);
  const sent = useSignal(false);
  const draft = useSignal<CorrectionDraft>({ ...EMPTY_CORRECTION });
  const errors = useSignal<Partial<Record<Field, string>>>({});
  const sending = useSignal(false);
  const failure = useSignal("");
  // Left empty by people; filled in by scripts that complete every field they find.
  const trap = useSignal("");
  const trigger = useRef<HTMLButtonElement>(null);
  const kindSelect = useRef<HTMLSelectElement>(null);
  const detailInput = useRef<HTMLTextAreaElement>(null);
  const contactInput = useRef<HTMLInputElement>(null);
  const thanks = useRef<HTMLParagraphElement>(null);

  // Opening moves focus into the form; the thanks line takes focus so it is announced.
  useEffect(() => {
    if (open.value && !sent.value) kindSelect.current?.focus();
  }, [open.value, sent.value]);
  useEffect(() => {
    if (sent.value) thanks.current?.focus();
  }, [sent.value]);

  const set = (patch: Partial<CorrectionDraft>): void => {
    draft.value = { ...draft.value, ...patch };
  };

  const close = (): void => {
    if (sending.value) return;
    open.value = false;
    errors.value = {};
    failure.value = "";
    trigger.current?.focus();
  };

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    if (sending.value) return;
    const checked = checkCorrection(place, draft.value);
    if (!checked.ok) {
      errors.value = checked.errors;
      if (checked.errors.kind) kindSelect.current?.focus();
      else if (checked.errors.detail) detailInput.current?.focus();
      else if (checked.errors.contact) contactInput.current?.focus();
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
    } catch (error) {
      failure.value = failureText(error);
    } finally {
      sending.value = false;
    }
  };

  if (sent.value) {
    return (
      <p class="form__thanks report__thanks" role="status" tabIndex={-1} ref={thanks}>
        <b>Obrigado.</b> Vamos confirmar e corrigir a ficha.
      </p>
    );
  }

  const d = draft.value;
  const e = errors.value;

  return (
    <>
      <p class="report">
        Porta fechada ou ficha errada?{" "}
        <button
          type="button"
          class="textlink"
          ref={trigger}
          disabled={sending.value}
          aria-expanded={open.value}
          aria-controls="report-form"
          onClick={() => {
            if (open.value) close();
            else open.value = true;
          }}
        >
          Assinalar erro ou fecho
        </button>
      </p>

      {open.value && (
        <form
          id="report-form"
          class="form report__form"
          noValidate
          aria-label={`Assinalar erro na ficha de ${place.name}`}
          onSubmit={(event) => void submit(event)}
        >
          <label class="field">
            <span class="field__label">O que se passa</span>
            <select
              ref={kindSelect}
              value={d.kind}
              required
              disabled={sending.value}
              aria-invalid={e.kind !== undefined}
              aria-describedby={e.kind ? "report-kind-error" : undefined}
              onChange={(event) => set({ kind: event.currentTarget.value as CorrectionKind | "" })}
            >
              <option value="">Escolhe…</option>
              {CORRECTION_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {CORRECTION_LABEL[kind]}
                </option>
              ))}
            </select>
            {e.kind && (
              <span id="report-kind-error" class="field__error" role="alert">
                {e.kind}
              </span>
            )}
          </label>

          <label class="field">
            <span class="field__label">
              {d.kind === "other" ? "O que viste" : "O que viste (opcional)"}
            </span>
            <textarea
              ref={detailInput}
              class="input"
              rows={3}
              value={d.detail}
              required={d.kind === "other"}
              disabled={sending.value}
              maxLength={CORRECTION_DETAIL_MAX}
              placeholder="Quando lá foste e o que encontraste."
              aria-invalid={e.detail !== undefined}
              aria-describedby={e.detail ? "report-detail-error" : undefined}
              onInput={(event) => set({ detail: event.currentTarget.value })}
            />
            {e.detail && (
              <span id="report-detail-error" class="field__error" role="alert">
                {e.detail}
              </span>
            )}
          </label>

          <label class="field">
            <span class="field__label">Email ou telefone, se quiseres resposta (opcional)</span>
            <input
              ref={contactInput}
              type="text"
              class="input"
              value={d.contact}
              disabled={sending.value}
              maxLength={LIMITS.contact.max}
              aria-invalid={e.contact !== undefined}
              aria-describedby={e.contact ? "report-contact-error" : undefined}
              onInput={(event) => set({ contact: event.currentTarget.value })}
            />
            {e.contact && (
              <span id="report-contact-error" class="field__error" role="alert">
                {e.contact}
              </span>
            )}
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
              {sending.value ? "A enviar…" : "Enviar aviso"}
            </button>
            <button type="button" class="btn btn--quiet" disabled={sending.value} onClick={close}>
              Cancelar
            </button>
          </div>
          <p class="smallprint">
            Vai direto a quem mantém o guia e não fica público. Confirmamos antes de mexer na ficha.
          </p>
        </form>
      )}
    </>
  );
}
