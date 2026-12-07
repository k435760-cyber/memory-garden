// 선(라인) 아이콘 세트. 색은 currentColor 를 따른다.
const P = {
  snowflake: '<path d="M12 2.5v19M3.8 7.25l16.4 9.5M3.8 16.75l16.4-9.5"/><path d="M9.6 4.2 12 6.3l2.4-2.1M9.6 19.8 12 17.7l2.4 2.1M4.4 10.3l3 .9-.6-3.1M19.6 13.7l-3-.9.6 3.1M4.4 13.7l3-.9-.6 3.1M19.6 10.3l-3 .9.6-3.1"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7.5 8 5.8 8-5.8"/>',
  mailOpen: '<path d="M3 10.5 12 4l9 6.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="m3.5 11 8.5 6 8.5-6"/>',
  flower: '<circle cx="12" cy="5.6" r="2.5"/><circle cx="15.4" cy="9" r="2.5"/><circle cx="12" cy="12.4" r="2.5"/><circle cx="8.6" cy="9" r="2.5"/><circle cx="12" cy="9" r="1"/><path d="M12 14.9V21M12 19c-1.9 0-3.3-1-3.9-2.7M12 18.4c1.6 0 2.9-.8 3.5-2.3"/>',
  rainbow: '<path d="M2.5 17.5a9.5 9.5 0 0 1 19 0"/><path d="M6 17.5a6 6 0 0 1 12 0"/><path d="M9.5 17.5a2.5 2.5 0 0 1 5 0"/>',
  heart: '<path d="M12 20s-7.6-4.6-7.6-10.1A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.6 2.6C19.6 15.4 12 20 12 20z"/>',
  pen: '<path d="m4 20 4.4-1 10.2-10.2a2.1 2.1 0 0 0-3-3L5.4 16 4 20z"/><path d="m14.2 7.2 3 3"/>',
  chat: '<path d="M20 11.4c0 4-3.6 7-8 7-1 0-2-.2-2.9-.5L4 19.6l1.4-3.7A6.6 6.6 0 0 1 4 11.4c0-3.9 3.6-7 8-7s8 3.1 8 7z"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5c.6-3.3 3-5.1 6-5.1s5.4 1.8 6 5.1"/><circle cx="17" cy="9" r="2.5"/><path d="M16.4 14.2c2.4 0 4.1 1.4 4.6 4.1"/>',
  sparkle: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18.5 16v4M16.5 18h4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V13M12 16.5v.1"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5"/>',
  moon: '<path d="M20 14.6A8.2 8.2 0 0 1 9.4 4 8.2 8.2 0 1 0 20 14.6z"/>',
  inbox: '<path d="m3 13 3.1-8h11.8L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  more: '<circle cx="12" cy="5.5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.6" fill="currentColor" stroke="none"/>',
  userPlus: '<circle cx="10" cy="8" r="3.6"/><path d="M3 20c.8-3.8 3.6-5.6 7-5.6 1.6 0 3 .4 4.2 1.1"/><path d="M18 14v6M15 17h6"/>',
  userCheck: '<circle cx="10" cy="8" r="3.6"/><path d="M3 20c.8-3.8 3.6-5.6 7-5.6 1.6 0 3 .4 4.2 1.1"/><path d="m15 17.5 2 2 4-4"/>',
  notebook: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M9 3.5v17M12 8.5h4M12 12h4"/>',
  share: '<path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M5 12.5v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
  download: '<path d="M12 4v11M8 11l4 4 4-4"/><path d="M5 19.5h14"/>',
  leaf: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19 13 11"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.8 3.6-5.6 7-5.6s6.2 1.8 7 5.6"/>',
  send: '<path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  album: '<rect x="3" y="6" width="14" height="14" rx="2.5"/><path d="M7 3h11.5A2.5 2.5 0 0 1 21 5.5V17"/><path d="m3.5 17 4-4 3 3 2-2 4 4"/><circle cx="12.5" cy="10" r="1.4"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23"/><path d="M4 20.5V5.5M20 18v3H6.5"/><path d="M12 7.5c-1 0-1.7.8-1.7 1.7S11 11 12 12c1-1 1.7-1.9 1.7-2.8S13 7.5 12 7.5z"/>',
  brush: '<path d="M14.5 4.5 19.5 9.5 11 18l-5-5z"/><path d="M6 13c-2 0-3 1.5-3 3.5 0 1-.5 2-1 2.5 3 .5 6-1 6-4"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.2-1.6-1.2-2.8 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M21.5 12h-2M4.5 12h-2M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4M18.7 18.7l-1.4-1.4M6.7 6.7 5.3 5.3"/>',
  cloud: '<path d="M7 18.5h10a4 4 0 0 0 .6-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 7 18.5z"/>',
  rain: '<path d="M7 14.5h10a3.6 3.6 0 0 0 .5-7.2 5 5 0 0 0-9.6 1.3A3 3 0 0 0 7 14.5z"/><path d="m8 17.5-1 2.5M12 17.5l-1 2.5M16 17.5l-1 2.5"/>',
  drop: '<path d="M12 3.5s-6 6.4-6 10.5a6 6 0 0 0 12 0c0-4.1-6-10.5-6-10.5z"/>',
  tree: '<path d="M12 2.5 6 10h3l-4 5.5h4L5 21h14l-4-5.5h4L15 10h3z"/><path d="M12 21v2"/>',
  lantern: '<path d="M10 3h4M12 3v2"/><rect x="7" y="5" width="10" height="13" rx="4"/><path d="M9 18v2.5h6V18M12 9.5v4"/>',
  bench: '<path d="M3 11h18M4 8h16M5 11v7M19 11v7M3 14.5h18"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1-4.5-4.3 6.1-.8z"/>',
  house: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>',
  gift: '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5V20h14v-7.5M12 8.5V20M12 8.5c-1.5-4-6-4-5-1.5.5 1.2 3 1.5 5 1.5zM12 8.5c1.5-4 6-4 5-1.5-.5 1.2-3 1.5-5 1.5z"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16"/><path d="M4.5 11.5H15a4.5 4.5 0 0 1 0 9h-3"/>',
  eraser: '<path d="m15 4 5 5-9.5 9.5H6L3.5 16z"/><path d="M9.5 9.5l5 5M11 18.5h9"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.1M10 10h.1M13.5 10h.1M17 10h.1M7.5 14h9"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  move: '<path d="M12 3v18M3 12h18M12 3 9.5 5.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  flag: '<path d="M5 21V4.5"/><path d="M5 4.5c4-2 6.5 1.6 11 0v8c-4.5 1.6-7-2-11 0"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4M6 12h10"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.2"/>',
  party: '<path d="m4 20 4.5-12 7.5 7.5z"/><path d="M14 4.5c.3 1.6-.3 2.8-1.6 3.4M19.5 10c-1.6-.3-2.8.3-3.4 1.6M17 3.5v1.6M20.5 6.5h-1.6M9.5 14.5l1.5 1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4.5 17.5 5-4.6 3.6 3.1 2.6-2.2 3.8 3.5"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.4" r="3.4"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12.5 9 5 9-5"/>',
  pin: '<path d="M9 3h6l-1 5 3 3v2H7v-2l3-3z"/><path d="M12 13v8"/>',
};

export function ic(name, size = 18, color = '') {
  return `<svg class="si" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"${color ? ` style="color:${color}"` : ''} aria-hidden="true">${P[name] || P.sparkle}</svg>`;
}

// 터지는 효과용 작은 도형 (채움)
const PARTICLE = {
  snow: () => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8fb3f2" stroke-width="2.2" stroke-linecap="round">${P.snowflake}</svg>`,
  heart: () => `<svg width="18" height="18" viewBox="0 0 24 24"><path d="${P.heart.match(/d="([^"]+)"/)[1]}" fill="#ff9fbb"/></svg>`,
  sparkle: () => `<svg width="16" height="16" viewBox="0 0 24 24"><path d="m12 2 2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" fill="#ffd66b"/></svg>`,
  petal: () => `<svg width="14" height="18" viewBox="0 0 14 18"><ellipse cx="7" cy="9" rx="5" ry="8" fill="#f7a8c4"/></svg>`,
  lilac: () => `<svg width="14" height="18" viewBox="0 0 14 18"><ellipse cx="7" cy="9" rx="5" ry="8" fill="#cdb4ff"/></svg>`,
  dot: () => `<svg width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#a0e7ff"/></svg>`,
};
export const particle = k => (PARTICLE[k] || PARTICLE.sparkle)();

// 파비콘용 눈송이 (data URI)
export const FAVICON = 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#7b74d6" stroke-width="2" stroke-linecap="round">${P.snowflake}</svg>`);
