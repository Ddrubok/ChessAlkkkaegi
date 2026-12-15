import { I18nManager, type LanguageCode } from "./i18n";

const copy: Record<LanguageCode, { account: string; quests: string; more: string; shop: string }> = {
  ko: { account: "내 정보", quests: "퀘스트", more: "더보기", shop: "꾸미기 상점" },
  en: { account: "My Info", quests: "Quests", more: "More", shop: "Cosmetic Shop" },
  ja: { account: "マイ情報", quests: "クエスト", more: "もっと見る", shop: "カスタムショップ" },
  "zh-CN": { account: "我的资料", quests: "任务", more: "更多", shop: "装饰商店" },
  de: { account: "Mein Profil", quests: "Quests", more: "Mehr", shop: "Kosmetikshop" },
  fr: { account: "Mon profil", quests: "Quêtes", more: "Plus", shop: "Boutique cosmétique" },
  es: { account: "Mi perfil", quests: "Misiones", more: "Más", shop: "Tienda cosmética" },
  ru: { account: "Мой профиль", quests: "Задания", more: "Ещё", shop: "Магазин декора" },
  "pt-BR": { account: "Meu perfil", quests: "Missões", more: "Mais", shop: "Loja de visuais" },
};

export function lobbyLayoutCopy(): { account: string; quests: string; more: string; shop: string } {
  return copy[I18nManager.getLanguage()];
}
