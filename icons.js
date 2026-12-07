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
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.8 3.6-5.6 7-5.6s6.2 1.8 7 5.6"/>',
  send: '<path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z"/>',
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
