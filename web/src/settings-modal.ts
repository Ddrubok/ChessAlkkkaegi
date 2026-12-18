import type { UserProfile } from './supabase-auth';
import { createPanelMotion, getMotionPreference, setMotionReduced, subscribeMotion } from './ui-motion';
import { motionCopy } from './ui-motion-copy';
import { uiText } from "./ui-text";
/**
 * 통합 환경 설정 모달 (SettingsModal)
 * - 탭 1: 사운드 설정 (BGM 볼륨, SFX 볼륨, 전체 음소거)
 * - 탭 2: 치장품 설정 (6슬롯 외형 꾸미기 - 배경, 프레임, 배지, 배지프레임, 칭호, 칭호프레임)
 * - 탭 3: 언어 설정 (9개국 글로벌 언어 그리드 선택)
 */

import { I18nManager, SUPPORTED_LANGUAGES, type LanguageCode } from "./i18n";
import { getSoundSettings, updateSoundSettings } from "./sound";
import { AdManager } from "./ad-manager";
import { progressStorage } from "./progress-storage";
import { escapeHtml } from "./html";
import { mountCosmeticsSettingsPanel } from "./cosmetics-settings";
import type { CosmeticLoadout } from "./cosmetics";
import { getCosmeticsCopy } from "./cosmetics-copy";
import "./cosmetics-settings.css";
import "./settings-modal.css";
import { playConsent, playEvents } from "./marketing-runtime";
import { playConsentCopy } from "./play-consent-copy";
import { showPlayConsent } from "./play-consent";
import { computeViewportPowerDistance, getMousePowerDistance, powerControlsCopy, resetMousePowerDistance, setMousePowerDistance, type MousePowerDistance } from "./power-controls";

const DISPLAY_STORAGE_KEY = "chessAlkkagi.displaySettings.v1";
const TEXT_SCALES = [1, 1.25, 1.5, 2] as const;
type TextScale = typeof TEXT_SCALES[number];
type DisplaySettings = { textScale: TextScale; highContrast: boolean };
const defaultDisplaySettings: DisplaySettings = { textScale: 1, highContrast: false };
let displaySettings: DisplaySettings = readDisplaySettings();

function readDisplaySettings(): DisplaySettings {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(DISPLAY_STORAGE_KEY) || "null");
    return {
      textScale: TEXT_SCALES.includes(saved?.textScale) ? saved.textScale : 1,
      highContrast: saved?.highContrast === true,
    };
  } catch { return { ...defaultDisplaySettings }; }
}

function applyDisplaySettings(): void {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty("--ui-scale", String(displaySettings.textScale));
  document.documentElement.dataset.highContrast = String(displaySettings.highContrast);
  document.documentElement.dataset.largeText = String(displaySettings.textScale >= 1.5);
}

function saveDisplaySettings(next: DisplaySettings): void {
  displaySettings = next;
  applyDisplaySettings();
  try { globalThis.localStorage?.setItem(DISPLAY_STORAGE_KEY, JSON.stringify(next)); } catch { /* session only */ }
}

applyDisplaySettings();

const DISPLAY_COPY = {
  ko: ["화면", "화면 설정", "글자 크기", "조준선 대비 높이기", "움직임 줄이기", "켜짐", "꺼짐", "완료"],
  en: ["Display", "Display settings", "Text size", "Increase aim contrast", "Reduce motion", "On", "Off", "Done"],
  ja: ["画面", "画面設定", "文字サイズ", "照準線のコントラストを上げる", "動きを減らす", "オン", "オフ", "完了"],
  "zh-CN": ["显示", "显示设置", "文字大小", "提高瞄准线对比度", "减少动态效果", "开启", "关闭", "完成"],
  de: ["Anzeige", "Anzeigeeinstellungen", "Textgröße", "Zielkontrast erhöhen", "Bewegung reduzieren", "Ein", "Aus", "Fertig"],
  fr: ["Affichage", "Paramètres d’affichage", "Taille du texte", "Améliorer le contraste de visée", "Réduire les animations", "Activé", "Désactivé", "Terminé"],
  es: ["Pantalla", "Ajustes de pantalla", "Tamaño del texto", "Aumentar contraste de mira", "Reducir movimiento", "Sí", "No", "Listo"],
  ru: ["Экран", "Настройки экрана", "Размер текста", "Повысить контраст прицела", "Уменьшить движение", "Вкл.", "Выкл.", "Готово"],
  "pt-BR": ["Tela", "Configurações de tela", "Tamanho do texto", "Aumentar contraste da mira", "Reduzir movimento", "Ligado", "Desligado", "Concluir"],
} satisfies Record<LanguageCode, readonly string[]>;

function displayCopy(): readonly string[] { return DISPLAY_COPY[I18nManager.currentLang] ?? DISPLAY_COPY.en; }

export function openSettingsModal(parentContainer?: HTMLElement, getProfile?: () => UserProfile | null): void {
  const container = parentContainer ?? document.body;
  const existing = document.querySelector(".settings-modal-overlay");
  if (existing) existing.dispatchEvent(new Event("settings-request-close"));

  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const openerSelector = previousFocus?.id
    ? `#${CSS.escape(previousFocus.id)}`
    : previousFocus?.hasAttribute("data-open-settings")
      ? "[data-open-settings]"
      : null;

  const modal = document.createElement("div");
  modal.className = "settings-modal-overlay";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "settings-modal-title");
  modal.tabIndex = -1;
  modal.style.cssText = `
    position: fixed;
    inset: 0;
    background: rgba(11, 15, 25, 0.92);
    z-index: 9999;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans CJK KR", "Noto Sans CJK JP", "Noto Sans CJK SC", "Meiryo", "Microsoft YaHei", sans-serif;
  `;

  const card = document.createElement("div");
  card.className = "settings-modal-card";
  card.style.cssText = `
    width: 100%;
    max-width: 480px;
    max-height: 88vh;
    overflow-y: auto;
    background: #1e293b;
    border: 1px solid #334155;
    border-radius: 16px;
    padding: 24px;
    box-shadow: 0 25px 50px -12px rgba(0,0,0,0.6);
    color: #f8fafc;
    display: flex;
    flex-direction: column;
    gap: 16px;
    box-sizing: border-box;
    word-break: keep-all;
  `;

  let activeTab: "sound" | "banner" | "language" | "controls" | "display" = "display";
  let closed = false;
  const motion = createPanelMotion();
  let cosmeticPanel: ReturnType<typeof mountCosmeticsSettingsPanel> | null = null;
  let modalDraftLoadout: CosmeticLoadout | null = null;
  let lastOwner: string | null | undefined = progressStorage?.owner;

  const background = [...container.children]
    .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== modal)
    .map((element) => ({ element, inert: element.inert }));

  const cleanupListeners: Array<() => void> = [];

  const focusable = () =>
    [
      ...modal.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex='0']"
      ),
    ].filter((element) => element.getClientRects().length > 0);

  const closeModal = (restoreFocus = true) => {
    if (closed) return;
    closed = true;
    motion.cancel();
    document.removeEventListener("keydown", trapFocus, true);
    background.forEach(({ element, inert }) => {
      element.inert = inert;
    });
    cosmeticPanel?.cleanup();
    cosmeticPanel = null;
    modalDraftLoadout = null;
    cleanupListeners.forEach((cleanup) => cleanup());
    cleanupListeners.length = 0;
    modal.remove();
    if (restoreFocus) {
      queueMicrotask(() => {
        const target = previousFocus?.isConnected
          ? previousFocus
          : openerSelector
            ? document.querySelector<HTMLElement>(openerSelector)
            : null;
        target?.focus();
      });
    }
  };

  const trapFocus = (event: KeyboardEvent) => {
    if (closed || document.getElementById("play-consent")) return;
    if (event.key === "Escape" && !Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]')).some((dialog) => dialog !== modal && dialog.isConnected && dialog.getClientRects().length > 0 && Number.parseInt(getComputedStyle(dialog).zIndex, 10) > Number.parseInt(getComputedStyle(modal).zIndex, 10))) {
      event.preventDefault();
      event.stopPropagation();
      closeModal();
      return;
    }
    if (event.key !== "Tab") return;
    const items = focusable();
    if (!items.length) {
      event.preventDefault();
      event.stopPropagation();
      modal.focus();
      return;
    }
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.shiftKey) {
      if (index <= 0) {
        event.preventDefault();
        event.stopPropagation();
        items[items.length - 1].focus();
      }
    } else {
      if (index === -1 || index >= items.length - 1) {
        event.preventDefault();
        event.stopPropagation();
        items[0].focus();
      }
    }
  };

  modal.addEventListener("settings-request-close", () => closeModal(false), { once: true });

  const render = (): void => {
    if (closed) return;
    if (progressStorage?.owner !== lastOwner) {
      lastOwner = progressStorage?.owner;
      modalDraftLoadout = null;
    }
    cosmeticPanel?.cleanup();
    cosmeticPanel = null;
    const scrollTop = card.scrollTop;
    const focused = card.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const focusId = focused?.id;
    const soundSettings = getSoundSettings();
    const currentLang = I18nManager.currentLang;
    const cosmeticsCopy = getCosmeticsCopy(currentLang);
    const effects = motionCopy();
    const powerCopy = powerControlsCopy();
    const screenCopy = displayCopy();

    card.innerHTML = `
      <!-- 헤더 -->
      <div style="position:sticky; top:0; z-index:1; background:#1e293b; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #334155; padding-bottom:12px; flex-shrink:0;">
        <h3 id="settings-modal-title" style="margin:0; font-size:18px; font-weight:800; color:#f8fafc; white-space:nowrap;">${escapeHtml(I18nManager.t("common.settings"))}</h3>
        <button id="settings-modal-close" style="background:transparent; border:none; color:#94a3b8; font-size:20px; cursor:pointer; padding:4px 8px; line-height:1;" aria-label="${escapeHtml(I18nManager.t("common.close") || "Close")}">✕</button>
      </div>

      <!-- 탭 선택 바 -->
      <div role="tablist" aria-label="${escapeHtml(I18nManager.t("common.settings"))}" style="display:flex; gap:6px; background:#0f172a; padding:4px; border-radius:8px; flex-shrink:0;">
        <button id="tab-btn-sound" role="tab" aria-selected="${activeTab === 'sound'}" aria-controls="settings-tab-content" style="flex:1; border:none; border-radius:6px; padding:10px 6px; font-size:13px; font-weight:700; cursor:pointer; background:${activeTab === "sound" ? "#2563eb" : "transparent"}; color:${activeTab === "sound" ? "white" : "#94a3b8"}; min-width:0; white-space:normal; overflow-wrap:anywhere;">
          ${escapeHtml(I18nManager.t("common.sound"))}
        </button>
        <button id="tab-btn-banner" role="tab" aria-selected="${activeTab === 'banner'}" aria-controls="settings-tab-content" style="flex:1; border:none; border-radius:6px; padding:10px 6px; font-size:13px; font-weight:700; cursor:pointer; background:${activeTab === "banner" ? "#2563eb" : "transparent"}; color:${activeTab === "banner" ? "white" : "#94a3b8"}; white-space:nowrap;">
          ${escapeHtml(cosmeticsCopy.tabTitle)}
        </button>
        <button id="tab-btn-language" role="tab" aria-selected="${activeTab === 'language'}" aria-controls="settings-tab-content" style="flex:1; border:none; border-radius:6px; padding:10px 6px; font-size:13px; font-weight:700; cursor:pointer; background:${activeTab === "language" ? "#2563eb" : "transparent"}; color:${activeTab === "language" ? "white" : "#94a3b8"}; white-space:nowrap;">
          ${escapeHtml(I18nManager.t("common.language"))}
        </button>
        <button id="tab-btn-controls" role="tab" aria-selected="${activeTab === 'controls'}" aria-controls="settings-tab-content" style="flex:1; border:none; border-radius:6px; padding:10px 6px; font-size:13px; font-weight:700; cursor:pointer; background:${activeTab === "controls" ? "#2563eb" : "transparent"}; color:${activeTab === "controls" ? "white" : "#94a3b8"}; white-space:nowrap;">
          ${escapeHtml(powerCopy.tab)}
        </button>
        <button id="tab-btn-display" role="tab" aria-selected="${activeTab === 'display'}" aria-controls="settings-tab-content" style="flex:1; border:none; border-radius:6px; padding:10px 6px; font-size:13px; font-weight:700; cursor:pointer; background:${activeTab === "display" ? "#2563eb" : "transparent"}; color:${activeTab === "display" ? "white" : "#94a3b8"}; white-space:nowrap;">
          ${escapeHtml(screenCopy[0])}
        </button>
      </div>

      <!-- 탭 본문 -->
      <div id="settings-tab-content" role="tabpanel" aria-labelledby="tab-btn-${activeTab}" style="display:flex; flex-direction:column;"></div>
      ${playEvents ? '<button id="play-consent-settings" type="button" aria-haspopup="dialog"></button>' : ""}
      ${AdManager.hasPrivacyOptions() ? `<button id="ad-privacy-options" type="button" style="flex-shrink:0;">${escapeHtml(uiText("privacy"))}</button>` : ""}
    `;

    const consent = card.querySelector<HTMLButtonElement>("#play-consent-settings");
    if (consent) {
      const text = playConsentCopy(currentLang);
      const refresh = () => { consent.textContent = text.title + " (" + (playConsent() ? text.enabled : text.disabled) + ")"; };
      refresh();
      consent.onclick = async () => { await showPlayConsent(true); refresh(); };
    }
    // 닫기 이벤트
    card.querySelector("#ad-privacy-options")?.addEventListener("click", () => {
      void AdManager.showPrivacyOptions();
    });
    card.querySelector("#settings-modal-close")?.addEventListener("click", () => closeModal());

    // 탭 전환 이벤트
    const tabNames = ["sound", "banner", "language", "controls", "display"] as const;
    tabNames.forEach((name, index) => {
      const tab = card.querySelector<HTMLButtonElement>(`#tab-btn-${name}`);
      if (!tab) return;
      tab.tabIndex = activeTab === name ? 0 : -1;
      tab.addEventListener("keydown", (event) => {
        let next = index;
        if (event.key === "ArrowRight") next = (index + 1) % tabNames.length;
        else if (event.key === "ArrowLeft") next = (index + tabNames.length - 1) % tabNames.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabNames.length - 1;
        else return;
        event.preventDefault();
        activeTab = tabNames[next];
        render();
        card.querySelector<HTMLButtonElement>(`#tab-btn-${activeTab}`)?.focus();
      });
    });
    card.querySelector("#tab-btn-sound")?.addEventListener("click", () => {
      activeTab = "sound";
      render();
    });
    card.querySelector("#tab-btn-banner")?.addEventListener("click", () => {
      activeTab = "banner";
      render();
    });
    card.querySelector("#tab-btn-language")?.addEventListener("click", () => {
      activeTab = "language";
      render();
    });
    card.querySelector("#tab-btn-controls")?.addEventListener("click", () => {
      activeTab = "controls";
      render();
    });
    card.querySelector("#tab-btn-display")?.addEventListener("click", () => {
      activeTab = "display";
      render();
    });

    const content = card.querySelector("#settings-tab-content") as HTMLElement;
    if (!content) return;

    if (activeTab === "display") {
      content.innerHTML = `<section class="display-settings" aria-label="${escapeHtml(screenCopy[1])}">
        <p class="display-settings-label" id="settings-text-size-label">${escapeHtml(screenCopy[2])}</p>
        <div class="display-scale-options" role="group" aria-labelledby="settings-text-size-label">
          ${TEXT_SCALES.map(scale => `<button type="button" data-text-scale="${scale}" aria-pressed="${displaySettings.textScale === scale}">${Math.round(scale * 100)}%</button>`).join("")}
        </div>
        <div class="display-settings-row"><span id="settings-contrast-label">${escapeHtml(screenCopy[3])}</span><button type="button" id="settings-contrast-toggle" aria-labelledby="settings-contrast-label" aria-pressed="${displaySettings.highContrast}">${escapeHtml(screenCopy[displaySettings.highContrast ? 5 : 6])}</button></div>
        <div class="display-settings-row"><span id="settings-reduce-motion-label">${escapeHtml(screenCopy[4])}</span><button type="button" id="settings-reduce-motion-toggle" aria-labelledby="settings-reduce-motion-label" aria-pressed="${getMotionPreference()}">${escapeHtml(screenCopy[getMotionPreference() ? 5 : 6])}</button></div>
        <button type="button" class="display-settings-done" id="settings-display-done">${escapeHtml(screenCopy[7])}</button>
      </section>`;
      content.querySelectorAll<HTMLButtonElement>("[data-text-scale]").forEach(button => button.addEventListener("click", () => {
        const scale = Number(button.dataset.textScale) as TextScale;
        if (!TEXT_SCALES.includes(scale)) return;
        saveDisplaySettings({ ...displaySettings, textScale: scale });
        render();
      }));
      content.querySelector("#settings-contrast-toggle")?.addEventListener("click", () => {
        saveDisplaySettings({ ...displaySettings, highContrast: !displaySettings.highContrast });
        render();
      });
      content.querySelector("#settings-reduce-motion-toggle")?.addEventListener("click", () => {
        setMotionReduced(!getMotionPreference());
        render();
      });
      content.querySelector("#settings-display-done")?.addEventListener("click", () => closeModal());
    } else if (activeTab === "sound") {
      // -------------------------------------------------------------
      // 1. 사운드 설정 탭
      // -------------------------------------------------------------
      content.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:16px;">
          <!-- 전체 음소거 -->
          <div style="display:flex; justify-content:space-between; align-items:center; background:#0f172a; padding:12px 14px; border-radius:10px; border:1px solid #334155;">
            <div>
              <div style="font-size:14px; font-weight:700; color:#f8fafc; white-space:nowrap;">${escapeHtml(I18nManager.t("common.mute"))}</div>
              <div style="font-size:12px; color:#94a3b8; margin-top:2px;">${escapeHtml(I18nManager.t("common.muteDesc"))}</div>
            </div>
            <input type="checkbox" id="settings-mute-toggle" aria-label="${escapeHtml(I18nManager.t("common.mute"))}" ${soundSettings.muted ? "checked" : ""} style="width:20px; height:20px; cursor:pointer; accent-color:#3b82f6;" />
          </div>

          <!-- BGM 볼륨 -->
          <div style="background:#0f172a; padding:12px 14px; border-radius:10px; border:1px solid #334155; opacity:${soundSettings.muted ? 0.4 : 1};">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <span style="font-size:13px; font-weight:600; color:#cbd5e1; white-space:nowrap;">${escapeHtml(I18nManager.t("common.bgm"))}</span>
              <span id="settings-bgm-val" style="font-size:13px; font-weight:700; color:#38bdf8;">${Math.round(soundSettings.bgmVolume * 100)}%</span>
            </div>
            <input type="range" id="settings-bgm-slider" aria-label="${escapeHtml(I18nManager.t("common.bgm"))}" min="0" max="100" value="${Math.round(soundSettings.bgmVolume * 100)}" ${soundSettings.muted ? "disabled" : ""} style="width:100%; cursor:pointer; accent-color:#38bdf8;" />
          </div>

          <!-- SFX 볼륨 -->
          <div style="background:#0f172a; padding:12px 14px; border-radius:10px; border:1px solid #334155; opacity:${soundSettings.muted ? 0.4 : 1};">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <span style="font-size:13px; font-weight:600; color:#cbd5e1; white-space:nowrap;">${escapeHtml(I18nManager.t("common.sfx"))}</span>
              <span id="settings-sfx-val" style="font-size:13px; font-weight:700; color:#38bdf8;">${Math.round(soundSettings.sfxVolume * 100)}%</span>
            </div>
            <input type="range" id="settings-sfx-slider" aria-label="${escapeHtml(I18nManager.t("common.sfx"))}" min="0" max="100" value="${Math.round(soundSettings.sfxVolume * 100)}" ${soundSettings.muted ? "disabled" : ""} style="width:100%; cursor:pointer; accent-color:#38bdf8;" />
          </div>
        </div>
      `;

      // 사운드 컨트롤 핸들러
      content.insertAdjacentHTML('beforeend', `<section class="motion-settings"><h4>${escapeHtml(effects.title)}</h4><label for="settings-motion-toggle">${escapeHtml(effects.label)}<input id="settings-motion-toggle" type="checkbox" aria-describedby="settings-motion-description" ${getMotionPreference() ? 'checked' : ''}></label><p id="settings-motion-description">${escapeHtml(effects.description)} ${escapeHtml(effects.system)}</p></section>`);
      content.querySelector<HTMLInputElement>('#settings-motion-toggle')?.addEventListener('change', event => setMotionReduced((event.target as HTMLInputElement).checked));
      const muteToggle = content.querySelector("#settings-mute-toggle") as HTMLInputElement;
      const bgmSlider = content.querySelector("#settings-bgm-slider") as HTMLInputElement;
      const sfxSlider = content.querySelector("#settings-sfx-slider") as HTMLInputElement;
      const bgmVal = content.querySelector("#settings-bgm-val") as HTMLElement;
      const sfxVal = content.querySelector("#settings-sfx-val") as HTMLElement;

      muteToggle?.addEventListener("change", () => {
        updateSoundSettings({ muted: muteToggle.checked });
        render();
      });

      bgmSlider?.addEventListener("input", () => {
        const val = Number(bgmSlider.value);
        if (bgmVal) bgmVal.textContent = `${val}%`;
        updateSoundSettings({ bgmVolume: val / 100 });
      });

      sfxSlider?.addEventListener("input", () => {
        const val = Number(sfxSlider.value);
        if (sfxVal) sfxVal.textContent = `${val}%`;
        updateSoundSettings({ sfxVolume: val / 100 });
      });
    } else if (activeTab === "banner") {
      // -------------------------------------------------------------
      // 2. 6슬롯 치장품 설정 탭 (외형 꾸미기 프로덕션 UI 패널)
      // -------------------------------------------------------------
      cosmeticPanel = mountCosmeticsSettingsPanel(content, {
        getProfile,
        initialDraft: modalDraftLoadout ?? undefined,
        onDraftChange: (draft, isDirty) => {
          modalDraftLoadout = isDirty ? draft : null;
        },
        onApplied: () => {
          modalDraftLoadout = null;
        },
      });
    } else if (activeTab === "controls") {
      const selected = getMousePowerDistance();
      const canvas = document.querySelector<HTMLCanvasElement>(".game-canvas");
      const viewport = canvas?.getBoundingClientRect();
      const width = viewport?.width || window.innerWidth;
      const height = viewport?.height || window.innerHeight;
      const actual = (value: number) => Math.round(computeViewportPowerDistance(value, width, height));
      const limited = actual(selected) < selected;
      content.innerHTML = `<div class="power-controls-settings"><h4>${escapeHtml(powerCopy.title)}</h4><p>${escapeHtml(powerCopy.description)}</p><div class="power-controls-choices" role="group" aria-label="${escapeHtml(powerCopy.title)}">${([180, 240, 360] as const).map((value, index) => `<button type="button" id="settings-power-${value}" data-power-distance="${value}" aria-pressed="${selected === value}">${escapeHtml([powerCopy.short, powerCopy.standard, powerCopy.precise][index])} · ${value}px → ${actual(value)}px</button>`).join("")}</div><p aria-live="polite">${escapeHtml(powerCopy.actual)}: ${actual(selected)}px${limited ? ` · ${escapeHtml(powerCopy.limited)}` : ""}</p><button type="button" id="settings-power-reset">${escapeHtml(powerCopy.reset)}</button></div>`;
      if (actual(180) === actual(360)) {
        const note = document.createElement("p");
        note.textContent = powerCopy.sameDistance;
        content.querySelector(".power-controls-settings")?.append(note);
      }
      content.querySelectorAll<HTMLButtonElement>("[data-power-distance]").forEach(button => button.addEventListener("click", () => {
        setMousePowerDistance(Number(button.dataset.powerDistance) as MousePowerDistance);
        render();
      }));
      content.querySelector("#settings-power-reset")?.addEventListener("click", () => { resetMousePowerDistance(); render(); });
    } else {
      // -------------------------------------------------------------
      // 3. 언어 설정 탭 (9개국 글로벌 언어 그리드)
      // -------------------------------------------------------------
      content.innerHTML = `
        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
          ${SUPPORTED_LANGUAGES.map((lang) => {
            const isSelected = currentLang === lang.code;
            return `
              <button id="settings-lang-${escapeHtml(lang.code)}" class="lang-select-btn" data-lang="${escapeHtml(lang.code)}" aria-pressed="${isSelected}" style="
                background: ${isSelected ? "#1e3a8a" : "#0f172a"};
                border: 1px solid ${isSelected ? "#3b82f6" : "#334155"};
                color: ${isSelected ? "#ffffff" : "#cbd5e1"};
                border-radius: 10px;
                padding: 12px 10px;
                cursor: pointer;
                display: flex;
                align-items: center;
                gap: 8px;
                font-weight: 700;
                font-size: 13px;
                text-align: left;
                white-space: nowrap;
                overflow: hidden;
                box-shadow: ${isSelected ? "0 0 10px rgba(59,130,246,0.3)" : "none"};
              ">
                <span style="font-size:20px; line-height:1; flex-shrink:0;">${lang.flag}</span>
                <div style="flex:1; min-width:0; overflow:hidden;">
                  <div style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(lang.nativeLabel)}</div>
                  <div style="font-size:11px; font-weight:normal; opacity:0.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:${isSelected ? "#93c5fd" : "#94a3b8"};">${escapeHtml(lang.label)}</div>
                </div>
                ${isSelected ? '<span style="font-size:10px; background:#2563eb; color:white; padding:2px 5px; border-radius:4px; flex-shrink:0;">✓</span>' : ""}
              </button>
            `;
          }).join("")}
        </div>
      `;

      content.querySelectorAll<HTMLButtonElement>(".lang-select-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const langCode = btn.dataset.lang as LanguageCode;
          if (langCode && langCode !== I18nManager.currentLang) {
            I18nManager.setLanguage(langCode);
            render();
          }
        });
      });
    }
    if (focusId) card.querySelector<HTMLElement>(`#${CSS.escape(focusId)}`)?.focus({ preventScroll: true });
    card.scrollTop = scrollTop;
    motion.refresh(card, activeTab, content);
  };

  // Subscribe to progressStorage and I18n updates while modal is open
  cleanupListeners.push(subscribeMotion(() => { if (!closed) render(); }));
  if (typeof progressStorage?.subscribe === "function") {
    const unsubProgress = progressStorage.subscribe(() => {
      if (!closed && activeTab !== "banner") render();
    });
    cleanupListeners.push(unsubProgress);
  }

  if (typeof I18nManager?.subscribe === "function") {
    const unsubI18n = I18nManager.subscribe(() => {
      if (!closed && activeTab !== "banner") render();
    });
    cleanupListeners.push(unsubI18n);
  }

  const canvas = document.querySelector<HTMLCanvasElement>(".game-canvas");
  if (canvas && typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => { if (!closed && activeTab === "controls") render(); });
    observer.observe(canvas);
    cleanupListeners.push(() => observer.disconnect());
  }
  const onResize = () => { if (!closed && activeTab === "controls") render(); };
  window.addEventListener("resize", onResize);
  cleanupListeners.push(() => window.removeEventListener("resize", onResize));

  document.addEventListener("keydown", trapFocus, true);

  modal.addEventListener("pointerdown", (event) => {
    if (event.target === modal) closeModal();
  });

  modal.appendChild(card);
  container.appendChild(modal);
  render();
  background.forEach(({ element }) => {
    element.inert = true;
  });
  (card.querySelector<HTMLButtonElement>("[data-text-scale][aria-pressed='true']")
    ?? card.querySelector<HTMLButtonElement>("#settings-modal-close"))?.focus();
}
