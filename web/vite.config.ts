import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { defineConfig, loadEnv } from "vite";
import type { Rule } from "postcss";

const GITHUB_PAGES_BASE = "./";
const PROJECT_ROOT = fileURLToPath(new URL(".", import.meta.url));
const CRAZYGAMES_TITLE = "Chess Alkkagi";

interface PortableAssetDefinition {
  // 런타임 코드가 경로 대신 사용하는 안정적인 식별자다.
  id: string;
  // 저장소의 public 디렉터리를 기준으로 한 원본 파일 경로다.
  source: string;
  // data URI가 브라우저 로더에 전달할 정확한 미디어 형식이다.
  mimeType: string;
}

// portable 체험판에 들어가야 하는 모든 런타임 fetch·Audio 자산을 한곳에서 관리한다.
const PORTABLE_ASSET_DEFINITIONS: readonly PortableAssetDefinition[] = [
  {
    id: "chessGlb",
    source: "public/assets/chess-pieces.glb",
    mimeType: "model/gltf-binary",
  },
  {
    id: "chessMeta",
    source: "public/assets/chess-set.meta.json",
    mimeType: "application/json",
  },
  {
    id: "bgm",
    source: "public/assets/sound/bgm1.mp3",
    mimeType: "audio/mpeg",
  },
  {
    id: "button",
    source: "public/assets/sound/buttonclick_sound.mp3",
    mimeType: "audio/mpeg",
  },
  {
    id: "hit",
    source: "public/assets/sound/hit_sound.mp3",
    mimeType: "audio/mpeg",
  },
  {
    id: "wood",
    source: "public/assets/sound/wood_hit_sound.mp3",
    mimeType: "audio/mpeg",
  },
  {
    id: "rock",
    source: "public/assets/sound/rock_hit_sound.mp3",
    mimeType: "audio/mpeg",
  },
  {
    id: "iron",
    source: "public/assets/sound/iron_hit_sound.mp3",
    mimeType: "audio/mpeg",
  },
  {
    id: "power10",
    source: "public/assets/sound/power_10.mp3",
    mimeType: "audio/mpeg",
  },
  {
    id: "power50",
    source: "public/assets/sound/power_50.mp3",
    mimeType: "audio/mpeg",
  },
  {
    id: "power90",
    source: "public/assets/sound/power_90.mp3",
    mimeType: "audio/mpeg",
  },
  {
    id: "lobbyHeroStage",
    source: "public/assets/lobby/hero-stage.jpg",
    mimeType: "image/jpeg",
  },
  {
    id: "lobbyHeroTutorial",
    source: "public/assets/lobby/hero-tutorial.jpg",
    mimeType: "image/jpeg",
  },
  {
    id: "lobbyAvatar",
    source: "public/assets/lobby/avatar-knight.jpg",
    mimeType: "image/jpeg",
  },
];

// 모델·충돌체·로비 이미지가 바뀌면 이전 캐시를 쓰지 않도록 내용 해시를 URL에 붙인다.
const NORMAL_ASSET_PATHS = Object.fromEntries(
  PORTABLE_ASSET_DEFINITIONS.map((definition) => {
    const path = definition.source.replace(/^public\//u, "");
    const revision = /^(?:chess|lobby)/u.test(definition.id)
      ? `?v=${createHash("sha256").update(readFileSync(resolve(PROJECT_ROOT, definition.source))).digest("hex").slice(0, 12)}`
      : "";
    return [definition.id, `${path}${revision}`];
  }),
);

/**
 * portable 모드에서만 원본 바이트를 base64 data URI로 바꿔 Vite 상수 치환에 넘긴다.
 */
function createPortableAssetUrls(): Readonly<Record<string, string>> {
  return Object.fromEntries(
    PORTABLE_ASSET_DEFINITIONS.map((definition) => {
      const sourcePath = resolve(PROJECT_ROOT, definition.source);
      const base64 = readFileSync(sourcePath).toString("base64");
      return [
        definition.id,
        `data:${definition.mimeType};base64,${base64}`,
      ];
    }),
  );
}

export default defineConfig(({ command, isPreview, mode }) => {
  let commit = "unknown", dirty = false;
  try {
    commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: PROJECT_ROOT, encoding: "utf8" }).trim();
    dirty = Boolean(execFileSync("git", ["status", "--porcelain", "--untracked-files=normal"], { cwd: PROJECT_ROOT, encoding: "utf8" }).trim());
  } catch { /* Source archives may not contain Git metadata. */ }
  const builtAt = new Date().toISOString();
  const gradle = readFileSync(resolve(PROJECT_ROOT, "android/app/build.gradle"), "utf8");
  const version = /^\s*versionName\s+"([^"]+)"/m.exec(gradle)?.[1];
  if (!version) throw new Error("Missing release version in android/app/build.gradle");
  // A fresh Rapier world changes collision order even when the chess assets haven't changed.
  const physicsRules = "online-fresh-world-v1";
  const physicsRevision = createHash("sha256").update(physicsRules)
    .update(readFileSync(resolve(PROJECT_ROOT, "public/assets/chess-set.meta.json"))).digest("hex");
  const buildInfo = { build: `${commit.slice(0, 12)}${dirty ? "-dirty" : ""}-${builtAt.replace(/\D/g, "").slice(0, 14)}`, version, commit, builtAt, dirty, mode, physicsRules, physicsRevision };
  const staging = mode === "staging";
  const pokiBuild = mode === "poki";
  const crazygamesBuild = mode === "crazygames";
  const itchBuild = mode === "itch";
  const portalBuild = pokiBuild || crazygamesBuild || itchBuild;
  const crazygamesNetworkEnv = new Set(["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "VITE_METERED_APP_NAME", "VITE_METERED_API_KEY"]);
  const portalEnv = portalBuild ? Object.fromEntries(
    [...new Set([
      ...Object.keys(loadEnv(mode, PROJECT_ROOT, "VITE_")),
      "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "VITE_METERED_APP_NAME",
      "VITE_METERED_API_KEY", "VITE_WEB_ADS_MODE", "VITE_ADSENSE_CLIENT_ID", "VITE_ADSENSE_SLOT_ID",
    ])].filter((key) => crazygamesBuild ? !crazygamesNetworkEnv.has(key) : itchBuild ? !/^(?:VITE_SUPABASE_URL|VITE_SUPABASE_ANON_KEY|VITE_PLAY_ANALYTICS_ENABLED|VITE_MARKETING_ENV)$/u.test(key) : /^VITE_(?:SUPABASE|METERED|WEB_ADS|ADSENSE)/u.test(key))
      .map((key) => [`import.meta.env.${key}`, JSON.stringify("")]),
  ) : {};
  if (crazygamesBuild) {
    const env = loadEnv(mode, PROJECT_ROOT, "VITE_");
    if (env.VITE_SUPABASE_URL !== "https://yoajmckkrpgvcljrffww.supabase.co"
      || !env.VITE_SUPABASE_ANON_KEY?.startsWith("sb_publishable_")) {
      throw new Error("CrazyGames crossplay requires the production Supabase URL and publishable key used by the Android app.");
    }
  }
  if (itchBuild) {
    const env = loadEnv(mode, PROJECT_ROOT, "VITE_");
    if (env.VITE_SUPABASE_URL !== "https://yoajmckkrpgvcljrffww.supabase.co"
      || !env.VITE_SUPABASE_ANON_KEY?.startsWith("sb_publishable_")) {
      throw new Error("itch guest rooms require the production Supabase URL and publishable key used by the Android app.");
    }
  }
  if (staging) {
    const env = loadEnv(mode, PROJECT_ROOT, "VITE_");
    // A staging build must never silently inherit the production .env backend.
    if (env.VITE_SUPABASE_URL !== "https://eohasrpzjwtzexoogwdt.supabase.co"
      || !env.VITE_SUPABASE_ANON_KEY?.startsWith("sb_publishable_")) {
      throw new Error("Staging requires the chessalkkagi-dev URL and publishable key in environment variables or web/.env.staging.local.");
    }
  }
  const portableBuild = command === "build" && mode === "portable";
  const portableAssetUrls = portableBuild
    ? createPortableAssetUrls()
    : {};

  return {
    ...(portalBuild ? {
      resolve: { alias: [
        ...(pokiBuild ? [{ find: "@supabase/supabase-js", replacement: resolve(PROJECT_ROOT, "src/poki-stubs/backend.ts") }] : []),
        ...(itchBuild ? [
          { find: /^\.\/crazygames-multiplayer$/u, replacement: resolve(PROJECT_ROOT, "src/itch-invites.ts") },
        ] : []),
        { find: /^\.\/ad-manager$/u, replacement: resolve(PROJECT_ROOT, crazygamesBuild || itchBuild ? "src/crazygames-stubs/ads.ts" : "src/poki-stubs/ads.ts") },
        { find: /^\.\/web-ads$/u, replacement: resolve(PROJECT_ROOT, "src/poki-stubs/web-ads.ts") },
        ...(crazygamesBuild || itchBuild ? [{ find: /^\.\/poki-sdk$/u, replacement: resolve(PROJECT_ROOT, itchBuild ? "src/itch-lifecycle.ts" : "src/crazygames-stubs/portal-lifecycle.ts") }] : []),
      ] },
      css: { postcss: { plugins: [{
        postcssPlugin: "portal-no-debug-styles",
        Rule(rule: Rule) {
          const selectors = rule.selectors.filter((selector) => !/\.(?:tuning-|card-tuning-|debug-overlay)/u.test(selector));
          if (selectors.length === 0) rule.remove();
          else if (selectors.length !== rule.selectors.length) rule.selectors = selectors;
        },
      }] } },
    } : {}),
    plugins: [{
      name: "build-provenance",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "build-info.json", source: JSON.stringify(buildInfo, null, 2) });
      },
    }, {
      name: "platform-features",
      enforce: "pre",
      transform(code, id) {
        if (!id.replaceAll("\\", "/").startsWith(`${resolve(PROJECT_ROOT, "src").replaceAll("\\", "/")}/`) || !id.endsWith(".ts")) return;
        // Vite define does not replace properties of an imported binding.
        // Resolve these known feature reads before bundling so disabled imports disappear.
        const featuresResolved = code.replace(/\bPLATFORM\.features\.(solo|online|cloudProgress|accounts|externalLinks|debugTools)\b/gu,
          (_match, feature: string) => String(feature === "solo" ? crazygamesBuild || itchBuild : feature === "cloudProgress" || feature === "online" ? !pokiBuild : feature === "accounts" ? !pokiBuild && !crazygamesBuild : !portalBuild));
        return featuresResolved.replace(/\bPLATFORM\.id\b/gu,
          JSON.stringify(crazygamesBuild ? "crazygames" : itchBuild ? "itch" : pokiBuild ? "poki" : "web"));
      },
    }, ...(itchBuild ? [{
      name: "itch-build",
      transformIndexHtml: {
        order: "pre" as const,
        handler: (html: string) => html
          .replace(/<!--[^]*?-->/gu, "")
          .replace(/<html lang="[^"]*">/u, '<html lang="en">')
          .replace(/<title>[^<]*<\/title>/u, '<title>Chess Alkkagi</title>')
          .replace(/<meta name="description"[^>]*>/u, '<meta name="description" content="Flick chess pieces through ten solo stages or play a friend online with a room code.">')
          .replace(/\s*<meta name="google-adsense-account"[^>]*>/u, "")
          .replace(/\s*<link rel="preload"[^>]*>/u, "")
          .replace(/<div class="boot-loading-card">[^]*?<div class="boot-loading-track"[^>]*><\/div>\s*<\/div>/u, '<div class="boot-loading-card"><h1>Chess Alkkagi</h1><p>Flick chess pieces through ten solo stages.</p><p id="boot-loading-phase">Loading...</p><div class="boot-loading-track" aria-hidden="true"></div></div>')
          .replace(/\s*<script src="\.\/boot-language\.js"><\/script>/u, "")
          .replace('src="/src/web-entry.ts"', 'src="/src/itch-entry.ts"'),
      },
      writeBundle(options: { dir?: string }) {
        const output = resolve(PROJECT_ROOT, options.dir ?? "dist-itch");
        cpSync(resolve(PROJECT_ROOT, "public/assets"), resolve(output, "assets"), { recursive: true, filter: path => !/\.(?:md|gitkeep)$/iu.test(path) });
        cpSync(resolve(PROJECT_ROOT, "itch-privacy.html"), resolve(output, "privacy.html"));
      },
    }] : []), ...(pokiBuild ? [{
      name: "poki-build",
      transformIndexHtml: {
        order: "pre" as const,
        handler: (html: string) => html
          .replace(/\s*<meta name="google-adsense-account"[^>]*>/u, "")
          .replace(/\s*<nav aria-label="게임 안내">[\s\S]*?<\/nav>/u, "")
          .replace(/\s*<link rel="preload"[^>]*href="\/assets\/banners\/classic\.webp"[^>]*>/u, "")
          .replace('src="/src/web-entry.ts"', 'src="/src/poki-entry.ts"'),
      },
      writeBundle(options: { dir?: string }) {
        const output = resolve(PROJECT_ROOT, options.dir ?? "dist-poki");
        cpSync(resolve(PROJECT_ROOT, "public/assets"), resolve(output, "assets"), { recursive: true });
        // Poki removes the boot nav; keep the shared source and other builds unchanged.
        const language = readFileSync(resolve(PROJECT_ROOT, "public/boot-language.js"), "utf8")
          .replace("card.querySelector('nav').setAttribute", "card.querySelector('nav')?.setAttribute");
        writeFileSync(resolve(output, "boot-language.js"), language);
      },
    }] : []), ...(crazygamesBuild ? [{
      name: "crazygames-build",
      enforce: "pre" as const,
      transform(code: string, id: string) {
        if (!/\/src\/(?:i18n|runtime-text|ui-text)\.ts$/u.test(id.replaceAll("\\", "/"))) return;
        // Keep the portal brand consistent across locales, including tutorial copy.
        const previousTitles = new Set(["ChessAlkkagi", "Chess Alkkagi"]);
        for (const [, title] of code.matchAll(/"lobby":\s*\{\s*"title":\s*"([^"]+)"/gu)) {
          previousTitles.add(title!);
          previousTitles.add(title!.replace(/ \(Alkkagi\)$/u, ""));
        }
        let branded = code;
        for (const title of [...previousTitles].sort((a, b) => b.length - a.length)) {
          branded = branded.replaceAll(title, CRAZYGAMES_TITLE);
        }
        return branded;
      },
      transformIndexHtml: {
        order: "pre" as const,
        handler: (html: string) => html
          .replace(/<!--[^]*?-->/gu, "")
          .replace(/<html lang="[^"]*">/u, '<html lang="en">')
          .replace(/<title>[^<]*<\/title>/u, `<title>${CRAZYGAMES_TITLE}</title>`)
          .replace(/<meta name="description"[^>]*>/u, '<meta name="description" content="Aim and launch chess pieces to knock opponents off the board.">')
          .replace(/\s*<meta name="google-adsense-account"[^>]*>/u, "")
          .replace(/\s*<link rel="preload"[^>]*>/u, "")
          .replace(/<div class="boot-loading-card">[^]*?<div class="boot-loading-track"[^>]*><\/div>\s*<\/div>/u, `<div class="boot-loading-card"><h1>${CRAZYGAMES_TITLE}</h1><p>Aim and launch chess pieces to knock opponents off the board.</p><p id="boot-loading-phase">Loading…</p><div class="boot-loading-track" aria-hidden="true"></div></div>`)
          .replace(/\s*<script src="\.\/boot-language\.js"><\/script>/u, "")
          .replace('src="/src/web-entry.ts"', 'src="/src/crazygames-entry.ts"'),
      },
      writeBundle(options: { dir?: string }) {
        const output = resolve(PROJECT_ROOT, options.dir ?? "dist-crazygames");
        cpSync(resolve(PROJECT_ROOT, "public/assets"), resolve(output, "assets"), {
          recursive: true,
          filter: (path) => !/\.(?:md|gitkeep)$/iu.test(path),
        });
        writeFileSync(resolve(output, "privacy.html"),
          readFileSync(resolve(PROJECT_ROOT, "crazygames-licenses/privacy.html"), "utf8").replaceAll("Chess Alkkagi", CRAZYGAMES_TITLE));
        const notices = [
          ["Three.js", "node_modules/three/LICENSE"],
          ["Capacitor Core", "node_modules/@capacitor/core/LICENSE"],
          ["Capacitor App", "node_modules/@capacitor/app/LICENSE"],
          ["Capacitor Browser", "node_modules/@capacitor/browser/LICENSE"],
          ["meshoptimizer", "node_modules/meshoptimizer/LICENSE.md"],
          ["Rapier / rapier.js (Apache-2.0)", "crazygames-licenses/RAPIER-LICENSE"],
          ["Supabase JS (MIT)", "node_modules/@supabase/supabase-js/LICENSE"],
          ["Chess Set / Poly Haven (CC0)", "public/assets/chess-model-license.txt"],
        ].map(([name, path]) => `${name}\n${"=".repeat(name!.length)}\n${readFileSync(resolve(PROJECT_ROOT, path!), "utf8")}`);
        writeFileSync(resolve(output, "THIRD_PARTY_NOTICES.txt"),
          `Runtime library and chess model notices. Other project artwork retains its own provenance.\n\n${notices.join("\n\n")}`, "utf8");
      },
    }] : [])],
    ...(staging ? {
      server: { host: "127.0.0.1", port: 5204, strictPort: true },
      preview: { host: "127.0.0.1", port: 5204, strictPort: true },
    } : {}),
    base:
      command === "build" || isPreview === true
        ? GITHUB_PAGES_BASE
        : "/",
    define: {
      __CHESS_PHYSICS_REVISION__: JSON.stringify(physicsRevision),
      __BUILD_INFO__: JSON.stringify(buildInfo),
      __POKI_BUILD__: JSON.stringify(pokiBuild),
      __CRAZYGAMES_BUILD__: JSON.stringify(crazygamesBuild),
      __ITCH_BUILD__: JSON.stringify(itchBuild),
      ...portalEnv,
      __PORTABLE_BUILD__: JSON.stringify(portableBuild),
      __PORTABLE_ASSET_URLS__: JSON.stringify(portableAssetUrls),
      __NORMAL_ASSET_PATHS__: JSON.stringify(
        portableBuild ? {} : NORMAL_ASSET_PATHS,
      ),
    },
    build: {
      ...(pokiBuild ? { outDir: "dist-poki", copyPublicDir: false } : {}),
      ...(crazygamesBuild ? { outDir: "dist-crazygames", copyPublicDir: false, sourcemap: false } : {}),
      ...(itchBuild ? { outDir: "dist-itch", copyPublicDir: false, sourcemap: false } : {}),
      ...(staging ? { outDir: "dist-staging" } : {}),
      rollupOptions: {
        ...(portalBuild ? { treeshake: { manualPureFunctions: ["console.log", "console.info", "console.debug"] } } : {}),
        input: portableBuild || portalBuild ? "index.html" : ["index.html", "about.html", "guide.html", "tiers.html", "updates.html"],
        ...(portableBuild
          ? {
              output: {
                // 동적 import도 한 청크로 접어 후처리 뒤 외부 module 요청이 남지 않게 한다.
                codeSplitting: false,
              },
            }
          : {}),
      },
      ...(portableBuild
        ? {
            outDir: "dist-portable",
            copyPublicDir: false,
            cssCodeSplit: false,
            modulePreload: false,
            assetsInlineLimit: Number.MAX_SAFE_INTEGER,
          }
        : {}),
    },
  };
});
