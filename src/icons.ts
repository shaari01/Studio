// Hand-built 3D SVG icon set. Light from the top-left, cylindrical gradients,
// specular highlights; the soft cast shadow is added by CSS (drop-shadow).
import { RGB, shade, rgbStr } from './util';
import { STUDIO } from './config';

/** Studio uses the artist's own painted icons (public-studio/ui). */
export const pic = (name: string) => `<img class="pic" src="ui/${name}.webp" alt="" draggable="false">`;
/** A painted icon whose paint takes the colour in hand (see tint.ts). */
export const tpic = (name: string) => `<img class="pic" data-tint="${name}" src="ui/${name}.webp" alt="" draggable="false">`;

let uid = 0;
type Stop = [number, string, number?];
const stops = (s: Stop[]) => s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a !== undefined ? ` stop-opacity="${a}"` : ''}/>`).join('');
const lg = (id: string, x1: number, y1: number, x2: number, y2: number, s: Stop[]) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(s)}</linearGradient>`;
const rg = (id: string, cx: number, cy: number, r: number, s: Stop[], fx = cx, fy = cy) =>
  `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}" fx="${fx}" fy="${fy}">${stops(s)}</radialGradient>`;
const svg = (body: string, vb = '0 0 48 48') => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
const SPEC: Stop[] = [[0, '#fff', 0.85], [1, '#fff', 0]];

// ---------------------------------------------------------------- tools
function pencilBody(u: string, c: { a: string; b: string; c: string; d: string }, lead = '#2b2b2b') {
  return `<defs>
  ${lg(u + 'b', 0, -4, 0, 4, [[0, c.a], [0.32, c.b], [0.72, c.c], [1, c.d]])}
  ${lg(u + 'm', 0, -4, 0, 4, [[0, '#ffffff'], [0.4, '#d7d7d7'], [0.75, '#8d8d8d'], [1, '#5c5c5c']])}
  ${lg(u + 'e', 0, -4, 0, 4, [[0, '#ffc2c6'], [0.45, '#ee7d87'], [1, '#a93b47']])}
  ${lg(u + 'w', 0, -4, 0, 4, [[0, '#ffe7c2'], [0.5, '#e8bb7f'], [1, '#a9773d']])}
  ${lg(u + 'g', 0, -2, 0, 2, [[0, '#8a8a8a'], [0.5, lead], [1, '#050505']])}
  </defs>
  <g transform="translate(24 24) rotate(-45)">
    <path d="M-12 -4 L-21.5 0 L-12 4 Z" fill="url(#${u}w)"/>
    <path d="M-18 -1.55 L-21.6 0 L-18 1.55 Z" fill="url(#${u}g)"/>
    <rect x="-12" y="-4" width="22" height="8" fill="url(#${u}b)"/>
    <path d="M-12 -1.4 H10 M-12 1.4 H10" stroke="#000" stroke-opacity=".14" stroke-width=".6"/>
    <rect x="-12" y="-3.3" width="22" height="1.2" rx=".6" fill="#fff" opacity=".55"/>
    <rect x="10" y="-4.2" width="5" height="8.4" fill="url(#${u}m)"/>
    <path d="M11.6 -4.2 V4.2 M13.3 -4.2 V4.2" stroke="#000" stroke-opacity=".22" stroke-width=".6"/>
    <rect x="14.6" y="-4" width="6" height="8" rx="2.2" fill="url(#${u}e)"/>
    <rect x="15.2" y="-3.2" width="4.6" height="1.1" rx=".55" fill="#fff" opacity=".6"/>
  </g>`;
}

export function iconBrush() {
  const u = 'i' + uid++;
  return svg(pencilBody(u, { a: '#fff0a8', b: '#ffd23f', c: '#eaa314', d: '#a96c05' }));
}

export function iconEraser() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'rf', 0, -6, 0, 6, [[0, '#fffaf6'], [1, '#d8cbc3']])}
    ${lg(u + 'bf', 0, -6, 0, 6, [[0, '#6aa6ff'], [0.55, '#2f6fe0'], [1, '#1a4bb0']])}
    ${lg(u + 'bt', -2, -10, 16, -6, [[0, '#b9d6ff'], [1, '#7fb0ff']])}
  </defs>
  <g transform="translate(25 27) rotate(-32)">
    <path d="M-16 -6 L-12 -10 L-1 -10 L-5 -6 Z" fill="#ffffff"/>
    <rect x="-16" y="-6" width="11.2" height="12" rx="1.2" fill="url(#${u}rf)"/>
    <path d="M-5 -6 L-1 -10 L16 -10 L12 -6 Z" fill="url(#${u}bt)"/>
    <rect x="-5" y="-6" width="17" height="12" fill="url(#${u}bf)"/>
    <path d="M12 -6 L16 -10 L16 2 L12 6 Z" fill="#163f97"/>
    <path d="M-16 -6 L-12 -10" stroke="#fff" stroke-width="1" opacity=".9"/>
    <rect x="-4" y="-5" width="15" height="1.3" rx=".6" fill="#fff" opacity=".45"/>
    <path d="M-5 -6 V6" stroke="#0e2f73" stroke-opacity=".35" stroke-width=".7"/>
  </g>`);
}

export function iconSmudge() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'p', 0, -4.6, 0, 4.6, [[0, '#ffffff'], [0.35, '#ecebe7'], [0.75, '#b9b6af'], [1, '#85827b']])}
    ${lg(u + 't', -22, 0, -9, 0, [[0, '#3c3c3c'], [0.45, '#8f8d88'], [1, '#d9d6cf']])}
    ${rg(u + 'e', 17, 0, 4.6, [[0, '#9f9c94'], [0.5, '#e9e6df'], [1, '#bdb9b1']])}
  </defs>
  <g transform="translate(24 24) rotate(-45)">
    <path d="M-9 -4.6 L-21.8 0 L-9 4.6 Z" fill="url(#${u}t)"/>
    <rect x="-9.2" y="-4.6" width="26" height="9.2" fill="url(#${u}p)"/>
    <path d="M-6 -4.6 L-1 4.6 M1 -4.6 L6 4.6 M8 -4.6 L13 4.6" stroke="#6b675f" stroke-opacity=".28" stroke-width=".7"/>
    <ellipse cx="16.8" cy="0" rx="1.7" ry="4.6" fill="url(#${u}e)"/>
    <ellipse cx="16.8" cy="0" rx=".7" ry="2" fill="none" stroke="#8a867e" stroke-width=".5"/>
    <rect x="-8" y="-3.6" width="23" height="1.2" rx=".6" fill="#fff" opacity=".75"/>
  </g>`);
}

export function iconLayers() {
  const u = 'i' + uid++;
  const sheet = (y: number, top: string, mid: string, side: string, id: string) => `
    ${lg(u + id, 10, y - 9, 36, y + 9, [[0, top], [1, mid]])}
    <path d="M8 ${y} L24 ${y + 9} L40 ${y} L40 ${y + 2.6} L24 ${y + 11.6} L8 ${y + 2.6} Z" fill="${side}"/>
    <path d="M24 ${y - 9} L40 ${y} L24 ${y + 9} L8 ${y} Z" fill="url(#${u + id})"/>
    <path d="M24 ${y - 9} L8 ${y}" stroke="#fff" stroke-opacity=".8" stroke-width=".9"/>`;
  return svg(`<defs>${''}</defs>
    ${sheet(31, '#d5d9e0', '#8e96a3', '#5d6470', 'a')}
    ${sheet(24, '#ffe28a', '#f0a92c', '#b4730d', 'b')}
    ${sheet(17, '#9fd0ff', '#2f7fe6', '#1a4fa3', 'c')}
    <ellipse cx="19" cy="14" rx="7" ry="2.2" transform="rotate(-28 19 14)" fill="#fff" opacity=".55"/>`);
}

export function iconPlus() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${rg(u + 'b', 18, 14, 26, [[0, '#9df0b3'], [0.45, '#33c46a'], [1, '#0f7a3c']])}
    ${lg(u + 'h', 0, 6, 0, 26, SPEC)}
  </defs>
  <circle cx="24" cy="24" r="17" fill="url(#${u}b)"/>
  <path d="M24 14.5 V33.5 M14.5 24 H33.5" stroke="#0b5a2c" stroke-opacity=".45" stroke-width="6" stroke-linecap="round" transform="translate(0 1.2)"/>
  <path d="M24 14.5 V33.5 M14.5 24 H33.5" stroke="#fff" stroke-width="5.4" stroke-linecap="round"/>
  <ellipse cx="22" cy="14.5" rx="11" ry="6" fill="url(#${u}h)"/>`);
}

export function iconDuplicate() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'a', 10, 8, 30, 32, [[0, '#c9ced6'], [1, '#7f8794']])}
    ${lg(u + 'b', 18, 16, 40, 40, [[0, '#ffffff'], [1, '#c8d0dc']])}
  </defs>
  <rect x="8" y="7" width="22" height="25" rx="3.5" fill="url(#${u}a)"/>
  <rect x="18" y="16" width="22" height="25" rx="3.5" fill="#46505e" opacity=".35" transform="translate(1 1.5)"/>
  <rect x="18" y="16" width="22" height="25" rx="3.5" fill="url(#${u}b)"/>
  <path d="M22 24 H36 M22 29 H36 M22 34 H31" stroke="#8a95a6" stroke-width="1.6" stroke-linecap="round"/>
  <rect x="19.5" y="17.3" width="19" height="2.2" rx="1.1" fill="#fff" opacity=".9"/>`);
}

export function iconEye(open = true) {
  if (STUDIO) return pic(open ? 'eye' : 'eyeoff');
  const u = 'i' + uid++;
  if (!open) return svg(`<defs>${lg(u + 'l', 0, 18, 0, 30, [[0, '#d9dde4'], [1, '#7b8391']])}</defs>
    <path d="M7 22 Q24 38 41 22 Q24 31 7 22 Z" fill="url(#${u}l)"/>
    <path d="M7 22 Q24 38 41 22" fill="none" stroke="#3a404a" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M13 28.5 L10.5 32.5 M19 31.6 L17.8 36 M24 32.6 V37.2 M29 31.6 L30.2 36 M35 28.5 L37.5 32.5" stroke="#3a404a" stroke-width="1.8" stroke-linecap="round"/>`);
  return svg(`<defs>
    ${rg(u + 's', 22, 20, 20, [[0, '#ffffff'], [0.7, '#eef1f5'], [1, '#aeb6c2']])}
    ${rg(u + 'i', 22, 21, 8.5, [[0, '#a9e2ff'], [0.45, '#2e8ae6'], [1, '#0c3473']])}
  </defs>
  <path d="M5 24 Q24 6 43 24 Q24 42 5 24 Z" fill="url(#${u}s)" stroke="#3a404a" stroke-width="1.6"/>
  <circle cx="24" cy="24" r="8" fill="url(#${u}i)"/>
  <circle cx="24" cy="24" r="3.4" fill="#05080d"/>
  <circle cx="21" cy="20.8" r="2.1" fill="#fff" opacity=".95"/>
  <circle cx="27" cy="27.4" r=".9" fill="#fff" opacity=".6"/>`);
}

export function iconLock(locked = true) {
  if (STUDIO) return pic(locked ? 'lock' : 'unlock');
  const u = 'i' + uid++;
  const shackle = locked ? 'M16 23 V16 A8 8 0 0 1 32 16 V23' : 'M16 23 V13 A8 8 0 0 1 32 13 V15';
  return svg(`<defs>
    ${lg(u + 'm', 14, 0, 34, 0, [[0, '#7e8590'], [0.3, '#f2f4f7'], [0.6, '#a9b0ba'], [1, '#5b626c']])}
    ${lg(u + 'g', 0, 22, 0, 42, [[0, '#ffe9a3'], [0.35, '#f5bd3b'], [1, '#a86a06']])}
  </defs>
  <path d="${shackle}" fill="none" stroke="url(#${u}m)" stroke-width="4.4" stroke-linecap="round" ${locked ? '' : 'transform="rotate(-18 32 20)"'}/>
  <rect x="11" y="22" width="26" height="19" rx="4" fill="url(#${u}g)"/>
  <rect x="12.5" y="23.3" width="23" height="2.4" rx="1.2" fill="#fff" opacity=".6"/>
  <circle cx="24" cy="30.5" r="2.6" fill="#5a3a05"/><path d="M24 31 L22.6 36.2 H25.4 Z" fill="#5a3a05"/>`);
}

export function iconTrash() {
  if (STUDIO) return pic('trash');
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'b', 12, 0, 36, 0, [[0, '#a3242b'], [0.3, '#ff7a7f'], [0.55, '#e5393f'], [1, '#8d1219']])}
    ${lg(u + 'l', 0, 10, 0, 16, [[0, '#ff9da0'], [1, '#b81f26']])}
  </defs>
  <path d="M13 16 H35 L32.5 41 Q32.3 43 30 43 H18 Q15.7 43 15.5 41 Z" fill="url(#${u}b)"/>
  <path d="M19.5 20 L20.3 38.5 M24 20 V38.5 M28.5 20 L27.7 38.5" stroke="#6d0c12" stroke-opacity=".5" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M19 9.5 Q19 7 21.5 7 H26.5 Q29 7 29 9.5 V11" fill="none" stroke="#7a1016" stroke-width="2"/>
  <rect x="10" y="10.5" width="28" height="5.5" rx="2.4" fill="url(#${u}l)"/>
  <rect x="12" y="11.3" width="24" height="1.4" rx=".7" fill="#fff" opacity=".7"/>
  <rect x="17" y="18" width="2" height="20" rx="1" fill="#fff" opacity=".3"/>`);
}

/** The colour drop. Its body takes the current colour but keeps the glassy 3D read. */
export function iconDrop(c: RGB) {
  const u = 'i' + uid++;
  const hi = rgbStr(shade(c, 0.55)), mid = rgbStr(c), lo = rgbStr(shade(c, -0.55)), rim = rgbStr(shade(c, 0.25));
  return svg(`<defs>
    ${rg(u + 'b', 19, 25, 22, [[0, hi], [0.42, mid], [1, lo]], 17, 22)}
    ${rg(u + 'r', 28, 38, 8, [[0, rim, 0.9], [1, rim, 0]])}
    ${lg(u + 'h', 0, 12, 0, 30, SPEC)}
  </defs>
  <path d="M24 4.5 C24 4.5 39 21 39 30.5 A15 15 0 0 1 9 30.5 C9 21 24 4.5 24 4.5 Z" fill="url(#${u}b)"/>
  <path d="M24 4.5 C24 4.5 39 21 39 30.5 A15 15 0 0 1 9 30.5 C9 21 24 4.5 24 4.5 Z" fill="none" stroke="#000" stroke-opacity=".18" stroke-width=".8"/>
  <ellipse cx="29" cy="37" rx="6.5" ry="3.2" transform="rotate(-30 29 37)" fill="url(#${u}r)"/>
  <path d="M19.5 15 C16 20 13.8 24.5 14.2 28.5 C14.4 30.5 16.8 30.5 17.2 28.6 C17.9 24.8 19.6 20.4 21.6 16.2 C22.4 14.4 20.6 13.5 19.5 15 Z" fill="url(#${u}h)"/>
  <circle cx="16" cy="33.2" r="1.3" fill="#fff" opacity=".55"/>`);
}

// ---------------------------------------------------------------- export
export function iconImage() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'f', 0, 6, 0, 42, [[0, '#ffffff'], [1, '#c5ccd6']])}
    ${lg(u + 's', 0, 11, 0, 30, [[0, '#4aa3ff'], [1, '#bfe3ff']])}
    ${lg(u + 'm', 0, 22, 0, 37, [[0, '#55c26b'], [1, '#1e7a3a']])}
    ${rg(u + 'u', 31, 17, 4.5, [[0, '#fff7c2'], [0.6, '#ffd23f'], [1, '#f39c12']])}
  </defs>
  <rect x="5" y="7" width="38" height="34" rx="4.5" fill="url(#${u}f)"/>
  <rect x="9" y="11" width="30" height="26" rx="2" fill="url(#${u}s)"/>
  <circle cx="31" cy="18" r="4" fill="url(#${u}u)"/>
  <path d="M9 33 L18 21 L25 29 L29 25 L39 34 V35 Q39 37 37 37 H11 Q9 37 9 35 Z" fill="url(#${u}m)"/>
  <rect x="7" y="8.6" width="34" height="1.8" rx=".9" fill="#fff" opacity=".9"/>`);
}

export function iconPsd() {
  const u = 'i' + uid++;
  const card = (dx: number, dy: number, rot: number, fill: string) =>
    `<rect x="${10 + dx}" y="${10 + dy}" width="28" height="24" rx="3" fill="${fill}" transform="rotate(${rot} 24 24)"/>`;
  return svg(`<defs>
    ${lg(u + 'a', 0, 0, 0, 40, [[0, '#9fb8d9'], [1, '#4f6b93']])}
    ${lg(u + 'b', 0, 0, 0, 40, [[0, '#ffe08a'], [1, '#d48a0c']])}
    ${lg(u + 's', 0, 18, 0, 38, [[0, '#4aa3ff'], [1, '#bfe3ff']])}
    ${lg(u + 'm', 0, 28, 0, 40, [[0, '#55c26b'], [1, '#1e7a3a']])}
    ${lg(u + 'f', 0, 14, 0, 44, [[0, '#ffffff'], [1, '#c5ccd6']])}
  </defs>
  ${card(-4, -5, -10, `url(#${u}a)`)}
  ${card(-1, -2, -4, `url(#${u}b)`)}
  <rect x="11" y="14" width="30" height="27" rx="3.5" fill="url(#${u}f)"/>
  <rect x="14" y="17" width="24" height="21" rx="1.5" fill="url(#${u}s)"/>
  <path d="M14 35 L21 26 L27 32 L30 29 L38 36 V36.5 Q38 38 36.5 38 H15.5 Q14 38 14 36.5 Z" fill="url(#${u}m)"/>
  <rect x="12.5" y="15.4" width="27" height="1.5" rx=".75" fill="#fff" opacity=".9"/>`);
}

export function iconPdf() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'p', 10, 4, 38, 44, [[0, '#ff7b6e'], [0.5, '#e53a2e'], [1, '#9d160e']])}
    ${lg(u + 'c', 28, 4, 38, 14, [[0, '#ffd2cd'], [1, '#ff8d82']])}
  </defs>
  <path d="M10 8 Q10 5 13 5 H29 L38 14 V40 Q38 43 35 43 H13 Q10 43 10 40 Z" fill="url(#${u}p)"/>
  <path d="M29 5 V11 Q29 14 32 14 H38 Z" fill="url(#${u}c)"/>
  <path d="M15 21 H33 M15 26 H33 M15 31 H33 M15 36 H26" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".92"/>
  <rect x="11.5" y="6.5" width="16" height="1.5" rx=".75" fill="#fff" opacity=".55"/>`);
}

export function iconShare() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${rg(u + 'b', 18, 14, 26, [[0, '#a6d4ff'], [0.45, '#2f8ae8'], [1, '#0d4aa0']])}
    ${lg(u + 'h', 0, 6, 0, 26, SPEC)}
  </defs>
  <circle cx="24" cy="24" r="17" fill="url(#${u}b)"/>
  <path d="M24 13 V28 M17.5 22 L24 28.5 L30.5 22" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M15 31 V33.5 Q15 35 16.5 35 H31.5 Q33 35 33 33.5 V31" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
  <ellipse cx="22" cy="14.5" rx="11" ry="6" fill="url(#${u}h)"/>`);
}

export function iconInstall() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'p', 0, 6, 0, 42, [[0, '#5a5a62'], [0.5, '#2a2a30'], [1, '#0e0e12']])}
    ${rg(u + 'b', 20, 18, 16, [[0, '#b8f5c4'], [0.45, '#2fbf58'], [1, '#13762f']])}
    ${lg(u + 'h', 0, 6, 0, 26, SPEC)}
  </defs>
  <rect x="12" y="5" width="24" height="38" rx="5" fill="url(#${u}p)"/>
  <rect x="14.5" y="9" width="19" height="28" rx="2" fill="#1d1d22"/>
  <circle cx="24" cy="40" r="1.4" fill="#777"/>
  <circle cx="24" cy="23" r="10" fill="url(#${u}b)"/>
  <path d="M24 16.5 V28 M19.5 24 L24 28.5 L28.5 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <ellipse cx="22" cy="10" rx="8" ry="3.5" fill="url(#${u}h)" opacity=".6"/>`);
}

// ---------------------------------------------------------------- misc
export function iconArrow(redo = false) {
  const u = 'i' + uid++;
  return svg(`<defs>${lg(u + 'a', 0, 8, 0, 40, [[0, '#ffffff'], [0.5, '#dfe6ef'], [1, '#8c98a8']])}</defs>
  <g ${redo ? 'transform="translate(48 0) scale(-1 1)"' : ''}>
    <path d="M14 21 H29 A9.5 9.5 0 0 1 29 40 H19" fill="none" stroke="#1d232b" stroke-opacity=".35" stroke-width="7.4" stroke-linecap="round" transform="translate(0 1.4)"/>
    <path d="M14 21 H29 A9.5 9.5 0 0 1 29 40 H19" fill="none" stroke="url(#${u}a)" stroke-width="6.4" stroke-linecap="round"/>
    <path d="M17 10 L5 21 L17 32 Z" fill="url(#${u}a)" stroke="#8c98a8" stroke-width="1" stroke-linejoin="round"/>
  </g>`);
}

export function iconShaky() {
  return svg(`<path d="M6 30 L11 18 L15 32 L19 16 L23 31 L27 17 L31 30 L35 19 L40 28" fill="none" stroke="#1d232b" stroke-opacity=".4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 1.2)"/>
  <path d="M6 30 L11 18 L15 32 L19 16 L23 31 L27 17 L31 30 L35 19 L40 28" fill="none" stroke="#ffb35c" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M6 30 L11 18 L15 32 L19 16 L23 31 L27 17 L31 30 L35 19 L40 28" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" transform="translate(-.5 -.7)"/>`);
}
export function iconSteady() {
  return svg(`<path d="M6 33 C16 33 30 15 42 15" fill="none" stroke="#1d232b" stroke-opacity=".4" stroke-width="4" stroke-linecap="round" transform="translate(0 1.2)"/>
  <path d="M6 33 C16 33 30 15 42 15" fill="none" stroke="#5ad17a" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M6 33 C16 33 30 15 42 15" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="1.1" stroke-linecap="round" transform="translate(-.4 -.8)"/>`);
}

/** Swatch tile used to fill the background with the current colour. */
export function iconFill(c: RGB) {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'b', 8, 8, 40, 40, [[0, rgbStr(shade(c, 0.4))], [0.5, rgbStr(c)], [1, rgbStr(shade(c, -0.45))]])}
    ${lg(u + 'h', 0, 8, 0, 22, SPEC)}
  </defs>
  <rect x="8" y="10" width="32" height="30" rx="7" fill="#000" opacity=".25" transform="translate(0 1.5)"/>
  <rect x="8" y="9" width="32" height="30" rx="7" fill="url(#${u}b)" stroke="#fff" stroke-opacity=".5"/>
  <rect x="11" y="11" width="26" height="9" rx="4.5" fill="url(#${u}h)"/>`);
}

// ---------------------------------------------------------------- brush groups
export function iconGroup(g: number) {
  const u = 'i' + uid++;
  switch (g) {
    case 0: return svg(pencilBody(u, { a: '#a2b7a8', b: '#4f7a5f', c: '#2d4d3a', d: '#18291f' }, '#4a4a4a'));
    case 1: return svg(`<defs>
        ${lg(u + 'n', 12, 0, 36, 0, [[0, '#8c6a12'], [0.3, '#ffe9a6'], [0.55, '#e2b13a'], [1, '#7b5a0b']])}
        ${lg(u + 'k', 0, 30, 0, 44, [[0, '#2b2f3a'], [1, '#05070b']])}
      </defs>
      <path d="M24 44 L14 26 Q13 22 16 19 L24 9 L32 19 Q35 22 34 26 Z" fill="url(#${u}n)"/>
      <path d="M24 43 V27" stroke="#3a2a03" stroke-width="1.2"/>
      <circle cx="24" cy="25" r="2.3" fill="#3a2a03"/>
      <path d="M17 21 L23 13" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>`);
    case 2: return svg(`<defs>
        ${lg(u + 'w', 0, -2.5, 0, 2.5, [[0, '#f1c48a'], [0.5, '#b97836'], [1, '#6c3f14']])}
        ${lg(u + 'm', 0, -3, 0, 3, [[0, '#fff'], [0.5, '#c9c9c9'], [1, '#6f6f6f']])}
        ${lg(u + 't', 0, -3, 0, 3, [[0, '#8fd0ff'], [0.5, '#2a7fd6'], [1, '#0e3f7d']])}
        ${rg(u + 'd', 33, 31, 7, [[0, '#d8f0ff'], [0.5, '#56aef5'], [1, '#165ea8']], 31, 29)}
      </defs>
      <g transform="translate(22 22) rotate(-45)">
        <rect x="2" y="-2.4" width="20" height="4.8" rx="2.4" fill="url(#${u}w)"/>
        <rect x="-5" y="-3" width="8" height="6" fill="url(#${u}m)"/>
        <path d="M-5 -3 Q-12 -3 -18 0 Q-12 3 -5 3 Z" fill="url(#${u}t)"/>
        <rect x="4" y="-1.8" width="16" height=".9" rx=".45" fill="#fff" opacity=".6"/>
      </g>
      <path d="M33 25 C33 25 39 31.5 39 35 A6 6 0 0 1 27 35 C27 31.5 33 25 33 25 Z" fill="url(#${u}d)"/>
      <ellipse cx="31" cy="33" rx="1.3" ry="2.2" fill="#fff" opacity=".75"/>`);
    case 3: return svg(`<defs>
        ${lg(u + 'b', 0, 13, 0, 29, [[0, '#ffffff'], [0.4, '#d9dee5'], [1, '#7b8594']])}
        ${lg(u + 'c', 0, 13, 0, 29, [[0, '#ff9a8a'], [0.5, '#e0412c'], [1, '#8c1a0c']])}
        ${rg(u + 'p', 10, 33, 8, [[0, '#ff9a8a'], [0.5, '#e0412c'], [1, '#8c1a0c']], 8, 31)}
      </defs>
      <g transform="rotate(-20 24 24)">
        <path d="M18 13 H40 L42 15 V27 L40 29 H18 Z" fill="url(#${u}b)"/>
        <rect x="23" y="13" width="9" height="16" fill="url(#${u}c)"/>
        <path d="M40 13 L44 15 V27 L40 29" fill="#9ba4b0"/>
        <path d="M18 15 L12 18.5 V23.5 L18 27 Z" fill="url(#${u}b)"/>
        <rect x="8" y="18.6" width="4.4" height="4.8" rx="1" fill="#59616d"/>
        <rect x="19" y="14.6" width="20" height="1.6" rx=".8" fill="#fff" opacity=".8"/>
      </g>
      <path d="M4 36 Q4 29 9.5 29.5 Q15 30 13.5 35 Q12.5 39 8 39.5 Q4 40 4 36 Z" fill="url(#${u}p)"/>
      <ellipse cx="7.6" cy="32.6" rx="1.6" ry="1" fill="#fff" opacity=".7"/>`);
    case 4: return svg(`<defs>
        ${lg(u + 's', 0, -4.5, 0, 4.5, [[0, '#ffd4e4'], [0.4, '#f478a6'], [1, '#9c2c57']])}
        ${rg(u + 'e', 13, 0, 4.5, [[0, '#ffe6ef'], [1, '#e7739c']])}
      </defs>
      <g transform="translate(24 25) rotate(-30)">
        <rect x="-14" y="-4.5" width="27" height="9" rx="1.2" fill="url(#${u}s)"/>
        <ellipse cx="13" cy="0" rx="1.8" ry="4.5" fill="url(#${u}e)"/>
        <path d="M-14 -4.5 Q-18 -2 -17.5 0 Q-18 2.5 -14 4.5 Z" fill="#c64a7a"/>
        <rect x="-12" y="-3.6" width="22" height="1.3" rx=".65" fill="#fff" opacity=".6"/>
      </g>
      <circle cx="9" cy="38" r="1.2" fill="#f478a6" opacity=".7"/><circle cx="13" cy="41" r=".9" fill="#f478a6" opacity=".55"/><circle cx="6" cy="42" r=".7" fill="#f478a6" opacity=".5"/>`);
    case 5: return svg(`<defs>
        ${lg(u + 'c', 14, 0, 34, 0, [[0, '#6b7585'], [0.3, '#e9eef5'], [0.6, '#aab4c2'], [1, '#4d5665']])}
        ${lg(u + 'l', 14, 0, 34, 0, [[0, '#2d6fc9'], [0.35, '#8cc3ff'], [1, '#174a96']])}
      </defs>
      <rect x="17" y="8" width="10" height="6" rx="2" fill="url(#${u}c)"/>
      <rect x="20" y="5" width="4" height="4" rx="1" fill="#39414d"/>
      <path d="M14 17 Q14 13 18 13 H30 Q34 13 34 17 V42 Q34 44 32 44 H16 Q14 44 14 42 Z" fill="url(#${u}c)"/>
      <rect x="14" y="22" width="20" height="13" fill="url(#${u}l)"/>
      <rect x="16" y="15" width="2.4" height="27" rx="1.2" fill="#fff" opacity=".6"/>
      <circle cx="11" cy="7" r="1.3" fill="#8cc3ff"/><circle cx="7" cy="10" r="1" fill="#8cc3ff" opacity=".8"/><circle cx="9" cy="3.6" r=".8" fill="#8cc3ff" opacity=".7"/><circle cx="5" cy="5.5" r=".7" fill="#8cc3ff" opacity=".6"/>`);
    case 6: return svg(`<defs>
        ${lg(u + 't', 0, 10, 0, 18, [[0, '#fff3a6'], [1, '#ffd54a']])}
        ${lg(u + 'f', 0, 18, 0, 38, [[0, '#ffcf33'], [1, '#c98a00']])}
      </defs>
      <path d="M8 18 L16 10 L40 10 L32 18 Z" fill="url(#${u}t)"/>
      <path d="M32 18 L40 10 V30 L32 38 Z" fill="#b07800"/>
      <rect x="8" y="18" width="24" height="20" rx="1.5" fill="url(#${u}f)"/>
      ${[[13, 23, 2.2], [20, 26, 1.6], [26, 22, 2], [15, 31, 1.4], [24, 33, 2.4], [29, 29, 1.3], [19, 14, 1.4], [30, 13, 1.2], [36, 20, 1.3], [36, 28, 1.6]]
        .map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.85}" fill="#8a5d00" opacity=".55"/><ellipse cx="${x - 0.3}" cy="${y - 0.4}" rx="${r * 0.5}" ry="${r * 0.35}" fill="#5c3d00" opacity=".5"/>`).join('')}
      <rect x="9.5" y="19.2" width="21" height="1.4" rx=".7" fill="#fff" opacity=".6"/>`);
    case 7: return svg(`<defs>
        ${lg(u + 'l', 10, 10, 38, 38, [[0, '#b8f28a'], [0.45, '#3fae3a'], [1, '#14571c']])}
      </defs>
      <path d="M9 39 C9 22 20 8 40 8 C40 28 27 39 9 39 Z" fill="url(#${u}l)"/>
      <path d="M9 39 C18 30 26 22 36 12" fill="none" stroke="#0e4a15" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M17 31 L16 23 M22 26 L22 18 M27 21 L28 14 M20 29 L28 30 M25 24 L32 24" stroke="#0e4a15" stroke-opacity=".35" stroke-width="1" stroke-linecap="round"/>
      <path d="M14 30 C15 22 22 13 33 11" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M9 39 L5 43" stroke="#2d6b1f" stroke-width="2" stroke-linecap="round"/>`);
    case 8: return svg(`<defs>
        ${lg(u + 'r', 6, 8, 40, 40, [[0, '#d2ecff', 0.95], [1, '#4b9be0', 0.95]])}
      </defs>
      <path d="M6 42 L6 8 L40 42 Z" fill="url(#${u}r)" stroke="#2a6fb0" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M12 36 L12 23 L25 36 Z" fill="#2c3a4a" opacity=".55"/>
      <path d="M6 14 H9 M6 19 H11 M6 24 H9 M6 29 H11 M6 34 H9 M11 42 V39 M16 42 V37 M21 42 V39 M26 42 V37 M31 42 V39" stroke="#1c4f80" stroke-width="1.1"/>
      <path d="M7.4 10 L7.4 40" stroke="#fff" stroke-width="1.2" opacity=".75"/>`);
    default: return svg(`<defs>
        ${rg(u + 's', 21, 19, 18, [[0, '#fffbe0'], [0.4, '#ffd54a'], [1, '#d17c00']])}
      </defs>
      <path d="M24 5 L28.6 18.2 L42.6 18.6 L31.4 27 L35.4 40.6 L24 32.6 L12.6 40.6 L16.6 27 L5.4 18.6 L19.4 18.2 Z" fill="url(#${u}s)" stroke="#b86a00" stroke-width="1" stroke-linejoin="round"/>
      <path d="M24 9 L27 18.6 L19.8 19" fill="none" stroke="#fff" stroke-width="1.4" stroke-opacity=".8" stroke-linecap="round"/>
      <path d="M41 4 L42 7 L45 8 L42 9 L41 12 L40 9 L37 8 L40 7 Z" fill="#fff8c4"/>`);
  }
}

// ---------------------------------------------------------------- Studio tools
/** Reed pen (qalam) with an angled cut nib. */
export function iconPen() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'b', 0, -3.6, 0, 3.6, [[0, '#f3d9a4'], [0.35, '#c99a52'], [0.75, '#8a5f24'], [1, '#5a3a12']])}
    ${lg(u + 'n', 0, -3.6, 0, 3.6, [[0, '#ffe8bf'], [0.5, '#d9ab63'], [1, '#7d5420']])}
  </defs>
  <g transform="translate(24 24) rotate(-45)">
    <rect x="-9" y="-3.6" width="30" height="7.2" rx="3.4" fill="url(#${u}b)"/>
    <path d="M-1 -3.6 V3.6 M11 -3.6 V3.6" stroke="#4a2e0c" stroke-opacity=".45" stroke-width="1.1"/>
    <path d="M-0.4 -3.6 V3.6 M11.6 -3.6 V3.6" stroke="#fff" stroke-opacity=".35" stroke-width=".6"/>
    <path d="M-9 -3.6 L-21 1.2 L-20.2 3.4 L-9 3.6 Z" fill="url(#${u}n)"/>
    <path d="M-21 1.2 L-20.2 3.4 L-17 3.5 Z" fill="#1b1b1f"/>
    <path d="M-14 -0.8 L-9.5 -1.2" stroke="#4a2e0c" stroke-width=".8" stroke-linecap="round"/>
    <rect x="-7" y="-2.9" width="26" height="1.2" rx=".6" fill="#fff" opacity=".5"/>
  </g>
  <path d="M6 41 C9 38 12 40 15 37" fill="none" stroke="#1b1b1f" stroke-width="2.2" stroke-linecap="round" opacity=".85"/>`);
}

/** Soft round colouring brush with a watercolour wash. */
export function iconPaint() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'w', 0, -2.6, 0, 2.6, [[0, '#ff9e8a'], [0.45, '#d8442b'], [1, '#7c1a0e']])}
    ${lg(u + 'm', 0, -3.2, 0, 3.2, [[0, '#fff'], [0.45, '#cfcfcf'], [1, '#6a6a6a']])}
    ${lg(u + 'h', 0, -3.4, 0, 3.4, [[0, '#f5e7cf'], [0.5, '#c8a77a'], [1, '#5f4524']])}
    ${rg(u + 'x', 13, 36, 10, [[0, '#7fc3ff', 0.85], [0.7, '#3c8de0', 0.55], [1, '#3c8de0', 0]])}
  </defs>
  <ellipse cx="13" cy="36" rx="10" ry="7" fill="url(#${u}x)"/>
  <g transform="translate(25 23) rotate(-45)">
    <rect x="4" y="-2.6" width="19" height="5.2" rx="2.6" fill="url(#${u}w)"/>
    <rect x="-3" y="-3.2" width="8" height="6.4" rx="1" fill="url(#${u}m)"/>
    <path d="M-3 -3.4 C-9 -3.6 -14 -1.5 -18.5 0 C-14 1.5 -9 3.6 -3 3.4 Z" fill="url(#${u}h)"/>
    <path d="M-18.5 0 C-15.5 -0.6 -13 -1.3 -11 -1.6 L-11 1.6 C-13 1.3 -15.5 .6 -18.5 0 Z" fill="#2f6fb8"/>
    <rect x="6" y="-1.9" width="15" height=".9" rx=".45" fill="#fff" opacity=".55"/>
  </g>`);
}

/** Palette knife: wooden handle, cranked shank, trowel blade loaded with paint. */
export function iconKnife() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 's', 10, 20, 34, 44, [[0, '#ffffff'], [0.35, '#d3d9e1'], [0.7, '#8d97a5'], [1, '#5b6472']])}
    ${lg(u + 'h', 0, -3, 0, 3, [[0, '#f0b77a'], [0.5, '#a5622a'], [1, '#56300f']])}
    ${lg(u + 'p', 8, 30, 20, 42, [[0, '#ffe08a'], [0.5, '#f2a516'], [1, '#b56a00']])}
  </defs>
  <g transform="translate(35 13) rotate(-45)">
    <rect x="-3" y="-3" width="15" height="6" rx="3" fill="url(#${u}h)"/>
    <rect x="-1" y="-2.2" width="11" height="1" rx=".5" fill="#fff" opacity=".45"/>
    <rect x="-6" y="-1.5" width="4" height="3" rx="1" fill="#9aa3af"/>
  </g>
  <path d="M30.5 17.5 L27 21 L24.5 22.5" fill="none" stroke="#7d8794" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M25 21 C20 22 9 31 6.5 39 C6 41 7.5 42 9.5 41.4 C17 39 26.5 28 27.5 23.5 Z" fill="url(#${u}s)" stroke="#5f6876" stroke-width=".7"/>
  <path d="M8 40 C10 36 13 35 16 33 C15 37 12 39.5 8 40 Z" fill="url(#${u}p)"/>
  <path d="M23.5 23 C19 25.5 13 31 10 36" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.2" stroke-linecap="round"/>`);
}

/** Cutter knife (snap-off blade). */
export function iconCutter() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'y', 0, -4.5, 0, 4.5, [[0, '#fff1a0'], [0.35, '#ffd21f'], [0.75, '#d99a00'], [1, '#8a5f00']])}
    ${lg(u + 'b', 0, -2.4, 0, 2.4, [[0, '#ffffff'], [0.5, '#c4ccd6'], [1, '#6c7786']])}
  </defs>
  <g transform="translate(24 24) rotate(-45)">
    <path d="M-8 -2.4 L-21 -2.4 L-23.5 2.4 L-8 2.4 Z" fill="url(#${u}b)"/>
    <path d="M-12 -2.4 L-13.6 2.4 M-16 -2.4 L-17.6 2.4 M-20 -2.4 L-21.6 2.4" stroke="#5a6574" stroke-width=".55" opacity=".8"/>
    <rect x="-9" y="-4.5" width="30" height="9" rx="2.4" fill="url(#${u}y)"/>
    <rect x="-9" y="-1" width="30" height="2" fill="#1f2228" opacity=".75"/>
    <rect x="6" y="-2.6" width="5" height="5.2" rx="1.2" fill="#2c3038"/>
    <rect x="-7" y="-3.7" width="26" height="1.3" rx=".65" fill="#fff" opacity=".55"/>
  </g>
  <path d="M5 43 L13 35" stroke="#e33a3a" stroke-width="1.6" stroke-dasharray="2.4 2" stroke-linecap="round"/>`);
}

// ---------------------------------------------------------------- Studio inserts
export function iconText() {
  const u = 'i' + uid++;
  return svg(`<defs>${lg(u + 'f', 0, 8, 0, 42, [[0, '#ffffff'], [0.5, '#d9dee6'], [1, '#8b95a3']])}</defs>
  <path d="M9 9 H39 V18 H35 L33.5 14 H27 V37 L31 38.5 V41 H17 V38.5 L21 37 V14 H14.5 L13 18 H9 Z" fill="#000" opacity=".3" transform="translate(0 1.5)"/>
  <path d="M9 9 H39 V18 H35 L33.5 14 H27 V37 L31 38.5 V41 H17 V38.5 L21 37 V14 H14.5 L13 18 H9 Z" fill="url(#${u}f)" stroke="#6b7482" stroke-width=".8" stroke-linejoin="round"/>
  <path d="M11 11 H37" stroke="#fff" stroke-width="1.2" opacity=".9"/>`);
}
export function iconCamera() {
  const u = 'i' + uid++;
  return svg(`<defs>
    ${lg(u + 'b', 0, 13, 0, 40, [[0, '#6c7482'], [0.4, '#3a404b'], [1, '#14171c']])}
    ${rg(u + 'l', 24, 26, 9, [[0, '#9fd2ff'], [0.35, '#2d6cb3'], [0.7, '#0b1a2e'], [1, '#000']], 21.5, 23)}
    ${lg(u + 'r', 0, 16, 0, 36, [[0, '#f3f5f8'], [1, '#8c95a2']])}
  </defs>
  <path d="M17 13 L19.5 9 H28.5 L31 13 Z" fill="#4a515c"/>
  <rect x="5" y="13" width="38" height="27" rx="6" fill="url(#${u}b)"/>
  <rect x="7" y="15" width="34" height="3" rx="1.5" fill="#fff" opacity=".18"/>
  <circle cx="24" cy="27" r="10.5" fill="url(#${u}r)"/>
  <circle cx="24" cy="27" r="8.6" fill="url(#${u}l)"/>
  <ellipse cx="21" cy="23.6" rx="2.6" ry="1.6" fill="#fff" opacity=".8" transform="rotate(-30 21 23.6)"/>
  <circle cx="37" cy="18.5" r="1.8" fill="#ffd34d"/>`);
}
export function iconNote() {
  const u = 'i' + uid++;
  return svg(`<defs>${lg(u + 'n', 8, 8, 40, 40, [[0, '#fff6a8'], [0.6, '#ffe14d'], [1, '#e8b400']])}</defs>
  <path d="M8 9 H40 V31 L31 40 H8 Z" fill="#000" opacity=".28" transform="translate(1 2)"/>
  <path d="M8 8 H40 V31 L31 40 H8 Z" fill="url(#${u}n)"/>
  <path d="M40 31 L31 40 L32 32 Z" fill="#c99700"/>
  <path d="M13 17 H35 M13 23 H35 M13 29 H27" stroke="#a37b00" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>
  <rect x="9.5" y="9.5" width="29" height="2" rx="1" fill="#fff" opacity=".6"/>`);
}
export function iconTable() {
  const u = 'i' + uid++;
  return svg(`<defs>${lg(u + 'h', 0, 9, 0, 17, [[0, '#8cc8ff'], [1, '#2f78c9']])}</defs>
  <rect x="6" y="9" width="36" height="31" rx="4" fill="#000" opacity=".28" transform="translate(0 1.5)"/>
  <rect x="6" y="9" width="36" height="31" rx="4" fill="#f4f6f9"/>
  <path d="M6 13 A4 4 0 0 1 10 9 H38 A4 4 0 0 1 42 13 V17 H6 Z" fill="url(#${u}h)"/>
  <path d="M6 25 H42 M6 32.5 H42 M18 9 V40 M30 9 V40" stroke="#9aa6b5" stroke-width="1.2"/>
  <rect x="6.5" y="9.5" width="35" height="30" rx="3.6" fill="none" stroke="#7d8898" stroke-width="1"/>`);
}
export function iconVideo() {
  const u = 'i' + uid++;
  return svg(`<defs>${lg(u + 's', 0, 9, 0, 37, [[0, '#4c5563'], [1, '#12151a']])}${lg(u + 'p', 0, 16, 0, 30, [[0, '#ffffff'], [1, '#c6ccd5']])}</defs>
  <rect x="4" y="9" width="40" height="28" rx="5" fill="#000" opacity=".3" transform="translate(0 1.5)"/>
  <rect x="4" y="9" width="40" height="28" rx="5" fill="url(#${u}s)"/>
  <rect x="7" y="12" width="34" height="22" rx="2.5" fill="#1d3b5c"/>
  <path d="M7 26 L16 19 L24 25 L30 21 L41 28 V31.5 A2.5 2.5 0 0 1 38.5 34 H9.5 A2.5 2.5 0 0 1 7 31.5 Z" fill="#2c5a87"/>
  <circle cx="24" cy="23" r="6.5" fill="rgba(0,0,0,.45)" stroke="#fff" stroke-opacity=".8" stroke-width=".8"/>
  <path d="M22 19.5 L28 23 L22 26.5 Z" fill="url(#${u}p)" stroke="url(#${u}p)" stroke-width="1" stroke-linejoin="round"/>
  <rect x="16" y="39" width="16" height="2.4" rx="1.2" fill="#5a6270"/>`);
}
export function iconAudio() {
  const u = 'i' + uid++;
  return svg(`<defs>${lg(u + 't', 0, 6, 0, 42, [[0, '#4b5260'], [0.5, '#2a2f38'], [1, '#16191f']])}${lg(u + 'w', 0, 14, 0, 34, [[0, '#9fffd8'], [1, '#18b886']])}</defs>
  <rect x="6" y="6" width="36" height="36" rx="9" fill="#000" opacity=".3" transform="translate(0 1.5)"/>
  <rect x="6" y="6" width="36" height="36" rx="9" fill="url(#${u}t)"/>
  <rect x="9" y="8" width="30" height="12" rx="6" fill="#fff" opacity=".14"/>
  ${[[12, 6], [16, 12], [20, 18], [24, 10], [28, 16], [32, 8], [36, 4]].map(([x, h]) => `<rect x="${x - 1.2}" y="${24 - h / 2}" width="2.4" height="${h}" rx="1.2" fill="url(#${u}w)"/>`).join('')}`);
}
export function iconShape(kind: 'square' | 'circle' | 'triangle') {
  const u = 'i' + uid++;
  const defs = `<defs>${lg(u + 'g', 8, 8, 40, 40, [[0, '#9be7ff'], [0.5, '#2f9ee8'], [1, '#0d4f8f']])}${lg(u + 'h', 0, 6, 0, 22, SPEC)}</defs>`;
  if (kind === 'square') return svg(`${defs}<rect x="8" y="9" width="32" height="32" rx="4" fill="#000" opacity=".3" transform="translate(0 1.5)"/><rect x="8" y="8" width="32" height="32" rx="4" fill="url(#${u}g)"/><rect x="10" y="10" width="28" height="10" rx="3" fill="url(#${u}h)"/>`);
  if (kind === 'circle') return svg(`${defs}<circle cx="24" cy="25.5" r="17" fill="#000" opacity=".3"/><circle cx="24" cy="24" r="17" fill="url(#${u}g)"/><ellipse cx="21" cy="15" rx="10" ry="5.5" fill="url(#${u}h)"/>`);
  return svg(`${defs}<path d="M24 7 L43 40 H5 Z" fill="#000" opacity=".3" stroke="#000" stroke-width="3" stroke-linejoin="round" stroke-opacity=".3" transform="translate(0 1.5)"/><path d="M24 7 L43 40 H5 Z" fill="url(#${u}g)" stroke="url(#${u}g)" stroke-width="3" stroke-linejoin="round"/><path d="M24 12 L30 23 H18 Z" fill="url(#${u}h)"/>`);
}
export function iconBlankLayer() {
  const u = 'i' + uid++;
  return svg(`<defs>${lg(u + 'p', 0, 6, 0, 42, [[0, '#ffffff'], [1, '#c9ced6']])}${lg(u + 'c', 0, 22, 0, 46, [[0, '#7ef0a4'], [1, '#18a04b']])}</defs>
  <rect x="9" y="6" width="26" height="33" rx="3" fill="#000" opacity=".28" transform="translate(0 1.5)"/>
  <rect x="9" y="6" width="26" height="33" rx="3" fill="url(#${u}p)"/>
  <circle cx="34" cy="35" r="9" fill="#000" opacity=".3" transform="translate(0 1.2)"/>
  <circle cx="34" cy="35" r="9" fill="url(#${u}c)"/>
  <path d="M34 30 V40 M29 35 H39" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`);
}

// ---------------------------------------------------------------- small controls
export function iconCheck() {
  const u = 'i' + uid++;
  return svg(`<defs>${rg(u + 'g', 20, 16, 22, [[0, '#9ff5b8'], [0.6, '#22b357'], [1, '#0f6e31']])}</defs>
  <circle cx="24" cy="25.5" r="17" fill="#000" opacity=".3"/><circle cx="24" cy="24" r="17" fill="url(#${u}g)"/>
  <path d="M15.5 24.5 L21.5 30.5 L33 18.5" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`);
}
export function iconClose() {
  const u = 'i' + uid++;
  return svg(`<defs>${rg(u + 'g', 20, 16, 22, [[0, '#d7dbe2'], [0.6, '#7c8594'], [1, '#3e4550']])}</defs>
  <circle cx="24" cy="25.5" r="17" fill="#000" opacity=".3"/><circle cx="24" cy="24" r="17" fill="url(#${u}g)"/>
  <path d="M17.5 17.5 L30.5 30.5 M30.5 17.5 L17.5 30.5" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`);
}
export function iconChevron(dir: 'left' | 'right' | 'up' | 'down') {
  const rot = { right: 0, down: 90, left: 180, up: 270 }[dir];
  return svg(`<g transform="rotate(${rot} 24 24)"><path d="M19 13 L30 24 L19 35" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 1.3)"/>
  <path d="M19 13 L30 24 L19 35" fill="none" stroke="#eef0f3" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round"/></g>`);
}
export function iconAddRow(col = false) {
  return svg(`<g ${col ? 'transform="rotate(90 24 24)"' : ''}>
  <rect x="6" y="7" width="36" height="22" rx="3" fill="#f4f6f9" stroke="#7d8898"/>
  <path d="M6 18 H42 M18 7 V29 M30 7 V29" stroke="#9aa6b5" stroke-width="1.2"/>
  <rect x="6" y="31" width="36" height="10" rx="3" fill="#2fbf6a" opacity=".9"/>
  <path d="M24 32.5 V39.5 M20.5 36 H27.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></g>`);
}

/** Pen presets, shown as ink samples. */
export function iconNib(preset: number) {
  if (preset === 1) return svg(`<path d="M8 32 C14 14 22 14 24 24 C26 34 34 34 40 16" fill="none" stroke="#1b1b1f" stroke-width="4" stroke-linecap="round"/>`);
  if (preset === 2) return svg(`<path d="M6 30 C10 22 13 18 15 22 C17 27 12 33 16 33 C20 33 22 20 25 20 C27 20 25 32 28 32 C32 32 33 18 36 18 C38 18 37 30 42 28" fill="none" stroke="#1b1b1f" stroke-width="2.4" stroke-linecap="round" transform="skewX(-12) translate(5 0)"/>`);
  // free calligraphy: a thick-thin ribbon from a flat nib
  return svg(`<path d="M6 30 C12 18 18 14 22 20 C25 25 27 31 32 29 C36 27 39 20 42 16 L43.5 18 C40 23 37 30 32 32 C26 34 23 28 20.5 23 C17 17 12 22 8 32 Z" fill="#1b1b1f"/>`);
}
