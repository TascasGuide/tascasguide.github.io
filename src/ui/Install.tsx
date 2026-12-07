import { Share, X } from "lucide-preact";
import {
  canPrompt,
  dismissInstallNote,
  isIos,
  isStandalone,
  promptInstall,
  showInstallNote,
} from "../state/install.ts";

function IosSteps() {
  return (
    <>
      No Safari, toca em <Share size={14} aria-label="Partilhar" /> e depois em «Adicionar ao ecrã
      principal».
    </>
  );
}

/** A slim invitation on the first screen, for phones that can install the guide. */
export function InstallNote() {
  if (!showInstallNote.value) return null;
  return (
    <aside class="install" aria-label="Instalar o guia">
      <p>
        <b>Leva o guia no telemóvel.</b> {canPrompt.value ? "Funciona sem rede." : <IosSteps />}
      </p>
      {canPrompt.value && (
        <button
          type="button"
          class="btn btn--small btn--primary"
          onClick={() => void promptInstall()}
        >
          Instalar
        </button>
      )}
      <button
        type="button"
        class="icon-btn icon-btn--box install__close"
        aria-label="Fechar convite para instalar"
        title="Fechar"
        onClick={dismissInstallNote}
      >
        <X size={18} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </aside>
  );
}

/** The full explanation, on the About page. */
export function InstallHelp() {
  if (isStandalone.value) {
    return <p>Já estás a usar o guia instalado neste dispositivo.</p>;
  }
  return (
    <>
      <p>
        O guia instala-se como uma app, sem loja: fica com ícone no ecrã principal, abre em ecrã
        inteiro e a lista, as fichas e as tuas rotas funcionam sem rede. O mapa guarda as zonas que
        já viste.
      </p>
      {canPrompt.value ? (
        <p>
          <button type="button" class="btn btn--primary" onClick={() => void promptInstall()}>
            Instalar neste dispositivo
          </button>
        </p>
      ) : isIos ? (
        <p>
          <b>iPhone e iPad:</b> <IosSteps />
        </p>
      ) : (
        <p>
          <b>Android (Chrome):</b> menu ⋮ → «Instalar app» ou «Adicionar ao ecrã principal».{" "}
          <b>iPhone (Safari):</b> botão Partilhar → «Adicionar ao ecrã principal».{" "}
          <b>Computador (Chrome ou Edge):</b> ícone de instalação na barra de endereço.
        </p>
      )}
    </>
  );
}
