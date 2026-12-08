// 캘린더 도우미: 날짜 계산, 한국어 일정 문장 읽기(/일정추가), 공휴일
const pad = n => String(n).padStart(2, '0');
export const WD = ['일', '월', '화', '수', '목', '금', '토'];
/** Date → 'YYYY-MM-DD' (기기 시간대 기준) */
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** 'YYYY-MM-DD' → Date (그날 0시) */
export const fromYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const valid = (y, m, d) => { const x = new Date(y, m - 1, d); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d ? x : null; };

/** '19:30:00' → '오후 7:30' */
export function fmtTime(at) {
  if (!at) return '';
  const [h, m] = at.split(':').map(Number);
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(m)}`;
}
/** 일정 날짜 글자: '12월 24일(목) 오후 7:30' (올해가 아니면 연도도) */
export function fmtDay(day, at = null, now = new Date()) {
  const d = fromYmd(day);
  return `${d.getFullYear() !== now.getFullYear() ? d.getFullYear() + '년 ' : ''}${d.getMonth() + 1}월 ${d.getDate()}일(${WD[d.getDay()]})${at ? ' ' + fmtTime(at) : ''}`;
}
/** 오늘 기준 며칠 남았는지: '오늘', '내일', 'D-3', '3일 전' */
export function dLabel(day, now = new Date()) {
  const n = Math.round((fromYmd(day) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400e3);
  return n === 0 ? '오늘' : n === 1 ? '내일' : n === 2 ? '모레' : n > 0 ? `D-${n}` : `${-n}일 전`;
}

/**
 * '/일정추가' 뒤의 글을 읽는다. 예)
 *   내일 저녁 7시 영화 · 12/24 19:00 크리스마스 파티 · 12월 31일 카운트다운 · 다음주 토요일 3시 반 스터디
 *   모레 오전 10시 병원 · 3일 뒤 시험 · 25일 월급날 · 2027-01-01 새해 첫 일출
 * 날짜를 못 찾으면 null. 시간은 없어도 된다(하루 종일).
 * 오전·오후 없이 1~7시라고 쓰면 오후로 본다 (7시 영화 → 19:00).
 */
export function parseKoEvent(text, now = new Date()) {
  let s = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let day = null, m;
  const take = re => { m = re.exec(s); if (m) s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); return m; };
  // 앞 글자 조건이 있는 패턴: (앞글자)(…) 로 잡고 앞글자는 남긴다 (iPhone 옛 Safari 는 lookbehind 를 못 읽는다)
  const takeAfter = re => { m = re.exec(s); if (m) { s = s.slice(0, m.index) + m[1] + ' ' + s.slice(m.index + m[0].length); m = [m[0], ...m.slice(2)]; } return m; };
  if (take(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/)) day = valid(+m[1], +m[2], +m[3]);
  else if (take(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/) || takeAfter(/(^|[^\d:])(\d{1,2})[/.](\d{1,2})(?![\d:])/)) {
    day = valid(today.getFullYear(), +m[1], +m[2]);
    if (day && day < today) day = valid(today.getFullYear() + 1, +m[1], +m[2]);
  } else if (take(/(오늘|내일|낼|모레|글피)/)) day = addDays(today, { 오늘: 0, 내일: 1, 낼: 1, 모레: 2, 글피: 3 }[m[1]]);
  else if (take(/(\d{1,3})\s*일\s*(?:뒤|후)/)) day = addDays(today, +m[1]);
  else if (take(/(이번\s*주|이번주|다음\s*주|담주|다다음\s*주)?\s*([월화수목금토일])(?:요일|욜)/)) {
    const want = WD.indexOf(m[2]), wk = (m[1] || '').replace(/\s/g, '');
    if (!wk) { day = addDays(today, (want - today.getDay() + 7) % 7); }
    else {
      const mon = addDays(today, -((today.getDay() + 6) % 7)); // 이번 주 월요일
      const plus = wk === '이번주' ? 0 : wk === '다다음주' ? 14 : 7;
      day = addDays(mon, plus + (want + 6) % 7);
    }
  } else if (takeAfter(/(^|[^\d:])(\d{1,2})\s*일(?![가-힣])/)) {
    day = valid(today.getFullYear(), today.getMonth() + 1, +m[1]);
    if (day && day < today) { const n = new Date(today.getFullYear(), today.getMonth() + 1, 1); day = valid(n.getFullYear(), n.getMonth() + 1, +m[1]); }
  }
  if (!day) return null;
  // 시간
  let at = null;
  if (take(/(오전|오후|아침|낮|점심|저녁|밤|새벽)?\s*(\d{1,2}):(\d{2})/) || take(/(오전|오후|아침|낮|점심|저녁|밤|새벽)?\s*(\d{1,2})\s*시\s*(?:(\d{1,2})\s*분|(반))?/)) {
    let h = +m[2]; const mi = m[4] ? 30 : +(m[3] || 0), p = m[1] || '';
    if (/오후|저녁|밤/.test(p) && h < 12) h += 12;
    else if (/낮|점심/.test(p) && h <= 6) h += 12;
    else if (/오전|아침|새벽/.test(p) && h === 12) h = 0;
    else if (!p && h >= 1 && h <= 7 && m[0].includes('시')) h += 12;
    if (h === 24) h = 0;
    if (h <= 23 && mi <= 59) at = `${pad(h)}:${pad(mi)}`;
  } else if (take(/정오/)) at = '12:00';
  else if (take(/자정/)) at = '00:00';
  const title = s.replace(/\s+/g, ' ').trim().replace(/^(?:에는|에|부터|까지)\s+/, '').replace(/^[,·\-:]+\s*/, '').trim().slice(0, 60);
  return { day: ymd(day), at, title };
}

// 공휴일 (양력 고정 + 2026·2027년 음력 공휴일과 대체공휴일)
const FIXED = { '01-01': '새해 첫날', '03-01': '삼일절', '05-05': '어린이날', '06-06': '현충일', '08-15': '광복절', '10-03': '개천절', '10-09': '한글날', '12-25': '크리스마스' };
const LUNAR = {
  '2026-02-16': '설날 연휴', '2026-02-17': '설날', '2026-02-18': '설날 연휴', '2026-03-02': '대체공휴일', '2026-05-24': '부처님오신날', '2026-05-25': '대체공휴일',
  '2026-08-17': '대체공휴일', '2026-09-24': '추석 연휴', '2026-09-25': '추석', '2026-09-26': '추석 연휴', '2026-10-05': '대체공휴일',
  '2027-02-06': '설날 연휴', '2027-02-07': '설날', '2027-02-08': '설날 연휴', '2027-02-09': '대체공휴일', '2027-05-13': '부처님오신날',
  '2027-08-16': '대체공휴일', '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴', '2027-10-04': '대체공휴일', '2027-10-11': '대체공휴일', '2027-12-27': '대체공휴일', '2026-06-03': '지방선거',
};
export const holidayOf = day => LUNAR[day] || FIXED[day.slice(5)] || '';
