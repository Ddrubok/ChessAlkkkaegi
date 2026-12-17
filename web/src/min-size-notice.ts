import { I18nManager } from "./i18n";
import "./min-size-notice.css";

/** Narrowest landscape viewport (CSS px) at which each gameplay layout still fits. */
export const MIN_GAMEPLAY_WIDTH = {
  puzzle: 520,
  weekly: 520,
  stage: 550,
  hotseat: 550,
  online: 550,
  "tutorial-basic": 360,
  "tutorial-advanced": 550,
} as const;
/** No gameplay layout supports a shorter viewport, in either orientation. */
export const MIN_GAMEPLAY_HEIGHT = 320;

export type MinSizeLayout = keyof typeof MIN_GAMEPLAY_WIDTH;

export function isBelowGameplayMinimum(layout: MinSizeLayout, width: number, height: number): boolean {
  return height < MIN_GAMEPLAY_HEIGHT || (width >= height && width < MIN_GAMEPLAY_WIDTH[layout]);
}

export interface MinSizeNotice {
  readonly shown: boolean;
  update(): void;
}

/**
 * Covers gameplay while the viewport is below the active layout's minimum.
 * `getLayout` returns null outside gameplay. `onHide` receives how long the notice covered the game and
 * whether gameplay resumes; it does not when a menu or the end of gameplay closed the notice.
 */
export function createMinSizeNotice(
  app: HTMLElement,
  getLayout: () => MinSizeLayout | null,
  onShow: () => void,
  onHide: (coveredMilliseconds: number, resumed: boolean) => void,
): MinSizeNotice {
  const element = document.createElement("div");
  element.className = "min-size-notice";
  element.hidden = true;
  element.tabIndex = -1;
  element.setAttribute("role", "alertdialog");
  element.setAttribute("aria-modal", "true");
  element.setAttribute("aria-labelledby", "min-size-notice-title");
  element.setAttribute("aria-describedby", "min-size-notice-desc");
  const panel = document.createElement("div");
  panel.className = "min-size-notice-panel";
  const icon = document.createElement("span");
  icon.className = "min-size-notice-icon";
  icon.setAttribute("aria-hidden", "true");
  const title = document.createElement("h2");
  title.id = "min-size-notice-title";
  const desc = document.createElement("p");
  desc.id = "min-size-notice-desc";
  panel.append(icon, title, desc);
  element.append(panel);
  document.body.append(element);

  let shown = false;
  let shownAt = 0;
  let appWasInert = false;
  let returnFocus: HTMLElement | null = null;
  // The board's keyboard shortcuts listen on window; Tab must not leave the notice.
  const blockKeys = (event: KeyboardEvent): void => {
    event.stopImmediatePropagation();
    if (event.key === "Tab") event.preventDefault();
  };
  const localize = (): void => {
    title.textContent = I18nManager.t("ingame.min_size_title");
    desc.textContent = I18nManager.t("ingame.min_size_desc");
    element.lang = I18nManager.getLanguage();
  };
  localize();
  I18nManager.subscribe(localize);
  const show = (layout: MinSizeLayout): void => {
    shown = true;
    shownAt = performance.now();
    element.dataset.layout = layout;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    appWasInert = app.inert;
    app.inert = true;
    element.hidden = false;
    element.focus({ preventScroll: true });
    window.addEventListener("keydown", blockKeys, true);
    window.addEventListener("keyup", blockKeys, true);
    requestAnimationFrame(tick);
    onShow();
  };
  const hide = (resumed: boolean): void => {
    shown = false;
    element.hidden = true;
    app.inert = appWasInert;
    window.removeEventListener("keydown", blockKeys, true);
    window.removeEventListener("keyup", blockKeys, true);
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
    onHide(performance.now() - shownAt, resumed);
  };
  const update = (): void => {
    const layout = getLayout();
    const below = layout !== null && isBelowGameplayMinimum(layout, window.innerWidth, window.innerHeight);
    if (below && !shown) show(layout);
    else if (!below && shown) hide(layout !== null);
    else if (below) element.dataset.layout = layout;
  };
  // The game loop is suspended while the notice is shown, so the notice watches the viewport itself.
  const tick = (): void => {
    if (!shown) return;
    update();
    if (shown) requestAnimationFrame(tick);
  };
  return {
    get shown() { return shown; },
    update,
  };
}
