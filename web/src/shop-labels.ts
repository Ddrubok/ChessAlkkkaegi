import { I18nManager, type LanguageCode } from './i18n';

const names: Record<LanguageCode, string[]> = {
  ko: ['벽을 읽는 자', '은빛 반사선', '달빛 회랑', '도약의 기사', '황동 말발굽', '새벽의 성루'],
  en: ['Wall Reader', 'Silver Reflection', 'Moonlit Hall', 'Leaping Knight', 'Brass Horseshoe', 'Dawn Rampart'],
  ja: ['壁を読む者', '銀の反射線', '月光の回廊', '跳躍の騎士', '真鍮の蹄鉄', '暁の城壁'],
  'zh-CN': ['读墙者', '银色反射线', '月光长廊', '跃动骑士', '黄铜马蹄铁', '黎明城楼'],
  de: ['Bandenleser', 'Silberreflex', 'Mondgang', 'Springender Ritter', 'Messinghufeisen', 'Morgenrot'],
  fr: ['Maître des rebonds', 'Reflet argenté', 'Galerie lunaire', 'Cavalier agile', 'Fer en laiton', 'Rempart de l’aube'],
  es: ['Lector de muros', 'Reflejo plateado', 'Galería lunar', 'Caballero ágil', 'Herradura de latón', 'Muralla del alba'],
  ru: ['Знаток стен', 'Серебряный отблеск', 'Лунный зал', 'Прыжок коня', 'Латунная подкова', 'Башня рассвета'],
  'pt-BR': ['Leitor de paredes', 'Reflexo de prata', 'Galeria lunar', 'Cavaleiro ágil', 'Ferradura de latão', 'Muralha da alvorada'],
};

export const shopSkus = ['B01', 'B02', 'B03', 'N01', 'N02', 'N03'];
export function shopName(sku: string): string {
  return (names[I18nManager.getLanguage()] ?? names.en)[shopSkus.indexOf(sku)] ?? '';
}
