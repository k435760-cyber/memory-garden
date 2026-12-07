// 손글씨 편지: 캔버스에 그린 획을 작은 JSON({v,w,h,s:[{c,w,p:[x,y,...]}]}) 으로 저장하고 다시 그린다
import { ic } from './icons.js';

export const INK_COLORS = ['#3a4166', '#e77fa6', '#6f9be8', '#4fae86', '#a98be8', '#e0a23a', '#ffffff'];
const INK_W = 600, INK_H = 400, INK_MAX = 120000;

function strokePath(ctx, st) {
  const p = st.p;
  ctx.strokeStyle = st.c; ctx.fillStyle = st.c; ctx.lineWidth = st.w;
  if (p.length < 4) { ctx.beginPath(); ctx.arc(p[0], p[1], st.w / 2, 0, Math.PI * 2); ctx.fill(); return; }
  ctx.beginPath(); ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length - 2; i += 2) ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
  ctx.lineTo(p[p.length - 2], p[p.length - 1]);
  ctx.stroke();
}

/** 저장된 손글씨를 캔버스에 그린다 */
export function drawInk(canvas, data) {
  if (!canvas) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = INK_W * dpr; canvas.height = INK_H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, INK_W, INK_H);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const st of data?.s || []) if (st?.p?.length >= 2) strokePath(ctx, st);
}

const inkValid = d => d && Array.isArray(d.s) && d.s.length > 0;
export const inkEmpty = d => !inkValid(d);

/** 손글씨 패드. el 안에 도구막대와 캔버스를 만들고, 바뀔 때마다 onChange(data) */
export function createInkPad(el, initial, onChange, confirmClear = async () => true) {
  let data = inkValid(initial) ? JSON.parse(JSON.stringify(initial)) : { v: 1, w: INK_W, h: INK_H, s: [] };
  let color = INK_COLORS[0], width = 4, cur = null, full = false;
  el.innerHTML = `
    <div class="ink-tools">
      <div class="ink-colors">${INK_COLORS.map((c, i) => `<button type="button" class="ink-c${i ? '' : ' on'}" data-c="${c}" style="background:${c}" aria-label="펜 색 ${i + 1}"></button>`).join('')}</div>
      <div class="ink-widths">${[2, 4, 8].map(w => `<button type="button" class="ink-w${w === 4 ? ' on' : ''}" data-w="${w}" aria-label="굵기 ${w}"><i style="width:${w + 2}px;height:${w + 2}px"></i></button>`).join('')}</div>
      <button type="button" class="mini" data-ink="undo" title="되돌리기" aria-label="되돌리기">${ic('undo', 15)}</button>
      <button type="button" class="mini" data-ink="clear" title="모두 지우기" aria-label="모두 지우기">${ic('eraser', 15)}</button>
    </div>
    <div class="ink-board"><canvas class="ink-canvas"></canvas><span class="ink-hint">여기에 손으로 써 보세요</span></div>
    <p class="ink-full" hidden>더 이상 쓸 공간이 없어요. 일부를 지워 주세요.</p>`;
  const cv = el.querySelector('canvas');
  const hint = el.querySelector('.ink-hint');
  const redraw = () => { drawInk(cv, data); hint.hidden = data.s.length > 0; };
  const changed = () => { redraw(); onChange?.(data.s.length ? data : null); };
  const pt = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * INK_W), Math.round((e.clientY - r.top) / r.height * INK_H)]; };

  cv.addEventListener('pointerdown', e => {
    if (full) return;
    e.preventDefault(); cv.setPointerCapture(e.pointerId);
    cur = { c: color, w: e.pointerType === 'pen' && e.pressure ? Math.max(1, Math.round(width * (0.6 + e.pressure))) : width, p: pt(e) };
    data.s.push(cur); redraw();
  });
  cv.addEventListener('pointermove', e => {
    if (!cur) return;
    const [x, y] = pt(e), p = cur.p;
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 2) return;
    p.push(x, y); redraw();
  });
  const end = () => {
    if (!cur) return;
    cur = null;
    full = JSON.stringify(data).length > INK_MAX;
    el.querySelector('.ink-full').hidden = !full;
    if (full) data.s.pop(); // 한도를 넘긴 마지막 획은 저장하지 않음
    full = false; changed();
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  el.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => { color = b.dataset.c; el.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b)); }));
  el.querySelectorAll('[data-w]').forEach(b => b.addEventListener('click', () => { width = +b.dataset.w; el.querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', x === b)); }));
  el.querySelector('[data-ink="undo"]').addEventListener('click', () => { data.s.pop(); el.querySelector('.ink-full').hidden = true; changed(); });
  el.querySelector('[data-ink="clear"]').addEventListener('click', async () => { if (!data.s.length || await confirmClear()) { data.s = []; changed(); } });
  redraw();
  return { data: () => (data.s.length ? data : null) };
}
