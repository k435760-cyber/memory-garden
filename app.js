import { CONFIG } from './config.js';
import { privacyHTML } from './privacy.js';
import { createSupabaseApi, createDemoApi } from './api.js';
import { enableCopyProtection } from './protect.js';
import { ic, particle } from './icons.js';

/* ================= 상수 ================= */
const GIFTS = {
  letter: { icon: 'mail', color: '#8a7bd8', name: '편지', tint: 'lav' },
  flower: { icon: 'flower', color: '#e77fa6', name: '꽃', tint: 'pink' },
  rainbow: { icon: 'rainbow', color: '#6f9be8', name: '무지개', tint: 'sky' },
  heart: { icon: 'heart', color: '#f0739a', name: '하트', tint: 'peach' },
};
const FLOWERS = {
  tulip: { name: '튤립', color: '#f7a8c4', center: '#ffe08a', ink: '#e77fa6' },
  cosmos: { name: '코스모스', color: '#d8b9ff', center: '#ffd86b', ink: '#a98be8' },
  daisy: { name: '데이지', color: '#ffffff', center: '#ffcf5c', ink: '#d9a93a' },
  rose: { name: '장미', color: '#ffadb8', center: '#f17d93', ink: '#e8687f' },
  hydrangea: { name: '수국', color: '#a9c9ff', center: '#d6c3ff', ink: '#6f9be8' },
};
const PAPERS = { snow: '눈꽃', blossom: '벚꽃', mint: '민트', lavender: '라벤더', night: '겨울밤' };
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
const josa = (w, pair) => { const c = String(w).charCodeAt(String(w).length - 1); const has = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0; const [a, b] = pair.split('/'); return w + (has ? a : b); };
const giftLabel = l => l.kind === 'flower' ? (FLOWERS[l.style]?.name || '꽃') : GIFTS[l.kind].name;
const giftColor = l => l.kind === 'flower' ? (FLOWERS[l.style]?.ink || GIFTS.flower.color) : GIFTS[l.kind].color;
const giftIcon = (l, size = 18) => ic(GIFTS[l.kind].icon, size, giftColor(l));
const giftFx = l => ({ letter: ['snow', 'sparkle'], flower: ['petal', 'lilac', 'sparkle'], rainbow: ['dot', 'lilac', 'sparkle'], heart: ['heart', 'sparkle'] })[l.kind];

/* ================= 상태 ================= */
let api;
const S = {
  me: null, profile: null, people: new Map(), letters: [], convs: [], online: new Set(),
  tab: 'garden', mailMode: 'in', mailKind: 'all', friendQuery: '',
  write: { to: null, kind: 'letter', style: 'snow', body: '' },
  chat: { partner: null, msgs: [], room: null, typing: false, typingTimer: null, sentTyping: 0 },
  live: null, started: false,
};
const person = id => S.people.get(id) || { id, display_name: '알 수 없음', avatar_url: null };
const isActive = () => S.profile?.status === 'active';
const others = () => [...S.people.values()].filter(p => p.id !== S.me.id);

function avatar(p, cls = '') {
  const on = S.online.has(p.id) && p.id !== S.me?.id ? ' online' : '';
  const url = typeof p.avatar_url === 'string' && p.avatar_url.startsWith('https://') ? p.avatar_url : null;
  const inner = url ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : esc((p.display_name || '?').trim().slice(0, 1));
  return `<span class="avatar${on} ${cls}" style="background:${AV_COLORS[hash(p.id) % AV_COLORS.length]}">${inner}</span>`;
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
function toast(html, icon = 'snowflake', onClick) {
  const t = document.createElement('div');
  t.className = 'toast';
  const tone = { alert: 'peach', lock: 'lav', heart: 'pink', flower: 'pink', mail: 'lav', chat: 'butter', moon: 'lav', link: 'mint', check: 'mint', trash: 'sky', rainbow: 'sky' }[icon] || 'sky';
  t.innerHTML = `<span class="e tint-${tone}">${icon.startsWith('<') ? icon : ic(icon, 20)}</span><div>${html}</div>`;
  if (onClick) t.addEventListener('click', () => { onClick(); dismiss(); });
  $('#toasts').appendChild(t);
  const dismiss = () => { t.classList.add('out'); setTimeout(() => t.remove(), 300); };
  setTimeout(dismiss, 4200);
}
function chime() {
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

/* 눈 내리는 배경 */
function snow() {
  const c = $('#snow'), ctx = c.getContext('2d');
  let W, H, flakes = [];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function size() {
    W = c.width = innerWidth * devicePixelRatio; H = c.height = innerHeight * devicePixelRatio;
    c.style.width = innerWidth + 'px'; c.style.height = innerHeight + 'px';
    const n = Math.min(110, Math.round(innerWidth / 12));
    flakes = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, r: (1 + Math.random() * 2.6) * devicePixelRatio, s: .3 + Math.random() * .8, w: Math.random() * Math.PI * 2 }));
  }
  size(); addEventListener('resize', size);
  (function tick() {
    if (!document.hidden) {
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.s * devicePixelRatio; f.w += .01; f.x += Math.sin(f.w) * .4 * devicePixelRatio;
        if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.shadowColor = 'rgba(170,180,240,.6)'; ctx.shadowBlur = 4; ctx.fill();
      }
    }
    if (!reduce) requestAnimationFrame(tick);
  })();
}

/* ================= 모달 ================= */
const modal = $('#modal');
let modalClose = null;
function openModal(html, { wide = false, onClose = null, locked = false } = {}) {
  $('#modalBody').innerHTML = html;
  modal.classList.toggle('wide', wide);
  modal.dataset.locked = locked ? '1' : '';
  $('.modal-x', modal).hidden = locked;
  modalClose = onClose;
  if (!modal.open) modal.showModal();
  return $('#modalBody');
}
function closeModal() { if (modal.open) modal.close(); }
modal.addEventListener('close', () => { const f = modalClose; modalClose = null; f?.(); });
modal.addEventListener('cancel', e => { if (modal.dataset.locked) e.preventDefault(); });
$('.modal-x', modal).addEventListener('click', closeModal);
modal.addEventListener('click', e => { if (e.target === modal && !modal.dataset.locked) closeModal(); });

/* ================= 푸터: 버전 · 개인정보 ================= */
let snowMade = 0;
function openVersion(e) {
  const b = e?.currentTarget?.getBoundingClientRect();
  if (b) burst(['snow', 'sparkle', 'petal', 'heart'], b.left + b.width / 2, b.top, 16, 120);
  const body = openModal(`
    <div class="ver-hero">
      <button class="ver-badge" type="button" id="verBadge" aria-label="눈송이 만들기"><span>v${esc(CONFIG.VERSION)}</span></button>
      <h2 style="margin-top:12px">Memory Garden ${esc(CONFIG.VERSION)}</h2>
      <p style="margin:0;color:var(--ink-faint);font-size:14px">2026년 12월 · 첫 번째 겨울</p>
    </div>
    <ul class="ver-list">
      <li><span class="c tint-lav">${ic('mail', 16)}</span>디지털 편지함: 받은 편지·보낸 편지, 읽음 표시</li>
      <li><span class="c tint-pink">${ic('flower', 16)}</span>꽃·무지개·하트 선물과 나만의 파스텔 정원</li>
      <li><span class="c tint-butter">${ic('chat', 16)}</span>실시간 1:1 메시지, 읽음 1 표시, 입력 중 표시</li>
      <li><span class="c tint-mint">${ic('users', 16)}</span>접속 중인 친구 표시, 눈뭉치 콕 찌르기</li>
      <li><span class="c tint-sky">${ic('lock', 16)}</span>Google 로그인, 행 단위 접근 제어(RLS)</li>
    </ul>
    <p class="ver-count" id="verCount">가운데 배지를 눌러 눈송이를 만들어 보세요</p>`);
  $('#verBadge', body).addEventListener('click', ev => {
    snowMade++;
    const r = ev.currentTarget.getBoundingClientRect();
    burst(['snow', 'snow', 'sparkle', 'dot'], r.left + r.width / 2, r.top + r.height / 2, 12, 140);
    $('#verCount', body).textContent = `지금까지 눈송이 ${snowMade * 12}개를 만들었어요`;
  });
}
function openPrivacy() { openModal(privacyHTML(), { wide: true }); }
$('#versionBtn').textContent = 'version ' + CONFIG.VERSION;
$('#versionBtn').addEventListener('click', openVersion);
$('#privacyBtn').addEventListener('click', openPrivacy);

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
      catch (err) { $('#jErr', body).textContent = '가입하지 못했어요: ' + (err.message || err); $('#jSubmit', body).disabled = false; }
    });
  });
}

/* ================= 탭 ================= */
function setTab(tab, push = true) {
  if (!['garden', 'mailbox', 'write', 'chat', 'friends'].includes(tab)) tab = 'garden';
  S.tab = tab;
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $$('.panel').forEach(p => p.classList.toggle('on', p.dataset.panel === tab));
  if (push && location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
  render(tab);
  if (tab === 'chat' && S.chat.partner) markRoomRead();
}
$$('[data-tab]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); setTab(b.dataset.tab); }));
addEventListener('hashchange', () => S.started && setTab(location.hash.slice(1), false));

function render(which = S.tab) {
  ({ garden: renderGarden, mailbox: renderMailbox, write: renderWrite, chat: renderChat, friends: renderFriends })[which]?.();
  renderBadges();
}
function renderBadges() {
  const unreadMail = S.letters.filter(l => l.recipient_id === S.me.id && !l.read_at).length;
  const unreadChat = S.convs.reduce((a, c) => a + (c.unread || 0), 0);
  for (const [k, n] of [['mailbox', unreadMail], ['chat', unreadChat]]) {
    const d = $(`[data-badge="${k}"]`); d.hidden = !n; d.textContent = n > 99 ? '99+' : n;
  }
  const total = unreadMail + unreadChat;
  document.title = (total ? `(${total}) ` : '') + 'Memory Garden · 겨울 편지 정원';
}
function renderMe() {
  $('#meBtn').innerHTML = avatar(S.profile || { id: S.me.id, display_name: '나' });
  $('#pendingBanner').hidden = isActive();
  $('#demoBanner').hidden = !api.demo;
}

/* ================= 정원 ================= */
function flowerSVG(type, h = 90, seed = '') {
  const f = FLOWERS[type] || FLOWERS.tulip;
  const petals = type === 'daisy' ? 10 : type === 'cosmos' ? 8 : type === 'hydrangea' ? 12 : 6;
  const pr = type === 'daisy' ? 5 : type === 'hydrangea' ? 6 : 8;
  const dist = type === 'daisy' ? 11 : type === 'hydrangea' ? 9 : 9;
  let p = '';
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    const rx = type === 'daisy' || type === 'cosmos' ? pr * .7 : pr, ry = type === 'daisy' || type === 'cosmos' ? pr * 1.5 : pr;
    p += `<ellipse cx="${(Math.cos(a) * dist).toFixed(1)}" cy="${(Math.sin(a) * dist).toFixed(1)}" rx="${rx}" ry="${ry}" transform="rotate(${(a * 180 / Math.PI + 90).toFixed(0)} ${(Math.cos(a) * dist).toFixed(1)} ${(Math.sin(a) * dist).toFixed(1)})" fill="${f.color}" stroke="rgba(150,120,190,.25)" stroke-width=".8"/>`;
  }
  if (type === 'tulip') p = `<path d="M-12 -2 C-14 -18 -6 -20 -4 -12 C-2 -22 2 -22 4 -12 C6 -20 14 -18 12 -2 C10 10 -10 10 -12 -2Z" fill="${f.color}" stroke="rgba(170,90,130,.3)"/>`;
  if (type === 'rose') p = `<circle r="13" fill="${f.color}"/><path d="M-7 -2 C-6 -10 6 -10 7 -2 C7 4 -3 6 -3 0 C-3 -4 3 -4 3 0" fill="none" stroke="${f.center}" stroke-width="1.6" stroke-linecap="round"/>`;
  const lean = (rand(seed, 9) - .5) * 14;
  const center = type === 'tulip' || type === 'rose' ? '' : `<circle r="${type === 'hydrangea' ? 4 : 5}" fill="${f.center}"/>`;
  return `<svg width="${h * .5}" height="${h}" viewBox="-25 -30 50 100"><g class="sway" style="animation-delay:-${(rand(seed, 3) * 4).toFixed(2)}s">
    <path d="M0 70 Q ${lean} 35 0 0" stroke="#7cc79f" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M0 45 Q 14 36 18 44 Q 10 50 0 48Z" fill="#9ad9b5"/>
    <g>${p}${center}</g></g></svg>`;
}
function heartSVG(size = 34) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 32 32"><path d="M16 28 C 6 21 2 15 2 10 A 7 7 0 0 1 16 7 A 7 7 0 0 1 30 10 C 30 15 26 21 16 28Z" fill="#ffb3c9" stroke="#fff" stroke-width="2"/><ellipse cx="10" cy="11" rx="3" ry="2" fill="#fff" opacity=".7"/></svg>`;
}
function rainbowSVG(w) {
  const cols = ['#ffb3c1', '#ffd6a5', '#fdffb6', '#caffbf', '#a0e7ff', '#cdb4ff'];
  const r0 = w / 2;
  return `<svg width="${w}" height="${r0 + 6}" viewBox="0 0 ${w} ${r0 + 6}">${cols.map((c, i) => `<path d="M ${i * 7 + 3} ${r0 + 3} A ${r0 - i * 7 - 3} ${r0 - i * 7 - 3} 0 0 1 ${w - i * 7 - 3} ${r0 + 3}" stroke="${c}" stroke-width="7" fill="none"/>`).join('')}
    <circle cx="${w * .12}" cy="${r0}" r="10" fill="#fff"/><circle cx="${w * .2}" cy="${r0 + 2}" r="8" fill="#fff"/><circle cx="${w * .88}" cy="${r0}" r="10" fill="#fff"/><circle cx="${w * .8}" cy="${r0 + 2}" r="8" fill="#fff"/></svg>`;
}
function renderGarden() {
  const el = $('#tab-garden');
  const got = S.letters.filter(l => l.recipient_id === S.me.id);
  const sent = S.letters.filter(l => l.sender_id === S.me.id);
  const count = k => got.filter(l => l.kind === k).length;
  const flowers = got.filter(l => l.kind === 'flower').slice(0, 60);
  const hearts = got.filter(l => l.kind === 'heart').slice(0, 24);
  const rainbows = got.filter(l => l.kind === 'rainbow').slice(0, 3);
  const letters = got.filter(l => l.kind === 'letter').slice(0, 12);
  let items = '';
  rainbows.forEach((l, i) => {
    const w = 260 - i * 50;
    items += `<div class="g-rainbow" style="left:${12 + i * 22 + rand(l.id, 1) * 10}%;top:${20 + i * 6}%;animation-delay:${i * .3}s">${rainbowSVG(w)}</div>`;
  });
  flowers.forEach((l, i) => {
    const x = 6 + rand(l.id, 1) * 88, y = 74 + rand(l.id, 2) * 22, h = 60 + rand(l.id, 4) * 40;
    items += `<button class="g-item" data-letter="${esc(l.id)}" style="left:${x}%;top:${y}%;z-index:${Math.round(y)};animation-delay:${Math.min(i, 20) * .05}s" title="${esc(person(l.sender_id).display_name)}님의 ${esc(giftLabel(l))}">${flowerSVG(l.style, h, l.id)}</button>`;
  });
  hearts.forEach((l, i) => {
    const x = 8 + rand(l.id, 1) * 84, y = 22 + rand(l.id, 2) * 32;
    items += `<button class="g-item heart" data-letter="${esc(l.id)}" style="left:${x}%;top:${y}%;animation-delay:${i * .05}s,-${(rand(l.id, 3) * 3).toFixed(2)}s" title="${esc(person(l.sender_id).display_name)}님의 하트">${heartSVG(26 + rand(l.id, 5) * 14)}</button>`;
  });
  letters.forEach((l, i) => {
    const x = 10 + rand(l.id, 1) * 70, y = 68 + rand(l.id, 2) * 6;
    items += `<button class="g-item" data-letter="${esc(l.id)}" style="left:${x}%;top:${y}%;animation-delay:${i * .05}s" title="${esc(person(l.sender_id).display_name)}님의 편지"><span class="g-letter">${ic(l.read_at ? 'mailOpen' : 'mail', 22)}</span></button>`;
  });
  const recent = got.slice(0, 6).map(l => `<li>${giftIcon(l, 16)} <span><b>${esc(person(l.sender_id).display_name)}</b> · ${esc(giftLabel(l))}</span><time>${ago(l.created_at)}</time></li>`).join('');
  el.innerHTML = `
    <div class="garden-wrap">
      <div class="garden">
        <div class="garden-title">${esc(S.profile?.display_name || '나')}의 겨울 정원</div>
        <div class="garden-sub">${got.length ? `받은 마음 ${got.length}개가 피어 있어요` : '아직 조용한 정원이에요. 친구에게 먼저 꽃을 건네 볼까요?'}</div>
        ${items}
      </div>
      <div class="stats">
        ${['letter', 'flower', 'rainbow', 'heart'].map(k => `<div class="card stat"><span class="ic tint-${GIFTS[k].tint}">${ic(GIFTS[k].icon, 22, GIFTS[k].color)}</span><div><b>${count(k)}</b><span>받은 ${GIFTS[k].name}</span></div></div>`).join('')}
        <div class="card recent"><h3>최근 받은 마음 <small style="color:var(--ink-faint);font-weight:400">· 보낸 마음 ${sent.length}개</small></h3>
          ${recent ? `<ul>${recent}</ul>` : '<p class="empty" style="padding:10px">아직 없어요</p>'}
          <button class="btn sm" data-go="write" style="margin-top:10px;width:100%">${ic('pen', 16)} 마음 보내기</button>
        </div>
      </div>
    </div>`;
  $$('[data-letter]', el).forEach(b => b.addEventListener('click', () => openLetter(b.dataset.letter)));
  $('[data-go="write"]', el).addEventListener('click', () => setTab('write'));
}

/* ================= 편지함 ================= */
function renderMailbox() {
  const el = $('#tab-mailbox');
  const inbox = S.mailMode === 'in';
  const list = S.letters.filter(l => (inbox ? l.recipient_id : l.sender_id) === S.me.id && (S.mailKind === 'all' || l.kind === S.mailKind));
  el.innerHTML = `
    <div class="section-title"><h2>디지털 편지함</h2><p>${inbox ? '나에게 도착한 마음' : '내가 보낸 마음'}</p></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <div class="seg"><button data-mode="in" class="${inbox ? 'on' : ''}">받은 편지</button><button data-mode="out" class="${inbox ? '' : 'on'}">보낸 편지</button></div>
      <div class="seg">${[['all', '전체'], ...Object.entries(GIFTS).map(([k, g]) => [k, ic(g.icon, 15, g.color) + ' ' + g.name])].map(([k, n]) => `<button data-kind="${k}" class="${S.mailKind === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    </div>
    ${list.length ? `<div class="mail-grid">${list.map(l => {
      const other = person(inbox ? l.sender_id : l.recipient_id);
      const paper = l.kind === 'letter' ? l.style : ({ flower: 'blossom', rainbow: 'snow', heart: 'lavender' })[l.kind];
      return `<button class="envelope paper-${esc(PAPERS[paper] ? paper : 'snow')}" data-letter="${esc(l.id)}">
        ${inbox && !l.read_at ? '<span class="new">NEW</span>' : ''}
        <span class="stamp">${giftIcon(l, 22)}</span>
        <span class="seal">${ic('snowflake', 16)}</span>
        <span class="who">${inbox ? 'From.' : 'To.'} ${esc(other.display_name)}</span>
        <span class="when">${ago(l.created_at)} · ${esc(giftLabel(l))}</span>
        ${!inbox ? `<span class="readmark">${l.read_at ? ic('check', 13) + ' 읽음' : '안 읽음'}</span>` : ''}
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
  const big = l.kind === 'letter' ? '' : `<div class="gift-big">${l.kind === 'flower' ? flowerSVG(l.style, 150, l.id || 'p') : l.kind === 'rainbow' ? rainbowSVG(220) : heartSVG(110)}</div>
    <p style="text-align:center;position:relative;margin:4px 0 0;font-family:var(--hand);font-size:22px">${esc(giftLabel(l))} ${l.kind === 'flower' ? '한 송이를' : '하나를'} 보냈어요</p>`;
  return `<div class="letter-open paper-${paper}${preview ? ' still' : ''}">
    <p class="to">To. ${esc(to.display_name)}</p>
    ${big}
    ${l.body ? `<div class="body">${esc(l.body)}</div>` : l.kind === 'letter' && preview ? '<div class="body" style="opacity:.5">여기에 마음을 적어 주세요…</div>' : ''}
    <p class="from">From. ${esc(from.display_name)}${l.created_at ? ` · <small>${new Date(l.created_at).toLocaleDateString('ko-KR')}</small>` : ''}</p>
  </div>`;
}
async function openLetter(id) {
  const l = S.letters.find(x => x.id === id);
  if (!l) return;
  const inbox = l.recipient_id === S.me.id;
  const other = inbox ? l.sender_id : l.recipient_id;
  const body = openModal(`${letterHTML(l)}
    <div class="letter-actions">
      <button class="btn ghost sm" data-act="hide">내 편지함에서 지우기</button>
      <button class="btn ghost sm" data-act="chat">${ic('chat', 15)} 메시지</button>
      ${inbox ? `<button class="btn ghost sm" data-act="heart">${ic('heart', 15, GIFTS.heart.color)} 하트로 답하기</button><button class="btn sm" data-act="reply">${ic('pen', 15)} 답장 쓰기</button>` : ''}
    </div>`);
  if (inbox && !l.read_at) {
    l.read_at = new Date().toISOString();
    const r = $('.letter-open', body).getBoundingClientRect();
    burst(giftFx(l), r.left + r.width / 2, r.top + 80, 14);
    api.markLetterRead(id).catch(() => {});
    renderBadges(); if (S.tab !== 'garden') render();
  }
  $$('[data-act]', body).forEach(b => b.addEventListener('click', async () => {
    const a = b.dataset.act;
    if (a === 'reply') { closeModal(); S.write = { ...S.write, to: other, kind: 'letter' }; setTab('write'); }
    if (a === 'chat') { closeModal(); openChat(other); }
    if (a === 'heart') { await quickGift(other, 'heart', b, '고마워요'); b.disabled = true; }
    if (a === 'hide') {
      if (!confirm('내 편지함에서 지울까요? 상대방의 편지함에는 남아 있어요.')) return;
      try { await api.hideLetter(id); S.letters = S.letters.filter(x => x.id !== id); closeModal(); render(); toast('편지를 지웠어요', 'trash'); }
      catch (e) { toast('지우지 못했어요: ' + esc(e.message), 'alert'); }
    }
  }));
}

/* ================= 보내기 ================= */
function renderWrite() {
  const el = $('#tab-write');
  const w = S.write;
  const people = others();
  const styles = w.kind === 'letter' ? Object.entries(PAPERS).map(([k, n]) => `<button type="button" class="chip paper-${k} ${w.style === k ? 'on' : ''}" data-style="${k}"><i></i>${n}</button>`).join('')
    : w.kind === 'flower' ? Object.entries(FLOWERS).map(([k, f]) => `<button type="button" class="chip ${w.style === k ? 'on' : ''}" data-style="${k}">${ic('flower', 15, f.ink)} ${f.name}</button>`).join('') : '';
  el.innerHTML = `
    <div class="section-title"><h2>마음 보내기</h2><p>한 해 동안 고마웠던 사람에게</p></div>
    <div class="write-wrap">
      <form class="card write-form" id="writeForm">
        <div class="field"><span class="label">받는 사람</span>
          ${people.length ? `<input class="input" id="toSearch" placeholder="이름으로 찾기" style="margin-bottom:8px">
          <div class="recipient-pick" id="rpick">${people.map(p => `<button type="button" class="rp ${w.to === p.id ? 'on' : ''}" data-to="${esc(p.id)}" data-name="${esc(p.display_name.toLowerCase())}">${avatar(p)}<span>${esc(p.display_name)}</span></button>`).join('')}</div>`
          : '<p class="empty" style="padding:10px">아직 정원에 다른 친구가 없어요. 사이트 주소를 친구에게 알려 주세요!</p>'}
        </div>
        <div class="field"><span class="label">무엇을 보낼까요?</span>
          <div class="kinds">${Object.entries(GIFTS).map(([k, g]) => `<button type="button" class="kind ${w.kind === k ? 'on' : ''}" data-kind="${k}"><b>${ic(g.icon, 28, g.color)}</b>${g.name}</button>`).join('')}</div>
        </div>
        ${styles ? `<div class="field"><span class="label">${w.kind === 'letter' ? '편지지' : '꽃 종류'}</span><div class="chips">${styles}</div></div>` : ''}
        <div class="field"><label for="wBody">${w.kind === 'letter' ? '편지 내용' : '한 줄 메모 (선택)'}</label>
          <textarea class="textarea" id="wBody" maxlength="${w.kind === 'letter' ? 2000 : 120}" placeholder="${w.kind === 'letter' ? '올해 고마웠던 순간을 적어 보세요' : '짧은 한마디를 남겨도 좋아요'}" style="${w.kind === 'letter' ? '' : 'min-height:70px'}">${esc(w.body)}</textarea>
          <div class="count" id="wCount"></div>
        </div>
        <p class="err" id="wErr">${isActive() ? '' : '법정대리인 동의가 확인되면 보낼 수 있어요.'}</p>
        <button class="btn" id="wSend" ${isActive() ? '' : 'disabled'}>${ic('send', 16)} ${GIFTS[w.kind].name} 보내기</button>
      </form>
      <div class="card preview"><div class="label">미리보기</div><div id="wPreview"></div></div>
    </div>`;
  const form = $('#writeForm', el);
  const ta = $('#wBody', el);
  const upd = () => {
    w.body = ta.value;
    $('#wCount', el).textContent = `${ta.value.length} / ${ta.maxLength}`;
    $('#wPreview', el).innerHTML = letterHTML({ sender_id: S.me.id, recipient_id: w.to || 'none', kind: w.kind, style: w.style, body: w.body.trim() || null, id: 'preview' }, true)
      .replace('To. 알 수 없음', 'To. 받는 사람');
  };
  ta.addEventListener('input', upd); upd();
  $('#toSearch', el)?.addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); $$('.rp', el).forEach(b => { b.hidden = q && !b.dataset.name.includes(q); }); });
  $$('[data-to]', el).forEach(b => b.addEventListener('click', () => { w.to = b.dataset.to; $$('.rp', el).forEach(x => x.classList.toggle('on', x === b)); upd(); }));
  $$('[data-kind]', el).forEach(b => b.addEventListener('click', () => {
    w.kind = b.dataset.kind;
    w.style = w.kind === 'letter' ? (PAPERS[w.style] ? w.style : 'snow') : w.kind === 'flower' ? (FLOWERS[w.style] ? w.style : 'tulip') : 'snow';
    if (w.kind !== 'letter') w.body = w.body.slice(0, 120);
    renderWrite();
  }));
  $$('[data-style]', el).forEach(b => b.addEventListener('click', () => { w.style = b.dataset.style; $$('[data-style]', el).forEach(x => x.classList.toggle('on', x === b)); upd(); }));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#wErr', el);
    if (!w.to) return (err.textContent = '받는 사람을 골라 주세요.');
    if (w.kind === 'letter' && !w.body.trim()) return (err.textContent = '편지 내용을 적어 주세요.');
    const btn = $('#wSend', el); btn.disabled = true; err.textContent = '';
    try {
      const row = await api.sendLetter({ to: w.to, kind: w.kind, style: w.style, body: w.body.trim() });
      S.letters.unshift(row);
      flyEnvelope(btn, giftIcon(row, 40));
      toast(`<b>${esc(person(w.to).display_name)}</b>님에게 ${esc(josa(giftLabel(row), '을/를'))} 보냈어요`, giftIcon(row, 20));
      S.write = { to: w.to, kind: w.kind, style: w.style, body: '' };
      setTimeout(renderWrite, 400); renderBadges();
    } catch (ex) { err.textContent = '보내지 못했어요: ' + (ex.message || ex); btn.disabled = false; }
  });
}
async function quickGift(to, kind, fromEl, body = null) {
  if (!isActive()) return toast('법정대리인 동의가 확인되면 보낼 수 있어요', 'moon');
  const style = kind === 'flower' ? Object.keys(FLOWERS)[Math.floor(Math.random() * 5)] : 'snow';
  try {
    const row = await api.sendLetter({ to, kind, style, body });
    S.letters.unshift(row);
    const r = fromEl?.getBoundingClientRect();
    if (r) burst(giftFx(row), r.left + r.width / 2, r.top + r.height / 2, 10, 90);
    toast(`<b>${esc(person(to).display_name)}</b>님에게 ${esc(josa(giftLabel(row), '을/를'))} 건넸어요`, giftIcon(row, 20));
    if (S.tab === 'garden') renderGarden();
  } catch (e) { toast('보내지 못했어요: ' + esc(e.message), 'alert'); }
}

/* ================= 메시지 (카톡 스타일) ================= */
function renderChat() {
  const el = $('#tab-chat');
  const convs = [...S.convs].sort((a, b) => new Date(b.last_at) - new Date(a.last_at));
  const p = S.chat.partner ? person(S.chat.partner) : null;
  el.innerHTML = `
    <div class="card chat-wrap ${p ? 'in-room' : ''}">
      <aside class="chat-list">
        <h3>채팅 <button class="btn sm ghost" id="newChat">＋ 새 대화</button></h3>
        ${convs.length ? convs.map(c => {
          const q = person(c.partner_id);
          return `<button class="conv ${c.partner_id === S.chat.partner ? 'on' : ''}" data-partner="${esc(c.partner_id)}">${avatar(q)}
            <span class="meta"><span class="name"><span>${esc(q.display_name)}</span><time>${convTime(c.last_at)}</time></span>
            <span class="last"><span>${c.last_from_me ? '나: ' : ''}${esc(c.last_body)}</span>${c.unread ? `<b class="unread">${c.unread}</b>` : ''}</span></span></button>`;
        }).join('') : '<p class="empty">아직 대화가 없어요.<br>＋ 새 대화로 시작해 보세요</p>'}
      </aside>
      <section class="room" id="room">
        ${p ? `
          <div class="room-head"><button class="back" id="roomBack" aria-label="목록으로">‹</button>${avatar(p)}
            <div><b>${esc(p.display_name)}</b><small id="roomStatus">${S.online.has(p.id) ? '지금 정원에 있어요' : '최근 접속 ' + ago(p.last_seen_at)}</small></div>
            <div class="actions"><button class="mini pink" data-gift="flower" title="꽃 보내기" aria-label="꽃 보내기">${ic('flower', 16, GIFTS.flower.color)}</button><button class="mini butter" data-gift="heart" title="하트 보내기" aria-label="하트 보내기">${ic('heart', 16, GIFTS.heart.color)}</button><button class="mini" data-gift="letter" title="편지 쓰기" aria-label="편지 쓰기">${ic('mail', 16, GIFTS.letter.color)}</button></div>
          </div>
          <div class="msgs" id="msgs"></div>
          <button class="jump" id="jump" hidden>↓ 새 메시지</button>
          <form class="composer" id="composer">
            <button type="button" class="quick" id="snowball" title="눈뭉치 던지기" aria-label="눈뭉치 던지기">${ic('snowflake', 20, '#6f9be8')}</button>
            <textarea id="msgInput" rows="1" maxlength="1000" placeholder="${isActive() ? '메시지를 입력하세요' : '법정대리인 동의 확인 후 보낼 수 있어요'}" ${isActive() ? '' : 'disabled'}></textarea>
            <button class="send" id="sendBtn" disabled>전송</button>
          </form>` : `<div class="room-empty"><div><div class="big-ic">${ic('chat', 44)}</div>대화를 골라 주세요</div></div>`}
      </section>
    </div>`;
  $$('[data-partner]', el).forEach(b => b.addEventListener('click', () => openChat(b.dataset.partner)));
  $('#newChat', el).addEventListener('click', pickFriend);
  if (!p) return;
  $('#roomBack', el).addEventListener('click', () => { closeRoom(); renderChat(); });
  $$('[data-gift]', el).forEach(b => b.addEventListener('click', () => {
    if (b.dataset.gift === 'letter') { S.write = { ...S.write, to: p.id, kind: 'letter' }; setTab('write'); }
    else quickGift(p.id, b.dataset.gift, b);
  }));
  $('#snowball', el).addEventListener('click', e => poke(p.id, e.currentTarget));
  const input = $('#msgInput', el), send = $('#sendBtn', el), box = $('#msgs', el);
  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(120, input.scrollHeight) + 'px'; send.disabled = !input.value.trim(); };
  input.addEventListener('input', () => {
    grow();
    const now = Date.now();
    if (input.value && now - S.chat.sentTyping > 2000) { S.chat.room?.typing(true); S.chat.sentTyping = now; }
    if (!input.value) { S.chat.room?.typing(false); S.chat.sentTyping = 0; }
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#composer', el).requestSubmit(); } });
  $('#composer', el).addEventListener('submit', async e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = ''; grow(); input.focus();
    S.chat.room?.typing(false); S.chat.sentTyping = 0;
    const tmp = { id: 'tmp-' + Math.random(), sender_id: S.me.id, recipient_id: p.id, body: text, created_at: new Date().toISOString(), read_at: null, pending: true };
    S.chat.msgs.push(tmp); drawMsgs(true);
    try {
      const row = await api.sendMessage(p.id, text);
      const i = S.chat.msgs.indexOf(tmp);
      if (S.chat.msgs.some(m => m.id === row.id)) S.chat.msgs.splice(i, 1); else S.chat.msgs[i] = row;
      upsertConv(row); drawMsgs();
    } catch (ex) {
      tmp.failed = true; tmp.pending = false; drawMsgs();
      toast('메시지를 보내지 못했어요: ' + esc(ex.message), 'alert');
    }
  });
  box.addEventListener('scroll', () => { if (nearBottom(box)) $('#jump', el).hidden = true; });
  $('#jump', el).addEventListener('click', () => { box.scrollTop = box.scrollHeight; });
  drawMsgs(true);
  if (matchMedia('(min-width: 721px)').matches) input.focus();
}
const nearBottom = b => b.scrollHeight - b.scrollTop - b.clientHeight < 80;
function drawMsgs(forceBottom = false) {
  const box = $('#msgs'); if (!box) return;
  const stick = forceBottom || nearBottom(box);
  const p = person(S.chat.partner);
  let html = '', prev = null;
  S.chat.msgs.forEach((m, i) => {
    const mine = m.sender_id === S.me.id;
    const next = S.chat.msgs[i + 1];
    if (!prev || !sameDay(prev.created_at, m.created_at)) html += `<div class="day-sep">${dayLabel(m.created_at)}</div>`;
    const cont = prev && prev.sender_id === m.sender_id && sameDay(prev.created_at, m.created_at) && clock(prev.created_at) === clock(m.created_at);
    const lastOfGroup = !next || next.sender_id !== m.sender_id || clock(next.created_at) !== clock(m.created_at);
    const tick = `<span class="tick">${mine && !m.read_at && !m.pending && !m.failed ? '<span class="one">1</span>' : ''}${m.failed ? '<span style="color:#d6456e">실패</span>' : m.pending ? '<span>…</span>' : lastOfGroup ? `<span>${clock(m.created_at)}</span>` : ''}</span>`;
    html += `<div class="row ${mine ? 'mine' : ''} ${cont ? 'cont' : ''}">
      ${mine ? '' : cont ? '<span class="spacer"></span>' : avatar(p)}
      <div class="col">${!mine && !cont ? `<span class="nick">${esc(p.display_name)}</span>` : ''}
        <div class="bubble-line"><div class="bubble">${esc(m.body)}${mine && !m.pending && !String(m.id).startsWith('tmp') ? `<button class="del" data-del="${esc(m.id)}" title="보낸 메시지 삭제">×</button>` : ''}</div>${tick}</div>
      </div></div>`;
    prev = m;
  });
  if (S.chat.typing) html += `<div class="row typing">${avatar(p)}<div class="col"><div class="bubble-line"><div class="bubble"><i></i><i></i><i></i></div></div></div></div>`;
  if (!S.chat.msgs.length && !S.chat.typing) html = `<div class="room-empty"><div><div class="big-ic">${ic('snowflake', 40)}</div>${esc(p.display_name)}님에게 첫 인사를 건네 보세요</div></div>`;
  box.innerHTML = html;
  $$('[data-del]', box).forEach(b => b.addEventListener('click', async () => {
    if (!confirm('이 메시지를 삭제할까요? 상대방 화면에서도 사라져요.')) return;
    try { await api.deleteMessage(b.dataset.del); removeMsg(b.dataset.del); } catch (e) { toast('삭제하지 못했어요', 'alert'); }
  }));
  if (stick) box.scrollTop = box.scrollHeight;
  else if ($('#jump')) $('#jump').hidden = false;
}
async function openChat(partner) {
  if (S.chat.partner !== partner) {
    closeRoom();
    S.chat.partner = partner; S.chat.msgs = []; S.chat.typing = false;
    S.chat.room = api.room(partner, on => {
      S.chat.typing = on; clearTimeout(S.chat.typingTimer);
      if (on) S.chat.typingTimer = setTimeout(() => { S.chat.typing = false; drawMsgs(); }, 5000);
      drawMsgs();
    });
  }
  if (S.tab !== 'chat') setTab('chat'); else renderChat();
  try {
    S.chat.msgs = await api.messagesWith(partner);
    if (S.chat.partner === partner) { drawMsgs(true); markRoomRead(); }
  } catch (e) { toast('대화를 불러오지 못했어요', 'alert'); }
}
function closeRoom() { S.chat.room?.close(); S.chat.room = null; S.chat.partner = null; S.chat.msgs = []; S.chat.typing = false; }
async function markRoomRead() {
  const p = S.chat.partner; if (!p || document.hidden || S.tab !== 'chat') return;
  const c = S.convs.find(c => c.partner_id === p);
  if (!c?.unread && !S.chat.msgs.some(m => m.sender_id === p && !m.read_at)) return;
  if (c) c.unread = 0;
  S.chat.msgs.forEach(m => { if (m.sender_id === p) m.read_at ||= new Date().toISOString(); });
  renderBadges(); $$('.conv.on .unread').forEach(u => u.remove());
  try { await api.markMessagesRead(p); } catch { /* 다음에 다시 */ }
}
function upsertConv(m, incomingUnread = false) {
  const partner = m.sender_id === S.me.id ? m.recipient_id : m.sender_id;
  let c = S.convs.find(c => c.partner_id === partner);
  if (!c) { c = { partner_id: partner, unread: 0 }; S.convs.push(c); }
  if (!c.last_at || new Date(m.created_at) >= new Date(c.last_at)) Object.assign(c, { last_body: m.body, last_at: m.created_at, last_from_me: m.sender_id === S.me.id });
  if (incomingUnread) c.unread = (c.unread || 0) + 1;
}
function removeMsg(id) {
  const had = S.chat.msgs.some(m => m.id === id);
  S.chat.msgs = S.chat.msgs.filter(m => m.id !== id);
  if (had) drawMsgs();
  api.conversations().then(c => { S.convs = c; if (S.tab === 'chat') renderChatListOnly(); renderBadges(); }).catch(() => {});
}
function renderChatListOnly() {
  // 방을 다시 그리면 입력 중이던 글이 사라지므로, 목록만 갱신
  const input = $('#msgInput'); const keep = input?.value; const focused = document.activeElement === input;
  const scroll = $('#msgs')?.scrollTop;
  renderChat();
  if (input && $('#msgInput')) { $('#msgInput').value = keep; $('#msgInput').dispatchEvent(new Event('input')); if (focused) $('#msgInput').focus(); }
  if (scroll != null && $('#msgs')) $('#msgs').scrollTop = scroll;
}
function pickFriend() {
  const people = others();
  const body = openModal(`<h2>누구와 이야기할까요?</h2>
    <input class="input" id="pfq" placeholder="이름으로 찾기" style="margin:6px 0 12px">
    <div style="display:grid;gap:6px;max-height:50vh;overflow:auto">${people.map(p => `<button class="conv" data-pick="${esc(p.id)}" data-name="${esc(p.display_name.toLowerCase())}">${avatar(p)}<span class="meta"><span class="name">${esc(p.display_name)}</span><span class="last">${esc(p.bio || '')}</span></span></button>`).join('') || '<p class="empty">아직 다른 친구가 없어요</p>'}</div>`);
  $('#pfq', body).addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); $$('[data-pick]', body).forEach(b => { b.hidden = q && !b.dataset.name.includes(q); }); });
  $$('[data-pick]', body).forEach(b => b.addEventListener('click', () => { closeModal(); openChat(b.dataset.pick); }));
}
function poke(to, el) {
  if (!isActive()) return toast('법정대리인 동의가 확인되면 보낼 수 있어요', 'moon');
  if (!S.online.has(to)) return toast(`${esc(person(to).display_name)}님은 지금 정원에 없어요. 꽃이나 편지를 남겨 보세요`, 'moon');
  S.live?.poke(to, 'snow');
  const r = el.getBoundingClientRect();
  burst(['snow', 'snow', 'sparkle'], r.left + r.width / 2, r.top, 10, 100);
  toast(`<b>${esc(person(to).display_name)}</b>님에게 눈뭉치를 던졌어요!`, 'snowflake');
}

/* ================= 친구들 ================= */
function renderFriends() {
  const el = $('#tab-friends');
  const q = S.friendQuery.toLowerCase();
  const list = others().filter(p => !q || p.display_name.toLowerCase().includes(q))
    .sort((a, b) => (S.online.has(b.id) - S.online.has(a.id)) || a.display_name.localeCompare(b.display_name, 'ko'));
  el.innerHTML = `
    <div class="section-title"><h2>정원의 친구들</h2><p>${others().length}명 · 지금 ${others().filter(p => S.online.has(p.id)).length}명이 정원에 있어요</p></div>
    <input class="input search" id="fq" placeholder="이름으로 찾기" value="${esc(S.friendQuery)}">
    ${list.length ? `<div class="friends">${list.map(p => `
      <div class="card friend">
        <div class="friend-top">${avatar(p)}<div><b>${esc(p.display_name)}</b><small>${S.online.has(p.id) ? '<i class="on-dot"></i>지금 정원에 있어요' : '최근 접속 ' + ago(p.last_seen_at)}</small></div></div>
        <p class="bio">${esc(p.bio || '')}</p>
        <div class="friend-actions">
          <button class="mini lav" data-a="letter" data-id="${esc(p.id)}">${ic('mail', 15, GIFTS.letter.color)} 편지</button>
          <button class="mini butter" data-a="chat" data-id="${esc(p.id)}">${ic('chat', 15)} 대화</button>
          <button class="mini pink" data-a="flower" data-id="${esc(p.id)}" title="꽃 보내기" aria-label="꽃 보내기">${ic('flower', 16, GIFTS.flower.color)}</button>
          <button class="mini" data-a="rainbow" data-id="${esc(p.id)}" title="무지개 보내기" aria-label="무지개 보내기">${ic('rainbow', 16, GIFTS.rainbow.color)}</button>
          <button class="mini pink" data-a="heart" data-id="${esc(p.id)}" title="하트 보내기" aria-label="하트 보내기">${ic('heart', 16, GIFTS.heart.color)}</button>
          <button class="mini mint" data-a="poke" data-id="${esc(p.id)}" title="눈뭉치 던지기" aria-label="눈뭉치 던지기">${ic('snowflake', 16, '#4fae86')}</button>
        </div>
      </div>`).join('')}</div>` : `<div class="empty card"><b>${ic('users', 40)}</b>${q ? '찾는 친구가 없어요' : '아직 다른 친구가 없어요. 주소를 공유해 친구를 초대해 보세요!'}
        <br><button class="btn sm" style="margin-top:12px" id="shareBtn">${ic('link', 15)} 초대 링크 복사</button></div>`}`;
  const fq = $('#fq', el);
  fq.addEventListener('input', () => { S.friendQuery = fq.value; const pos = fq.selectionStart; renderFriends(); const n = $('#fq'); n.focus(); n.setSelectionRange(pos, pos); });
  $('#shareBtn', el)?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname); toast('주소를 복사했어요', 'link'); } catch { prompt('주소를 복사해 주세요', location.origin + location.pathname); } });
  $$('[data-a]', el).forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.id, a = b.dataset.a;
    if (a === 'letter') { S.write = { ...S.write, to: id, kind: 'letter', style: PAPERS[S.write.style] ? S.write.style : 'snow' }; setTab('write'); }
    else if (a === 'chat') openChat(id);
    else if (a === 'poke') poke(id, b);
    else quickGift(id, a, b);
  }));
}

/* ================= 내 정보 ================= */
function openMe() {
  const p = S.profile;
  const body = openModal(`
    <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px">${avatar(p, '')}<div><h2 style="margin:0">${esc(p.display_name)}</h2><small style="color:var(--ink-faint)">${esc(S.me.email || '')}</small></div></div>
    <form class="form-grid" id="meForm">
      <div class="field"><label for="mName">이름</label><input class="input" id="mName" maxlength="30" value="${esc(p.display_name)}" required></div>
      <div class="field"><label for="mBio">한 줄 소개</label><input class="input" id="mBio" maxlength="80" value="${esc(p.bio || '')}" placeholder="예) 귤 까먹으며 겨울잠 준비 중"></div>
      <p class="err" id="mErr"></p>
      <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap">
        <div style="display:flex;gap:8px"><button type="button" class="btn ghost sm" id="mOut">로그아웃</button><button type="button" class="btn ghost sm" id="mLeave" style="color:#d6456e">회원 탈퇴</button></div>
        <button class="btn">저장</button>
      </div>
    </form>`);
  $('#meForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    try {
      S.profile = await api.updateProfile({ display_name: $('#mName', body).value.trim(), bio: $('#mBio', body).value.trim() || null });
      S.people.set(S.profile.id, S.profile); renderMe(); render(); closeModal(); toast('저장했어요', 'check');
    } catch (ex) { $('#mErr', body).textContent = ex.message; }
  });
  $('#mOut', body).addEventListener('click', async () => { await api.signOut(); location.href = location.pathname; });
  $('#mLeave', body).addEventListener('click', async () => {
    const ok = prompt('탈퇴하면 이 서비스의 프로필, 주고받은 편지·선물, 메시지가 모두 삭제되고 되돌릴 수 없어요.\n계속하려면 "탈퇴"라고 입력해 주세요.');
    if (ok !== '탈퇴') return;
    try { await api.leave(); alert('탈퇴가 완료되었어요. 그동안 고마웠어요'); location.href = location.pathname; }
    catch (ex) { $('#mErr', body).textContent = '탈퇴하지 못했어요: ' + ex.message; }
  });
}
$('#meBtn').addEventListener('click', openMe);

/* ================= 실시간 ================= */
async function goLive() {
  S.live = await api.live({
    letter(l) {
      if (S.letters.some(x => x.id === l.id)) return;
      S.letters.unshift(l);
      if (!S.people.has(l.sender_id)) refreshPeople();
      const who = esc(person(l.sender_id).display_name);
      chime();
      toast(`<b>${who}</b>님이 ${esc(josa(giftLabel(l), '을/를'))} 보냈어요`, giftIcon(l, 20), () => openLetter(l.id));
      burst(giftFx(l), innerWidth - 120, 110, 12, 110);
      if (S.tab === 'garden' || S.tab === 'mailbox') render(); else renderBadges();
    },
    letterUpdate(l) { const x = S.letters.find(y => y.id === l.id); if (x) { x.read_at = l.read_at; if (S.tab === 'mailbox') renderMailbox(); } },
    message(m) {
      const mine = m.sender_id === S.me.id;
      const partner = mine ? m.recipient_id : m.sender_id;
      if (S.chat.partner === partner) {
        if (S.chat.msgs.some(x => x.id === m.id)) return;
        if (mine && S.chat.msgs.some(x => x.pending && x.body === m.body)) return; // 낙관적 전송분이 곧 교체됨
        S.chat.msgs.push(m);
        if (!mine) { S.chat.typing = false; }
        drawMsgs();
      }
      const roomVisible = S.chat.partner === partner && S.tab === 'chat' && !document.hidden;
      upsertConv(m, !mine && !roomVisible);
      if (!mine) {
        if (!S.people.has(m.sender_id)) refreshPeople();
        if (roomVisible) markRoomRead();
        else { chime(); toast(`<b>${esc(person(m.sender_id).display_name)}</b><br>${esc(m.body.slice(0, 60))}`, 'chat', () => openChat(m.sender_id)); }
      }
      if (S.tab === 'chat') renderChatListOnly(); else renderBadges();
    },
    messageUpdate(m) {
      const x = S.chat.msgs.find(y => y.id === m.id);
      if (x && x.read_at !== m.read_at) { x.read_at = m.read_at; drawMsgs(); }
    },
    messageDelete(old) { if (old?.id) removeMsg(old.id); },
    profile(p) {
      if (!p) return refreshPeople();
      S.people.set(p.id, { ...S.people.get(p.id), ...p });
      if (p.id === S.me.id) { S.profile = { ...S.profile, ...p }; renderMe(); }
      if (S.tab === 'friends') renderFriends();
    },
    presence(set) {
      const before = S.online; S.online = set;
      const joined = [...set].filter(id => !before.has(id) && id !== S.me.id && before.size);
      joined.slice(0, 2).forEach(id => S.people.has(id) && toast(`<b>${esc(person(id).display_name)}</b>님이 정원에 들어왔어요`, 'users'));
      if (S.tab === 'friends') renderFriends();
      if (S.tab === 'chat' && $('#roomStatus') && S.chat.partner) {
        const p = person(S.chat.partner);
        $('#roomStatus').textContent = set.has(p.id) ? '지금 정원에 있어요' : '최근 접속 ' + ago(p.last_seen_at);
      }
    },
    poke(pl) {
      chime();
      burst(['snow', 'snow', 'dot', 'sparkle'], innerWidth / 2, innerHeight / 3, 24, 220);
      toast(`<b>${esc(person(pl.from).display_name)}</b>님이 눈뭉치를 던졌어요! 받아칠까요?`, 'snowflake', () => openChat(pl.from));
    },
  });
}
async function refreshPeople() {
  const list = await api.profiles();
  S.people = new Map(list.map(p => [p.id, p]));
  render();
}

/* ================= 시작 ================= */
async function start() {
  if (S.started) return;
  S.started = true;
  $('#landing').hidden = true;
  $('#app').hidden = false;
  if (/[?&]code=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
  try {
    S.profile = await api.myProfile();
    if (!S.profile) S.profile = await onboarding();
    renderMe();
    const [people, letters, convs] = await Promise.all([api.profiles(), api.letters(), api.conversations()]);
    S.people = new Map(people.map(p => [p.id, p]));
    S.letters = letters; S.convs = convs;
    setTab(location.hash.slice(1) || 'garden', false);
    goLive().catch(e => console.warn('realtime', e));
    api.touch();
    setInterval(() => api.touch(), 5 * 60 * 1000);
    const unread = letters.filter(l => l.recipient_id === S.me.id && !l.read_at).length;
    if (unread) setTimeout(() => toast(`읽지 않은 편지가 <b>${unread}통</b> 있어요`, 'mail', () => setTab('mailbox')), 600);
  } catch (e) {
    console.error(e);
    toast('정원을 불러오지 못했어요. 잠시 후 새로고침해 주세요.<br><small>' + esc(e.message || e) + '</small>', 'alert');
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.started) markRoomRead(); });

async function init() {
  snow();
  let lastWarn = 0;
  enableCopyProtection(() => { if (Date.now() - lastWarn > 3000) { lastWarn = Date.now(); toast('이 정원의 글과 그림은 복사할 수 없어요', 'lock'); } });
  const demo = new URLSearchParams(location.search).has('demo');
  try { api = demo ? createDemoApi() : await createSupabaseApi(); }
  catch (e) { $('#landing').hidden = false; toast('서버에 연결하지 못했어요: ' + esc(e.message), 'alert'); return; }
  S.me = await api.session();
  api.onAuth(u => {
    if (u && !S.started) { S.me = u; start(); }
    if (!u && S.started) location.reload();
  });
  if (S.me) start();
  else {
    $('#landing').hidden = false;
    const gb = $('#googleBtn');
    gb.addEventListener('click', async () => {
      gb.disabled = true;
      const { error } = (await api.signIn()) || {};
      if (error) { gb.disabled = false; toast('로그인하지 못했어요: ' + esc(error.message), 'alert'); }
    });
  }
}
init();
