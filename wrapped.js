// 올해의 정원 결산: 한 장짜리 카드를 캔버스에 그려 이미지로 저장할 수 있게 한다.
// 프로필 사진은 그리지 않는다 (다른 주소의 이미지를 그리면 캔버스를 저장할 수 없게 되므로 첫 글자로 대신).
import { ic } from './icons.js';
import { FLOWERS, FLOWER_KEYS } from './flowers.js';

export const WR_W = 1080, WR_H = 1350;
const WR_HAND = "'Gaegu', 'Gowun Dodum', cursive";
const WR_BODY = "'Gowun Dodum', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
const WR_INK = '#3f4470', WR_SOFT = '#8a8fb5', WR_BRAND = '#5b5fb3';
const WR_KINDS = [
  ['letter', '편지', 'mail', '#8a7bd8', '#e6defd'],
  ['flower', '꽃', 'flower', '#e77fa6', '#ffd9e6'],
  ['rainbow', '무지개', 'rainbow', '#6f9be8', '#cfe2ff'],
  ['heart', '하트', 'heart', '#f0739a', '#ffe2cf'],
];

function wrIcon(name, color, size) {
  const svg = ic(name, size, color).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace('stroke="currentColor"', `stroke="${color}"`);
  return new Promise(res => {
    const img = new Image();
    img.onload = () => res(img); img.onerror = () => res(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
function wrRr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
function wrCard(c, x, y, w, h) {
  c.save(); c.shadowColor = 'rgba(90,105,170,.16)'; c.shadowBlur = 30; c.shadowOffsetY = 10;
  wrRr(c, x, y, w, h, 36); c.fillStyle = 'rgba(255,255,255,.86)'; c.fill(); c.restore();
}
function wrText(c, s, x, y, font, color, align = 'left', maxW) {
  c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic';
  if (maxW) { let t = s; while (c.measureText(t).width > maxW && t.length > 1) t = t.slice(0, -1); if (t !== s) s = t.slice(0, -1) + '…'; }
  c.fillText(s, x, y);
}
function wrSeeded(n) { let s = n; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }

/** data: mg_wrapped 결과, who: { name, friend: { name, color } | null } */
export async function drawWrapped(data, who) {
  await Promise.all([`700 80px Gaegu`, `40px 'Gowun Dodum'`].map(f => document.fonts?.load(f).catch(() => null)));
  const cv = document.createElement('canvas'); cv.width = WR_W; cv.height = WR_H;
  const c = cv.getContext('2d');

  // 배경: 겨울 파스텔 + 눈
  const bg = c.createLinearGradient(0, 0, WR_W * .4, WR_H);
  bg.addColorStop(0, '#dfe8fb'); bg.addColorStop(.55, '#ece6fd'); bg.addColorStop(1, '#fde8f1');
  c.fillStyle = bg; c.fillRect(0, 0, WR_W, WR_H);
  for (const [x, y, r, col] of [[130, 120, 260, 'rgba(255,255,255,.55)'], [980, 300, 220, 'rgba(255,217,230,.55)'], [120, 1250, 240, 'rgba(207,226,255,.6)']]) {
    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, WR_W, WR_H);
  }
  const rnd = wrSeeded(data.year);
  c.fillStyle = 'rgba(255,255,255,.9)';
  for (let i = 0; i < 70; i++) { c.beginPath(); c.arc(rnd() * WR_W, rnd() * WR_H, 2 + rnd() * 5, 0, Math.PI * 2); c.fill(); }

  // 제목
  wrText(c, 'Memory Garden', WR_W / 2, 92, `700 42px ${WR_HAND}`, '#8a86c9', 'center');
  wrText(c, String(data.year), WR_W / 2, 238, `700 168px ${WR_HAND}`, WR_BRAND, 'center');
  wrText(c, `${who.name}의 정원 결산`, WR_W / 2, 306, `44px ${WR_BODY}`, WR_INK, 'center', 900);

  // 받은·보낸 마음 2×2
  const imgs = await Promise.all(WR_KINDS.map(k => wrIcon(k[2], k[3], 56)));
  const tw = (WR_W - 140 - 30) / 2, th = 190;
  WR_KINDS.forEach(([k, name, , color, tint], i) => {
    const x = 70 + (i % 2) * (tw + 30), y = 350 + Math.floor(i / 2) * (th + 26);
    wrCard(c, x, y, tw, th);
    c.fillStyle = tint; c.beginPath(); c.arc(x + 88, y + th / 2, 52, 0, Math.PI * 2); c.fill();
    if (imgs[i]) c.drawImage(imgs[i], x + 60, y + th / 2 - 28, 56, 56);
    wrText(c, String(data.got?.[k] || 0), x + 168, y + 104, `700 88px ${WR_HAND}`, color);
    wrText(c, `받은 ${name}`, x + 170, y + 146, `32px ${WR_BODY}`, WR_INK);
    wrText(c, `보낸 ${data.sent?.[k] || 0}`, x + tw - 30, y + 58, `28px ${WR_BODY}`, WR_SOFT, 'right');
  });

  // 가장 많이 이야기한 친구
  let y = 782;
  wrCard(c, 70, y, WR_W - 140, 160);
  if (who.friend) {
    c.fillStyle = who.friend.color; c.beginPath(); c.arc(160, y + 80, 52, 0, Math.PI * 2); c.fill();
    wrText(c, (who.friend.name || '?').trim().slice(0, 1), 160, y + 98, `700 50px ${WR_BODY}`, '#fff', 'center');
    wrText(c, '가장 많이 이야기한 친구', 240, y + 62, `30px ${WR_BODY}`, WR_SOFT);
    wrText(c, who.friend.name, 240, y + 120, `700 56px ${WR_HAND}`, WR_INK, 'left', 480);
    wrText(c, `${data.top[0].n.toLocaleString('ko-KR')}`, WR_W - 110, y + 100, `700 72px ${WR_HAND}`, '#e77fa6', 'right');
    wrText(c, '개의 메시지', WR_W - 110, y + 138, `26px ${WR_BODY}`, WR_SOFT, 'right');
  } else {
    wrText(c, '올해는 편지와 선물로 마음을 나눴어요', WR_W / 2, y + 92, `34px ${WR_BODY}`, WR_INK, 'center');
  }

  // 가장 따뜻했던 달 / 함께한 친구
  y = 968;
  const months = data.months || [];
  const best = months.reduce((b, n, i) => (n > (months[b] || 0) ? i : b), -1);
  const hw = (WR_W - 140 - 30) / 2;
  wrCard(c, 70, y, hw, 140); wrCard(c, 70 + hw + 30, y, hw, 140);
  wrText(c, '가장 따뜻했던 달', 70 + 40, y + 56, `30px ${WR_BODY}`, WR_SOFT);
  wrText(c, best >= 0 && months[best] > 0 ? `${best + 1}월` : '-', 70 + 40, y + 118, `700 62px ${WR_HAND}`, '#6f9be8');
  // 달별 막대
  const max = Math.max(1, ...months);
  months.forEach((n, i) => {
    const bh = 6 + 64 * n / max, bx = 70 + hw - 40 - (12 - i) * 15;
    wrRr(c, bx, y + 112 - bh, 10, bh, 5); c.fillStyle = i === best ? '#6f9be8' : '#d6def5'; c.fill();
  });
  wrText(c, '마음을 나눈 친구', 70 + hw + 70, y + 56, `30px ${WR_BODY}`, WR_SOFT);
  wrText(c, `${data.friends || 0}명`, 70 + hw + 70, y + 118, `700 62px ${WR_HAND}`, '#4fae86');
  wrText(c, `메시지 ${(data.messages || 0).toLocaleString('ko-KR')} · 사진 ${data.photos || 0}`, WR_W - 110, y + 116, `26px ${WR_BODY}`, WR_SOFT, 'right');

  // 꽃 도감
  y = 1134;
  wrCard(c, 70, y, WR_W - 140, 150);
  const have = new Set(data.flowers || []);
  const got = FLOWER_KEYS.filter(k => have.has(k)).length;
  wrText(c, '꽃 도감', 110, y + 54, `30px ${WR_BODY}`, WR_SOFT);
  wrText(c, `${got} / ${FLOWER_KEYS.length}`, WR_W - 110, y + 56, `700 44px ${WR_HAND}`, '#e77fa6', 'right');
  const fl = await Promise.all(FLOWER_KEYS.map(k => wrIcon('flower', have.has(k) ? FLOWERS[k].ink : '#c9cde0', 52)));
  const step = (WR_W - 220) / FLOWER_KEYS.length;
  fl.forEach((img, i) => {
    const cx = 110 + step * i + step / 2;
    if (have.has(FLOWER_KEYS[i])) { c.fillStyle = '#fff1f6'; c.beginPath(); c.arc(cx, y + 104, 32, 0, Math.PI * 2); c.fill(); }
    if (img) c.drawImage(img, cx - 26, y + 78, 52, 52);
  });

  wrText(c, `${data.year}년의 마지막 겨울, 고마웠어요`, WR_W / 2, WR_H - 26, `28px ${WR_BODY}`, WR_SOFT, 'center');
  return cv;
}

/** 화면에 읽어 줄 요약 (대체 텍스트) */
export function wrappedSummary(data, friendName) {
  const n = k => data.got?.[k] || 0;
  return `${data.year}년 정원 결산. 받은 편지 ${n('letter')}, 꽃 ${n('flower')}, 무지개 ${n('rainbow')}, 하트 ${n('heart')}.` +
    (friendName ? ` 가장 많이 이야기한 친구 ${friendName}.` : '') +
    ` 마음을 나눈 친구 ${data.friends || 0}명, 꽃 도감 ${(data.flowers || []).filter(k => FLOWERS[k]).length}종.`;
}
