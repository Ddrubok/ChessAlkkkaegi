import { I18nManager } from "./i18n";
import { escapeHtml } from "./html";
import { choosePlayConsent, playConsent, playEvents } from "./marketing-runtime";
import { playConsentCopy } from "./play-consent-copy";

export async function showPlayConsent(fromSettings = false) {
  if (!playEvents || (!fromSettings && playConsent() !== null) ||
      typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal ||
      document.getElementById("play-consent")) return;
  const text = playConsentCopy(I18nManager.currentLang);
  const dialog = document.createElement("dialog");
  dialog.id = "play-consent";
  dialog.setAttribute("aria-labelledby", "play-consent-title");
  dialog.setAttribute("aria-describedby", "play-consent-purpose play-consent-data play-consent-choice");
  dialog.innerHTML = `<form method="dialog">
    <h2 id="play-consent-title" tabindex="-1" autofocus>${escapeHtml(text.title)}</h2>
    <p id="play-consent-purpose">${escapeHtml(text.purpose)}</p>
    <p id="play-consent-data">${escapeHtml(text.data)} ${escapeHtml(text.retention)}</p>
    <p id="play-consent-choice">${escapeHtml(text.choice)}</p>
    <a href="./privacy.html#play-analytics" target="_blank" rel="noopener noreferrer">${escapeHtml(text.policy)}</a>
    <div><button value="no">${escapeHtml(text.decline)}</button><button value="yes">${escapeHtml(text.allow)}</button></div>
  </form>`;
  // Keep the game's camera and pause shortcuts from consuming the native dialog's Escape.
  dialog.addEventListener("keydown", event => event.stopPropagation());
  document.body.append(dialog);
  try {
    const closed = new Promise<void>(resolve => dialog.addEventListener("close", () => resolve(), { once: true }));
    dialog.showModal();
    await closed;
    // Dismissing the settings dialog leaves the previous choice intact.
    if (dialog.returnValue || (!fromSettings && playConsent() === null)) choosePlayConsent(dialog.returnValue === "yes");
  } finally {
    dialog.remove();
  }
}
