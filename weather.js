// 실시간 정원: 시간대(낮·밤), 날씨(비·눈), 반딧불. 설정은 이 기기(localStorage)에만 저장된다.
export const CITIES = {
  seoul: ['서울', 37.57, 126.98], incheon: ['인천', 37.46, 126.71], suwon: ['수원', 37.26, 127.03],
  chuncheon: ['춘천', 37.88, 127.73], gangneung: ['강릉', 37.75, 128.88], daejeon: ['대전', 36.35, 127.38],
  cheongju: ['청주', 36.64, 127.49], jeonju: ['전주', 35.82, 127.15], gwangju: ['광주', 35.16, 126.85],
  daegu: ['대구', 35.87, 128.6], ulsan: ['울산', 35.54, 129.31], busan: ['부산', 35.18, 129.08], jeju: ['제주', 33.5, 126.53],
};
export const WX_NAMES = { clear: '맑음', cloudy: '흐림', rain: '비', snow: '눈' };
export const PHASE_NAMES = { dawn: '새벽', day: '낮', dusk: '노을', night: '밤' };
const SET_KEY = 'mg-settings', WX_KEY = 'mg-weather';
const SET_DEFAULT = { fireflies: true, weather: 'auto', city: 'seoul', time: 'auto', bgSnow: true, nav: 'side', countdown: true, sound: true, notify: false, notifyPreview: true, season: 'auto', theme: 'light', perf: 'auto', calOpen: true };

export function loadSettings() {
  try { return { ...SET_DEFAULT, ...JSON.parse(localStorage.getItem(SET_KEY) || '{}') }; } catch { return { ...SET_DEFAULT }; }
}
export function saveSettings(s) { try { localStorage.setItem(SET_KEY, JSON.stringify(s)); } catch { /* 저장 불가 환경 */ } }

export const SEASON_NAMES = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' };
/** 계절: 자동이면 한국 시간 기준 달로 (3~5월 봄, 6~8월 여름, 9~11월 가을, 12~2월 겨울) */
export function seasonOf(set, d = new Date()) {
  if (SEASON_NAMES[set.season]) return set.season;
  const m = new Date(d.getTime() + 9 * 3600e3).getUTCMonth() + 1;
  return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
}

export function phaseOf(set, d = new Date()) {
  if (set.time === 'day') return 'day';
  if (set.time === 'night') return 'night';
  const h = d.getHours() + d.getMinutes() / 60;
  return h >= 5 && h < 7 ? 'dawn' : h >= 7 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night';
}

// WMO 날씨 코드 → 정원 날씨
const wmo = c => (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow'
  : (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95 ? 'rain'
  : c >= 2 ? 'cloudy' : 'clear';

/** 선택한 지역의 현재 날씨 (Open-Meteo, 위치 정보 없이 도시 좌표만 사용, 15분 캐시) */
export async function currentWeather(set) {
  if (set.weather !== 'auto') return set.weather;
  const city = CITIES[set.city] ? set.city : 'seoul';
  try {
    const c = JSON.parse(localStorage.getItem(WX_KEY) || 'null');
    if (c && c.city === city && Date.now() - c.at < 15 * 60000) return c.wx;
  } catch { /* 캐시 없음 */ }
  const [, lat, lon] = CITIES[city];
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code&timezone=auto`, { signal: ctl.signal, referrerPolicy: 'no-referrer', credentials: 'omit' });
    clearTimeout(t);
    const wx = wmo(+(await r.json())?.current?.weather_code || 0);
    try { localStorage.setItem(WX_KEY, JSON.stringify({ city, at: Date.now(), wx })); } catch { /* 무시 */ }
    return wx;
  } catch { return 'clear'; }
}

/** 정원 위 캔버스(#gardenSky)에 비·눈·반딧불을 그린다. 정원이 다시 그려져도 계속 동작 */
export function startSkyFx(getState) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let canvas = null, W = 0, H = 0, parts = [], kind = '', last = 0;
  // 반딧불 빛: 한 번만 그려 두고 찍는다 (매 장면마다 그라디언트를 만들지 않게)
  const glowSprite = document.createElement('canvas'); glowSprite.width = glowSprite.height = 18;
  { const g = glowSprite.getContext('2d'), gr = g.createRadialGradient(9, 9, 0, 9, 9, 9);
    gr.addColorStop(0, 'rgba(240,255,150,1)'); gr.addColorStop(.35, 'rgba(210,255,120,.45)'); gr.addColorStop(1, 'rgba(210,255,120,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 18, 18); }
  const make = (k, n) => Array.from({ length: n }, () => spawn(k, true));
  function spawn(k, anyY) {
    const y = anyY ? Math.random() * H : -10;
    if (k === 'rain') return { x: Math.random() * W, y, v: 7 + Math.random() * 5, l: 10 + Math.random() * 10 };
    if (k === 'snow') return { x: Math.random() * W, y, v: .5 + Math.random() * 1.1, r: 1.5 + Math.random() * 2.5, w: Math.random() * 6 };
    if (k === 'petal' || k === 'leaf') return { x: Math.random() * W, y, v: .45 + Math.random() * .7, r: (k === 'leaf' ? 5 : 4) + Math.random() * 3, w: Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - .5) * .05, c: k === 'leaf' ? ['#f2a65a', '#e8794f', '#f5c45e', '#d9673f'][Math.random() * 4 | 0] : ['#ffc6d9', '#ffb3cc', '#ffe0ea'][Math.random() * 3 | 0] };
    if (k === 'spark') return { x: Math.random() * W, y: Math.random() * H * .7, f: Math.random() * 6, s: .02 + Math.random() * .03, r: 2 + Math.random() * 2.5 };
    return { x: Math.random() * W, y: H * (.35 + Math.random() * .6), a: Math.random() * 6, s: .2 + Math.random() * .4, f: Math.random() * 6 };
  }
  // 정원 캔버스가 화면에 있을 때만 그린다. 없거나 숨겨져 있으면 0.5초마다 확인만 한다
  function next(drawing) { if (reduce) return; if (drawing) requestAnimationFrame(tick); else { last = 0; setTimeout(() => requestAnimationFrame(tick), 500); } }
  function tick(t) {
    const el = document.getElementById('gardenSky');
    const st = getState();
    const r = el && !document.hidden && !st.paused ? el.getBoundingClientRect() : null;
    const c = r && r.height && r.bottom > 0 && r.top < innerHeight ? el : null; // 스크롤해서 안 보이면 쉰다
    if (!c) return next(false);
    const gap = st.lite ? 33 : 15;
    if (last && t - last < gap) return next(true);
    const dt = last ? Math.min(3, (t - last) / 16.7) : 1; last = t;
    // 날씨(비·눈)가 있으면 날씨가 먼저, 없으면 계절 입자(봄 꽃잎, 여름 반짝임, 가을 낙엽, 겨울 가는 눈)
    const seasonK = { spring: 'petal', summer: 'spark', autumn: 'leaf', winter: 'snow' }[st.season] || '';
    const sky = st.wx === 'rain' || st.wx === 'snow' ? st.wx : seasonK ? seasonK + '~' : '';
    const want = [sky, st.fireflies ? 'fly' : '', st.lite ? 'lite' : ''].join('+');
    if (c && (c !== canvas || c.clientWidth !== W || want !== kind)) {
      canvas = c; W = c.width = c.clientWidth; H = c.height = c.clientHeight; kind = want;
      let [w, f, lt] = want.split('+');
      const light = w.endsWith('~'); w = w.replace('~', '');
      const n0 = !w ? 0 : light ? Math.round(W / (w === 'spark' ? 40 : w === 'snow' ? 30 : 34)) : Math.round(W / (w === 'rain' ? 6 : 9));
      const n = lt ? Math.round(n0 * .5) : n0;
      parts = [...make(w, n).map(p => ({ ...p, k: w })),
        ...(f ? make('fly', lt ? 8 : 14).map(p => ({ ...p, k: 'fly' })) : [])];
    }
    if (kind.replace(/\+/g, '').replace('lite', '')) {
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        if (p.k === 'rain') {
          p.y += p.v * dt; p.x -= p.v * .15 * dt;
          if (p.y > H) Object.assign(p, spawn('rain', false));
          ctx.strokeStyle = 'rgba(120,150,210,.45)'; ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.l * .15, p.y - p.l); ctx.stroke();
        } else if (p.k === 'snow') {
          p.y += p.v * dt; p.w += .02 * dt; p.x += Math.sin(p.w) * .5 * dt;
          if (p.y > H + 4) Object.assign(p, spawn('snow', false));
          ctx.fillStyle = 'rgba(255,255,255,.95)';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        } else if (p.k === 'petal' || p.k === 'leaf') {
          p.y += p.v * dt; p.w += .015 * dt; p.x += (Math.sin(p.w) * .7 + (p.k === 'leaf' ? -.15 : .1)) * dt; p.rot += (p.vr + Math.sin(p.w) * .01) * dt;
          if (p.y > H + 8 || p.x < -10 || p.x > W + 10) Object.assign(p, spawn(p.k, false));
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c; ctx.globalAlpha = .85;
          ctx.beginPath();
          if (p.k === 'petal') ctx.ellipse(0, 0, p.r, p.r * .62, 0, 0, Math.PI * 2);
          else { ctx.moveTo(0, -p.r); ctx.quadraticCurveTo(p.r, 0, 0, p.r); ctx.quadraticCurveTo(-p.r, 0, 0, -p.r); }
          ctx.fill(); ctx.restore();
        } else if (p.k === 'spark') {
          p.f += p.s * dt; const a = Math.max(0, Math.sin(p.f));
          if (p.f > Math.PI * 2) Object.assign(p, spawn('spark', true));
          ctx.save(); ctx.translate(p.x, p.y); ctx.globalAlpha = a * .9; ctx.fillStyle = '#ffd66b';
          ctx.beginPath(); for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.lineTo(0, p.r * 2.2); ctx.lineTo(p.r * .35, p.r * .35); } ctx.fill(); ctx.restore();
        } else {
          p.a += (.01 + Math.random() * .02) * dt; p.f += .05 * dt;
          p.x += Math.cos(p.a) * p.s * dt; p.y += Math.sin(p.a * 1.3) * p.s * .7 * dt;
          if (p.x < 0) p.x = W; if (p.x > W) p.x = 0; if (p.y < H * .25) p.y = H * .25; if (p.y > H) p.y = H * .3;
          const glow = .35 + .65 * Math.abs(Math.sin(p.f));
          ctx.globalAlpha = glow; ctx.drawImage(glowSprite, p.x - 9, p.y - 9); ctx.globalAlpha = 1;
        }
      }
    } else c.getContext('2d').clearRect(0, 0, W, H);
    next(true);
  }
  requestAnimationFrame(tick);
}
