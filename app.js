import { CONFIG } from './config.js';
import { privacyHTML } from './privacy.js';
import { drawWrapped, wrappedSummary } from './wrapped.js';
import { createSupabaseApi, createDemoApi } from './api.js';
import { enableCopyProtection } from './protect.js';
import { ic, particle } from './icons.js';
import { FLOWERS, FLOWER_KEYS } from './flowers.js';
import { createInkPad, drawInk } from './ink.js';
import { CITIES, WX_NAMES, PHASE_NAMES, loadSettings, saveSettings, phaseOf, seasonOf, SEASON_NAMES, currentWeather, startSkyFx } from './weather.js';
import { WD, ymd, fromYmd, addDays, fmtTime, fmtDay, dLabel, parseKoEvent, holidayOf } from './calendar.js';
import { setupMeetings } from './meeting.js';

/* ================= 상수 ================= */
const GIFTS = {
  letter: { icon: 'mail', color: '#8a7bd8', name: '편지', tint: 'lav' },
  flower: { icon: 'flower', color: '#e77fa6', name: '꽃', tint: 'pink' },
  rainbow: { icon: 'rainbow', color: '#6f9be8', name: '무지개', tint: 'sky' },
  heart: { icon: 'heart', color: '#f0739a', name: '하트', tint: 'peach' },
};
const PAPERS = { snow: '눈꽃', blossom: '벚꽃', mint: '민트', lavender: '라벤더', night: '겨울밤' };
const THEMES = { snow: ['눈꽃 들판', 'sky'], blossom: ['벚꽃 언덕', 'pink'], mint: ['민트 숲', 'mint'], lavender: ['라벤더 밭', 'lav'], honey: ['꿀빛 정원', 'butter'] };
const DECOR = { tree: ['트리', '#4fae86'], lantern: ['등불', '#e0a23a'], bench: ['벤치', '#b0866a'], star: ['별', '#e8b93a'], house: ['오두막', '#a98be8'], gift: ['선물상자', '#e77fa6'], snowflake: ['눈결정', '#6f9be8'], heart: ['하트', '#f0739a'] };
const DECOR_MAX = 20;
const AV_COLORS = ['#b9a6f5', '#f5a3c2', '#8fc9f2', '#7fd3ad', '#f4c27a', '#f2a28a'];

/* ================= 유틸 ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rand = (seed, i) => (hash(seed + ':' + i) % 10000) / 10000;
const clock = d => new Date(d).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
const dayLabel = d => new Date(d).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
function ago(d) {
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return '방금';
  if (s < 3600) return Math.floor(s / 60) + '분 전';
  if (s < 86400) return Math.floor(s / 3600) + '시간 전';
  if (s < 86400 * 7) return Math.floor(s / 86400) + '일 전';
  return new Date(d).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
}
function convTime(d) { return sameDay(d, Date.now()) ? clock(d) : new Date(d).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' }); }
// 글 속의 http(s) 주소를 눌러서 열 수 있는 링크로 (나머지는 그대로 이스케이프)
const URL_RE = /\bhttps?:\/\/[^\s<>"'`]+/gi;
function cleanUrl(u) { u = u.replace(/[.,!?;:)\]}'"」』>]+$/, ''); try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } }
function linkify(text) {
  let out = '', last = 0;
  for (const m of String(text ?? '').matchAll(URL_RE)) {
    const href = cleanUrl(m[0]);
    if (!href) continue;
    const shown = m[0].replace(/[.,!?;:)\]}'"」』>]+$/, '');
    out += esc(text.slice(last, m.index)) + `<a class="msg-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer nofollow ugc">${esc(shown)}</a>`;
    last = m.index + shown.length;
  }
  return out + esc(String(text ?? '').slice(last));
}
const firstUrl = text => { for (const m of String(text ?? '').matchAll(URL_RE)) { const u = cleanUrl(m[0]); if (u) return u; } return null; };
const josa = (w, pair) => { const c = String(w).charCodeAt(String(w).length - 1); const has = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0; const [a, b] = pair.split('/'); return w + (has ? a : b); };
const at = l => l.deliver_at || l.created_at; // 받은 사람 기준 도착 시각
const pending = l => l.delivered === false;
const fmtWhen = d => new Date(d).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
const giftLabel = l => l.kind === 'flower' ? (FLOWERS[l.style]?.name || '꽃') : GIFTS[l.kind].name;
const giftColor = l => l.kind === 'flower' ? (FLOWERS[l.style]?.ink || GIFTS.flower.color) : GIFTS[l.kind].color;
const giftIcon = (l, size = 18) => ic(GIFTS[l.kind].icon, size, giftColor(l));
const giftFx = l => ({ letter: ['snow', 'sparkle'], flower: ['petal', 'lilac', 'sparkle'], rainbow: ['dot', 'lilac', 'sparkle'], heart: ['heart', 'sparkle'] })[l.kind];

/* ================= 상태 ================= */
let api;
const S = {
  me: null, profile: null, people: new Map(), letters: [], convs: [], online: new Set(),
  tab: 'garden', mailMode: 'in', mailKind: 'all', friendQuery: '',
  write: { to: null, kind: 'letter', style: 'snow', body: '', mode: 'type', ink: null, when: 'now', at: '' },
  garden: {}, editing: null, album: new Map(), albumMode: 'pinned', albumFriend: null,
  settings: loadSettings(), wx: 'clear', multi: { profiles: [], members: [] },
  chat: { partner: null, group: null, msgs: [], members: [], room: null, typers: new Map(), sentTyping: 0, reply: null, tags: new Map() },
  couples: [], blocked: new Set(), groups: [], timers: new Map(),
  social: { follows: [], close: new Set() }, friendMode: 'all', gb: [], inviteCode: null, invited: 0,
  feed: { mode: null, list: [], more: true, loading: false, loaded: false, seq: 0 }, postMap: new Map(), notifs: [], reqs: [], counts: new Map(), crushes: null,
  live: null, started: false,
};
const person = id => S.people.get(id) || { id, display_name: '알 수 없음', avatar_url: null };
const isActive = () => S.profile?.status === 'active';
// 보낼 수 없을 때 안내: 이용 정지 / 법정대리인 동의 대기
const notActiveMsg = what => S.profile?.status === 'suspended' ? `이용이 정지된 계정이라 ${what} 수 없어요` : `법정대리인 동의가 확인되면 ${what} 수 있어요`;
const isBlocked = id => S.blocked.has(id);
const isOp = id => !!S.admins?.has(id);
const opTag = id => isOp(id) ? `<span class="op-tag" title="Memory Garden 운영자">${ic('lock', 10)} 운영자</span>` : '';
const others = () => [...S.people.values()].filter(p => p.id !== S.me.id && !isBlocked(p.id));
// 팔로우·친한 친구
const followersOf = id => S.social.follows.filter(f => f.followee === id && f.follower !== id && !isBlocked(f.follower) && S.people.has(f.follower)).map(f => f.follower);
const followingOf = id => S.social.follows.filter(f => f.follower === id && f.followee !== id && !isBlocked(f.followee) && S.people.has(f.followee)).map(f => f.followee);
const iFollow = id => S.social.follows.some(f => f.follower === S.me.id && f.followee === id);
const followsMe = id => S.social.follows.some(f => f.follower === id && f.followee === S.me.id);
const isClose = id => S.social.close.has(id);
const byClose = list => list.sort((a, b) => (isClose(b.id) - isClose(a.id)) || a.display_name.localeCompare(b.display_name, 'ko'));
const starMark = id => (isClose(id) ? `<span class="close-star" title="친한 친구">${ic('star', 12)}</span>` : '');
// 짝사랑 표시: 나만 본다. 서로 고른 경우에만 '서로'
const crushOf = id => S.crushes?.find(c => c.target === id);
const crushMark = id => { const c = crushOf(id); return c ? `<span class="crush-mark ${c.mutual ? 'mutual' : ''}" title="${c.mutual ? '서로 좋아해요' : '내 짝사랑 (나만 보여요)'}">${ic('heart', 11)}${c.mutual ? '서로' : ''}</span>` : ''; };
const shownConvs = () => S.convs.filter(c => !isBlocked(c.partner_id)).sort((a, b) => new Date(b.last_at) - new Date(a.last_at));
// 차단 등으로 서버가 거절하면 이유를 드러내지 않고 짧게 알린다
// 서버·브라우저 오류를 사람이 읽을 수 있는 말로 바꾼다. 표·정책 이름 같은 내부 정보는 화면에 내보내지 않는다
function errText(e) {
  const m = String(e?.message ?? e ?? '');
  // 데이터베이스 내부 문구 (사용자가 넣은 값이 섞여 있을 수 있어 먼저 거른다)
  if (/row-level security|permission denied|42501/i.test(m)) return '지금은 할 수 없는 동작이에요';
  if (/duplicate key|23505/i.test(m)) return '이미 처리되었어요';
  if (/violates|constraint|invalid input|22p02|value too long|out of range/i.test(m)) return '입력한 내용을 확인해 주세요';
  if (/[가-힣]/.test(m)) return m.slice(0, 200); // 서비스가 만든 안내 문구는 그대로
  if (/failed to fetch|networkerror|load failed|network request failed|network error|timed? ?out|aborted/i.test(m)) return '인터넷 연결을 확인해 주세요';
  if (/jwt|refresh token|not authenticated|invalid claim|session/i.test(m)) return '로그인이 만료되었어요. 새로고침해 주세요';
  if (/too many|rate limit|429/i.test(m)) return '너무 빨리 시도하고 있어요. 잠시 후 다시 해 주세요';
  if (/payload too large|too large|maximum allowed size|413/i.test(m)) return '파일이 너무 커요';
  if (/mime|content.type|not supported/i.test(m)) return '올릴 수 없는 형식이에요';
  if (/not allowed|forbidden|unauthorized|403/i.test(m)) return '지금은 할 수 없는 동작이에요';
  if (/already exists/i.test(m)) return '이미 처리되었어요';
  if (/not found|404|no rows/i.test(m)) return '찾을 수 없어요. 이미 지워졌을 수 있어요';
  console.warn(e);
  return '문제가 생겼어요. 잠시 후 다시 시도해 주세요';
}
const sendErr = ex => /row-level security|violates/i.test(ex?.message || '') ? '지금은 이 친구에게 보낼 수 없어요' : errText(ex);
// 프로필 사진은 Google 프로필 사진과 이 서비스 저장소의 사진만 그린다 (서버도 같은 규칙으로 막음)
const AV_OK = new RegExp('^(https://lh[3-6]\\.googleusercontent\\.com/|' + CONFIG.SUPABASE_URL.replace(/[.]/g, '\\.') + '/storage/v1/object/public/mg-avatars/|data:image/(webp|jpeg|png);base64,)');

// 기본 캐릭터 (viewBox 0 0 40 40, 배경색 위에 그린다)
const CH_INK = '#3b3350';
const chEyes = (y = 22, dx = 5) => `<circle cx="${20 - dx}" cy="${y}" r="1.7" fill="${CH_INK}"/><circle cx="${20 + dx}" cy="${y}" r="1.7" fill="${CH_INK}"/><circle cx="${20 - dx + .6}" cy="${y - .6}" r=".5" fill="#fff"/><circle cx="${20 + dx + .6}" cy="${y - .6}" r=".5" fill="#fff"/>`;
const chBlush = (y = 25.6, dx = 7.6) => `<ellipse cx="${20 - dx}" cy="${y}" rx="2.1" ry="1.2" fill="#ff8fab" opacity=".55"/><ellipse cx="${20 + dx}" cy="${y}" rx="2.1" ry="1.2" fill="#ff8fab" opacity=".55"/>`;
const chSmile = (y = 25.4) => `<path d="M18.4 ${y}q1.6 1.5 3.2 0" fill="none" stroke="${CH_INK}" stroke-width="1.1" stroke-linecap="round"/>`;
const CHARS = {
  snowman: ['눈사람', `<circle cx="20" cy="40" r="13" fill="#fff"/><circle cx="20" cy="22" r="10.5" fill="#fff"/>
    <rect x="13" y="6.5" width="14" height="8" rx="1.6" fill="${CH_INK}"/><rect x="10" y="13" width="20" height="3" rx="1.5" fill="${CH_INK}"/><rect x="13" y="12" width="14" height="1.6" fill="#e86a8a"/>
    ${chEyes(21.5, 4.2)}<path d="M20 24l5.5 1.3-5.5 1.3z" fill="#f29a4a"/>${chBlush(25.5, 6.6)}
    <path d="M9 31.5q11 4.5 22 0v3.2q-11 4.5-22 0z" fill="#e86a8a"/><rect x="24" y="33" width="3.4" height="7" rx="1.2" fill="#d9557a"/>`],
  bear: ['곰', `<circle cx="10.5" cy="13" r="5" fill="#c8936a"/><circle cx="29.5" cy="13" r="5" fill="#c8936a"/><circle cx="10.5" cy="13" r="2.4" fill="#ecc19a"/><circle cx="29.5" cy="13" r="2.4" fill="#ecc19a"/>
    <ellipse cx="20" cy="24" rx="12.5" ry="11.5" fill="#c8936a"/><ellipse cx="20" cy="27.6" rx="5.4" ry="4.1" fill="#f3d6b8"/>${chEyes(21.5, 5.4)}
    <ellipse cx="20" cy="25.9" rx="1.8" ry="1.25" fill="${CH_INK}"/><path d="M18.6 28.2q1.4 1.1 2.8 0" fill="none" stroke="${CH_INK}" stroke-width="1" stroke-linecap="round"/>${chBlush(26.8, 8.4)}`],
  cat: ['고양이', `<path d="M8.5 19L10 6.5l9 6.5z" fill="#f6f1ea"/><path d="M31.5 19L30 6.5l-9 6.5z" fill="#f6f1ea"/><path d="M10.6 15l.8-5.6 4.2 3.2z" fill="#ffb7c8"/><path d="M29.4 15l-.8-5.6-4.2 3.2z" fill="#ffb7c8"/>
    <ellipse cx="20" cy="24.5" rx="12.8" ry="11.3" fill="#f6f1ea"/><path d="M20 13.4q3.2 0 5 1.8l-2.2 3.4-2.8-1.4-2.8 1.4-2.2-3.4q1.8-1.8 5-1.8z" fill="#f2b36b"/>
    ${chEyes(22.5, 5.2)}<path d="M19 25.3h2l-1 1.1z" fill="#ff8fab"/><path d="M17.8 26.9q1.1 1 2.2 0q1.1 1 2.2 0" fill="none" stroke="${CH_INK}" stroke-width=".9" stroke-linecap="round"/>
    <path d="M6 24.5l6 1M6 28l6-.6M34 24.5l-6 1M34 28l-6-.6" stroke="${CH_INK}" stroke-width=".6" opacity=".45"/>${chBlush(27, 8.2)}`],
  bunny: ['토끼', `<ellipse cx="14.5" cy="10" rx="3.6" ry="9" fill="#fff" transform="rotate(-8 14.5 10)"/><ellipse cx="25.5" cy="10" rx="3.6" ry="9" fill="#fff" transform="rotate(8 25.5 10)"/>
    <ellipse cx="14.5" cy="10.5" rx="1.7" ry="6.2" fill="#ffc3d1" transform="rotate(-8 14.5 10.5)"/><ellipse cx="25.5" cy="10.5" rx="1.7" ry="6.2" fill="#ffc3d1" transform="rotate(8 25.5 10.5)"/>
    <ellipse cx="20" cy="26" rx="12" ry="10.6" fill="#fff"/>${chEyes(24, 5)}<ellipse cx="20" cy="27" rx="1.3" ry=".9" fill="#ff8fab"/><path d="M18.6 28.3q1.4 1.1 2.8 0" fill="none" stroke="${CH_INK}" stroke-width=".9" stroke-linecap="round"/>${chBlush(28.2, 7.8)}`],
  penguin: ['펭귄', `<ellipse cx="20" cy="26" rx="14" ry="14.5" fill="#46507a"/><path d="M20 15.5q-3 0-4.6 2.6-3.9-.4-5 3.6-.8 5.2 1.6 9.3 3.4 5.4 8 5.4t8-5.4q2.4-4.1 1.6-9.3-1.1-4-5-3.6-1.6-2.6-4.6-2.6z" fill="#fff"/>
    ${chEyes(23, 4.6)}<path d="M17.8 25.6h4.4l-2.2 2.4z" fill="#f6a23a"/>${chBlush(27.3, 8)}<path d="M9.6 16.2q.6-9.6 10.4-9.6t10.4 9.6z" fill="#e86a8a"/><rect x="9" y="14.4" width="22" height="3.4" rx="1.7" fill="#f6a5bd"/><circle cx="20" cy="6.4" r="2.6" fill="#fff"/>`],
  chick: ['병아리', `<path d="M20 13q-.6-4.4 1.6-6.4M20 13q1.6-3.4 4.6-4" fill="none" stroke="#f2b33a" stroke-width="1.8" stroke-linecap="round"/>
    <ellipse cx="20" cy="25" rx="12.8" ry="12.4" fill="#ffd95e"/>${chEyes(22.5, 5)}<path d="M17.6 25.2l2.4-1.6 2.4 1.6-2.4 1.8z" fill="#f2922f"/>${chBlush(26.6, 8.2)}
    <path d="M7.6 28q-2.4-2-1.4-5.4 2.6.8 3.6 3" fill="#f6c847"/><path d="M32.4 28q2.4-2 1.4-5.4-2.6.8-3.6 3" fill="#f6c847"/>`],
  fox: ['여우', `<path d="M7 9l4.5 12 8-7.5z" fill="#f08c4a"/><path d="M33 9l-4.5 12-8-7.5z" fill="#f08c4a"/><path d="M9.6 12.6l2.6 6.4 3.4-3.2z" fill="#4a3a44"/><path d="M30.4 12.6l-2.6 6.4-3.4-3.2z" fill="#4a3a44"/>
    <path d="M20 13q9.5 0 12 8.5.8 3.4-2.8 6.2L20 34.5l-9.2-6.8Q7.2 24.9 8 21.5 10.5 13 20 13z" fill="#f08c4a"/>
    <path d="M8.4 23.4q5.4-.4 8.4 3.6L20 34.5l3.2-7.5q3-4 8.4-3.6-.4 2.6-2.4 4.3L20 34.5l-9.2-6.8q-2-1.7-2.4-4.3z" fill="#fff"/>
    ${chEyes(22, 5.2)}<ellipse cx="20" cy="30.8" rx="1.7" ry="1.2" fill="${CH_INK}"/>${chBlush(26.4, 8.6)}`],
  sprout: ['새싹', `<path d="M20 15V8.5" stroke="#4fa86b" stroke-width="1.8" stroke-linecap="round"/><path d="M20 10q-1-5.5-7-5.6.4 5.8 7 5.6z" fill="#7fcf8f"/><path d="M20 9.6q1.2-4.8 6.6-4.6-.6 5-6.6 4.6z" fill="#9ee0a6"/>
    <ellipse cx="20" cy="26" rx="12.4" ry="11.4" fill="#fff6dc"/>${chEyes(24, 5)}${chSmile(27)}${chBlush(27.6, 7.8)}`],
};
const CHAR_COLORS = { sky: '#8fc9f2', pink: '#f5a3c2', lav: '#b9a6f5', mint: '#7fd3ad', butter: '#f4c27a', peach: '#f2a28a', snow: '#dfe7f7', night: '#4b4a7a' };
const CHAR_KEYS = Object.keys(CHARS);
// 사진이 없으면 사람마다 정해지는 기본 캐릭터, 'mg:<캐릭터|letter>:<색>' 이면 고른 캐릭터(또는 이름 첫 글자)
function charOf(p) {
  const m = /^mg:([a-z]+):([a-z]+)$/.exec(p?.avatar_url || '');
  if (m && (Object.hasOwn(CHARS, m[1]) || m[1] === 'letter') && Object.hasOwn(CHAR_COLORS, m[2])) return { c: m[1], col: m[2], picked: true };
  const h = hash(p?.id || '?');
  return { c: CHAR_KEYS[(h >>> 5) % CHAR_KEYS.length], col: Object.keys(CHAR_COLORS)[h % 6], picked: false };
}
const charSVG = c => `<svg viewBox="0 0 40 40" aria-hidden="true">${CHARS[c][1]}</svg>`;
function avatar(p, cls = '') {
  const on = S.online.has(p.id) && p.id !== S.me?.id ? ' online' : '';
  const url = typeof p.avatar_url === 'string' && AV_OK.test(p.avatar_url) ? p.avatar_url : null;
  if (url) return `<span class="avatar${on} ${cls}" data-uid="${esc(p.id)}" style="background:${AV_COLORS[hash(p.id) % AV_COLORS.length]}"><img src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="lazy"></span>`;
  const ch = charOf(p);
  return `<span class="avatar${on} ${cls}${ch.c === 'letter' ? '' : ' char'}" data-uid="${esc(p.id)}" style="background:${CHAR_COLORS[ch.col]}">${ch.c === 'letter' ? esc((p.display_name || '?').trim().slice(0, 1)) : charSVG(ch.c)}</span>`;
}
// 프로필 카드 배경
const COVERS = {
  snow: ['눈 내리는 밤', 'radial-gradient(circle at 20% 30%, #fff 0 1.4px, transparent 2px) 0 0/34px 34px, radial-gradient(circle at 70% 70%, rgba(255,255,255,.6) 0 1.2px, transparent 1.8px) 0 0/22px 22px, linear-gradient(160deg, #5a63b8, #9a8fe0)'],
  blossom: ['벚꽃', 'radial-gradient(circle at 30% 40%, rgba(255,255,255,.7) 0 2.2px, transparent 2.8px) 0 0/30px 30px, linear-gradient(135deg, #ffd6e4, #f6a9c5 60%, #e5bdf3)'],
  sky: ['맑은 하늘', 'radial-gradient(ellipse 34px 12px at 25% 40%, rgba(255,255,255,.9) 98%, transparent) 0 0/140px 70px, linear-gradient(180deg, #8ecbf8, #d9efff)'],
  mint: ['민트 숲', 'radial-gradient(circle at 50% 50%, rgba(255,255,255,.35) 0 3px, transparent 3.5px) 0 0/26px 26px, linear-gradient(135deg, #c3f1dd, #79cfa6)'],
  sunset: ['노을', 'linear-gradient(160deg, #ffbf8f, #f590b2 55%, #a68ef0)'],
  aurora: ['오로라', 'linear-gradient(160deg, #262b5e, #33688c 45%, #6edfb6 75%, #b9a6f5)'],
  star: ['별빛', 'radial-gradient(circle at 15% 25%, #fff6c4 0 1.3px, transparent 1.8px) 0 0/40px 40px, radial-gradient(circle at 60% 75%, rgba(255,255,255,.7) 0 1px, transparent 1.5px) 0 0/26px 26px, linear-gradient(180deg, #1f2350, #47438a)'],
  cocoa: ['코코아', 'radial-gradient(circle at 50% 50%, rgba(255,255,255,.3) 0 2px, transparent 2.6px) 0 0/24px 24px, linear-gradient(135deg, #f4dcc5, #c79876)'],
};
const coverOf = p => (COVERS[p?.cover] ? p.cover : Object.keys(COVERS)[(hash(p?.id || '?') >>> 9) % Object.keys(COVERS).length]);
const coverCSS = p => `background:${COVERS[coverOf(p)][1]}`;
// 프사 고르기: 캐릭터·이름 첫 글자 + 색, 또는 사진 올리기 / Google 사진 / 자동
// done(v): v = 'mg:..' 토큰 | null(자동) | 'upload' | 'google' | undefined(돌아가기)
function openAvatarPicker({ who, google = false, done }) {
  const cur = charOf(who);
  let c = cur.c, col = cur.col;
  const body = openModal(`<h2>${ic('sparkle', 22, '#7b74d6')} 프로필 사진</h2>
    <div class="ap-prev" id="apPrev"></div>
    <p class="ap-label">캐릭터</p>
    <div class="ap-chars" role="radiogroup" aria-label="캐릭터">${[...CHAR_KEYS, 'letter'].map(k => `<button type="button" class="ap-char" data-c="${k}" role="radio" title="${k === 'letter' ? '이름 첫 글자' : CHARS[k][0]}" aria-label="${k === 'letter' ? '이름 첫 글자' : CHARS[k][0]}"></button>`).join('')}</div>
    <p class="ap-label">배경색</p>
    <div class="ap-cols" role="radiogroup" aria-label="배경색">${Object.entries(CHAR_COLORS).map(([k, v]) => `<button type="button" class="ap-col" data-col="${k}" role="radio" aria-label="${k}" style="background:${v}"></button>`).join('')}</div>
    <div class="ap-other">
      <button type="button" class="btn ghost sm" data-ap="upload">${ic('camera', 15)} 사진 올리기</button>
      ${google ? `<button type="button" class="btn ghost sm" data-ap="google">${ic('image', 15)} Google 사진</button>` : ''}
      ${cur.picked || who.avatar_url ? `<button type="button" class="btn ghost sm" data-ap="auto">${ic('undo', 15)} 기본(자동)으로</button>` : ''}
    </div>
    <div class="modal-foot"><div class="sub"><button type="button" class="btn ghost sm" id="apBack">‹ 돌아가기</button></div><button type="button" class="btn" id="apOk">${ic('check', 16)} 이걸로 정하기</button></div>`);
  const draw = () => {
    $('#apPrev', body).innerHTML = avatar({ ...who, avatar_url: `mg:${c}:${col}` }, 'huge');
    $$('.ap-char', body).forEach(b => {
      const k = b.dataset.c, on = k === c;
      b.innerHTML = avatar({ id: who.id, display_name: who.display_name, avatar_url: `mg:${k}:${col}` });
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
    });
    $$('.ap-col', body).forEach(b => { const on = b.dataset.col === col; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  };
  draw();
  $$('.ap-char', body).forEach(b => b.addEventListener('click', () => { c = b.dataset.c; draw(); }));
  $$('.ap-col', body).forEach(b => b.addEventListener('click', () => { col = b.dataset.col; draw(); }));
  $$('[data-ap]', body).forEach(b => b.addEventListener('click', () => done(b.dataset.ap === 'auto' ? null : b.dataset.ap)));
  $('#apBack', body).addEventListener('click', () => done(undefined));
  $('#apOk', body).addEventListener('click', () => done(`mg:${c}:${col}`));
}

/* ================= 접속 상태 ================= */
// 접속 중이면 '지금 정원에 있어요', 아니면 사이트를 떠난 시각 기준 '최근 접속 n분 전'
function seenHTML(id, dot = false) {
  if (S.online.has(id)) return (dot ? '<i class="on-dot"></i>' : '') + '지금 정원에 있어요';
  const p = person(id);
  return p.last_seen_at ? '최근 접속 ' + ago(p.last_seen_at) : '';
}
// 화면을 다시 그리지 않고 접속 표시만 바꾼다 (입력 중이던 글·스크롤 유지)
function refreshSeen() {
  $$('[data-seen]').forEach(e => { e.innerHTML = seenHTML(e.dataset.seen, !!e.dataset.dot); });
  $$('.avatar[data-uid]').forEach(a => a.classList.toggle('online', S.online.has(a.dataset.uid) && a.dataset.uid !== S.me?.id));
  $$('[data-online-count]').forEach(e => { e.textContent = others().filter(p => S.online.has(p.id)).length; });
}

/* ================= 상태 메시지 ================= */
// 기분 아이콘과 30자 한마디. 기한(1시간·오늘·일주일·계속)이 지나면 저절로 사라진다
const MOODS = [['sparkle', '신나요'], ['heart', '설레요'], ['sun', '좋아요'], ['cloud', '그저 그래요'], ['rain', '우울해요'], ['moon', '졸려요'], ['book', '공부 중'], ['party', '축하해요'], ['snowflake', '추워요'], ['flower', '쉬는 중']];
const moodOf = p => p && (p.mood_icon || p.mood_text) && (!p.mood_until || new Date(p.mood_until) > Date.now()) ? p : null;
function moodHTML(id) {
  const p = moodOf(id === S.me?.id ? S.profile : S.people.get(id));
  if (!p) return '';
  return `${p.mood_icon ? ic(p.mood_icon, 13) : ''}<span>${esc(p.mood_text || MOODS.find(m => m[0] === p.mood_icon)?.[1] || '')}</span>`;
}
const moodChip = id => `<span class="mood" data-mood="${esc(id)}">${moodHTML(id)}</span>`;
function refreshMood() { $$('[data-mood]').forEach(e => { e.innerHTML = moodHTML(e.dataset.mood); }); }
function openMood() {
  const cur = moodOf(S.profile);
  let icon = cur?.mood_icon || null, dur = 'day';
  const body = openModal(`
    <h2>${ic('smile', 22)} 상태 메시지</h2>
    <p class="note" style="margin:0 0 12px">친구 목록과 대화 화면에 보여요. 정원의 모든 친구가 볼 수 있어요.</p>
    <div class="chips mood-icons">${MOODS.map(([k, n]) => `<button type="button" class="chip ${icon === k ? 'on' : ''}" data-mi="${k}" aria-pressed="${icon === k}">${ic(k, 16)} ${n}</button>`).join('')}</div>
    <div class="field" style="margin-top:14px"><label for="moodText">한마디 <small style="font-weight:400;color:var(--ink-faint)">(골라도 되고 안 써도 돼요)</small></label>
      <input class="input" id="moodText" maxlength="30" value="${esc(cur?.mood_text || '')}" placeholder="예) 귤 까먹으며 겨울잠 준비 중"></div>
    <div class="field" style="margin-top:12px"><span class="label">얼마나 보여 줄까요?</span>
      <div class="chips mood-icons" id="moodDur" style="margin-top:6px">${[['1h', '1시간'], ['day', '오늘 하루'], ['week', '일주일'], ['keep', '계속']].map(([k, n]) => `<button type="button" data-d="${k}" class="chip ${dur === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <div class="modal-foot" style="margin-top:16px">${cur ? '<button type="button" class="btn ghost" id="moodClear">지우기</button>' : ''}<button type="button" class="btn" id="moodSave">${ic('check', 16)} 저장</button></div>`);
  $$('[data-mi]', body).forEach(b => b.addEventListener('click', () => {
    icon = icon === b.dataset.mi ? null : b.dataset.mi;
    $$('[data-mi]', body).forEach(x => { x.classList.toggle('on', x.dataset.mi === icon); x.setAttribute('aria-pressed', x.dataset.mi === icon); });
  }));
  $$('[data-d]', body).forEach(b => b.addEventListener('click', () => { dur = b.dataset.d; $$('[data-d]', body).forEach(x => x.classList.toggle('on', x === b)); }));
  $('#moodSave', body).addEventListener('click', () => {
    const text = $('#moodText', body).value.trim();
    if (!icon && !text) return toast('기분을 고르거나 한마디를 적어 주세요', 'sparkle');
    const end = new Date();
    if (dur === 'day') end.setHours(24, 0, 0, 0);
    saveMood({ mood_icon: icon, mood_text: text || null, mood_until: dur === 'keep' ? null : dur === 'day' ? end.toISOString() : new Date(Date.now() + (dur === '1h' ? 3600e3 : 7 * 86400e3)).toISOString() }, '상태 메시지를 바꿨어요');
  });
  $('#moodClear', body)?.addEventListener('click', () => saveMood({ mood_icon: null, mood_text: null, mood_until: null }, '상태 메시지를 지웠어요'));
}
async function saveMood(patch, msg) {
  try {
    S.profile = await api.updateProfile(patch);
    closeModal(); renderSidebar(); refreshMood();
    toast(msg, 'sparkle');
  } catch (ex) { toast('저장하지 못했어요: ' + esc(errText(ex)), 'alert'); }
}

/* ================= 이펙트 ================= */
function burst(kinds, x = innerWidth / 2, y = innerHeight / 2, n = 14, spread = 160) {
  const fx = $('#fx');
  const list = Array.isArray(kinds) ? kinds : [kinds];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.innerHTML = particle(list[i % list.length]);
    s.style.left = x + 'px'; s.style.top = y + 'px';
    s.style.scale = (.8 + Math.random() * .9).toFixed(2);
    fx.appendChild(s);
    const a = Math.random() * Math.PI * 2, r = spread * (.4 + Math.random() * .8);
    s.animate([
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% + ${Math.sin(a) * r - 40}px)) scale(1) rotate(${Math.random() * 120 - 60}deg)`, opacity: 1, offset: .6 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * r * 1.1}px), calc(-50% + ${Math.sin(a) * r + 60}px)) scale(.8)`, opacity: 0 },
    ], { duration: 1300 + Math.random() * 500, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => s.remove();
  }
}
function flyEnvelope(fromEl, iconHTML) {
  const r = fromEl?.getBoundingClientRect() || { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
  const s = document.createElement('span');
  s.innerHTML = iconHTML;
  s.style.left = r.left + r.width / 2 + 'px'; s.style.top = r.top + r.height / 2 + 'px';
  $('#fx').appendChild(s);
  s.animate([
    { transform: 'translate(-50%,-50%) scale(1) rotate(0)', opacity: 1 },
    { transform: 'translate(120px,-220px) scale(1.2) rotate(-18deg)', opacity: 1, offset: .5 },
    { transform: 'translate(420px,-620px) scale(.4) rotate(20deg)', opacity: 0 },
  ], { duration: 1200, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => s.remove();
}
// 알림(토스트)은 열린 창 위에 보여야 한다. 창(<dialog>)은 화면 맨 위 층에 떠서 body 에 둔 알림이 그 뒤에 가려졌다:
// 알림 상자를 맨 위에 열린 창 안으로 옮기고, 창이 닫히면 그 아래 창이나 body 로 되돌린다
function placeToasts() {
  const box = toast.box ||= document.getElementById('toasts'), m = document.getElementById('modal');
  const host = [...document.querySelectorAll('dialog.ask[open]')].pop() || (m?.open ? m : document.body);
  if (box.parentNode === host) return;
  box.querySelectorAll('.toast:not(.out)').forEach(t => t.classList.add('still')); // 옮기면 등장 효과가 다시 재생되므로 끈다
  host.appendChild(box);
}
function toast(html, icon = 'snowflake', onClick) {
  const t = document.createElement('div');
  t.className = 'toast';
  const tone = { alert: 'peach', lock: 'lav', heart: 'pink', flower: 'pink', mail: 'lav', chat: 'butter', moon: 'lav', link: 'mint', check: 'mint', clock: 'lav', camera: 'pink', layers: 'lav', trash: 'sky', rainbow: 'sky', flag: 'pink', party: 'butter', ban: 'lav', bell: 'butter', userPlus: 'lav', notebook: 'mint', star: 'butter', share: 'sky', download: 'mint' }[icon] || 'sky';
  t.innerHTML = `<span class="e tint-${tone}">${icon.startsWith('<') ? icon : ic(icon, 20)}</span><div>${html}</div>`;
  if (onClick) { t.classList.add('act'); t.addEventListener('click', () => { onClick(); dismiss(); }); } // 누를 수 있는 알림만 터치를 받는다
  placeToasts(); toast.box.appendChild(t);
  const dismiss = () => { t.classList.add('out'); setTimeout(() => t.remove(), 300); };
  setTimeout(dismiss, 4200);
}
function chime() {
  if (S.settings.sound === false) return;
  try {
    const ctx = chime.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    [880, 1318.5].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, ctx.currentTime + i * .09);
      g.gain.linearRampToValueAtTime(.06, ctx.currentTime + i * .09 + .02);
      g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + i * .09 + .5);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * .09); o.stop(ctx.currentTime + i * .09 + .55);
    });
  } catch { /* 소리 없이 진행 */ }
}

/* ================= 브라우저 알림 · 아이콘 배지 ================= */
// 정원 창이 열려 있지만 다른 탭·창을 보고 있을 때 기기 알림으로 알려 준다.
// 알림은 이 기기 안에서만 만들어지며 서버로 보내는 정보는 없다. (사이트를 닫으면 알림도 오지 않음)
const notifySupported = () => 'Notification' in window;
let swReg = null;
async function ensureSW() {
  if (swReg || !('serviceWorker' in navigator) || location.protocol === 'file:') return swReg;
  try { swReg = await navigator.serviceWorker.register('sw.js'); } catch { swReg = null; }
  return swReg;
}
async function enableNotify() {
  if (!notifySupported()) { toast('이 브라우저는 알림을 지원하지 않아요. Chrome·Safari·Edge로 열어 주세요', 'alert'); return false; }
  let perm = Notification.permission;
  if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch { perm = 'denied'; } }
  if (perm !== 'granted') { toast('알림이 차단되어 있어요. 주소창 왼쪽 자물쇠 아이콘에서 알림을 허용해 주세요', 'alert'); return false; }
  await ensureSW();
  toast('이제 다른 창을 보고 있을 때도 알려 드릴게요', 'bell');
  return true;
}
function goTo(go) {
  if (!go) return;
  if (go.t === 'chat') openChat(go.id);
  else if (go.t === 'group') openGroup(go.id);
  else if (go.t === 'letter') openLetter(go.id);
  else if (go.t === 'tab') setTab(go.tab);
  else if (go.t === 'guestbook') openGuestbook(S.me.id);
  else if (go.t === 'notifs') openNotifs();
}
async function notify(title, body, go, tag) {
  if (!S.settings.notify || !notifySupported() || Notification.permission !== 'granted') return;
  if (!document.hidden && document.hasFocus()) return; // 보고 있으면 화면 안의 알림으로 충분
  const opts = { body: S.settings.notifyPreview ? body : '새 소식이 있어요', tag: tag || 'mg', renotify: true, data: { go }, lang: 'ko' };
  try {
    const reg = await ensureSW();
    if (reg) return await reg.showNotification(title, opts);
  } catch { /* 아래 방식으로 */ }
  try {
    const n = new Notification(title, opts);
    n.onclick = () => { focus(); n.close(); goTo(go); };
  } catch { /* 이 브라우저에서는 알림을 띄울 수 없음 */ }
}
/* ---------- 앱으로 설치 (PWA) ---------- */
// 설치 안내는 설정 → 화면에서만 보여 준다. 브라우저가 주는 설치 이벤트를 기억해 두었다가 버튼으로 연다.
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inAppBrowser = () => /KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER\(inapp|DaumApps|everytimeApp/i.test(navigator.userAgent);
addEventListener('beforeinstallprompt', e => { installEvt = e; drawInstallRow(); });
addEventListener('appinstalled', () => { installEvt = null; toast('앱으로 설치했어요. 홈 화면이나 바탕화면의 아이콘으로 열 수 있어요', 'download'); drawInstallRow(); });
function installRowHTML() {
  let desc, btn = '';
  if (isStandalone()) desc = '지금 앱으로 열려 있어요';
  else if (installEvt) { desc = '홈 화면이나 바탕화면에 아이콘을 만들어 앱처럼 열 수 있어요'; btn = `<button type="button" class="btn sm" id="installBtn">${ic('download', 15)} 설치</button>`; }
  else if (inAppBrowser()) desc = '카카오톡 같은 앱 안의 브라우저에서는 설치할 수 없어요. 메뉴에서 "다른 브라우저로 열기"를 눌러 Chrome이나 Safari로 열어 주세요';
  else if (isIOS()) desc = 'Safari 아래쪽 공유 버튼을 누르고 "홈 화면에 추가"를 고르면 앱처럼 쓸 수 있어요';
  else desc = '브라우저 메뉴(⋮)에서 "앱 설치" 또는 "홈 화면에 추가"를 눌러 주세요';
  return `<div class="set-row" id="installRow"><div><b>${ic('download', 16)} 앱으로 설치</b><small>${desc}</small></div>${btn}</div>`;
}
function drawInstallRow() {
  const row = $('#installRow'); if (!row) return;
  row.outerHTML = installRowHTML();
  $('#installBtn')?.addEventListener('click', async () => {
    const ev = installEvt; if (!ev) return drawInstallRow();
    try { await ev.prompt(); await ev.userChoice; }
    catch { toast('브라우저 메뉴(⋮)에서 "앱 설치"를 눌러 주세요', 'download'); }
    installEvt = null; drawInstallRow();
  });
}
navigator.serviceWorker?.addEventListener('message', e => { if (e.data && 'mgGo' in e.data) goTo(e.data.mgGo); });
// 탭 아이콘(파비콘)에 읽지 않은 수를 붙인다. 바탕화면에 설치한 앱이면 앱 아이콘 배지도.
let iconBase = null, iconLast = -1;
function setIconBadge(n) {
  if (n === iconLast) return;
  iconLast = n;
  const link = document.querySelector('link[rel="icon"]');
  if (link) {
    iconBase ||= decodeURIComponent(link.href.replace(/^data:image\/svg\+xml,/, ''));
    const t = n > 9 ? '9+' : String(n);
    const svg = n ? iconBase.replace('</svg>', `<circle cx="18" cy="6" r="6" fill="#f0739a" stroke="#fff" stroke-width="1"/><text x="18" y="8.6" font-size="${t.length > 1 ? 6.5 : 8}" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#fff" stroke="none">${t}</text></svg>`) : iconBase;
    link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
  }
  try { if (n) navigator.setAppBadge?.(n)?.catch?.(() => {}); else navigator.clearAppBadge?.()?.catch?.(() => {}); } catch { /* 지원 안 함 */ }
}

/* 절전 모드: 자동이면 휴대폰, 메모리·코어가 적은 기기, 데이터 절약, '동작 줄이기' 설정에서 켠다 */
function autoLite() {
  const n = navigator;
  return matchMedia('(pointer: coarse)').matches || (n.deviceMemory || 8) <= 2 || (n.hardwareConcurrency || 8) <= 2
    || !!n.connection?.saveData || matchMedia('(prefers-reduced-motion: reduce)').matches;
}
const isLite = () => S.settings.perf === 'save' || (S.settings.perf !== 'full' && autoLite());
function applyPerf() { document.documentElement.classList.toggle('lite', isLite()); snowFx.reset(); }

/* 눈 내리는 배경: 미리 그린 눈송이 그림을 찍기만 한다. 절전 모드면 기기 해상도 1배·초당 30장·눈송이 절반.
   설정을 끄거나, 탭이 숨겨지거나, 숏폼을 보는 동안에는 아예 멈춘다 */
const snowFx = { reset() {}, wake() {} };
function snow() {
  const c = $('#snow'), ctx = c.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1, lite = false, flakes = [], raf = 0, last = 0;
  const sprite = document.createElement('canvas'); sprite.width = sprite.height = 32;
  { const g = sprite.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.42, 'rgba(255,255,255,.85)'); gr.addColorStop(.55, 'rgba(200,205,245,.35)'); gr.addColorStop(1, 'rgba(170,180,240,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); }
  const on = () => S.settings.bgSnow && !document.hidden && !$('#shortsView');
  function size() {
    lite = isLite(); dpr = lite ? 1 : Math.min(2, devicePixelRatio || 1);
    W = c.width = Math.round(innerWidth * dpr); H = c.height = Math.round(innerHeight * dpr);
    c.style.width = innerWidth + 'px'; c.style.height = innerHeight + 'px';
    const n = Math.round(Math.min(lite ? 45 : 110, innerWidth / (lite ? 18 : 12)));
    flakes = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, r: (1 + Math.random() * 2.6) * dpr, s: .3 + Math.random() * .8, w: Math.random() * Math.PI * 2 }));
  }
  function draw(dt) {
    ctx.clearRect(0, 0, W, H);
    for (const f of flakes) {
      f.y += f.s * dpr * dt; f.w += .01 * dt; f.x += Math.sin(f.w) * .4 * dpr * dt;
      if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; }
      const d = f.r * 3.6; ctx.drawImage(sprite, f.x - d / 2, f.y - d / 2, d, d);
    }
  }
  function tick(t) {
    raf = 0;
    if (!on()) { last = 0; return; }
    const gap = lite ? 33 : 15;
    if (!last || t - last >= gap) { draw(last ? Math.min(3, (t - last) / 16.7) : 1); last = t; }
    raf = requestAnimationFrame(tick);
  }
  snowFx.wake = () => {
    if (!on()) { if (raf) cancelAnimationFrame(raf); raf = 0; last = 0; return; }
    if (reduce) return draw(0);
    if (!raf) raf = requestAnimationFrame(tick);
  };
  snowFx.reset = () => { size(); if (reduce) draw(0); snowFx.wake(); };
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(snowFx.reset, 200); });
  document.addEventListener('visibilitychange', snowFx.wake);
  snowFx.reset();
}

/* ================= 모달 ================= */
const modal = $('#modal');
let modalClose = null;
// 창 속 영상·소리를 멈추고 디코더와 메모리를 바로 돌려준다
function unloadModalMedia() {
  $$('#modalBody video, #modalBody audio').forEach(v => { try { v.pause(); if (v.getAttribute('src')) { v.removeAttribute('src'); v.load(); } } catch { /* 무시 */ } });
}
function openModal(html, { wide = false, onClose = null, locked = false } = {}) {
  // 앞 창의 정리(onClose)를 먼저 한다: 열린 창의 내용을 바꿀 때도, 방금 닫아 close 이벤트가 아직 오지 않았을 때도
  if (modalClose) { const f = modalClose; modalClose = null; try { f(); } catch (e) { console.warn(e); } }
  unloadModalMedia();
  $('#modalBody').innerHTML = html;
  modal.classList.toggle('wide', wide);
  modal.dataset.locked = locked ? '1' : '';
  $('.modal-x', modal).hidden = locked;
  modalClose = onClose;
  if (!modal.open) { lockScroll(); modal.showModal(); placeToasts(); }
  return $('#modalBody');
}
function closeModal() { if (modal.open) modal.close(); }
// 팝업이 열려 있는 동안 뒤 화면이 스크롤되지 않도록 고정 (iOS·카톡 브라우저 포함)
let lockedY = null;
function lockScroll() {
  if (lockedY !== null) return;
  lockedY = scrollY;
  document.documentElement.classList.add('modal-lock');
  Object.assign(document.body.style, { position: 'fixed', top: `-${lockedY}px`, left: '0', right: '0' });
}
function unlockScroll() {
  if (lockedY === null) return;
  const y = lockedY; lockedY = null;
  document.documentElement.classList.remove('modal-lock');
  Object.assign(document.body.style, { position: '', top: '', left: '', right: '' });
  scrollTo({ top: y, behavior: 'instant' });
}
modal.addEventListener('close', () => {
  if (modal.open) return; // 닫자마자 다른 창이 열렸다: 앞 창 정리는 openModal 이 이미 했고, 스크롤 잠금은 그대로 둔다
  placeToasts(); // 창 안에 있던 알림은 아래 창이나 body 로
  if (!$('#shortsView')) unlockScroll(); // 숏폼 보기가 열려 있으면 잠금은 숏폼이 계속 쓴다
  const f = modalClose; modalClose = null; f?.();
  unloadModalMedia();
});
modal.addEventListener('cancel', e => { if (modal.dataset.locked) e.preventDefault(); });
$('.modal-x', modal).addEventListener('click', closeModal);
modal.addEventListener('click', e => { if (e.target === modal && !modal.dataset.locked) closeModal(); });

/* 확인 팝업: 브라우저 기본 확인창(confirm·alert·prompt) 대신 사이트 안에서 띄운다.
   ask({ title, text, ok, cancel, danger, icon, input }) → 확인 true / 취소 false (input 이 있으면 입력값, 취소 null) */
function ask({ title = '', text = '', ok = '확인', cancel = '취소', danger = false, icon = null, input = null, alert = false } = {}) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'ask';
    const lines = String(text).split('\n');
    const html = [];
    let list = [];
    const flush = () => { if (list.length) { html.push(`<ul>${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`); list = []; } };
    for (const l of lines) { if (l.startsWith('· ')) list.push(l.slice(2)); else { flush(); if (l.trim()) html.push(`<p>${esc(l)}</p>`); } }
    flush();
    const ico = icon || (danger ? 'alert' : alert ? 'check' : 'info');
    d.innerHTML = `<form method="dialog" class="ask-in">
        <span class="ask-ic ${danger ? 'danger' : ''}">${ic(ico, 24)}</span>
        ${title ? `<h3>${esc(title)}</h3>` : ''}
        <div class="ask-text">${html.join('')}</div>
        ${input ? `<input class="input" name="v" autocomplete="off" placeholder="${esc(input.placeholder || '')}" value="${esc(input.value || '')}" ${input.readonly ? 'readonly' : ''}>` : ''}
        <div class="ask-acts">${alert ? '' : `<button type="button" class="btn ghost" value="no">${esc(cancel)}</button>`}<button class="btn ${danger ? 'danger' : ''}" value="ok" ${input?.match ? 'disabled' : ''}>${esc(ok)}</button></div>
      </form>`;
    document.body.appendChild(d);
    const own = lockedY === null; lockScroll();
    const field = $('input[name=v]', d), okBtn = $('[value=ok]', d);
    let result = alert ? true : input ? null : false;
    if (field && input.match) field.addEventListener('input', () => { okBtn.disabled = field.value.trim() !== input.match; });
    $('[value=no]', d)?.addEventListener('click', () => d.close());
    $('form', d).addEventListener('submit', e => {
      e.preventDefault();
      if (okBtn.disabled) return;
      result = field ? field.value : true; d.close();
    });
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { d.remove(); placeToasts(); if (own && !modal.open) unlockScroll(); resolve(result); });
    d.showModal(); placeToasts();
    if (field) { field.focus(); if (input.readonly) field.select(); } else okBtn.focus();
  });
}
/* 고르기 팝업: 휴대폰 기본 선택창(select) 대신 사이트 안에서 목록을 띄운다.
   pick({ title, options: [{ v, label, html?, sub? }], value, search }) → 고른 값 / 취소 null */
function pick({ title = '', icon = 'check', options = [], value = null, search = false, empty = '고를 수 있는 항목이 없어요' } = {}) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'ask pick';
    d.innerHTML = `<div class="ask-in">
        <div class="pick-head"><span class="ask-ic sm">${ic(icon, 18)}</span><h3>${esc(title)}</h3><button type="button" class="pick-x" aria-label="닫기">${ic('x', 16)}</button></div>
        ${search ? '<input class="input" type="search" placeholder="이름으로 찾기" autocomplete="off" aria-label="이름으로 찾기">' : ''}
        <div class="pick-list" role="listbox">${options.map(o => `${o.group ? `<p class="pick-group" aria-hidden="true">${esc(o.group)}</p>` : ''}<button type="button" role="option" class="pick-opt ${o.v === value ? 'on' : ''}" aria-selected="${o.v === value}" data-v="${esc(o.v)}" data-name="${esc(String(o.label).toLowerCase())}">
            ${o.html || ''}<span class="pick-txt"><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>${o.v === value ? ic('check', 18) : ''}</button>`).join('') || `<p class="note">${esc(empty)}</p>`}
          <p class="note pick-none" hidden>찾는 항목이 없어요</p></div>
      </div>`;
    document.body.appendChild(d);
    const own = lockedY === null; lockScroll();
    let result = null;
    const q = $('input[type=search]', d);
    q?.addEventListener('input', () => {
      const t = q.value.trim().toLowerCase(); let n = 0;
      $$('.pick-opt', d).forEach(b => { b.hidden = !!t && !b.dataset.name.includes(t); n += !b.hidden; });
      $('.pick-none', d).hidden = n > 0;
    });
    $$('.pick-opt', d).forEach(b => b.addEventListener('click', () => { result = b.dataset.v; d.close(); }));
    $('.pick-x', d).addEventListener('click', () => d.close());
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { d.remove(); placeToasts(); if (own && !modal.open) unlockScroll(); resolve(result); });
    d.showModal(); placeToasts();
    ($('.pick-opt.on', d) || q || $('.pick-opt', d))?.focus();
    $('.pick-opt.on', d)?.scrollIntoView({ block: 'center' });
  });
}
/* 날짜·시각 고르기 팝업 (휴대폰 기본 달력 대신)
   pickDateTime({ value: 'YYYY-MM-DDTHH:MM', min: Date, max: Date }) → 'YYYY-MM-DDTHH:MM' / 취소 null */
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
function pickDateTime({ title = '도착할 날짜와 시각', value = '', min = new Date(), max = new Date(Date.now() + 365 * 86400000) } = {}) {
  return new Promise(resolve => {
    const ceil5 = d => { const x = new Date(d); x.setSeconds(0, 0); x.setMinutes(Math.ceil(x.getMinutes() / 5) * 5); return x; };
    let sel = value && !isNaN(new Date(value)) ? new Date(value) : ceil5(new Date(Math.max(min.getTime(), Date.now() + 60 * 60000)));
    let view = new Date(sel.getFullYear(), sel.getMonth(), 1);
    const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const d = document.createElement('dialog');
    d.className = 'ask pick dt';
    document.body.appendChild(d);
    const draw = () => {
      const y = view.getFullYear(), mo = view.getMonth();
      const first = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
      const canPrev = new Date(y, mo, 0) >= dayStart(min), canNext = new Date(y, mo + 1, 1) <= max;
      const cells = [];
      for (let i = 0; i < first; i++) cells.push('<span></span>');
      for (let n = 1; n <= days; n++) {
        const day = new Date(y, mo, n), off = day < dayStart(min) || day > max;
        const on = sel.getFullYear() === y && sel.getMonth() === mo && sel.getDate() === n;
        const today = dayStart(new Date()).getTime() === day.getTime();
        const special = (mo === 11 && n === 31) || (mo === 0 && n === 1);
        cells.push(`<button type="button" class="dt-day ${on ? 'on' : ''} ${today ? 'today' : ''} ${special ? 'special' : ''} ${day.getDay() === 0 ? 'sun' : day.getDay() === 6 ? 'sat' : ''}" data-day="${n}" ${off ? 'disabled' : ''}>${n}</button>`);
      }
      const h = sel.getHours(), pm = h >= 12, h12 = h % 12;
      const mins = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
      if (!mins.includes(sel.getMinutes())) mins.push(sel.getMinutes());
      const keep = $('.dt-body', d)?.scrollTop || 0;
      const bad = sel < min ? `지금부터 5분 뒤부터 예약할 수 있어요` : sel > max ? '1년 안으로만 예약할 수 있어요' : '';
      d.innerHTML = `<div class="ask-in">
        <div class="pick-head"><span class="ask-ic sm">${ic('calendar', 18)}</span><h3>${esc(title)}</h3><button type="button" class="pick-x" aria-label="닫기">${ic('x', 16)}</button></div>
        <div class="dt-body">
          <div class="dt-month"><button type="button" class="pick-x" data-mv="-1" aria-label="이전 달" ${canPrev ? '' : 'disabled'}>‹</button><b>${y}년 ${mo + 1}월</b><button type="button" class="pick-x" data-mv="1" aria-label="다음 달" ${canNext ? '' : 'disabled'}>›</button></div>
          <div class="dt-grid">${WEEK.map((w, i) => `<i class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</i>`).join('')}${cells.join('')}</div>
          <div class="dt-label">${ic('clock', 14)} 시각</div>
          <div class="seg dt-ampm"><button type="button" data-pm="0" class="${pm ? '' : 'on'}">오전</button><button type="button" data-pm="1" class="${pm ? 'on' : ''}">오후</button></div>
          <div class="dt-chips">${[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(x => `<button type="button" data-h="${x % 12}" class="${x % 12 === h12 ? 'on' : ''}">${x}시</button>`).join('')}</div>
          <div class="dt-chips">${mins.map(x => `<button type="button" data-m="${x}" class="${x === sel.getMinutes() ? 'on' : ''}">${pad2(x)}분</button>`).join('')}</div>
        </div>
        <p class="dt-sum ${bad ? 'bad' : ''}">${bad ? esc(bad) : `<b>${esc(fmtWhen(sel))}</b>에 도착해요`}</p>
        <div class="ask-acts"><button type="button" class="btn ghost" data-no>취소</button><button type="button" class="btn" data-ok ${bad ? 'disabled' : ''}>이 시각으로</button></div>
      </div>`;
      $('.dt-body', d).scrollTop = keep;
      const set = fn => { const x = new Date(sel); fn(x); sel = x; draw(); };
      $$('[data-mv]', d).forEach(b => b.addEventListener('click', () => { view = new Date(y, mo + +b.dataset.mv, 1); draw(); }));
      $$('[data-day]', d).forEach(b => b.addEventListener('click', () => set(x => x.setFullYear(y, mo, +b.dataset.day))));
      $$('[data-pm]', d).forEach(b => b.addEventListener('click', () => set(x => x.setHours(x.getHours() % 12 + (+b.dataset.pm ? 12 : 0)))));
      $$('[data-h]', d).forEach(b => b.addEventListener('click', () => set(x => x.setHours(+b.dataset.h + (x.getHours() >= 12 ? 12 : 0)))));
      $$('[data-m]', d).forEach(b => b.addEventListener('click', () => set(x => x.setMinutes(+b.dataset.m))));
      $('.pick-head .pick-x', d).addEventListener('click', () => d.close());
      $('[data-no]', d).addEventListener('click', () => d.close());
      $('[data-ok]', d).addEventListener('click', () => { result = toLocalInput(sel); d.close(); });
    };
    let result = null;
    const own = lockedY === null; lockScroll();
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { d.remove(); placeToasts(); if (own && !modal.open) unlockScroll(); resolve(result); });
    draw();
    d.showModal(); placeToasts();
    $('[data-ok]', d)?.focus();
  });
}
const pickBtn = (attrs, label, placeholder = false) => `<button type="button" class="input pick-btn ${placeholder ? 'ph' : ''}" ${attrs}><span>${label}</span>${ic('chevron', 16)}</button>`;

/* ================= 푸터: 버전 · 개인정보 ================= */
let snowMade = 0;
function openVersion(e) {
  const b = e?.currentTarget?.getBoundingClientRect();
  if (b) burst(['snow', 'sparkle', 'petal', 'heart'], b.left + b.width / 2, b.top, 16, 120);
  const body = openModal(`
    <div class="ver-hero">
      <button class="ver-badge" type="button" id="verBadge" aria-label="눈송이 만들기"><span>v${esc(CONFIG.VERSION)}</span></button>
      <h2 style="margin-top:12px">Memory Garden ${esc(CONFIG.VERSION)}</h2>
      <p style="margin:0;color:var(--ink-faint);font-size:14px">2026년 12월 · 회의와 간단해진 옆 메뉴</p>
    </div>
    <ul class="ver-list">
      <li><span class="c tint-lav">${ic('lock', 16)}</span>보안 점검 마무리: 정지된 계정은 실시간 신호(입력 중 표시·통화 연결)를 보낼 수 없고, 서로 차단한 사이에는 1:1 '입력 중…' 표시도 오가지 않아요</li>
      <li><span class="c tint-sky">${ic('meet', 16)}</span>회의: 대화방 위 '회의' 버튼으로 시작. 영상·음성 통화(최대 6명), 안건 체크, 투표(2~6개 선택지), 함께 쓰는 회의록. 카메라·마이크는 참여할 때만 허락을 물어요</li>
      <li><span class="c tint-lav">${ic('menu', 16)}</span>옆 메뉴 간단히: 자주 쓰는 다섯 곳만 크게, 글쓰기·앨범·방명록은 아래 작은 칸으로, 설정·문의하기는 맨 아래로</li>
      <li><span class="c tint-sky">${ic('pen', 16)}</span>보내기 미리보기를 쓰는 칸으로 착각하지 않게: '쓸 수 없어요' 표시, 빈 미리보기 문구 바꾸기, 미리보기를 누르면 편지 내용 칸으로 이동</li>
      <li><span class="c tint-pink">${ic('sparkle', 16)}</span>버튼·선택된 메뉴의 보라→분홍 그라데이션을 더 은은하게</li>
      <li><span class="c tint-mint">${ic('check', 16)}</span>고친 문제: 좁은 화면에서 대화방 위 버튼이 넘치던 문제, 옆 메뉴를 연 채로 뜬 알림이 메뉴 뒤에 가려지던 문제</li>
    </ul>
    <details class="ver-old"><summary>version 1.3.3 · 문의하기, 정원 타임랩스와 보안 강화</summary>
    <ul class="ver-list">
      <li><span class="c tint-butter">${ic('snow', 16)}</span>로딩 화면: 처음 열 때 정원을 다 불러올 때까지 눈송이 로딩 표시를 보여 주고, 빈 화면이나 로그인 화면이 잠깐 비치지 않게 했어요</li>
      <li><span class="c tint-butter">${ic('mail', 16)}</span>문의하기: 옆 메뉴·설정·화면 아래 '문의하기'에서 오류·제안·계정 문의를 운영자에게 보내고, 답변은 [내 문의]에서 확인 (앱 정보는 고를 때만 함께)</li>
      <li><span class="c tint-pink">${ic('play', 16)}</span>정원 타임랩스: 정원에 핀 마음을 받은 순서대로 다시 피워 보기 (정원의 날씨·꾸미기 버튼 옆 '타임랩스' 버튼)</li>
      <li><span class="c tint-mint">${ic('lock', 16)}</span>보안 강화: 허락한 스크립트·연결만 쓰도록 보안 정책(CSP) 적용, 다른 사이트 안에 넣어 누르게 하는 공격 차단, 오류 문구에서 내부 정보 빼기</li>
      <li><span class="c tint-lav">${ic('check', 16)}</span>고친 문제: 프로필에서 게시물·숏폼을 눌러도 열리지 않거나 창 뒤에 가려지던 문제, 게시물의 작은따옴표(')가 #39 해시태그로 보이던 문제, 가입 화면에서 뒤로 가기를 누르면 빈 화면이 되던 문제, 창을 이어 열거나 불러오는 중에 창을 바꿀 때 뒤 화면이 스크롤되거나 오류가 나고 사진·영상 미리보기 메모리가 남던 문제, 창이나 숏폼을 보는 동안 알림이 뒤에 가려지던 문제, 휴대폰 프로필의 팔로우·대화·편지 버튼 글자가 한 글자씩 줄바꿈되던 문제</li>
      <li><span class="c tint-sky">${ic('calendar', 16)}</span>그동안 더해진 것: 피드(사진 게시물·숏폼)와 알림, 캘린더와 일정 알림, 대화방 /일정추가, 짝사랑, 절전 모드, 휴대폰 뒤로 가기, iPhone 화면 다듬기</li>
    </ul></details>
    <details class="ver-old"><summary>version 1.2.2 · 안전 업데이트</summary>
    <ul class="ver-list">
      <li><span class="c tint-lav">${ic('ban', 16)}</span>차단: 대화방 오른쪽 위 버튼이나 신고할 때 함께. 서로 메시지·편지·선물·눈뭉치를 보낼 수 없고 목록에서 숨겨져요. 설정에서 해제</li>
      <li><span class="c tint-butter">${ic('bell', 16)}</span>브라우저 알림: 다른 탭·창을 보고 있어도 새 메시지·편지를 알려 줘요 (설정 → 알림)</li>
      <li><span class="c tint-pink">${ic('mail', 16)}</span>탭 아이콘에 읽지 않은 수 표시</li>
      <li><span class="c tint-sky">${ic('info', 16)}</span>확인 창과 고르기 칸(지역, 커플 신청 친구, 예약 날짜·시각)을 휴대폰 기본 창 대신 정원 안의 팝업으로</li>
      <li><span class="c tint-mint">${ic('lock', 16)}</span>보안 강화: 눈뭉치 보낸 사람 위조 차단, 실시간 채널은 가입자만, 프로필 사진 주소 제한, 도배 방지</li>
    </ul></details>
    <details class="ver-old"><summary>version 1.1.0 · 패치 III</summary>
    <ul class="ver-list">
      <li><span class="c tint-lav">${ic('menu', 16)}</span>사이드바: 왼쪽 메뉴로 탭 이동 (휴대폰은 왼쪽 위 메뉴 버튼). 설정에서 위쪽 가로 탭으로 바꿀 수 있어요</li>
      <li><span class="c tint-sky">${ic('settings', 16)}</span>설정 메뉴: 화면·정원·커플 공개·계정을 한곳에서</li>
      <li><span class="c tint-butter">${ic('party', 16)}</span>새해 카운트다운: 남은 시간, 마지막 10초, 0시 축하 효과</li>
      <li><span class="c tint-pink">${ic('heart', 16)}</span>커플 공개: 서로 동의하면 "A와 B님이 커플이에요"로 친구들에게 보여요</li>
      <li><span class="c tint-peach">${ic('flag', 16)}</span>대화 신고: 대화방 오른쪽 위 깃발 버튼</li>
      <li><span class="c tint-mint">${ic('check', 16)}</span>편지함에서 앨범 핀과 도착 시각이 겹치던 문제 수정</li>
    </ul></details>
    <details class="ver-old"><summary>version 1.0.4 · 연말 결산</summary>
    <ul class="ver-list">
      <li><span class="c tint-pink">${ic('sparkle', 16)}</span>올해의 정원 결산: 주고받은 편지·꽃·무지개·하트, 가장 많이 이야기한 친구, 가장 따뜻했던 달, 꽃 도감을 한 장으로 (정원 탭, 12월~1월)</li>
      <li><span class="c tint-mint">${ic('image', 16)}</span>결산 카드를 이미지로 저장하거나 공유하기</li>
      <li><span class="c tint-lav">${ic('lock', 16)}</span>팝업이 열려 있을 때 뒤 화면이 스크롤되던 문제 수정</li>
    </ul></details>
    <details class="ver-old"><summary>version 1.0.3 · 대화 업데이트</summary>
    <ul class="ver-list">
      <li><span class="c tint-pink">${ic('image', 16)}</span>채팅 사진 보내기: + 버튼으로 한 번에 10장까지</li>
      <li><span class="c tint-mint">${ic('link', 16)}</span>링크 보내기: + 버튼 → 링크, 메시지·편지 속 주소는 눌러서 열기</li>
      <li><span class="c tint-sky">${ic('clock', 16)}</span>최근 접속: 사이트를 나간 시각 기준으로, 다시 들어오면 바로 '정원에 있어요'</li>
      <li><span class="c tint-lav">${ic('chat', 16)}</span>대화창 스크롤·입력창 흔들림 수정, 휴대폰 화면 넘침 수정</li>
      <li><span class="c tint-butter">${ic('lock', 16)}</span>개인정보 처리방침 1.1.0: 사진·링크·프로필 사진 항목 반영</li>
    </ul></details>
    <details class="ver-old"><summary>version 1.0.2 · 프로필 업데이트</summary>
    <ul class="ver-list">
      <li><span class="c tint-pink">${ic('camera', 16)}</span>프로필 사진 바꾸기: 내 사진 올리기, Google 사진으로 되돌리기</li>
      <li><span class="c tint-lav">${ic('layers', 16)}</span>멀티프로필: 고른 친구에게만 다른 이름·사진·소개 보여주기 (친구에게는 표시되지 않아요)</li>
    </ul></details>
    <details class="ver-old"><summary>version 1.0.1 · 패치 2</summary>
    <ul class="ver-list">
      <li><span class="c tint-lav">${ic('clock', 16)}</span>예약 편지: 12월 31일 밤, 새해 0시처럼 원하는 시각에 도착</li>
      <li><span class="c tint-mint">${ic('brush', 16)}</span>나만의 정원 꾸미기: 테마, 장식 놓기, 끌어서 자리 옮기기</li>
      <li><span class="c tint-pink">${ic('album', 16)}</span>추억앨범: 편지 담아두기와 메모, 친구별 기록</li>
      <li><span class="c tint-butter">${ic('book', 16)}</span>꽃 도감: 12가지 꽃과 꽃말 모으기</li>
      <li><span class="c tint-peach">${ic('pen', 16)}</span>손글씨 편지: 손가락이나 펜으로 직접 쓰기</li>
      <li><span class="c tint-sky">${ic('moon', 16)}</span>실시간 정원: 낮과 밤, 비 오면 물방울, 눈 오면 겨울 정원, 밤 반딧불(설정에서 켜고 끄기)</li>
      <li><span class="c tint-lav">${ic('chat', 16)}</span>메시지 목록이 위아래로 밀리지 않던 문제 수정</li>
    </ul></details>
    <details class="ver-old"><summary>version 1.0.0 · 첫 번째 겨울</summary>
    <ul class="ver-list">
      <li><span class="c tint-lav">${ic('mail', 16)}</span>디지털 편지함: 받은 편지·보낸 편지, 읽음 표시</li>
      <li><span class="c tint-pink">${ic('flower', 16)}</span>꽃·무지개·하트 선물과 나만의 파스텔 정원</li>
      <li><span class="c tint-butter">${ic('chat', 16)}</span>실시간 1:1 메시지, 읽음 1 표시, 입력 중 표시</li>
      <li><span class="c tint-mint">${ic('users', 16)}</span>접속 중인 친구 표시, 눈뭉치 콕 찌르기</li>
      <li><span class="c tint-sky">${ic('lock', 16)}</span>Google 로그인, 행 단위 접근 제어(RLS)</li>
    </ul></details>
    <p class="ver-count" id="verCount">가운데 배지를 눌러 눈송이를 만들어 보세요</p>`);
  $('#verBadge', body).addEventListener('click', ev => {
    snowMade++;
    const r = ev.currentTarget.getBoundingClientRect();
    burst(['snow', 'snow', 'sparkle', 'dot'], r.left + r.width / 2, r.top + r.height / 2, 12, 140);
    $('#verCount', body).textContent = `지금까지 눈송이 ${snowMade * 12}개를 만들었어요`;
  });
}
function openPrivacy() { openModal(privacyHTML(), { wide: true }); }

/* ---------- 문의하기 ----------
   로그인한 회원은 앱 안에서 보내 서버에 저장된다(운영자가 관리자 화면 → 문의에서 보고 답한다).
   로그인 전에는 운영자 메일로 보낼 메일을 채워 열어 주고, 메일 앱이 없으면 내용을 복사한다 */
const CONTACT_KINDS = [['bug', '오류·버그', 'alert'], ['idea', '기능 제안', 'sparkle'], ['account', '계정·개인정보', 'lock'], ['safety', '신고·안전', 'flag'], ['etc', '기타', 'chat']];
const INQ_STATUS = { open: ['접수', 'bad'], reviewing: ['확인 중', 'wait'], closed: ['답변 완료', 'ok'] };
const kindName = k => (CONTACT_KINDS.find(x => x[0] === k) || [k, '기타'])[1];
const contactDraft = { kind: 'bug', text: '', info: true };
function contactMeta() {
  return { app: `${CONFIG.SERVICE_NAME} ${CONFIG.VERSION}`, screen: `${innerWidth}x${innerHeight}${matchMedia('(display-mode: standalone)').matches ? ' (설치한 앱)' : ''}`, browser: navigator.userAgent.slice(0, 300) };
}
function contactMail() {
  const lines = [contactDraft.text.trim(), ''];
  if (contactDraft.info) { const m = contactMeta(); lines.push('---', `앱: ${m.app}`, `화면: ${m.screen}`, `브라우저: ${m.browser}`); if (S.me?.id) lines.push(`내 ID: ${S.me.id}`); }
  return { subject: `[${CONFIG.SERVICE_NAME} 문의] ${kindName(contactDraft.kind)}`, body: lines.join('\n') };
}
function openContact() {
  closeDrawer();
  const inApp = !!(S.started && S.me?.id && api?.inquirySend);
  const body = openModal(`<h2>${ic('mail', 24)} 문의하기</h2>
    <p class="sub">${inApp ? '궁금한 점, 오류, 제안을 운영자에게 보내요. 답변은 여기 [내 문의]에서 볼 수 있어요.' : '궁금한 점, 오류, 제안을 운영자에게 메일로 보내요. 로그인하면 앱 안에서 보내고 답변도 받을 수 있어요.'}</p>
    <div class="field" role="radiogroup" aria-label="문의 종류"><span class="label">어떤 문의인가요?</span>
      <div class="rep-reasons ct-kinds">${CONTACT_KINDS.map(([v, n, i]) => `<label class="rep-opt"><input type="radio" name="ctKind" value="${v}" ${contactDraft.kind === v ? 'checked' : ''}>${ic(i, 15)}<span>${n}</span></label>`).join('')}</div></div>
    <div class="field"><label for="ctText">내용</label>
      <textarea class="textarea" id="ctText" maxlength="1500" rows="5" placeholder="어떤 화면에서 무엇을 했을 때 어떻게 됐는지 적어 주면 빨리 도와드릴 수 있어요">${esc(contactDraft.text)}</textarea>
      <small class="ct-count" id="ctCount">${contactDraft.text.length} / 1500</small></div>
    <label class="rep-block"><input type="checkbox" id="ctInfo" ${contactDraft.info ? 'checked' : ''}><span>앱 버전·화면 크기·브라우저 정보 함께 보내기<br><small>오류를 찾는 데 필요해요. 끄면 적은 내용만 보내요.</small></span></label>
    ${inApp ? '' : `<p class="rep-note">${ic('info', 15)}<span>받는 곳: <b>${esc(CONFIG.CONTACT_EMAIL)}</b> · 메일 앱이 열리지 않으면 [내용 복사] 후 이 주소로 보내 주세요.</span></p>`}
    <p class="err" id="ctErr"></p>
    <div class="modal-foot">
      ${inApp ? `<button type="button" class="link-btn underline" id="ctMail">메일로 보내기</button>
        <button type="button" class="btn" id="ctSend">${ic('send', 15)} 보내기</button>`
      : `<button type="button" class="btn ghost" id="ctCopy">${ic('copy', 15)} 내용 복사</button>
        <button type="button" class="btn" id="ctMail">${ic('send', 15)} 메일 앱으로 보내기</button>`}
    </div>
    ${inApp ? `<div class="ct-mine"><h3>${ic('notebook', 17)} 내 문의</h3><div id="ctMine"><p class="empty">불러오는 중…</p></div></div>` : ''}`);
  const t = $('#ctText', body);
  const sync = () => {
    if (!t.isConnected) return; // 같은 창을 다른 화면이 다시 쓰면 무시
    contactDraft.text = t.value; contactDraft.info = $('#ctInfo', body).checked;
    contactDraft.kind = $('[name=ctKind]:checked', body)?.value || 'bug';
    $('#ctCount', body).textContent = `${t.value.length} / 1500`; $('#ctErr', body).textContent = '';
  };
  body.addEventListener('input', sync); body.addEventListener('change', sync);
  const ready = () => { sync(); if (t.value.trim().length < 5) { $('#ctErr', body).textContent = '내용을 조금 더 적어 주세요 (5자 이상)'; t.focus(); return false; } return true; };
  $('#ctMail', body).addEventListener('click', () => {
    if (!ready()) return; const m = contactMail();
    location.href = `mailto:${CONFIG.CONTACT_EMAIL}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
    toast('메일 앱을 열었어요. 보내기를 누르면 문의가 전달돼요', 'mail');
  });
  $('#ctCopy', body)?.addEventListener('click', () => {
    if (!ready()) return; const m = contactMail();
    copyText(`받는 사람: ${CONFIG.CONTACT_EMAIL}\n제목: ${m.subject}\n\n${m.body}`, `복사했어요. ${CONFIG.CONTACT_EMAIL} 로 보내 주세요`);
  });
  const mine = $('#ctMine', body);
  const drawMine = async () => {
    if (!mine) return;
    let list; try { list = await api.myInquiries(); } catch (ex) { if (mine.isConnected) mine.innerHTML = `<p class="err">불러오지 못했어요: ${esc(errText(ex))}</p>`; return; }
    if (!mine.isConnected) return;
    mine.innerHTML = list.length ? `<ul class="ct-list">${list.map(q => { const [st, c] = INQ_STATUS[q.status] || [q.status, '']; return `<li>
      <div class="ri-head"><b>${esc(kindName(q.kind))}</b><span class="st-badge ${c}">${esc(st)}</span><time>${esc(ago(q.created_at))}</time></div>
      <p class="ct-body">${esc(q.body)}</p>${q.answer ? `<p class="ct-answer">${ic('chat', 14)}<span><b>운영자 답변</b>${esc(q.answer)}</span></p>` : ''}</li>`; }).join('')}</ul>`
      : '<p class="empty">아직 보낸 문의가 없어요</p>';
  };
  $('#ctSend', body)?.addEventListener('click', async e => {
    if (!ready()) return;
    const btn = e.currentTarget; btn.disabled = true;
    try {
      await api.inquirySend(contactDraft.kind, contactDraft.text.trim(), contactDraft.info ? contactMeta() : null);
      contactDraft.text = ''; t.value = ''; $('#ctCount', body).textContent = '0 / 1500';
      toast('문의를 보냈어요. 답변은 문의하기 → 내 문의에서 볼 수 있어요', 'check');
      drawMine();
    } catch (ex) { if (btn.isConnected) $('#ctErr', body).textContent = '보내지 못했어요: ' + errText(ex); }
    finally { btn.disabled = false; }
  });
  drawMine();
  setTimeout(() => t.focus({ preventScroll: true }), 60);
}
$('#versionBtn').textContent = 'version ' + CONFIG.VERSION;
$('#versionBtn').addEventListener('click', openVersion);
$('#privacyBtn').addEventListener('click', openPrivacy);
$('#contactBtn').addEventListener('click', openContact);

/* ================= 가입(온보딩) ================= */
function onboarding() {
  return new Promise(resolve => {
    const meta = S.me.user_metadata || {};
    const body = openModal(`
      <h2>정원에 오신 걸 환영해요</h2>
      <p style="margin:0 0 14px;color:var(--ink-soft);font-size:14px">친구들에게 보일 이름을 정해 주세요.</p>
      <form class="form-grid" id="joinForm">
        <div class="field"><label for="jName">이름</label><input id="jName" class="input" maxlength="30" required value="${esc(meta.full_name || meta.name || '')}"></div>
        <div class="field"><span class="label">나이 확인</span>
          <div class="radio-cards">
            <label><input type="radio" name="age" value="over" checked>만 14세 이상이에요</label>
            <label><input type="radio" name="age" value="under">만 14세 미만이에요</label>
          </div>
        </div>
        <div class="guardian" id="guardian" hidden>
          <b style="font-size:14px">법정대리인(보호자) 동의가 필요해요</b>
          <input class="input" id="gName" maxlength="40" placeholder="법정대리인 성명">
          <input class="input" id="gContact" maxlength="80" placeholder="법정대리인 연락처 (전화번호 또는 이메일)">
          <label class="check"><input type="checkbox" id="gAgree">법정대리인이 개인정보 수집·이용에 동의했습니다. 운영자가 동의 여부를 확인한 뒤 가입이 완료되며, 5일 안에 확인되지 않으면 입력한 정보는 파기됩니다.</label>
        </div>
        <details class="pp-inline"><summary>개인정보 처리방침 보기</summary><div>${privacyHTML()}</div></details>
        <label class="check"><input type="checkbox" id="jAgree" required><span>개인정보 처리방침을 읽었고 개인정보 수집·이용에 동의합니다.</span></label>
        <p class="err" id="jErr"></p>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="btn ghost" id="jCancel">나중에 할게요</button>
          <button class="btn" id="jSubmit">정원 들어가기</button>
        </div>
      </form>`, { locked: true });
    const form = $('#joinForm', body);
    form.addEventListener('change', () => { $('#guardian', body).hidden = form.age.value !== 'under'; });
    $('#jCancel', body).addEventListener('click', async () => { await api.signOut(); location.reload(); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const over14 = form.age.value === 'over';
      const p = { name: $('#jName', body).value.trim(), avatar: meta.avatar_url || meta.picture || null, over14,
        guardianName: $('#gName', body).value.trim(), guardianContact: $('#gContact', body).value.trim(), guardianAgree: $('#gAgree', body).checked };
      if (!p.name) return ($('#jErr', body).textContent = '이름을 입력해 주세요.');
      if (!over14 && (!p.guardianName || p.guardianContact.length < 5 || !p.guardianAgree)) return ($('#jErr', body).textContent = '법정대리인 성명, 연락처와 동의 확인이 필요해요.');
      $('#jSubmit', body).disabled = true;
      try { const prof = await api.join(p); modal.dataset.locked = ''; closeModal(); resolve(prof); }
      catch (err) { $('#jErr', body).textContent = '가입하지 못했어요: ' + errText(err); $('#jSubmit', body).disabled = false; }
    });
  });
}

/* ================= 탭 ================= */
const NAV = [['garden', '정원', 'flower'], ['feed', '피드', 'grid'], ['mailbox', '편지함', 'mail'], ['write', '보내기', 'pen'], ['chat', '메시지', 'chat'],
  ['friends', '친구들', 'users'], ['album', '앨범', 'album'], ['book', '도감', 'book'], ['settings', '설정', 'settings']];
function setTab(tab, push = true) {
  if (!NAV.some(n => n[0] === tab)) tab = 'garden';
  if (tab !== 'garden') S.editing = null;
  if (tab !== 'chat') document.documentElement.classList.remove('chat-full');
  if (tab !== 'feed') $$('#tab-feed video').forEach(v => v.pause());
  if (S.tab && S.tab !== tab && !backing) { tabHist = tabHist.filter(t => t !== tab && t !== S.tab); tabHist.push(S.tab); if (tabHist.length > 10) tabHist.shift(); }
  S.tab = tab;
  $$('.tabs button, .sb-nav button, #gearBtn').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $$('.panel').forEach(p => p.classList.toggle('on', p.dataset.panel === tab));
  if (push && location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
  render(tab);
  if (tab === 'chat' && roomOpen()) markRoomRead();
}
$$('[data-tab]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); setTab(b.dataset.tab); }));
addEventListener('hashchange', () => S.started && setTab(location.hash.slice(1), false));

/* ================= 뒤로 가기 (휴대폰 뒤로 버튼·스와이프) =================
   기록 맨 위에 '덫' 하나를 늘 깔아 둔다. 뒤로 가기를 누르면 덫이 빠지면서 popstate 가 오고,
   그때 열린 창 닫기 → 대화방 나가기 → 이전 탭 → 정원 순서로 처리한 뒤 덫을 다시 깐다.
   정원에서는 한 번 더 누르면 앱을 나간다. (이 함수들이 history.back() 을 부르지 않아 순서가 꼬이지 않는다) */
let tabHist = [], backing = false, exitArmed = 0, trapOn = false, trapSeq = 0;
function armTrap() {
  if (trapOn) return;
  try {
    trapSeq++;
    history.replaceState({ ...(history.state || {}), mgBase: trapSeq }, '', location.href); // 덫 바로 아래 칸에 표시
    history.pushState({ mgTrap: trapSeq }, '', location.href); trapOn = true;
  } catch { /* 지원 안 함 */ }
}
function backOnce() {
  const dlg = [...document.querySelectorAll('dialog.ask[open]')].pop();
  if (dlg) { dlg.close(); return true; }
  // 가입·이용 정지 안내처럼 닫으면 안 되는 창은 그대로 두고, 두 번 누르면 나가게 한다
  // 창은 숏폼 위에 뜨므로(숏폼 → 댓글) 창을 먼저 닫는다
  if (modal.open) { if (modal.dataset.locked) return false; modal.close(); return true; }
  if ($('#shortsView')) { closeShorts(true); return true; }
  if (MEET.open) { MEET.close(); return true; }
  if (document.documentElement.classList.contains('sb-open')) { closeDrawer(); return true; }
  const ny = $('#nyOverlay'); if (ny && !ny.hidden && ny.classList.contains('hny')) { ny.hidden = true; return true; }
  if (S.tab === 'garden' && S.editing) { S.editing = null; renderGarden(); return true; }
  if (S.tab === 'chat' && roomOpen()) { closeRoom(); renderChat(); return true; }
  if (S.tab !== 'garden') {
    const prev = tabHist.pop() || 'garden';
    backing = true; try { setTab(prev === S.tab ? 'garden' : prev); } finally { backing = false; }
    scrollTo({ top: 0, behavior: 'instant' }); return true;
  }
  return false;
}
addEventListener('popstate', e => {
  if (!trapOn) return;
  trapOn = false;
  // #탭 주소로 앞으로 이동한 경우(링크·주소 바꾸기)는 뒤로 가기가 아니다. 다음에 화면을 만질 때 덫을 다시 깐다
  if (e.state?.mgBase !== trapSeq) return;
  if (!S.started) return;
  // 기록이 한 칸 돌아가며 주소의 #탭 이 옛것으로 바뀌므로, 지금 탭으로 되돌려 둔다 (뒤따르는 hashchange 가 탭을 바꾸지 않게)
  try { history.replaceState(null, '', location.pathname + location.search + '#' + S.tab); } catch { /* 무시 */ }
  if (backOnce()) { exitArmed = 0; return armTrap(); }
  // 정원에서 아무것도 열려 있지 않으면: 한 번 더 누르면 나간다
  if (Date.now() - exitArmed < 2500) { history.back(); return; }
  exitArmed = Date.now();
  toast('뒤로 버튼을 한 번 더 누르면 나가요', 'moon');
  armTrap();
});
// 덫은 사용자가 처음 화면을 만진 뒤에 깐다 (그 전에 깔면 브라우저가 건너뛴다)
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => { if (S.started) armTrap(); }, { capture: true, passive: true }));

/* ================= 사이드바 · 메뉴 모양 ================= */
function applyLayout() {
  const side = S.settings.nav !== 'top';
  document.documentElement.classList.toggle('nav-side', side);
  document.documentElement.classList.toggle('nav-top', !side);
  if (!side) closeDrawer();
}
// 다크 모드: 밝게 · 어둡게 · 기기 설정 따라가기 (설정 메뉴에서만 바꿀 수 있다)
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = S.settings.theme, dark = t === 'dark' || (t === 'system' && darkMQ.matches);
  document.documentElement.classList.toggle('dark', dark);
  $('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1b1d3a' : '#eef4ff');
}
darkMQ.addEventListener?.('change', () => S.settings.theme === 'system' && applyTheme());
function renderSidebar() {
  const sb = $('#sidebar');
  if (!sb || !S.started || !S.me) return;
  const me = S.profile || { id: S.me.id, display_name: '나' };
  const mine = myCouple();
  const m = moodOf(S.profile);
  const navBtn = k => { const [, n, i] = NAV.find(x => x[0] === k); return `<button type="button" data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${ic(i, 19)}<span>${n}</span><i class="dot" data-badge="${k}" hidden></i></button>`; };
  // 자주 쓰는 다섯 개만 크게, 나머지는 작은 칸으로, 설정·문의는 맨 아래 한 줄로
  sb.innerHTML = `
    <div class="sb-me">
      <button type="button" class="sb-me-av" id="sbMe" aria-label="내 프로필">${avatar(me)}</button>
      <div class="sb-me-t"><b>${esc(me.display_name)}</b>
        <button type="button" class="sb-mood ${m ? 'on' : ''}" id="sbMood" title="${m ? '상태 메시지 바꾸기' : '상태 메시지 남기기'}">${m ? `${ic(m.mood_icon || 'smile', 12)}<span>${esc(m.mood_text || MOODS.find(x => x[0] === m.mood_icon)?.[1] || '')}</span>` : `${ic('smile', 12)}<span>${mine ? `${esc(person(partnerOf(mine)).display_name)}님과 커플` : '상태 메시지 남기기'}</span>`}</button></div>
    </div>
    <nav class="sb-nav" aria-label="주요 메뉴">${['garden', 'feed', 'chat', 'mailbox', 'friends'].map(navBtn).join('')}</nav>
    <nav class="sb-more" aria-label="더보기">${['write', 'album', 'book'].map(k => { const [, n, i] = NAV.find(x => x[0] === k); return `<button type="button" data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${ic(i, 18)}<span>${n}</span></button>`; }).join('')}</nav>
    ${countdownMini()}
    <div class="sb-foot">
      <button type="button" data-tab="settings" class="${S.tab === 'settings' ? 'on' : ''}">${ic('settings', 16)}<span>설정</span><i class="dot" data-badge="settings" hidden></i></button>
      <button type="button" id="sbContact">${ic('mail', 16)}<span>문의하기</span></button>
    </div>`;
  $$('[data-tab]', sb).forEach(b => b.addEventListener('click', () => { closeDrawer(); setTab(b.dataset.tab); scrollTo({ top: 0, behavior: 'instant' }); }));
  $('#sbMe', sb).addEventListener('click', () => { closeDrawer(); openMe(); });
  $('#sbMood', sb).addEventListener('click', () => { closeDrawer(); openMood(); });
  $('#sbContact', sb).addEventListener('click', openContact);
  renderBadges();
}
function openDrawer() {
  document.documentElement.classList.add('sb-open');
  $('#sbBackdrop').hidden = false; $('#menuBtn').setAttribute('aria-expanded', 'true');
  lockScroll();
  setTimeout(() => $('.sb-nav .on')?.focus({ preventScroll: true }), 50);
}
function closeDrawer() {
  if (!document.documentElement.classList.contains('sb-open')) return;
  document.documentElement.classList.remove('sb-open');
  $('#sbBackdrop').hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false');
  if (!modal.open) unlockScroll();
}
$('#menuBtn').addEventListener('click', () => document.documentElement.classList.contains('sb-open') ? closeDrawer() : openDrawer());
$('#sbBackdrop').addEventListener('click', closeDrawer);
addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
matchMedia('(min-width: 901px)').addEventListener('change', closeDrawer);

function render(which = S.tab) {
  ({ garden: renderGarden, feed: renderFeed, mailbox: renderMailbox, write: renderWrite, chat: renderChat, friends: renderFriends, album: renderAlbum, book: renderBook, settings: renderSettings })[which]?.();
  renderBadges();
}
function renderBadges() {
  const unreadMail = S.letters.filter(l => l.recipient_id === S.me.id && !l.read_at && !pending(l)).length;
  const unreadChat = chatUnread();
  const couple = incomingCouples().length;
  const nf = S.started ? unreadNotifs() + incomingReqs().length : 0;
  for (const [k, n] of [['mailbox', unreadMail], ['chat', unreadChat], ['settings', couple], ['notif', nf], ['any', unreadMail + unreadChat + couple]]) {
    $$(`[data-badge="${k}"]`).forEach(d => { d.hidden = !n; d.textContent = n > 99 ? '99+' : n; });
  }
  const total = unreadMail + unreadChat;
  document.title = (total ? `(${total}) ` : '') + 'Memory Garden · 겨울 편지 정원';
  setIconBadge(total);
}
function renderMe() {
  $('#meBtn').innerHTML = avatar(S.profile || { id: S.me.id, display_name: '나' });
  $('#pendingBanner').hidden = isActive();
  $('#demoBanner').hidden = !api.demo;
  renderPolicyNotice();
  renderSidebar();
}
// 이용 정지: 로그인해도 아무것도 쓸 수 없게 잠근다 (서버도 정지 계정의 읽기·쓰기를 모두 막음)
function showLocked(st) {
  S.locked = true; bootDone();
  $('#app').hidden = true; $('#landing').hidden = true;
  const banned = st === 'banned';
  const body = openModal(`<div class="locked">
    <div class="big-ic">${ic('ban', 44, '#d6456e')}</div>
    <h2>${banned ? '가입할 수 없는 계정이에요' : '이용이 정지된 계정이에요'}</h2>
    <p>${banned ? '운영 정책 위반으로 이용이 정지되었던 Google 계정이라 다시 가입할 수 없어요.' : '운영 정책 위반으로 이용이 정지되어 Memory Garden을 이용할 수 없어요.'}</p>
    <p class="sub">잘못된 조치라고 생각되면 ${esc(CONFIG.CONTACT_EMAIL)} 로 알려 주세요.</p>
    <p class="err" id="lkErr"></p>
    <div class="modal-foot"><div class="sub">${banned ? '' : '<button type="button" class="btn ghost sm danger" id="lkLeave">회원 탈퇴 (정보 삭제)</button>'}</div><button type="button" class="btn" id="lkOut">${ic('logout', 16)} 로그아웃</button></div>
  </div>`, { locked: true });
  $('#lkOut', body).addEventListener('click', signOutNow);
  $('#lkLeave', body)?.addEventListener('click', () => leaveNow($('#lkErr', body)));
}
// 개인정보 처리방침 개정 안내 (시행 7일 전부터, 닫으면 이 기기에서는 다시 안 보임)
function renderPolicyNotice() {
  const el = $('#policyBanner'), key = 'mg-policy-seen-' + CONFIG.POLICY_VERSION;
  let seen = false; try { seen = !!localStorage.getItem(key); } catch { /* 무시 */ }
  el.hidden = seen || !CONFIG.POLICY_NOTICE_UNTIL || Date.now() > new Date(CONFIG.POLICY_NOTICE_UNTIL + 'T23:59:59+09:00');
  if (el.hidden) return;
  el.innerHTML = `${ic('bell', 16)}<span>개인정보 처리방침이 <b>${esc(CONFIG.POLICY_EFFECTIVE_DATE)}</b>부터 바뀌어요 (커플 공개, 신고, 차단, 팔로우, 방명록, 상태 메시지, 취향 카드, 채팅 파일, 단톡방 항목 추가). <button type="button" class="link-btn underline" id="pnView">자세히 보기</button></span><button type="button" class="pn-x" id="pnClose" aria-label="안내 닫기">${ic('x', 14)}</button>`;
  $('#pnView', el).addEventListener('click', openPrivacy);
  $('#pnClose', el).addEventListener('click', () => { try { localStorage.setItem(key, '1'); } catch { /* 무시 */ } el.hidden = true; });
}

/* ================= 정원 ================= */
const GCOLS = 8, GROWS = 6;
function gardenSpots(got, g) {
  // 받은 선물을 겹치지 않게 칸에 나눠 흩뿌리고, 꾸미기에서 옮긴 자리가 있으면 그 자리를 쓴다
  const cells = Array.from({ length: GCOLS * GROWS }, (_, i) => i).sort((x, y) => rand('cell', x) - rand('cell', y));
  return got.slice(0, GCOLS * GROWS).map((l, i) => {
    const cell = cells[i], col = cell % GCOLS, row = Math.floor(cell / GCOLS);
    const saved = g.pos?.[l.id];
    return { l, i, x: saved ? saved[0] : 8 + (col + .5) / GCOLS * 84 + (rand(l.id, 1) - .5) * 4, y: saved ? saved[1] : 34 + row * 11 + (rand(l.id, 2) - .5) * 4 };
  });
}
function skyLabel() {
  const set = S.settings, phase = phaseOf(set);
  return `${set.weather === 'auto' ? esc(CITIES[set.city]?.[0] || '서울') + ' · ' : ''}${WX_NAMES[S.wx]} · ${PHASE_NAMES[phase]}`;
}
/* ================= 올해의 정원 결산 ================= */
// 12월에는 올해, 1월에는 지난해 결산을 보여 준다
function wrappedYear(d = new Date()) { return d.getMonth() === 11 ? d.getFullYear() : d.getMonth() === 0 ? d.getFullYear() - 1 : null; }
async function openWrapped() {
  const year = wrappedYear() || new Date().getFullYear();
  let url = null;
  const body = openModal(`<div class="wrapped"><div class="wrapped-loading">${ic('sparkle', 28, '#e77fa6')}<span>올해의 정원을 돌아보는 중…</span></div></div>`, { onClose: () => url && URL.revokeObjectURL(url) });
  const box = $('.wrapped', body); // 창 내용이 바뀌면 이 요소가 문서에서 빠진다
  try {
    const data = await api.wrapped(year);
    const top = data.top?.[0] ? person(data.top[0].id) : null;
    const friend = top && top.id ? { name: top.display_name || '친구', color: AV_COLORS[hash(top.id) % AV_COLORS.length] } : null;
    const cv = await drawWrapped(data, { name: S.profile?.display_name || '나', friend });
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    if (!modal.open || !box.isConnected) return;
    url = URL.createObjectURL(blob);
    const file = new File([blob], `memory-garden-${year}.png`, { type: 'image/png' });
    const canShare = !!navigator.canShare?.({ files: [file] });
    box.innerHTML = `
      <img class="wrapped-img" data-allow-save src="${url}" alt="${esc(wrappedSummary(data, friend?.name))}">
      <div class="wrapped-actions">
        <button class="btn" id="wrSave">${ic('image', 16)} 이미지로 저장</button>
        ${canShare ? `<button class="btn ghost" id="wrShare">${ic('send', 16)} 공유하기</button>` : ''}
      </div>
      <p class="wrapped-hint">저장이 안 되면 이미지를 길게 눌러 저장해 주세요</p>`;
    $('#wrSave', body).addEventListener('click', () => {
      const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      toast('이미지를 저장했어요', 'check');
    });
    $('#wrShare', body)?.addEventListener('click', async () => {
      try { await navigator.share({ files: [file], title: `${year} 나의 정원 결산` }); } catch { /* 취소 */ }
    });
  } catch (e) {
    if (box.isConnected) box.innerHTML = `<p class="err" style="text-align:center;padding:30px 0">결산을 불러오지 못했어요: ${esc(errText(e))}</p>`;
  }
}

/* ---------- 정원 타임랩스 ----------
   정원에 핀 마음(편지·꽃·무지개·하트)을 받은 순서대로 하나씩 다시 피운다. 날짜와 보낸 친구를 아래 막대에 보여 준다.
   서버에 새로 묻지 않고 이미 받은 편지 목록만 쓴다. 절전 모드·움직임 줄이기에서는 효과를 가볍게. */
let lapseRun = 0, lapseRedraw = false;
function playLapse() {
  const g = $('#garden'); if (!g || S.editing) return;
  const items = $$('.g-item', g).map(b => ({ b, l: S.letters.find(x => x.id === b.dataset.letter) })).filter(x => x.l)
    .sort((a, b) => new Date(at(a.l)) - new Date(at(b.l)));
  if (items.length < 2) return toast('마음이 두 개 이상 피면 볼 수 있어요', 'flower');
  const run = ++lapseRun, n = items.length;
  const quiet = isLite() || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const thisYear = items.every(x => new Date(at(x.l)).getFullYear() === new Date().getFullYear());
  const dateOf = l => new Date(at(l)).toLocaleDateString('ko-KR', thisYear ? { month: 'long', day: 'numeric', weekday: 'short' } : { year: 'numeric', month: 'long', day: 'numeric' });
  const step = Math.max(150, Math.min(650, Math.round(8000 / n))); // 많아도 10초 안팎
  // 막대는 선물이 덜 놓인 쪽에 띄운다. 기본 배치는 제목이 있는 위쪽이 비어 있어 위로 간다 (꾸미기로 옮긴 정원은 따져 본다)
  const yOf = b => parseFloat(b.style.top) || 50;
  const up = items.filter(x => yOf(x.b) < 22).length <= items.filter(x => yOf(x.b) > 79).length;
  $('#glBar', g)?.remove();
  g.classList.remove('gl-done', 'gl-after', 'gl-up'); g.classList.add('gl-on');
  if (up) g.classList.add('gl-up');
  items.forEach(x => x.b.classList.remove('gl-show'));
  g.insertAdjacentHTML('beforeend', `<div class="gl-bar${up ? ' up' : ''}" id="glBar" role="group" aria-label="정원 타임랩스">
    <span class="gl-ic">${ic('play', 15)}</span><div class="gl-cap" aria-hidden="true"><b></b><span></span></div>
    <button type="button" class="gl-btn" data-gl="skip">${ic('x', 13)} 건너뛰기</button>
    <div class="gl-track" aria-hidden="true"><i></i></div><span class="sr-only" aria-live="polite"></span></div>`);
  const bar = $('#glBar', g), cap = $('.gl-cap', bar), fill = $('.gl-track i', bar);
  $('.sr-only', bar).textContent = `받은 마음 ${n}개를 받은 순서대로 보여 줘요`;
  let i = 0, timer = 0;
  const finish = () => {
    clearTimeout(timer);
    if (run !== lapseRun || !g.isConnected) return;
    items.forEach(x => x.b.classList.add('gl-show'));
    g.classList.add('gl-done');
    fill.style.width = '100%';
    const from = dateOf(items[0].l), to = dateOf(items[n - 1].l);
    $('.gl-ic', bar).innerHTML = ic('flower', 15);
    cap.innerHTML = `<b>마음 ${n}개가 피어났어요</b><span>${esc(from)} ~ ${esc(to)}</span>`;
    $('.sr-only', bar).textContent = `마음 ${n}개가 피어났어요. ${from}부터 ${to}까지`;
    $('[data-gl]', bar).outerHTML = `<button type="button" class="gl-btn" data-gl="again">${ic('undo', 13)} 다시 보기</button><button type="button" class="gl-x" data-gl="close" aria-label="타임랩스 닫기">${ic('x', 14)}</button>`;
    $('[data-gl="again"]', bar).addEventListener('click', playLapse);
    $('[data-gl="close"]', bar).addEventListener('click', () => { lapseRun++; close(); });
    if (!quiet) { const r = g.getBoundingClientRect(); burst(['petal', 'sparkle', 'heart'], r.left + r.width / 2, r.top + r.height * .55, 12, 140); }
    chime();
    timer = setTimeout(() => { if (run === lapseRun) close(); }, 7000);
  };
  const close = () => {
    clearTimeout(timer); bar.remove(); g.classList.remove('gl-on', 'gl-done', 'gl-up'); g.classList.add('gl-after'); items.forEach(x => x.b.classList.remove('gl-show'));
    if (lapseRedraw) { lapseRedraw = false; if (S.tab === 'garden') renderGarden(); } // 보는 동안 미뤄 둔 새 소식 반영
  };
  const tick = () => {
    if (run !== lapseRun || !g.isConnected) return;
    if (i >= n) return finish();
    const { b, l } = items[i++];
    b.classList.add('gl-show');
    cap.innerHTML = `<b>${esc(dateOf(l))} <small>${i} / ${n}</small></b><span>${esc(person(l.sender_id).display_name)}님의 ${esc(giftLabel(l))}</span>`;
    fill.style.width = (i / n * 100).toFixed(1) + '%';
    timer = setTimeout(tick, step);
  };
  $('[data-gl="skip"]', bar).addEventListener('click', () => { if (run === lapseRun) finish(); });
  timer = setTimeout(tick, quiet ? 150 : 450);
}

function renderGarden() {
  // 타임랩스를 보는 동안 새 소식으로 정원을 다시 그리면 끊기므로, 끝난 뒤로 미룬다
  if (!S.editing && $('#glBar')) { lapseRedraw = true; return; }
  const el = $('#tab-garden');
  const got = S.letters.filter(l => l.recipient_id === S.me.id && !pending(l));
  const sent = S.letters.filter(l => l.sender_id === S.me.id);
  const count = k => got.filter(l => l.kind === k).length;
  const editing = !!S.editing;
  const g = S.editing || S.garden;
  const theme = THEMES[g.theme] ? g.theme : 'snow';
  const phase = phaseOf(S.settings);
  const wxIcon = { clear: phase === 'night' ? 'moon' : 'sun', cloudy: 'cloud', rain: 'rain', snow: 'snowflake' }[S.wx];
  let items = '';
  for (const { l, i, x, y } of gardenSpots(got, g)) {
    const size = l.kind === 'letter' ? 20 : 18 + Math.round(rand(l.id, 3) * 6);
    const tint = l.kind === 'flower' ? (FLOWERS[l.style]?.tint || 'pink') : GIFTS[l.kind].tint;
    items += `<button class="g-item tint-${tint}${l.read_at ? '' : ' is-new'}" data-letter="${esc(l.id)}" style="left:${(+x).toFixed(1)}%;top:${(+y).toFixed(1)}%;animation-delay:${Math.min(i, 24) * .04}s,-${(rand(l.id, 4) * 4).toFixed(2)}s;--bd:-${(rand(l.id, 4) * 4).toFixed(2)}s" title="${esc(person(l.sender_id).display_name)}님의 ${esc(giftLabel(l))}" aria-label="${esc(person(l.sender_id).display_name)}님의 ${esc(giftLabel(l))}">${l.kind === 'letter' ? ic(l.read_at ? 'mailOpen' : 'mail', size, GIFTS.letter.color) : giftIcon(l, size)}</button>`;
  }
  const decor = (g.decor || []).filter(d => DECOR[d.k]).map((d, i) => `<span class="g-decor" data-decor="${i}" style="left:${(+d.x).toFixed(1)}%;top:${(+d.y).toFixed(1)}%" title="${DECOR[d.k][0]}">${ic(d.k, 34, DECOR[d.k][1])}${editing ? `<button class="g-x" data-rm="${i}" aria-label="${DECOR[d.k][0]} 치우기">${ic('x', 12)}</button>` : ''}</span>`).join('');
  const recent = got.slice(0, 6).map(l => `<li>${giftIcon(l, 16)} <span><b>${esc(person(l.sender_id).display_name)}</b> · ${esc(giftLabel(l))}</span><time>${ago(at(l))}</time></li>`).join('');
  const wy = wrappedYear();
  el.innerHTML = `
    ${editing ? `<div class="card deco-panel">
      <div class="deco-row"><span class="label">${ic('palette', 16)} 정원 테마</span><div class="chips">${Object.entries(THEMES).map(([k, [n, t]]) => `<button type="button" class="chip ${theme === k ? 'on' : ''}" data-theme="${k}"><i class="tint-${t}"></i>${n}</button>`).join('')}</div></div>
      <div class="deco-row"><span class="label">${ic('tree', 16)} 장식 놓기 <small>${(g.decor || []).length} / ${DECOR_MAX}</small></span><div class="chips">${Object.entries(DECOR).map(([k, [n, c]]) => `<button type="button" class="chip" data-add="${k}">${ic(k, 16, c)} ${n}</button>`).join('')}</div></div>
      <div class="deco-row deco-foot"><small>${ic('move', 14)} 선물과 장식을 끌어서 옮길 수 있어요</small>
        <div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="btn ghost sm" id="decoReset">${ic('undo', 14)} 자리 정리하기</button><button type="button" class="btn ghost sm" id="decoCancel">취소</button><button type="button" class="btn sm" id="decoDone">${ic('check', 14)} 완료</button></div></div>
    </div>` : ''}
    <div class="garden-wrap">
      <div class="garden theme-${theme} sky-${phase} wx-${S.wx} season-${seasonOf(S.settings)}${editing ? ' editing' : ''}" id="garden">
        <span class="celestial" aria-hidden="true">${ic(phase === 'night' ? 'moon' : 'sun', 34)}</span>
        <div class="ground" aria-hidden="true"></div>
        <canvas id="gardenSky" class="garden-sky" aria-hidden="true"></canvas>
        <div class="garden-title">${esc(S.profile?.display_name || '나')}의 ${SEASON_NAMES[seasonOf(S.settings)]} 정원</div>
        <div class="garden-sub">${got.length ? `받은 마음 ${got.length}개가 피어 있어요` : '아직 조용한 정원이에요. 친구에게 먼저 꽃을 건네 볼까요?'}</div>
        <div class="garden-tools">
          <button type="button" class="sky-chip" id="skyChip" title="정원 설정">${ic(wxIcon, 15)} ${skyLabel()}</button>
          ${editing ? '' : `${got.length > 1 ? `<button type="button" class="sky-chip" id="lapseBtn" title="받은 마음이 피어난 순서대로 다시 보여 줘요">${ic('play', 14)} 타임랩스</button>` : ''}<button type="button" class="sky-chip" id="decoBtn">${ic('brush', 15)} 꾸미기</button>`}
        </div>
        ${decor}${items}
      </div>
      <div class="stats">
        ${['letter', 'flower', 'rainbow', 'heart'].map(k => `<div class="card stat"><span class="ic tint-${GIFTS[k].tint}">${ic(GIFTS[k].icon, 22, GIFTS[k].color)}</span><div><b>${count(k)}</b><span>받은 ${GIFTS[k].name}</span></div></div>`).join('')}
        <div class="card recent"><h3>최근 받은 마음 <small style="color:var(--ink-faint);font-weight:400">· 보낸 마음 ${sent.length}개</small></h3>
          ${recent ? `<ul>${recent}</ul>` : '<p class="empty" style="padding:10px">아직 없어요</p>'}
          <button class="btn sm" data-go="write" style="margin-top:10px;width:100%">${ic('pen', 16)} 마음 보내기</button>
        </div>
        <div class="card gb-card"><h3>${ic('notebook', 17)} 내 방명록 <small>${S.gb.length ? `${S.gb.length}개` : ''}</small></h3>
          ${S.gb.filter(g => !isBlocked(g.author)).slice(0, 2).map(g => `<div class="gb-mini">${avatar(person(g.author))}<p><b>${esc(person(g.author).display_name)}</b> ${esc(g.body.length > 40 ? g.body.slice(0, 40) + '…' : g.body)}</p></div>`).join('') || '<p class="note" style="margin:4px 0">아직 남겨진 글이 없어요</p>'}
          <button class="btn ghost sm" id="gbOpen" style="margin-top:8px;width:100%">${ic('notebook', 15)} 방명록 열기</button>
        </div>
      </div>
    </div>
    ${editing ? '' : `<div class="garden-extra"><div class="card cal-card" id="calCard"></div>${countdownCard()}${wy ? `<button type="button" class="card wrapped-banner" id="wrappedBtn">
      <span class="wb-ic">${ic('sparkle', 26, '#8a8fb5')}</span>
      <span><b>${wy} 나의 정원 결산</b><small>올해 주고받은 마음을 한 장으로 모아 봤어요</small></span>
      <span class="wb-go">보기 ›</span></button>` : ''}</div>`}`;
  $('[data-go="write"]', el).addEventListener('click', () => setTab('write'));
  $('#skyChip', el).addEventListener('click', openSettings);
  $('#gbOpen', el)?.addEventListener('click', () => openGuestbook(S.me.id));
  $('#wrappedBtn', el)?.addEventListener('click', openWrapped);
  $('#nyLetter', el)?.addEventListener('click', nyLetter);
  if (!editing) loadEvents();
  if (!editing) {
    $$('[data-letter]', el).forEach(b => b.addEventListener('click', () => openLetter(b.dataset.letter)));
    $('#lapseBtn', el)?.addEventListener('click', playLapse);
    $('#decoBtn', el).addEventListener('click', () => { lapseRun++; S.editing = JSON.parse(JSON.stringify({ theme: 'snow', decor: [], pos: {}, ...S.garden })); renderGarden(); });
    return;
  }
  const E = S.editing;
  $$('[data-theme]', el).forEach(b => b.addEventListener('click', () => { E.theme = b.dataset.theme; renderGarden(); }));
  $$('[data-add]', el).forEach(b => b.addEventListener('click', () => {
    if (E.decor.length >= DECOR_MAX) return toast(`장식은 ${DECOR_MAX}개까지 놓을 수 있어요`, 'alert');
    E.decor.push({ k: b.dataset.add, x: +(20 + Math.random() * 60).toFixed(1), y: +(55 + Math.random() * 30).toFixed(1) });
    renderGarden();
  }));
  $$('[data-rm]', el).forEach(b => {
    b.addEventListener('pointerdown', e => e.stopPropagation());
    b.addEventListener('click', () => { E.decor.splice(+b.dataset.rm, 1); renderGarden(); });
  });
  $('#decoReset', el).addEventListener('click', () => { E.pos = {}; renderGarden(); });
  $('#decoCancel', el).addEventListener('click', () => { S.editing = null; renderGarden(); });
  $('#decoDone', el).addEventListener('click', async e => {
    const ids = new Set(got.map(l => l.id));
    E.pos = Object.fromEntries(Object.entries(E.pos || {}).filter(([k]) => ids.has(k)));
    e.currentTarget.disabled = true;
    try { await api.saveGarden(E); S.garden = E; S.editing = null; renderGarden(); toast('정원을 새로 꾸몄어요', 'flower'); }
    catch (ex) { e.currentTarget.disabled = false; toast('저장하지 못했어요: ' + esc(errText(ex)), 'alert'); }
  });
  // 끌어서 옮기기 (마우스·터치 공통)
  const box = $('#garden', el);
  $$('[data-letter], [data-decor]', box).forEach(it => it.addEventListener('pointerdown', e => {
    e.preventDefault(); it.setPointerCapture(e.pointerId); it.classList.add('dragging');
    const r = box.getBoundingClientRect();
    let x = 0, y = 0;
    const move = ev => {
      x = Math.min(96, Math.max(4, (ev.clientX - r.left) / r.width * 100));
      y = Math.min(94, Math.max(14, (ev.clientY - r.top) / r.height * 100));
      it.style.left = x.toFixed(1) + '%'; it.style.top = y.toFixed(1) + '%';
    };
    move(e);
    it.onpointermove = move;
    it.onpointerup = it.onpointercancel = () => {
      it.onpointermove = it.onpointerup = it.onpointercancel = null; it.classList.remove('dragging');
      const xy = [+x.toFixed(1), +y.toFixed(1)];
      if (it.dataset.letter) (E.pos ||= {})[it.dataset.letter] = xy;
      else Object.assign(E.decor[+it.dataset.decor], { x: xy[0], y: xy[1] });
    };
  }));
}

/* ================= 정원 설정 (날씨·시간·반딧불) ================= */
async function refreshSky() {
  S.wx = await currentWeather(S.settings);
  if (S.tab === 'garden') renderGarden();
}
function applyBgSnow() { $('#snow').hidden = !S.settings.bgSnow; snowFx.wake(); }
const segRow = (name, opts) => `<div class="seg">${opts.map(([v, n]) => `<button type="button" data-set="${name}" data-v="${v}" class="${S.settings[name] === v ? 'on' : ''}">${n}</button>`).join('')}</div>`;
const toggleRow = (key, icon, title, desc) => `<div class="set-row"><div><b>${ic(icon, 16)} ${title}</b><small>${desc}</small></div><label class="switch"><input type="checkbox" data-toggle="${key}" ${S.settings[key] ? 'checked' : ''} aria-label="${title}"><i></i></label></div>`;
function gardenRows() {
  const set = S.settings;
  return `${toggleRow('fireflies', 'sparkle', '밤 반딧불', '밤(19시~5시)이 되면 정원에 반딧불이 날아다녀요')}
    <div class="set-row col"><div><b>${ic('cloud', 16)} 날씨</b><small>비가 오면 꽃에 물방울이, 눈이 오면 겨울 정원이 돼요</small></div>${segRow('weather', [['auto', '실제 날씨'], ['clear', '맑음'], ['rain', '비'], ['snow', '눈']])}</div>
    <div class="set-row col" data-city ${set.weather === 'auto' ? '' : 'hidden'}><div><b>${ic('pin', 16)} 지역</b><small>선택한 도시의 현재 날씨를 Open-Meteo에서 받아와요. 기기의 위치 정보는 사용하지 않아요.</small></div>
      ${pickBtn('data-citysel aria-label="지역" aria-haspopup="listbox"', esc(CITIES[set.city]?.[0] || '서울'))}</div>
    <div class="set-row col"><div><b>${ic('leaf', 16)} 계절</b><small>자동이면 지금 달에 맞춰 봄·여름·가을·겨울 정원으로 바뀌어요</small></div>${segRow('season', [['auto', '자동'], ['spring', '봄'], ['summer', '여름'], ['autumn', '가을'], ['winter', '겨울']])}</div>
    <div class="set-row col"><div><b>${ic('clock', 16)} 시간</b><small>자동이면 지금 시각에 따라 새벽·낮·노을·밤으로 바뀌어요</small></div>${segRow('time', [['auto', '자동'], ['day', '항상 낮'], ['night', '항상 밤']])}</div>`;
}
function bindSettingRows(root) {
  const changed = key => {
    saveSettings(S.settings); applyBgSnow();
    if (key === 'nav') applyLayout();
    if (key === 'countdown') { renderSidebar(); $('#nyOverlay').hidden = true; }
    if (['weather', 'city', 'time', 'fireflies', 'season'].includes(key)) refreshSky();
    if (key === 'theme') applyTheme();
    if (key === 'perf') applyPerf();
  };
  $$('[data-toggle]', root).forEach(c => c.addEventListener('change', async () => {
    if (c.dataset.toggle === 'notify' && c.checked && !(await enableNotify())) { c.checked = false; return; }
    S.settings[c.dataset.toggle] = c.checked; changed(c.dataset.toggle);
  }));
  $$('[data-set]', root).forEach(b => b.addEventListener('click', () => {
    S.settings[b.dataset.set] = b.dataset.v;
    $$(`[data-set="${b.dataset.set}"]`, root).forEach(x => x.classList.toggle('on', x === b));
    const city = $('[data-city]', root); if (city) city.hidden = S.settings.weather !== 'auto';
    changed(b.dataset.set);
  }));
  $('[data-citysel]', root)?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    const v = await pick({ title: '지역 고르기', icon: 'pin', value: S.settings.city, options: Object.entries(CITIES).map(([k, [n]]) => ({ v: k, label: n })) });
    if (!v || v === S.settings.city) return;
    S.settings.city = v; $('span', btn).textContent = CITIES[v][0]; changed('city');
  });
}
function openSettings() {
  const body = openModal(`
    <h2>${ic('settings', 22)} 정원 설정</h2>
    <p style="margin:0 0 12px;color:var(--ink-faint);font-size:13px">이 기기에만 저장돼요. 다른 설정은 <button type="button" class="link-btn underline" id="toAll">설정 메뉴</button>에 있어요.</p>
    <div class="set-list">${gardenRows()}${toggleRow('bgSnow', 'snowflake', '배경 눈 내리기', '화면 전체에 내리는 눈')}</div>`);
  bindSettingRows(body);
  $('#toAll', body).addEventListener('click', () => { closeModal(); setTab('settings'); });
}

/* ================= 설정 메뉴 ================= */
function renderSettings() {
  const el = $('#tab-settings');
  el.innerHTML = `
    <div class="section-title"><h2>설정</h2><p>화면, 알림, 정원, 커플 공개, 차단, 계정</p></div>
    <div class="settings-grid">
      <div class="card set-card"><h3>${ic('layers', 18)} 화면</h3><div class="set-list">
        <div class="set-row col"><div><b>${ic('moon', 16)} 화면 모드</b><small>기기 설정을 고르면 휴대폰·컴퓨터의 다크 모드를 따라가요</small></div>${segRow('theme', [['light', '밝게'], ['dark', '어둡게'], ['system', '기기 설정']])}</div>
        <div class="set-row col"><div><b>${ic('menu', 16)} 메뉴 모양</b><small>사이드바는 휴대폰에서 왼쪽 위 메뉴 버튼으로 열려요</small></div>${segRow('nav', [['side', '사이드바'], ['top', '위쪽 가로 탭']])}</div>
        ${toggleRow('countdown', 'party', '새해 카운트다운', '12월에는 정원과 사이드바에 새해까지 남은 시간이 보여요')}
        ${toggleRow('bgSnow', 'snowflake', '배경 눈 내리기', '화면 전체에 내리는 눈')}
        <div class="set-row col"><div><b>${ic('leaf', 16)} 절전 모드</b><small>휴대폰이 뜨거워지거나 느리면 켜 주세요. 흐림 효과·반복 애니메이션을 끄고, 눈·날씨 효과를 가볍게 그리고, 피드 영상은 누를 때만 재생해요. 자동이면 휴대폰과 저사양 기기에서 켜져요${S.settings.perf === 'auto' || !S.settings.perf ? ` (지금: ${autoLite() ? '켜짐' : '꺼짐'})` : ''}</small></div>${segRow('perf', [['auto', '자동'], ['save', '켜기'], ['full', '끄기']])}</div>
        ${installRowHTML()}
      </div></div>
      <div class="card set-card"><h3>${ic('bell', 18)} 알림</h3><div class="set-list">
        ${toggleRow('sound', 'sparkle', '알림 소리', '편지·메시지가 오면 작은 종소리가 나요')}
        ${notifySupported() ? `${toggleRow('notify', 'bell', '브라우저 알림', '정원을 열어 둔 채 다른 탭·창을 보고 있을 때 기기 알림으로 알려 줘요')}
        ${toggleRow('notifyPreview', 'chat', '알림에 내용 보이기', '끄면 "새 소식이 있어요"라고만 보여요')}`
          : `<p class="note">이 브라우저는 알림을 지원하지 않아요. 카카오톡 등 앱 안에서 열었다면 Chrome·Safari로 열어 주세요. iPhone은 Safari에서 공유 → 홈 화면에 추가한 뒤 그 아이콘으로 열면 알림을 받을 수 있어요.</p>`}
        <p class="note">탭 제목과 아이콘에 읽지 않은 수가 표시돼요. 사이트를 완전히 닫으면 알림이 오지 않아요.</p>
      </div></div>
      <div class="card set-card"><h3>${ic('flower', 18)} 정원</h3><div class="set-list">${gardenRows()}</div></div>
      <div class="card set-card" id="coupleCard">${coupleHTML()}</div>
      ${S.admin ? `<div class="card set-card admin-card"><h3>${ic('lock', 18, '#7b74d6')} 관리자</h3>
        <p class="note">이 메뉴는 관리자에게만 보여요. 모든 조치는 기록으로 남아요.</p>
        <div class="set-acts"><button type="button" class="btn sm" data-admin="reports">${ic('flag', 15)} 신고 처리</button><button type="button" class="btn ghost sm" data-admin="users">${ic('users', 15)} 회원 관리</button><button type="button" class="btn ghost sm" data-admin="log">${ic('notebook', 15)} 조치 기록</button></div></div>` : ''}
      <div class="card set-card" id="blockCard">${blockedHTML()}</div>
      <div class="card set-card"><h3>${ic('user', 18)} 계정</h3>
        <div class="set-acts">
          <button type="button" class="btn ghost sm" id="sProfile">${ic('pen', 15)} 프로필·멀티프로필</button>
          <button type="button" class="btn ghost sm" id="sOut">${ic('logout', 15)} 로그아웃</button>
          <button type="button" class="btn ghost sm danger" id="sLeave">회원 탈퇴</button>
        </div><p class="err" id="sErr"></p></div>
      <div class="card set-card"><h3>${ic('info', 18)} 정보</h3>
        <div class="set-acts"><button type="button" class="btn ghost sm" id="sVer">version ${esc(CONFIG.VERSION)}</button><button type="button" class="btn ghost sm" id="sPriv">${ic('lock', 15)} 개인정보 처리방침</button><button type="button" class="btn ghost sm" id="sContact">${ic('mail', 15)} 문의하기</button></div>
        <p class="note">화면·정원 설정은 이 기기에만 저장돼요.</p>
        <p class="note">문의: ${esc(CONFIG.CONTACT_EMAIL)}</p></div>
    </div>`;
  bindSettingRows(el);
  drawInstallRow();
  bindCouple($('#coupleCard', el));
  $$('[data-unblock]', el).forEach(b => b.addEventListener('click', () => unblockUser(b.dataset.unblock)));
  $$('[data-admin]', el).forEach(b => b.addEventListener('click', () => openAdmin(b.dataset.admin)));
  $('#sProfile', el).addEventListener('click', openMe);
  $('#sOut', el).addEventListener('click', signOutNow);
  $('#sLeave', el).addEventListener('click', () => leaveNow($('#sErr', el)));
  $('#sVer', el).addEventListener('click', openVersion);
  $('#sPriv', el).addEventListener('click', openPrivacy);
  $('#sContact', el).addEventListener('click', openContact);
}
// 로그아웃: 이 기기에 남은 내 기록(숨긴 추천 친구)도 지운다. 같은 기기를 다른 사람이 써도 보이지 않게
async function signOutNow() { try { localStorage.removeItem('mg-rec-hide'); } catch { /* 저장소 없음 */ } await api.signOut(); location.href = location.pathname; }
async function leaveNow(errEl) {
  const ok = await ask({ title: '정말 탈퇴할까요?', danger: true, ok: '탈퇴하기',
    text: '탈퇴하면 아래 정보가 모두 삭제되고 되돌릴 수 없어요.\n· 프로필과 사진, 멀티프로필\n· 주고받은 편지·선물과 메시지\n· 커플 공개, 차단 목록\n· 정원 꾸미기와 추억앨범\n계속하려면 아래 칸에 "탈퇴"라고 입력해 주세요.',
    input: { placeholder: '탈퇴', match: '탈퇴' } });
  if (ok?.trim() !== '탈퇴') return;
  try { await api.leave(); try { localStorage.removeItem('mg-rec-hide'); localStorage.removeItem('mg-invite'); } catch { /* 저장소 없음 */ } await ask({ title: '탈퇴가 완료되었어요', text: '그동안 고마웠어요. 따뜻한 겨울 보내세요.', icon: 'heart', alert: true }); location.href = location.pathname; }
  catch (ex) { errEl.textContent = '탈퇴하지 못했어요: ' + errText(ex); }
}

/* ================= 커플 공개 ================= */
const myCouple = () => S.couples.find(c => c.status === 'accepted' && (c.a === S.me.id || c.b === S.me.id));
const partnerOf = c => (c.a === S.me.id ? c.b : c.a);
const coupleWith = id => { const c = S.couples.find(x => x.status === 'accepted' && (x.a === id || x.b === id)); return c ? (c.a === id ? c.b : c.a) : null; };
const incomingCouples = () => S.couples.filter(c => c.status === 'pending' && c.b === S.me?.id && S.people.has(c.a) && !isBlocked(c.a));
const outgoingCouple = () => S.couples.find(c => c.status === 'pending' && c.a === S.me.id);
const andName = n => `<b>${esc(n)}</b>${josa(n, '과/와').slice(n.length)}`;
function coupleHTML() {
  const mine = myCouple(), out = outgoingCouple(), inc = incomingCouples();
  let body;
  if (mine) {
    const p = person(partnerOf(mine));
    body = `<div class="couple-now">${avatar(S.profile || { id: S.me.id, display_name: '나' })}<span class="couple-heart">${ic('heart', 18, '#f0739a')}</span>${avatar(p)}
      <p><b>${esc(p.display_name)}</b>님과 커플로 공개 중이에요<small>${new Date(mine.accepted_at || mine.created_at).toLocaleDateString('ko-KR')}부터</small></p></div>
      <button type="button" class="btn ghost sm" data-cend="${esc(mine.id)}">커플 해제</button>`;
  } else {
    body = inc.map(c => `<div class="couple-req">${avatar(person(c.a))}<p><b>${esc(person(c.a).display_name)}</b>님이 커플 공개를 신청했어요</p>
        <div class="acts"><button type="button" class="btn sm" data-cacc="${esc(c.id)}">${ic('heart', 14)} 수락</button><button type="button" class="btn ghost sm" data-cdec="${esc(c.id)}">거절</button></div></div>`).join('') +
      (out ? `<div class="couple-req">${avatar(person(out.b))}<p><b>${esc(person(out.b).display_name)}</b>님에게 신청했어요. 수락을 기다리는 중이에요</p><div class="acts"><button type="button" class="btn ghost sm" data-cend="${esc(out.id)}">신청 취소</button></div></div>`
        : `<div class="couple-form">${pickBtn('id="coupleTo" data-v="" aria-label="커플 공개를 신청할 친구" aria-haspopup="listbox"', '친구 고르기', true)}
          <button type="button" class="btn sm" id="coupleAsk" ${isActive() ? '' : 'disabled'}>${ic('heart', 15)} 신청하기</button></div>`);
  }
  return `<h3>${ic('heart', 18, '#f0739a')} 커플 공개</h3>
    <p class="note">둘 다 동의하면 정원의 모든 친구에게 "${andName('나')} <b>상대</b>님이 커플이에요"가 보여요. 둘 중 누구나 언제든 해제할 수 있어요.</p>${body}`;
}
function bindCouple(root) {
  if (!root) return;
  const run = async (fn, msg, icon = 'heart') => {
    try { await fn(); if (msg) toast(msg, icon); await reloadCouples(); }
    catch (e) { toast(esc(errText(e)), 'alert'); }
  };
  $('#coupleTo', root)?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    const choices = others().filter(p => !coupleWith(p.id)).sort((a, b) => a.display_name.localeCompare(b.display_name, 'ko'));
    const v = await pick({ title: '커플 공개를 신청할 친구', icon: 'heart', search: choices.length > 6, value: btn.dataset.v || null, empty: '신청할 수 있는 친구가 없어요',
      options: choices.map(p => ({ v: p.id, label: p.display_name, sub: p.bio || '', html: avatar(p) })) });
    if (!v) return;
    btn.dataset.v = v; btn.classList.remove('ph'); $('span', btn).textContent = person(v).display_name;
  });
  $('#coupleAsk', root)?.addEventListener('click', async () => {
    const id = $('#coupleTo', root).dataset.v;
    if (!id) return toast('신청할 친구를 골라 주세요', 'alert');
    const n = person(id).display_name;
    if (!(await ask({ title: `${n}님에게 커플 공개를 신청할까요?`, text: '수락하면 정원의 모든 친구에게 두 사람이 커플이라고 보여요.', icon: 'heart', ok: '신청하기' }))) return;
    run(() => api.coupleRequest(id), `<b>${esc(n)}</b>님에게 커플 공개를 신청했어요`);
  });
  $$('[data-cacc]', root).forEach(b => b.addEventListener('click', () => run(() => api.coupleRespond(b.dataset.cacc, true), '커플 공개를 시작했어요').then(() => burst(['heart', 'heart', 'sparkle', 'petal'], innerWidth / 2, innerHeight / 2, 22, 200))));
  $$('[data-cdec]', root).forEach(b => b.addEventListener('click', () => run(() => api.coupleRespond(b.dataset.cdec, false), '신청을 거절했어요', 'check')));
  $$('[data-cend]', root).forEach(b => b.addEventListener('click', async () => {
    const c = S.couples.find(x => x.id === b.dataset.cend);
    if (c?.status === 'accepted' && !(await ask({ title: '커플 공개를 해제할까요?', text: '친구들에게 더 이상 보이지 않아요.', icon: 'heart', ok: '해제하기', danger: true }))) return;
    run(() => api.coupleEnd(b.dataset.cend), c?.status === 'accepted' ? '커플 공개를 해제했어요' : '신청을 취소했어요', 'check');
  }));
}
async function reloadCouples() {
  S.couples = await api.couples();
  renderSidebar();
  if (S.tab === 'settings') renderSettings();
  refreshFriends();
}

/* ================= 대화 신고 ================= */
const REPORT_REASONS = [['abuse', '욕설·괴롭힘'], ['sexual', '성적인 내용'], ['spam', '스팸·광고'], ['impersonation', '다른 사람 사칭'], ['privacy', '개인정보 노출'], ['other', '기타']];
function openReport(target, about = '') {
  const p = person(target);
  const body = openModal(`
    <h2>${ic('flag', 22)} ${about ? '게시물 신고' : '대화 신고'}</h2>
    <p class="note"><b>${esc(p.display_name)}</b>님${about ? '의 게시물' : '과의 대화'}을 신고해요. 운영자가 확인한 뒤 이용 제한 등 필요한 조치를 해요.</p>
    <form class="form-grid" id="repForm">
      <div class="field"><span class="label">신고 이유</span>
        <div class="rep-reasons">${REPORT_REASONS.map(([v, n], i) => `<label class="rep-opt"><input type="radio" name="reason" value="${v}" ${i === 0 ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></div>
      <div class="field"><label for="repDetail">자세한 내용 (선택)</label><textarea class="textarea" id="repDetail" maxlength="500" rows="3" placeholder="어떤 일이 있었는지 알려 주세요">${about ? esc(about + '\n') : ''}</textarea></div>
      <p class="rep-note">${ic('info', 15)}<span>신고하면 두 사람의 <b>최근 대화 20개</b>가 함께 운영자에게 전달돼요. 상대방에게는 신고 사실이 알려지지 않아요.<br>지금 위험한 상황이라면 <b>112</b>, 학교폭력은 <b>117</b>에 바로 알려 주세요.</span></p>
      <label class="rep-block"><input type="checkbox" id="repBlock" ${isBlocked(target) ? 'checked disabled' : ''}><span>${ic('ban', 15)} 이 친구 차단하기 <small>서로 메시지·편지를 보낼 수 없게 돼요</small></span></label>
      <p class="err" id="repErr"></p>
      <div class="modal-foot"><div class="sub"></div><button class="btn danger" id="repSend">${ic('flag', 16)} 신고하기</button></div>
    </form>`);
  $('#repForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#repSend', body); btn.disabled = true;
    try {
      await api.report(target, $('input[name="reason"]:checked', body).value, $('#repDetail', body).value.trim());
      const alsoBlock = $('#repBlock', body).checked && !isBlocked(target);
      closeModal(); toast('신고를 접수했어요. 운영자가 확인할게요', 'flag');
      if (alsoBlock) await blockUser(target, false);
    } catch (ex) { $('#repErr', body).textContent = errText(ex); btn.disabled = false; }
  });
}

/* ================= 새해 카운트다운 ================= */
const KST = 9 * 3600000;
function nyInfo(now = Date.now()) {
  if (S.nyTest) { const y = new Date(now + KST).getUTCFullYear() + 1; return S.nyTest > now ? { phase: 'count', year: y, left: S.nyTest - now, at: S.nyTest } : { phase: 'hny', year: y, left: 0 }; }
  const k = new Date(now + KST), y = k.getUTCFullYear(), m = k.getUTCMonth(), d = k.getUTCDate();
  if (m === 11) { const t = Date.UTC(y + 1, 0, 1) - KST; return { phase: 'count', year: y + 1, left: t - now, at: t }; }
  if (m === 0 && d <= 7) return { phase: 'hny', year: y, left: 0 };
  return null;
}
function splitLeft(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 }; }
function clockTiles(ms) { const t = splitLeft(ms); return [[t.d, '일'], [pad2(t.h), '시간'], [pad2(t.m), '분'], [pad2(t.s), '초']].map(([v, u]) => `<span><b>${v}</b><i>${u}</i></span>`).join(''); }
const miniText = ms => { const t = splitLeft(ms); return `D-${t.d} ${pad2(t.h)}:${pad2(t.m)}:${pad2(t.s)}`; };
function countdownCard() {
  const n = nyInfo();
  if (!n || !S.settings.countdown) return '';
  if (n.phase === 'count') return `<div class="card ny-card"><div class="ny-text"><small>${ic('party', 15)} 새해 카운트다운</small><b>${n.year}년까지</b></div>
    <div class="ny-clock" data-cd aria-label="새해까지 남은 시간">${clockTiles(n.left)}</div>
    <button type="button" class="btn sm" id="nyLetter">${ic('clock', 15)} 새해 0시에 도착하는 편지</button></div>`;
  return `<div class="card ny-card hny"><div class="ny-text"><small>${ic('party', 15)} Happy New Year</small><b>${n.year}년, 새해 복 많이 받아요</b></div>
    <button type="button" class="btn sm" id="nyLetter">${ic('mail', 15)} 새해 인사 보내기</button></div>`;
}
function countdownMini() {
  const n = nyInfo();
  if (!n || !S.settings.countdown) return '';
  return n.phase === 'count' ? `<div class="sb-count">${ic('party', 16)}<div><small>${n.year}년까지</small><b data-cdmini>${miniText(n.left)}</b></div></div>`
    : `<div class="sb-count hny">${ic('party', 16)}<div><small>Happy New Year</small><b>${n.year}년</b></div></div>`;
}
const localInput = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
function nyLetter() {
  const n = nyInfo();
  S.write = { ...S.write, kind: 'letter', when: n?.phase === 'count' ? 'later' : 'now', at: n?.phase === 'count' ? localInput(new Date(n.at)) : '' };
  setTab('write');
}
let nyPhase, nyDone = false;
function nyTick() {
  const n = nyInfo(), ph = n?.phase || null, ov = $('#nyOverlay');
  if (n?.phase === 'count') {
    $$('[data-cd]').forEach(e => { e.innerHTML = clockTiles(n.left); });
    $$('[data-cdmini]').forEach(e => { e.textContent = miniText(n.left); });
    const sec = Math.ceil(n.left / 1000);
    if (S.settings.countdown && sec <= 10 && !document.hidden) { ov.hidden = false; ov.className = 'ny-overlay num'; ov.innerHTML = `<b key="${sec}">${sec}</b>`; }
    else if (ov.classList.contains('num')) ov.hidden = true;
  }
  if (nyPhase === 'count' && ph === 'hny' && !nyDone) { nyDone = true; if (S.settings.countdown) celebrate(n.year); }
  if (ph !== nyPhase) { nyPhase = ph; renderSidebar(); if (S.tab === 'garden' && !S.editing) renderGarden(); }
}
function celebrate(year) {
  const ov = $('#nyOverlay');
  ov.className = 'ny-overlay hny'; ov.hidden = false;
  ov.innerHTML = `<div class="hny-big"><small>Happy New Year</small><b>${year}</b><span>새해 복 많이 받아요</span></div>`;
  chime(); setTimeout(chime, 400);
  for (let i = 0; i < 6; i++) setTimeout(() => burst(['sparkle', 'heart', 'snow', 'petal'], innerWidth * (.2 + Math.random() * .6), innerHeight * (.25 + Math.random() * .4), 18, 220), i * 450);
  const hide = () => { ov.hidden = true; ov.removeEventListener('click', hide); };
  ov.addEventListener('click', hide); setTimeout(hide, 7000);
  toast(`<b>${year}년</b>이 밝았어요! 새해 복 많이 받아요`, 'party', nyLetter);
}

/* ================= 꽃 도감 ================= */
function renderBook() {
  const el = $('#tab-book');
  const flowers = S.letters.filter(l => l.recipient_id === S.me.id && !pending(l) && l.kind === 'flower');
  const by = {};
  for (const l of [...flowers].sort((a, b) => new Date(at(a)) - new Date(at(b)))) (by[l.style] ||= []).push(l);
  const have = FLOWER_KEYS.filter(k => by[k]).length;
  el.innerHTML = `
    <div class="section-title"><h2>꽃 도감</h2><p>친구에게 받은 꽃이 도감에 모여요</p></div>
    <div class="card book-progress"><div><b>${have}</b> / ${FLOWER_KEYS.length} 종류를 모았어요</div><div class="bar"><i style="width:${have / FLOWER_KEYS.length * 100}%"></i></div></div>
    <div class="book-grid">${FLOWER_KEYS.map((k, n) => {
      const f = FLOWERS[k], list = by[k];
      if (!list) return `<div class="card book-card locked"><span class="book-ic">${ic('flower', 34, '#c3c7dc')}</span><div class="book-no">No.${String(n + 1).padStart(2, '0')}</div><b>${esc(f.name)}</b><small>${esc(f.season)}의 꽃</small><p class="book-mean">꽃말: ? ? ?</p><p class="book-note">아직 받지 못한 꽃이에요</p></div>`;
      const first = list[0];
      return `<button class="card book-card" data-letter="${esc(list[list.length - 1].id)}"><span class="book-ic tint-${f.tint}">${ic('flower', 34, f.ink)}</span><div class="book-no">No.${String(n + 1).padStart(2, '0')}</div><b>${esc(f.name)}</b><small>${esc(f.season)}의 꽃 · ${list.length}송이</small>
        <p class="book-mean">“${esc(f.meaning)}”</p><p class="book-note">${esc(f.note)}</p>
        <p class="book-first">${ic('calendar', 13)} ${new Date(at(first)).toLocaleDateString('ko-KR')} · ${esc(person(first.sender_id).display_name)}님이 처음 건넴</p></button>`;
    }).join('')}</div>`;
  $$('[data-letter]', el).forEach(b => b.addEventListener('click', () => openLetter(b.dataset.letter)));
}

/* ================= 추억앨범 ================= */
function renderAlbum() {
  const el = $('#tab-album');
  const pinned = S.albumMode === 'pinned';
  let inner = '';
  if (pinned) {
    const list = [...S.album.values()].map(a => ({ a, l: S.letters.find(l => l.id === a.letter_id) })).filter(x => x.l)
      .sort((x, y) => new Date(at(y.l)) - new Date(at(x.l)));
    const groups = new Map();
    for (const x of list) { const d = new Date(at(x.l)); const key = `${d.getFullYear()}년 ${d.getMonth() + 1}월`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(x); }
    inner = list.length ? [...groups].map(([m, xs]) => `<h3 class="album-month">${ic('calendar', 16)} ${m}</h3><div class="album-grid">${xs.map(({ a, l }) => {
      const mine = l.sender_id === S.me.id, other = person(mine ? l.recipient_id : l.sender_id);
      return `<button class="card album-card" data-letter="${esc(l.id)}">
        <span class="album-pin">${ic('pin', 14)}</span>
        <div class="album-top"><span class="ic tint-${l.kind === 'flower' ? (FLOWERS[l.style]?.tint || 'pink') : GIFTS[l.kind].tint}">${giftIcon(l, 20)}</span><div><b>${mine ? 'To.' : 'From.'} ${esc(other.display_name)}</b><small>${new Date(at(l)).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} · ${esc(giftLabel(l))}</small></div></div>
        ${l.body ? `<p class="album-body">${esc(l.body.slice(0, 90))}${l.body.length > 90 ? '…' : ''}</p>` : l.ink_v ? '<p class="album-body">손글씨 편지</p>' : ''}
        ${a.note ? `<p class="album-note">${esc(a.note)}</p>` : ''}
      </button>`;
    }).join('')}</div>`).join('') : `<div class="empty card"><b>${ic('album', 40)}</b>아직 담아둔 추억이 없어요.<br>편지를 열고 <b style="display:inline;font-size:inherit">앨범에 담기</b>를 눌러 보세요</div>`;
  } else {
    const stats = new Map();
    for (const l of S.letters) {
      if (pending(l) && l.recipient_id === S.me.id) continue;
      const mine = l.sender_id === S.me.id, o = mine ? l.recipient_id : l.sender_id;
      const s = stats.get(o) || { id: o, sent: 0, got: 0, first: at(l), last: at(l), list: [] };
      s[mine ? 'sent' : 'got']++; s.list.push(l);
      if (at(l) < s.first) s.first = at(l); if (at(l) > s.last) s.last = at(l);
      stats.set(o, s);
    }
    const arr = [...stats.values()].sort((a, b) => (b.sent + b.got) - (a.sent + a.got));
    const cur = stats.get(S.albumFriend) || arr[0];
    inner = arr.length ? `<div class="friend-pick">${arr.map(s => `<button class="rp ${cur?.id === s.id ? 'on' : ''}" data-friend="${esc(s.id)}">${avatar(person(s.id))}<span>${esc(person(s.id).display_name)}</span></button>`).join('')}</div>
      ${cur ? `<div class="card friend-story">
        <div class="story-head">${avatar(person(cur.id))}<div><b>${esc(person(cur.id).display_name)}님과의 기록</b><small>${new Date(cur.first).toLocaleDateString('ko-KR')}부터 · 주고받은 마음 ${cur.sent + cur.got}개</small></div></div>
        <div class="story-stats"><span>${ic('send', 14)} 보낸 마음 <b>${cur.sent}</b></span><span>${ic('inbox', 14)} 받은 마음 <b>${cur.got}</b></span>${Object.keys(GIFTS).map(k => { const n = cur.list.filter(l => l.kind === k).length; return n ? `<span>${ic(GIFTS[k].icon, 14, GIFTS[k].color)} ${GIFTS[k].name} <b>${n}</b></span>` : ''; }).join('')}</div>
        <ol class="timeline">${[...cur.list].sort((a, b) => new Date(at(b)) - new Date(at(a))).map(l => { const mine = l.sender_id === S.me.id; return `<li class="${mine ? 'mine' : ''}"><button data-letter="${esc(l.id)}"><span class="tl-dot">${giftIcon(l, 14)}</span><span class="tl-text"><b>${mine ? '내가 보낸' : '받은'} ${esc(giftLabel(l))}</b>${S.album.has(l.id) ? ` ${ic('pin', 12, '#e77fa6')}` : ''}${pending(l) ? ' <small class="sched">예약</small>' : ''}<small>${esc((l.body || (l.ink_v ? '손글씨 편지' : '')).slice(0, 50))}</small></span><time>${new Date(at(l)).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })}</time></button></li>`; }).join('')}</ol>
      </div>` : ''}` : `<div class="empty card"><b>${ic('users', 40)}</b>아직 주고받은 마음이 없어요</div>`;
  }
  el.innerHTML = `
    <div class="section-title"><h2>추억앨범</h2><p>${pinned ? `담아둔 추억 ${S.album.size}개` : '친구와 주고받은 마음의 기록'}</p></div>
    <div class="seg"><button data-am="pinned" class="${pinned ? 'on' : ''}">${ic('pin', 14)} 담아둔 추억</button><button data-am="friends" class="${pinned ? '' : 'on'}">${ic('users', 14)} 친구별 기록</button></div>
    ${inner}`;
  $$('[data-am]', el).forEach(b => b.addEventListener('click', () => { S.albumMode = b.dataset.am; renderAlbum(); }));
  $$('[data-friend]', el).forEach(b => b.addEventListener('click', () => { S.albumFriend = b.dataset.friend; renderAlbum(); }));
  $$('[data-letter]', el).forEach(b => b.addEventListener('click', () => openLetter(b.dataset.letter)));
}

/* ================= 편지함 ================= */
function renderMailbox() {
  const el = $('#tab-mailbox');
  const inbox = S.mailMode === 'in';
  const list = S.letters.filter(l => (inbox ? l.recipient_id : l.sender_id) === S.me.id && (S.mailKind === 'all' || l.kind === S.mailKind))
    .sort((x, y) => (pending(y) - pending(x)) || new Date(at(y)) - new Date(at(x)));
  el.innerHTML = `
    <div class="section-title"><h2>디지털 편지함</h2><p>${inbox ? '나에게 도착한 마음' : '내가 보낸 마음'}</p></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <div class="seg"><button data-mode="in" class="${inbox ? 'on' : ''}">받은 편지</button><button data-mode="out" class="${inbox ? '' : 'on'}">보낸 편지</button></div>
      <div class="seg">${[['all', '전체'], ...Object.entries(GIFTS).map(([k, g]) => [k, ic(g.icon, 15, g.color) + ' ' + g.name])].map(([k, n]) => `<button data-kind="${k}" class="${S.mailKind === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    </div>
    ${list.length ? `<div class="mail-grid">${list.map(l => {
      const other = person(inbox ? l.sender_id : l.recipient_id);
      const paper = l.kind === 'letter' ? l.style : ({ flower: 'blossom', rainbow: 'snow', heart: 'lavender' })[l.kind];
      const label = l.kind === 'letter' && l.ink_v ? '손글씨 편지' : giftLabel(l);
      return `<button class="envelope paper-${esc(PAPERS[paper] ? paper : 'snow')}${pending(l) ? ' scheduled' : ''}" data-letter="${esc(l.id)}">
        ${inbox && !l.read_at ? '<span class="new">NEW</span>' : ''}
        ${pending(l) ? `<span class="new sched">${ic('clock', 12)} 예약</span>` : ''}
        ${S.album.has(l.id) ? `<span class="pinmark">${ic('pin', 13)}</span>` : ''}
        <span class="stamp">${giftIcon(l, 22)}</span>
        <span class="seal">${ic(l.ink_v ? 'brush' : 'snowflake', 16)}</span>
        <span class="who">${inbox ? 'From.' : 'To.'} ${esc(other.display_name)}</span>
        <span class="when">${pending(l) ? `${esc(fmtWhen(l.deliver_at))} 도착 예정` : `${ago(at(l))} · ${esc(label)}`}</span>
        ${!inbox && !pending(l) ? `<span class="readmark">${l.read_at ? ic('check', 13) + ' 읽음' : '안 읽음'}</span>` : ''}
      </button>`;
    }).join('')}</div>` : `<div class="empty card"><b>${ic('inbox', 40)}</b>${inbox ? '아직 도착한 편지가 없어요' : '아직 보낸 편지가 없어요'}<br><button class="btn sm" style="margin-top:12px" data-go="write">첫 편지 쓰기</button></div>`}`;
  $$('[data-mode]', el).forEach(b => b.addEventListener('click', () => { S.mailMode = b.dataset.mode; renderMailbox(); }));
  $$('[data-kind]', el).forEach(b => b.addEventListener('click', () => { S.mailKind = b.dataset.kind; renderMailbox(); }));
  $$('[data-letter]', el).forEach(b => b.addEventListener('click', () => openLetter(b.dataset.letter)));
  $('[data-go="write"]', el)?.addEventListener('click', () => setTab('write'));
}
function letterHTML(l, preview = false) {
  const from = person(l.sender_id), to = person(l.recipient_id);
  const paper = l.kind === 'letter' ? (PAPERS[l.style] ? l.style : 'snow') : ({ flower: 'blossom', rainbow: 'snow', heart: 'lavender' })[l.kind];
  const f = l.kind === 'flower' ? FLOWERS[l.style] : null;
  const big = l.kind === 'letter' ? '' : `<div class="gift-big"><span class="gift-badge tint-${f?.tint || GIFTS[l.kind].tint}">${giftIcon(l, 60)}</span></div>
    <p style="text-align:center;position:relative;margin:10px 0 0;font-family:var(--hand);font-size:22px">${esc(giftLabel(l))} ${l.kind === 'flower' ? '한 송이를' : '하나를'} 보냈어요</p>
    ${f ? `<p class="flower-mean">꽃말 · ${esc(f.meaning)}</p>` : ''}`;
  const hand = l.kind === 'letter' && (l.ink || l.ink_v);
  const dateStr = pending(l) ? `${fmtWhen(l.deliver_at)} 도착 예정` : at(l) ? new Date(at(l)).toLocaleDateString('ko-KR') : '';
  return `<div class="letter-open paper-${paper}${preview ? ' still' : ''}">
    <p class="to">To. ${esc(to.display_name)}</p>
    ${big}
    ${hand ? '<div class="ink-view"><canvas class="ink-canvas"></canvas></div>' : ''}
    ${l.body ? `<div class="body">${linkify(l.body)}</div>` : l.kind === 'letter' && preview && !hand ? '<div class="body pv-empty">위 칸에 쓴 글이 여기 보여요</div>' : ''}
    <p class="from">From. ${esc(from.display_name)}${dateStr ? ` · <small>${esc(dateStr)}</small>` : ''}</p>
  </div>`;
}
async function paintInk(root, l) {
  const cv = $('.ink-view canvas', root); if (!cv) return;
  if (!l.ink && l.ink_v) { try { l.ink = await api.letterInk(l.id); } catch { /* 아래에서 빈 캔버스 */ } }
  drawInk(cv, l.ink);
}
async function openLetter(id) {
  const l = S.letters.find(x => x.id === id);
  if (!l) return;
  const inbox = l.recipient_id === S.me.id;
  const other = inbox ? l.sender_id : l.recipient_id;
  const albumBox = () => {
    const a = S.album.get(l.id);
    return a ? `<div class="album-box on"><span>${ic('pin', 15, '#e77fa6')} 앨범에 담아둔 편지</span>
        <input class="input" id="albumNote" maxlength="120" placeholder="이 추억에 남길 한 줄 메모" value="${esc(a.note || '')}">
        <button class="btn ghost sm" data-act="noteSave">메모 저장</button><button class="btn ghost sm" data-act="unpin">빼기</button></div>`
      : `<div class="album-box"><button class="btn ghost sm" data-act="pin">${ic('album', 15)} 추억앨범에 담기</button></div>`;
  };
  const body = openModal(`${letterHTML(l)}
    ${pending(l) ? `<p class="sched-note">${ic('clock', 15)} 아직 배달 전이에요. ${esc(person(other).display_name)}님은 ${esc(fmtWhen(l.deliver_at))}에 받아요.</p>` : `<div id="albumWrap">${albumBox()}</div>`}
    <div class="letter-actions">
      ${pending(l) ? `<button class="btn ghost sm" data-act="cancel" style="color:#d6456e">${ic('x', 15)} 예약 취소</button>` : `<button class="btn ghost sm" data-act="hide">내 편지함에서 지우기</button>`}
      <button class="btn ghost sm" data-act="chat">${ic('chat', 15)} 메시지</button>
      ${inbox ? `<button class="btn ghost sm" data-act="heart">${ic('heart', 15, GIFTS.heart.color)} 하트로 답하기</button><button class="btn sm" data-act="reply">${ic('pen', 15)} 답장 쓰기</button>` : ''}
    </div>`);
  paintInk(body, l);
  if (inbox && !l.read_at) {
    l.read_at = new Date().toISOString();
    const r = $('.letter-open', body).getBoundingClientRect();
    burst(giftFx(l), r.left + r.width / 2, r.top + 80, 14);
    api.markLetterRead(id).catch(() => {});
    renderBadges(); if (S.tab !== 'garden') render();
  }
  const wire = () => $$('[data-act]', body).forEach(b => { if (b.dataset.wired) return; b.dataset.wired = 1; b.addEventListener('click', () => act(b)); });
  const redrawAlbum = () => { $('#albumWrap', body).innerHTML = albumBox(); wire(); if (S.tab === 'album' || S.tab === 'mailbox') render(); };
  async function act(b) {
    const a = b.dataset.act;
    if (a === 'reply') { closeModal(); S.write = { ...S.write, to: other, kind: 'letter' }; setTab('write'); }
    if (a === 'chat') { closeModal(); openChat(other); }
    if (a === 'heart') { await quickGift(other, 'heart', b, '고마워요'); b.disabled = true; }
    if (a === 'pin' || a === 'noteSave') {
      b.disabled = true;
      try {
        const row = await api.albumAdd(l.id, $('#albumNote', body)?.value.trim() || S.album.get(l.id)?.note || null);
        S.album.set(l.id, row); redrawAlbum();
        if (a === 'pin') { const r = $('#albumWrap', body).getBoundingClientRect(); burst(['sparkle', 'petal'], r.left + 60, r.top, 10, 80); toast('추억앨범에 담았어요', 'check'); }
        else toast('메모를 저장했어요', 'check');
      } catch (e) { b.disabled = false; toast('담지 못했어요: ' + esc(errText(e)), 'alert'); }
    }
    if (a === 'unpin') {
      try { await api.albumRemove(l.id); S.album.delete(l.id); redrawAlbum(); } catch (e) { toast('빼지 못했어요: ' + esc(errText(e)), 'alert'); }
    }
    if (a === 'cancel') {
      if (!(await ask({ title: '예약한 편지를 취소할까요?', text: '편지는 삭제되고 도착하지 않아요.', icon: 'clock', ok: '예약 취소', cancel: '그대로 두기', danger: true }))) return;
      try {
        if (!(await api.cancelLetter(id))) throw new Error('이미 배달된 편지예요');
        S.letters = S.letters.filter(x => x.id !== id); closeModal(); render(); toast('예약을 취소했어요', 'trash');
      } catch (e) { toast('취소하지 못했어요: ' + esc(errText(e)), 'alert'); }
    }
    if (a === 'hide') {
      if (!(await ask({ title: '내 편지함에서 지울까요?', text: '상대방의 편지함에는 남아 있어요.', icon: 'trash', ok: '지우기', danger: true }))) return;
      try { await api.hideLetter(id); S.letters = S.letters.filter(x => x.id !== id); S.album.delete(id); closeModal(); render(); toast('편지를 지웠어요', 'trash'); }
      catch (e) { toast('지우지 못했어요: ' + esc(errText(e)), 'alert'); }
    }
  }
  wire();
}

/* ================= 보내기 ================= */
const pad2 = n => String(n).padStart(2, '0');
const toLocalInput = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
function schedulePresets() {
  const now = new Date(), y = now.getFullYear();
  let eve = new Date(y, 11, 31, 23, 59); if (eve - now < 5 * 60000) eve = new Date(y + 1, 11, 31, 23, 59);
  const ny = new Date(y + 1, 0, 1, 0, 0);
  const hour = new Date(Math.ceil((now.getTime() + 60 * 60000) / 60000) * 60000);
  const morn = new Date(y, now.getMonth(), now.getDate() + 1, 9, 0);
  return [['12월 31일 밤 11:59', eve], ['새해 1월 1일 0시', ny], ['1시간 뒤', hour], ['내일 아침 9시', morn]];
}
function renderWrite() {
  const el = $('#tab-write');
  const w = S.write;
  const people = byClose(others());
  const isLetter = w.kind === 'letter', hand = isLetter && w.mode === 'hand';
  const styles = isLetter ? Object.entries(PAPERS).map(([k, n]) => `<button type="button" class="chip paper-${k} ${w.style === k ? 'on' : ''}" data-style="${k}"><i></i>${n}</button>`).join('')
    : w.kind === 'flower' ? FLOWER_KEYS.map(k => { const f = FLOWERS[k]; return `<button type="button" class="chip flower-chip ${w.style === k ? 'on' : ''}" data-style="${k}" title="꽃말: ${esc(f.meaning)}">${ic('flower', 15, f.ink)} ${f.name}</button>`; }).join('') : '';
  el.innerHTML = `
    <div class="section-title"><h2>마음 보내기</h2><p>한 해 동안 고마웠던 사람에게</p></div>
    <div class="write-wrap">
      <form class="card write-form" id="writeForm">
        <div class="field"><span class="label">받는 사람</span>
          ${people.length ? `<input class="input" id="toSearch" placeholder="이름으로 찾기" style="margin-bottom:8px">
          <div class="recipient-pick" id="rpick">${people.map(p => `<button type="button" class="rp ${w.to === p.id ? 'on' : ''}" data-to="${esc(p.id)}" data-name="${esc(p.display_name.toLowerCase())}">${avatar(p)}<span>${esc(p.display_name)}${starMark(p.id)}</span></button>`).join('')}</div>`
          : '<p class="empty" style="padding:10px">아직 정원에 다른 친구가 없어요. 사이트 주소를 친구에게 알려 주세요!</p>'}
        </div>
        <div class="field"><span class="label">무엇을 보낼까요?</span>
          <div class="kinds">${Object.entries(GIFTS).map(([k, g]) => `<button type="button" class="kind ${w.kind === k ? 'on' : ''}" data-kind="${k}"><b>${ic(g.icon, 28, g.color)}</b>${g.name}</button>`).join('')}</div>
        </div>
        ${styles ? `<div class="field"><span class="label">${isLetter ? '편지지' : '꽃 종류'}</span><div class="chips">${styles}</div>
          ${w.kind === 'flower' ? `<p class="flower-hint" id="flowerHint">${ic('book', 14)} ${esc(FLOWERS[w.style]?.name)}의 꽃말 · <b>${esc(FLOWERS[w.style]?.meaning)}</b></p>` : ''}</div>` : ''}
        ${isLetter ? `<div class="field"><span class="label">쓰는 방법</span>
          <div class="seg" style="margin:0"><button type="button" data-wmode="type" class="${hand ? '' : 'on'}">${ic('keyboard', 15)} 키보드</button><button type="button" data-wmode="hand" class="${hand ? 'on' : ''}">${ic('brush', 15)} 손글씨</button></div></div>` : ''}
        ${hand ? `<div class="field"><span class="label">손글씨 편지</span><div class="ink-pad paper-${PAPERS[w.style] ? w.style : 'snow'}" id="inkPad"></div></div>`
        : `<div class="field"><label for="wBody">${isLetter ? '편지 내용' : '한 줄 메모 (선택)'}</label>
          <textarea class="textarea" id="wBody" maxlength="${isLetter ? 2000 : 120}" placeholder="${isLetter ? '올해 고마웠던 순간을 적어 보세요' : '짧은 한마디를 남겨도 좋아요'}" style="${isLetter ? '' : 'min-height:70px'}">${esc(w.body)}</textarea>
          <div class="count" id="wCount"></div>
        </div>`}
        <div class="field"><span class="label">언제 도착할까요?</span>
          <div class="seg" style="margin:0"><button type="button" data-when="now" class="${w.when === 'now' ? 'on' : ''}">${ic('send', 15)} 지금 보내기</button><button type="button" data-when="later" class="${w.when === 'later' ? 'on' : ''}">${ic('clock', 15)} 예약하기</button></div>
          ${w.when === 'later' ? `<div class="sched-box">
            <div class="chips">${schedulePresets().map(([n, d]) => `<button type="button" class="chip" data-preset="${toLocalInput(d)}">${ic('calendar', 14)} ${n}</button>`).join('')}</div>
            ${pickBtn('id="wAt" aria-label="도착할 날짜와 시각 고르기" aria-haspopup="dialog"', w.at ? esc(fmtWhen(new Date(w.at))) : '날짜와 시각 고르기', !w.at)}
            <small id="wAtHint">${w.at ? `${esc(fmtWhen(new Date(w.at)))}에 도착해요` : '도착할 날짜와 시각을 골라 주세요'}</small>
          </div>` : ''}
        </div>
        <p class="err" id="wErr">${isActive() ? '' : notActiveMsg('보낼') + '.'}</p>
        <button class="btn" id="wSend" ${isActive() ? '' : 'disabled'}>${ic(w.when === 'later' ? 'clock' : 'send', 16)} ${GIFTS[w.kind].name} ${w.when === 'later' ? '예약하기' : '보내기'}</button>
      </form>
      <div class="card preview" id="wPrevCard"><div class="label pv-head">미리보기 <span class="pv-tag">받는 사람에게 이렇게 보여요 · 여기는 쓸 수 없어요</span></div><div id="wPreview" title="누르면 쓰는 칸으로 가요"></div></div>
    </div>`;
  const form = $('#writeForm', el);
  const ta = $('#wBody', el);
  const upd = () => {
    if (ta) { w.body = ta.value; $('#wCount', el).textContent = `${ta.value.length} / ${ta.maxLength}`; }
    const pv = { sender_id: S.me.id, recipient_id: w.to || 'none', kind: w.kind, style: w.style, body: hand ? null : w.body.trim() || null, ink: hand ? w.ink : null, ink_v: hand ? 1 : null, id: 'preview' };
    $('#wPreview', el).innerHTML = letterHTML(pv, true).replace('To. 알 수 없음', 'To. 받는 사람');
    if (hand) drawInk($('#wPreview .ink-view canvas', el), w.ink);
  };
  ta?.addEventListener('input', upd);
  // 미리보기를 눌러도 헛탕치지 않게: 실제로 쓰는 칸으로 데려간다
  $('#wPreview', el).addEventListener('click', () => {
    const target = ta || $('#inkPad', el); if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (ta) ta.focus({ preventScroll: true });
    target.classList.remove('flash-field'); void target.offsetWidth; target.classList.add('flash-field');
    toast(ta ? '편지는 여기에 써 주세요' : '손글씨는 여기에 써 주세요', 'pen');
  });
  if (hand) createInkPad($('#inkPad', el), w.ink, d => { w.ink = d; upd(); }, () => ask({ title: '손글씨를 모두 지울까요?', text: '지운 글씨는 되돌릴 수 없어요.', icon: 'trash', ok: '모두 지우기', danger: true }));
  upd();
  $('#toSearch', el)?.addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); $$('.rp', el).forEach(b => { b.hidden = q && !b.dataset.name.includes(q); }); });
  $$('[data-to]', el).forEach(b => b.addEventListener('click', () => { w.to = b.dataset.to; $$('.rp', el).forEach(x => x.classList.toggle('on', x === b)); upd(); }));
  $$('[data-kind]', el).forEach(b => b.addEventListener('click', () => {
    w.kind = b.dataset.kind;
    w.style = w.kind === 'letter' ? (PAPERS[w.style] ? w.style : 'snow') : w.kind === 'flower' ? (FLOWERS[w.style] ? w.style : 'tulip') : 'snow';
    if (w.kind !== 'letter') w.body = w.body.slice(0, 120);
    renderWrite();
  }));
  $$('[data-wmode]', el).forEach(b => b.addEventListener('click', () => { w.mode = b.dataset.wmode; renderWrite(); }));
  $$('[data-when]', el).forEach(b => b.addEventListener('click', () => { w.when = b.dataset.when; renderWrite(); }));
  const setAt = v => { w.at = v; const i = $('#wAt', el); if (i) { i.classList.toggle('ph', !v); $('span', i).textContent = v ? fmtWhen(new Date(v)) : '날짜와 시각 고르기'; } $('#wAtHint', el).textContent = v ? `${fmtWhen(new Date(v))}에 도착해요` : '도착할 날짜와 시각을 골라 주세요'; };
  $('#wAt', el)?.addEventListener('click', async () => {
    const v = await pickDateTime({ value: w.at, min: new Date(Date.now() + 5 * 60000) });
    if (v) { setAt(v); $$('[data-preset]', el).forEach(x => x.classList.toggle('on', x.dataset.preset === v)); }
  });
  $$('[data-preset]', el).forEach(b => b.addEventListener('click', () => { setAt(b.dataset.preset); $$('[data-preset]', el).forEach(x => x.classList.toggle('on', x === b)); }));
  $$('[data-style]', el).forEach(b => b.addEventListener('click', () => {
    w.style = b.dataset.style; $$('[data-style]', el).forEach(x => x.classList.toggle('on', x === b));
    if (hand) $('#inkPad', el).className = 'ink-pad paper-' + w.style;
    const fh = $('#flowerHint', el); if (fh) fh.innerHTML = `${ic('book', 14)} ${esc(FLOWERS[w.style].name)}의 꽃말 · <b>${esc(FLOWERS[w.style].meaning)}</b>`;
    upd();
  }));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#wErr', el);
    if (!w.to) return (err.textContent = '받는 사람을 골라 주세요.');
    if (hand && !w.ink) return (err.textContent = '손글씨로 마음을 적어 주세요.');
    if (isLetter && !hand && !w.body.trim()) return (err.textContent = '편지 내용을 적어 주세요.');
    let deliverAt = null;
    if (w.when === 'later') {
      const d = new Date(w.at);
      if (!w.at || isNaN(d)) return (err.textContent = '도착할 날짜와 시각을 골라 주세요.');
      if (d - Date.now() < 4 * 60000) return (err.textContent = '예약은 지금부터 5분 뒤부터 할 수 있어요.');
      if (d - Date.now() > 365 * 86400000) return (err.textContent = '예약은 1년 안으로만 할 수 있어요.');
      deliverAt = d.toISOString();
    }
    const btn = $('#wSend', el); btn.disabled = true; err.textContent = '';
    try {
      const row = await api.sendLetter({ to: w.to, kind: w.kind, style: w.style, body: hand ? null : w.body.trim(), ink: hand ? w.ink : null, deliverAt });
      if (hand) row.ink = w.ink;
      S.letters.unshift(row);
      flyEnvelope(btn, giftIcon(row, 40));
      const name = esc(person(w.to).display_name);
      if (pending(row)) toast(`<b>${name}</b>님에게 ${esc(fmtWhen(row.deliver_at))}에 도착하도록 예약했어요`, 'clock', () => { S.mailMode = 'out'; setTab('mailbox'); });
      else toast(`<b>${name}</b>님에게 ${esc(josa(giftLabel(row), '을/를'))} 보냈어요`, giftIcon(row, 20));
      S.write = { ...w, body: '', ink: null, at: '' };
      setTimeout(renderWrite, 400); renderBadges();
    } catch (ex) { err.textContent = '보내지 못했어요: ' + sendErr(ex); btn.disabled = false; }
  });
}
async function quickGift(to, kind, fromEl, body = null) {
  if (!isActive()) return toast(notActiveMsg('보낼'), 'moon');
  const style = kind === 'flower' ? FLOWER_KEYS[Math.floor(Math.random() * FLOWER_KEYS.length)] : 'snow';
  try {
    const row = await api.sendLetter({ to, kind, style, body });
    S.letters.unshift(row);
    const r = fromEl?.getBoundingClientRect();
    if (r) burst(giftFx(row), r.left + r.width / 2, r.top + r.height / 2, 10, 90);
    toast(`<b>${esc(person(to).display_name)}</b>님에게 ${esc(josa(giftLabel(row), '을/를'))} 건넸어요`, giftIcon(row, 20));
    if (S.tab === 'garden') renderGarden();
  } catch (e) { toast('보내지 못했어요: ' + esc(sendErr(e)), 'alert'); }
}

/* ================= 채팅 (1:1 · 단톡방) ================= */
// 열린 대화방은 1:1(S.chat.partner) 이나 단톡방(S.chat.group) 중 하나. 보낼 곳(dest)은 { to } 또는 { group }
const groupOf = id => S.groups.find(g => g.id === id);
const groupMembers = g => (g?.members || []).filter(id => id !== S.me.id);
function groupName(g) {
  if (g?.name) return g.name;
  const names = groupMembers(g).map(id => person(id).display_name);
  return names.length ? names.slice(0, 4).join(', ') + (names.length > 4 ? ` 외 ${names.length - 4}명` : '') : '빈 단톡방';
}
function groupAvatar(g) {
  const ids = groupMembers(g).slice(0, 4);
  return `<span class="g-av n${ids.length}" aria-hidden="true">${ids.map(id => avatar(person(id))).join('') || ic('users', 18)}</span>`;
}
const roomKey = () => S.chat.group ? 'g:' + S.chat.group : S.chat.partner;
const destKey = d => d.group ? 'g:' + d.group : d.to;
const curDest = () => S.chat.group ? { group: S.chat.group } : { to: S.chat.partner };
const roomOpen = () => !!(S.chat.partner || S.chat.group);
const folderOf = d => d.group ? 'g-' + d.group : d.to;
const isOwner = g => !!g && g.owner_id === S.me.id;
const BOT = { id: 'bot', display_name: '정원 봇' };
const botAvatar = () => `<span class="avatar bot-av" aria-hidden="true">${ic('bot', 18, '#fff')}</span>`;
const fromMe = m => m.sender_id === S.me.id && m.kind !== 'bot';
const sKey = m => m.kind === 'bot' ? 'bot' : m.sender_id;
const previewOf = m => m.body || (m.image_path || m.image_local ? '사진' : m.file_name ? '파일: ' + m.file_name : '');
// 사라지는 메시지 (1:1)
const TIMER_OPTS = [[0, '끄기'], [300, '5분'], [3600, '1시간'], [86400, '24시간'], [604800, '7일']];
const ttlLabel = t => (TIMER_OPTS.find(o => o[0] === t) || [0, '끄기'])[1];
const timerOf = id => S.timers.get(id)?.ttl || 0;
const expired = m => !!m.expires_at && new Date(m.expires_at) <= Date.now();
function leftLabel(at) {
  const s = (new Date(at) - Date.now()) / 1000;
  if (s >= 86400) return Math.floor(s / 86400) + '일';
  if (s >= 3600) return Math.floor(s / 3600) + '시간';
  if (s >= 60) return Math.ceil(s / 60) + '분';
  return '곧';
}
function vanishBarHTML(id) {
  const t = S.timers.get(id);
  if (!t?.ttl) return '';
  const by = t.set_by === S.me.id ? '내가' : t.set_by ? `${esc(person(t.set_by).display_name)}님이` : '';
  return `${ic('clock', 15)}<span>새 메시지는 <b>${ttlLabel(t.ttl)}</b> 뒤 사라져요${by ? ` · ${by} 설정` : ''}</span><button type="button" class="link-btn underline" data-timer>바꾸기</button>`;
}
function refreshTimerUI() {
  const id = S.chat.partner; if (!id) return;
  const on = timerOf(id) > 0, bar = $('#vanishBar'), btn = $('#timerBtn');
  if (bar) { bar.innerHTML = vanishBarHTML(id); bar.hidden = !on; $('[data-timer]', bar)?.addEventListener('click', () => openTimer(id)); }
  if (btn) { btn.classList.toggle('timer-on', on); btn.innerHTML = ic('clock', 16, on ? '#7b74d6' : '#8a8fb5'); btn.title = on ? `사라지는 메시지: ${ttlLabel(timerOf(id))}` : '사라지는 메시지'; }
}
async function openTimer(id) {
  if (!isActive()) return toast(notActiveMsg('바꿀'), 'moon');
  if (isBlocked(id)) return toast('차단한 친구와는 바꿀 수 없어요', 'ban');
  const cur = timerOf(id);
  const v = await pick({ title: '사라지는 메시지', icon: 'clock', value: String(cur),
    options: TIMER_OPTS.map(([t, label]) => ({ v: String(t), label, sub: t ? `이제부터 보내는 메시지가 ${label} 뒤 두 사람 모두에게서 사라져요` : '새 메시지가 사라지지 않아요 (이미 보낸 메시지는 그대로)',
      html: menuIc('clock', t ? '#7b74d6' : '#8a8fb5') })) });
  if (v === null || Number(v) === cur) return;
  try { await api.setDmTimer(id, Number(v)); }
  catch (ex) { toast(esc(errText(ex)), 'alert'); }
}
function onDmTimer(t) {
  const old = timerOf(t.partner);
  S.timers.set(t.partner, { ttl: t.ttl, set_by: t.set_by });
  if (old === t.ttl) return;
  const who = t.set_by === S.me.id ? '내가' : `${person(t.set_by || t.partner).display_name}님이`;
  const line = t.ttl ? `${who} 사라지는 메시지를 켰어요 · 새 메시지는 ${ttlLabel(t.ttl)} 뒤 사라져요` : `${who} 사라지는 메시지를 껐어요`;
  if (S.chat.partner === t.partner) {
    S.chat.msgs.push({ id: 'sys-' + Math.random(), kind: 'system', body: line, created_at: new Date().toISOString() });
    drawMsgs(); refreshTimerUI();
  } else if (t.set_by !== S.me.id) toast(esc(line), 'clock', () => openChat(t.partner));
  if (S.tab === 'chat') renderChatListOnly();
}
const chatUnread = () => shownConvs().reduce((a, c) => a + (c.unread || 0), 0) + S.groups.reduce((a, g) => a + (g.unread || 0), 0);

function renderChat() {
  const el = $('#tab-chat');
  const g = S.chat.group ? groupOf(S.chat.group) : null;
  const p = !g && S.chat.partner ? person(S.chat.partner) : null;
  const blocked = !!p && isBlocked(p.id), can = isActive();
  el.innerHTML = `
    <div class="card chat-wrap ${p || g ? 'in-room' : ''}">
      <aside class="chat-list">${convListHTML()}</aside>
      <section class="room" id="room">
        ${p || g ? `
          <div class="room-head"><button class="back" id="roomBack" aria-label="목록으로">‹</button>
            ${g ? `${groupAvatar(g)}<div><b>${esc(groupName(g))}</b><small>${ic('users', 12)} ${g.members.length}명${isOwner(g) ? ` · ${ic('crown', 12, '#e0a526')} 방장` : ''}</small></div>
            <div class="actions"><button class="mini meet-btn" id="meetBtn" title="회의" aria-label="회의">${ic('meet', 16, '#7b74d6')}</button><button class="mini" id="gInvite" title="친구 초대" aria-label="친구 초대">${ic('userPlus', 16, '#7b74d6')}</button><button class="mini" id="gMenu" title="단톡방 메뉴" aria-label="단톡방 메뉴" aria-haspopup="true">${ic('more', 16, '#8a8fb5')}</button></div>`
            : `${avatar(p)}<div><b>${esc(p.display_name)}</b>${moodChip(p.id)}<small id="roomStatus" data-seen="${esc(p.id)}">${seenHTML(p.id)}</small></div>
            <div class="actions"><button class="mini pink wide-only" data-gift="flower" title="꽃 보내기" aria-label="꽃 보내기">${ic('flower', 16, GIFTS.flower.color)}</button><button class="mini butter wide-only" data-gift="heart" title="하트 보내기" aria-label="하트 보내기">${ic('heart', 16, GIFTS.heart.color)}</button><button class="mini wide-only" data-gift="letter" title="편지 쓰기" aria-label="편지 쓰기">${ic('mail', 16, GIFTS.letter.color)}</button><button class="mini meet-btn" id="meetBtn" title="회의" aria-label="회의" ${blocked ? 'disabled' : ''}>${ic('meet', 16, '#7b74d6')}</button><button class="mini${timerOf(p.id) ? ' timer-on' : ''}" id="timerBtn" title="사라지는 메시지" aria-label="사라지는 메시지">${ic('clock', 16, timerOf(p.id) ? '#7b74d6' : '#8a8fb5')}</button><button class="mini wide-only" id="reportBtn" title="대화 신고" aria-label="대화 신고">${ic('flag', 16, '#d6456e')}</button><button class="mini wide-only" id="blockBtn" title="${blocked ? '차단 해제' : '차단하기'}" aria-label="${blocked ? '차단 해제' : '차단하기'}">${ic('ban', 16, '#8a8fb5')}</button><button class="mini dm-more" id="dmMore" title="더보기" aria-label="더보기" aria-haspopup="true">${ic('more', 16, '#8a8fb5')}</button></div>`}
          </div>
          <div class="meet-bar" id="meetBar" hidden></div>
          ${p ? `<div class="vanish-bar" id="vanishBar" ${timerOf(p.id) ? '' : 'hidden'}>${vanishBarHTML(p.id)}</div>` : ''}
          <div class="msgs" id="msgs"></div>
          <div class="typing-slot" id="typingSlot" aria-live="polite" hidden></div>
          <button class="jump" id="jump" hidden>↓ 새 메시지</button>
          <div class="attach-menu" id="attachMenu" hidden>
            <button type="button" data-attach="photo"><span class="tint-pink">${ic('image', 22)}</span>사진</button>
            <button type="button" data-attach="file"><span class="tint-lav">${ic('file', 22)}</span>파일</button>
            <button type="button" data-attach="link"><span class="tint-mint">${ic('link', 22)}</span>링크</button>
          </div>
          ${blocked ? `<div class="blocked-bar">${ic('ban', 18)}<span>차단한 친구예요. 서로 메시지와 편지를 보낼 수 없어요.</span><button type="button" class="btn ghost sm" id="unblockBar">차단 해제</button></div>` : ''}
          <div class="mention-pop" id="mentionPop" role="listbox" aria-label="태그할 친구" hidden></div>
          <div class="reply-bar" id="replyBar" hidden></div>
          <form class="composer" id="composer" ${blocked ? 'hidden' : ''}>
            <button type="button" class="quick plus" id="attach" title="사진·파일·링크 보내기" aria-label="사진·파일·링크 보내기" aria-haspopup="true" ${can ? '' : 'disabled'}>${ic('plus', 22, '#7b74d6')}</button>
            ${g ? '' : `<button type="button" class="quick" id="snowball" title="눈뭉치 던지기" aria-label="눈뭉치 던지기">${ic('snowflake', 20, '#6f9be8')}</button>`}
            <textarea id="msgInput" rows="1" maxlength="1000" placeholder="${can ? (g ? '메시지 (@로 태그)' : '메시지를 입력하세요') : (S.profile?.status === 'suspended' ? '이용이 정지되어 보낼 수 없어요' : '법정대리인 동의 확인 후 보낼 수 있어요')}" ${can ? '' : 'disabled'}></textarea>
            <button class="send" id="sendBtn" disabled>전송</button>
          </form>` : `<div class="room-empty"><div><div class="big-ic">${ic('chat', 44)}</div>대화를 골라 주세요</div></div>`}
      </section>
    </div>`;
  bindConvList(el);
  fullChat(!!(p || g));
  if (!p && !g) return;
  const dest = curDest();
  $('#roomBack', el).addEventListener('click', () => { closeRoom(); renderChat(); });
  $('#meetBtn', el).addEventListener('click', () => { if (!isActive()) { toast('지금은 회의를 열 수 없어요', 'alert'); return; } MEET.openFor(curDest()); });
  MEET.drawBar();
  if (g) {
    $('#gInvite', el).addEventListener('click', () => inviteToGroup(g.id));
    $('#gMenu', el).addEventListener('click', () => groupMenu(g.id));
  } else {
    $$('[data-gift]', el).forEach(b => b.addEventListener('click', () => {
      if (b.dataset.gift === 'letter') { S.write = { ...S.write, to: p.id, kind: 'letter' }; setTab('write'); }
      else quickGift(p.id, b.dataset.gift, b);
    }));
    $('#snowball', el).addEventListener('click', e => poke(p.id, e.currentTarget));
    $('#reportBtn', el).addEventListener('click', () => openReport(p.id));
    $('#timerBtn', el).addEventListener('click', () => openTimer(p.id));
    // 좁은 화면: 꽃·하트·편지·신고·차단을 더보기 메뉴로
    $('#dmMore', el).addEventListener('click', async e => {
      const btn = e.currentTarget;
      const v = await pick({ title: p.display_name, icon: 'more', options: [
        ...(blocked ? [] : [
          { v: 'flower', label: '꽃 보내기', html: menuIc('flower', GIFTS.flower.color) },
          { v: 'heart', label: '하트 보내기', html: menuIc('heart', GIFTS.heart.color) },
          { v: 'letter', label: '편지 쓰기', html: menuIc('mail', GIFTS.letter.color) }]),
        { v: 'report', label: '대화 신고', html: menuIc('flag', '#d6456e') },
        ...(isOp(p.id) && !blocked ? [] : [{ v: 'block', label: blocked ? '차단 해제' : '차단하기', sub: '상대에게 알리지 않아요', html: menuIc('ban', null, 'danger') }])] });
      if (v === 'letter') { S.write = { ...S.write, to: p.id, kind: 'letter' }; setTab('write'); }
      else if (v === 'flower' || v === 'heart') quickGift(p.id, v, btn);
      else if (v === 'report') openReport(p.id);
      else if (v === 'block') (blocked ? unblockUser(p.id) : blockUser(p.id));
    });
    $('#vanishBar [data-timer]', el)?.addEventListener('click', () => openTimer(p.id));
    $('#blockBtn', el).addEventListener('click', () => (blocked ? unblockUser(p.id) : blockUser(p.id)));
    $('#unblockBar', el)?.addEventListener('click', () => unblockUser(p.id));
    if (blocked) $$('[data-gift], #snowball, #timerBtn', el).forEach(b => { b.disabled = true; });
  }
  // + 버튼: 사진 / 파일 / 링크
  const menu = $('#attachMenu', el), plus = $('#attach', el);
  const hideMenu = () => { menu.hidden = true; plus.classList.remove('open'); };
  plus.addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; plus.classList.toggle('open', !menu.hidden); });
  document.addEventListener('click', function off(e) { if (!el.contains(menu)) return document.removeEventListener('click', off); if (!menu.contains(e.target)) hideMenu(); });
  const choose = (accept, cb) => {
    hideMenu();
    const inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true; if (accept) inp.accept = accept;
    inp.addEventListener('change', () => cb([...inp.files]));
    inp.click();
  };
  $('[data-attach="photo"]', el).addEventListener('click', () => choose('image/*', fs => sendFiles(dest, fs, 'photo')));
  $('[data-attach="file"]', el).addEventListener('click', () => choose('', fs => sendFiles(dest, fs, 'file')));
  $('[data-attach="link"]', el).addEventListener('click', () => { hideMenu(); openLinkSheet(dest); });
  // 파일을 대화방에 끌어다 놓아도 보낸다
  const room = $('#room', el);
  const canDrop = e => can && !blocked && e.dataTransfer?.types?.includes('Files');
  room.addEventListener('dragover', e => { if (canDrop(e)) { e.preventDefault(); room.classList.add('drop'); } });
  room.addEventListener('dragleave', e => { if (!room.contains(e.relatedTarget)) room.classList.remove('drop'); });
  room.addEventListener('drop', e => { room.classList.remove('drop'); if (!canDrop(e)) return; e.preventDefault(); sendFiles(dest, [...e.dataTransfer.files]); });
  const input = $('#msgInput', el), send = $('#sendBtn', el), box = $('#msgs', el);
  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(120, input.scrollHeight) + 'px'; send.disabled = !input.value.trim(); };
  input.addEventListener('input', () => {
    grow();
    if (g) drawMention(input); else drawCmdHint(input);
    const now = Date.now();
    if (input.value && !input.value.startsWith('/') && now - S.chat.sentTyping > 2000) { S.chat.room?.typing(true); S.chat.sentTyping = now; }
    if (!input.value) { S.chat.room?.typing(false); S.chat.sentTyping = 0; }
  });
  input.addEventListener('keydown', e => {
    if (g && mentionKey(e, input)) return;
    // 명령어 목록이 떠 있을 때 Enter: 다 적은 명령어가 아니면 첫 번째 명령어를 고른다
    const cp = $('#mentionPop');
    if (!g && e.key === 'Enter' && !e.isComposing && cp?.dataset.cmd && !cp.hidden && !CHAT_CMDS.some(([c]) => c === input.value.trim())) {
      e.preventDefault(); $('[data-cmd]', cp)?.dispatchEvent(new MouseEvent('mousedown', { cancelable: true })); return;
    }
    if (e.key === 'Escape' && S.chat.reply) return setReply(null);
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#composer', el).requestSubmit(); }
  });
  input.addEventListener('click', () => g && drawMention(input));
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) hideMention(); }, 150));
  $('#composer', el).addEventListener('submit', e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    if (text.startsWith('/') && chatCommand(dest, text)) {
      input.value = ''; grow(); hideMention(); const pop = $('#mentionPop'); if (pop) pop.dataset.cmd = '';
      S.chat.room?.typing(false); S.chat.sentTyping = 0; return;
    }
    const links = {};
    if (S.chat.reply) links.reply_to = S.chat.reply.id;
    if (g) {
      const ids = /(^|\s)@모두(?=\s|$)/.test(text) ? groupMembers(groupOf(S.chat.group))
        : [...S.chat.tags].filter(([n, id]) => id !== '*' && text.includes('@' + n)).map(([, id]) => id);
      if (ids.length) links.mentions = [...new Set(ids)];
    }
    S.chat.tags.clear(); setReply(null); hideMention();
    input.value = ''; grow(); input.focus();
    S.chat.room?.typing(false); S.chat.sentTyping = 0;
    sendText(dest, text, links);
  });
  drawReplyBar();
  box.addEventListener('scroll', () => { if (nearBottom(box)) $('#jump', el).hidden = true; });
  $('#jump', el).addEventListener('click', () => { box.scrollTop = box.scrollHeight; });
  drawMsgs(true);
  if (matchMedia('(min-width: 721px)').matches) input.focus();
}
// 대화 목록: 1:1 과 단톡방을 마지막 메시지 순으로 함께
function convListHTML() {
  const cur = roomKey();
  const rooms = [...shownConvs().map(c => ({ at: c.last_at, c })), ...S.groups.map(g => ({ at: g.last_at, g }))]
    .sort((a, b) => new Date(b.at) - new Date(a.at));
  return `<h3>채팅 <span class="conv-acts"><button class="btn sm ghost" id="newGroup">${ic('users', 15)} 단톡방</button><button class="btn sm ghost" id="newChat">＋ 새 대화</button></span></h3>
    ${rooms.length ? rooms.map(({ c, g }) => {
      if (g) {
        const sys = g.last_kind === 'system' || !g.last_from;
        const bot = g.last_kind === 'bot';
        const who = sys ? '' : bot ? '봇: ' : g.last_from === S.me.id ? '나: ' : `${person(g.last_from).display_name}: `;
        const last = !sys && !bot && isBlocked(g.last_from) ? '차단한 친구의 메시지' : g.last_body || '';
        return `<button class="conv ${'g:' + g.id === cur ? 'on' : ''}" data-group="${esc(g.id)}">${groupAvatar(g)}
          <span class="meta"><span class="name"><span>${esc(groupName(g))} <small class="g-n">${g.members.length}</small></span><time>${convTime(g.last_at)}</time></span>
          <span class="last"><span>${g.mentioned ? '<b class="at-tag">@나</b> ' : ''}${esc(who + last)}</span>${g.unread ? `<b class="unread">${g.unread}</b>` : ''}</span></span></button>`;
      }
      const q = person(c.partner_id);
      return `<button class="conv ${c.partner_id === cur ? 'on' : ''}" data-partner="${esc(c.partner_id)}">${avatar(q)}
        <span class="meta"><span class="name"><span>${esc(q.display_name)}</span><time>${convTime(c.last_at)}</time></span>
        <span class="last"><span>${c.last_from_me ? '나: ' : ''}${esc(c.last_body)}</span>${c.unread ? `<b class="unread">${c.unread}</b>` : ''}</span></span></button>`;
    }).join('') : '<p class="empty">아직 대화가 없어요.<br>＋ 새 대화로 시작해 보세요</p>'}`;
}
function bindConvList(root) {
  $$('[data-partner]', root).forEach(b => b.addEventListener('click', () => openChat(b.dataset.partner)));
  $$('[data-group]', root).forEach(b => b.addEventListener('click', () => openGroup(b.dataset.group)));
  $('#newChat', root).addEventListener('click', pickFriend);
  $('#newGroup', root).addEventListener('click', makeGroup);
}
// 휴대폰에서 대화방을 열면 화면 전체를 쓰고 뒤 페이지는 고정한다.
// (뒤 페이지가 같이 스크롤되면 주소창이 접혔다 펴지며 입력창이 위아래로 흔들림)
function fullChat(on) {
  const mobile = matchMedia('(max-width: 720px)').matches;
  document.documentElement.classList.toggle('chat-full', on && mobile && S.tab === 'chat');
  syncViewport();
}
function syncViewport() {
  // 키보드가 올라오면 보이는 영역(visualViewport)에 맞춰 대화방 높이를 맞춘다
  const vv = window.visualViewport;
  const h = vv ? vv.height : innerHeight;
  document.documentElement.style.setProperty('--vvh', h + 'px');
  document.documentElement.style.setProperty('--vvt', (vv ? vv.offsetTop : 0) + 'px');
  if (document.documentElement.classList.contains('chat-full')) {
    const box = $('#msgs');
    if (box && box.dataset.stick === '1') box.scrollTop = box.scrollHeight;
  }
}
window.visualViewport?.addEventListener('resize', syncViewport);
window.visualViewport?.addEventListener('scroll', syncViewport);
addEventListener('resize', () => fullChat(roomOpen()));
const nearBottom = b => b.scrollHeight - b.scrollTop - b.clientHeight < 80;
const seenMsgs = new Set();
function linkCard(text) {
  const u = firstUrl(text); if (!u) return '';
  const x = new URL(u);
  return `<a class="link-card" href="${esc(u)}" target="_blank" rel="noopener noreferrer nofollow ugc">${ic('link', 16)}<span><b>${esc(x.hostname.replace(/^www\./, ''))}</b><small>${esc((x.pathname + x.search).slice(0, 40) || '/')}</small></span></a>`;
}
/* 채팅 사진 */
const photoUrls = new Map(); // 경로 → { url, at }
function photoHTML(m) {
  const w = Math.max(1, +m.image_w || 4), h = Math.max(1, +m.image_h || 3);
  const src = m.image_local || photoUrls.get(m.image_path)?.url || '';
  // 사진 비율만큼 미리 자리를 잡아 두어, 사진이 늦게 떠도 대화가 밀리지 않게 한다
  return `<button type="button" class="photo-btn" data-photo="${esc(m.image_path || '')}" style="aspect-ratio:${w}/${h}" aria-label="사진 크게 보기">${src ? `<img src="${esc(src)}" alt="사진">` : `<img data-path="${esc(m.image_path)}" alt="사진">`}${m.pending ? '<span class="photo-wait"></span>' : ''}</button>`;
}
async function loadPhotos(box) {
  const imgs = $$('img[data-path]', box).filter(i => i.dataset.path);
  if (!imgs.length) return;
  const need = [...new Set(imgs.map(i => i.dataset.path))].filter(p => { const c = photoUrls.get(p); return !c || Date.now() - c.at > 50 * 60000; });
  if (need.length) {
    try { const urls = await api.chatImageUrls(need); for (const [p, url] of Object.entries(urls)) photoUrls.set(p, { url, at: Date.now() }); } catch { /* 다음에 다시 */ }
  }
  imgs.forEach(i => { const c = photoUrls.get(i.dataset.path); if (c) { i.src = c.url; i.removeAttribute('data-path'); } });
}
// 사진은 긴 변 1280px 로 줄여 보낸다 (webp, 안 되면 jpeg)
async function shrinkPhoto(file, max = 1280) {
  if (!file.type.startsWith('image/')) throw new Error('사진 파일만 보낼 수 있어요');
  if (file.size > 25 * 1024 * 1024) throw new Error('25MB보다 작은 사진을 골라 주세요');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('사진을 읽지 못했어요')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, w, h);
    img.src = '';
    let blob = await new Promise(r => c.toBlob(r, 'image/webp', .82));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    c.width = c.height = 0; // 그림 메모리를 바로 돌려준다
    return { blob, w, h };
  } finally { URL.revokeObjectURL(url); }
}
/* 채팅 파일: 25MB 까지 어떤 종류든. 소리·영상·그림 말고는 저장소에 '내려받기 전용'으로 올린다 */
const FILE_MAX = 25 * 1024 * 1024;
const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const PLAYABLE = { audio: /^(mp3|m4a|aac|wav|ogg|oga|opus)$/, video: /^(mp4|m4v|webm|mov)$/ };
const FILE_KINDS = [
  ['app', '실행 파일', 'app', /^(apk|xapk|aab|exe|msi|deb|rpm|dmg|pkg|appimage|bat|cmd|sh|ps1|vbs|jar|scr|com|run)$/],
  ['web', '웹 문서', 'link', /^(html?|xhtml|svg|xml|js|mjs|hta|url|webloc)$/],
  ['audio', '소리', 'music', /^(mp3|m4a|aac|wav|ogg|oga|opus|flac|wma|amr|mid|midi)$/],
  ['video', '영상', 'video', /^(mp4|m4v|webm|mov|avi|mkv|wmv|3gp)$/],
  ['image', '그림', 'image', /^(png|jpe?g|gif|webp|bmp|heic|heif|tiff?|ico)$/],
  ['zip', '압축 파일', 'archive', /^(zip|7z|rar|alz|egg|tar|gz|tgz|bz2|xz)$/],
  ['doc', '문서', 'file', /^(hwp|hwpx|docx?|pptx?|xlsx?|pdf|txt|md|csv|rtf|odt|ods|odp|key|pages|numbers)$/],
];
const extOfName = n => (/\.([a-z0-9]{1,10})$/i.exec(n || '')?.[1] || '').toLowerCase();
function fileKind(name) {
  const ext = extOfName(name), k = FILE_KINDS.find(x => x[3].test(ext));
  return { ext, k: k?.[0] || 'etc', label: k?.[1] || '파일', icon: k?.[2] || 'file' };
}
const fileSize = n => n < 1024 ? `${n}B` : n < 1048576 ? `${Math.round(n / 1024)}KB` : `${(n / 1048576).toFixed(1)}MB`;
function fileHTML(m) {
  const f = fileKind(m.file_name), path = m.file_path || '';
  const play = !m.pending && path ? (PLAYABLE.audio.test(f.ext) ? 'audio' : PLAYABLE.video.test(f.ext) ? 'video' : '') : '';
  return `<div class="file-card k-${f.k}"><span class="f-ic">${ic(f.icon, 22)}</span>
    <span class="f-meta"><b title="${esc(m.file_name)}">${esc(m.file_name)}</b><small>${m.pending ? '올리는 중…' : `${fileSize(m.file_size || 0)} · ${f.label}`}</small></span>
    ${m.pending || m.failed ? '' : `<span class="f-acts">${play ? `<button type="button" class="f-btn" data-play="${play}" data-path="${esc(path)}" data-name="${esc(m.file_name)}" aria-label="${play === 'audio' ? '듣기' : '보기'}" title="${play === 'audio' ? '듣기' : '보기'}">${ic('play', 16)}</button>` : ''}<button type="button" class="f-btn" data-dl="${esc(path)}" data-name="${esc(m.file_name)}" aria-label="내려받기" title="내려받기">${ic('download', 16)}</button></span>`}
  </div>`;
}
// 실행 파일·웹 문서는 한 번 더 묻고 내려받는다. play 면 재생할 주소만 돌려준다
async function openChatFile(path, name, play = false) {
  const k = fileKind(name);
  if (!play && (k.k === 'app' || k.k === 'web') && !(await ask({ title: '이 파일을 내려받을까요?', icon: 'alert', ok: '내려받기',
    text: `'${name}'은(는) ${k.k === 'app' ? '설치·실행 파일이라' : '웹 문서라'} 열면 프로그램이나 웹페이지가 실행될 수 있어요.\n믿을 수 있는 친구가 보낸 파일만 열어 주세요.` }))) return null;
  try {
    const url = await api.chatFileUrl(path, name);
    if (play) return url;
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  } catch { toast('파일을 열지 못했어요. 잠시 후 다시 해 주세요', 'alert'); }
  return null;
}
function openLinkSheet(dest) {
  const body = openModal(`
    <h2>${ic('link', 22)} 링크 보내기</h2>
    <form class="form-grid" id="linkForm">
      <div class="field"><label for="lkUrl">주소</label><input class="input" id="lkUrl" inputmode="url" autocomplete="off" placeholder="https://example.com" maxlength="800" required></div>
      <div class="field"><label for="lkText">함께 보낼 말 (선택)</label><input class="input" id="lkText" maxlength="180" placeholder="예) 이거 같이 보자!"></div>
      <p class="err" id="lkErr"></p>
      <div class="modal-foot"><div class="sub"></div><button class="btn">${ic('send', 16)} 보내기</button></div>
    </form>`);
  setTimeout(() => $('#lkUrl', body)?.focus(), 50);
  $('#linkForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    let raw = $('#lkUrl', body).value.trim();
    if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
    const url = cleanUrl(raw);
    if (!url || !/\./.test(new URL(url).hostname)) return ($('#lkErr', body).textContent = '올바른 주소를 적어 주세요. 예) https://example.com');
    const text = $('#lkText', body).value.trim();
    closeModal();
    await sendText(dest, text ? `${text}\n${url}` : url);
  });
}
/* 보내기: 화면에 먼저 띄우고(낙관적 전송), 올리기(prep)와 저장이 끝나면 진짜 메시지로 바꾼다 */
const postMsg = (d, body, extra) => d.group ? api.sendGroupMessage(d.group, body, extra) : api.sendMessage(d.to, body, extra);
async function deliver(dest, draft, prep, what) {
  if (!isActive()) return toast(notActiveMsg('보낼'), 'moon');
  const tmp = { body: '', ...draft, id: 'tmp-' + Math.random(), sender_id: S.me.id, created_at: new Date().toISOString(), read_at: null, pending: true,
    ...(dest.group ? { group_id: dest.group, kind: 'msg' } : { recipient_id: dest.to, ...(timerOf(dest.to) ? { expires_at: new Date(Date.now() + timerOf(dest.to) * 1000).toISOString() } : {}) }) };
  if (roomKey() === destKey(dest)) { S.chat.msgs.push(tmp); drawMsgs(true); }
  try {
    const extra = { ...(prep ? await prep(tmp) : {}), ...(tmp.reply_to ? { reply_to: tmp.reply_to } : {}), ...(tmp.mentions?.length ? { mentions: tmp.mentions } : {}) };
    const row = await postMsg(dest, tmp.body, extra);
    seenMsgs.add(row.id);
    const i = S.chat.msgs.indexOf(tmp);
    if (i >= 0) { if (S.chat.msgs.some(m => m.id === row.id)) S.chat.msgs.splice(i, 1); else S.chat.msgs[i] = row; }
    upsertRoom(row); drawMsgs(); renderChatListOnly();
  } catch (ex) {
    tmp.failed = true; tmp.pending = false; drawMsgs();
    if (dest.group) {
      await reloadGroups();
      if (!groupOf(dest.group)) return toast('이 단톡방에 더는 있지 않아요', 'logout');
    }
    toast(`${what} 보내지 못했어요: ` + esc(sendErr(ex)), 'alert');
  }
}
const sendText = (dest, text, links = {}) => deliver(dest, { body: text, ...links }, null, '메시지를');
async function sendPhoto(dest, file) {
  let shot;
  try { shot = await shrinkPhoto(file); } catch (ex) { return toast(esc(errText(ex)), 'alert'); }
  const { blob, w, h } = shot, local = URL.createObjectURL(blob);
  await deliver(dest, { image_local: local, image_w: w, image_h: h }, async tmp => {
    const path = await api.uploadChat(folderOf(dest), blob);
    tmp.image_path = path;
    photoUrls.set(path, { url: local, at: Date.now() }); // 방금 보낸 사진은 내 화면의 사본을 그대로 쓴다
    return { image_path: path, image_w: w, image_h: h };
  }, '사진을');
}
async function sendFile(dest, file) {
  if (!file.size) return toast('빈 파일이나 폴더는 보낼 수 없어요. 폴더는 압축(zip)해서 보내 주세요', 'alert');
  if (file.size > FILE_MAX) return toast(`25MB까지 보낼 수 있어요 (이 파일은 ${fileSize(file.size)})`, 'alert');
  const name = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '_').slice(-200) || '파일';
  const ext = extOfName(name);
  await deliver(dest, { file_name: name, file_size: file.size }, async tmp => {
    const path = await api.uploadChat(folderOf(dest), file, ext || 'bin', MIME[ext] || 'application/octet-stream');
    tmp.file_path = path;
    return { file_path: path, file_name: name, file_size: file.size, file_type: (file.type || '').slice(0, 100) };
  }, '파일을');
}
// how: 'photo'(사진으로) · 'file'(원본 파일로) · 없음(사진이면 사진, 아니면 파일)
function sendFiles(dest, files, how) {
  if (files.length > 10) toast('한 번에 10개까지 보낼 수 있어요', 'alert');
  files.slice(0, 10).forEach(f => (how === 'photo' || (!how && /^image\/(jpeg|png|webp)$/.test(f.type)) ? sendPhoto(dest, f) : sendFile(dest, f)));
}
const MSG_PAGE = 60; // 한 번에 불러오는 메시지 수 (위로 올리면 이전 대화를 더 불러온다)
// 읽지 않은 사람 수: 1:1 은 내가 보낸 것에 1, 단톡방은 아직 안 읽은 친구 수
function unreadOf(m) {
  if (m.pending || m.failed) return 0;
  if (S.chat.group) return S.chat.members.filter(x => (m.kind === 'bot' || x.user_id !== m.sender_id) && new Date(x.last_read_at) < new Date(m.created_at)).length;
  return m.sender_id === S.me.id && !m.read_at ? 1 : 0;
}
function tickInner(m, last) {
  const n = unreadOf(m);
  return `${m.expires_at && !m.failed ? `<span class="vanish" title="사라지는 메시지 · ${esc(fmtWhen(m.expires_at))}에 사라져요">${ic('clock', 10)} ${leftLabel(m.expires_at)}</span>` : ''}${n ? `<span class="one">${n}</span>` : ''}${m.failed ? '<span style="color:#d6456e">실패</span>' : m.pending ? '<span>…</span>' : last ? `<span>${clock(m.created_at)}</span>` : ''}`;
}
function refreshTicks() {
  const byId = new Map(S.chat.msgs.map(m => [String(m.id), m]));
  $$('#msgs [data-tick]').forEach(t => { const m = byId.get(t.dataset.tick); if (m) t.innerHTML = tickInner(m, !!t.dataset.last); });
}
function drawMsgs(forceBottom = false, anchor = null) {
  const box = $('#msgs'); if (!box) return;
  drawTyping();
  if (!box.dataset.bound) {
    box.dataset.bound = '1';
    box.addEventListener('scroll', () => { if (box.scrollTop < 150) loadOlder(); }, { passive: true });
  }
  if (S.chat.msgs.some(expired)) S.chat.msgs = S.chat.msgs.filter(m => !expired(m));
  const stick = !anchor && (forceBottom || nearBottom(box));
  const keep = box.scrollTop;
  const group = !!S.chat.group;
  let html = '', prev = null, prevAt = null;
  S.chat.msgs.forEach((m, i) => {
    if (!prevAt || !sameDay(prevAt, m.created_at)) { html += `<div class="day-sep">${dayLabel(m.created_at)}</div>`; prev = null; }
    prevAt = m.created_at;
    if (m.kind === 'system') { html += `<div class="sys-line">${esc(m.body)}</div>`; prev = null; return; }
    const bot = m.kind === 'bot', mine = fromMe(m), who = bot ? BOT : person(m.sender_id), next = S.chat.msgs[i + 1];
    const cont = prev && sKey(prev) === sKey(m) && clock(prev.created_at) === clock(m.created_at);
    const last = !next || next.kind === 'system' || sKey(next) !== sKey(m) || clock(next.created_at) !== clock(m.created_at);
    const hide = group && !mine && !bot && isBlocked(m.sender_id);
    const img = m.image_path || m.image_local, file = !img && m.file_name;
    const text = m.body ? tagHTML(linkify(m.body), m) : '';
    const inner = hide ? '<span class="muted">차단한 친구의 메시지예요</span>'
      : (m.reply_to ? quoteHTML(m) : '') + (img ? photoHTML(m) + (text ? `<div class="cap">${text}</div>` : '')
      : file ? fileHTML(m) + (text ? `<div class="cap">${text}</div>` : '')
      : text + linkCard(m.body));
    const real = !hide && !bot && !m.pending && !m.failed && !String(m.id).startsWith('tmp');
    const tagged = !mine && m.mentions?.includes(S.me.id);
    html += `<div class="row ${mine ? 'mine' : ''} ${cont ? 'cont' : ''}${bot ? ' bot' : ''}" data-mid="${esc(m.id)}">
      ${mine ? '' : cont ? '<span class="spacer"></span>' : bot ? botAvatar() : avatar(who)}
      <div class="col">${!mine && !cont ? `<span class="nick">${esc(who.display_name)}</span>` : ''}
        <div class="bubble-line"><div class="bubble${seenMsgs.has(m.id) ? '' : ' fresh'}${bot ? ' bot' : ''}${hide ? '' : img ? ' photo' : file ? ' file' : ''}${m.reply_to && !hide ? ' has-quote' : ''}${tagged ? ' tagged' : ''}" ${real ? `data-m="${esc(m.id)}"` : ''}>${inner}${mine && real ? `<button class="del" data-del="${esc(m.id)}" title="보낸 메시지 삭제">×</button>` : ''}</div>${real ? `<button type="button" class="rp-btn" data-rp="${esc(m.id)}" title="답장" aria-label="답장">${ic('reply', 15)}</button>` : ''}<span class="tick" data-tick="${esc(m.id)}" data-last="${last ? '1' : ''}">${tickInner(m, last)}</span></div>
      </div></div>`;
    prev = m;
  });
  if (S.chat.msgs.length) html = (S.chat.more
      ? `<button type="button" class="older" id="olderBtn" ${S.chat.loadingOld ? 'disabled' : ''}>${S.chat.loadingOld ? '이전 대화를 불러오는 중…' : `${ic('undo', 13)} 이전 대화 더 보기`}</button>`
      : `<div class="older end">${ic('snowflake', 13)} 대화의 시작이에요</div>`) + html;
  else html = `<div class="room-empty"><div><div class="big-ic">${ic('snowflake', 40)}</div>${group ? '단톡방에 첫 인사를 건네 보세요' : `${esc(person(S.chat.partner).display_name)}님에게 첫 인사를 건네 보세요`}</div></div>`;
  box.innerHTML = html;
  const msgById = id => S.chat.msgs.find(x => x.id === id);
  $$('[data-del]', box).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); deleteMsg(msgById(b.dataset.del)); }));
  $$('[data-rp]', box).forEach(b => b.addEventListener('click', () => setReply(msgById(b.dataset.rp))));
  $$('[data-jump]', box).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); jumpTo(b.dataset.jump); }));
  // 말풍선을 길게 누르거나(휴대폰) 오른쪽 클릭하면 답장·복사·삭제
  $$('[data-m]', box).forEach(bub => {
    const m = msgById(bub.dataset.m); if (!m) return;
    let t = null, x0 = 0, y0 = 0;
    const stop = () => clearTimeout(t);
    bub.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; x0 = e.clientX; y0 = e.clientY; t = setTimeout(() => { swallowClick(); msgMenu(m); }, 480); });
    bub.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => bub.addEventListener(k, stop));
    bub.addEventListener('contextmenu', e => { e.preventDefault(); stop(); msgMenu(m); });
  });
  loadQuotes();
  S.chat.msgs.forEach(m => seenMsgs.add(m.id));
  box.dataset.stick = stick ? '1' : '';
  loadPhotos(box);
  $$('[data-photo]', box).forEach(b => b.addEventListener('click', () => { if (Date.now() - menuAt < 700) return; const img = $('img', b); if (img?.src) openModal(`<div class="photo-view"><img src="${esc(img.src)}" alt="보낸 사진"></div>`, { wide: true }); }));
  $$('[data-dl]', box).forEach(b => b.addEventListener('click', () => openChatFile(b.dataset.dl, b.dataset.name)));
  $$('[data-play]', box).forEach(b => b.addEventListener('click', async () => {
    const url = await openChatFile(b.dataset.path, b.dataset.name, true);
    if (!url) return;
    const media = document.createElement(b.dataset.play);
    Object.assign(media, { controls: true, autoplay: true, src: url, className: 'f-media' });
    b.closest('.file-card').after(media); b.remove();
  }));
  $('#olderBtn', box)?.addEventListener('click', loadOlder);
  if (anchor) box.scrollTop = box.scrollHeight - anchor.h + anchor.top;
  else if (stick) box.scrollTop = box.scrollHeight;
  else { box.scrollTop = keep; if ($('#jump')) $('#jump').hidden = false; }
}
/* 답장 · 태그 */
const quoteCache = new Map(); // 화면에 없는 원래 메시지: id → 메시지, 지워졌거나 볼 수 없으면 null
const quoteOf = id => S.chat.msgs.find(m => m.id === id) || quoteCache.get(id);
const whoName = id => id === S.me.id ? '나' : person(id).display_name;
function quoteHTML(m) {
  const q = quoteOf(m.reply_to);
  if (q === undefined) return `<span class="quote"><span>불러오는 중…</span></span>`;
  if (!q) return `<span class="quote gone"><span>삭제된 메시지예요</span></span>`;
  const hid = q.sender_id !== S.me.id && isBlocked(q.sender_id);
  return `<button type="button" class="quote" data-jump="${esc(q.id)}" aria-label="원래 메시지로 가기"><b>${esc(whoName(q.sender_id))}</b><span>${esc(hid ? '차단한 친구의 메시지' : previewOf(q))}</span></button>`;
}
async function loadQuotes() {
  const need = [...new Set(S.chat.msgs.map(m => m.reply_to).filter(id => id && quoteOf(id) === undefined))];
  if (!need.length) return;
  const key = roomKey();
  try {
    const rows = await api.messagesByIds(!!S.chat.group, need);
    need.forEach(id => quoteCache.set(id, rows.find(r => r.id === id) || null));
    if (roomKey() === key) drawMsgs();
  } catch { /* 다음에 다시 */ }
}
function jumpTo(id) {
  const row = $(`#msgs [data-mid="${CSS.escape(id)}"]`);
  if (!row) return toast('이전 대화에 있는 메시지예요. 위로 올려 더 불러와 주세요', 'info');
  row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
}
// 태그된 이름(@이름)을 강조한다. 링크 같은 태그 안은 건드리지 않는다
const reEsc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function tagHTML(html, m) {
  const names = [...new Set([...(m.mentions || []).map(id => person(id).display_name), ...(m.group_id && /@모두/.test(m.body || '') ? ['모두'] : [])].filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!names.length) return html;
  const re = new RegExp(names.map(n => reEsc(esc('@' + n))).join('|'), 'g');
  return html.split(/(<[^>]+>)/).map(seg => seg.startsWith('<') ? seg : seg.replace(re, t => `<span class="at">${t}</span>`)).join('');
}
function setReply(m) {
  S.chat.reply = m || null;
  drawReplyBar();
  if (m) $('#msgInput')?.focus();
}
function drawReplyBar() {
  const bar = $('#replyBar'); if (!bar) return;
  const m = S.chat.reply;
  bar.hidden = !m;
  if (!m) return;
  bar.innerHTML = `${ic('reply', 16)}<span><b>${esc(m.sender_id === S.me.id ? '나에게' : person(m.sender_id).display_name + '님에게')} 답장</b><small>${esc(previewOf(m))}</small></span><button type="button" class="pick-x" aria-label="답장 취소">${ic('x', 15)}</button>`;
  $('button', bar).addEventListener('click', () => setReply(null));
}
let menuAt = 0;
// 길게 누른 뒤 손을 뗄 때 생기는 클릭 한 번은 버린다 (막 열린 메뉴가 바로 닫히지 않게)
function swallowClick() {
  const until = Date.now() + 900;
  document.addEventListener('click', function sw(e) {
    document.removeEventListener('click', sw, true);
    if (Date.now() < until) { e.stopPropagation(); e.preventDefault(); }
  }, true);
}
async function msgMenu(m) {
  if (Date.now() - menuAt < 700) return; // 길게 누르기와 오른쪽 클릭이 겹칠 때 한 번만
  menuAt = Date.now();
  navigator.vibrate?.(8);
  const v = await pick({ title: '메시지', icon: 'chat', options: [
    { v: 'reply', label: '답장', html: menuIc('reply') },
    ...(m.body ? [{ v: 'copy', label: '내용 복사', html: menuIc('copy') }] : []),
    ...(m.sender_id === S.me.id ? [{ v: 'del', label: '삭제', html: menuIc('trash', '#d6456e') }] : []),
  ] });
  menuAt = Date.now();
  if (v === 'reply') setReply(m);
  else if (v === 'copy') navigator.clipboard?.writeText(m.body).then(() => toast('복사했어요', 'check'), () => toast('복사하지 못했어요', 'alert'));
  else if (v === 'del') deleteMsg(m);
}
async function deleteMsg(m) {
  if (!m) return;
  if (!(await ask({ title: '이 메시지를 삭제할까요?', text: m.group_id ? '단톡방의 모든 친구 화면에서 사라져요.' : '상대방 화면에서도 사라져요.', icon: 'trash', ok: '삭제', danger: true }))) return;
  try {
    await (m.group_id ? api.deleteGroupMessage(m.id) : api.deleteMessage(m.id));
    const f = m.image_path || m.file_path;
    if (f) api.removeChatFile(f).catch(() => {});
    if (S.chat.reply?.id === m.id) setReply(null);
    removeMsg(m.id);
  } catch { toast('삭제하지 못했어요', 'alert'); }
}
// @ 를 치면 단톡방 친구 목록을 띄운다
let mention = null; // { start, list, i }
function hideMention() { mention = null; const p = $('#mentionPop'); if (p) p.hidden = true; }
function drawMention(input) {
  const upto = input.value.slice(0, input.selectionStart);
  const mm = /(^|\s)@([^\s@]{0,20})$/.exec(upto);
  const g = groupOf(S.chat.group);
  if (!mm || !g) return hideMention();
  const q = mm[2].toLowerCase();
  const list = [...('모두'.includes(q) || 'all'.startsWith(q) ? ['*'] : []),
    ...groupMembers(g).filter(id => !isBlocked(id) && person(id).display_name.toLowerCase().includes(q)).slice(0, 6)];
  if (!list.length) return hideMention();
  mention = { start: upto.length - mm[2].length - 1, list, i: Math.min(mention?.i || 0, list.length - 1) };
  const pop = $('#mentionPop');
  pop.innerHTML = list.map((id, i) => `<button type="button" role="option" class="${i === mention.i ? 'on' : ''}" aria-selected="${i === mention.i}" data-tag="${esc(id)}">${id === '*'
    ? `<span class="avatar all-av">${ic('users', 16, '#fff')}</span><span>모두 <small>단톡방 친구 ${groupMembers(g).length}명 모두에게 알림</small></span>`
    : `${avatar(person(id))}<span>${esc(person(id).display_name)}</span>`}</button>`).join('');
  pop.hidden = false;
  $$('[data-tag]', pop).forEach(b => b.addEventListener('mousedown', e => { e.preventDefault(); pickMention(input, b.dataset.tag); }));
}
function pickMention(input, id) {
  if (!mention) return;
  const name = id === '*' ? '모두' : person(id).display_name, caret = input.selectionStart;
  const before = input.value.slice(0, mention.start) + '@' + name + ' ';
  input.value = before + input.value.slice(caret);
  input.setSelectionRange(before.length, before.length);
  S.chat.tags.set(name, id);
  hideMention();
  input.dispatchEvent(new Event('input'));
  input.focus();
}
function mentionKey(e, input) {
  if (!mention || $('#mentionPop')?.hidden) return false;
  const n = mention.list.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mention.i = (mention.i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; drawMention(input); return true; }
  if ((e.key === 'Enter' && !e.isComposing) || e.key === 'Tab') { e.preventDefault(); pickMention(input, mention.list[mention.i]); return true; }
  if (e.key === 'Escape') { e.preventDefault(); hideMention(); return true; }
  return false;
}
const fetchMsgs = (d, before) => d.group ? api.groupMessages(d.group, before) : api.messagesWith(d.to, before);
async function loadOlder() {
  const c = S.chat, key = roomKey();
  if (!key || !c.more || c.loadingOld) return;
  const first = c.msgs.find(m => !String(m.id).startsWith('tmp'));
  if (!first) return;
  c.loadingOld = true; drawOlderBtn();
  try {
    const rows = await fetchMsgs(curDest(), first.created_at);
    if (roomKey() !== key) return;
    const have = new Set(c.msgs.map(m => m.id));
    const older = rows.filter(m => !have.has(m.id));
    older.forEach(m => seenMsgs.add(m.id));
    c.more = rows.length >= MSG_PAGE;
    const box = $('#msgs');
    const anchor = box ? { h: box.scrollHeight, top: box.scrollTop } : null;
    c.msgs = [...older, ...c.msgs];
    c.loadingOld = false;
    drawMsgs(false, anchor);
  } catch {
    c.loadingOld = false; drawOlderBtn();
    toast('이전 대화를 불러오지 못했어요', 'alert');
  }
}
function drawOlderBtn() {
  const b = $('#olderBtn'); if (!b) return;
  b.disabled = !!S.chat.loadingOld;
  b.innerHTML = S.chat.loadingOld ? '이전 대화를 불러오는 중…' : `${ic('undo', 13)} 이전 대화 더 보기`;
}
async function openRoom(dest) {
  const key = destKey(dest);
  if (roomKey() !== key) {
    closeRoom();
    Object.assign(S.chat, { partner: dest.to || null, group: dest.group || null, more: false, loadingOld: false });
    S.chat.room = dest.group
      ? api.groupRoom(dest.group, { typing: setTyping, read: onGroupRead })
      : api.room(dest.to, on => setTyping(dest.to, on));
  }
  if (S.tab !== 'chat') setTab('chat'); else renderChat();
  MEET.loadRoom(dest);
  try {
    const [rows, members] = await Promise.all([fetchMsgs(dest), dest.group ? api.groupMembers(dest.group) : null]);
    if (roomKey() !== key) return;
    if (members) S.chat.members = members;
    S.chat.msgs = rows; S.chat.more = rows.length >= MSG_PAGE;
    rows.forEach(m => seenMsgs.add(m.id)); // 처음 불러온 메시지는 튀어나오는 효과 없이
    drawMsgs(true); markRoomRead();
  } catch { toast('대화를 불러오지 못했어요', 'alert'); }
}
function openChat(partner) { return openRoom({ to: partner }); }
function openGroup(id) { return openRoom({ group: id }); }
// 입력 중 표시는 메시지 목록 밖(입력창 바로 위)에 띄워서 목록 높이가 바뀌지 않게 한다
function setTyping(id, on) {
  const t = S.chat.typers;
  clearTimeout(t.get(id));
  if (on) t.set(id, setTimeout(() => { t.delete(id); drawTyping(); }, 5000)); else t.delete(id);
  drawTyping(); // 목록은 다시 그리지 않는다 (스크롤이 튀지 않도록)
}
function drawTyping() {
  const slot = $('#typingSlot'); if (!slot) return;
  const ids = [...S.chat.typers.keys()].filter(id => !isBlocked(id));
  const text = ids.slice(0, 2).map(id => person(id).display_name + '님').join(', ') + (ids.length > 2 ? ` 외 ${ids.length - 2}명` : '');
  if (ids.length && slot.dataset.t !== text) { slot.dataset.t = text; slot.innerHTML = `${esc(text)}이 입력 중 <span class="dots"><i></i><i></i><i></i></span>`; }
  slot.hidden = !ids.length;
}
function closeRoom() {
  S.chat.room?.close();
  S.chat.typers.forEach(clearTimeout);
  Object.assign(S.chat, { room: null, partner: null, group: null, msgs: [], members: [], typers: new Map(), reply: null, tags: new Map() });
}
// 단톡방에서 다른 친구가 읽으면 숫자를 줄인다
function onGroupRead(from, at) {
  const x = S.chat.members.find(m => m.user_id === from);
  if (x && new Date(at) > new Date(x.last_read_at)) { x.last_read_at = at; refreshTicks(); }
}
async function markRoomRead() {
  if (!roomOpen() || document.hidden || S.tab !== 'chat') return;
  if (S.chat.group) {
    const gid = S.chat.group, g = groupOf(gid), mine = S.chat.members.find(x => x.user_id === S.me.id);
    const newest = S.chat.msgs.filter(m => !fromMe(m) && m.kind !== 'system' && !String(m.id).startsWith('tmp')).at(-1);
    if (!g?.unread && (!newest || !mine || new Date(mine.last_read_at) >= new Date(newest.created_at))) return;
    const at = new Date().toISOString();
    if (g) { g.unread = 0; g.mentioned = false; }
    if (mine) mine.last_read_at = at;
    renderBadges(); $$('.conv.on .unread, .conv.on .at-tag').forEach(u => u.remove()); refreshTicks();
    try { await api.readGroup(gid); S.chat.room?.read(at); } catch { /* 다음에 다시 */ }
    return;
  }
  const p = S.chat.partner;
  const c = S.convs.find(c => c.partner_id === p);
  if (!c?.unread && !S.chat.msgs.some(m => m.sender_id === p && !m.read_at)) return;
  if (c) c.unread = 0;
  S.chat.msgs.forEach(m => { if (m.sender_id === p) m.read_at ||= new Date().toISOString(); });
  renderBadges(); $$('.conv.on .unread').forEach(u => u.remove());
  try { await api.markMessagesRead(p); } catch { /* 다음에 다시 */ }
}
function upsertRoom(m, incomingUnread = false) {
  const fresh = x => !x.last_at || new Date(m.created_at) >= new Date(x.last_at);
  if (m.group_id) {
    const g = groupOf(m.group_id); if (!g) return;
    if (fresh(g)) Object.assign(g, { last_body: previewOf(m), last_at: m.created_at, last_from: m.sender_id, last_kind: m.kind || 'msg' });
    if (incomingUnread) { g.unread = (g.unread || 0) + 1; if (m.mentions?.includes(S.me.id)) g.mentioned = true; }
    return;
  }
  const partner = m.sender_id === S.me.id ? m.recipient_id : m.sender_id;
  let c = S.convs.find(c => c.partner_id === partner);
  if (!c) { c = { partner_id: partner, unread: 0 }; S.convs.push(c); }
  if (fresh(c)) Object.assign(c, { last_body: previewOf(m), last_at: m.created_at, last_from_me: m.sender_id === S.me.id });
  if (incomingUnread) c.unread = (c.unread || 0) + 1;
}
// 실시간으로 들어온 내 메시지가 아직 화면에서 보내는 중인 것과 같은지 (곧 교체되므로 건너뜀)
const isEcho = m => fromMe(m) && S.chat.msgs.some(x => x.pending && x.body === m.body
  && (x.image_path || null) === (m.image_path || null) && (x.file_path || null) === (m.file_path || null));
function removeMsg(id) {
  const had = S.chat.msgs.some(m => m.id === id);
  S.chat.msgs = S.chat.msgs.filter(m => m.id !== id);
  if (had) drawMsgs();
  Promise.all([api.conversations(), api.groups()]).then(([c, g]) => { S.convs = c; S.groups = g; if (S.tab === 'chat') renderChatListOnly(); renderBadges(); }).catch(() => {});
}
function renderChatListOnly() {
  // 방(입력창 포함)은 그대로 두고 왼쪽 대화 목록만 새로 그린다
  const list = $('#tab-chat .chat-list');
  if (!list) return renderChat();
  const keep = list.scrollTop;
  list.innerHTML = convListHTML();
  list.scrollTop = keep;
  bindConvList(list);
}
async function reloadGroups() {
  try { S.groups = await api.groups(); } catch { return; }
  const g = S.chat.group && groupOf(S.chat.group);
  if (S.chat.group && !g) { closeRoom(); if (S.tab === 'chat') renderChat(); }
  else if (g) {
    const h = $('#room .room-head');
    if (h) { $('b', h).textContent = groupName(g); $('small', h).innerHTML = `${ic('users', 12)} ${g.members.length}명${isOwner(g) ? ` · ${ic('crown', 12, '#e0a526')} 방장` : ''}`; $('.g-av', h).outerHTML = groupAvatar(g); }
  }
  if (S.tab === 'chat') renderChatListOnly();
  renderBadges();
}
function pickFriend() {
  const people = byClose(others());
  const body = openModal(`<h2>누구와 이야기할까요?</h2>
    <button type="button" class="btn ghost sm" id="pfGroup" style="margin:4px 0 0">${ic('users', 15)} 여러 친구와 단톡방 만들기</button>
    <input class="input" id="pfq" placeholder="이름으로 찾기" style="margin:10px 0 12px">
    <div style="display:grid;gap:6px;max-height:50vh;overflow:auto">${people.map(p => `<button class="conv" data-pick="${esc(p.id)}" data-name="${esc(p.display_name.toLowerCase())}">${avatar(p)}<span class="meta"><span class="name">${esc(p.display_name)}${starMark(p.id)}</span><span class="last">${esc(p.bio || '')}</span></span></button>`).join('') || '<p class="empty">아직 다른 친구가 없어요</p>'}</div>`);
  $('#pfGroup', body).addEventListener('click', makeGroup);
  $('#pfq', body).addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); $$('[data-pick]', body).forEach(b => { b.hidden = q && !b.dataset.name.includes(q); }); });
  $$('[data-pick]', body).forEach(b => b.addEventListener('click', () => { closeModal(); openChat(b.dataset.pick); }));
}
/* 단톡방 만들기·초대·이름·나가기 */
const GROUP_MAX = 30;
function pickMembers({ title, ok, exclude = [], withName = false, min = 1, max = GROUP_MAX - 1, onOk }) {
  const skip = new Set(exclude), chosen = new Set();
  const people = byClose(others()).filter(p => !skip.has(p.id) && !isBlocked(p.id) && p.status === 'active');
  const body = openModal(`<h2>${ic('users', 22)} ${esc(title)}</h2>
    ${withName ? `<div class="field"><label for="gName">방 이름 <small style="font-weight:400;color:var(--ink-faint)">(비워 두면 친구 이름으로 보여요)</small></label><input class="input" id="gName" maxlength="30" placeholder="예) 연말 모임"></div>` : ''}
    <div class="field" style="margin-top:10px"><input class="input" id="gq" type="search" placeholder="이름으로 찾기" aria-label="이름으로 찾기" style="margin-bottom:8px">
      <div class="multi-friends">${people.map(p => `<label class="mf" data-name="${esc(p.display_name.toLowerCase())}"><input type="checkbox" value="${esc(p.id)}">${avatar(p)}<span><b>${esc(p.display_name)}${starMark(p.id)}</b>${p.bio ? `<small>${esc(p.bio)}</small>` : ''}</span></label>`).join('') || '<p class="empty">초대할 수 있는 친구가 없어요</p>'}</div></div>
    <p class="err" id="gErr"></p>
    <div class="modal-foot"><div class="sub" id="gCount"></div><button type="button" class="btn" id="gOk" disabled>${ic('check', 16)} ${esc(ok)}</button></div>`);
  const okBtn = $('#gOk', body);
  const count = () => {
    const n = chosen.size;
    $('#gCount', body).textContent = n < min ? `${min}명 이상 골라 주세요` : n > max ? `${max}명까지 고를 수 있어요` : `${n}명 골랐어요`;
    okBtn.disabled = n < min || n > max;
  };
  count();
  $$('.mf input', body).forEach(c => c.addEventListener('change', () => { c.checked ? chosen.add(c.value) : chosen.delete(c.value); count(); }));
  $('#gq', body).addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); $$('.mf', body).forEach(l => { l.hidden = q && !l.dataset.name.includes(q); }); });
  okBtn.addEventListener('click', async () => {
    okBtn.disabled = true; $('#gErr', body).textContent = '';
    try { await onOk([...chosen], withName ? $('#gName', body).value.trim() : null); closeModal(); }
    catch (ex) { $('#gErr', body).textContent = errText(ex); count(); }
  });
}
function makeGroup() {
  if (!isActive()) return toast(notActiveMsg('만들'), 'moon');
  pickMembers({ title: '단톡방 만들기', ok: '만들기', withName: true, min: 2, onOk: async (ids, name) => {
    const id = await api.createGroup(name, ids);
    await reloadGroups();
    openGroup(id);
    toast('단톡방을 만들었어요', 'users');
  } });
}
function inviteToGroup(gid) {
  const g = groupOf(gid); if (!g) return;
  if (!isActive()) return toast(notActiveMsg('초대할'), 'moon');
  if (g.members.length >= GROUP_MAX) return toast(`단톡방에는 ${GROUP_MAX}명까지 들어올 수 있어요`, 'users');
  pickMembers({ title: '친구 초대', ok: '초대하기', exclude: g.members, max: GROUP_MAX - g.members.length, onOk: async ids => {
    await api.inviteGroup(gid, ids);
    if (S.chat.group === gid) S.chat.members = await api.groupMembers(gid);
    await reloadGroups();
    toast(`${ids.length}명을 초대했어요`, 'userPlus');
  } });
}
async function groupMenu(gid) {
  const g = groupOf(gid); if (!g) return;
  const own = isOwner(g);
  const v = await pick({ title: groupName(g), icon: 'users', options: [
    { v: 'members', label: `참여한 친구 ${g.members.length}명`, sub: own ? '내가 방장이에요 · 내보내기' : `방장: ${g.owner_id ? person(g.owner_id).display_name : '없음'}`, html: menuIc('users') },
    { v: 'invite', label: '친구 초대', html: menuIc('userPlus') },
    { v: 'bots', label: '채팅봇', sub: own ? '정해진 시간에 자동으로 보내는 메시지' : '방장이 만든 자동 메시지 보기', html: menuIc('bot', '#5aa9a0') },
    { v: 'rename', label: '방 이름 바꾸기', html: menuIc('pen') },
    ...(own && g.members.length > 1 ? [{ v: 'owner', label: '방장 넘기기', html: menuIc('crown', '#e0a526') }] : []),
    { v: 'leave', label: '단톡방 나가기', html: menuIc('logout', '#d6456e') },
  ] });
  if (v === 'members') groupPeople(gid);
  else if (v === 'bots') openBots(gid);
  else if (v === 'owner') giveOwner(gid);
  else if (v === 'invite') inviteToGroup(gid);
  else if (v === 'leave') leaveGroup(gid);
  else if (v === 'rename') {
    const n = await ask({ title: '방 이름 바꾸기', text: '단톡방의 모든 친구에게 바뀐 이름이 보여요.\n비워 두면 친구 이름으로 보여요.', icon: 'pen', ok: '바꾸기', input: { value: g.name || '', placeholder: '예) 연말 모임' } });
    if (n === null) return;
    try { await api.renameGroup(gid, n.trim().slice(0, 30)); await reloadGroups(); }
    catch (ex) { toast('바꾸지 못했어요: ' + esc(errText(ex)), 'alert'); }
  }
}
function groupPeople(gid) {
  const g = groupOf(gid); if (!g) return;
  const own = isOwner(g);
  const ids = [S.me.id, ...groupMembers(g)].sort((a, b) => (b === g.owner_id) - (a === g.owner_id));
  const crown = id => id === g.owner_id ? `<span class="crown" title="방장">${ic('crown', 14, '#e0a526')}</span>` : '';
  const body = openModal(`<h2>${ic('users', 22)} 참여한 친구 ${ids.length}명</h2>
    <ul class="block-list g-people">${ids.map(id => `<li>${avatar(person(id))}<b>${esc(person(id).display_name)}${crown(id)}${id === S.me.id ? ' <small>(나)</small>' : starMark(id)}</b>${id === S.me.id ? ''
      : `<button type="button" class="mini" data-dm="${esc(id)}" title="1:1 대화" aria-label="1:1 대화">${ic('chat', 15)}</button>${own ? `<button type="button" class="mini" data-kick="${esc(id)}" title="내보내기" aria-label="${esc(person(id).display_name)}님 내보내기">${ic('logout', 15, '#d6456e')}</button>` : ''}<button type="button" class="mini" data-rep="${esc(id)}" title="신고" aria-label="신고">${ic('flag', 15, '#d6456e')}</button>`}</li>`).join('')}</ul>
    <div class="modal-foot"><div class="sub"></div><button type="button" class="btn ghost" id="gpInvite">${ic('userPlus', 16)} 친구 초대</button></div>`);
  $$('[data-dm]', body).forEach(b => b.addEventListener('click', () => { closeModal(); openChat(b.dataset.dm); }));
  $$('[data-rep]', body).forEach(b => b.addEventListener('click', () => { closeModal(); openReport(b.dataset.rep); }));
  $$('[data-kick]', body).forEach(b => b.addEventListener('click', () => { closeModal(); kickMember(gid, b.dataset.kick); }));
  $('#gpInvite', body).addEventListener('click', () => { closeModal(); inviteToGroup(gid); });
}
async function leaveGroup(gid) {
  const g = groupOf(gid);
  if (!(await ask({ title: '단톡방을 나갈까요?', icon: 'logout', ok: '나가기', danger: true,
    text: '· 대화 내용이 내 목록에서 사라져요\n· 다른 친구들에게 나갔다고 보여요\n· 다시 들어오려면 친구가 초대해 줘야 해요'
      + (isOwner(g) && g.members.length > 1 ? '\n· 내가 방장이라, 가장 먼저 들어온 친구가 방장이 돼요 (먼저 넘길 수도 있어요)' : '') }))) return;
  try {
    await api.leaveGroup(gid);
    S.groups = S.groups.filter(g => g.id !== gid);
    if (S.chat.group === gid) closeRoom();
    renderChat(); renderBadges();
    toast('단톡방에서 나왔어요', 'logout');
  } catch (ex) { toast('나가지 못했어요: ' + esc(errText(ex)), 'alert'); }
}
/* 방장: 내보내기 · 넘기기 */
async function kickMember(gid, uid) {
  const n = person(uid).display_name;
  if (!(await ask({ title: `${n}님을 내보낼까요?`, icon: 'logout', ok: '내보내기', danger: true,
    text: '· 단톡방의 모든 친구에게 내보냈다고 보여요\n· 내보낸 친구는 이 방의 대화를 더는 볼 수 없어요\n· 다시 초대할 수 있어요' }))) return;
  try {
    await api.kickGroup(gid, uid);
    if (S.chat.group === gid) S.chat.members = await api.groupMembers(gid);
    await reloadGroups(); refreshTicks();
    toast(`${esc(n)}님을 내보냈어요`, 'logout');
  } catch (ex) { toast('내보내지 못했어요: ' + esc(errText(ex)), 'alert'); }
}
async function giveOwner(gid) {
  const g = groupOf(gid); if (!g) return;
  const v = await pick({ title: '누구에게 방장을 넘길까요?', icon: 'crown', options: groupMembers(g).map(id => ({ v: id, label: person(id).display_name, html: avatar(person(id)) })) });
  if (!v) return;
  if (!(await ask({ title: `${person(v).display_name}님에게 방장을 넘길까요?`, icon: 'crown', ok: '넘기기',
    text: '넘기고 나면 내보내기와 채팅봇 관리는 새 방장만 할 수 있어요.\n내가 만든 채팅봇은 그대로 남아요.' }))) return;
  try { await api.giveOwner(gid, v); await reloadGroups(); toast(`${esc(person(v).display_name)}님이 방장이 되었어요`, 'crown'); }
  catch (ex) { toast('넘기지 못했어요: ' + esc(errText(ex)), 'alert'); }
}
/* 채팅봇: 정해진 시간에 단톡방에 자동으로 보내는 메시지 (방장만 만들고 지움) */
const BOT_MAX = 10;
const REPEAT = { once: '한 번', daily: '매일', weekly: '매주' };
const BOT_PRESETS = [
  { t: '모임 알림', b: '오늘 모임 잊지 마세요! 늦지 않게 와 주세요' },
  { t: '굿모닝', b: '좋은 아침이에요! 오늘도 따뜻한 하루 보내요' },
  { t: '굿나잇', b: '오늘도 수고했어요. 따뜻하게 자요' },
  { t: '회비', b: '회비 보내는 거 잊지 마세요!' },
  { t: '새해', b: '새해 복 많이 받으세요! 올해도 잘 부탁해요' },
];
function botWhen(b) {
  const d = new Date(b.next_at), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (b.repeat === 'daily') return `매일 ${hm}`;
  if (b.repeat === 'weekly') return `매주 ${'일월화수목금토'[d.getDay()]}요일 ${hm}`;
  return fmtWhen(d);
}
async function openBots(gid) {
  const g = groupOf(gid); if (!g) return;
  const own = isOwner(g);
  const body = openModal(`<h2>${ic('bot', 22, '#5aa9a0')} 채팅봇</h2>
    <p class="sub" style="margin:-4px 0 12px">정해진 시간에 '정원 봇'이 단톡방에 메시지를 보내요.${own ? '' : '<br>채팅봇은 방장만 만들고 지울 수 있어요.'}</p>
    <ul class="bot-list" id="botList"><li class="empty">불러오는 중…</li></ul>
    ${own ? `<form id="botForm" class="bot-form">
      <div class="chips bot-presets">${BOT_PRESETS.map((p, i) => `<button type="button" class="chip" data-preset="${i}">${esc(p.t)}</button>`).join('')}</div>
      <textarea class="input" id="botBody" rows="2" maxlength="300" placeholder="보낼 메시지 (300자까지)" required></textarea>
      <div class="bot-row">
        <button type="button" class="btn ghost sm" id="botAt">${ic('clock', 15)} <span></span></button>
        <div class="seg" role="radiogroup" aria-label="반복">${Object.entries(REPEAT).map(([k, t]) => `<button type="button" role="radio" data-rep="${k}" aria-checked="${k === 'once'}" class="${k === 'once' ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <p class="err" id="botErr"></p>
      <div class="modal-foot"><div class="sub" id="botCount"></div><button class="btn" id="botAdd">${ic('plus', 16)} 채팅봇 추가</button></div>
    </form>` : ''}`);
  let list = [];
  const listEl = $('#botList', body);
  const draw = () => {
    if (!listEl.isConnected) return; // 창이 바뀌었다
    listEl.innerHTML = list.length ? list.map(b => `<li>${ic('bot', 18, '#5aa9a0')}<div><b>${esc(botWhen(b))}</b>${b.repeat === 'once' ? '' : `<small class="rep">${REPEAT[b.repeat]} 반복 · 다음 ${esc(fmtWhen(new Date(b.next_at)))}</small>`}<p>${esc(b.body)}</p></div>${own ? `<button type="button" class="mini" data-bdel="${esc(b.id)}" title="삭제" aria-label="채팅봇 삭제">${ic('trash', 15, '#d6456e')}</button>` : ''}</li>`).join('')
      : `<li class="empty">${own ? '아직 채팅봇이 없어요. 아래에서 만들어 보세요' : '아직 채팅봇이 없어요'}</li>`;
    $$('[data-bdel]', body).forEach(b => b.addEventListener('click', async () => {
      if (!(await ask({ title: '이 채팅봇을 지울까요?', icon: 'trash', ok: '지우기', danger: true }))) return;
      try { await api.delBot(b.dataset.bdel); list = list.filter(x => x.id !== b.dataset.bdel); draw(); toast('채팅봇을 지웠어요', 'trash'); }
      catch (ex) { toast('지우지 못했어요: ' + esc(errText(ex)), 'alert'); }
    }));
    if (own) { $('#botCount', body).textContent = `${list.length} / ${BOT_MAX}개`; $('#botAdd', body).disabled = list.length >= BOT_MAX; }
  };
  try { list = await api.groupBots(gid); } catch { list = []; }
  if (!listEl.isConnected) return;
  draw();
  if (!own) return;
  // 기본: 다음 정각
  let at = new Date(); at.setMinutes(0, 0, 0); at = new Date(+at + 36e5);
  let rep = 'once';
  const showAt = () => { $('#botAt span', body).textContent = fmtWhen(at); };
  showAt();
  $$('[data-preset]', body).forEach(b => b.addEventListener('click', () => { $('#botBody', body).value = BOT_PRESETS[b.dataset.preset].b; $('#botBody', body).focus(); }));
  $$('[data-rep]', body).forEach(b => b.addEventListener('click', () => {
    rep = b.dataset.rep;
    $$('[data-rep]', body).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
  }));
  $('#botAt', body).addEventListener('click', async () => {
    const v = await pickDateTime({ title: '언제 보낼까요?', value: localInput(at), min: new Date(Date.now() + 6e4), max: new Date(Date.now() + 365 * 864e5) });
    if (v) { at = new Date(v); showAt(); }
  });
  $('#botForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    const text = $('#botBody', body).value.trim(), err = $('#botErr', body);
    err.textContent = '';
    if (!text) return (err.textContent = '보낼 메시지를 써 주세요');
    if (at < Date.now()) return (err.textContent = '지나간 시각이에요. 시각을 다시 골라 주세요');
    $('#botAdd', body).disabled = true;
    try {
      await api.addBot(gid, text, at.toISOString(), rep);
      toast(`채팅봇을 만들었어요 · ${esc(botWhen({ next_at: at.toISOString(), repeat: rep }))}`, 'bot');
      $('#botBody', body).value = '';
      list = await api.groupBots(gid).catch(() => list); draw();
    } catch (ex) { err.textContent = errText(ex); $('#botAdd', body).disabled = false; }
  });
}
function poke(to, el) {
  if (!isActive()) return toast(notActiveMsg('보낼'), 'moon');
  if (!S.online.has(to)) return toast(`${esc(person(to).display_name)}님은 지금 정원에 없어요. 꽃이나 편지를 남겨 보세요`, 'moon');
  if (isBlocked(to)) return toast('차단한 친구에게는 던질 수 없어요', 'ban');
  const r = el.getBoundingClientRect();
  Promise.resolve(S.live?.poke(to)).then(() => {
    burst(['snow', 'snow', 'sparkle'], r.left + r.width / 2, r.top, 10, 100);
    toast(`<b>${esc(person(to).display_name)}</b>님에게 눈뭉치를 던졌어요!`, 'snowflake');
  }).catch(ex => toast('눈뭉치를 던지지 못했어요: ' + esc(sendErr(ex)), 'alert'));
}

/* ================= 차단 ================= */
// 차단하면 서로 메시지·편지·선물·눈뭉치·커플 신청을 보낼 수 없고, 친구 목록과 대화 목록에서 숨겨진다.
// 상대에게는 차단 사실을 알리지 않는다.
async function blockUser(id, confirmFirst = true) {
  const n = person(id).display_name;
  if (isOp(id)) { toast('운영자는 차단할 수 없어요. 문제가 있으면 신고해 주세요', 'lock'); return false; }
  if (confirmFirst && !(await ask({ title: `${n}님을 차단할까요?`, icon: 'ban', ok: '차단하기', danger: true,
    text: '· 서로 메시지, 편지, 선물, 눈뭉치를 보낼 수 없어요\n· 친구 목록과 대화 목록에서 숨겨져요\n· 커플 공개 중이거나 신청이 오가고 있었다면 해제돼요\n· 상대에게는 알리지 않아요\n설정 → 차단한 친구에서 언제든 해제할 수 있어요.' }))) return false;
  try {
    await api.block(id);
    S.blocked.add(id);
    S.social.follows = S.social.follows.filter(f => !([f.follower, f.followee].includes(S.me.id) && [f.follower, f.followee].includes(id)));
    S.social.close.delete(id);
    S.gb = S.gb.filter(g => g.author !== id);
    toast(`<b>${esc(n)}</b>님을 차단했어요`, 'ban');
    reloadCouples().catch(() => {});
    render(); renderSidebar();
    return true;
  } catch (ex) { toast('차단하지 못했어요: ' + esc(errText(ex)), 'alert'); return false; }
}
async function unblockUser(id) {
  const n = person(id).display_name;
  if (!(await ask({ title: `${n}님 차단을 해제할까요?`, text: '다시 서로 메시지와 편지를 주고받을 수 있어요.', icon: 'ban', ok: '해제하기' }))) return;
  try {
    await api.unblock(id);
    S.blocked.delete(id);
    toast(`<b>${esc(n)}</b>님 차단을 해제했어요`, 'check');
    render(); renderSidebar();
  } catch (ex) { toast('해제하지 못했어요: ' + esc(errText(ex)), 'alert'); }
}
function blockedHTML() {
  const list = [...S.blocked];
  return `<h3>${ic('ban', 18)} 차단한 친구</h3>
    <p class="note">차단한 친구와는 서로 메시지·편지·선물·눈뭉치를 보낼 수 없어요. 상대에게는 알리지 않아요.</p>
    ${list.length ? `<ul class="block-list">${list.map(id => `<li>${avatar(person(id))}<b>${esc(person(id).display_name)}</b><button type="button" class="btn ghost sm" data-unblock="${esc(id)}">해제</button></li>`).join('')}</ul>`
      : '<p class="note">차단한 친구가 없어요.</p>'}`;
}

/* ================= 친구들 ================= */
// 내가 이 친구에게 보여주는 멀티프로필 (나에게만 보이는 표시)
function multiTag(id) {
  const m = S.multi.members.find(x => x.viewer_id === id);
  const mp = m && S.multi.profiles.find(p => p.id === m.profile_id);
  return mp ? `<span class="multi-tag" title="이 친구에게는 '${esc(mp.display_name)}' 프로필이 보여요">${ic('layers', 12)} ${esc(mp.display_name)}</span>` : '';
}
const FRIEND_MODES = [['all', '전체'], ['close', '친한 친구'], ['following', '팔로잉'], ['followers', '팔로워']];
const FRIEND_FILTER = { all: () => true, close: p => isClose(p.id), following: p => iFollow(p.id), followers: p => followsMe(p.id) };
function renderFriends() {
  const el = $('#tab-friends');
  const q = S.friendQuery.toLowerCase(), mode = S.friendMode, all = others();
  const list = all.filter(p => FRIEND_FILTER[mode](p) && (!q || p.display_name.toLowerCase().includes(q)))
    .sort((a, b) => (isClose(b.id) - isClose(a.id)) || (S.online.has(b.id) - S.online.has(a.id)) || a.display_name.localeCompare(b.display_name, 'ko'));
  const pairs = S.couples.filter(c => c.status === 'accepted' && S.people.has(c.a) && S.people.has(c.b) && !isBlocked(c.a) && !isBlocked(c.b));
  const followTag = id => iFollow(id) && followsMe(id) ? `<span class="f-tag mutual">${ic('heart', 11)} 맞팔로우</span>` : followsMe(id) ? '<span class="f-tag">나를 팔로우해요</span>' : '';
  const emptyText = q ? '찾는 친구가 없어요' : { close: '친구 카드의 ⋮ 메뉴에서 친한 친구로 표시해 보세요. 친한 친구는 나만 볼 수 있어요', following: '아직 팔로우한 친구가 없어요', followers: '아직 나를 팔로우한 친구가 없어요' }[mode] || '아직 다른 친구가 없어요. 초대 링크로 친구를 불러 보세요!';
  el.innerHTML = `
    <div class="section-title"><h2>정원의 친구들</h2><p>${all.length}명 · 지금 <span data-online-count>${all.filter(p => S.online.has(p.id)).length}</span>명이 정원에 있어요</p></div>
    ${pairs.length ? `<div class="card couples-card"><h3>${ic('heart', 18, '#f0739a')} 정원의 커플</h3><ul>${pairs.map(c => `<li><span class="pair">${avatar(person(c.a))}${avatar(person(c.b))}</span><span>${andName(person(c.a).display_name)} <b>${esc(person(c.b).display_name)}</b>님이 커플이에요</span></li>`).join('')}</ul></div>` : ''}
    <div class="friend-bar">
      <input class="input search" id="fq" type="search" placeholder="이름으로 찾기" value="${esc(S.friendQuery)}" aria-label="이름으로 찾기">
      <button type="button" class="kebab" id="friendsMore" title="친구 초대 · 내 방명록 · 팔로워" aria-label="친구 메뉴">${ic('more', 20)}</button>
    </div>
    ${mode === 'all' && !q ? `<div id="recWrapF">${recStripHTML()}</div>` : ''}
    <div class="seg friend-modes">${FRIEND_MODES.map(([k, n]) => `<button type="button" data-fmode="${k}" class="${mode === k ? 'on' : ''}" aria-pressed="${mode === k}">${n}<small>${all.filter(FRIEND_FILTER[k]).length}</small></button>`).join('')}</div>
    ${list.length ? `<div class="friends">${list.map(p => `
      <div class="card friend ${isClose(p.id) ? 'is-close' : ''}">
        <div class="friend-top">${avatar(p)}<div><b>${esc(p.display_name)}${starMark(p.id)}${crushMark(p.id)}${lockMark(p.id)}</b>${opTag(p.id)}${moodChip(p.id)}${multiTag(p.id)}${coupleWith(p.id) ? `<span class="couple-tag">${ic('heart', 11)} ${esc(person(coupleWith(p.id)).display_name)}님과 커플</span>` : ''}<small data-seen="${esc(p.id)}" data-dot="1">${seenHTML(p.id, true)}</small></div>
          <button type="button" class="kebab" data-a="more" data-id="${esc(p.id)}" title="더 보기" aria-label="${esc(p.display_name)}님 메뉴">${ic('more', 20)}</button></div>
        <p class="bio">${esc(p.bio || '')}</p>
        ${tasteLine(p)}
        <div class="f-meta"><span>팔로워 <b>${followersOf(p.id).length}</b> · 팔로잉 <b>${followingOf(p.id).length}</b></span>${followTag(p.id)}</div>
        <div class="friend-acts">
          <button type="button" class="btn sm ${iFollow(p.id) || iRequested(p.id) ? 'ghost' : ''}" data-a="follow" data-id="${esc(p.id)}">${ic(iFollow(p.id) ? 'userCheck' : iRequested(p.id) ? 'clock' : 'userPlus', 15)} ${followLabel(p.id)}</button>
          <button type="button" class="mini lav" data-a="letter" data-id="${esc(p.id)}" title="편지 쓰기" aria-label="${esc(p.display_name)}님에게 편지 쓰기">${ic('mail', 17, GIFTS.letter.color)}</button>
          <button type="button" class="mini butter" data-a="chat" data-id="${esc(p.id)}" title="대화하기" aria-label="${esc(p.display_name)}님과 대화하기">${ic('chat', 17)}</button>
        </div>
      </div>`).join('')}</div>` : `<div class="empty card"><b>${ic('users', 40)}</b>${esc(emptyText)}
        ${mode === 'all' && !q ? `<br><button class="btn sm" style="margin-top:12px" data-inv="copy">${ic('link', 15)} 초대 링크 복사</button>` : ''}</div>`}`;
  const fq = $('#fq', el);
  fq.addEventListener('input', () => { S.friendQuery = fq.value; refreshFriends(); });
  $$('[data-fmode]', el).forEach(b => b.addEventListener('click', () => { S.friendMode = b.dataset.fmode; renderFriends(); }));
  $$('[data-inv]', el).forEach(b => b.addEventListener('click', () => shareInvite(b.dataset.inv)));
  $('#friendsMore', el).addEventListener('click', friendsMenu);
  bindRecs($('#recWrapF', el));
  $$('[data-a]', el).forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.id, a = b.dataset.a;
    if (a === 'letter') { S.write = { ...S.write, to: id, kind: 'letter', style: PAPERS[S.write.style] ? S.write.style : 'snow' }; setTab('write'); }
    else if (a === 'chat') openChat(id);
    else if (a === 'follow') toggleFollow(id);
    else if (a === 'more') friendMenu(id, b);
    else if (a === 'taste') openProfileCard(id);
  }));
}

// 친구들 탭을 보고 있을 때만 다시 그린다. 이름 찾기 칸의 글자와 커서는 그대로
function refreshFriends() {
  if (S.tab !== 'friends') return;
  const pos = document.activeElement?.id === 'fq' ? $('#fq').selectionStart : null;
  renderFriends();
  if (pos !== null) { const n = $('#fq'); n.focus(); n.setSelectionRange(pos, pos); }
}

/* ================= 팔로우 · 친한 친구 · 초대 ================= */
async function reloadSocial() {
  try {
    const s = await api.social();
    S.social = { follows: s.follows, close: new Set(s.close) };
    refreshFriends();
    // 처음 불러온 뒤: 팔로우한 친구가 있으면 피드를 '팔로잉'으로, 추천 친구도 다시 계산
    const f = S.feed;
    if (f.auto && !S.socialLoaded) { const want = followingOf(S.me.id).length ? 'following' : 'all'; if (want !== f.mode) { f.mode = want; refreshFeed(); } }
    S.socialLoaded = true;
    if (S.tab === 'feed' && $('#recWrap') && f.mode !== 'shorts') { $('#recWrap').innerHTML = recStripHTML(); bindRecs($('#recWrap')); }
    syncFollowBtns();
  } catch { /* 다음 기회에 */ }
}
async function toggleClose(id) {
  const on = isClose(id), n = person(id).display_name;
  try {
    if (on) { await api.closeRemove(id); S.social.close.delete(id); toast(`<b>${esc(n)}</b>님을 친한 친구에서 뺐어요`, 'star'); }
    else { await api.closeAdd(id); S.social.close.add(id); toast(`<b>${esc(n)}</b>님을 친한 친구로 표시했어요 (나만 보여요)`, 'star'); }
    refreshFriends();
  } catch (ex) { toast(esc(errText(ex)), 'alert'); }
}
/* ---------- 짝사랑 (몰래 좋아하기) ---------- */
// 고른 사람은 나만 본다. 상대·운영자 화면 어디에도 나오지 않고, 두 사람이 서로 고른 경우에만 둘에게 알려 준다.
async function loadCrushes() {
  try {
    S.crushes = await api.crushes(); refreshFriends();
    const fresh = S.crushes.find(c => c.mutual && !c.seen && S.people.has(c.target) && !isBlocked(c.target));
    if (fresh) setTimeout(() => crushMatch(fresh.target), 1500);
  } catch { S.crushes = null; } // 서버에 아직 기능이 없으면 메뉴를 숨긴다
}
async function toggleCrush(id) {
  const n = person(id).display_name, c = crushOf(id);
  if (!isActive()) return toast(notActiveMsg('짝사랑을 고를'), 'moon');
  try {
    if (c) {
      if (!(await ask({ title: `${n}님 짝사랑을 취소할까요?`, text: `상대에게는 알리지 않아요.${c.mutual ? '\n지금은 서로 좋아하는 사이라서, 취소하면 상대 화면의 "서로" 표시도 사라져요.' : ''}`, icon: 'heart', ok: '취소하기', cancel: '그대로 두기' }))) return;
      await api.removeCrush(id); S.crushes = S.crushes.filter(x => x.target !== id);
      S.notifs = S.notifs.filter(x => !(x.kind === 'crush' && x.actor === id)); renderBadges();
      toast('짝사랑을 취소했어요', 'heart');
    } else {
      if (!(await ask({ title: `${n}님을 몰래 좋아할까요?`, icon: 'heart', ok: '몰래 좋아하기',
        text: `· ${n}님도, 운영자도 알 수 없어요\n· ${n}님도 나를 고르면 그때 둘 다에게 "서로 좋아하고 있었어요!"가 떠요\n· 한 번에 3명까지, 새로 고르기는 일주일에 5번까지 할 수 있어요` }))) return;
      const mutual = await api.addCrush(id);
      S.crushes = [...S.crushes.filter(x => x.target !== id), { target: id, created_at: new Date().toISOString(), mutual: !!mutual, seen: true }];
      if (mutual) crushMatch(id, true); else toast(`<b>${esc(n)}</b>님을 몰래 좋아하고 있어요. 나만 볼 수 있어요`, 'heart');
    }
    refreshFriends(); drawCrushes();
  } catch (ex) { toast(esc(sendErr(ex)), 'alert'); }
}
// 서로 좋아하게 됐을 때: 하트가 터지고 두 사람 프사를 나란히
function crushMatch(id, now = false, force = false) {
  // 다른 창(글쓰기 등)을 쓰는 중이면 끊지 않고 알림만 띄운다. 누르면 크게 보여 준다
  if (!now && !force && (modal.open || document.querySelector('dialog.ask[open]'))) {
    toast(`<b>${esc(person(id).display_name)}</b>님과 서로 좋아하고 있었어요!<br><small>눌러서 보기</small>`, 'heart', () => crushMatch(id, false, true));
    const c = crushOf(id); if (c) c.seen = true;
    api.crushSeen().catch(() => {});
    return;
  }
  const p = person(id), me = S.profile || person(S.me.id);
  burst(['heart', 'heart', 'sparkle', 'heart'], innerWidth / 2, innerHeight / 2, 26, 240);
  chime();
  openModal(`<div class="crush-match"><div class="cm-pair">${avatar(me)}<span class="cm-heart">${ic('heart', 30, '#f0739a')}</span>${avatar(p)}</div>
    <h2>서로 좋아하고 있었어요!</h2><p><b>${esc(p.display_name)}</b>님도 ${now ? '' : '몰래 '}나를 좋아하고 있었대요.<br><small>이 사실은 두 사람에게만 보여요</small></p>
    <div class="cm-btns"><button type="button" class="btn ghost" id="cmLater">닫기</button><button type="button" class="btn" id="cmChat">${ic('chat', 16)} 메시지 보내기</button></div></div>`);
  $('#cmLater').addEventListener('click', () => modal.close());
  $('#cmChat').addEventListener('click', () => { modal.close(); openChat(id); });
  const c = crushOf(id); if (c) c.seen = true;
  api.crushSeen().catch(() => {});
}
function openCrushes() {
  openModal(`<div class="crush-wrap"><h2>${ic('heart', 22, '#f0739a')} 내 짝사랑</h2>
    <p class="note">나만 볼 수 있어요. 상대도 나를 고르면 둘 다에게 알려 줘요. 한 번에 3명까지, 새로 고르기는 일주일에 5번까지예요.</p><div id="crushList"></div>
    <p class="note">친구 카드의 ⋮ 메뉴에서 "몰래 좋아하기"를 눌러 고를 수 있어요.</p></div>`);
  drawCrushes();
}
function drawCrushes() {
  const box = $('#crushList'); if (!box) return;
  const list = (S.crushes || []).filter(c => S.people.has(c.target) && !isBlocked(c.target));
  box.innerHTML = list.length ? list.map(c => { const p = person(c.target); return `<div class="nf-row">
    <button type="button" class="nf-av" data-cu="${esc(p.id)}">${avatar(p)}</button>
    <button type="button" class="nf-txt" data-cu="${esc(p.id)}"><span><b>${esc(p.display_name)}</b></span><small>${c.mutual ? `<span class="crush-mark mutual">${ic('heart', 11)}서로 좋아해요</span>` : `${ago(c.created_at)}부터 몰래 좋아하는 중`}</small></button>
    <button type="button" class="btn ghost sm" data-cx="${esc(p.id)}">취소</button></div>`; }).join('')
    : `<p class="empty nf-empty">${ic('heart', 34)}<br>아직 고른 사람이 없어요</p>`;
  $$('[data-cu]', box).forEach(b => b.addEventListener('click', () => openProfileCard(b.dataset.cu)));
  $$('[data-cx]', box).forEach(b => b.addEventListener('click', () => toggleCrush(b.dataset.cx)));
}
async function toggleFollow(id) {
  const n = person(id).display_name;
  if (!isActive()) return toast(notActiveMsg('팔로우할'), 'moon');
  try {
    if (iFollow(id)) {
      if (!(await ask({ title: `${n}님 팔로우를 취소할까요?`, text: isPrivate(id) ? '비공개 계정이라 다시 팔로우하려면 요청을 보내야 해요.' : '', icon: 'userCheck', ok: '팔로우 취소', cancel: '그대로 두기' }))) return;
      await api.unfollow(id);
      S.social.follows = S.social.follows.filter(f => !(f.follower === S.me.id && f.followee === id));
    } else if (iRequested(id)) {
      if (!(await ask({ title: '팔로우 요청을 취소할까요?', icon: 'clock', ok: '요청 취소', cancel: '그대로 두기' }))) return;
      await api.cancelRequest(id);
      S.reqs = S.reqs.filter(r => !(r.requester === S.me.id && r.target === id));
    } else if (isPrivate(id)) {
      await api.requestFollow(id);
      S.reqs.push({ requester: S.me.id, target: id, created_at: new Date().toISOString() });
      toast(`<b>${esc(n)}</b>님에게 팔로우를 요청했어요<br><small>수락하면 게시물을 볼 수 있어요</small>`, 'lock');
    } else {
      await api.follow(id);
      S.social.follows.push({ follower: S.me.id, followee: id, created_at: new Date().toISOString() });
      toast(`<b>${esc(n)}</b>님을 ${followsMe(id) ? '맞팔로우' : '팔로우'}했어요`, 'userPlus');
    }
    refreshFriends(); syncFollowBtns();
    if (modal.open && $('#flList')) drawFollowList();
    if (S.tab === 'feed' && $('#recWrap') && S.feed.mode !== 'shorts') { $('#recWrap').innerHTML = recStripHTML(); bindRecs($('#recWrap')); }
    if (S.feed.mode === 'following') S.feed.loaded = false;
  } catch (ex) {
    // 상대가 방금 비공개로 바꿨을 수 있다
    if (/row-level security|violates/i.test(ex?.message || '') && !iFollow(id)) { refreshPeople().catch(() => {}); reloadReqs(); }
    toast(esc(sendErr(ex)), 'alert');
  }
}
const menuIc = (icon, color, cls = '') => `<span class="pm-ic ${cls}">${ic(icon, 18, color)}</span>`;
// 친구 카드 ⋮: 선물·방명록·친한 친구·팔로워·신고·차단을 한곳에
async function friendMenu(id, anchor) {
  const n = person(id).display_name;
  const v = await pick({ title: n, icon: 'user', options: [
    { group: '알아보기', v: 'card', label: '취향 카드 보기', sub: tasteSummary(person(id)) || '좋아하는 노래 · 취미 · 취향', html: menuIc('music', '#7b74d6') },
    { group: '마음 보내기', v: 'flower', label: '꽃 보내기', html: menuIc('flower', GIFTS.flower.color) },
    { v: 'rainbow', label: '무지개 보내기', html: menuIc('rainbow', GIFTS.rainbow.color) },
    { v: 'heart', label: '하트 보내기', html: menuIc('heart', GIFTS.heart.color) },
    { v: 'poke', label: '눈뭉치 던지기', sub: S.online.has(id) ? '지금 정원에 있어요' : '정원에 있을 때만 던질 수 있어요', html: menuIc('snowflake', '#4fae86') },
    { group: '친구', v: 'guestbook', label: '방명록', sub: `${n}님에게 한마디 남기기`, html: menuIc('notebook') },
    { v: 'follows', label: '팔로워 · 팔로잉 보기', html: menuIc('users') },
    { v: 'close', label: isClose(id) ? '친한 친구에서 빼기' : '친한 친구로 표시', sub: '나만 볼 수 있어요', html: menuIc('star', '#f0b429') },
    ...(S.crushes ? [{ v: 'crush', label: crushOf(id) ? (crushOf(id).mutual ? '서로 좋아해요 · 짝사랑 취소' : '짝사랑 취소') : '몰래 좋아하기', sub: crushOf(id) ? '상대에게 알리지 않아요' : '상대는 몰라요. 서로 고르면 둘 다에게 알려 줘요', html: menuIc('heart', '#f0739a') }] : []),
    ...(followsMe(id) ? [{ v: 'unfollower', label: '팔로워에서 삭제', sub: '상대에게 알리지 않아요', html: menuIc('x') }] : []),
    { group: '관리', v: 'report', label: '대화 신고', html: menuIc('flag') },
    ...(isOp(id) && !isBlocked(id) ? [] : [{ v: 'block', label: isBlocked(id) ? '차단 해제' : '차단하기', sub: '상대에게 알리지 않아요', html: menuIc('ban', null, 'danger') }]),
  ] });
  if (!v) return;
  if (GIFTS[v]) quickGift(id, v, anchor);
  else if (v === 'card') openProfileCard(id);
  else if (v === 'poke') poke(id, anchor);
  else if (v === 'guestbook') openGuestbook(id);
  else if (v === 'follows') openFollowList(id, 'followers');
  else if (v === 'close') toggleClose(id);
  else if (v === 'crush') toggleCrush(id);
  else if (v === 'report') openReport(id);
  else if (v === 'block') (isBlocked(id) ? unblockUser(id) : blockUser(id));
  else if (v === 'unfollower') {
    if (!(await ask({ title: `${n}님을 팔로워에서 삭제할까요?`, text: '상대에게는 알리지 않아요. 상대가 다시 팔로우할 수는 있어요.', icon: 'users', ok: '삭제', danger: true }))) return;
    try { await api.removeFollower(id); S.social.follows = S.social.follows.filter(f => !(f.follower === id && f.followee === S.me.id)); refreshFriends(); toast('팔로워에서 삭제했어요', 'check'); }
    catch (ex) { toast(esc(errText(ex)), 'alert'); }
  }
}
// 친구들 탭 위 ⋮: 초대 링크 · 내 방명록 · 내 팔로워 · 차단 관리
async function friendsMenu() {
  const v = await pick({ title: '친구 메뉴', icon: 'users', options: [
    { group: '친구 초대', v: 'copy', label: '초대 링크 복사', sub: `이 링크로 들어온 친구와는 서로 팔로우돼요${S.invited ? ` · 지금까지 ${S.invited}명` : ''}`, html: menuIc('link') },
    ...(navigator.share ? [{ v: 'share', label: '초대 링크 보내기', sub: '카카오톡·문자 등으로 공유해요', html: menuIc('share') }] : []),
    { group: '친구 찾기', v: 'uuid', label: 'ID로 친구 찾기', sub: '친구가 알려 준 ID(UUID)를 넣어요', html: menuIc('search') },
    { v: 'myid', label: '내 ID 복사', sub: S.me.id.slice(0, 8) + '…', html: menuIc('idcard') },
    { group: '나', v: 'gb', label: '내 방명록', sub: S.gb.length ? `글 ${S.gb.length}개` : '아직 남겨진 글이 없어요', html: menuIc('notebook') },
    { v: 'followers', label: `내 팔로워 ${followersOf(S.me.id).length}명`, html: menuIc('users') },
    { v: 'following', label: `내 팔로잉 ${followingOf(S.me.id).length}명`, html: menuIc('userCheck') },
    ...(S.crushes ? [{ v: 'crushes', label: `내 짝사랑 ${S.crushes.filter(c => S.people.has(c.target)).length}/3`, sub: '나만 볼 수 있어요', html: menuIc('heart', '#f0739a') }] : []),
    { v: 'blocked', label: '차단한 친구 관리', sub: S.blocked.size ? `${S.blocked.size}명` : '설정에서 해제할 수 있어요', html: menuIc('ban') },
  ] });
  if (v === 'copy' || v === 'share') shareInvite(v);
  else if (v === 'uuid') findById();
  else if (v === 'myid') copyText(S.me.id, '내 ID를 복사했어요');
  else if (v === 'gb') openGuestbook(S.me.id);
  else if (v === 'followers' || v === 'following') openFollowList(S.me.id, v);
  else if (v === 'crushes') openCrushes();
  else if (v === 'blocked') { setTab('settings'); requestAnimationFrame(() => $('#blockCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' })); }
}
/* ================= 캘린더 (정원 탭) =================
   나만 보는 일정 + 1:1 대화 상대와 함께 보는 일정 + 친구 생일 + 공휴일.
   1:1 대화방에서 /일정추가 내일 7시 영화 처럼 적으면 두 사람 캘린더에 함께 들어간다. */
const CAL = { view: null, sel: null, list: [], range: '', ok: null, live: null, rt: 0 };
const calErr = ex => /mg_events|relation|schema cache|does not exist/i.test(ex?.message || '') ? '캘린더가 아직 준비 중이에요. 조금 뒤에 다시 해 주세요' : sendErr(ex);
function calMonth() { if (!CAL.view) { const n = new Date(); CAL.view = new Date(n.getFullYear(), n.getMonth(), 1); } return CAL.view; }
async function loadEvents(force = false) {
  const v = calMonth(), today = ymd(new Date());
  let from = ymd(addDays(v, -7)), to = ymd(addDays(new Date(v.getFullYear(), v.getMonth() + 1, 0), 14));
  const up = ymd(addDays(new Date(), 60));
  if (today < from) from = today; if (up > to) to = up;
  const key = from + to;
  if (!force && CAL.range === key) return drawCal();
  try {
    CAL.list = await api.events(from, to); CAL.range = key;
    if (CAL.ok !== true) { CAL.ok = true; CAL.live ||= api.liveEvents(() => { clearTimeout(CAL.rt); CAL.rt = setTimeout(() => loadEvents(true), 600); }); }
  } catch { CAL.ok = false; }
  drawCal();
}
const evWith = e => e.partner ? (e.owner === S.me.id ? e.partner : e.owner) : null;
const calVisible = e => !evWith(e) || (S.people.has(evWith(e)) && !isBlocked(evWith(e)));
// 그날의 일정 · 생일 · 공휴일
function dayItems(day) {
  const evs = CAL.list.filter(e => e.day === day && calVisible(e)).sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
  const md = day.slice(5);
  const bdays = [S.profile || person(S.me.id), ...others().filter(p => iFollow(p.id) || followsMe(p.id))].filter(p => p?.birthday === md);
  return { evs, bdays, hol: holidayOf(day) };
}
function calItemHTML(e) {
  const w = evWith(e);
  return `<button type="button" class="cal-ev ${w ? 'shared' : ''}" data-ev="${esc(e.id)}">
    <span class="ce-time">${e.at ? fmtTime(e.at) : '하루 종일'}</span>
    <span class="ce-main"><b>${esc(e.title)}${e.remind != null ? `<i class="ce-bell" title="알림: ${esc(remindLabel(e))}">${ic('bell', 11)}</i>` : ''}</b>${w ? `<small>${avatar(person(w))}${esc(person(w).display_name)}님과 함께</small>` : e.note ? `<small>${esc(e.note.slice(0, 40))}</small>` : ''}</span>
    <span class="ce-d">${dLabel(e.day)}</span></button>`;
}
function drawCal() {
  const box = $('#calCard'); if (!box) return;
  const v = calMonth(), y = v.getFullYear(), mo = v.getMonth(), today = ymd(new Date());
  const start = addDays(v, -v.getDay()), last = new Date(y, mo + 1, 0), end = addDays(last, 6 - last.getDay());
  let cells = '';
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const k = ymd(d), it = dayItems(k), out = d.getMonth() !== mo;
    const dots = [...it.evs.slice(0, 3).map(e => `<i class="${evWith(e) ? 'sh' : 'me'}"></i>`), ...it.bdays.slice(0, 1).map(() => '<i class="bd"></i>')].join('');
    cells += `<button type="button" class="cal-d${out ? ' out' : ''}${k === today ? ' today' : ''}${k === CAL.sel ? ' sel' : ''}${d.getDay() === 0 || it.hol ? ' sun' : d.getDay() === 6 ? ' sat' : ''}" data-d="${k}" aria-label="${fmtDay(k)}${it.hol ? ' ' + it.hol : ''}${it.evs.length ? ` 일정 ${it.evs.length}개` : ''}">
      <span class="cd-n">${d.getDate()}</span>${it.hol && !out ? `<span class="cd-h">${esc(it.hol)}</span>` : ''}<span class="cd-dots">${dots}</span></button>`;
  }
  let list;
  if (CAL.sel) {
    const it = dayItems(CAL.sel);
    list = `<div class="cal-lh"><b>${fmtDay(CAL.sel)}</b>${it.hol ? `<span class="cal-hol">${esc(it.hol)}</span>` : ''}<small>${dLabel(CAL.sel)}</small></div>
      ${it.bdays.map(p => `<div class="cal-ev bday"><span class="ce-time">${ic('cake', 15, '#f0739a')}</span><span class="ce-main"><b>${p.id === S.me.id ? '내 생일' : `${esc(p.display_name)}님 생일`}</b></span></div>`).join('')}
      ${it.evs.map(calItemHTML).join('') || (it.bdays.length ? '' : '<p class="empty cal-empty">일정이 없어요</p>')}
      <button type="button" class="btn ghost sm cal-addday" data-add="${CAL.sel}">${ic('plus', 14)} 이날 일정 추가</button>`;
  } else {
    const up = CAL.list.filter(e => e.day >= today && calVisible(e)).sort((a, b) => (a.day + (a.at || '')) < (b.day + (b.at || '')) ? -1 : 1).slice(0, 4);
    list = `<div class="cal-lh"><b>다가오는 일정</b></div>${up.map(e => calItemHTML(e).replace('<span class="ce-time">', `<span class="ce-time"><em>${fmtDay(e.day).replace(/\(.\)/, '')}</em>`)).join('') || '<p class="empty cal-empty">다가오는 일정이 없어요</p>'}`;
  }
  const open = S.settings.calOpen !== false;
  box.classList.toggle('folded', !open);
  const toggle = `<button type="button" class="cal-fold" id="calFold" aria-expanded="${open}" aria-label="${open ? '캘린더 접기' : '캘린더 펼치기'}" title="${open ? '접기' : '펼치기'}">${ic('chevron', 16)}</button>`;
  if (!open) {
    const nx = CAL.list.filter(e => e.day >= today && calVisible(e)).sort((a, b) => (a.day + (a.at || '')) < (b.day + (b.at || '')) ? -1 : 1)[0];
    const todayN = CAL.list.filter(e => e.day === today && calVisible(e)).length;
    box.innerHTML = `<div class="cal-head"><h3>${ic('calendar', 18)} 캘린더</h3>
      <button type="button" class="cal-peek" id="calPeek">${nx ? `<span class="ce-d">${dLabel(nx.day)}</span><b>${esc(nx.title)}</b><small>${fmtDay(nx.day, nx.at)}</small>` : '<small>다가오는 일정이 없어요</small>'}${todayN ? `<span class="cal-today-n">오늘 ${todayN}개</span>` : ''}</button>
      ${toggle}</div>`;
    const unfold = () => { S.settings.calOpen = true; saveSettings(S.settings); drawCal(); };
    $('#calFold', box).addEventListener('click', unfold); $('#calPeek', box).addEventListener('click', unfold);
    return;
  }
  box.innerHTML = `<div class="cal-head"><h3>${ic('calendar', 18)} 캘린더</h3>
      <div class="cal-nav"><button type="button" class="cal-arrow prev" data-cm="-1" aria-label="이전 달">${ic('chevron', 16)}</button><b>${y}년 ${mo + 1}월</b><button type="button" class="cal-arrow" data-cm="1" aria-label="다음 달">${ic('chevron', 16)}</button>
      ${ymd(v).slice(0, 7) !== today.slice(0, 7) ? '<button type="button" class="link-btn" data-cm="0">오늘</button>' : ''}</div>
      <button type="button" class="btn sm" id="calAdd">${ic('plus', 14)} 일정</button>${toggle}</div>
    <div class="cal-grid">${WD.map((w, i) => `<span class="cal-wd${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}">${w}</span>`).join('')}${cells}</div>
    <div class="cal-list">${list}</div>
    <p class="note cal-tip">${ic('chat', 13)} 1:1 대화방에서 <code>/일정추가 내일 7시 영화</code>처럼 적으면 두 사람 캘린더에 함께 들어가요. <code>/일정</code>은 함께 보는 일정 목록이에요.</p>`;
  $$('[data-cm]', box).forEach(b => b.addEventListener('click', () => {
    const n = +b.dataset.cm, now = new Date();
    CAL.view = n ? new Date(y, mo + n, 1) : new Date(now.getFullYear(), now.getMonth(), 1); CAL.sel = n ? null : ymd(now);
    loadEvents();
  }));
  $$('[data-d]', box).forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.d;
    if (CAL.sel === k) return openEventEditor({ day: k });
    CAL.sel = k; const d = fromYmd(k);
    if (d.getMonth() !== mo) { CAL.view = new Date(d.getFullYear(), d.getMonth(), 1); return loadEvents(); }
    drawCal();
  }));
  $('#calAdd', box).addEventListener('click', () => openEventEditor({ day: CAL.sel || today }));
  $('#calFold', box).addEventListener('click', () => { S.settings.calOpen = false; saveSettings(S.settings); drawCal(); });
  $('[data-add]', box)?.addEventListener('click', e => openEventEditor({ day: e.currentTarget.dataset.add }));
  $$('[data-ev]', box).forEach(b => b.addEventListener('click', () => { const e = CAL.list.find(x => x.id === b.dataset.ev); if (e) openEventEditor({ ev: e }); }));
}
// 함께 볼 수 있는 친구: 대화한 적 있거나 팔로우 관계인 사람
function evFriends() {
  const ids = new Set([...shownConvs().map(c => c.partner_id), ...others().filter(p => iFollow(p.id) || followsMe(p.id)).map(p => p.id)]);
  return [...ids].filter(id => S.people.has(id) && !isBlocked(id)).map(person).sort((a, b) => a.display_name.localeCompare(b.display_name, 'ko'));
}
function openEventEditor({ ev = null, day = null, partner = null, title = '', at = null, tell = false } = {}) {
  if (!ev && !isActive()) return toast(notActiveMsg('일정을 만들'), 'moon');
  if (!ev && CAL.ok === false) return toast('캘린더가 아직 준비 중이에요. 조금 뒤에 다시 해 주세요', 'calendar');
  const w = ev ? evWith(ev) : partner;
  const friends = ev ? [] : evFriends();
  openModal(`<form class="ev-form" id="evForm"><h2>${ic('calendar', 22)} ${ev ? '일정' : '새 일정'}</h2>
    <label class="field"><span>제목</span><input class="input" id="evTitle" maxlength="60" required placeholder="예) 서윤이랑 영화" value="${esc(ev?.title || title)}"></label>
    <div class="ev-row"><label class="field"><span>날짜</span><input class="input" type="date" id="evDay" required value="${esc(ev?.day || day || ymd(new Date()))}" min="2000-01-01" max="2100-12-31"></label>
      <label class="field"><span>시간 <small>비우면 하루 종일</small></span><input class="input" type="time" id="evTime" value="${esc((ev?.at || at || '').slice(0, 5))}"></label></div>
    <label class="field"><span>${ic('bell', 13)} 알림 <small>앱을 열어 두었거나 다음에 열 때 알려 줘요</small></span><select class="input" id="evRemind">${remindOptions(ev ? ev.at : at, ev ? ev.remind : remindDefault(at))}</select></label>
    <label class="field"><span>메모 <small>선택</small></span><textarea class="input textarea" id="evNote" rows="2" maxlength="300" placeholder="장소, 준비물 등">${esc(ev?.note || '')}</textarea></label>
    ${ev ? (w ? `<p class="ev-with">${avatar(person(w))}<span><b>${esc(person(w).display_name)}</b>님과 함께 보는 일정이에요<small>두 사람 모두 고치거나 지울 수 있어요</small></span></p>` : `<p class="ev-with solo">${ic('lock', 15)} 나만 보는 일정이에요</p>`)
      : `<label class="field"><span>누구와 볼까요</span><select class="input" id="evWith"><option value="">나만 보기</option>${friends.map(p => `<option value="${esc(p.id)}" ${p.id === w ? 'selected' : ''}>${esc(p.display_name)}님과 함께</option>`).join('')}</select></label>
      <label class="ev-tell" id="evTellRow" ${w ? '' : 'hidden'}><input type="checkbox" id="evTell" ${tell || w ? 'checked' : ''}> 대화방에도 알리기</label>`}
    <p class="err" id="evErr"></p>
    <div class="ev-acts">${ev ? `<button type="button" class="btn ghost danger" id="evDel">${ic('trash', 15)} 지우기</button>` : ''}<span></span><button type="button" class="btn ghost" id="evCancel">닫기</button><button class="btn" id="evSave">${ev ? '저장' : '추가'}</button></div></form>`);
  const f = $('#evForm');
  // 시간을 넣거나 지우면 알림 고르기도 바뀐다 (하루 종일이면 오전 9시 기준)
  let hadTime = !!$('#evTime', f).value;
  const onTime = e => {
    const has = !!e.target.value; if (has === hadTime) return; hadTime = has;
    const cur = $('#evRemind', f).value; $('#evRemind', f).innerHTML = remindOptions(has, cur === '' ? null : has ? remindDefault(true) : +cur);
  };
  // iPhone 시간 고르기는 input 대신 change 만 보내기도 한다
  $('#evTime', f).addEventListener('input', onTime); $('#evTime', f).addEventListener('change', onTime);
  $('#evWith', f)?.addEventListener('change', e => { $('#evTellRow', f).hidden = !e.target.value; });
  $('#evCancel', f).addEventListener('click', closeModal);
  $('#evDel', f)?.addEventListener('click', async () => {
    if (!(await ask({ title: '이 일정을 지울까요?', text: w ? `함께 보는 일정이라 ${person(w).display_name}님 캘린더에서도 사라져요.` : '', icon: 'trash', ok: '지우기', danger: true }))) return;
    try { await api.deleteEvent(ev.id); CAL.list = CAL.list.filter(x => x.id !== ev.id); closeModal(); drawCal(); toast('일정을 지웠어요', 'trash'); }
    catch (ex) { $('#evErr', f).textContent = calErr(ex); }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const rv = $('#evRemind', f).value;
    const data = { title: $('#evTitle', f).value.trim(), day: $('#evDay', f).value, at: $('#evTime', f).value || null, note: $('#evNote', f).value.trim() || null, remind: rv === '' ? null : +rv };
    if (!data.title) return ($('#evErr', f).textContent = '제목을 적어 주세요');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.day)) return ($('#evErr', f).textContent = '날짜를 골라 주세요');
    const btn = $('#evSave', f); btn.disabled = true;
    try {
      if (ev) {
        const x = await api.editEvent(ev.id, data); Object.assign(ev, x);
        toast('일정을 고쳤어요', 'calendar');
      } else {
        const pid = $('#evWith', f).value || null;
        const x = await api.addEvent({ ...data, partner: pid });
        CAL.list.push(x);
        if (pid && $('#evTell', f).checked) sendText({ to: pid }, eventMsg(x));
        toast(pid ? `<b>${esc(person(pid).display_name)}</b>님과 함께 보는 일정을 추가했어요` : '일정을 추가했어요', 'calendar');
      }
      CAL.sel = data.day; const d = fromYmd(data.day); CAL.view = new Date(d.getFullYear(), d.getMonth(), 1);
      closeModal(); loadEvents(); drawRoomEvents();
    } catch (ex) { btn.disabled = false; $('#evErr', f).textContent = calErr(ex); }
  });
  if (!ev && !title) setTimeout(() => $('#evTitle', f)?.focus(), 60);
}
const eventMsg = e => `📅 일정 추가 · ${fmtDay(e.day, e.at)}\n${e.title}`;
// 알림 시각: 시간이 있으면 몇 분 전, 하루 종일이면 오전 9시 기준
const REMIND_AT = [['', '알림 없음'], ['0', '정시에'], ['10', '10분 전'], ['30', '30분 전'], ['60', '1시간 전'], ['180', '3시간 전'], ['1440', '하루 전']];
const REMIND_DAY = [['', '알림 없음'], ['0', '당일 오전 9시'], ['1440', '전날 오전 9시']];
const remindDefault = at => (at ? 30 : 0);
const remindLabel = e => e.remind == null ? '' : ((e.at ? REMIND_AT : REMIND_DAY).find(([v]) => v === String(e.remind))?.[1] || (e.at ? `${e.remind}분 전` : ''));
function remindOptions(at, cur) {
  const list = at ? REMIND_AT : REMIND_DAY, v = cur === null ? '' : String(cur);
  const pick = list.some(([k]) => k === v) ? v : String(remindDefault(at));
  return list.map(([k, n]) => `<option value="${k}" ${k === pick ? 'selected' : ''}>${n}</option>`).join('');
}
// 알림함·알림에서 그날 캘린더로
function showCalDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return setTab('garden');
  const d = fromYmd(day); CAL.view = new Date(d.getFullYear(), d.getMonth(), 1); CAL.sel = day;
  if (!S.settings.calOpen) { S.settings.calOpen = true; saveSettings(S.settings); }
  setTab('garden'); loadEvents();
  setTimeout(() => $('#calCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
}
// 실시간 일정 알림: 제목을 찾아 붙이고 토스트 · 기기 알림
async function onEventReminder(n) {
  if (!n.event) {
    let e = CAL.list.find(x => x.id === n.event_id);
    if (!e) { await loadEvents(true); e = CAL.list.find(x => x.id === n.event_id); }
    if (e) n.event = { title: e.title, day: e.day, at: e.at };
  }
  const x = eventNotifText(n);
  chime(); renderBadges(); drawNotifs();
  toast(`${ic('bell', 13)} <b>${esc(x.title)}</b><br><small>${esc(x.sub)}</small>`, 'calendar', () => showCalDay(n.event?.day));
  notify('일정 알림', `${x.title} · ${x.sub}`, { t: 'notifs' }, 'event-' + n.event_id);
}

/* ---------- 1:1 대화방 명령어: /일정추가, /일정 ---------- */
const CHAT_CMDS = [['/일정추가', '날짜 시간 제목', '두 사람 캘린더에 일정 넣기 (예: 내일 저녁 7시 영화)'], ['/일정', '', '함께 보는 일정 보기']];
// 입력창이 '/'로 시작하면 쓸 수 있는 명령어를 띄운다
function drawCmdHint(input) {
  const pop = $('#mentionPop'); if (!pop) return false;
  const v = input.value;
  if (!v.startsWith('/') || /\s/.test(v)) { if (pop.dataset.cmd) { pop.hidden = true; pop.dataset.cmd = ''; } return false; }
  const list = CHAT_CMDS.filter(([c]) => c.startsWith(v));
  if (!list.length) { pop.hidden = true; pop.dataset.cmd = ''; return false; }
  pop.dataset.cmd = '1';
  pop.innerHTML = list.map(([c, arg, d]) => `<button type="button" role="option" data-cmd="${c}"><span class="avatar all-av cmd-av">${ic('calendar', 15, '#fff')}</span><span><b>${c}</b> ${arg ? `<i>${arg}</i>` : ''}<small>${d}</small></span></button>`).join('');
  pop.hidden = false;
  $$('[data-cmd]', pop).forEach(b => b.addEventListener('mousedown', e => {
    e.preventDefault(); input.value = b.dataset.cmd + ' '; input.focus(); input.dispatchEvent(new Event('input'));
  }));
  return true;
}
// 보내기 전에 명령어인지 본다. 처리했으면 true (메시지로 보내지 않음)
function chatCommand(dest, text) {
  const m = /^\/(\S+)\s*([\s\S]*)$/.exec(text);
  if (!m) return false;
  const cmd = m[1], arg = m[2].trim();
  if (!['일정추가', '일정등록', '일정', '일정목록', '일정보기', '도움말'].includes(cmd)) return false;
  if (dest.group) { toast('일정 명령어는 1:1 대화방에서 쓸 수 있어요', 'calendar'); return true; }
  if (cmd === '도움말') { toast('<b>/일정추가 내일 저녁 7시 영화</b><br><b>/일정</b> 함께 보는 일정 보기', 'calendar'); return true; }
  if (cmd.startsWith('일정') && cmd !== '일정추가' && cmd !== '일정등록') { openRoomEvents(dest.to); return true; }
  addEventFromChat(dest, arg);
  return true;
}
async function addEventFromChat(dest, arg) {
  if (!arg) return openEventEditor({ partner: dest.to, tell: true });
  const p = parseKoEvent(arg);
  if (!p) { toast('날짜를 못 알아들었어요. 날짜를 골라 주세요<br><small>예) /일정추가 12월 24일 저녁 7시 파티</small>', 'calendar'); return openEventEditor({ partner: dest.to, title: arg.slice(0, 60), tell: true }); }
  if (!p.title) return openEventEditor({ partner: dest.to, day: p.day, at: p.at, tell: true });
  if (!isActive()) return toast(notActiveMsg('일정을 만들'), 'moon');
  try {
    const x = await api.addEvent({ partner: dest.to, title: p.title, day: p.day, at: p.at, remind: remindDefault(p.at) });
    if (CAL.ok !== false) CAL.list.push(x);
    sendText(dest, eventMsg(x));
    drawCal(); drawRoomEvents();
  } catch (ex) { toast(esc(calErr(ex)), 'alert'); }
}
// /일정: 이 친구와 함께 보는 일정
let roomEvFor = null;
async function openRoomEvents(pid) {
  openModal(`<div class="roomev"><h2>${ic('calendar', 22)} ${esc(person(pid).display_name)}님과 함께 보는 일정</h2><div id="roomEv"><p class="empty">불러오는 중…</p></div>
    <div class="ev-acts"><button type="button" class="btn ghost" id="reCal">${ic('calendar', 15)} 캘린더 열기</button><span></span><button type="button" class="btn" id="reAdd">${ic('plus', 15)} 일정 추가</button></div></div>`, { onClose: () => { roomEvFor = null; } });
  roomEvFor = pid; // 앞 창의 정리(onClose)가 끝난 뒤에 정한다
  $('#reAdd').addEventListener('click', () => openEventEditor({ partner: pid, tell: true }));
  $('#reCal').addEventListener('click', () => { closeModal(); setTab('garden'); setTimeout(() => $('#calCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200); });
  drawRoomEvents(true);
}
async function drawRoomEvents(fetch = false) {
  const pid = roomEvFor, box = $('#roomEv'); if (!pid || !box) return;
  let list;
  try {
    const today = ymd(new Date());
    list = (fetch ? await api.events(today, ymd(addDays(new Date(), 400))) : CAL.list.filter(e => e.day >= today)).filter(e => evWith(e) === pid);
  } catch (ex) { box.innerHTML = `<p class="empty">${esc(calErr(ex))}</p>`; return; }
  if (roomEvFor !== pid) return;
  list.sort((a, b) => (a.day + (a.at || '')) < (b.day + (b.at || '')) ? -1 : 1);
  box.innerHTML = list.length ? list.map(e => calItemHTML(e).replace('<span class="ce-time">', `<span class="ce-time"><em>${fmtDay(e.day).replace(/\(.\)/, '')}</em>`)).join('')
    : `<p class="empty cal-empty">${ic('calendar', 30)}<br>아직 함께 보는 일정이 없어요<br><small>대화방에서 <code>/일정추가 내일 7시 영화</code>처럼 적어 보세요</small></p>`;
  $$('[data-ev]', box).forEach(b => b.addEventListener('click', () => { const e = list.find(x => x.id === b.dataset.ev); if (e) { if (!CAL.list.some(x => x.id === e.id)) CAL.list.push(e); openEventEditor({ ev: CAL.list.find(x => x.id === e.id) }); } }));
}

/* ================= 게시물 · 숏폼 · 추천 친구 · 알림 ================= */
// 공개 범위: 글마다 고른다. 비공개 계정이면 '전체 회원'도 승인한 팔로워에게만 보인다 (서버가 같은 규칙으로 거른다)
const VIS = { all: ['전체 회원', 'globe', '정원 가입자 누구나 볼 수 있어요'], followers: ['팔로워만', 'users', '나를 팔로우하는 친구만 볼 수 있어요'], close: ['친한 친구만', 'star', '내가 친한 친구로 표시한 친구만 볼 수 있어요'] };
const POST_PHOTOS = 10, SHORT_SEC = 60, SHORT_MB = 50, FEED_PAGE = 12;
const SHORT_TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const TAG_RE = /#([0-9A-Za-z가-힣_]{1,30})/g;
const FEED_MODES = [['following', '팔로잉', 'userCheck'], ['all', '전체', 'globe'], ['shorts', '숏폼', 'shorts']];
const isPrivate = id => id !== S.me.id && !!person(id).is_private;
const iRequested = id => S.reqs.some(r => r.requester === S.me.id && r.target === id);
const incomingReqs = () => S.reqs.filter(r => r.target === S.me.id && !isBlocked(r.requester) && S.people.has(r.requester));
const canSeePosts = id => id === S.me.id || !isPrivate(id) || iFollow(id);
const followLabel = id => iFollow(id) ? '팔로잉' : iRequested(id) ? '요청됨' : followsMe(id) ? '맞팔로우' : '팔로우';
const followBtn = (id, cls = 'sm') => `<button type="button" class="btn ${cls} ${iFollow(id) || iRequested(id) ? 'ghost' : ''}" data-fstate="${esc(id)}">${esc(followLabel(id))}</button>`;
const lockMark = id => person(id).is_private ? `<span class="lock-mark" title="비공개 계정" aria-label="비공개 계정">${ic('lock', 11)}</span>` : '';
const fmtDur = s => { s = Math.round(s || 0); return `${Math.floor(s / 60)}:${pad2(s % 60)}`; };
const postLink = id => location.origin + location.pathname + '?post=' + encodeURIComponent(id);
const fmtBirthday = b => { const m = /^(\d\d)-(\d\d)$/.exec(b || ''); return m ? `${+m[1]}월 ${+m[2]}일` : ''; };
const isBirthday = b => { const d = new Date(); return b === `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const safeLink = u => { const x = cleanUrl(String(u || '')); return x && /^https?:\/\//.test(x) ? x : null; };

// 본문: 링크와 #해시태그
function richText(text) {
  const s = String(text || ''), tagify = t => {
    let o = '', l = 0;
    for (const m of t.matchAll(TAG_RE)) { o += esc(t.slice(l, m.index)) + `<button type="button" class="hashtag" data-tag="${esc(m[1])}">#${esc(m[1])}</button>`; l = m.index + m[0].length; }
    return o + esc(t.slice(l));
  };
  let out = '', last = 0;
  for (const m of s.matchAll(URL_RE)) {
    const href = cleanUrl(m[0]); if (!href) continue;
    const shown = m[0].replace(/[.,!?;:)\]}'"」』>]+$/, '');
    out += tagify(s.slice(last, m.index)) + `<a class="msg-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer nofollow ugc">${esc(shown)}</a>`;
    last = m.index + shown.length;
  }
  return out + tagify(s.slice(last));
}

// 사진·영상 주소: 글을 볼 수 있는 사람만 받는 한 시간짜리 서명 주소 (50분 동안 다시 씀)
const urlCache = new Map();
async function mediaUrls(paths) {
  const now = Date.now(), need = [...new Set(paths.filter(p => p && !(urlCache.get(p)?.[1] > now)))];
  for (let i = 0; i < need.length; i += 100) {
    try { const m = await api.postUrls(need.slice(i, i + 100)); for (const [k, v] of Object.entries(m)) urlCache.set(k, [v, now + 50 * 60000]); } catch { /* 다음에 */ }
  }
  return Object.fromEntries(paths.map(p => [p, urlCache.get(p)?.[0]]));
}
const vidObs = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
  const v = e.target; v.dataset.vis = e.isIntersecting && e.intersectionRatio >= .6 ? '1' : '';
  if (v.dataset.vis && v.src && !v.dataset.user && !isLite()) v.play().catch(() => {}); else if (!v.dataset.vis) v.pause();
}), { threshold: [0, .6] }) : null;
// 영상은 화면 근처(위아래 한 화면쯤)에 올 때만 주소를 넣고, 멀어지면 빼서 메모리와 디코더를 돌려준다
function loadVid(v, near) {
  if (near) {
    if (v.getAttribute('src') || !v.dataset.url) return;
    v.src = v.dataset.url;
    const sv = v.closest('#shortsView');
    if (v.dataset.vis && (sv || (!isLite() && !v.dataset.user))) { if (sv) v.muted = shortsMuted; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); }
  } else if (v.getAttribute('src')) { v.pause(); v.removeAttribute('src'); v.load(); }
}
const nearObs = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => loadVid(e.target, e.isIntersecting)), { rootMargin: '600px 0px' }) : null;
async function fillMedia(root) {
  const imgs = $$('[data-src]', root).filter(e => !e.dataset.done), posters = $$('video[data-poster]', root).filter(e => !e.dataset.pdone);
  if (!imgs.length && !posters.length) return;
  imgs.forEach(e => { e.dataset.done = '1'; }); posters.forEach(e => { e.dataset.pdone = '1'; });
  const map = await mediaUrls([...imgs.map(e => e.dataset.src), ...posters.map(e => e.dataset.poster)]);
  posters.forEach(v => { if (map[v.dataset.poster]) v.poster = map[v.dataset.poster]; });
  imgs.forEach(e => {
    const u = map[e.dataset.src];
    if (!u) return e.closest('.pm, .pg-tile, .s-tile')?.classList.add('no-src');
    if (e.tagName !== 'VIDEO') return void (e.src = u);
    e.dataset.url = u;
    const obs = e.closest('#shortsView')?._near || nearObs;
    if (obs) obs.observe(e); else loadVid(e, true);
  });
}
function setupPosts(root) {
  fillMedia(root);
  $$('.pm-track', root).forEach(tr => {
    if (tr.dataset.ok) return; tr.dataset.ok = '1';
    const box = tr.closest('.pm'), n = tr.children.length;
    tr.addEventListener('scroll', () => {
      const i = Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth));
      const c = $('.pm-count', box); if (c) c.textContent = `${i + 1}/${n}`;
      $$('.pm-dots i', box).forEach((d, k) => d.classList.toggle('on', k === i));
      box.classList.toggle('at-start', i === 0); box.classList.toggle('at-end', i === n - 1);
    }, { passive: true });
    box.classList.add('at-start');
  });
  $$('video.pm-video', root).forEach(v => {
    if (v.dataset.obs) return; v.dataset.obs = '1';
    vidObs?.observe(v);
    const box = v.closest('.pm');
    v.addEventListener('play', () => box.classList.add('playing'));
    v.addEventListener('pause', () => box.classList.remove('playing'));
    v.addEventListener('volumechange', () => { const b = $('[data-pa="sound"]', box); if (b) b.innerHTML = ic(v.muted ? 'mute' : 'volume', 16, '#fff'); });
  });
}

function postMediaHTML(p) {
  if (p.kind === 'short') return `<div class="pm short"><video class="pm-video" data-src="${esc(p.media[0])}" ${p.poster ? `data-poster="${esc(p.poster)}"` : ''} playsinline loop muted preload="metadata"></video>
    <button type="button" class="pm-play" data-pa="play" aria-label="재생 · 멈춤">${ic('play', 30, '#fff')}</button>
    <button type="button" class="pm-sound" data-pa="sound" aria-label="소리 켜기 · 끄기">${ic('mute', 16, '#fff')}</button>
    <button type="button" class="pm-full" data-pa="full" aria-label="숏폼 크게 보기">${ic('shorts', 16, '#fff')} 숏폼</button>
    ${p.duration ? `<span class="pm-dur">${fmtDur(p.duration)}</span>` : ''}</div>`;
  if (!p.media.length) return '';
  const n = p.media.length;
  return `<div class="pm photos"><div class="pm-track">${p.media.map((m, i) => `<div class="pm-slide"><img data-src="${esc(m)}" alt="${n > 1 ? `${i + 1}번째 사진` : '사진'}" draggable="false" loading="lazy" decoding="async"></div>`).join('')}</div>
    ${n > 1 ? `<span class="pm-count">1/${n}</span><div class="pm-dots">${p.media.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>
      <button type="button" class="pm-nav prev" data-pa="prev" aria-label="이전 사진">${ic('chevron', 18)}</button><button type="button" class="pm-nav next" data-pa="next" aria-label="다음 사진">${ic('chevron', 18)}</button>` : ''}</div>`;
}
function postHTML(p) {
  const a = person(p.author), v = VIS[p.visibility] || VIS.all, long = p.body.length > 150 || p.body.split('\n').length > 4;
  return `<article class="card post ${p.media.length ? '' : 'text-only'}" data-post="${esc(p.id)}">
    <header class="post-head"><button type="button" class="ph-who" data-pa="author">${avatar(a)}<span><b>${esc(a.display_name)}${p.author === S.me.id ? '' : starMark(p.author)}${lockMark(p.author)}</b>
      <small>${ago(p.created_at)}${p.edited_at ? ' · 수정됨' : ''} · <span class="vis vis-${VIS[p.visibility] ? p.visibility : 'all'}" title="${v[2]}">${ic(v[1], 11)} ${v[0]}</span></small></span></button>
      <button type="button" class="kebab" data-pa="more" aria-label="게시물 메뉴">${ic('more', 20)}</button></header>
    ${postMediaHTML(p)}
    <div class="post-acts">
      <button type="button" class="pa like ${p.liked ? 'on' : ''}" data-pa="like" aria-pressed="${p.liked}" aria-label="좋아요">${ic('heart', 23)}</button>
      <button type="button" class="pa" data-pa="comments" aria-label="댓글">${ic('chat', 23)}</button>
      <button type="button" class="pa" data-pa="share" aria-label="링크 공유">${ic('send', 22)}</button>
      <button type="button" class="pa save ${p.saved ? 'on' : ''}" data-pa="save" aria-pressed="${p.saved}" aria-label="저장">${ic('bookmark', 23)}</button></div>
    <button type="button" class="post-likes" data-pa="likers" ${p.likes ? '' : 'hidden'}>좋아요 <b>${(p.likes || 0).toLocaleString('ko-KR')}</b>개</button>
    ${p.body ? `<div class="post-body ${long ? 'clamp' : ''}">${p.media.length ? `<b class="pb-name">${esc(a.display_name)}</b> ` : ''}${richText(p.body)}</div>${long ? '<button type="button" class="link-btn more-btn" data-pa="expand">더 보기</button>' : ''}` : ''}
    <button type="button" class="post-cmts" data-pa="comments" ${p.comments ? '' : 'hidden'}>댓글 <span>${p.comments || 0}</span>개 모두 보기</button>
  </article>`;
}
// 같은 글이 여러 곳(피드·모달)에 있어도 좋아요·저장·댓글 수를 맞춘다
function syncPost(p) {
  S.postMap.set(p.id, p);
  $$(`[data-post="${CSS.escape(p.id)}"]`).forEach(el => {
    const lk = $('[data-pa="like"]', el), sv = $('[data-pa="save"]', el);
    if (lk) { lk.classList.toggle('on', !!p.liked); lk.setAttribute('aria-pressed', !!p.liked); }
    if (sv) { sv.classList.toggle('on', !!p.saved); sv.setAttribute('aria-pressed', !!p.saved); }
    const l = $('.post-likes', el); if (l) { l.hidden = !p.likes; $('b', l).textContent = (p.likes || 0).toLocaleString('ko-KR'); }
    const c = $('.post-cmts', el); if (c) { c.hidden = !p.comments; $('span', c).textContent = p.comments || 0; }
    const sl = $('.sv-like', el); if (sl) { sl.classList.toggle('on', !!p.liked); $('small', sl).textContent = p.likes || '좋아요'; }
    const sc = $('.sv-cmt small', el); if (sc) sc.textContent = p.comments || '댓글';
    const ss = $('.sv-save', el); if (ss) ss.classList.toggle('on', !!p.saved);
  });
}
function forgetPost(id) {
  S.postMap.delete(id);
  S.feed.list = S.feed.list.filter(p => p.id !== id);
  $$(`[data-post="${CSS.escape(id)}"], [data-open="${CSS.escape(id)}"]`).forEach(e => e.remove());
}
// 글 위 버튼들을 한곳에서 처리 (피드 · 글 보기 · 프로필)
function bindPosts(root) {
  root.addEventListener('click', e => {
    const tag = e.target.closest('[data-tag]');
    if (tag && root.contains(tag)) { e.preventDefault(); return openTag(tag.dataset.tag); }
    const b = e.target.closest('[data-pa]'), art = e.target.closest('[data-post]');
    if (!b || !art || !root.contains(b)) return;
    const p = S.postMap.get(art.dataset.post); if (!p) return;
    const a = b.dataset.pa, v = $('video', art);
    if (a === 'like') toggleLike(p, b);
    else if (a === 'save') toggleSave(p);
    else if (a === 'comments') openPost(p.id, { focus: true });
    else if (a === 'likers') openLikers(p);
    else if (a === 'author') openProfileCard(p.author);
    else if (a === 'more') postMenu(p);
    else if (a === 'share') sharePost(p);
    else if (a === 'expand') { $('.post-body', art)?.classList.remove('clamp'); b.remove(); }
    else if (a === 'prev' || a === 'next') { const tr = $('.pm-track', art); tr.scrollBy({ left: (a === 'next' ? 1 : -1) * tr.clientWidth, behavior: 'smooth' }); }
    else if (a === 'play' && v) { v.dataset.user = v.paused ? '' : '1'; if (v.paused) v.play().catch(() => {}); else v.pause(); }
    else if (a === 'sound' && v) { v.muted = !v.muted; if (v.paused) v.play().catch(() => {}); }
    else if (a === 'full') { v?.pause(); openShorts([p], 0); }
  });
  // 사진을 두 번 누르면 좋아요
  onDoubleTap(root, e => {
    const m = e.target.closest('.pm.photos, .pm.short'), art = e.target.closest('[data-post]');
    if (!m || !art || e.target.closest('button')) return;
    const p = S.postMap.get(art.dataset.post);
    if (p && !p.liked) toggleLike(p, $('[data-pa="like"]', art));
    burst(['heart', 'heart', 'sparkle'], e.clientX, e.clientY, 10, 90);
  });
}
// 두 번 탭: iPhone Safari 는 손가락 두 번 탭에 dblclick 을 잘 보내지 않아서 직접 잰다 (마우스는 dblclick 그대로)
function onDoubleTap(root, fn) {
  let last = 0, lx = 0, ly = 0, fired = 0;
  root.addEventListener('pointerup', e => {
    if (e.pointerType === 'mouse') return;
    if (e.timeStamp - last < 320 && Math.hypot(e.clientX - lx, e.clientY - ly) < 32) { last = 0; fired = Date.now(); fn(e); }
    else { last = e.timeStamp; lx = e.clientX; ly = e.clientY; }
  });
  root.addEventListener('dblclick', e => { if (Date.now() - fired > 600) fn(e); });
}
async function toggleLike(p, el) {
  if (!isActive()) return toast(notActiveMsg('좋아요를 누를'), 'moon');
  const on = !p.liked; p.liked = on; p.likes = Math.max(0, (p.likes || 0) + (on ? 1 : -1)); syncPost(p);
  if (on && el) { const r = el.getBoundingClientRect(); burst(['heart'], r.left + r.width / 2, r.top + r.height / 2, 6, 50); }
  try { await api.like(p.id, on); }
  catch (ex) { p.liked = !on; p.likes = Math.max(0, p.likes + (on ? -1 : 1)); syncPost(p); toast(esc(sendErr(ex)), 'alert'); }
}
async function toggleSave(p) {
  const on = !p.saved; p.saved = on; syncPost(p);
  try { await api.save(p.id, on); toast(on ? '저장했어요. 내 프로필의 <b>저장됨</b>에서 볼 수 있어요 (나만 보여요)' : '저장을 취소했어요', 'bookmark'); }
  catch (ex) { p.saved = !on; syncPost(p); toast(esc(sendErr(ex)), 'alert'); }
}
async function sharePost(p) {
  const url = postLink(p.id);
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: 'Memory Garden', url }); return; } catch { /* 취소 */ } }
  copyText(url, '게시물 링크를 복사했어요. 정원 친구 중 볼 수 있는 사람만 열 수 있어요');
}
async function postMenu(p) {
  const mine = p.author === S.me.id, n = person(p.author).display_name;
  const v = await pick({ title: mine ? '내 게시물' : `${n}님의 게시물`, icon: p.kind === 'short' ? 'shorts' : 'image', options: [
    ...(mine ? [{ v: 'edit', label: '글 고치기', sub: '사진·영상은 바꿀 수 없어요', html: menuIc('pen') },
      { v: 'vis', label: '공개 범위 바꾸기', sub: `지금: ${VIS[p.visibility][0]}`, html: menuIc(VIS[p.visibility][1]) }]
      : [{ v: 'profile', label: `${n}님 프로필`, html: menuIc('user') }]),
    { v: 'link', label: '링크 복사', html: menuIc('link') },
    { v: 'save', label: p.saved ? '저장 취소' : '저장하기', sub: '나만 볼 수 있어요', html: menuIc('bookmark') },
    ...(mine ? [{ v: 'del', label: '삭제', sub: '사진·영상·댓글·좋아요가 모두 지워져요', html: menuIc('trash', null, 'danger') }]
      : [{ v: 'report', label: '신고하기', html: menuIc('flag') }, ...(S.admin ? [{ v: 'adel', label: '관리자 권한으로 삭제', sub: '조치 기록에 남아요', html: menuIc('trash', null, 'danger') }] : [])]),
  ] });
  if (v === 'edit') editPost(p);
  else if (v === 'vis') { const x = await pickVis(p.visibility); if (x && x !== p.visibility) { try { await api.editPost(p.id, { visibility: x }); p.visibility = x; rerenderPost(p); toast(`공개 범위를 <b>${VIS[x][0]}</b>(으)로 바꿨어요`, VIS[x][1]); } catch (ex) { toast(esc(errText(ex)), 'alert'); } } }
  else if (v === 'profile') openProfileCard(p.author);
  else if (v === 'link') copyText(postLink(p.id), '게시물 링크를 복사했어요');
  else if (v === 'save') toggleSave(p);
  else if (v === 'report') openReport(p.author, `게시물 신고 (${p.id})`);
  else if (v === 'del' || v === 'adel') {
    if (!(await ask({ title: '게시물을 삭제할까요?', text: v === 'adel' ? `${n}님의 게시물을 관리자 권한으로 지워요. 조치 기록에 남아요.` : '삭제하면 되돌릴 수 없어요.', icon: 'trash', ok: '삭제', danger: true }))) return;
    try { await api.deletePost(p.id); forgetPost(p.id); if (modal.open && $('#postView')) closeModal(); toast('게시물을 삭제했어요', 'trash'); }
    catch (ex) { toast(esc(errText(ex)), 'alert'); }
  }
}
function rerenderPost(p) {
  S.postMap.set(p.id, p);
  $$(`article[data-post="${CSS.escape(p.id)}"]`).forEach(el => {
    const wrap = document.createElement('div'); wrap.innerHTML = postHTML(p);
    const n = wrap.firstElementChild; el.replaceWith(n); setupPosts(n.parentElement || n);
  });
}
function pickVis(value) {
  return pick({ title: '누가 볼 수 있나요?', icon: 'lock', value, options: Object.entries(VIS).map(([k, [n, icn, sub]]) => ({ v: k, label: n, sub: k === 'all' && S.profile.is_private ? '비공개 계정이라 승인한 팔로워에게만 보여요' : sub, html: menuIc(icn) })) });
}
function editPost(p) {
  let vis = p.visibility;
  const body = openModal(`<h2>${ic('pen', 22)} 글 고치기</h2>
    <form id="epForm" class="form-grid">
      <div class="field"><textarea class="textarea" id="epBody" maxlength="2200" rows="6">${esc(p.body)}</textarea><small class="cnt" id="epCnt">${p.body.length} / 2200</small></div>
      <div class="field"><span class="label">${ic('lock', 15)} 공개 범위</span><div class="vis-pick" id="epVis"></div></div>
      <p class="err" id="epErr"></p>
      <div class="modal-foot"><div class="sub"></div><button type="button" class="btn ghost" id="epNo">취소</button><button class="btn">${ic('check', 16)} 저장</button></div>
    </form>`);
  const drawVis = () => { $('#epVis', body).innerHTML = visPickHTML(vis); $$('[data-vis]', body).forEach(b => b.addEventListener('click', () => { vis = b.dataset.vis; drawVis(); })); };
  drawVis();
  $('#epBody', body).addEventListener('input', e => { $('#epCnt', body).textContent = `${e.target.value.length} / 2200`; });
  $('#epNo', body).addEventListener('click', closeModal);
  $('#epForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    const text = $('#epBody', body).value.trim();
    if (!text && !p.media.length) return ($('#epErr', body).textContent = '글을 적어 주세요');
    try {
      await api.editPost(p.id, { body: text, visibility: vis });
      if (text !== p.body) p.edited_at = new Date().toISOString();
      Object.assign(p, { body: text, visibility: vis, tags: [...new Set([...text.matchAll(TAG_RE)].map(m => m[1].toLowerCase()))] });
      closeModal(); rerenderPost(p); toast('고쳤어요', 'check');
    } catch (ex) { $('#epErr', body).textContent = errText(ex); }
  });
}
const visPickHTML = vis => Object.entries(VIS).map(([k, [n, icn, sub]]) => `<button type="button" class="vp ${vis === k ? 'on' : ''}" data-vis="${k}" role="radio" aria-checked="${vis === k}">
  <span class="vp-ic">${ic(icn, 17)}</span><span><b>${n}</b><small>${k === 'all' && S.profile.is_private ? '비공개 계정이라 승인한 팔로워에게만 보여요' : sub}</small></span></button>`).join('');

/* ---------- 피드 탭 ---------- */
function renderFeed() {
  const el = $('#tab-feed'), f = S.feed;
  if (!f.mode) { f.mode = followingOf(S.me.id).length ? 'following' : 'all'; f.auto = true; }
  el.innerHTML = `
    <div class="section-title feed-title"><div><h2>피드</h2><p>${f.tag ? `#${esc(f.tag)} 게시물` : '친구들의 사진과 숏폼을 구경해요'}</p></div>
      <button type="button" class="btn" id="fNew">${ic('plus', 16)} 새 게시물</button></div>
    <div class="feed-bar">
      <div class="seg feed-modes">${FEED_MODES.map(([k, n, icn]) => `<button type="button" data-feed="${k}" class="${f.mode === k ? 'on' : ''}" aria-pressed="${f.mode === k}">${ic(icn, 15)} ${n}</button>`).join('')}</div>
      <button type="button" class="kebab" id="fSearch" title="해시태그 찾기" aria-label="해시태그 찾기">${ic('search', 19)}</button>
    </div>
    <div id="recWrap">${f.mode === 'shorts' ? '' : recStripHTML()}</div>
    <div id="feedList" class="${f.mode === 'shorts' ? 'sgrid' : 'feed-list'}"></div>
    <div id="feedMore" class="feed-more"></div>`;
  $('#fNew', el).addEventListener('click', () => openComposer(f.mode === 'shorts' ? 'short' : 'post'));
  $('#fSearch', el).addEventListener('click', searchTag);
  $$('[data-feed]', el).forEach(b => b.addEventListener('click', () => { f.auto = false; if (f.mode === b.dataset.feed) return; f.mode = b.dataset.feed; f.loaded = false; f.list = []; renderFeed(); }));
  bindRecs($('#recWrap', el));
  const list = $('#feedList', el);
  bindPosts(list);
  list.addEventListener('click', e => { const t = e.target.closest('[data-si]'); if (t) openShorts(f.list.filter(p => p.kind === 'short'), +t.dataset.si); });
  if (f.loaded) drawFeed(f.list, true); else loadFeed(true);
  feedObs?.disconnect(); feedObs?.observe($('#feedMore', el));
}
const feedObs = 'IntersectionObserver' in window ? new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && S.feed.more && !S.feed.loading && S.feed.loaded) loadFeed(false); }, { rootMargin: '600px' }) : null;
async function loadFeed(reset) {
  const f = S.feed, seq = ++f.seq;
  if (reset) { f.list = []; f.more = true; }
  f.loading = true; drawFeedMore();
  try {
    const got = await api.feed({ mode: f.mode, before: reset ? null : f.list.at(-1)?.created_at, limit: FEED_PAGE });
    if (seq !== f.seq) return;
    got.forEach(p => S.postMap.set(p.id, p));
    f.list.push(...got); f.more = got.length === FEED_PAGE; f.loaded = true;
    if (S.tab === 'feed') drawFeed(got, reset);
  } catch (ex) { if (seq === f.seq) { f.more = false; f.err = errText(ex); } }
  finally { if (seq === f.seq) { f.loading = false; drawFeedMore(); } }
}
function shortTileHTML(p, i) {
  return `<button type="button" class="s-tile" data-si="${i}" data-open="${esc(p.id)}" aria-label="${esc(person(p.author).display_name)}님의 숏폼">
    ${p.poster ? `<img data-src="${esc(p.poster)}" alt="" loading="lazy" decoding="async">` : `<video data-src="${esc(p.media[0])}" muted playsinline preload="metadata"></video>`}
    <span class="s-meta">${avatar(person(p.author))}<b>${esc(person(p.author).display_name)}</b></span>
    <span class="s-stat">${ic('heart', 13, '#fff')} ${p.likes || 0}${p.duration ? ` · ${fmtDur(p.duration)}` : ''}</span></button>`;
}
function drawFeed(items, reset) {
  const list = $('#feedList'); if (!list) return;
  const f = S.feed, shorts = f.mode === 'shorts';
  const html = shorts ? items.map(p => shortTileHTML(p, f.list.filter(x => x.kind === 'short').indexOf(p))).join('') : items.map(postHTML).join('');
  if (reset) list.innerHTML = html; else list.insertAdjacentHTML('beforeend', html);
  setupPosts(list);
}
function drawFeedMore() {
  const box = $('#feedMore'); if (!box) return;
  const f = S.feed;
  if (f.loading) box.innerHTML = `<div class="feed-loading"><i></i><i></i><i></i></div>`;
  else if (f.err && !f.list.length) box.innerHTML = `<div class="empty card">${ic('alert', 32)}<br>피드를 불러오지 못했어요<br><button type="button" class="btn sm" id="fRetry" style="margin-top:10px">다시 시도</button></div>`;
  else if (!f.list.length) box.innerHTML = `<div class="empty card feed-empty"><b>${ic(f.mode === 'shorts' ? 'shorts' : 'image', 40)}</b>${f.mode === 'following' ? '팔로우한 친구의 게시물이 여기에 보여요.<br>위의 추천 친구를 팔로우하거나 <b>전체</b> 피드를 둘러보세요' : f.mode === 'shorts' ? '아직 숏폼이 없어요. 60초 영상을 올려 보세요!' : '아직 게시물이 없어요. 첫 게시물을 올려 보세요!'}
      <br><button type="button" class="btn sm" id="fFirst" style="margin-top:12px">${ic('plus', 15)} ${f.mode === 'shorts' ? '숏폼 올리기' : '게시물 올리기'}</button></div>`;
  else box.innerHTML = f.more ? '' : `<p class="feed-end">${ic('check', 14)} 모두 봤어요</p>`;
  $('#fRetry', box)?.addEventListener('click', () => { f.err = null; loadFeed(true); });
  $('#fFirst', box)?.addEventListener('click', () => openComposer(f.mode === 'shorts' ? 'short' : 'post'));
}
function refreshFeed() { if (S.tab === 'feed') { S.feed.loaded = false; renderFeed(); } else S.feed.loaded = false; }
async function searchTag() {
  const v = await ask({ title: '해시태그 찾기', icon: 'search', ok: '찾기', input: { placeholder: '예) 겨울', maxlength: 31 } });
  const t = String(v || '').replace(/^#/, '').trim();
  if (t && /^[0-9A-Za-z가-힣_]{1,30}$/.test(t)) openTag(t); else if (t) toast('글자·숫자·밑줄(_)만 쓸 수 있어요', 'info');
}

/* ---------- 추천 친구 ---------- */
const recHidden = () => { try { const v = JSON.parse(localStorage.getItem('mg-rec-hide') || '[]'); return new Set(Array.isArray(v) ? v : []); } catch { return new Set(); } };
function recs(n = 12) {
  const hide = recHidden(), mine = new Set(followingOf(S.me.id)), myH = new Set(hobbiesOf(S.profile));
  return others().filter(p => !iFollow(p.id) && !iRequested(p.id) && !hide.has(p.id)).map(p => {
    const via = followersOf(p.id).filter(u => mine.has(u)), fresh = p.created_at && Date.now() - new Date(p.created_at) < 14 * 864e5;
    const same = hobbiesOf(p).filter(x => myH.has(x)).length;
    const score = (followsMe(p.id) ? 100 : 0) + via.length * 10 + same * 3 + (fresh ? 2 : 0) + (S.online.has(p.id) ? 1 : 0);
    const why = followsMe(p.id) ? '나를 팔로우해요' : via.length ? `${person(via[0]).display_name}님${via.length > 1 ? ` 외 ${via.length - 1}명` : ''}이 팔로우해요`
      : same ? `취미가 ${same}개 겹쳐요` : fresh ? '정원에 새로 왔어요' : '정원의 친구';
    return { p, score, why };
  }).sort((a, b) => b.score - a.score || a.p.display_name.localeCompare(b.p.display_name, 'ko')).slice(0, n);
}
function recStripHTML() {
  const r = recs(); if (!r.length) return '';
  return `<div class="card rec-card"><div class="rec-head"><h3>${ic('userPlus', 17)} 추천 친구</h3><small>함께 아는 친구와 취미를 바탕으로 골랐어요</small></div>
    <div class="rec-strip">${r.map(({ p, why }) => `<div class="rec" data-rec="${esc(p.id)}">
      <button type="button" class="rec-x" data-rx="${esc(p.id)}" aria-label="${esc(p.display_name)}님 추천 숨기기">${ic('x', 13)}</button>
      <button type="button" class="rec-who" data-ru="${esc(p.id)}">${avatar(p, 'big')}<b>${esc(p.display_name)}${lockMark(p.id)}</b><small>${esc(why)}</small></button>
      ${followBtn(p.id)}</div>`).join('')}</div></div>`;
}
function bindRecs(root) {
  if (!root) return;
  $$('[data-rx]', root).forEach(b => b.addEventListener('click', () => {
    const h = recHidden(); h.add(b.dataset.rx); try { localStorage.setItem('mg-rec-hide', JSON.stringify([...h].slice(-200))); } catch { /* 저장소 없음 */ }
    b.closest('.rec').remove(); if (!$('.rec', root)) root.innerHTML = '';
  }));
  $$('[data-ru]', root).forEach(b => b.addEventListener('click', () => openProfileCard(b.dataset.ru)));
  bindFollowBtns(root);
}
// 팔로우 버튼: 상태에 맞는 글자로 (팔로우 / 맞팔로우 / 요청됨 / 팔로잉)
function bindFollowBtns(root) { $$('[data-fstate]', root).forEach(b => { if (b.dataset.fb) return; b.dataset.fb = '1'; b.addEventListener('click', () => toggleFollow(b.dataset.fstate)); }); }
function syncFollowBtns() {
  $$('[data-fstate]').forEach(b => { const id = b.dataset.fstate; b.textContent = followLabel(id); b.classList.toggle('ghost', iFollow(id) || iRequested(id)); });
}
async function reloadReqs() {
  try { S.reqs = await api.followRequests(); syncFollowBtns(); renderBadges(); drawNotifs(); } catch { /* 다음 기회에 */ }
}

/* ---------- 새 게시물 ---------- */
const imgExt = b => b.type === 'image/webp' ? 'webp' : b.type === 'image/png' ? 'png' : 'jpg';
function pickFiles(accept, multiple) {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept; inp.multiple = multiple;
    inp.addEventListener('change', () => resolve([...inp.files]));
    inp.click();
  });
}
async function readVideo(file) {
  if (!SHORT_TYPES[file.type]) throw new Error('MP4 · WEBM · MOV 영상만 올릴 수 있어요');
  if (file.size > SHORT_MB * 1024 * 1024) throw new Error(`${SHORT_MB}MB보다 작은 영상을 골라 주세요 (지금 ${(file.size / 1048576).toFixed(1)}MB)`);
  const url = URL.createObjectURL(file);
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  try {
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('영상을 읽지 못했어요. 다른 형식(MP4)으로 시도해 주세요')); setTimeout(() => rej(new Error('영상을 읽는 데 너무 오래 걸려요')), 15000); });
    const dur = v.duration;
    if (!isFinite(dur) || dur <= 0) throw new Error('영상 길이를 알 수 없어요');
    if (dur > SHORT_SEC + .5) throw new Error(`${SHORT_SEC}초보다 짧은 영상만 올릴 수 있어요 (지금 ${Math.round(dur)}초)`);
    // 표지: 앞부분 한 장면
    let poster = null;
    try {
      await new Promise((res, rej) => { v.onseeked = res; v.onerror = rej; v.currentTime = Math.min(.6, dur / 2); setTimeout(res, 4000); });
      const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
      if (v.videoWidth) {
        const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        poster = await new Promise(r => c.toBlob(r, 'image/webp', .8));
        if (!poster || poster.type !== 'image/webp') poster = await new Promise(r => c.toBlob(r, 'image/jpeg', .82));
      }
    } catch { poster = null; }
    const w = v.videoWidth, h = v.videoHeight;
    v.removeAttribute('src'); v.load(); // 확인용 영상 디코더를 바로 닫는다
    return { file, url, dur, poster, posterUrl: poster ? URL.createObjectURL(poster) : null, w, h };
  } catch (ex) { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); throw ex; }
}
function openComposer(kind = 'post', st = null) {
  if (!isActive()) return toast(notActiveMsg('게시물을 올릴'), 'moon');
  st ||= { kind, photos: [], video: null, body: '', vis: 'all', busy: false };
  const release = () => { st.photos.forEach(x => URL.revokeObjectURL(x.url)); if (st.video) { URL.revokeObjectURL(st.video.url); if (st.video.posterUrl) URL.revokeObjectURL(st.video.posterUrl); } };
  const body = openModal(`<div class="post-composer">
    <h2>${ic('plus', 22)} 새 ${st.kind === 'short' ? '숏폼' : '게시물'}</h2>
    <div class="seg cmp-kind" role="tablist"><button type="button" data-ck="post" class="${st.kind === 'post' ? 'on' : ''}">${ic('image', 15)} 사진 게시물</button><button type="button" data-ck="short" class="${st.kind === 'short' ? 'on' : ''}">${ic('shorts', 15)} 숏폼</button></div>
    ${st.kind === 'post' ? `<div class="cmp-photos" id="cPhotos">
        ${st.photos.map((x, i) => `<div class="cp"><img src="${x.url}" alt="${i + 1}번째 사진"><span class="cp-n">${i + 1}</span>
          ${i ? `<button type="button" class="cp-left" data-cl="${i}" aria-label="앞으로">${ic('chevron', 14)}</button>` : ''}<button type="button" class="cp-x" data-cx="${i}" aria-label="빼기">${ic('x', 13)}</button></div>`).join('')}
        ${st.photos.length < POST_PHOTOS ? `<button type="button" class="cp add" id="cAdd">${ic('camera', 24)}<small>사진 추가<br>${st.photos.length} / ${POST_PHOTOS}</small></button>` : ''}
      </div><p class="hint">사진은 ${POST_PHOTOS}장까지, 옆으로 넘겨 보여요. 사진 없이 글만 올려도 돼요.</p>`
      : st.video ? `<div class="cmp-video"><video src="${st.video.url}" ${st.video.posterUrl ? `poster="${st.video.posterUrl}"` : ''} controls playsinline></video>
          <div class="cv-info"><b>${fmtDur(st.video.dur)}</b> · ${(st.video.file.size / 1048576).toFixed(1)}MB<button type="button" class="link-btn" id="cVid">다른 영상</button></div></div>`
        : `<button type="button" class="cmp-pick" id="cVid">${ic('shorts', 34)}<b>영상 고르기</b><small>${SHORT_SEC}초 · ${SHORT_MB}MB까지 (MP4 · WEBM · MOV)<br>세로 영상이 가장 잘 어울려요</small></button>`}
    <div class="field"><textarea class="textarea" id="cBody" maxlength="2200" rows="4" placeholder="문구를 적어 보세요. #해시태그 도 쓸 수 있어요">${esc(st.body)}</textarea><small class="cnt" id="cCnt">${st.body.length} / 2200</small></div>
    <div class="field"><span class="label">${ic('lock', 15)} 누가 볼 수 있나요?</span><div class="vis-pick" id="cVis">${visPickHTML(st.vis)}</div></div>
    <p class="err" id="cErr"></p>
    <div class="modal-foot"><div class="sub" id="cStat"></div><button type="button" class="btn ghost" id="cNo">취소</button><button type="button" class="btn" id="cGo">${ic('send', 16)} 올리기</button></div>
  </div>`, { wide: true, onClose: () => { if (!st.busy && !st.keep) release(); st.keep = false; } });
  const again = () => { st.body = $('#cBody', body).value; st.keep = true; openComposer(st.kind, st); };
  const err = m => { $('#cErr', body).textContent = m || ''; };
  $$('[data-ck]', body).forEach(b => b.addEventListener('click', () => { if (st.kind !== b.dataset.ck) { st.kind = b.dataset.ck; again(); } }));
  $('#cBody', body).addEventListener('input', e => { $('#cCnt', body).textContent = `${e.target.value.length} / 2200`; });
  $$('[data-vis]', body).forEach(b => b.addEventListener('click', () => { st.vis = b.dataset.vis; $('#cVis', body).innerHTML = visPickHTML(st.vis); again(); }));
  $$('[data-cx]', body).forEach(b => b.addEventListener('click', () => { const [x] = st.photos.splice(+b.dataset.cx, 1); URL.revokeObjectURL(x.url); again(); }));
  $$('[data-cl]', body).forEach(b => b.addEventListener('click', () => { const i = +b.dataset.cl; [st.photos[i - 1], st.photos[i]] = [st.photos[i], st.photos[i - 1]]; again(); }));
  $('#cAdd', body)?.addEventListener('click', async () => {
    const files = await pickFiles('image/png,image/jpeg,image/webp,image/*', true);
    if (!files.length) return;
    const room = POST_PHOTOS - st.photos.length;
    if (files.length > room) toast(`사진은 ${POST_PHOTOS}장까지예요. 앞의 ${room}장만 넣었어요`, 'info');
    err('사진을 준비하는 중…');
    for (const f of files.slice(0, room)) {
      try { const r = await shrinkPhoto(f, 1600); st.photos.push({ ...r, url: URL.createObjectURL(r.blob) }); }
      catch (ex) { toast(esc(`${f.name}: ${errText(ex)}`), 'alert'); }
    }
    again();
  });
  $('#cVid', body)?.addEventListener('click', async () => {
    const [f] = await pickFiles('video/mp4,video/webm,video/quicktime', false);
    if (!f) return;
    err('영상을 확인하는 중…');
    try {
      const v = await readVideo(f);
      if (st.video) { URL.revokeObjectURL(st.video.url); if (st.video.posterUrl) URL.revokeObjectURL(st.video.posterUrl); }
      st.video = v; again();
    } catch (ex) { err(errText(ex)); }
  });
  $('#cNo', body).addEventListener('click', closeModal);
  $('#cGo', body).addEventListener('click', async () => {
    const text = $('#cBody', body).value.trim();
    if (st.kind === 'short' && !st.video) return err('숏폼 영상을 골라 주세요');
    if (st.kind === 'post' && !st.photos.length && !text) return err('사진을 넣거나 글을 적어 주세요');
    const go = $('#cGo', body); go.disabled = true; st.busy = true; err('');
    const up = [], stat = m => { $('#cStat', body).textContent = m; };
    try {
      let media = [], poster = null, duration = null;
      if (st.kind === 'post') {
        for (const [i, x] of st.photos.entries()) { stat(`사진 올리는 중 ${i + 1} / ${st.photos.length}`); const p = await api.uploadPostFile(x.blob, imgExt(x.blob)); up.push(p); media.push(p); }
      } else {
        stat('영상 올리는 중… 잠시만 기다려 주세요');
        const p = await api.uploadPostFile(st.video.file, SHORT_TYPES[st.video.file.type]); up.push(p); media = [p];
        if (st.video.poster) { poster = await api.uploadPostFile(st.video.poster, imgExt(st.video.poster)); up.push(poster); }
        duration = Math.min(SHORT_SEC + .5, Math.round(st.video.dur * 10) / 10);
      }
      stat('거의 다 됐어요…');
      const id = await api.createPost({ kind: st.kind, body: text, media, poster, duration, visibility: st.vis });
      st.busy = false; closeModal();
      toast(st.kind === 'short' ? '숏폼을 올렸어요!' : '게시물을 올렸어요!', st.kind === 'short' ? 'shorts' : 'image');
      burst(['sparkle', 'heart', 'dot'], innerWidth / 2, innerHeight / 3, 16, 160);
      S.feed.mode = st.kind === 'short' ? 'shorts' : S.feed.mode === 'shorts' ? 'all' : S.feed.mode;
      S.feed.loaded = false; S.counts?.delete(S.me.id);
      if (S.tab === 'feed') renderFeed(); else setTab('feed');
      void id;
    } catch (ex) {
      st.busy = false; go.disabled = false; stat('');
      api.removePostFiles(up).catch(() => {});
      err('올리지 못했어요: ' + (/size|exceed|too large/i.test(ex.message || '') ? `파일이 너무 커요 (${SHORT_MB}MB까지)` : sendErr(ex)));
    }
  });
}

/* ---------- 글 보기 · 댓글 ---------- */
let pv = null; // 지금 열린 글: { p, comments, reply }
async function openPost(id, { focus = false } = {}) {
  let p = S.postMap.get(id);
  if (!p) { try { p = await api.post(id); } catch { p = null; } }
  if (!p) return toast('볼 수 없는 게시물이에요. 지워졌거나 공개 범위 밖이에요', 'lock');
  S.postMap.set(p.id, p);
  const cur = pv = { p, comments: [], reply: null };
  const body = openModal(`<div class="post-view" id="postView">${postHTML(p)}
    <div class="cmts" id="cmts"><div class="feed-loading"><i></i><i></i><i></i></div></div>
    <form class="cmt-form" id="cmtForm">
      <div class="cmt-reply" id="cmtReply" hidden></div>
      <div class="cmt-row">${avatar(S.profile)}<input class="input" id="cmtIn" maxlength="500" placeholder="댓글 달기…" autocomplete="off" aria-label="댓글"><button class="btn sm" id="cmtGo" aria-label="댓글 보내기">${ic('send', 15)}</button></div>
    </form></div>`, { wide: true, onClose: () => { if (pv === cur) pv = null; $$('#postView video').forEach(v => v.pause()); } });
  const view = $('#postView', body);
  bindPosts(view); setupPosts(view);
  view.addEventListener('click', e => {
    const b = e.target.closest('[data-cm]'); if (!b) return;
    const c = pv?.comments.find(x => x.id === b.dataset.id); if (!c) return;
    if (b.dataset.cm === 'reply') { pv.reply = c.parent_id ? pv.comments.find(x => x.id === c.parent_id) || c : c; drawReplyTo(); $('#cmtIn').focus(); }
    else if (b.dataset.cm === 'del') deleteComment(c);
    else if (b.dataset.cm === 'who') openProfileCard(c.author);
  });
  $('#cmtForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    const inp = $('#cmtIn', body), text = inp.value.trim();
    if (!text || !pv) return;
    if (!isActive()) return toast(notActiveMsg('댓글을 쓸'), 'moon');
    $('#cmtGo', body).disabled = true;
    try {
      const c = await api.comment(pv.p.id, text, pv.reply?.id || null);
      pv.comments.push(c); pv.p.comments = (pv.p.comments || 0) + 1; syncPost(pv.p);
      inp.value = ''; pv.reply = null; drawReplyTo(); drawComments(c.id);
    } catch (ex) { toast(esc(sendErr(ex)), 'alert'); }
    finally { $('#cmtGo', body).disabled = false; }
  });
  if (focus && matchMedia('(pointer: fine)').matches) $('#cmtIn', body).focus();
  try {
    const list = await api.comments(p.id);
    if (pv?.p.id !== p.id) return;
    pv.comments = list.filter(c => !isBlocked(c.author));
    if (pv.p.comments !== pv.comments.length) { pv.p.comments = pv.comments.length; syncPost(pv.p); }
    drawComments(null, focus);
  } catch { $('#cmts').innerHTML = '<p class="empty">댓글을 불러오지 못했어요</p>'; }
}
function drawReplyTo() {
  const box = $('#cmtReply'); if (!box || !pv) return;
  box.hidden = !pv.reply;
  if (pv.reply) {
    box.innerHTML = `${ic('reply', 13)} <b>${esc(person(pv.reply.author).display_name)}</b>님에게 답글 쓰는 중 <button type="button" class="link-btn" id="cmtNoReply">취소</button>`;
    $('#cmtNoReply', box).addEventListener('click', () => { pv.reply = null; drawReplyTo(); });
  }
}
function drawComments(flash = null, scroll = false) {
  const box = $('#cmts'); if (!box || !pv) return;
  const { p, comments } = pv, top = comments.filter(c => !c.parent_id), kids = id => comments.filter(c => c.parent_id === id);
  const canDel = c => c.author === S.me.id || p.author === S.me.id || S.admin;
  const one = (c, reply) => { const a = person(c.author); return `<div class="cmt ${reply ? 'reply' : ''} ${flash === c.id ? 'flash' : ''}" data-cid="${esc(c.id)}">
      <button type="button" class="cmt-av" data-cm="who" data-id="${esc(c.id)}" aria-label="${esc(a.display_name)}님 프로필">${avatar(a)}</button>
      <div class="cmt-main"><p><button type="button" class="cmt-name" data-cm="who" data-id="${esc(c.id)}">${esc(a.display_name)}</button>${c.author === p.author ? '<span class="cmt-op">작성자</span>' : ''} ${richText(c.body)}</p>
        <small>${ago(c.created_at)} · <button type="button" class="link-btn" data-cm="reply" data-id="${esc(c.id)}">답글 달기</button>${canDel(c) ? ` · <button type="button" class="link-btn del" data-cm="del" data-id="${esc(c.id)}">삭제</button>` : ''}</small></div></div>`; };
  box.innerHTML = top.length ? `<h3 class="cmt-h">${ic('chat', 15)} 댓글 ${comments.length}</h3>` + top.map(c => one(c, false) + kids(c.id).map(k => one(k, true)).join('')).join('')
    : `<p class="cmt-empty">${ic('chat', 26)}<br>아직 댓글이 없어요. 첫 댓글을 남겨 보세요</p>`;
  if (flash) $(`[data-cid="${CSS.escape(flash)}"]`, box)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  else if (scroll) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
async function deleteComment(c) {
  const n = c.author === S.me.id ? '내 댓글' : `${person(c.author).display_name}님의 댓글`;
  if (!(await ask({ title: `${n}을 지울까요?`, text: c.parent_id ? '' : '이 댓글에 달린 답글도 함께 지워져요.', icon: 'trash', ok: '삭제', danger: true }))) return;
  try {
    await api.deleteComment(c.id);
    if (!pv) return;
    const gone = new Set([c.id, ...pv.comments.filter(x => x.parent_id === c.id).map(x => x.id)]);
    pv.comments = pv.comments.filter(x => !gone.has(x.id)); pv.p.comments = Math.max(0, (pv.p.comments || 0) - gone.size);
    syncPost(pv.p); drawComments(); toast('댓글을 지웠어요', 'trash');
  } catch (ex) { toast(esc(errText(ex)), 'alert'); }
}
async function openLikers(p) {
  const body = openModal(`<h2>${ic('heart', 22, '#f0739a')} 좋아요</h2><div class="fl-list" id="lkList"><div class="feed-loading"><i></i><i></i><i></i></div></div>`);
  const box = $('#lkList', body);
  try {
    const rows = (await api.likers(p.id)).filter(r => !isBlocked(r.user_id));
    if (!box.isConnected) return; // 그사이 창이 바뀌었다
    box.innerHTML = rows.length ? rows.map(r => { const u = person(r.user_id); return `<div class="fl-row">${avatar(u)}<span class="fl-name"><b>${esc(r.user_id === S.me.id ? u.display_name + ' (나)' : u.display_name)}</b>${lockMark(r.user_id)}<small>${esc(u.bio || '')}</small></span>${r.user_id === S.me.id ? '' : followBtn(r.user_id)}</div>`; }).join('')
      : '<p class="empty">아직 좋아요가 없어요</p>';
    bindFollowBtns(box);
  } catch { if (box.isConnected) box.innerHTML = '<p class="empty">불러오지 못했어요</p>'; }
}
async function openTag(tag) {
  tag = String(tag).toLowerCase();
  const body = openModal(`<h2 class="tag-h">#${esc(tag)}</h2><p class="sub" id="tgSub">게시물을 찾는 중…</p><div id="tgGrid"></div>`, { wide: true });
  const sub = $('#tgSub', body);
  try {
    const list = await api.feed({ mode: 'tag', tag, limit: 60 });
    list.forEach(p => S.postMap.set(p.id, p));
    if (!sub.isConnected) return; // 그사이 창이 바뀌었다
    sub.textContent = list.length ? `내가 볼 수 있는 게시물 ${list.length}개${list.length === 60 ? '+' : ''}` : '아직 이 해시태그로 올린 게시물이 없어요';
    $('#tgGrid', body).innerHTML = gridHTML(list); bindGrid($('#tgGrid', body), list, () => openTag(tag)); fillMedia(body);
  } catch { if (sub.isConnected) sub.textContent = '불러오지 못했어요'; }
}
function gridHTML(list) {
  if (!list.length) return '';
  return `<div class="pgrid">${list.map(p => {
    const src = p.kind === 'short' ? p.poster : p.media[0];
    return `<button type="button" class="pg-tile ${p.kind === 'short' ? 'short' : 'post'}" data-open="${esc(p.id)}" aria-label="${esc(person(p.author).display_name)}님의 ${p.kind === 'short' ? '숏폼' : '게시물'}">
      ${src ? `<img data-src="${esc(src)}" alt="" loading="lazy" decoding="async">` : p.kind === 'short' ? `<video data-src="${esc(p.media[0])}" muted playsinline preload="metadata"></video>` : `<span class="pg-text">${esc(p.body.slice(0, 80))}</span>`}
      ${p.kind === 'short' ? `<span class="pg-badge">${ic('play', 13, '#fff')}${p.duration ? fmtDur(p.duration) : ''}</span>` : p.media.length > 1 ? `<span class="pg-badge">${ic('layers', 13, '#fff')}</span>` : ''}
      ${p.visibility !== 'all' ? `<span class="pg-vis">${ic(VIS[p.visibility][1], 11, '#fff')}</span>` : ''}
      <span class="pg-hover">${ic('heart', 14, '#fff')} ${p.likes || 0} &nbsp; ${ic('chat', 14, '#fff')} ${p.comments || 0}</span></button>`;
  }).join('')}</div>`;
}
function bindGrid(root, list, back = null) {
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-open]'); if (!t) return;
    const p = S.postMap.get(t.dataset.open); if (!p) return;
    const all = Array.isArray(list) ? list : list.filter(() => true);
    if (p.kind === 'short') {
      const s = all.filter(x => x.kind === 'short');
      // 창은 화면 맨 위 층이라 숏폼 보기가 그 뒤에 가려진다: 창을 닫고 열고, 숏폼을 닫으면 back 으로 창을 다시 연다
      const inModal = modal.open && !!root.closest('#modal');
      if (inModal) closeModal();
      openShorts(s, Math.max(0, s.indexOf(p)), inModal ? back : null);
    } else openPost(p.id);
  });
}

/* ---------- 숏폼 전체 화면 ---------- */
let shortsMuted = false;
let shortsBack = null; // 숏폼을 닫으면 다시 열 창 (프로필·해시태그 창에서 열었을 때)
function openShorts(list, start = 0, back = null) {
  if (!list.length) return;
  list.forEach(p => S.postMap.set(p.id, p));
  closeShorts();
  shortsBack = back;
  const wrap = document.createElement('div');
  wrap.className = 'shorts-view'; wrap.id = 'shortsView'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-label', '숏폼');
  wrap.innerHTML = `<button type="button" class="sv-close" id="svClose" aria-label="닫기">${ic('x', 22, '#fff')}</button>
    <button type="button" class="sv-mute" id="svMute" aria-label="소리 켜기 · 끄기">${ic(shortsMuted ? 'mute' : 'volume', 20, '#fff')}</button>
    <div class="sv-track">${list.map(p => { const a = person(p.author); return `<section class="sv-item" data-post="${esc(p.id)}">
      <video class="sv-video" data-src="${esc(p.media[0])}" ${p.poster ? `data-poster="${esc(p.poster)}"` : ''} playsinline loop preload="metadata"></video>
      <button type="button" class="sv-tap" data-sv="tap" aria-label="재생 · 멈춤"></button><span class="sv-paused">${ic('play', 46, '#fff')}</span>
      <div class="sv-side">
        <button type="button" class="sv-btn sv-like ${p.liked ? 'on' : ''}" data-sv="like">${ic('heart', 28, '#fff')}<small>${p.likes || '좋아요'}</small></button>
        <button type="button" class="sv-btn sv-cmt" data-sv="cmt">${ic('chat', 27, '#fff')}<small>${p.comments || '댓글'}</small></button>
        <button type="button" class="sv-btn sv-save ${p.saved ? 'on' : ''}" data-sv="save">${ic('bookmark', 26, '#fff')}<small>저장</small></button>
        <button type="button" class="sv-btn" data-sv="share">${ic('send', 25, '#fff')}<small>공유</small></button>
        <button type="button" class="sv-btn" data-sv="more">${ic('more', 25, '#fff')}</button></div>
      <div class="sv-info"><div class="sv-who"><button type="button" class="sv-author" data-sv="author">${avatar(a)}<b>${esc(a.display_name)}</b></button>${p.author === S.me.id ? '' : followBtn(p.author, 'sm sv-follow')}</div>
        ${p.body ? `<div class="sv-body">${richText(p.body)}</div>` : ''}<small class="sv-time">${ago(p.created_at)} · ${ic(VIS[p.visibility][1], 11, '#fff')} ${VIS[p.visibility][0]}</small></div>
      <div class="sv-bar"><i></i></div></section>`; }).join('')}</div>`;
  document.body.appendChild(wrap); lockScroll(); snowFx.wake();
  const track = $('.sv-track', wrap);
  const obs = new IntersectionObserver(es => es.forEach(e => {
    const v = $('video', e.target);
    if (e.isIntersecting && e.intersectionRatio > .6) { v.muted = shortsMuted; v.dataset.vis = '1'; if (v.src) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); }
    else { v.dataset.vis = ''; v.pause(); }
  }), { root: track, threshold: [0, .6, 1] });
  $$('.sv-item', wrap).forEach(s => {
    obs.observe(s);
    const v = $('video', s), bar = $('.sv-bar i', s);
    v.addEventListener('timeupdate', () => { bar.style.width = (v.duration ? v.currentTime / v.duration * 100 : 0) + '%'; });
    v.addEventListener('play', () => s.classList.remove('paused'));
    v.addEventListener('pause', () => s.classList.add('paused'));
  });
  wrap._obs = obs;
  wrap._near = new IntersectionObserver(es => es.forEach(e => loadVid(e.target, e.isIntersecting)), { root: track, rootMargin: '100% 0px' });
  fillMedia(wrap).then(() => $$('.sv-item video', wrap).forEach(v => { if (v.dataset.vis && v.src) { v.muted = shortsMuted; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); } }));
  requestAnimationFrame(() => { track.scrollTop = track.clientHeight * start; });
  bindFollowBtns(wrap);
  wrap.addEventListener('click', e => {
    const tag = e.target.closest('[data-tag]'); if (tag) { closeShorts(); return openTag(tag.dataset.tag); }
    const b = e.target.closest('[data-sv]'), s = e.target.closest('.sv-item'); if (!b || !s) return;
    const p = S.postMap.get(s.dataset.post), v = $('video', s), a = b.dataset.sv;
    if (a === 'tap') { if (v.paused) v.play().catch(() => {}); else v.pause(); }
    else if (a === 'like') toggleLike(p, b);
    else if (a === 'save') toggleSave(p);
    else if (a === 'cmt') { v.pause(); openPost(p.id, { focus: true }); }
    else if (a === 'share') sharePost(p);
    else if (a === 'more') postMenu(p);
    else if (a === 'author') { closeShorts(); openProfileCard(p.author); }
  });
  onDoubleTap(wrap, e => {
    const s = e.target.closest('.sv-item'); if (!s || e.target.closest('.sv-side, .sv-info')) return;
    const p = S.postMap.get(s.dataset.post); if (p && !p.liked) toggleLike(p, $('.sv-like', s));
    burst(['heart', 'heart', 'sparkle'], e.clientX, e.clientY, 12, 110);
  });
  $('#svClose', wrap).addEventListener('click', () => closeShorts(true));
  $('#svMute', wrap).addEventListener('click', () => {
    shortsMuted = !shortsMuted; $('#svMute', wrap).innerHTML = ic(shortsMuted ? 'mute' : 'volume', 20, '#fff');
    $$('.sv-item video', wrap).forEach(v => { v.muted = shortsMuted; });
  });
  wrap._key = e => {
    if (modal.open) return;
    if (e.key === 'Escape') closeShorts(true);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); track.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * track.clientHeight, behavior: 'smooth' }); }
  };
  addEventListener('keydown', wrap._key);
  $('#svClose', wrap).focus();
}
// goBack: 사용자가 닫았을 때(닫기·뒤로·Esc) 숏폼을 열었던 창으로 돌아간다
function closeShorts(goBack = false) {
  const w = $('#shortsView'); if (!w) return;
  const back = shortsBack; shortsBack = null;
  w._obs?.disconnect(); w._near?.disconnect(); removeEventListener('keydown', w._key);
  $$('video', w).forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); });
  w.remove(); if (!modal.open) unlockScroll();
  snowFx.wake();
  if (goBack && back && !modal.open) back();
}

/* ---------- 알림함 ---------- */
const NOTIF = {
  follow: ['userPlus', '님이 나를 팔로우하기 시작했어요'], follow_request: ['lock', '님이 팔로우를 요청했어요'], follow_accept: ['userCheck', '님이 팔로우 요청을 수락했어요'],
  like: ['heart', '님이 내 게시물을 좋아해요'], comment: ['chat', '님이 내 게시물에 댓글을 남겼어요'], reply: ['reply', '님이 내 댓글에 답글을 남겼어요'],
  crush: ['heart', '님과 서로 좋아하고 있었어요!'],
  event: ['calendar', ''],
};
const unreadNotifs = () => S.notifs.filter(n => !n.read_at && n.kind !== 'follow_request' && !isBlocked(n.actor)).length;
// 일정 알림 글자: '서윤이랑 영화' · 12월 10일(목) 오후 7:30 · 30분 뒤
function eventNotifText(n) {
  const e = n.event; if (!e) return { title: '일정 알림', sub: '지워진 일정이에요' };
  const [y, mo, d] = e.day.split('-').map(Number), [h, mi] = (e.at || '09:00').split(':').map(Number);
  const mins = Math.round((new Date(y, mo - 1, d, h, mi) - Date.now()) / 60000);
  const rel = !e.at ? dLabel(e.day) : mins > 1440 ? dLabel(e.day) : mins >= 60 ? `${Math.floor(mins / 60)}시간${mins % 60 ? ` ${mins % 60}분` : ''} 뒤` : mins > 0 ? `${mins}분 뒤` : mins > -5 ? '지금' : '';
  return { title: e.title, sub: `${fmtDay(e.day, e.at)}${rel ? ' · ' + rel : ''}` };
}
let nfOpen = null; // 알림함을 열었을 때 새 알림이던 것들
function openNotifs() {
  const cur = nfOpen = new Set(S.notifs.filter(n => !n.read_at).map(n => n.id));
  openModal(`<div class="notif-wrap"><h2>${ic('bell', 22)} 알림</h2><div id="nfBody"></div></div>`, { onClose: () => { if (nfOpen === cur) nfOpen = null; } });
  drawNotifs();
  if (nfOpen.size) {
    const now = new Date().toISOString();
    S.notifs.forEach(n => { n.read_at ||= now; }); renderBadges();
    api.readNotifications().catch(() => {});
  }
  api.notifications().then(n => { S.notifs = n; drawNotifs(); renderBadges(); }).catch(() => {});
}
function notifRow(n) {
  if (n.kind === 'event') {
    const x = eventNotifText(n), w = n.actor !== S.me.id ? person(n.actor) : null;
    return `<div class="nf-row ev ${nfOpen?.has(n.id) ? 'new' : ''}" data-nf="${esc(n.id)}">
      <span class="nf-av nf-cal">${ic('calendar', 20, '#fff')}</span>
      <button type="button" class="nf-txt" data-nev="${esc(n.event?.day || '')}"><span><b>일정 알림</b> ${esc(x.title)}${w ? ` <small class="nf-with">· ${esc(w.display_name)}님과</small>` : ''}</span><small>${esc(x.sub)}</small></button>
      <span class="nf-go">${ic('chevron', 15)}</span></div>`;
  }
  const a = person(n.actor), [icn, txt] = NOTIF[n.kind] || ['bell', ''];
  const action = n.kind === 'follow' || n.kind === 'follow_accept' ? followBtn(n.actor) : n.post_id ? `<span class="nf-go">${ic('chevron', 15)}</span>` : '';
  return `<div class="nf-row ${nfOpen?.has(n.id) ? 'new' : ''}" data-nf="${esc(n.id)}">
    <button type="button" class="nf-av" data-nu="${esc(n.actor)}" aria-label="${esc(a.display_name)}님 프로필">${avatar(a)}<span class="nf-ic k-${esc(n.kind)}">${ic(icn, 11, '#fff')}</span></button>
    <button type="button" class="nf-txt" ${n.post_id ? `data-np="${esc(n.post_id)}"` : n.kind === 'crush' ? 'data-ncr="1"' : `data-nu="${esc(n.actor)}"`}><span><b>${esc(a.display_name)}</b>${txt}${n.comment?.body ? `<q>${esc(n.comment.body.slice(0, 60))}</q>` : ''}</span><small>${ago(n.created_at)}</small></button>
    ${action}</div>`;
}
function drawNotifs() {
  const box = $('#nfBody'); if (!box) return;
  const reqs = incomingReqs(), list = S.notifs.filter(n => n.kind !== 'follow_request' && !isBlocked(n.actor) && (n.kind === 'event' || S.people.has(n.actor)));
  const fresh = list.filter(n => nfOpen?.has(n.id)), old = list.filter(n => !nfOpen?.has(n.id));
  const r = recs(5);
  box.innerHTML = `
    ${reqs.length ? `<h3 class="nf-h">${ic('lock', 15)} 팔로우 요청 <small>${reqs.length}</small></h3>${reqs.map(q => { const a = person(q.requester); return `<div class="nf-row req">
      <button type="button" class="nf-av" data-nu="${esc(q.requester)}">${avatar(a)}</button>
      <button type="button" class="nf-txt" data-nu="${esc(q.requester)}"><span><b>${esc(a.display_name)}</b>님이 팔로우를 요청했어요</span><small>${ago(q.created_at)}${followsMe(q.requester) ? '' : iFollow(q.requester) ? ' · 내가 팔로우하는 친구' : ''}</small></button>
      <button type="button" class="btn sm" data-acc="${esc(q.requester)}">수락</button><button type="button" class="btn ghost sm" data-dec="${esc(q.requester)}">삭제</button></div>`; }).join('')}` : ''}
    ${fresh.length ? `<h3 class="nf-h">새 알림</h3>${fresh.map(notifRow).join('')}` : ''}
    ${old.length ? `<h3 class="nf-h">${fresh.length ? '이전 알림' : '최근 알림'}</h3>${old.map(notifRow).join('')}` : ''}
    ${!reqs.length && !list.length ? `<p class="empty nf-empty">${ic('bell', 36)}<br>아직 알림이 없어요<br><small>누가 나를 팔로우하거나 내 게시물에 좋아요·댓글을 남기면 여기에 보여요</small></p>` : ''}
    ${r.length ? `<h3 class="nf-h">${ic('userPlus', 15)} 추천 친구</h3>${r.map(({ p, why }) => `<div class="nf-row"><button type="button" class="nf-av" data-nu="${esc(p.id)}">${avatar(p)}</button>
      <button type="button" class="nf-txt" data-nu="${esc(p.id)}"><span><b>${esc(p.display_name)}</b>${lockMark(p.id)}</span><small>${esc(why)}</small></button>${followBtn(p.id)}</div>`).join('')}` : ''}`;
  $$('[data-nu]', box).forEach(b => b.addEventListener('click', () => openProfileCard(b.dataset.nu)));
  $$('[data-np]', box).forEach(b => b.addEventListener('click', () => openPost(b.dataset.np, { focus: true })));
  $$('[data-ncr]', box).forEach(b => b.addEventListener('click', openCrushes));
  $$('[data-nev]', box).forEach(b => b.addEventListener('click', () => { closeModal(); showCalDay(b.dataset.nev); }));
  $$('[data-acc]', box).forEach(b => b.addEventListener('click', () => answerRequest(b.dataset.acc, true)));
  $$('[data-dec]', box).forEach(b => b.addEventListener('click', () => answerRequest(b.dataset.dec, false)));
  bindFollowBtns(box);
}
async function answerRequest(id, accept) {
  const n = person(id).display_name;
  try {
    if (accept) {
      await api.acceptRequest(id);
      if (!S.social.follows.some(f => f.follower === id && f.followee === S.me.id)) S.social.follows.push({ follower: id, followee: S.me.id, created_at: new Date().toISOString() });
      toast(`<b>${esc(n)}</b>님의 팔로우 요청을 수락했어요${iFollow(id) ? '' : '<br><small>눌러서 맞팔로우하기</small>'}`, 'userCheck', () => { if (!iFollow(id) && !iRequested(id)) toggleFollow(id); });
    } else { await api.declineRequest(id); toast('요청을 삭제했어요. 상대에게 알리지 않아요', 'check'); }
    S.reqs = S.reqs.filter(r => !(r.requester === id && r.target === S.me.id));
    S.notifs = S.notifs.filter(x => !(x.kind === 'follow_request' && x.actor === id));
    renderBadges(); drawNotifs(); refreshFriends();
  } catch (ex) { toast(esc(errText(ex)), 'alert'); reloadReqs(); }
}
function onNotification(n) {
  if (!n || isBlocked(n.actor) || S.notifs.some(x => x.id === n.id)) return;
  if (['follow', 'follow_request', 'follow_accept', 'like'].includes(n.kind)) S.notifs = S.notifs.filter(x => !(x.kind === n.kind && x.actor === n.actor && x.post_id === n.post_id));
  if (nfOpen) n.read_at = new Date().toISOString();
  S.notifs.unshift(n);
  if (!S.people.has(n.actor)) refreshPeople().catch(() => {});
  if (n.kind === 'follow_request' || n.kind === 'follow_accept') reloadReqs();
  if (n.kind === 'follow_accept') { reloadSocial(); refreshFeed(); }
  if (n.kind === 'event') return onEventReminder(n);
  if (n.kind === 'crush') {
    const c = crushOf(n.actor); if (c) c.mutual = true; refreshFriends();
    notify('Memory Garden', '서로 좋아하는 사람이 생겼어요!', { t: 'notifs' }, 'notif-crush');
    renderBadges(); drawNotifs(); return crushMatch(n.actor);
  }
  if (nfOpen) { nfOpen.add(n.id); api.readNotifications().catch(() => {}); }
  const name = person(n.actor).display_name, [icn, txt] = NOTIF[n.kind] || ['bell', ''];
  chime();
  const follow = n.kind === 'follow' && !iFollow(n.actor) && !iRequested(n.actor);
  toast(`<b>${esc(name)}</b>${txt}${follow ? '<br><small>눌러서 맞팔로우하기</small>' : n.kind === 'follow_request' ? '<br><small>눌러서 확인하기</small>' : ''}`, icn,
    () => follow ? toggleFollow(n.actor) : n.post_id ? openPost(n.post_id, { focus: true }) : openNotifs());
  notify(n.kind === 'follow' ? '새 팔로워' : 'Memory Garden', `${name}${txt}`, { t: 'notifs' }, 'notif-' + n.kind);
  renderBadges(); drawNotifs();
}

/* ================= 관리자 ================= */
// 신고 처리 · 회원 이용 정지/해제 · 법정대리인 동의 승인 · 조치 기록. 서버 함수가 관리자인지 다시 확인한다.
const ADMIN_STATUS = { active: ['이용 중', 'ok'], guardian_pending: ['동의 대기', 'wait'], suspended: ['정지', 'bad'] };
const REPORT_STATUS = [['open', '접수'], ['reviewing', '확인 중'], ['closed', '처리 완료']];
const ADMIN_ACTIONS = { grant_admin: '관리자 지정', revoke_admin: '관리자 해제', unblock: '차단 해제', unban: '재가입 허용', suspend: '이용 정지', restore: '정지 해제', approve_guardian: '법정대리인 동의 승인', delete_message: '메시지 삭제', delete_post: '게시물 삭제', report_open: '신고 다시 열기', report_reviewing: '신고 확인 중', report_closed: '신고 처리 완료' };
let adminState = { tab: 'reports', q: '', all: false, blockUser: null };
const stBadge = st => { const [t, c] = ADMIN_STATUS[st] || [st, '']; return `<span class="st-badge ${c}">${esc(t)}</span>`; };
async function openAdmin(tab = adminState.tab) {
  if (!S.admin) return;
  adminState.tab = tab;
  const body = openModal(`<h2>${ic('lock', 22, '#7b74d6')} 관리자</h2>
    <div class="admin-stats" id="adStats"></div>
    <div class="seg admin-tabs">${[['reports', '신고'], ['inquiries', '문의'], ['users', '회원'], ['blocks', '차단'], ['log', '기록']].map(([k, n]) => `<button type="button" data-atab="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${n}</button>`).join('')}</div>
    <div id="adBody"><p class="empty">불러오는 중…</p></div>`, { wide: true });
  $$('[data-atab]', body).forEach(b => b.addEventListener('click', () => { if (b.dataset.atab === 'blocks') adminState.blockUser = null; openAdmin(b.dataset.atab); }));
  api.adminStats().then(st => {
    const box = $('#adStats', body); if (!box) return;
    box.innerHTML = [['회원', st.members], ['오늘 접속', st.seen_today], ['동의 대기', st.pending], ['정지', st.suspended], ['열린 신고', st.reports_open], ['편지', st.letters], ['메시지', st.messages], ['단톡방', st.groups]]
      .map(([n, v]) => `<div><b>${Number(v) || 0}</b><small>${n}</small></div>`).join('');
  }).catch(ex => { $('#adBody', body).innerHTML = `<p class="err">${esc(errText(ex))}</p>`; });
  const out = $('#adBody', body);
  try {
    if (tab === 'reports') await drawAdminReports(out);
    else if (tab === 'inquiries') await drawAdminInquiries(out);
    else if (tab === 'users') await drawAdminUsers(out);
    else if (tab === 'blocks') await drawAdminBlocks(out);
    else await drawAdminLog(out);
  } catch (ex) { out.innerHTML = `<p class="err">불러오지 못했어요: ${esc(errText(ex))}</p>`; }
}
async function adminStatus(u, name, st) {
  const susp = st === 'suspended';
  const note = await ask({ title: susp ? `${name}님을 이용 정지할까요?` : `${name}님의 이용을 허락할까요?`, icon: susp ? 'ban' : 'check', ok: susp ? '정지' : '허락', danger: susp,
    text: susp ? '· 로그인해도 정원을 이용할 수 없어요 (탈퇴만 할 수 있어요)\n· 탈퇴 후 같은 Google 계정으로 다시 가입할 수 없어요\n· 언제든 다시 해제할 수 있어요\n메모(사유)를 남겨 주세요. 기록에만 남아요.' : '다시 로그인해서 편지·메시지를 주고받을 수 있어요.',
    input: { value: '', placeholder: susp ? '예) 스팸 반복 (신고 r1)' : '메모 (선택)' } });
  if (note === null) return false;
  try { await api.adminSetStatus(u, st, note.trim().slice(0, 300)); toast(susp ? `${esc(name)}님을 정지했어요` : `${esc(name)}님의 이용을 허락했어요`, susp ? 'ban' : 'check'); refreshPeople().catch(() => {}); return true; }
  catch (ex) { toast('바꾸지 못했어요: ' + esc(errText(ex)), 'alert'); return false; }
}
async function drawAdminReports(out) {
  const list = await api.adminReports(adminState.all);
  const reason = k => (REPORT_REASONS.find(r => r[0] === k) || [k, k])[1];
  const ev = e => {
    const what = e.body ? esc(e.body) : e.image ? '<i>사진</i>' : e.file ? `<i>파일: ${esc(String(e.file).split('/').pop())}</i>` : '';
    return `<li class="${e.deleted ? 'gone' : ''}"><b>${esc(e.from ? person(e.from).display_name : '?')}</b>${e.group ? ' <small>(단톡방)</small>' : ''}<span>${what}</span><time>${e.at ? esc(ago(e.at)) : ''}</time>
      ${e.id && !e.deleted ? `<button type="button" class="mini" data-delmsg="${esc(e.id)}" title="이 메시지 지우기" aria-label="이 메시지 지우기">${ic('trash', 14, '#d6456e')}</button>` : e.deleted ? '<small>지움</small>' : ''}</li>`;
  };
  out.innerHTML = `<label class="check admin-all"><input type="checkbox" id="adAll" ${adminState.all ? 'checked' : ''}> 처리 완료된 신고도 보기</label>
    ${list.length ? `<ul class="admin-list">${list.map(r => `<li class="rep-item ${esc(r.status)}">
      <div class="ri-head"><b>${esc(reason(r.reason))}</b><span class="st-badge ${r.status === 'closed' ? 'ok' : r.status === 'reviewing' ? 'wait' : 'bad'}">${(REPORT_STATUS.find(x => x[0] === r.status) || ['', r.status])[1]}</span><time>${esc(ago(r.created_at))}</time></div>
      <p class="ri-who">${esc(r.reporter_name || '탈퇴한 회원')} → <b>${esc(r.target_name || '탈퇴한 회원')}</b> ${r.target_status ? stBadge(r.target_status) : ''}</p>
      ${r.detail ? `<p class="ri-detail">${esc(r.detail)}</p>` : ''}
      <details><summary>대화 사본 ${(r.evidence || []).length}개</summary><ul class="ev-list">${(r.evidence || []).map(ev).join('') || '<li>없음</li>'}</ul></details>
      <div class="ri-acts">
        <div class="seg">${REPORT_STATUS.map(([k, n]) => `<button type="button" data-rst="${k}" data-rid="${esc(r.id)}" class="${r.status === k ? 'on' : ''}">${n}</button>`).join('')}</div>
        ${r.target_name ? (r.target_status === 'suspended' ? `<button type="button" class="btn ghost sm" data-ust="active" data-uid="${esc(r.target_id)}" data-uname="${esc(r.target_name)}">정지 해제</button>`
          : `<button type="button" class="btn ghost sm danger" data-ust="suspended" data-uid="${esc(r.target_id)}" data-uname="${esc(r.target_name)}">${ic('ban', 14)} 이용 정지</button>`) : ''}
      </div></li>`).join('')}</ul>` : `<p class="empty">${adminState.all ? '신고가 없어요' : '처리할 신고가 없어요'}</p>`}`;
  $('#adAll', out).addEventListener('change', e => { adminState.all = e.target.checked; drawAdminReports(out); });
  $$('[data-rst]', out).forEach(b => b.addEventListener('click', async () => {
    try { await api.adminReportSet(b.dataset.rid, b.dataset.rst); drawAdminReports(out); } catch (ex) { toast(esc(errText(ex)), 'alert'); }
  }));
  $$('[data-ust]', out).forEach(b => b.addEventListener('click', async () => { if (await adminStatus(b.dataset.uid, b.dataset.uname, b.dataset.ust)) drawAdminReports(out); }));
  $$('[data-delmsg]', out).forEach(b => b.addEventListener('click', async () => {
    if (!(await ask({ title: '이 메시지를 지울까요?', text: '대화한 사람들 화면에서도 사라져요. 신고의 대화 사본은 남아요.', icon: 'trash', ok: '지우기', danger: true }))) return;
    try { await api.adminDeleteMessage(b.dataset.delmsg); b.closest('li').classList.add('gone'); b.outerHTML = '<small>지움</small>'; toast('메시지를 지웠어요', 'trash'); }
    catch (ex) { toast(esc(errText(ex)), 'alert'); }
  }));
}
async function drawAdminInquiries(out) {
  const list = await api.adminInquiries(adminState.all);
  if (!out.isConnected) return;
  out.innerHTML = `<label class="check admin-all"><input type="checkbox" id="adAll" ${adminState.all ? 'checked' : ''}> 답변 완료된 문의도 보기</label>
    ${list.length ? `<ul class="admin-list">${list.map(q => { const [st, c] = INQ_STATUS[q.status] || [q.status, '']; const m = q.meta || {}; return `<li class="rep-item ${esc(q.status)}">
      <div class="ri-head"><b>${esc(kindName(q.kind))}</b><span class="st-badge ${c}">${esc(st)}</span><time>${esc(ago(q.created_at))}</time></div>
      <p class="ri-who"><b>${esc(q.user_name || '탈퇴한 회원')}</b> ${q.user_status ? stBadge(q.user_status) : ''}${q.user_id ? ` <button type="button" class="link-btn uid" data-copy="${esc(q.user_id)}" title="ID 복사">${esc(q.user_id)}</button>` : ''}</p>
      <p class="ri-detail">${esc(q.body)}</p>
      ${m.app || m.screen || m.browser ? `<details><summary>앱 정보</summary><p class="ct-meta">${esc([m.app, m.screen, m.browser].filter(Boolean).join(' · '))}</p></details>` : ''}
      <textarea class="textarea ct-ans" data-ans="${esc(q.id)}" maxlength="1000" rows="2" placeholder="답변 (회원의 문의하기 → 내 문의에 보여요)">${esc(q.answer || '')}</textarea>
      <div class="ri-acts"><div class="seg">${REPORT_STATUS.map(([k]) => `<button type="button" data-qst="${k}" data-qid="${esc(q.id)}" class="${q.status === k ? 'on' : ''}">${INQ_STATUS[k][0]}</button>`).join('')}</div></div>
    </li>`; }).join('')}</ul>` : `<p class="empty">${adminState.all ? '문의가 없어요' : '답할 문의가 없어요'}</p>`}`;
  $('#adAll', out).addEventListener('change', e => { adminState.all = e.target.checked; drawAdminInquiries(out); });
  $$('[data-copy]', out).forEach(b => b.addEventListener('click', () => copyText(b.dataset.copy, 'ID를 복사했어요')));
  $$('[data-qst]', out).forEach(b => b.addEventListener('click', async () => {
    const ans = $(`[data-ans="${CSS.escape(b.dataset.qid)}"]`, out)?.value || '';
    try { await api.adminInquirySet(b.dataset.qid, b.dataset.qst, ans); toast(b.dataset.qst === 'closed' ? '답변 완료로 바꿨어요' : '상태를 바꿨어요', 'check'); drawAdminInquiries(out); }
    catch (ex) { toast(esc(errText(ex)), 'alert'); }
  }));
}
async function drawAdminUsers(out) {
  out.innerHTML = `<input class="input" id="adQ" type="search" placeholder="이름 또는 ID(UUID)로 찾기" value="${esc(adminState.q)}" style="margin-bottom:10px"><div id="adUsers"><p class="empty">불러오는 중…</p></div>`;
  const draw = async () => {
    const box = $('#adUsers', out); if (!box) return;
    const list = await api.adminUsers(adminState.q);
    box.innerHTML = list.length ? `<ul class="admin-list">${list.map(u => `<li class="user-item">
      ${avatar({ id: u.id, display_name: u.display_name, avatar_url: u.avatar_url })}
      <div class="ui-main"><b>${esc(u.display_name)}${u.is_admin ? ` <span class="st-badge admin">관리자</span>` : ''}${u.id === S.me.id ? ' <small>(나)</small>' : ''}</b> ${stBadge(u.status)}
        <small>가입 ${esc(new Date(u.created_at).toLocaleDateString('ko-KR'))} · 최근 접속 ${u.last_seen_at ? esc(ago(u.last_seen_at)) : '없음'}${u.reported ? ` · <b class="rep-n">신고 ${u.reported}건</b>` : ''}${u.blocks ? ` · <button type="button" class="link-btn underline" data-ublocks="${esc(u.id)}" data-uname="${esc(u.display_name)}">차단 ${u.blocks}건</button>` : ''}</small>
        ${u.status === 'guardian_pending' ? `<small class="guard">법정대리인: ${esc(u.guardian_name || '-')} · ${esc(u.guardian_contact || '-')}${u.guardian_requested_at ? ` · 요청 ${esc(ago(u.guardian_requested_at))}` : ''}</small>` : ''}
        <button type="button" class="link-btn uid" data-copy="${esc(u.id)}" title="ID 복사">${esc(u.id)}</button>
        ${u.id === S.me.id ? '' : u.is_admin ? `<button type="button" class="link-btn underline adm-x" data-revoke="${esc(u.id)}" data-uname="${esc(u.display_name)}">관리자 해제</button>`
          : u.status === 'active' ? `<button type="button" class="link-btn underline adm-x" data-grant="${esc(u.id)}" data-uname="${esc(u.display_name)}">관리자로 정하기</button>` : ''}</div>
      ${u.is_admin || u.id === S.me.id ? '' : u.status === 'active' ? `<button type="button" class="btn ghost sm danger" data-ust="suspended" data-uid="${esc(u.id)}" data-uname="${esc(u.display_name)}">정지</button>`
        : `<button type="button" class="btn sm" data-ust="active" data-uid="${esc(u.id)}" data-uname="${esc(u.display_name)}">${u.status === 'guardian_pending' ? '승인' : '해제'}</button>`}
    </li>`).join('')}</ul>` : '<p class="empty">찾는 회원이 없어요</p>';
    $$('[data-copy]', box).forEach(b => b.addEventListener('click', () => copyText(b.dataset.copy, 'ID를 복사했어요')));
    $$('[data-grant]', box).forEach(b => b.addEventListener('click', async () => {
      if (!(await ask({ title: `${b.dataset.uname}님을 관리자로 정할까요?`, icon: 'lock', ok: '관리자로 정하기',
        text: '· 신고 처리, 이용 정지, 차단 해제, 관리자 지정을 할 수 있게 돼요\n· 그 사람을 차단해 둔 기록은 풀리고, 앞으로 아무도 차단할 수 없어요\n· 다음에 들어오면 관리자가 되었다고 알려 줘요' }))) return;
      try { await api.adminGrant(b.dataset.grant); S.admins = new Set(await api.adminIds()); toast(`${esc(b.dataset.uname)}님을 관리자로 정했어요`, 'lock'); draw(); }
      catch (ex) { toast(esc(errText(ex)), 'alert'); }
    }));
    $$('[data-revoke]', box).forEach(b => b.addEventListener('click', async () => {
      if (!(await ask({ title: `${b.dataset.uname}님의 관리자 권한을 해제할까요?`, icon: 'lock', ok: '해제', danger: true, text: '관리자 메뉴를 더는 쓸 수 없게 돼요. 기록에 남아요.' }))) return;
      try { await api.adminRevoke(b.dataset.revoke); S.admins = new Set(await api.adminIds()); toast('관리자 권한을 해제했어요', 'check'); draw(); }
      catch (ex) { toast(esc(errText(ex)), 'alert'); }
    }));
    $$('[data-ublocks]', box).forEach(b => b.addEventListener('click', () => { adminState.blockUser = { id: b.dataset.ublocks, name: b.dataset.uname }; openAdmin('blocks'); }));
    $$('[data-ust]', box).forEach(b => b.addEventListener('click', async () => { if (await adminStatus(b.dataset.uid, b.dataset.uname, b.dataset.ust)) draw(); }));
  };
  let t = null;
  $('#adQ', out).addEventListener('input', e => { adminState.q = e.target.value; clearTimeout(t); t = setTimeout(() => draw().catch(() => {}), 300); });
  await draw();
}
async function drawAdminBlocks(out) {
  const u = adminState.blockUser;
  const [list, banned] = await Promise.all([api.adminBlocks(u?.id), u ? [] : api.adminBanned().catch(() => [])]);
  out.innerHTML = `${u ? `<p class="admin-filter">${esc(u.name)}님과 관련된 차단 <button type="button" class="link-btn underline" id="adAllBlocks">전체 보기</button></p>` : '<p class="note">차단을 풀면 두 사람이 다시 서로 메시지·편지를 보낼 수 있어요. 차단할 때 지워진 팔로우·방명록은 돌아오지 않아요.</p>'}
    ${list.length ? `<ul class="admin-list blocks">${list.map(b => `<li><span><b>${esc(b.blocker_name)}</b>${b.blocker === S.me.id ? ' <small>(나)</small>' : ''} → <b>${esc(b.blocked_name)}</b>${b.blocked === S.me.id ? ' <small>(나)</small>' : ''}<small class="when">${esc(ago(b.created_at))} 차단</small></span>
      <button type="button" class="btn ghost sm" data-ub="${esc(b.blocker)}" data-ubd="${esc(b.blocked)}" data-n="${esc(b.blocker_name)} → ${esc(b.blocked_name)}">차단 풀기</button></li>`).join('')}</ul>` : '<p class="empty">차단이 없어요</p>'}
    ${banned.length ? `<h3 class="admin-sub">${ic('ban', 15)} 재가입이 막힌 계정 <small>(정지 후 탈퇴한 계정)</small></h3><ul class="admin-list">${banned.filter(x => !x.has_profile).map(x => `<li class="user-item"><div class="ui-main"><small>${esc(x.user_id || '-')}</small><small>${esc(ago(x.created_at))}부터</small></div><button type="button" class="btn ghost sm" data-unban="${esc(x.user_id)}">재가입 허용</button></li>`).join('') || '<li class="empty">없음</li>'}</ul>` : ''}`;
  $('#adAllBlocks', out)?.addEventListener('click', () => { adminState.blockUser = null; drawAdminBlocks(out); });
  $$('[data-ub]', out).forEach(b => b.addEventListener('click', async () => {
    if (!(await ask({ title: '차단을 풀까요?', text: `${b.dataset.n}\n차단한 사람에게 따로 알리지 않아요. 기록에는 남아요.`, icon: 'ban', ok: '풀기' }))) return;
    try {
      await api.adminUnblock(b.dataset.ub, b.dataset.ubd);
      // 내가 한 차단이면 내 화면에도 바로 반영
      if (b.dataset.ub === S.me.id) { S.blocked.delete(b.dataset.ubd); render(); renderSidebar(); }
      toast('차단을 풀었어요', 'check'); drawAdminBlocks(out);
    } catch (ex) { toast(esc(errText(ex)), 'alert'); }
  }));
  $$('[data-unban]', out).forEach(b => b.addEventListener('click', async () => {
    if (!(await ask({ title: '다시 가입할 수 있게 할까요?', text: '이 Google 계정으로 다시 가입할 수 있게 돼요.', icon: 'check', ok: '허용' }))) return;
    try { await api.adminUnban(b.dataset.unban); toast('재가입을 허용했어요', 'check'); drawAdminBlocks(out); } catch (ex) { toast(esc(errText(ex)), 'alert'); }
  }));
}
async function drawAdminLog(out) {
  const list = await api.adminLog();
  out.innerHTML = list.length ? `<ul class="admin-list log">${list.map(a => `<li><time>${esc(new Date(a.created_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</time>
    <span><b>${esc(ADMIN_ACTIONS[a.action] || a.action)}</b>${a.target_name ? ` · ${esc(a.target_name)}` : ''}${a.action === 'unblock' && a.note ? ` → ${esc(person(a.note).display_name)}` : a.note && a.action !== 'delete_message' ? `<small>${esc(a.note)}</small>` : ''}</span><small>${esc(a.admin_name || '')}</small></li>`).join('')}</ul>`
    : '<p class="empty">아직 기록이 없어요</p>';
}

/* ID(UUID)로 친구 찾기 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function copyText(t, done = '복사했어요') {
  const ok = () => toast(done, 'check');
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(t).then(ok, () => prompt('복사해 주세요', t));
  prompt('복사해 주세요', t);
}
async function findById(value = '') {
  const raw = await ask({ title: 'ID로 친구 찾기', icon: 'search', ok: '찾기', text: '친구의 프로필 → 내 ID 에서 복사한 값을 넣어 주세요.\n예) 6a0f1fa1-0178-4e89-ae05-b288763853de',
    input: { value, placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx' } });
  if (raw === null) return;
  const id = raw.trim().replace(/^[\s"'<]+|[\s"'>]+$/g, '').toLowerCase();
  if (!UUID_RE.test(id)) { toast('ID 모양이 아니에요. 8-4-4-4-12 자리의 영문·숫자예요', 'alert'); return findById(raw); }
  if (id === S.me.id) return openProfileCard(id);
  if (!S.people.has(id)) await refreshPeople().catch(() => {});
  const p = S.people.get(id);
  if (!p) return toast('정원에 없는 ID예요. 친구에게 초대 링크를 보내 보세요', 'info');
  if (isBlocked(id)) return toast('차단한 친구예요. 설정에서 차단을 풀 수 있어요', 'ban');
  openProfileCard(id);
}

/* 취향 카드: 좋아하는 노래 · 취미 · 취향 */
const TASTES = [
  ['food', '음식', 'gift', '떡볶이'], ['drink', '음료', 'drop', '핫초코'], ['season', '계절', 'snowflake', '겨울'], ['color', '색깔', 'palette', '라벤더'],
  ['place', '장소', 'pin', '바다'], ['movie', '영화·드라마', 'video', '러브레터'], ['book', '책', 'book', '어린 왕자'], ['mbti', 'MBTI', 'sparkle', 'INFP'],
];
const HOBBY_PRESETS = ['산책', '독서', '음악 감상', '노래', '악기', '그림', '사진', '영화', '드라마', '게임', '보드게임', '축구', '운동', '요리', '베이킹', '카페 투어', '여행', '뜨개질', '식물 키우기', '글쓰기', '공부', '잠'];
const HOBBY_MAX = 8;
const hobbiesOf = p => Array.isArray(p?.hobbies) ? p.hobbies : [];
const tastesOf = p => p?.tastes && typeof p.tastes === 'object' ? p.tastes : {};
function tasteSummary(p) {
  const n = Object.keys(tastesOf(p)).length, h = hobbiesOf(p);
  const parts = [p?.fav_song ? `♪ ${p.fav_song}` : '', h.length ? h.slice(0, 3).join(' · ') : '', n ? `취향 ${n}개` : ''].filter(Boolean);
  return parts.join(' / ');
}
const sameTxt = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase() && !!String(a || '').trim();
function tasteLine(p) {
  const h = hobbiesOf(p), mine = new Set(hobbiesOf(S.profile));
  if (!p.fav_song && !h.length && !Object.keys(tastesOf(p)).length) return '';
  return `<button type="button" class="taste-line" data-a="taste" data-id="${esc(p.id)}" aria-label="${esc(p.display_name)}님의 취향 카드 보기">
    ${p.fav_song ? `<span class="song">${ic('music', 13)}<span>${esc(p.fav_song)}</span></span>` : ''}
    ${h.length ? `<span class="hob">${h.slice(0, 3).map(x => `<i class="${mine.has(x) ? 'same' : ''}">${esc(x)}</i>`).join('')}${h.length > 3 ? `<i class="more">+${h.length - 3}</i>` : ''}</span>` : ''}</button>`;
}
function tasteHTML(p, me) {
  const h = hobbiesOf(p), t = tastesOf(p), myH = new Set(hobbiesOf(S.profile)), myT = tastesOf(S.profile);
  const commonH = me ? [] : h.filter(x => myH.has(x)), commonT = me ? [] : TASTES.filter(([k]) => sameTxt(t[k], myT[k]));
  const sameSong = !me && sameTxt(p.fav_song, S.profile.fav_song), shared = commonH.length + commonT.length + (sameSong ? 1 : 0);
  const empty = !p.fav_song && !h.length && !Object.keys(t).length;
  const yt = q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
  return `${!me && shared ? `<p class="pcard-match">${ic('heart', 14, '#f0739a')} 나와 취향이 <b>${shared}개</b> 겹쳐요</p>` : ''}
    ${p.fav_song ? `<div class="pcard-song${sameSong ? ' same' : ''}"><span class="ic-box">${ic('music', 20, '#fff')}</span><div><small>좋아하는 노래</small><b>${esc(p.fav_song)}</b></div>
      <a class="btn ghost sm" href="${esc(yt(p.fav_song))}" target="_blank" rel="noopener noreferrer">${ic('play', 14)} 들어 보기</a></div>` : ''}
    ${h.length ? `<h3>${ic('star', 16, '#f0b429')} 취미</h3><div class="chips hob-chips">${h.map(x => `<span class="chip ${myH.has(x) && !me ? 'same' : ''}">${esc(x)}${myH.has(x) && !me ? ' ' + ic('check', 12) : ''}</span>`).join('')}</div>` : ''}
    ${Object.keys(t).length ? `<h3>${ic('sparkle', 16, '#7b74d6')} 취향</h3><dl class="taste-grid">${TASTES.filter(([k]) => t[k]).map(([k, n, icn]) => `<div class="${!me && sameTxt(t[k], myT[k]) ? 'same' : ''}"><dt>${ic(icn, 14)} ${n}</dt><dd>${esc(t[k])}</dd></div>`).join('')}</dl>` : ''}
    ${empty ? `<p class="empty">${me ? '아직 취향 카드를 채우지 않았어요' : `${esc(p.display_name)}님은 아직 취향 카드를 채우지 않았어요`}</p>` : ''}
    ${me ? `<button type="button" class="btn ghost sm" data-pc="taste" style="margin-top:10px">${ic('pen', 14)} 취향 카드 고치기</button>` : ''}`;
}
let pcState = null;
function openProfileCard(id, tab = null) {
  closeShorts();
  const me = id === S.me.id, p = me ? { ...person(id), ...S.profile } : person(id);
  const days = p.created_at ? Math.max(1, Math.floor((Date.now() - new Date(p.created_at)) / 86400000) + 1) : null;
  const link = safeLink(p.link), cnt = S.counts.get(id);
  const via = me ? [] : followersOf(id).filter(u => u !== S.me.id && iFollow(u));
  const info = [p.birthday && `<span class="${isBirthday(p.birthday) ? 'bday-today' : ''}">${ic('cake', 14)} ${isBirthday(p.birthday) ? '오늘 생일이에요!' : fmtBirthday(p.birthday)}</span>`,
    p.location && `<span>${ic('pin', 14)} ${esc(p.location)}</span>`, p.job && `<span>${ic('briefcase', 14)} ${esc(p.job)}</span>`,
    link && `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer nofollow ugc">${ic('link', 14)} ${esc(link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 40))}</a>`,
    days && `<span>${ic('calendar', 14)} 정원에 온 지 ${days.toLocaleString('ko-KR')}일</span>`].filter(Boolean);
  const st = pcState = { id, tab: tab || 'posts', lists: {} };
  const body = openModal(`<div class="pcard">
    <div class="pcard-cover" style="${coverCSS(p)}"></div>
    <div class="pcard-top">${avatar(p, 'huge')}<div class="pcard-name"><h2>${esc(p.display_name)}${me ? ' <small>(나)</small>' : starMark(id)}${p.is_private ? `<span class="lock-mark big" title="비공개 계정">${ic('lock', 13)}</span>` : ''}</h2>${opTag(id)}${moodChip(id)}${!me && followsMe(id) ? '<span class="f-tag">나를 팔로우해요</span>' : ''}</div></div>
    ${p.bio ? `<p class="pcard-bio">${esc(p.bio)}</p>` : ''}
    ${info.length ? `<div class="pcard-info">${info.join('')}</div>` : ''}
    <div class="pcard-stats">
      <button type="button" data-pc="tabposts"><b data-pcount>${cnt ? cnt.posts + cnt.shorts : '·'}</b><small>게시물</small></button>
      <button type="button" data-pfl="followers"><b>${followersOf(id).length}</b><small>팔로워</small></button>
      <button type="button" data-pfl="following"><b>${followingOf(id).length}</b><small>팔로잉</small></button>
    </div>
    ${via.length ? `<button type="button" class="pcard-via" data-pfl="followers"><span class="pair">${via.slice(0, 3).map(u => avatar(person(u))).join('')}</span><span><b>${esc(person(via[0]).display_name)}</b>님${via.length > 1 ? ` 외 ${via.length - 1}명` : ''}이 팔로우해요</span></button>` : ''}
    <div class="pcard-acts">${me ? `<button type="button" class="btn" data-pc="edit">${ic('pen', 15)} 프로필 편집</button><button type="button" class="btn ghost" data-pc="new">${ic('plus', 15)} 새 게시물</button>`
      : `${followBtn(id, '')}<button type="button" class="btn ghost" data-pc="chat">${ic('chat', 15)} 대화</button><button type="button" class="btn ghost" data-pc="letter">${ic('mail', 15)} 편지</button><button type="button" class="btn ghost icon-only" data-pc="more" aria-label="더 보기">${ic('more', 16)}</button>`}</div>
    <div class="pcard-tabs" role="tablist">${[['posts', '게시물', 'grid'], ['shorts', '숏폼', 'shorts'], ['taste', '취향', 'music'], ...(me ? [['saved', '저장됨', 'bookmark']] : [])]
      .map(([k, n, icn]) => `<button type="button" role="tab" data-pt="${k}" aria-label="${n}">${ic(icn, 17)}<span>${n}</span></button>`).join('')}</div>
    <div class="pcard-tab" id="pcTab"></div>
    <div class="pcard-id"><span>${ic('idcard', 14)} ID</span><code>${esc(id)}</code><button type="button" class="link-btn" id="pcCopy">복사</button></div>
  </div>`, { wide: true, onClose: () => { if (pcState === st) pcState = null; } });
  const card = $('.pcard', body);
  $('#pcCopy', body).addEventListener('click', () => copyText(id, 'ID를 복사했어요'));
  $$('[data-pfl]', body).forEach(b => b.addEventListener('click', () => openFollowList(id, b.dataset.pfl)));
  $$('[data-pt]', body).forEach(b => b.addEventListener('click', () => { pcState.tab = b.dataset.pt; drawProfileTab(); }));
  bindFollowBtns(card);
  card.addEventListener('click', e => {
    const b = e.target.closest('[data-pc]'); if (!b) return;
    const a = b.dataset.pc;
    if (a === 'edit') openMe();
    else if (a === 'taste') openTasteEditor();
    else if (a === 'new') openComposer('post');
    else if (a === 'tabposts') { pcState.tab = 'posts'; drawProfileTab(); }
    else if (a === 'chat') { closeModal(); setTab('chat'); openChat(id); }
    else if (a === 'letter') { closeModal(); S.write = { ...S.write, to: id, kind: 'letter', style: PAPERS[S.write.style] ? S.write.style : 'snow' }; setTab('write'); }
    else if (a === 'more') friendMenu(id, b);
    else if (a === 'more-posts') loadProfileTab(true);
  });
  bindGrid($('#pcTab', body), { filter: f => (st.lists[st.tab]?.items || []).filter(f) }, () => openProfileCard(id, st.tab)); // 탭 목록은 { items, more }
  api.postCounts(id).then(c => { S.counts.set(id, c); const b = $('[data-pcount]', body); if (b && pcState?.id === id) b.textContent = c.posts + c.shorts; }).catch(() => {});
  drawProfileTab();
}
function drawProfileTab() {
  const box = $('#pcTab'); if (!box || !pcState) return;
  const { id, tab } = pcState, me = id === S.me.id, p = me ? { ...person(id), ...S.profile } : person(id);
  $$('[data-pt]').forEach(b => { b.classList.toggle('on', b.dataset.pt === tab); b.setAttribute('aria-selected', b.dataset.pt === tab); });
  if (tab === 'taste') return (box.innerHTML = tasteHTML(p, me));
  if (!canSeePosts(id)) return (box.innerHTML = `<div class="pc-lock">${ic('lock', 34)}<b>비공개 계정이에요</b><small>${iRequested(id) ? '팔로우 요청을 보냈어요. 수락되면 게시물과 숏폼을 볼 수 있어요' : '팔로우 요청이 수락되면 게시물과 숏폼을 볼 수 있어요'}</small></div>`);
  const l = pcState.lists[tab];
  if (!l) { box.innerHTML = '<div class="feed-loading"><i></i><i></i><i></i></div>'; return loadProfileTab(false); }
  box.innerHTML = l.items.length ? gridHTML(l.items) + (l.more ? `<button type="button" class="btn ghost sm pc-more" data-pc="more-posts">더 보기</button>` : '')
    : `<div class="pc-lock">${ic(tab === 'shorts' ? 'shorts' : tab === 'saved' ? 'bookmark' : 'image', 34)}<b>${tab === 'saved' ? '저장한 게시물이 없어요' : tab === 'shorts' ? '아직 숏폼이 없어요' : '아직 게시물이 없어요'}</b>
      <small>${tab === 'saved' ? '게시물의 책갈피 버튼을 누르면 여기에 모여요. 나만 볼 수 있어요' : me ? '첫 게시물을 올려 보세요' : ''}</small>
      ${me && tab !== 'saved' ? `<button type="button" class="btn sm" data-pc="new">${ic('plus', 14)} 올리기</button>` : ''}</div>`;
  fillMedia(box);
}
async function loadProfileTab(more) {
  if (!pcState) return;
  const { id, tab } = pcState, key = `${id}:${tab}`, cur = pcState.lists[tab];
  try {
    const got = await api.feed({ mode: tab === 'saved' ? 'saved' : tab, author: tab === 'saved' ? null : id, before: more ? cur?.items.at(-1)?.created_at : null, limit: 30 });
    if (!pcState || `${pcState.id}:${pcState.tab}` !== key) { if (pcState) pcState.lists[tab] = { items: (more ? cur.items : []).concat(got), more: got.length === 30 }; return; }
    got.forEach(p => S.postMap.set(p.id, p));
    pcState.lists[tab] = { items: (more ? cur.items : []).concat(got), more: got.length === 30 };
    drawProfileTab();
  } catch { if (pcState && `${pcState.id}:${pcState.tab}` === key) $('#pcTab').innerHTML = '<p class="empty">불러오지 못했어요</p>'; }
}
function openTasteEditor() {
  const p = S.profile;
  const hob = [...hobbiesOf(p)], t = { ...tastesOf(p) };
  const body = openModal(`<h2>${ic('music', 22, '#7b74d6')} 취향 카드</h2>
    <p class="sub" style="margin:-4px 0 12px">친구들이 친구 카드에서 볼 수 있어요. 비워 둔 칸은 보이지 않아요.<br>멀티프로필을 보여 주는 친구에게는 보이지 않아요.</p>
    <form id="tForm" class="form-grid">
      <div class="field"><label for="tSong">${ic('music', 15)} 좋아하는 노래</label><input class="input" id="tSong" maxlength="80" value="${esc(p.fav_song || '')}" placeholder="예) 아이유 - 겨울잠"></div>
      <div class="field"><span class="label">${ic('star', 15)} 취미 <small id="tCount" style="font-weight:400;color:var(--ink-faint)"></small></span>
        <div class="chips hob-pick" id="tHob"></div>
        <div class="hob-add"><input class="input" id="tHobIn" maxlength="12" placeholder="직접 적기 (12자까지)"><button type="button" class="btn ghost sm" id="tHobAdd">${ic('plus', 14)} 추가</button></div></div>
      <div class="field"><span class="label">${ic('sparkle', 15)} 취향</span>
        <div class="taste-inputs">${TASTES.map(([k, n, icn, ex]) => `<label>${ic(icn, 14)} <span>${n}</span><input class="input" data-t="${k}" maxlength="${k === 'mbti' ? 4 : 20}" value="${esc(t[k] || '')}" placeholder="${esc(ex)}"></label>`).join('')}</div></div>
      <p class="err" id="tErr"></p>
      <div class="modal-foot"><div class="sub"><button type="button" class="btn ghost sm" id="tBack">‹ 내 프로필</button></div><button class="btn">${ic('check', 16)} 저장</button></div>
    </form>`);
  const drawHob = () => {
    const all = [...new Set([...HOBBY_PRESETS, ...hob])];
    $('#tHob', body).innerHTML = all.map(x => `<button type="button" class="chip ${hob.includes(x) ? 'on' : ''}" aria-pressed="${hob.includes(x)}" data-h="${esc(x)}">${esc(x)}</button>`).join('');
    $('#tCount', body).textContent = `${hob.length} / ${HOBBY_MAX}`;
    $$('[data-h]', body).forEach(b => b.addEventListener('click', () => {
      const x = b.dataset.h, i = hob.indexOf(x);
      if (i >= 0) hob.splice(i, 1);
      else if (hob.length >= HOBBY_MAX) return toast(`취미는 ${HOBBY_MAX}개까지 고를 수 있어요`, 'info');
      else hob.push(x);
      drawHob();
    }));
  };
  drawHob();
  const addHob = () => {
    const inp = $('#tHobIn', body), x = inp.value.trim().slice(0, 12);
    if (!x) return;
    if (!hob.includes(x)) { if (hob.length >= HOBBY_MAX) return toast(`취미는 ${HOBBY_MAX}개까지 고를 수 있어요`, 'info'); hob.push(x); }
    inp.value = ''; drawHob();
  };
  $('#tHobAdd', body).addEventListener('click', addHob);
  $('#tHobIn', body).addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addHob(); } });
  $('#tBack', body).addEventListener('click', openMe);
  $('#tForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    const tastes = {};
    $$('[data-t]', body).forEach(i => { const v = i.value.trim(); if (v) tastes[i.dataset.t] = i.dataset.t === 'mbti' ? v.toUpperCase() : v; });
    try {
      S.profile = await api.updateProfile({ fav_song: $('#tSong', body).value.trim() || null, hobbies: hob, tastes });
      S.people.set(S.profile.id, { ...S.people.get(S.profile.id), ...S.profile });
      render(); openProfileCard(S.me.id); toast('취향 카드를 저장했어요', 'music');
    } catch (ex) { $('#tErr', body).textContent = '저장하지 못했어요: ' + errText(ex); }
  });
}

let flState = null;
function openFollowList(id, tab = 'followers') {
  const st = flState = { id, tab };
  const who = id === S.me.id ? '나' : person(id).display_name;
  const body = openModal(`<h2>${ic('users', 22)} ${esc(who)}${id === S.me.id ? '의' : '님의'} 친구</h2>
    <div class="seg" id="flSeg" style="margin:4px 0 12px"><button type="button" data-flt="followers">팔로워</button><button type="button" data-flt="following">팔로잉</button></div>
    <div id="flList" class="fl-list"></div>`, { onClose: () => { if (flState === st) flState = null; } });
  $$('[data-flt]', body).forEach(b => b.addEventListener('click', () => { flState.tab = b.dataset.flt; drawFollowList(); }));
  drawFollowList();
}
function drawFollowList() {
  const box = $('#flList'); if (!box || !flState) return;
  const { id, tab } = flState;
  $$('#flSeg [data-flt]').forEach(b => b.classList.toggle('on', b.dataset.flt === tab));
  const ids = (tab === 'followers' ? followersOf(id) : followingOf(id)).sort((a, b) => person(a).display_name.localeCompare(person(b).display_name, 'ko'));
  box.innerHTML = ids.length ? ids.map(u => { const p = person(u); return `<div class="fl-row">${avatar(p)}<span class="fl-name"><b>${esc(u === S.me.id ? p.display_name + ' (나)' : p.display_name)}</b>${starMark(u)}${lockMark(u)}<small>${esc(p.bio || '')}</small></span>
      ${u === S.me.id ? '' : `<button type="button" class="btn sm ${iFollow(u) || iRequested(u) ? 'ghost' : ''}" data-flf="${esc(u)}">${followLabel(u)}</button>`}</div>`; }).join('')
    : `<p class="empty">${tab === 'followers' ? '아직 팔로워가 없어요' : '아직 팔로우한 친구가 없어요'}</p>`;
  $$('[data-flf]', box).forEach(b => b.addEventListener('click', () => toggleFollow(b.dataset.flf)));
}
async function inviteLink() {
  S.inviteCode ||= await api.myInvite();
  return location.origin + location.pathname + '?invite=' + encodeURIComponent(S.inviteCode);
}
async function shareInvite(how) {
  if (!isActive()) return toast(notActiveMsg('친구를 초대할'), 'moon');
  let url;
  try { url = await inviteLink(); } catch (ex) { return toast('초대 링크를 만들지 못했어요: ' + esc(errText(ex)), 'alert'); }
  if (how === 'share' && navigator.share) {
    try { await navigator.share({ title: 'Memory Garden', text: '겨울 편지 정원에서 같이 편지 주고받자!', url }); } catch { /* 공유 취소 */ }
    return;
  }
  try { await navigator.clipboard.writeText(url); toast('초대 링크를 복사했어요. 이 링크로 들어온 친구와는 서로 팔로우돼요', 'link'); }
  catch { ask({ title: '초대 링크', text: '아래 주소를 길게 눌러 복사해 친구에게 보내 주세요.', icon: 'link', alert: true, ok: '닫기', input: { value: url, readonly: true } }); }
}
// 초대 링크로 들어왔으면 로그인 뒤 한 번 쓴다. 미리보기나 동의 대기 중이면 다음 접속까지 그대로 둔다
function useStoredInvite() {
  let code = null;
  try { code = localStorage.getItem('mg-invite'); } catch { /* 저장소 없음 */ }
  if (!code || api.demo || !isActive()) return;
  const forget = () => { try { localStorage.setItem('mg-invite', ''); } catch { /* 저장소 없음 */ } };
  api.useInvite(code).then(r => {
    forget();
    if (!r) return;
    reloadSocial();
    setTimeout(() => toast(r.r_new ? `<b>${esc(r.r_name)}</b>님의 초대로 왔어요. 서로 팔로우했어요` : `<b>${esc(r.r_name)}</b>님과 서로 팔로우했어요`, 'userPlus', () => setTab('friends')), 900);
  }).catch(ex => {
    const m = errText(ex);
    if (/올바르지|내 초대/.test(m)) forget(); // 다시 해도 안 되는 경우만 잊는다
    if (!/내 초대/.test(m)) toast('초대 링크를 쓰지 못했어요: ' + esc(m), 'alert');
  });
}

/* ================= 방명록 ================= */
// 친구의 방명록에 짧은 글을 남긴다. 정원의 모든 친구가 볼 수 있고, 쓴 사람과 방명록 주인이 지울 수 있다.
let gbOwner = null, gbList = [];
async function openGuestbook(owner) {
  const mine = owner === S.me.id, p = person(owner);
  const canWrite = !mine && !isBlocked(owner);
  const body = openModal(`
    <h2>${ic('notebook', 22)} ${mine ? '내 방명록' : `${esc(p.display_name)}님의 방명록`}</h2>
    <p class="note" style="margin:0 0 12px">${mine ? '친구들이 남긴 글이에요. 정원의 모든 친구가 볼 수 있어요.' : '정원의 모든 친구가 볼 수 있어요. 쓴 글은 나와 방명록 주인이 지울 수 있어요.'}</p>
    ${canWrite ? `<form class="gb-form" id="gbForm">
        <textarea class="textarea" id="gbText" maxlength="200" rows="2" placeholder="${esc(p.display_name)}님에게 한마디 남겨 주세요" ${isActive() ? '' : 'disabled'}></textarea>
        <div class="gb-form-foot"><small id="gbCount">0 / 200</small><button class="btn sm" id="gbSend" disabled>${ic('pen', 14)} 남기기</button></div>
      </form>` : ''}
    <div class="gb-list" id="gbList"><p class="empty">불러오는 중…</p></div>`, { onClose: () => { gbOwner = null; } });
  gbOwner = owner; gbList = []; // 앞 창의 정리(onClose)가 끝난 뒤에 정한다
  const t = $('#gbText', body), send = $('#gbSend', body);
  t?.addEventListener('input', () => { $('#gbCount', body).textContent = `${t.value.length} / 200`; send.disabled = !t.value.trim(); });
  $('#gbForm', body)?.addEventListener('submit', async e => {
    e.preventDefault();
    const v = t.value.trim(); if (!v) return;
    send.disabled = true;
    try {
      const row = await api.guestbookWrite(owner, v);
      toast(`<b>${esc(p.display_name)}</b>님 방명록에 남겼어요`, 'notebook');
      if (gbOwner !== owner || !t.isConnected) return; // 그사이 창이 바뀌었다
      gbList.unshift(row); t.value = ''; $('#gbCount', body).textContent = '0 / 200';
      drawGuestbook();
    } catch (ex) { toast('남기지 못했어요: ' + esc(sendErr(ex)), 'alert'); send.disabled = false; }
  });
  let list = null;
  try { list = await api.guestbook(owner); } catch { toast('방명록을 불러오지 못했어요', 'alert'); }
  if (list && mine) { S.gb = list.slice(); if (S.tab === 'garden') renderGarden(); }
  if (gbOwner !== owner) return; // 불러오는 사이 창을 닫았거나 다른 방명록을 열었다: 그 창에 그리지 않는다
  gbList = list || [];
  drawGuestbook();
}
function drawGuestbook() {
  const box = $('#gbList'); if (!box) return;
  const list = gbList.filter(g => g.author === S.me.id || !isBlocked(g.author));
  box.innerHTML = list.length ? list.map(g => {
    const a = person(g.author), mineA = g.author === S.me.id, mineO = g.owner === S.me.id;
    return `<div class="gb-item">${avatar(a)}<div class="gb-main"><div class="gb-head"><b>${esc(a.display_name)}</b><time>${ago(g.created_at)}</time>
        ${mineA || mineO ? `<button type="button" class="gb-x" data-gbdel="${esc(g.id)}" title="지우기" aria-label="지우기">${ic('trash', 14)}</button>` : ''}
        ${mineO && !mineA ? `<button type="button" class="gb-x" data-gbblock="${esc(g.author)}" title="차단하기" aria-label="${esc(a.display_name)}님 차단">${ic('ban', 14)}</button>` : ''}</div>
      <p>${linkify(g.body)}</p></div></div>`;
  }).join('') : `<p class="empty">${gbOwner === S.me.id ? '아직 남겨진 글이 없어요. 친구에게 방명록을 알려 주세요!' : '아직 남겨진 글이 없어요. 첫 글을 남겨 볼까요?'}</p>`;
  $$('[data-gbdel]', box).forEach(b => b.addEventListener('click', async () => {
    if (!(await ask({ title: '이 글을 지울까요?', text: '방명록에서 사라지고 되돌릴 수 없어요.', icon: 'trash', ok: '지우기', danger: true }))) return;
    try {
      await api.guestbookDelete(b.dataset.gbdel);
      gbList = gbList.filter(g => g.id !== b.dataset.gbdel);
      if (gbOwner === S.me.id) { S.gb = gbList.slice(); if (S.tab === 'garden') renderGarden(); }
      drawGuestbook();
    } catch (ex) { toast('지우지 못했어요: ' + esc(errText(ex)), 'alert'); }
  }));
  $$('[data-gbblock]', box).forEach(b => b.addEventListener('click', async () => {
    if (await blockUser(b.dataset.gbblock)) { gbList = gbList.filter(g => g.author !== b.dataset.gbblock); drawGuestbook(); }
  }));
}

/* ================= 내 정보 · 프로필 사진 · 멀티프로필 ================= */
// 고른 사진을 가운데 정사각형으로 잘라 256px 로 줄인다 (webp, 안 되면 jpeg)
async function squareImage(file, size = 256) {
  if (!file.type.startsWith('image/')) throw new Error('사진 파일을 골라 주세요');
  if (file.size > 15 * 1024 * 1024) throw new Error('15MB보다 작은 사진을 골라 주세요');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('사진을 읽지 못했어요')); i.src = url; });
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
    let blob = await new Promise(r => c.toBlob(r, 'image/webp', .86));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .88));
    return blob;
  } finally { URL.revokeObjectURL(url); }
}
function pickPhoto() {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/*';
    inp.addEventListener('change', () => resolve(inp.files[0] || null));
    inp.click();
  });
}
const googlePhoto = () => { const m = S.me.user_metadata || {}; const u = m.avatar_url || m.picture; return typeof u === 'string' && u.startsWith('https://') ? u : null; };
const myUpload = u => typeof u === 'string' && (u.includes('/mg-avatars/') || u.startsWith('data:image/'));

function openMe(draft = null) {
  const p = S.profile;
  const d = draft && typeof draft.name === 'string' ? draft : { name: p.display_name, bio: p.bio || '', cover: p.cover || null,
    bm: p.birthday ? +p.birthday.slice(0, 2) : '', bd: p.birthday ? +p.birthday.slice(3) : '', loc: p.location || '', job: p.job || '', link: p.link || '', priv: !!p.is_private };
  const viewers = id => S.multi.members.filter(m => m.profile_id === id).length;
  const prev = () => ({ ...p, display_name: d.name || p.display_name, bio: d.bio, cover: d.cover });
  const body = openModal(`
    <div class="me-card">
      <div class="pcard-cover" id="mCoverPrev" style="${coverCSS(prev())}"></div>
      <div class="pcard-top"><div class="me-photo">${avatar(p, 'huge')}<button type="button" class="me-cam" id="mPhoto" aria-label="프로필 사진 바꾸기" title="프로필 사진 바꾸기">${ic('camera', 16)}</button></div>
        <div class="pcard-name"><h2 id="mPrevName">${esc(d.name || p.display_name)}</h2>${moodChip(p.id)}</div></div>
      <p class="pcard-bio" id="mPrevBio" ${d.bio ? '' : 'hidden'}>${esc(d.bio)}</p>
      <div class="me-photo-acts"><button type="button" class="link-btn underline" id="mPhoto2">프로필 사진 바꾸기</button><button type="button" class="link-btn" id="mCard">내 프로필 카드 보기</button></div>
    </div>
    <form class="form-grid" id="meForm">
      <div class="field"><label for="mName">이름</label><input class="input" id="mName" maxlength="30" value="${esc(d.name)}" required></div>
      <div class="field"><label for="mBio">한 줄 소개 <small class="cnt" id="mBioCnt">${d.bio.length} / 80</small></label><input class="input" id="mBio" maxlength="80" value="${esc(d.bio)}" placeholder="예) 귤 까먹으며 겨울잠 준비 중"></div>
      <div class="field"><span class="label">${ic('palette', 16)} 프로필 배경</span>
        <div class="cover-pick" role="radiogroup" aria-label="프로필 배경">
          <button type="button" class="cv auto ${d.cover ? '' : 'on'}" data-cover="" role="radio" aria-checked="${!d.cover}" title="자동"><span style="${coverCSS({ id: p.id })}"></span><small>자동</small></button>
          ${Object.entries(COVERS).map(([k, [n]]) => `<button type="button" class="cv ${d.cover === k ? 'on' : ''}" data-cover="${k}" role="radio" aria-checked="${d.cover === k}" title="${n}"><span style="${coverCSS({ cover: k })}"></span><small>${n}</small></button>`).join('')}
        </div></div>
      <div class="field"><span class="label">${ic('idcard', 16)} 자세한 정보 <small style="font-weight:400;color:var(--ink-faint)">비워 둔 칸은 보이지 않아요</small></span>
        <div class="me-details">
          <label class="md-row"><span>${ic('cake', 15)} 생일</span><span class="bday"><select class="input" id="mBM" aria-label="생일 월"><option value="">월</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${+d.bm === i + 1 ? 'selected' : ''}>${i + 1}월</option>`).join('')}</select>
            <select class="input" id="mBD" aria-label="생일 일"><option value="">일</option>${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${+d.bd === i + 1 ? 'selected' : ''}>${i + 1}일</option>`).join('')}</select></span></label>
          <label class="md-row"><span>${ic('pin', 15)} 사는 곳</span><input class="input" id="mLoc" maxlength="30" value="${esc(d.loc)}" placeholder="예) 서울"></label>
          <label class="md-row"><span>${ic('briefcase', 15)} 하는 일</span><input class="input" id="mJob" maxlength="30" value="${esc(d.job)}" placeholder="예) 대학생, 디자이너"></label>
          <label class="md-row"><span>${ic('link', 15)} 링크</span><input class="input" id="mLink" maxlength="200" inputmode="url" value="${esc(d.link)}" placeholder="https://"></label>
        </div>
        <small class="hint">생일은 월·일만 받아요. 정원 친구 모두에게 보여요 (멀티프로필을 보여 주는 친구에게는 숨겨요)</small></div>
      <div class="set-row me-priv"><div><b>${ic('lock', 16)} 비공개 계정</b><small>켜면 내가 수락한 팔로워만 내 게시물과 숏폼을 볼 수 있어요. 이름·소개·팔로워 수는 그대로 보여요</small></div>
        <label class="switch"><input type="checkbox" id="mPriv" ${d.priv ? 'checked' : ''} aria-label="비공개 계정"><i></i></label></div>
      <div class="field"><span class="label">${ic('smile', 16)} 상태 메시지</span>${(() => { const m = moodOf(p);
          return `<button type="button" class="edit-tile" id="mMood"><span class="et-ic">${ic(m?.mood_icon || 'smile', 18)}</span><span class="et-txt"><b>${m ? esc(m.mood_text || MOODS.find(x => x[0] === m.mood_icon)?.[1] || '') : '기분과 한마디 남기기'}</b><small>${m ? (m.mood_until ? `${new Date(m.mood_until).getMonth() + 1}/${new Date(m.mood_until).getDate()} ${clock(m.mood_until)}까지 보여요` : '지울 때까지 보여요') : '친구 목록과 대화방에 보여요'}</small></span><span class="et-go">${ic('chevron', 16)}</span></button>`; })()}</div>
      <div class="field"><span class="label">${ic('music', 16)} 취향 카드</span>
        <button type="button" class="edit-tile" id="mTaste"><span class="et-ic pink">${ic('music', 18)}</span><span class="et-txt"><b>${tasteSummary(p) ? esc(tasteSummary(p)) : '취향 카드 채우기'}</b><small>${tasteSummary(p) ? '눌러서 고치기' : '좋아하는 노래 · 취미 · 취향'}</small></span><span class="et-go">${ic('chevron', 16)}</span></button></div>
      <div class="field"><span class="label">${ic('idcard', 16)} 내 ID <small style="font-weight:400;color:var(--ink-faint)">친구가 이 ID로 나를 찾을 수 있어요</small></span>
        <div class="uuid-row"><code id="mUuid">${esc(S.me.id)}</code><button type="button" class="btn ghost sm" id="mCopyId">${ic('copy', 15)} 복사</button></div>
        ${S.me.email ? `<small class="me-mail">${ic('lock', 12)} 로그인한 Google 계정: ${esc(S.me.email)} (나만 보여요)</small>` : ''}</div>
      <div class="field"><span class="label">${ic('layers', 16)} 멀티프로필 <small style="font-weight:400;color:var(--ink-faint)">${S.multi.profiles.length} / 3</small></span>
        <p class="hint">고른 친구에게만 다른 이름·사진·소개를 보여줘요. 그 친구에게는 기본 프로필이 보이지 않고, 멀티프로필이라는 표시도 나타나지 않아요.</p>
        <div class="multi-list">${S.multi.profiles.map(mp => `<button type="button" class="multi-item" data-mp="${esc(mp.id)}">${avatar({ id: mp.id, display_name: mp.display_name, avatar_url: mp.avatar_url })}<span><b>${esc(mp.display_name)}</b><small>친구 ${viewers(mp.id)}명에게 보여요</small></span>${ic('pen', 15)}</button>`).join('')}
          ${S.multi.profiles.length < 3 ? `<button type="button" class="multi-item add" data-mp="">${ic('layers', 18)}<span><b>멀티프로필 만들기</b></span></button>` : ''}</div>
      </div>
      <p class="err" id="mErr"></p>
      <div class="modal-foot">
        <div class="sub"><button type="button" class="btn ghost sm" id="mSet">${ic('settings', 15)} 설정</button><button type="button" class="btn ghost sm" id="mOut">로그아웃</button><button type="button" class="btn ghost sm" id="mLeave" style="color:#d6456e">회원 탈퇴</button></div>
        <button class="btn">${ic('check', 16)} 저장</button>
      </div>
    </form>`);
  const keep = () => {
    d.name = $('#mName', body).value; d.bio = $('#mBio', body).value;
    d.bm = $('#mBM', body).value; d.bd = $('#mBD', body).value; d.loc = $('#mLoc', body).value; d.job = $('#mJob', body).value; d.link = $('#mLink', body).value; d.priv = $('#mPriv', body).checked;
  };
  const setPhoto = async url => {
    const old = S.profile.avatar_url;
    S.profile = await api.updateProfile({ avatar_url: url });
    S.people.set(S.profile.id, { ...S.people.get(S.profile.id), ...S.profile });
    if (myUpload(old) && old !== url && !S.multi.profiles.some(m => m.avatar_url === old)) api.removeAvatar(old).catch(() => {});
    renderMe(); render(); openMe(d);
  };
  const upload = async () => {
    const f = await pickPhoto(); if (!f) return openMe(d);
    openMe(d); $('#mErr').textContent = '사진을 올리는 중…';
    try { await setPhoto(await api.uploadAvatar(await squareImage(f), 'me')); toast('프로필 사진을 바꿨어요', 'camera'); }
    catch (ex) { $('#mErr').textContent = '사진을 바꾸지 못했어요: ' + errText(ex); }
  };
  const change = () => {
    keep();
    openAvatarPicker({ who: p, google: !!googlePhoto() && p.avatar_url !== googlePhoto(), done: v => {
      if (v === undefined) return openMe(d);
      if (v === 'upload') return upload();
      setPhoto(v === 'google' ? googlePhoto() : v).then(() => toast('프로필 사진을 바꿨어요', 'camera'))
        .catch(ex => { openMe(d); $('#mErr').textContent = '사진을 바꾸지 못했어요: ' + errText(ex); });
    } });
  };
  $('#mPhoto', body).addEventListener('click', change);
  $('#mPhoto2', body).addEventListener('click', change);
  $('#mCard', body).addEventListener('click', () => openProfileCard(S.me.id));
  $('#mName', body).addEventListener('input', e => { $('#mPrevName', body).textContent = e.target.value.trim() || p.display_name; });
  $('#mBio', body).addEventListener('input', e => {
    const v = e.target.value; $('#mBioCnt', body).textContent = `${v.length} / 80`;
    const b = $('#mPrevBio', body); b.textContent = v.trim(); b.hidden = !v.trim();
  });
  $$('[data-cover]', body).forEach(b => b.addEventListener('click', () => {
    d.cover = b.dataset.cover || null;
    $$('[data-cover]', body).forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
    $('#mCoverPrev', body).setAttribute('style', coverCSS(prev()));
  }));
  $('#mMood', body).addEventListener('click', openMood);
  $('#mTaste', body).addEventListener('click', openTasteEditor);
  $('#mCopyId', body).addEventListener('click', () => copyText(S.me.id, '내 ID를 복사했어요'));
  $$('[data-mp]', body).forEach(b => b.addEventListener('click', () => openMultiEditor(S.multi.profiles.find(m => m.id === b.dataset.mp) || null)));
  $('#meForm', body).addEventListener('submit', async e => {
    e.preventDefault(); keep();
    const err = m => { $('#mErr', body).textContent = m; };
    if (!d.bm !== !d.bd) return err('생일은 월과 일을 모두 골라 주세요');
    if (d.bm && d.bd && new Date(2024, d.bm - 1, d.bd).getDate() !== +d.bd) return err('없는 날짜예요');
    let link = d.link.trim();
    if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
    if (link && !safeLink(link)) return err('링크 주소를 확인해 주세요');
    if (link) link = safeLink(link);
    const turnOff = S.profile.is_private && !d.priv, waiting = incomingReqs().length;
    if (turnOff && waiting && !(await ask({ title: '비공개 계정을 끌까요?', text: `기다리는 팔로우 요청 ${waiting}개는 모두 수락돼요.`, icon: 'lock', ok: '끄기' }))) return;
    try {
      S.profile = await api.updateProfile({ display_name: d.name.trim(), bio: d.bio.trim() || null, cover: d.cover,
        birthday: d.bm && d.bd ? `${pad2(d.bm)}-${pad2(d.bd)}` : null, location: d.loc.trim() || null, job: d.job.trim() || null, link: link || null, is_private: d.priv });
      if (turnOff) { reloadReqs(); reloadSocial(); }
      S.people.set(S.profile.id, { ...S.people.get(S.profile.id), ...S.profile }); renderMe(); render(); closeModal(); toast('저장했어요', 'check');
    } catch (ex) { $('#mErr', body).textContent = errText(ex); }
  });
  $('#mSet', body).addEventListener('click', () => { closeModal(); setTab('settings'); });
  $('#mOut', body).addEventListener('click', signOutNow);
  $('#mLeave', body).addEventListener('click', () => leaveNow($('#mErr', body)));
}
function openMultiEditor(mp) {
  const draft = { id: mp?.id || null, display_name: mp?.display_name || '', avatar_url: mp?.avatar_url || null, bio: mp?.bio || '' };
  const chosen = new Set(S.multi.members.filter(m => m.profile_id === draft.id).map(m => m.viewer_id));
  const elsewhere = id => { const m = S.multi.members.find(x => x.viewer_id === id && x.profile_id !== draft.id); return m && S.multi.profiles.find(p => p.id === m.profile_id); };
  const draw = () => {
    const body = openModal(`
      <h2>${ic('layers', 22)} ${draft.id ? '멀티프로필 고치기' : '멀티프로필 만들기'}</h2>
      <div class="me-head" style="margin-top:6px">
        <div class="me-photo">${avatar({ id: draft.id || 'new', display_name: draft.display_name || '?', avatar_url: draft.avatar_url }, 'big')}<button type="button" class="me-cam" id="xPhoto" aria-label="사진 고르기">${ic('camera', 16)}</button></div>
        <div style="flex:1;display:grid;gap:8px">
          <input class="input" id="xName" maxlength="30" placeholder="이 친구들에게 보일 이름" value="${esc(draft.display_name)}">
          <input class="input" id="xBio" maxlength="80" placeholder="한 줄 소개 (선택)" value="${esc(draft.bio)}">
          <button type="button" class="link-btn underline" id="xChar" style="justify-self:start">프로필 사진 바꾸기</button>
        </div>
      </div>
      <div class="field" style="margin-top:14px"><span class="label">이 프로필을 볼 친구 <small id="xCount" style="font-weight:400;color:var(--ink-faint)"></small></span>
        <input class="input" id="xq" placeholder="이름으로 찾기" style="margin:6px 0 8px">
        <div class="multi-friends">${others().map(f => { const o = elsewhere(f.id); return `<label class="mf" data-name="${esc(f.display_name.toLowerCase())}"><input type="checkbox" value="${esc(f.id)}" ${chosen.has(f.id) ? 'checked' : ''}>${avatar(f)}<span><b>${esc(f.display_name)}</b>${o ? `<small>지금은 '${esc(o.display_name)}' 프로필이 보여요</small>` : ''}</span></label>`; }).join('') || '<p class="empty">아직 다른 친구가 없어요</p>'}</div>
      </div>
      <p class="hint">${ic('lock', 14)} 고른 친구에게는 기본 프로필 대신 이 프로필만 보여요. 멀티프로필이라는 사실은 친구에게 알려지지 않아요.</p>
      <p class="err" id="xErr"></p>
      <div class="modal-foot">
        <div class="sub"><button type="button" class="btn ghost sm" id="xBack">돌아가기</button>${draft.id ? '<button type="button" class="btn ghost sm" id="xDel" style="color:#d6456e">삭제</button>' : ''}</div>
        <button type="button" class="btn" id="xSave">${ic('check', 16)} 저장</button>
      </div>`);
    const keep = () => { draft.display_name = $('#xName', body).value; draft.bio = $('#xBio', body).value; };
    const count = () => { $('#xCount', body).textContent = `${chosen.size}명`; };
    count();
    $$('.mf input', body).forEach(c => c.addEventListener('change', () => { c.checked ? chosen.add(c.value) : chosen.delete(c.value); count(); }));
    $('#xq', body).addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); $$('.mf', body).forEach(l => { l.hidden = q && !l.dataset.name.includes(q); }); });
    const choose = () => {
      keep();
      openAvatarPicker({ who: { id: draft.id || 'new', display_name: draft.display_name || '?', avatar_url: draft.avatar_url }, done: async v => {
        if (v === 'upload') {
          const f = await pickPhoto(); draw(); if (!f) return;
          $('#xErr').textContent = '사진을 올리는 중…';
          try { draft.avatar_url = await api.uploadAvatar(await squareImage(f), 'multi'); draw(); }
          catch (ex) { $('#xErr').textContent = '사진을 올리지 못했어요: ' + errText(ex); }
          return;
        }
        if (v !== undefined) draft.avatar_url = v;
        draw();
      } });
    };
    $('#xPhoto', body).addEventListener('click', choose);
    $('#xChar', body).addEventListener('click', choose);
    $('#xBack', body).addEventListener('click', openMe);
    $('#xDel', body)?.addEventListener('click', async () => {
      if (!(await ask({ title: '이 멀티프로필을 삭제할까요?', text: '지정한 친구들에게는 다시 기본 프로필이 보여요.', icon: 'layers', ok: '삭제', danger: true }))) return;
      try {
        await api.deleteMulti(draft.id);
        if (myUpload(mp?.avatar_url)) api.removeAvatar(mp.avatar_url).catch(() => {});
        S.multi = await api.multi(); openMe(); toast('멀티프로필을 삭제했어요', 'trash'); refreshFriends();
      } catch (ex) { $('#xErr', body).textContent = errText(ex); }
    });
    $('#xSave', body).addEventListener('click', async e => {
      keep();
      const name = draft.display_name.trim();
      if (!name) return ($('#xErr', body).textContent = '이름을 적어 주세요.');
      e.currentTarget.disabled = true;
      try {
        await api.saveMulti({ ...draft, display_name: name, bio: draft.bio.trim() }, [...chosen]);
        if (mp && myUpload(mp.avatar_url) && mp.avatar_url !== draft.avatar_url) api.removeAvatar(mp.avatar_url).catch(() => {});
        S.multi = await api.multi(); openMe(); toast('멀티프로필을 저장했어요', 'layers'); refreshFriends();
      } catch (ex) { e.currentTarget.disabled = false; $('#xErr', body).textContent = '저장하지 못했어요: ' + errText(ex); }
    });
  };
  draw();
}
$('#meBtn').addEventListener('click', openMe);
$('#bellBtn').addEventListener('click', () => S.started && openNotifs());

/* ================= 실시간 ================= */
async function goLive() {
  const H = {
    meeting: p => MEET.handlers.meeting(p),
    meetingItem: p => MEET.handlers.meetingItem(p),
    meetingVote: p => MEET.handlers.meetingVote(p),
    letter(l) {
      if (S.letters.some(x => x.id === l.id) || pending(l) || isBlocked(l.sender_id)) return;
      if (l.ink) l.ink_v = 1;
      S.letters.unshift(l);
      if (!S.people.has(l.sender_id)) refreshPeople();
      const who = esc(person(l.sender_id).display_name);
      const late = new Date(at(l)) - new Date(l.created_at) > 60000; // 예약해 둔 편지
      chime();
      notify(`${person(l.sender_id).display_name}님의 ${giftLabel(l)}`, late ? '예약해 둔 마음이 지금 도착했어요' : `${josa(giftLabel(l), '이/가')} 도착했어요`, { t: 'letter', id: l.id }, 'letter-' + l.id);
      toast(late ? `<b>${who}</b>님이 예약해 둔 ${esc(josa(giftLabel(l), '이/가'))} 지금 도착했어요` : `<b>${who}</b>님이 ${esc(josa(giftLabel(l), '을/를'))} 보냈어요`, giftIcon(l, 20), () => openLetter(l.id));
      burst(giftFx(l), innerWidth - 120, 110, 12, 110);
      if (S.tab === 'garden' || S.tab === 'mailbox') render(); else renderBadges();
    },
    letterUpdate(l) {
      const x = S.letters.find(y => y.id === l.id);
      if (!x) return;
      const arrived = pending(x) && l.delivered;
      x.read_at = l.read_at; if (l.delivered != null) x.delivered = l.delivered;
      if (arrived) toast(`예약한 편지가 <b>${esc(person(x.recipient_id).display_name)}</b>님에게 도착했어요`, 'clock');
      if (S.tab === 'mailbox' || S.tab === 'album') render();
    },
    letterArrive(l) {
      // 받은 편지의 UPDATE: 예약 편지 도착(delivered) 또는 읽음 동기화
      const x = S.letters.find(y => y.id === l.id);
      if (!x) { if (l.delivered) H.letter(l); return; }
      if (l.read_at && !x.read_at) { x.read_at = l.read_at; renderBadges(); }
    },
    message(m) {
      const mine = m.sender_id === S.me.id;
      const partner = mine ? m.recipient_id : m.sender_id;
      const here = roomKey() === partner;
      if (here) {
        if (S.chat.msgs.some(x => x.id === m.id) || isEcho(m)) return; // 낙관적 전송분이 곧 교체됨
        S.chat.msgs.push(m);
        if (!mine) setTyping(partner, false);
        drawMsgs();
      }
      const roomVisible = here && S.tab === 'chat' && !document.hidden;
      upsertRoom(m, !mine && !roomVisible);
      if (!mine && !isBlocked(m.sender_id)) {
        if (!S.people.has(m.sender_id)) refreshPeople();
        if (roomVisible) markRoomRead();
        else {
          chime();
          notify(person(m.sender_id).display_name, previewOf(m).slice(0, 100), { t: 'chat', id: m.sender_id }, 'chat-' + m.sender_id);
          toast(`<b>${esc(person(m.sender_id).display_name)}</b><br>${esc(previewOf(m).slice(0, 60))}`, 'chat', () => openChat(m.sender_id)); }
      }
      if (S.tab === 'chat') renderChatListOnly(); else renderBadges();
    },
    messageUpdate(m) {
      const x = S.chat.msgs.find(y => y.id === m.id);
      if (x && x.read_at !== m.read_at) { x.read_at = m.read_at; refreshTicks(); }
    },
    messageDelete(old) { if (old?.id) removeMsg(old.id); },
    dmTimer: onDmTimer,
    // 단톡방: 알림 메시지(만들기·초대·이름·나가기)가 오면 방 목록과 참여자를 새로 불러온다
    groupMessage(m) {
      const mine = fromMe(m), bot = m.kind === 'bot', here = S.chat.group === m.group_id;
      if (m.kind === 'system' || !groupOf(m.group_id)) {
        reloadGroups();
        if (here) api.groupMembers(m.group_id).then(x => { if (S.chat.group === m.group_id) { S.chat.members = x; refreshTicks(); } }).catch(() => {});
      }
      if (here) {
        if (S.chat.msgs.some(x => x.id === m.id) || isEcho(m)) return;
        S.chat.msgs.push(m);
        if (!mine && !bot) setTyping(m.sender_id, false);
        drawMsgs();
      }
      const visible = here && S.tab === 'chat' && !document.hidden;
      upsertRoom(m, !mine && m.kind !== 'system' && !visible);
      if (!mine && m.kind !== 'system' && (bot || !isBlocked(m.sender_id))) {
        if (!bot && !S.people.has(m.sender_id)) refreshPeople();
        if (visible) markRoomRead();
        else {
          const g = groupOf(m.group_id), name = bot ? BOT.display_name : person(m.sender_id).display_name, gn = g ? groupName(g) : '단톡방';
          const tagged = m.mentions?.includes(S.me.id);
          chime();
          notify(tagged ? `${gn} · ${name}님이 나를 태그했어요` : gn, `${name}: ${previewOf(m).slice(0, 100)}`, { t: 'group', id: m.group_id }, 'group-' + m.group_id);
          toast(`<b>${esc(gn)}</b>${tagged ? ' · <b>@나</b>' : ''}<br>${esc(name)}: ${esc(previewOf(m).slice(0, 60))}`, tagged || bot ? 'bell' : 'users', () => openGroup(m.group_id));
        }
      }
      if (S.tab === 'chat') renderChatListOnly(); else renderBadges();
    },
    profile(p) {
      if (!p) return refreshPeople();
      const old = S.people.get(p.id) || {};
      // 실시간 행에는 멀티프로필이 반영되지 않으므로, 내가 받은 이름·사진·소개는 그대로 두고 접속 시각만 갱신
      if (old.id && (old.display_name !== p.display_name || old.avatar_url !== p.avatar_url || (old.bio || null) !== (p.bio || null)) && p.id !== S.me.id) {
        refreshPeople().catch(() => {});
      } else S.people.set(p.id, { ...old, last_seen_at: p.last_seen_at, status: p.status, mood_icon: p.mood_icon, mood_text: p.mood_text, mood_until: p.mood_until });
      if (p.id === S.me.id) { if (p.status === 'suspended') return location.reload(); S.profile = { ...S.profile, ...p }; renderMe(); }
      refreshSeen(); refreshMood();
    },
    presence(set) {
      const before = S.online; S.online = set;
      const joined = [...set].filter(id => !before.has(id) && id !== S.me.id && before.size);
      // 방금 나간 친구는 지금 시각을 최근 접속으로 (서버 기록이 도착하기 전에도 바로 보이게)
      const now = new Date().toISOString();
      [...before].filter(id => !set.has(id) && S.people.has(id)).forEach(id => { S.people.get(id).last_seen_at = now; });
      joined.slice(0, 2).forEach(id => S.people.has(id) && toast(`<b>${esc(person(id).display_name)}</b>님이 정원에 들어왔어요`, 'users'));
      refreshSeen();
    },
    couples(p) {
      const n = p?.new || {};
      if (p?.eventType === 'INSERT' && n.b === S.me.id && n.status === 'pending') {
        chime(); toast(`<b>${esc(person(n.a).display_name)}</b>님이 커플 공개를 신청했어요`, 'heart', () => setTab('settings'));
        notify('커플 공개 신청', `${person(n.a).display_name}님이 커플 공개를 신청했어요`, { t: 'tab', tab: 'settings' }, 'couple');
      }
      if (p?.eventType === 'UPDATE' && n.status === 'accepted' && n.a === S.me.id) {
        chime(); toast(`<b>${esc(person(n.b).display_name)}</b>님이 커플 공개를 수락했어요`, 'heart');
        burst(['heart', 'heart', 'sparkle', 'petal'], innerWidth / 2, innerHeight / 2, 22, 200);
      }
      reloadCouples().catch(() => {});
    },
    follow(f) {
      if (f.followee !== S.me.id || isBlocked(f.follower)) return;
      if (S.social.follows.some(x => x.follower === f.follower && x.followee === f.followee)) return;
      S.social.follows.push(f);
      if (!S.people.has(f.follower)) refreshPeople();
      refreshFriends(); syncFollowBtns();
    },
    notification: onNotification,
    guestbook(g) {
      if (isBlocked(g.author) || S.gb.some(x => x.id === g.id)) return;
      S.gb.unshift(g);
      if (gbOwner === S.me.id && !gbList.some(x => x.id === g.id)) { gbList.unshift(g); drawGuestbook(); }
      if (!S.people.has(g.author)) refreshPeople();
      const n = person(g.author).display_name;
      chime();
      toast(`<b>${esc(n)}</b>님이 방명록을 남겼어요<br>${esc(g.body.slice(0, 50))}`, 'notebook', () => openGuestbook(S.me.id));
      notify(`${n}님의 방명록`, g.body.slice(0, 100), { t: 'guestbook' }, 'guestbook');
      if (S.tab === 'garden' && !S.editing) renderGarden();
    },
    poke(pl) {
      if (isBlocked(pl.from)) return;
      chime();
      notify('눈뭉치!', `${person(pl.from).display_name}님이 눈뭉치를 던졌어요`, { t: 'chat', id: pl.from }, 'poke');
      burst(['snow', 'snow', 'dot', 'sparkle'], innerWidth / 2, innerHeight / 3, 24, 220);
      toast(`<b>${esc(person(pl.from).display_name)}</b>님이 눈뭉치를 던졌어요! 받아칠까요?`, 'snowflake', () => openChat(pl.from));
    },
  };
  S.live = await api.live(H);
}
async function refreshPeople() {
  const list = await api.profiles();
  S.people = new Map(list.map(p => [p.id, p]));
  render(); renderSidebar();
}

/* ================= 시작 ================= */
async function start() {
  if (S.started) return;
  S.started = true;
  $('#landing').hidden = true;
  bootMsg('정원을 꾸미고 있어요');
  if (/[?&]code=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
  try {
    const st = await api.myStatus().catch(() => null);
    if (st === 'suspended' || st === 'banned') return showLocked(st);
    S.profile = await api.myProfile();
    if (!S.profile) S.profile = await onboarding();
    renderMe();
    const [people, letters, convs, groups] = await Promise.all([api.profiles(), api.letters(), api.conversations(), api.groups().catch(() => [])]);
    S.people = new Map(people.map(p => [p.id, p]));
    S.letters = sortLetters(letters); S.convs = convs; S.groups = groups;
    // 꾸미기·앨범은 없어도 정원은 열리도록 따로 불러온다
    const [garden, album] = await Promise.all([api.garden().catch(() => ({})), api.album().catch(() => [])]);
    S.garden = garden || {}; S.album = new Map(album.map(a => [a.letter_id, a]));
    api.multi().then(m => { S.multi = m; refreshFriends(); }).catch(() => {});
    api.isAdmin().then(async a => {
      S.admin = a; if (a && S.tab === 'settings') render();
      const w = a && await api.adminWelcome().catch(() => null);
      if (w) {
        await ask({ title: '관리자가 되었어요', icon: 'lock', alert: true, ok: '관리자 메뉴 열기',
          text: `${w.by ? `${w.by}님이 ` : ''}Memory Garden 관리자로 정해 주었어요.\n· 설정 → 관리자 에서 신고 처리, 회원 관리, 차단 관리를 할 수 있어요\n· 모든 조치는 기록으로 남고 다른 관리자도 볼 수 있어요\n· 관리자는 다른 회원이 차단할 수 없어요` });
        setTab('settings'); openAdmin('reports');
      }
    }).catch(() => {});
    api.adminIds().then(ids => { S.admins = new Set(ids); refreshFriends(); }).catch(() => {});
    api.dmTimers().then(t => { S.timers = new Map(t.map(x => [x.partner, x])); refreshTimerUI(); if (S.tab === 'chat') renderChatListOnly(); }).catch(() => {});
    api.cleanTrash().catch(() => {});
    setInterval(() => {
      if (!S.chat.partner || !S.chat.msgs.some(m => m.expires_at)) return;
      if (S.chat.msgs.some(expired)) drawMsgs(); else refreshTicks();
    }, 15000);
    api.blocks().then(b => { S.blocked = new Set(b.map(x => x.blocked)); if (b.length) { render(); renderSidebar(); } }).catch(() => {});
    reloadSocial(); reloadReqs(); loadCrushes();
    api.notifications().then(n => { S.notifs = n; renderBadges(); }).catch(() => {});
    api.guestbook(S.me.id).then(g => { S.gb = g; if (S.tab === 'garden' && !S.editing) renderGarden(); }).catch(() => {});
    api.invitedCount().then(n => { S.invited = n; }).catch(() => {});
    useStoredInvite();
    api.couples().then(c => {
      S.couples = c; renderSidebar(); if (S.tab === 'friends' || S.tab === 'settings') render();
      const inc = incomingCouples();
      if (inc.length) setTimeout(() => toast(`<b>${esc(person(inc[0].a).display_name)}</b>님이 커플 공개를 신청했어요`, 'heart', () => setTab('settings')), 1200);
    }).catch(() => {});
    nyPhase = nyInfo()?.phase || null;
    setInterval(nyTick, 1000);
    refreshSky();
    setInterval(refreshSky, 15 * 60 * 1000);
    let lastPhase = phaseOf(S.settings);
    setInterval(() => { const ph = phaseOf(S.settings); if (ph !== lastPhase && S.tab === 'garden' && !S.editing) { lastPhase = ph; renderGarden(); } }, 60 * 1000);
    $('#app').hidden = false; bootDone();
    setTab(location.hash.slice(1) || 'garden', false);
    renderSidebar();
    { const u = new URL(location.href), pid = u.searchParams.get('post');
      if (pid) { u.searchParams.delete('post'); history.replaceState(null, '', u.pathname + u.search + u.hash); if (UUID_RE.test(pid) || api.demo) setTimeout(() => openPost(pid), 600); else toast('게시물 주소가 올바르지 않아요', 'alert'); } }
    goLive().catch(e => console.warn('realtime', e));
    if (S.settings.notify && notifySupported() && Notification.permission === 'granted') ensureSW();
    api.touch();
    setInterval(() => { if (!document.hidden) { api.touch(); refreshPeople().catch(() => {}); reloadSocial(); reloadReqs(); if (CAL.ok) loadEvents(true); } }, 5 * 60 * 1000);
    setInterval(() => { refreshSeen(); refreshMood(); }, 30 * 1000); // '3분 전' 같은 글자와 상태 메시지 기한을 계속 맞춘다
    const unread = letters.filter(l => l.recipient_id === S.me.id && !l.read_at && !pending(l)).length;
    if (unread) setTimeout(() => toast(`읽지 않은 편지가 <b>${unread}통</b> 있어요`, 'mail', () => setTab('mailbox')), 600);
  } catch (e) {
    console.error(e);
    if (!S.locked) { $('#app').hidden = false; bootDone(); }
    toast('정원을 불러오지 못했어요. 잠시 후 새로고침해 주세요.<br><small>' + esc(errText(e)) + '</small>', 'alert');
  }
}
const sortLetters = list => list.sort((a, b) => new Date(at(b)) - new Date(at(a)));
// 다른 탭에 있다 돌아오면 그사이 도착한 편지(예약 편지 포함)를 다시 확인
let hiddenAt = 0, awayTimer = null;
// 사이트를 떠나면(다른 탭·앱, 창 닫기) 그 시각을 최근 접속으로 남기고, 잠시 뒤 접속 표시를 내린다
addEventListener('pagehide', () => { if (S.started) api.markLeft(); });
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    if (S.started) { api.markLeft(); clearTimeout(awayTimer); awayTimer = setTimeout(() => S.live?.away?.(), 15000); }
    return;
  }
  if (!S.started) return;
  clearTimeout(awayTimer); S.live?.back?.(); api.touch();
  markRoomRead();
  if (Date.now() - hiddenAt < 30000) return;
  try {
    refreshPeople().catch(() => {});
    reloadGroups();
    const fresh = await api.letters();
    const local = new Map(S.letters.map(l => [l.id, l]));
    const added = fresh.filter(l => !local.has(l.id) && l.recipient_id === S.me.id);
    S.letters = sortLetters(fresh.map(l => ({ ...l, ink: local.get(l.id)?.ink })));
    if (added.length) { chime(); toast(`새로 도착한 마음이 <b>${added.length}개</b> 있어요`, 'mail', () => setTab('mailbox')); }
    render();
  } catch { /* 다음 기회에 */ }
});

/* 회의 (meeting.js) */
const MEET = setupMeetings({ S, $, $$, esc, toast, ask, openModal, closeModal, avatar, person, ago, errText, isOwner, groupOf, groupName, isBlocked, copyText, api: () => api });

/* 처음 여는 동안 보여 주는 로딩 화면 */
function bootMsg(t) { const m = $('#bootMsg'); if (m) m.textContent = t; }
function bootDone() {
  const b = $('#boot'); if (!b || b.hidden) return;
  clearTimeout(bootDone.slow); b.hidden = true;
}
async function init() {
  $('#bootReload')?.addEventListener('click', () => location.reload());
  bootDone.slow = setTimeout(() => { const s = $('#bootSlow'); if (s && !$('#boot').hidden) s.hidden = false; }, 10000);
  applyLayout(); applyTheme();
  ensureSW();
  snow(); applyPerf();
  applyBgSnow();
  startSkyFx(() => ({ wx: S.wx, season: seasonOf(S.settings), fireflies: S.settings.fireflies && phaseOf(S.settings) === 'night', lite: isLite(), paused: !!$('#shortsView') }));
  $$('[data-ic]').forEach(e => { e.outerHTML = ic(e.dataset.ic, 19); });
  let lastWarn = 0;
  enableCopyProtection(() => { if (Date.now() - lastWarn > 3000) { lastWarn = Date.now(); toast('이 정원의 글과 그림은 복사할 수 없어요', 'lock'); } });
  const demo = new URLSearchParams(location.search).has('demo');
  // 초대 링크(?invite=코드)로 들어오면 로그인 뒤에 쓸 수 있게 기억해 두고 주소에서는 지운다
  const inv = new URLSearchParams(location.search).get('invite');
  if (inv && /^[a-z0-9]{8}$/i.test(inv)) {
    try { localStorage.setItem('mg-invite', inv.toLowerCase()); } catch { /* 저장소 없음 */ }
    const u = new URL(location.href); u.searchParams.delete('invite');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }
  try { if (localStorage.getItem('mg-invite')) $('#inviteNote').hidden = false; } catch { /* 저장소 없음 */ }
  // 미리보기에서만: ?ny=초 로 새해 카운트다운을 미리 볼 수 있다
  const nyT = +new URLSearchParams(location.search).get('ny');
  if (demo && nyT > 0) S.nyTest = Date.now() + nyT * 1000;
  try { api = demo ? createDemoApi() : await createSupabaseApi(); }
  catch (e) { bootDone(); $('#landing').hidden = false; toast('서버에 연결하지 못했어요: ' + esc(errText(e)), 'alert'); return; }
  S.me = await api.session();
  api.onAuth(u => {
    if (u && !S.started) { S.me = u; start(); }
    if (!u && S.started) location.reload();
  });
  if (S.me) start();
  else {
    bootDone();
    $('#landing').hidden = false;
    const gb = $('#googleBtn');
    gb.addEventListener('click', async () => {
      gb.disabled = true;
      const { error } = (await api.signIn()) || {};
      if (error) { gb.disabled = false; toast('로그인하지 못했어요: ' + esc(errText(error)), 'alert'); }
    });
  }
}
init();
