import type { LanguageCode } from "./i18n";

type PlayConsentCopy = {
  title: string;
  purpose: string;
  data: string;
  retention: string;
  choice: string;
  allow: string;
  decline: string;
  enabled: string;
  disabled: string;
  policy: string;
};

const copy: Record<LanguageCode, PlayConsentCopy> = {
  ko: {
    title: "플레이 분석",
    purpose: "어디서 막히는지 살펴보고 난이도와 게임 성능을 개선할 수 있도록 플레이 기록을 보내시겠어요?",
    data: "계정과 연결되지 않는 임의 ID와 함께 플레이 시각, 플랫폼과 버전, 조작과 대전 결과, 연결 및 성능 정보를 보냅니다.",
    retention: "Supabase에 보관하고 매일 90일이 지난 기록을 삭제합니다.",
    choice: "거절해도 모든 기능을 이용할 수 있습니다. 설정에서 언제든 변경할 수 있습니다.",
    allow: "허용",
    decline: "허용 안 함",
    enabled: "허용 중",
    disabled: "허용 안 함",
    policy: "개인정보 처리방침",
  },
  en: {
    title: "Play analytics",
    purpose: "Allow play analytics to diagnose drop-off, difficulty and reliability?",
    data: "We collect random IDs separate from your account, play times, device platform and build, controls, stage results, connection and performance.",
    retention: "Stored in Supabase. Data over 90 days old is removed daily.",
    choice: "Declining does not affect play. Change this anytime in Settings.",
    allow: "Allow",
    decline: "Don't allow",
    enabled: "Allowed",
    disabled: "Not allowed",
    policy: "Privacy policy",
  },
  ja: {
    title: "プレイ分析",
    purpose: "離脱箇所、難易度、安定性の調査のため、プレイ分析を許可しますか？",
    data: "アカウントと無関係なランダムID、プレイ時間、端末のOSとビルド、操作、ステージ結果、接続と性能を収集します。",
    retention: "Supabaseに保存し、90日を超えたデータを毎日削除します。",
    choice: "拒否してもプレイに影響はありません。設定からいつでも変更できます。",
    allow: "許可する",
    decline: "許可しない",
    enabled: "許可中",
    disabled: "未許可",
    policy: "プライバシーポリシー",
  },
  "zh-CN": {
    title: "游玩分析",
    purpose: "是否允许游玩分析，以排查玩家流失、难度和稳定性问题？",
    data: "收集与账号无关的随机ID、游玩时间、设备平台和版本、操作、关卡结果、连接及性能数据。",
    retention: "数据存于Supabase，超过90天的数据每天删除。",
    choice: "拒绝不影响游玩，可随时在设置中更改。",
    allow: "允许",
    decline: "不允许",
    enabled: "已允许",
    disabled: "未允许",
    policy: "隐私政策",
  },
  de: {
    title: "Spielanalyse",
    purpose: "Spielanalyse erlauben, um Abbrüche, Schwierigkeit und Stabilität zu prüfen?",
    data: "Wir erfassen zufällige IDs ohne Kontobezug, Spielzeiten, Geräteplattform und Build, Steuerung, Levelergebnisse, Verbindung und Leistung.",
    retention: "Speicherung in Supabase. Daten über 90 Tage werden täglich gelöscht.",
    choice: "Ablehnen schränkt das Spielen nicht ein. Jederzeit in den Einstellungen änderbar.",
    allow: "Erlauben",
    decline: "Nicht erlauben",
    enabled: "Erlaubt",
    disabled: "Nicht erlaubt",
    policy: "Datenschutzerklärung",
  },
  fr: {
    title: "Analyse du jeu",
    purpose: "Autoriser l'analyse du jeu pour étudier les abandons, la difficulté et la fiabilité ?",
    data: "Nous collectons des ID aléatoires sans lien avec le compte, les temps de jeu, la plateforme et la version, les commandes, les résultats des niveaux, la connexion et les performances.",
    retention: "Stockage sur Supabase. Les données de plus de 90 jours sont supprimées chaque jour.",
    choice: "Refuser ne gêne pas le jeu. Modifiable à tout moment dans les paramètres.",
    allow: "Autoriser",
    decline: "Ne pas autoriser",
    enabled: "Autorisé",
    disabled: "Non autorisé",
    policy: "Politique de confidentialité",
  },
  es: {
    title: "Análisis del juego",
    purpose: "¿Permites analizar el juego para detectar abandonos, dificultad y fallos?",
    data: "Recogemos ID aleatorios ajenos a tu cuenta, tiempos de juego, plataforma y versión, controles, resultados de niveles, conexión y rendimiento.",
    retention: "Se guardan en Supabase. Los datos de más de 90 días se borran a diario.",
    choice: "Rechazar no afecta al juego. Puedes cambiarlo en Ajustes cuando quieras.",
    allow: "Permitir",
    decline: "No permitir",
    enabled: "Permitido",
    disabled: "No permitido",
    policy: "Política de privacidad",
  },
  ru: {
    title: "Аналитика игры",
    purpose: "Разрешить аналитику игры для изучения уходов, сложности и стабильности?",
    data: "Собираем случайные ID без связи с аккаунтом, время игры, платформу и сборку, управление, результаты этапов, соединение и производительность.",
    retention: "Храним в Supabase. Данные старше 90 дней удаляются ежедневно.",
    choice: "Отказ не влияет на игру. Выбор можно изменить в настройках.",
    allow: "Разрешить",
    decline: "Не разрешать",
    enabled: "Разрешено",
    disabled: "Не разрешено",
    policy: "Политика конфиденциальности",
  },
  "pt-BR": {
    title: "Análise do jogo",
    purpose: "Permitir análise do jogo para investigar desistências, dificuldade e estabilidade?",
    data: "Coletamos IDs aleatórios sem vínculo com sua conta, tempo de jogo, plataforma e versão, controles, resultados das fases, conexão e desempenho.",
    retention: "Dados no Supabase. Registros com mais de 90 dias são excluídos diariamente.",
    choice: "Recusar não afeta o jogo. Altere a escolha quando quiser nas Configurações.",
    allow: "Permitir",
    decline: "Não permitir",
    enabled: "Permitido",
    disabled: "Não permitido",
    policy: "Política de privacidade",
  },
};

export function playConsentCopy(lang: LanguageCode): PlayConsentCopy {
  return copy[lang];
}
