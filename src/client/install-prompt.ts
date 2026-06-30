// src/client/install-prompt.ts — capture beforeinstallprompt for the Tweaks
// panel install button. Also reports appinstalled so we can refresh state.

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;

window.addEventListener("beforeinstallprompt", (e: Event) => {
  e.preventDefault();
  deferred = e as BeforeInstallPromptEvent;
  window.__btInstallAvailable = true;
  window.dispatchEvent(new CustomEvent("bt:installAvailable"));
});

window.addEventListener("appinstalled", () => {
  installed = true;
  deferred = null;
  window.__btInstallAvailable = false;
  window.dispatchEvent(new CustomEvent("bt:installAvailable"));
});

window.__btInstallPrompt = async (): Promise<void> => {
  if (!deferred) return;
  try {
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === "accepted") installed = true;
  } catch {
    /* */
  } finally {
    deferred = null;
    window.__btInstallAvailable = false;
    window.dispatchEvent(new CustomEvent("bt:installAvailable"));
  }
};

export function isInstallAvailable(): boolean {
  return Boolean(deferred) && !installed;
}
