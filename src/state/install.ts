import { computed, signal } from "@preact/signals";
import { registerSW } from "virtual:pwa-register";
import { notify } from "./store.ts";

/** Chromium's install prompt event; not in the standard DOM typings. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISSED_KEY = "tascas-do-norte:install-dismissed";

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

const standaloneQuery = window.matchMedia("(display-mode: standalone)");

/** True when the guide is already running as an installed app. */
export const isStandalone = signal(
  standaloneQuery.matches || ("standalone" in navigator && navigator.standalone === true),
);
standaloneQuery.addEventListener("change", (event) => {
  isStandalone.value = event.matches;
});

/** iPhones and iPads install from Safari's share sheet; there is no prompt to trigger. */
export const isIos =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

const promptEvent = signal<InstallPromptEvent | null>(null);
const dismissed = signal(readDismissed());

window.addEventListener("beforeinstallprompt", (event) => {
  // Keep the browser's own mini-bar away and offer the install from our interface instead.
  event.preventDefault();
  promptEvent.value = event as InstallPromptEvent;
});

let installedNoticeShown = false;

window.addEventListener("appinstalled", () => {
  promptEvent.value = null;
  isStandalone.value = true;
  installedNoticeShown = true;
  notify("Instalado. O guia abre agora a partir do ecrã principal.");
});

/** The browser is ready to install the guide when asked. */
export const canPrompt = computed(() => promptEvent.value !== null && !isStandalone.value);

/** Whether to show the invitation on the home screen of the guide. */
export const showInstallNote = computed(
  () => !dismissed.value && !isStandalone.value && (canPrompt.value || isIos),
);

export async function promptInstall(): Promise<void> {
  const event = promptEvent.value;
  if (!event) return;
  await event.prompt();
  const choice = await event.userChoice;
  promptEvent.value = null;
  if (choice.outcome === "dismissed") dismissInstallNote();
}

export function dismissInstallNote(): void {
  dismissed.value = true;
  try {
    window.localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // Private mode: the note comes back next visit, which is harmless.
  }
}

/** Registers the service worker that keeps the guide usable with no signal. */
export function startOffline(): void {
  const update = registerSW({
    onNeedRefresh() {
      notify("Há uma versão nova do guia.", { label: "Atualizar", run: () => void update(true) });
    },
    onOfflineReady() {
      if (!installedNoticeShown && !isStandalone.peek()) {
        notify("Guia guardado no dispositivo: funciona sem rede.");
      }
    },
  });
}
