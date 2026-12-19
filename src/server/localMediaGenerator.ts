import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { validateMediaBytes } from '../engine/creativeEngine';
import { GeneratedMediaItem } from '../engine/types';
import { generateNativeAiImageDetailed } from './geminiService';

const execFileAsync = promisify(execFile);

export type VisualSceneTheme =
  | 'space_cosmos'
  | 'sunset_mountain'
  | 'cyberpunk_city'
  | 'ocean_water'
  | 'forest_flora'
  | 'ai_neural'
  | 'architecture_monument'
  | 'creature_portrait'
  | 'fire_energy'
  | 'abstract_aurora';

export interface MediaGenerationIntent {
  wantsImage: boolean;
  wantsVideo: boolean;
  isGenerationRequest: boolean;
  requestedAspectRatio: '16:9' | '9:16' | '1:1' | '4:3' | '3:4';
  requestedDurationSec: number;
}

export interface PaletteSpec {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  accent: string;
  accentSecondary: string;
  glow: string;
  silhouetteFar: string;
  silhouetteNear: string;
}

export function detectMediaGenerationIntent(query: string): MediaGenerationIntent {
  const clean = query.trim();
  const hasImageNoun =
    /\b(image|images|picture|pictures|photo|photos|pic|pics|artwork|poster|wallpaper|diagram|flowchart|infographic|blueprint|mindmap|illustration|logo|banner|portrait|painting|sketch|tasveer|chitra)\b|(?:तस्वीर|चित्र|फोटो|इमेज)/iu.test(
      clean
    );
  const hasVideoNoun =
    /\b(video|videos|clip|clips|animation|animated|movie|reel|shorts|timelapse|motion)\b|(?:वीडियो|क्लिप|एनिमेशन)/iu.test(
      clean
    );

  const hasGenerationVerb =
    /\b(generate|genrate|create|creat|make|draw|paint|sketch|render|illustrate|design|animate|produce|synthesize|banao|banaye|bana do|bana ke do|banana|banani|tayar karo|taiyar karo|khud se bana)\b|(?:बनाओ|बनाइए|बना दें|बनाना|तैयार करो|बनाकर दो)/iu.test(
      clean
    );

  // Exclude pure search/URL-lookup queries when no generation verb is present
  const pureSearchOnly =
    !hasGenerationVerb &&
    /\b(url|urls|link|links|search|find|dikhao|show me|youtube|download link|where to find)\b/i.test(clean);

  const wantsImage = !pureSearchOnly && hasImageNoun && hasGenerationVerb;
  const wantsVideo = !pureSearchOnly && hasVideoNoun && hasGenerationVerb;

  let requestedAspectRatio: MediaGenerationIntent['requestedAspectRatio'] = '16:9';
  if (/\b(9:16|vertical|portrait|reel|shorts|mobile wallpaper)\b/i.test(clean)) {
    requestedAspectRatio = '9:16';
  } else if (/\b(1:1|square|avatar|icon|logo)\b/i.test(clean)) {
    requestedAspectRatio = '1:1';
  } else if (/\b(4:3)\b/i.test(clean)) {
    requestedAspectRatio = '4:3';
  } else if (/\b(3:4)\b/i.test(clean)) {
    requestedAspectRatio = '3:4';
  }

  let requestedDurationSec = 4;
  const durMatch = /\b(\d{1,2})\s*(?:sec|secs|second|seconds|s)\b/i.exec(clean);
  if (durMatch?.[1]) {
    const parsed = Number.parseInt(durMatch[1], 10);
    if (Number.isFinite(parsed)) {
      requestedDurationSec = Math.min(10, Math.max(3, parsed));
    }
  }

  return {
    wantsImage,
    wantsVideo,
    isGenerationRequest: wantsImage || wantsVideo,
    requestedAspectRatio,
    requestedDurationSec,
  };
}

export function resolveDimensionsForAspectRatio(
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:3' | '3:4',
  kind: 'image' | 'video'
): { width: number; height: number } {
  if (kind === 'video') {
    switch (aspectRatio) {
      case '9:16':
        return { width: 720, height: 1280 };
      case '1:1':
        return { width: 720, height: 720 };
      case '4:3':
        return { width: 960, height: 720 };
      case '3:4':
        return { width: 720, height: 960 };
      case '16:9':
      default:
        return { width: 1280, height: 720 };
    }
  }
  switch (aspectRatio) {
    case '9:16':
      return { width: 768, height: 1344 };
    case '1:1':
      return { width: 1024, height: 1024 };
    case '4:3':
      return { width: 1152, height: 864 };
    case '3:4':
      return { width: 864, height: 1152 };
    case '16:9':
    default:
      return { width: 1280, height: 720 };
  }
}

export function classifyVisualScene(prompt: string): VisualSceneTheme {
  const lower = prompt.toLowerCase();
  if (/\b(space|solar system|planet|planets|galaxy|nebula|moon|sun|stars|cosmos|astronaut|mars|saturn|brahmand|chaand|suraj)\b/i.test(lower)) {
    return 'space_cosmos';
  }
  if (/\b(cyberpunk|futuristic|neon|skyline|city|metropolis|sci-fi|scifi|night street|tokyo|blade|robot|flying car|shahar)\b/i.test(lower)) {
    return 'cyberpunk_city';
  }
  if (/\b(sunset|sunrise|mountain|mountains|hill|hills|valley|himalaya|peak|snow peak|pahad|suryast|dawn|dusk|landscape)\b/i.test(lower)) {
    return 'sunset_mountain';
  }
  if (/\b(ocean|sea|beach|wave|waves|underwater|waterfall|river|lake|samudra|nadi|ship|boat)\b/i.test(lower)) {
    return 'ocean_water';
  }
  if (/\b(forest|tree|trees|jungle|garden|flower|flowers|rose|lotus|leaf|leaves|plant|photosynthesis|nature|green|van|jungle|phool)\b/i.test(lower)) {
    return 'forest_flora';
  }
  if (/\b(ai|brain|neural|quantum|circuit|matrix|hologram|data|network|omegax|technology|tech|digital)\b/i.test(lower)) {
    return 'ai_neural';
  }
  if (/\b(taj mahal|temple|fort|palace|castle|bridge|pyramid|monument|house|building|mandir|qila)\b/i.test(lower)) {
    return 'architecture_monument';
  }
  if (/\b(fire|volcano|lightning|storm|thunder|aurora|energy|flame|lava|phoenix|aag)\b/i.test(lower)) {
    return 'fire_energy';
  }
  if (/\b(cat|dog|lion|tiger|dragon|bird|eagle|horse|butterfly|wolf|animal|billi|sher|mor)\b/i.test(lower)) {
    return 'creature_portrait';
  }
  return 'abstract_aurora';
}

function hashPromptSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRng(seed: number): () => number {
  let a = seed || 123456789;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function selectPalette(theme: VisualSceneTheme, prompt: string): PaletteSpec {
  const baseMap: Record<VisualSceneTheme, PaletteSpec> = {
    space_cosmos: {
      skyTop: '#030712',
      skyMid: '#0F172A',
      skyBottom: '#1E1B4B',
      accent: '#FBBF24',
      accentSecondary: '#38BDF8',
      glow: '#F59E0B',
      silhouetteFar: '#1E293B',
      silhouetteNear: '#0B1120',
    },
    sunset_mountain: {
      skyTop: '#1E1B4B',
      skyMid: '#9D174D',
      skyBottom: '#F97316',
      accent: '#FDE047',
      accentSecondary: '#FB7185',
      glow: '#FDBA74',
      silhouetteFar: '#4C1D95',
      silhouetteNear: '#1E102F',
    },
    cyberpunk_city: {
      skyTop: '#090418',
      skyMid: '#1E0B36',
      skyBottom: '#3B0764',
      accent: '#22D3EE',
      accentSecondary: '#F472B6',
      glow: '#E879F9',
      silhouetteFar: '#18102E',
      silhouetteNear: '#090612',
    },
    ocean_water: {
      skyTop: '#082F49',
      skyMid: '#0369A1',
      skyBottom: '#38BDF8',
      accent: '#BAE6FD',
      accentSecondary: '#FDE68A',
      glow: '#7DD3FC',
      silhouetteFar: '#0C4A6E',
      silhouetteNear: '#042336',
    },
    forest_flora: {
      skyTop: '#052E16',
      skyMid: '#14532D',
      skyBottom: '#4ADE80',
      accent: '#BBF7D0',
      accentSecondary: '#FACC15',
      glow: '#86EFAC',
      silhouetteFar: '#166534',
      silhouetteNear: '#052010',
    },
    ai_neural: {
      skyTop: '#020617',
      skyMid: '#0F172A',
      skyBottom: '#172554',
      accent: '#38BDF8',
      accentSecondary: '#A78BFA',
      glow: '#60A5FA',
      silhouetteFar: '#1E293B',
      silhouetteNear: '#090D16',
    },
    architecture_monument: {
      skyTop: '#172554',
      skyMid: '#3730A3',
      skyBottom: '#F59E0B',
      accent: '#FEF3C7',
      accentSecondary: '#FBBF24',
      glow: '#FDE68A',
      silhouetteFar: '#312E81',
      silhouetteNear: '#1E1B4B',
    },
    creature_portrait: {
      skyTop: '#18181B',
      skyMid: '#3F2E21',
      skyBottom: '#92400E',
      accent: '#FBBF24',
      accentSecondary: '#FB7185',
      glow: '#F59E0B',
      silhouetteFar: '#27272A',
      silhouetteNear: '#09090B',
    },
    fire_energy: {
      skyTop: '#09090B',
      skyMid: '#450A0A',
      skyBottom: '#DC2626',
      accent: '#FACC15',
      accentSecondary: '#FB923C',
      glow: '#EF4444',
      silhouetteFar: '#2A0A0A',
      silhouetteNear: '#120404',
    },
    abstract_aurora: {
      skyTop: '#040814',
      skyMid: '#0F172A',
      skyBottom: '#134E4A',
      accent: '#34D399',
      accentSecondary: '#60A5FA',
      glow: '#2DD4BF',
      silhouetteFar: '#115E59',
      silhouetteNear: '#042F2E',
    },
  };

  const p = { ...baseMap[theme] };
  const lower = prompt.toLowerCase();
  if (/\b(red|crimson|lal|laal)\b/i.test(lower)) {
    p.accent = '#F87171';
    p.glow = '#EF4444';
  } else if (/\b(emerald|green|hara)\b/i.test(lower)) {
    p.accent = '#34D399';
    p.glow = '#10B981';
  } else if (/\b(gold|golden|sunehra)\b/i.test(lower)) {
    p.accent = '#FDE047';
    p.glow = '#F59E0B';
  } else if (/\b(pink|magenta|gulabi)\b/i.test(lower)) {
    p.accent = '#F472B6';
    p.glow = '#EC4899';
  }
  return p;
}

export function buildLocalSceneSvg(params: {
  prompt: string;
  width: number;
  height: number;
  theme?: VisualSceneTheme;
}): { backgroundSvg: string; foregroundMotionSvg: string; theme: VisualSceneTheme } {
  const theme = params.theme ?? classifyVisualScene(params.prompt);
  const w = params.width;
  const h = params.height;
  const palette = selectPalette(theme, params.prompt);
  const rand = createSeededRng(hashPromptSeed(params.prompt));

  const layers: string[] = [];
  const fgLayers: string[] = [];

  // Atmospheric backdrop gradient
  layers.push(`
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0.15" y2="1">
        <stop offset="0%" stop-color="${palette.skyTop}"/>
        <stop offset="55%" stop-color="${palette.skyMid}"/>
        <stop offset="100%" stop-color="${palette.skyBottom}"/>
      </linearGradient>
      <radialGradient id="mainGlow" cx="50%" cy="42%" r="45%">
        <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.72"/>
        <stop offset="45%" stop-color="${palette.glow}" stop-opacity="0.25"/>
        <stop offset="100%" stop-color="${palette.skyTop}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="floorFade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${palette.silhouetteNear}" stop-opacity="0"/>
        <stop offset="100%" stop-color="#020617" stop-opacity="0.78"/>
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <circle cx="${Math.round(w * (0.35 + rand() * 0.3))}" cy="${Math.round(h * 0.4)}" r="${Math.round(Math.min(w, h) * 0.55)}" fill="url(#mainGlow)"/>
  `);

  // Ambient starfield / floating motes
  const starCount = theme === 'space_cosmos' || theme === 'cyberpunk_city' || theme === 'abstract_aurora' ? 95 : 40;
  for (let i = 0; i < starCount; i += 1) {
    const sx = Math.round(rand() * w);
    const sy = Math.round(rand() * h * 0.72);
    const sr = (0.7 + rand() * 2.1).toFixed(1);
    const op = (0.25 + rand() * 0.7).toFixed(2);
    layers.push(`<circle cx="${sx}" cy="${sy}" r="${sr}" fill="#FFFFFF" fill-opacity="${op}"/>`);
  }

  // Theme-specific focal geometry
  if (theme === 'space_cosmos') {
    const sunX = Math.round(w * 0.28);
    const sunY = Math.round(h * 0.46);
    const sunR = Math.round(Math.min(w, h) * 0.14);
    layers.push(`<circle cx="${sunX}" cy="${sunY}" r="${Math.round(sunR * 2.1)}" fill="${palette.glow}" fill-opacity="0.22"/>`);
    layers.push(`<circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${palette.accent}"/>`);

    const orbitRadii = [0.22, 0.34, 0.48, 0.63];
    const planetColors = ['#94A3B8', '#38BDF8', '#F97316', '#A78BFA'];
    orbitRadii.forEach((ratio, idx) => {
      const rx = Math.round(w * ratio);
      const ry = Math.round(h * ratio * 0.32);
      layers.push(
        `<ellipse cx="${sunX}" cy="${sunY}" rx="${rx}" ry="${ry}" fill="none" stroke="${palette.accentSecondary}" stroke-opacity="0.28" stroke-width="1.6"/>`
      );
      const angle = rand() * Math.PI * 1.4 - 0.5;
      const px = Math.round(sunX + rx * Math.cos(angle));
      const py = Math.round(sunY + ry * Math.sin(angle));
      const pr = Math.round(Math.min(w, h) * (0.022 + (idx % 3) * 0.014));
      if (idx === 3) {
        layers.push(
          `<ellipse cx="${px}" cy="${py}" rx="${Math.round(pr * 2.1)}" ry="${Math.round(pr * 0.55)}" fill="none" stroke="#FDE68A" stroke-opacity="0.65" stroke-width="3"/>`
        );
      }
      layers.push(`<circle cx="${px}" cy="${py}" r="${pr}" fill="${planetColors[idx]}"/>`);
    });
  } else if (theme === 'sunset_mountain' || theme === 'architecture_monument') {
    const sunX = Math.round(w * (0.42 + rand() * 0.16));
    const sunY = Math.round(h * 0.44);
    const sunR = Math.round(Math.min(w, h) * 0.13);
    layers.push(`<circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${palette.accent}" fill-opacity="0.92"/>`);

    // 3 mountain ridge layers
    [0.54, 0.65, 0.78].forEach((baseRatio, ridgeIdx) => {
      const baseY = Math.round(h * baseRatio);
      const pts: string[] = [`0,${h}`, `0,${baseY}`];
      const segments = 9;
      for (let s = 1; s < segments; s += 1) {
        const px = Math.round((w / segments) * s);
        const peak = Math.round(baseY - (0.06 + rand() * 0.14) * h * (1 - ridgeIdx * 0.22));
        pts.push(`${px},${peak}`);
      }
      pts.push(`${w},${baseY}`, `${w},${h}`);
      const fill = ridgeIdx === 0 ? palette.silhouetteFar : ridgeIdx === 1 ? palette.skyMid : palette.silhouetteNear;
      const op = ridgeIdx === 1 ? '0.88' : '0.96';
      layers.push(`<polygon points="${pts.join(' ')}" fill="${fill}" fill-opacity="${op}"/>`);
    });

    if (theme === 'architecture_monument') {
      const cx = Math.round(w * 0.5);
      const base = Math.round(h * 0.78);
      const mw = Math.round(w * 0.26);
      const mh = Math.round(h * 0.28);
      layers.push(`<rect x="${cx - mw / 2}" y="${base - mh * 0.55}" width="${mw}" height="${mh * 0.55}" rx="8" fill="#F8FAFC" fill-opacity="0.88"/>`);
      layers.push(`<circle cx="${cx}" cy="${base - mh * 0.65}" r="${Math.round(mw * 0.22)}" fill="#F8FAFC" fill-opacity="0.92"/>`);
      layers.push(`<rect x="${cx - mw * 0.62}" y="${base - mh * 0.75}" width="${Math.round(mw * 0.08)}" height="${mh * 0.75}" fill="#E2E8F0" fill-opacity="0.85"/>`);
      layers.push(`<rect x="${cx + mw * 0.54}" y="${base - mh * 0.75}" width="${Math.round(mw * 0.08)}" height="${mh * 0.75}" fill="#E2E8F0" fill-opacity="0.85"/>`);
      layers.push(`<rect x="0" y="${base}" width="${w}" height="${h - base}" fill="#0F172A" fill-opacity="0.85"/>`);
      layers.push(`<rect x="${cx - mw * 0.16}" y="${base}" width="${mw * 0.32}" height="${h - base}" fill="${palette.accent}" fill-opacity="0.22"/>`);
    }
  } else if (theme === 'cyberpunk_city') {
    const horizonY = Math.round(h * 0.68);
    // Perspective neon grid on ground
    layers.push(`<rect x="0" y="${horizonY}" width="${w}" height="${h - horizonY}" fill="#05020A"/>`);
    for (let g = 1; g <= 7; g += 1) {
      const gy = Math.round(horizonY + ((h - horizonY) * (g * g)) / 49);
      layers.push(`<line x1="0" y1="${gy}" x2="${w}" y2="${gy}" stroke="${palette.accent}" stroke-opacity="0.32" stroke-width="1.5"/>`);
    }
    for (let r = -6; r <= 6; r += 1) {
      const bx = Math.round(w / 2 + r * (w * 0.14));
      layers.push(`<line x1="${Math.round(w / 2 + r * 20)}" y1="${horizonY}" x2="${bx}" y2="${h}" stroke="${palette.accentSecondary}" stroke-opacity="0.28" stroke-width="1.4"/>`);
    }
    // Neon skyscrapers
    const bCount = 16;
    const bwBase = Math.ceil(w / bCount);
    for (let b = 0; b < bCount; b += 1) {
      const bx = b * bwBase;
      const bw = Math.round(bwBase * (0.78 + rand() * 0.35));
      const bh = Math.round(h * (0.16 + rand() * 0.4));
      const by = horizonY - bh;
      const neonCol = b % 2 === 0 ? palette.accent : palette.accentSecondary;
      layers.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="${palette.silhouetteNear}" stroke="${neonCol}" stroke-opacity="0.45" stroke-width="1.5"/>`);
      // Window lights
      for (let wy = by + 14; wy < horizonY - 12; wy += 18) {
        if (rand() > 0.35) {
          layers.push(`<rect x="${bx + 8}" y="${wy}" width="${Math.max(8, bw - 16)}" height="4" fill="${neonCol}" fill-opacity="${(0.25 + rand() * 0.55).toFixed(2)}"/>`);
        }
      }
    }
  } else if (theme === 'ocean_water') {
    const sunX = Math.round(w * 0.5);
    const sunY = Math.round(h * 0.38);
    layers.push(`<circle cx="${sunX}" cy="${sunY}" r="${Math.round(Math.min(w, h) * 0.11)}" fill="${palette.accentSecondary}" fill-opacity="0.88"/>`);
    [0.52, 0.62, 0.72, 0.84].forEach((yRatio, wIdx) => {
      const y = Math.round(h * yRatio);
      const amp = 14 + wIdx * 5;
      let d = `M 0 ${y}`;
      for (let x = 0; x <= w; x += Math.round(w / 6)) {
        const cy = y + (x % 2 === 0 ? -amp : amp);
        d += ` Q ${x + Math.round(w / 12)} ${cy}, ${x + Math.round(w / 6)} ${y}`;
      }
      d += ` L ${w} ${h} L 0 ${h} Z`;
      const fill = wIdx % 2 === 0 ? '#0369A1' : palette.silhouetteNear;
      layers.push(`<path d="${d}" fill="${fill}" fill-opacity="0.85" stroke="${palette.accent}" stroke-opacity="0.35" stroke-width="2"/>`);
    });
  } else if (theme === 'forest_flora') {
    // Sunbeams & layered tree canopies + flower bloom focal point
    for (let ray = 0; ray < 5; ray += 1) {
      const x1 = Math.round(w * (0.2 + ray * 0.14));
      layers.push(`<polygon points="${x1},0 ${x1 + 90},0 ${x1 + 260},${h} ${x1 + 80},${h}" fill="${palette.accent}" fill-opacity="0.06"/>`);
    }
    const groundY = Math.round(h * 0.76);
    for (let t = 0; t < 12; t += 1) {
      const tx = Math.round((w / 11) * t + (rand() - 0.5) * 40);
      const tr = Math.round(Math.min(w, h) * (0.09 + rand() * 0.08));
      const ty = Math.round(groundY - tr * 0.8 - rand() * 90);
      layers.push(`<rect x="${tx - 8}" y="${ty}" width="16" height="${h - ty}" fill="${palette.silhouetteNear}" fill-opacity="0.9"/>`);
      layers.push(`<circle cx="${tx}" cy="${ty}" r="${tr}" fill="${t % 2 === 0 ? palette.silhouetteFar : palette.skyMid}" fill-opacity="0.92"/>`);
    }
    // Central glowing botanical petals / lotus
    const fx = Math.round(w * 0.5);
    const fy = Math.round(h * 0.54);
    for (let p = 0; p < 8; p += 1) {
      const ang = (p * 45);
      layers.push(`<ellipse cx="${fx}" cy="${fy - 36}" rx="22" ry="52" fill="${palette.accentSecondary}" fill-opacity="0.72" transform="rotate(${ang} ${fx} ${fy})"/>`);
    }
    layers.push(`<circle cx="${fx}" cy="${fy}" r="22" fill="${palette.accent}"/>`);
  } else if (theme === 'creature_portrait') {
    const cx = Math.round(w * 0.5);
    const cy = Math.round(h * 0.48);
    const headR = Math.round(Math.min(w, h) * 0.16);
    // Warm golden-hour savannah / backdrop silhouette
    layers.push(`<rect x="0" y="${Math.round(h * 0.72)}" width="${w}" height="${Math.round(h * 0.28)}" fill="${palette.silhouetteFar}" fill-opacity="0.72"/>`);
    layers.push(`<circle cx="${cx}" cy="${cy}" r="${Math.round(headR * 1.9)}" fill="${palette.glow}" fill-opacity="0.22"/>`);
    // Stylized emblem portrait (ears, head, snout, expressive eyes)
    layers.push(`<circle cx="${cx - Math.round(headR * 0.72)}" cy="${cy - Math.round(headR * 0.72)}" r="${Math.round(headR * 0.36)}" fill="${palette.accentSecondary}" fill-opacity="0.9"/>`);
    layers.push(`<circle cx="${cx + Math.round(headR * 0.72)}" cy="${cy - Math.round(headR * 0.72)}" r="${Math.round(headR * 0.36)}" fill="${palette.accentSecondary}" fill-opacity="0.9"/>`);
    layers.push(`<circle cx="${cx}" cy="${cy}" r="${headR}" fill="${palette.accent}" fill-opacity="0.94"/>`);
    layers.push(`<ellipse cx="${cx}" cy="${cy + Math.round(headR * 0.26)}" rx="${Math.round(headR * 0.48)}" ry="${Math.round(headR * 0.36)}" fill="#FFFBEB" fill-opacity="0.9"/>`);
    layers.push(`<circle cx="${cx - Math.round(headR * 0.34)}" cy="${cy - Math.round(headR * 0.18)}" r="${Math.round(headR * 0.1)}" fill="#0F172A"/>`);
    layers.push(`<circle cx="${cx + Math.round(headR * 0.34)}" cy="${cy - Math.round(headR * 0.18)}" r="${Math.round(headR * 0.1)}" fill="#0F172A"/>`);
    layers.push(`<polygon points="${cx - 12},${cy + 8} ${cx + 12},${cy + 8} ${cx},${cy + 24}" fill="#7C2D12"/>`);
  } else if (theme === 'ai_neural' || theme === 'abstract_aurora' || theme === 'fire_energy') {
    const cx = Math.round(w * 0.5);
    const cy = Math.round(h * 0.46);
    const nodes: Array<{ x: number; y: number }> = [];
    for (let n = 0; n < 24; n += 1) {
      const ang = rand() * Math.PI * 2;
      const dist = (0.12 + rand() * 0.36) * Math.min(w, h);
      nodes.push({
        x: Math.round(cx + Math.cos(ang) * dist * 1.4),
        y: Math.round(cy + Math.sin(ang) * dist * 0.9),
      });
    }
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
        if (d < Math.min(w, h) * 0.32) {
          layers.push(`<line x1="${nodes[i].x}" y1="${nodes[i].y}" x2="${nodes[j].x}" y2="${nodes[j].y}" stroke="${palette.accent}" stroke-opacity="0.28" stroke-width="1.4"/>`);
        }
      }
    }
    // Flowing aurora / energy wave ribbons
    for (let r = 0; r < 3; r += 1) {
      const ry = Math.round(h * (0.34 + r * 0.14));
      const c1 = Math.round(h * (0.12 + rand() * 0.3));
      const c2 = Math.round(h * (0.52 + rand() * 0.25));
      layers.push(
        `<path d="M 0 ${ry} C ${Math.round(w * 0.33)} ${c1}, ${Math.round(w * 0.66)} ${c2}, ${w} ${ry}" fill="none" stroke="${r % 2 === 0 ? palette.accent : palette.accentSecondary}" stroke-opacity="0.45" stroke-width="${12 - r * 3}"/>`
      );
    }
    for (const nd of nodes) {
      layers.push(`<circle cx="${nd.x}" cy="${nd.y}" r="${Math.round(4 + rand() * 6)}" fill="${palette.accentSecondary}" fill-opacity="0.85"/>`);
    }
    const coreR = Math.round(Math.min(w, h) * 0.11);
    layers.push(`<circle cx="${cx}" cy="${cy}" r="${Math.round(coreR * 1.6)}" fill="none" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="2.5"/>`);
    layers.push(`<circle cx="${cx}" cy="${cy}" r="${coreR}" fill="${palette.accent}" fill-opacity="0.88"/>`);
  }

  // Subtle depth shadow
  layers.push(`<rect x="0" y="${Math.round(h * 0.72)}" width="${w}" height="${Math.round(h * 0.28)}" fill="url(#floorFade)"/>`);

  // Clean minimal prompt caption only when explicitly requested as a poster/diagram/banner
  if (/\b(poster|banner|diagram|infographic|title|text|card|slide)\b/i.test(params.prompt)) {
    const cleanLabel = escapeXml(params.prompt.trim().slice(0, 56));
    layers.push(
      `<text x="48" y="${h - 44}" fill="#F8FAFC" fill-opacity="0.92" font-family="DejaVu Sans, sans-serif" font-size="28" font-weight="bold">${cleanLabel}</text>`
    );
  }

  // Transparent foreground motion layer for parallax animation in videos
  for (let m = 0; m < 18; m += 1) {
    const mx = Math.round(rand() * w);
    const my = Math.round(rand() * h);
    const mr = Math.round(2 + rand() * 7);
    const mCol = m % 2 === 0 ? palette.accent : '#FFFFFF';
    fgLayers.push(`<circle cx="${mx}" cy="${my}" r="${mr}" fill="${mCol}" fill-opacity="${(0.18 + rand() * 0.45).toFixed(2)}"/>`);
  }
  // Light streak / floating orb on foreground layer
  const orbX = Math.round(w * 0.65);
  const orbY = Math.round(h * 0.35);
  fgLayers.push(`<circle cx="${orbX}" cy="${orbY}" r="${Math.round(Math.min(w, h) * 0.045)}" fill="${palette.accent}" fill-opacity="0.32"/>`);
  fgLayers.push(`<circle cx="${orbX}" cy="${orbY}" r="${Math.round(Math.min(w, h) * 0.015)}" fill="#FFFFFF" fill-opacity="0.65"/>`);

  const backgroundSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${layers.join('')}</svg>`;
  const foregroundMotionSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${fgLayers.join('')}</svg>`;

  return { backgroundSvg, foregroundMotionSvg, theme };
}

function decodeBase64ImageBuffer(base64Input: string): Buffer | null {
  try {
    const clean = base64Input.includes(',') ? base64Input.split(',')[1] : base64Input;
    const buf = Buffer.from(clean, 'base64');
    return buf.length >= 16 ? buf : null;
  } catch {
    return null;
  }
}

export async function generateLocalPngBuffer(params: {
  prompt: string;
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  referenceImageBase64?: string;
}): Promise<{ buffer: Buffer; width: number; height: number; theme: VisualSceneTheme }> {
  const ratio = params.aspectRatio ?? '16:9';
  const { width, height } = resolveDimensionsForAspectRatio(ratio, 'image');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omegax-img-'));
  const svgPath = path.join(tmpDir, 'scene.svg');
  const refPath = path.join(tmpDir, 'ref.bin');
  const outPath = path.join(tmpDir, 'out.png');

  try {
    const { backgroundSvg, theme } = buildLocalSceneSvg({
      prompt: params.prompt,
      width,
      height,
    });

    const refBuf = params.referenceImageBase64 ? decodeBase64ImageBuffer(params.referenceImageBase64) : null;
    if (refBuf) {
      fs.writeFileSync(refPath, refBuf);
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          refPath,
          '-vf',
          `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},eq=contrast=1.06:saturation=1.12`,
          '-frames:v',
          '1',
          outPath,
        ],
        { timeout: 15000 }
      );
    } else {
      fs.writeFileSync(svgPath, backgroundSvg, 'utf8');
      await execFileAsync('ffmpeg', ['-y', '-i', svgPath, '-frames:v', '1', outPath], {
        timeout: 15000,
      });
    }

    const buffer = fs.readFileSync(outPath);
    const check = validateMediaBytes(buffer, 'image');
    if (!check.valid) {
      throw new Error(check.error || 'Local PNG generation failed validation.');
    }
    return { buffer, width, height, theme };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function generateLocalMp4Buffer(params: {
  prompt: string;
  aspectRatio?: '16:9' | '9:16' | '1:1' | '4:3' | '3:4';
  durationSec?: number;
  referenceImageBase64?: string;
}): Promise<{ buffer: Buffer; width: number; height: number; durationSec: number; theme: VisualSceneTheme }> {
  const ratio = params.aspectRatio ?? '16:9';
  const durationSec = Math.min(10, Math.max(3, Math.round(params.durationSec ?? 4)));
  const fps = 24;
  const totalFrames = durationSec * fps;
  const { width, height } = resolveDimensionsForAspectRatio(ratio, 'video');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omegax-vid-'));
  const bgSvgPath = path.join(tmpDir, 'bg.svg');
  const fgSvgPath = path.join(tmpDir, 'fg.svg');
  const refPath = path.join(tmpDir, 'ref.bin');
  const bgPngPath = path.join(tmpDir, 'bg.png');
  const fgPngPath = path.join(tmpDir, 'fg.png');
  const outMp4Path = path.join(tmpDir, 'out.mp4');

  try {
    const { backgroundSvg, foregroundMotionSvg, theme } = buildLocalSceneSvg({
      prompt: params.prompt,
      width,
      height,
    });

    const refBuf = params.referenceImageBase64 ? decodeBase64ImageBuffer(params.referenceImageBase64) : null;
    if (refBuf) {
      fs.writeFileSync(refPath, refBuf);
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          refPath,
          '-vf',
          `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`,
          '-frames:v',
          '1',
          bgPngPath,
        ],
        { timeout: 15000 }
      );
    } else {
      fs.writeFileSync(bgSvgPath, backgroundSvg, 'utf8');
      await execFileAsync('ffmpeg', ['-y', '-i', bgSvgPath, '-frames:v', '1', bgPngPath], {
        timeout: 15000,
      });
    }

    fs.writeFileSync(fgSvgPath, foregroundMotionSvg, 'utf8');
    await execFileAsync('ffmpeg', ['-y', '-i', fgSvgPath, '-frames:v', '1', fgPngPath], {
      timeout: 15000,
    });

    const fadeOutStart = Math.max(0.5, durationSec - 0.5).toFixed(2);
    const filterComplex = [
      `[0:v]zoompan=z='min(zoom+0.0016,1.22)':d=${totalFrames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${width}x${height}:fps=${fps}[bg]`,
      `[1:v]format=rgba[fg]`,
      `[bg][fg]overlay=x='sin(t*1.1)*24':y='cos(t*0.9)*14':shortest=1,fade=t=out:st=${fadeOutStart}:d=0.4,format=yuv420p[vout]`,
      `[2:a]volume=0.06,afade=t=in:st=0:d=0.5,afade=t=out:st=${fadeOutStart}:d=0.5[aout]`,
    ].join(';');

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-loop',
        '1',
        '-t',
        String(durationSec),
        '-i',
        bgPngPath,
        '-loop',
        '1',
        '-t',
        String(durationSec),
        '-i',
        fgPngPath,
        '-f',
        'lavfi',
        '-t',
        String(durationSec),
        '-i',
        `sine=f=220:sample_rate=44100:duration=${durationSec}`,
        '-filter_complex',
        filterComplex,
        '-map',
        '[vout]',
        '-map',
        '[aout]',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-movflags',
        '+faststart',
        '-t',
        String(durationSec),
        outMp4Path,
      ],
      { timeout: 30000 }
    );

    const buffer = fs.readFileSync(outMp4Path);
    const check = validateMediaBytes(buffer, 'video');
    if (!check.valid) {
      throw new Error(check.error || 'Local MP4 generation failed validation.');
    }
    return { buffer, width, height, durationSec, theme };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function generateMediaAssetsForChat(params: {
  prompt: string;
  intent: MediaGenerationIntent;
  workspaceRoot: string;
  referenceImageBase64?: string;
  publicOrigin?: string;
}): Promise<GeneratedMediaItem[]> {
  const generatedDir = path.resolve(params.workspaceRoot, '.omegax-workspace/generated');
  if (!fs.existsSync(generatedDir)) {
    fs.mkdirSync(generatedDir, { recursive: true });
  }

  const originPrefix = params.publicOrigin ? params.publicOrigin.replace(/\/+$/, '') : '';
  const buildCreateUrl = (promptText: string, aspect: string) =>
    `${originPrefix}/api/media/create?prompt=${encodeURIComponent(promptText)}&aspect=${encodeURIComponent(aspect)}`;

  const items: GeneratedMediaItem[] = [];
  const tasks: Promise<void>[] = [];

  if (params.intent.wantsImage) {
    tasks.push(
      (async () => {
        let buffer: Buffer | null = null;
        let width = 1024;
        let height = 1024;
        let mimeType = 'image/png';
        let ext = 'png';
        let generator = 'OMEGAX High-Fidelity Local Image Studio (No API Key)';

        // 1. Try Native AI Image Generation with Gemini Flash Image / Nano Banana if Paid Key is active
        try {
          const aiDetailed = await generateNativeAiImageDetailed({
            prompt: params.prompt,
            aspectRatio: params.intent.requestedAspectRatio,
            referenceImageBase64: params.referenceImageBase64,
          });
          if (aiDetailed.image?.base64Data) {
            buffer = Buffer.from(aiDetailed.image.base64Data, 'base64');
            const dims = resolveDimensionsForAspectRatio(params.intent.requestedAspectRatio, 'image');
            width = dims.width;
            height = dims.height;
            mimeType = aiDetailed.image.mimeType || 'image/png';
            ext = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
            generator = aiDetailed.image.generator;
          } else if (aiDetailed.requiresPaidKey) {
            generator = 'OMEGAX Local Vector-PNG Studio (Gemini AI Image requires Paid API Key tier)';
          }
        } catch {
          // Gracefully fallback to local engine
        }

        // 2. Fallback to Local High-Fidelity Vector Rasterizer
        if (!buffer) {
          const res = await generateLocalPngBuffer({
            prompt: params.prompt,
            aspectRatio: params.intent.requestedAspectRatio,
            referenceImageBase64: params.referenceImageBase64,
          });
          buffer = res.buffer;
          width = res.width;
          height = res.height;
        }

        const id = `gen-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const fileName = `${id}.${ext}`;
        const relativeUrl = `/api/media/generated/${fileName}`;
        fs.writeFileSync(path.join(generatedDir, fileName), buffer);
        items.push({
          id,
          kind: 'image',
          prompt: params.prompt,
          title: params.prompt.slice(0, 72),
          url: relativeUrl,
          absoluteUrl: originPrefix ? `${originPrefix}${relativeUrl}` : relativeUrl,
          createUrl: buildCreateUrl(params.prompt, params.intent.requestedAspectRatio),
          mimeType,
          width,
          height,
          sizeBytes: buffer.length,
          generator,
        });
      })()
    );
  }

  if (params.intent.wantsVideo) {
    tasks.push(
      (async () => {
        const res = await generateLocalMp4Buffer({
          prompt: params.prompt,
          aspectRatio: params.intent.requestedAspectRatio,
          durationSec: params.intent.requestedDurationSec,
          referenceImageBase64: params.referenceImageBase64,
        });
        const id = `gen-vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const fileName = `${id}.mp4`;
        const relativeUrl = `/api/media/generated/${fileName}`;
        fs.writeFileSync(path.join(generatedDir, fileName), res.buffer);
        items.push({
          id,
          kind: 'video',
          prompt: params.prompt,
          title: params.prompt.slice(0, 72),
          url: relativeUrl,
          absoluteUrl: originPrefix ? `${originPrefix}${relativeUrl}` : relativeUrl,
          mimeType: 'video/mp4',
          width: res.width,
          height: res.height,
          durationSec: res.durationSec,
          sizeBytes: res.buffer.length,
          generator: 'OMEGAX Local Video Studio (FFmpeg H.264, No API Key)',
        });
      })()
    );
  }

  await Promise.all(tasks);
  return items;
}
