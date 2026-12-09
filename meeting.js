// 회의: 1:1 대화·단톡방에서 여는 회의
// · 안건(체크 목록) · 투표 · 회의록(함께 고치는 글)은 서버에 저장되고 실시간으로 맞춰진다
// · 화상·음성 통화는 브라우저끼리 직접 연결(WebRTC, 최대 6명)하고, 연결 신호만 회의 채널로 주고받는다
//   영상·음성은 서버에 저장하지 않는다
import { ic } from './icons.js';

const MEET_MAX_CALL = 6;
const MEET_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

export function setupMeetings(x) {
  const { S, $, $$, esc, toast, ask, openModal, closeModal, avatar, person, ago, errText, isOwner, groupOf, groupName, isBlocked, copyText } = x;
  const api = () => x.api();
  const me = () => S.me.id;

  const live = new Map();   // 방 키('g:<id>' 또는 상대 id) → 진행 중인 회의
  let V = null;             // 열려 있는 회의 화면 상태
  let call = null;          // 통화 상태 (회의 화면을 닫아도 이어진다)

  const keyOf = m => (m.group_id ? 'g:' + m.group_id : (m.a === me() ? m.b : m.a));
  const destKey = d => (d.group ? 'g:' + d.group : d.to);
  const roomLabel = m => (m.group_id ? groupName(groupOf(m.group_id) || { members: [] }) : person(m.a === me() ? m.b : m.a).display_name);
  const canEnd = m => !m.ended_at && (m.host === me() || !m.group_id || isOwner(groupOf(m.group_id)));
  const hm = d => new Date(d).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const shortName = id => (id === me() ? '나' : person(id).display_name);

  /* ---------- 방 안의 '회의 중' 띠 ---------- */
  function setLive(m) {
    const k = keyOf(m);
    if (m.ended_at) { if (live.get(k)?.id === m.id) live.delete(k); } else live.set(k, m);
  }
  async function loadRoom(dest) {
    try {
      const list = await api().meetings(dest);
      const k = destKey(dest);
      live.delete(k);
      list.filter(m => !m.ended_at).forEach(setLive);
      drawBar();
    } catch { /* 회의 목록은 없어도 대화는 된다 */ }
  }
  function curKey() { return S.chat.group ? 'g:' + S.chat.group : S.chat.partner; }
  function drawBar() {
    const bar = $('#meetBar'); if (!bar) return;
    const m = live.get(curKey());
    bar.hidden = !m;
    if (!m) { bar.innerHTML = ''; bar.dataset.call = ''; return; }
    const inCall = call?.meeting.id === m.id;
    bar.dataset.call = inCall ? '1' : '';
    bar.innerHTML = `<span class="mb-dot" aria-hidden="true"></span><span class="mb-text"><b>회의 중</b> ${esc(m.title)}</span>
      <button type="button" class="btn sm" data-meet-open>${inCall ? '회의로 돌아가기' : '참여'}</button>`;
    $('[data-meet-open]', bar).addEventListener('click', () => openMeeting(m.id));
  }

  /* ---------- 회의 시작·목록 ---------- */
  async function openFor(dest) {
    const k = destKey(dest);
    if (live.get(k)) return openMeeting(live.get(k).id);
    let past = [];
    const body = openModal(`<h2>${ic('meet', 24)} 회의</h2>
      <p class="sub">${dest.group ? '단톡방 사람들과' : esc(person(dest.to).display_name) + '님과'} 안건을 정하고, 투표하고, 회의록을 함께 써요. 원하면 화상·음성으로 이야기할 수 있어요.</p>
      <form class="meet-new" id="meetNew">
        <label class="field"><span class="label">회의 제목</span><input class="input" id="meetTitle" maxlength="60" placeholder="예: 연말 모임 계획" autocomplete="off"></label>
        <p class="err" id="meetErr"></p>
        <div class="modal-foot"><button class="btn" id="meetGo">${ic('meet', 16)} 회의 열기</button></div>
      </form>
      <div class="meet-past"><h3>지난 회의</h3><div id="meetPast"><p class="empty">불러오는 중…</p></div></div>`);
    $('#meetNew', body).addEventListener('submit', async e => {
      e.preventDefault();
      const b = $('#meetGo', body); b.disabled = true;
      try {
        const m = await api().meetingStart(dest, $('#meetTitle', body).value);
        setLive(m); drawBar(); closeModal(); openMeeting(m.id, m);
      } catch (ex) { $('#meetErr', body).textContent = errText(ex); b.disabled = false; }
    });
    setTimeout(() => $('#meetTitle', body)?.focus({ preventScroll: true }), 60);
    try { past = await api().meetings(dest); } catch { past = null; }
    const box = $('#meetPast', body); if (!box?.isConnected) return;
    if (past === null) { box.innerHTML = '<p class="err">불러오지 못했어요</p>'; return; }
    const ended = past.filter(m => m.ended_at);
    box.innerHTML = ended.length ? `<ul class="meet-list">${ended.map(m => `<li><button type="button" data-past="${esc(m.id)}">
        <span class="ml-ic">${ic('notebook', 18)}</span><span class="ml-t"><b>${esc(m.title)}</b><small>${esc(hm(m.started_at))}${m.minutes ? ' · 회의록 있음' : ''}</small></span>${ic('chevron', 16)}</button></li>`).join('')}</ul>`
      : '<p class="empty">아직 끝난 회의가 없어요</p>';
    $$('[data-past]', box).forEach(b => b.addEventListener('click', () => { closeModal(); openMeeting(b.dataset.past); }));
  }

  /* ---------- 회의 화면 ---------- */
  async function openMeeting(id, seed) {
    if (V?.m.id === id) { V.el.hidden = false; return; }
    closeView();
    const el = document.createElement('div');
    el.className = 'meet-view'; el.id = 'meetView';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '회의');
    document.body.appendChild(el);
    document.documentElement.classList.add('meet-open');
    V = { el, m: seed || null, items: [], votes: [], tab: innerWidth >= 900 ? 'agenda' : 'agenda', peers: {}, dirty: false, saveT: null, room: null };
    el.innerHTML = `<div class="mv-loading">${ic('meet', 30)}<p>회의를 여는 중…</p></div>`;
    el.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('#modal[open]')) { e.preventDefault(); closeView(); } });
    try {
      const [m, data] = await Promise.all([seed ? seed : api().meeting(id), api().meetingItems(id)]);
      if (V?.el !== el) return;
      if (!m) { closeView(); toast('회의를 찾을 수 없어요', 'alert'); return; }
      Object.assign(V, { m, items: data.items, votes: data.votes });
      setLive(m); drawBar();
      if (!m.ended_at) {
        if (call?.meeting.id === m.id) { V.room = call.room; V.peers = call.peers; }
        else { V.room = api().meetingRoom(m.id, { peers: st => onPeers(m.id, st), signal: (f, d) => onSignal(m.id, f, d) }); V.room.set({ call: false }); }
      }
      drawView();
    } catch (ex) { closeView(); toast('회의를 열지 못했어요: ' + esc(errText(ex)), 'alert'); }
  }
  function closeView() {
    if (!V) return;
    flushMinutes();
    if (V.room && call?.meeting.id !== V.m?.id) V.room.close();
    V.el.remove(); V = null;
    document.documentElement.classList.remove('meet-open');
    drawPill();
  }

  function drawView() {
    if (!V) return;
    const { m, el } = V;
    const ended = !!m.ended_at;
    el.innerHTML = `
      <header class="mv-head">
        <button type="button" class="back mv-back" id="mvBack" aria-label="회의 화면 닫기">‹</button>
        <div class="mv-title"><b id="mvTitle">${esc(m.title)}</b>
          <small>${esc(roomLabel(m))} · ${ended ? `끝난 회의 · ${esc(hm(m.started_at))}` : `<span class="mv-live">진행 중</span> · ${esc(ago(m.started_at))} 시작`}</small></div>
        <div class="mv-acts">
          ${ended ? '' : `<button type="button" class="mini" id="mvRename" title="제목 바꾸기" aria-label="제목 바꾸기">${ic('pen', 16)}</button>`}
          ${canEnd(m) ? '<button type="button" class="btn ghost sm danger-text" id="mvEnd">회의 끝내기</button>' : ''}
        </div>
      </header>
      <div class="mv-body ${ended ? 'ended' : ''}">
        ${ended ? '' : '<section class="mv-call" id="mvCall" aria-label="화상·음성 통화"></section>'}
        <section class="mv-side">
          <div class="mv-tabs seg" role="tablist">
            ${[['agenda', 'listCheck', '안건'], ['vote', 'vote', '투표'], ['minutes', 'notebook', '회의록']].map(([k, i, n]) => `<button type="button" role="tab" data-mtab="${k}" class="${V.tab === k ? 'on' : ''}" aria-selected="${V.tab === k}">${ic(i, 15)}<span>${n}</span><em data-mcount="${k}"></em></button>`).join('')}
          </div>
          <div class="mv-pane" id="mvPane"></div>
        </section>
      </div>`;
    $('#mvBack', el).addEventListener('click', closeView);
    $('#mvRename', el)?.addEventListener('click', async () => {
      const t = await ask({ title: '회의 제목', icon: 'pen', input: { value: V.m.title }, ok: '바꾸기' });
      if (t == null || !t.trim() || t.trim() === V?.m.title) return;
      try { await api().meetingTitle(V.m.id, t.trim()); } catch (ex) { toast(esc(errText(ex)), 'alert'); }
    });
    $('#mvEnd', el)?.addEventListener('click', async () => {
      if (!await ask({ title: '회의를 끝낼까요?', text: '통화가 끊기고, 안건·투표·회의록은 지난 회의에 남아요. 회의록은 끝난 뒤에도 고칠 수 있어요.', ok: '끝내기', danger: true, icon: 'meet' })) return;
      try { await api().meetingEnd(V.m.id); } catch (ex) { toast(esc(errText(ex)), 'alert'); }
    });
    $$('[data-mtab]', el).forEach(b => b.addEventListener('click', () => { flushMinutes(); V.tab = b.dataset.mtab; $$('[data-mtab]', el).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); drawPane(); }));
    drawCall(); drawPane(); drawCounts();
    $('#mvBack', el).focus({ preventScroll: true });
  }
  function drawCounts() {
    if (!V) return;
    const a = V.items.filter(i => i.kind === 'agenda'), v = V.items.filter(i => i.kind === 'vote');
    const set = (k, t) => { const e = $(`[data-mcount="${k}"]`, V.el); if (e) e.textContent = t; };
    set('agenda', a.length ? `${a.filter(i => i.done).length}/${a.length}` : '');
    set('vote', v.length ? String(v.length) : '');

  }

  /* ----- 안건 · 투표 · 회의록 ----- */
  const canDel = it => it.created_by === me() || V.m.host === me();
  function drawPane() {
    if (!V) return;
    const pane = $('#mvPane', V.el); if (!pane) return;
    const ended = !!V.m.ended_at;
    if (V.tab === 'agenda') {
      const list = V.items.filter(i => i.kind === 'agenda');
      pane.innerHTML = `${ended ? '' : `<form class="mv-add" id="agAdd"><input class="input" id="agText" maxlength="200" placeholder="안건 추가 (예: 날짜 정하기)" autocomplete="off" aria-label="안건"><button class="btn sm" aria-label="안건 추가">${ic('plus', 16)}</button></form>`}
        ${list.length ? `<ul class="ag-list">${list.map(it => `<li class="${it.done ? 'done' : ''}">
          <label class="ag-check"><input type="checkbox" data-agdone="${esc(it.id)}" ${it.done ? 'checked' : ''} ${ended ? 'disabled' : ''}><span>${esc(it.body)}</span></label>
          <small>${esc(shortName(it.created_by))}</small>
          ${!ended && canDel(it) ? `<button type="button" class="mv-del" data-itdel="${esc(it.id)}" aria-label="안건 지우기">${ic('x', 14)}</button>` : ''}</li>`).join('')}</ul>`
        : `<p class="empty">${ended ? '안건이 없었어요' : '이야기할 안건을 적어 두세요'}</p>`}`;
      $('#agAdd', pane)?.addEventListener('submit', async e => {
        e.preventDefault(); const inp = $('#agText', pane); const t = inp.value.trim(); if (!t) return;
        inp.value = '';
        try { await api().meetingItemAdd(V.m.id, 'agenda', t); } catch (ex) { inp.value = t; toast(esc(errText(ex)), 'alert'); }
      });
      $$('[data-agdone]', pane).forEach(c => c.addEventListener('change', async () => {
        try { await api().meetingItemDone(c.dataset.agdone, c.checked); } catch (ex) { c.checked = !c.checked; toast(esc(errText(ex)), 'alert'); }
      }));
    } else if (V.tab === 'vote') {
      const list = V.items.filter(i => i.kind === 'vote');
      pane.innerHTML = `${ended ? '' : `<button type="button" class="btn ghost sm mv-newvote" id="vNew">${ic('plus', 15)} 투표 만들기</button>`}
        ${list.length ? list.map(voteCard).join('') : `<p class="empty">${ended ? '투표가 없었어요' : '정할 게 있으면 투표를 만들어 보세요'}</p>`}`;
      $('#vNew', pane)?.addEventListener('click', newVote);
      $$('[data-vote]', pane).forEach(b => b.addEventListener('click', async () => {
        b.disabled = true;
        try { await api().meetingVote(b.dataset.vote, +b.dataset.choice); } catch (ex) { toast(esc(errText(ex)), 'alert'); } finally { b.disabled = false; }
      }));
      $$('[data-vclose]', pane).forEach(b => b.addEventListener('click', async () => {
        try { await api().meetingItemDone(b.dataset.vclose, true); } catch (ex) { toast(esc(errText(ex)), 'alert'); }
      }));
    } else {
      const m = V.m;
      pane.innerHTML = `<div class="mn-tools">
          <button type="button" class="btn ghost sm" id="mnFill" title="안건과 투표 결과를 회의록 끝에 붙여요">${ic('listCheck', 15)} 안건·투표 결과 넣기</button>
          <button type="button" class="btn ghost sm" id="mnCopy">${ic('copy', 15)} 복사</button></div>
        <textarea class="textarea mn-text" id="mnText" maxlength="10000" placeholder="회의에서 나온 이야기, 정한 것, 할 일을 적어요. 모두 함께 고칠 수 있고 자동으로 저장돼요.">${esc(m.minutes || '')}</textarea>
        <p class="mn-state" id="mnState">${minutesState()}</p>`;
      const t = $('#mnText', pane);
      t.addEventListener('input', () => {
        V.dirty = true; $('#mnState', pane).textContent = '저장 중…';
        clearTimeout(V.saveT); V.saveT = setTimeout(flushMinutes, 1200);
      });
      t.addEventListener('blur', flushMinutes);
      $('#mnFill', pane).addEventListener('click', () => {
        const sum = summary(); if (!sum) { toast('넣을 안건이나 투표가 없어요', 'info'); return; }
        t.value = (t.value.trim() ? t.value.replace(/\s+$/, '') + '\n\n' : '') + sum;
        t.dispatchEvent(new Event('input'));
      });
      $('#mnCopy', pane).addEventListener('click', () => copyText(`${V.m.title}\n${hm(V.m.started_at)}\n\n${t.value}`, '회의록을 복사했어요'));
    }
    $$('[data-itdel]', pane).forEach(b => b.addEventListener('click', async () => {
      if (!await ask({ title: '지울까요?', ok: '지우기', danger: true, icon: 'trash' })) return;
      try { await api().meetingItemDel(b.dataset.itdel); } catch (ex) { toast(esc(errText(ex)), 'alert'); }
    }));
  }
  function minutesState() {
    const m = V.m;
    return m.minutes_at ? `${esc(shortName(m.minutes_by))} · ${esc(ago(m.minutes_at))} 저장` : '자동으로 저장돼요';
  }
  async function flushMinutes() {
    if (!V?.dirty) return;
    clearTimeout(V.saveT);
    const t = $('#mnText', V.el); if (!t) return;
    const val = t.value, id = V.m.id; V.dirty = false;
    try { await api().meetingMinutes(id, val); if (V?.m.id === id) { const s = $('#mnState', V.el); if (s) s.textContent = '저장했어요'; } }
    catch (ex) { if (V?.m.id === id) { V.dirty = true; const s = $('#mnState', V.el); if (s) s.textContent = '저장하지 못했어요: ' + errText(ex); } }
  }
  function summary() {
    const ag = V.items.filter(i => i.kind === 'agenda'), vo = V.items.filter(i => i.kind === 'vote');
    const out = [];
    if (ag.length) out.push('[안건]', ...ag.map(i => `${i.done ? '✓' : '·'} ${i.body}`));
    if (vo.length) {
      if (out.length) out.push('');
      out.push('[투표 결과]');
      vo.forEach(i => {
        const c = i.options.map((o, k) => [o, V.votes.filter(v => v.item_id === i.id && v.choice === k).length]);
        const top = Math.max(...c.map(z => z[1]));
        out.push(`· ${i.body} → ${top ? c.filter(z => z[1] === top).map(z => z[0]).join(', ') : '투표 없음'} (${c.map(([o, n]) => `${o} ${n}`).join(' / ')})${i.done ? '' : ' · 진행 중'}`);
      });
    }
    return out.join('\n');
  }
  function voteCard(it) {
    const vs = V.votes.filter(v => v.item_id === it.id), total = vs.length;
    const mine = vs.find(v => v.user_id === me())?.choice;
    const closed = it.done || !!V.m.ended_at;
    return `<div class="vote-card ${closed ? 'closed' : ''}">
      <div class="vc-head"><b>${esc(it.body)}</b><small>${esc(shortName(it.created_by))} · ${total}명 투표${closed ? ' · 마감' : ''}</small>
        ${!V.m.ended_at && canDel(it) ? `<button type="button" class="mv-del" data-itdel="${esc(it.id)}" aria-label="투표 지우기">${ic('x', 14)}</button>` : ''}</div>
      <div class="vc-opts">${it.options.map((o, k) => {
        const who = vs.filter(v => v.choice === k), pct = total ? Math.round(who.length * 100 / total) : 0;
        return `<button type="button" class="vc-opt ${mine === k ? 'mine' : ''}" data-vote="${esc(it.id)}" data-choice="${k}" ${closed ? 'disabled' : ''} aria-pressed="${mine === k}" title="${esc(who.map(v => shortName(v.user_id)).join(', '))}">
          <span class="vc-bar" style="width:${pct}%"></span><span class="vc-label">${mine === k ? ic('check', 14) : ''}${esc(o)}</span><span class="vc-n">${who.length}</span></button>`;
      }).join('')}</div>
      ${!closed && (it.created_by === me() || V.m.host === me()) ? `<button type="button" class="link-btn underline vc-close" data-vclose="${esc(it.id)}">투표 마감</button>` : ''}
    </div>`;
  }
  async function newVote() {
    const body = openModal(`<h2>${ic('vote', 24)} 투표 만들기</h2>
      <form id="nvForm">
        <label class="field"><span class="label">질문</span><input class="input" id="nvQ" maxlength="200" placeholder="예: 언제 만날까요?" autocomplete="off"></label>
        <div class="field"><span class="label">선택지 (2~6개)</span><div class="nv-opts" id="nvOpts">
          ${[0, 1].map(i => `<input class="input" maxlength="40" placeholder="선택지 ${i + 1}" aria-label="선택지 ${i + 1}">`).join('')}</div>
          <button type="button" class="link-btn underline" id="nvMore">+ 선택지 추가</button></div>
        <p class="err" id="nvErr"></p>
        <div class="modal-foot"><button class="btn" id="nvGo">만들기</button></div>
      </form>`);
    const opts = $('#nvOpts', body);
    $('#nvMore', body).addEventListener('click', e => {
      const n = opts.children.length; if (n >= 6) return;
      const i = document.createElement('input'); i.className = 'input'; i.maxLength = 40; i.placeholder = `선택지 ${n + 1}`; i.setAttribute('aria-label', `선택지 ${n + 1}`);
      opts.appendChild(i); i.focus(); if (n + 1 >= 6) e.currentTarget.hidden = true;
    });
    $('#nvForm', body).addEventListener('submit', async e => {
      e.preventDefault();
      const q = $('#nvQ', body).value.trim(), os = [...opts.children].map(i => i.value.trim()).filter(Boolean);
      const err = $('#nvErr', body);
      if (!q) { err.textContent = '질문을 적어 주세요'; return; }
      if (os.length < 2) { err.textContent = '선택지를 2개 이상 적어 주세요'; return; }
      if (new Set(os).size !== os.length) { err.textContent = '같은 선택지가 있어요'; return; }
      const b = $('#nvGo', body); b.disabled = true;
      try { await api().meetingItemAdd(V.m.id, 'vote', q, os); closeModal(); if (V) { V.tab = 'vote'; drawView(); } }
      catch (ex) { err.textContent = errText(ex); b.disabled = false; }
    });
    setTimeout(() => $('#nvQ', body)?.focus({ preventScroll: true }), 60);
  }

  /* ----- 통화 ----- */
  const callPeers = () => Object.entries(V?.peers || call?.peers || {}).filter(([, v]) => v.call).map(([k]) => k);
  function drawCall() {
    const box = V && $('#mvCall', V.el); if (!box) return;
    const inThis = call?.meeting.id === V.m.id;
    const viewers = Object.keys(V.peers).filter(k => k !== me());
    const inCall = callPeers().filter(k => k !== me());
    if (!inThis) {
      box.classList.remove('on');
      box.innerHTML = `<div class="call-idle">
        <div class="ci-who">${inCall.length ? `${inCall.slice(0, 5).map(id => avatar(person(id), 'sm')).join('')}<span><b>${inCall.length}명</b> 통화 중</span>`
          : `<span>${viewers.length ? `${esc(viewers.slice(0, 3).map(shortName).join(', '))}${viewers.length > 3 ? ` 외 ${viewers.length - 3}명` : ''}님이 회의를 보고 있어요` : '아직 통화 중인 사람이 없어요'}</span>`}</div>
        <div class="ci-btns"><button type="button" class="btn" data-join="video">${ic('video', 16)} 영상으로 참여</button><button type="button" class="btn ghost" data-join="audio">${ic('mic', 16)} 음성만</button></div>
        <small class="ci-note">영상·음성은 저장되지 않고 참여한 사람끼리 직접 연결돼요 · 최대 ${MEET_MAX_CALL}명</small></div>`;
      $$('[data-join]', box).forEach(b => b.addEventListener('click', () => joinCall(b.dataset.join === 'video')));
      return;
    }
    box.classList.add('on');
    const ids = [me(), ...inCall];
    const nameHTML = id => `${call.flags(id).mic ? '' : ic('micOff', 13)}<span>${esc(shortName(id))}</span>${id !== me() && call.state(id) !== 'connected' ? `<em>${call.state(id) === 'failed' ? '연결 안 됨' : '연결 중…'}</em>` : ''}`;
    // 같은 사람들이면 타일을 다시 만들지 않는다 (영상이 깜빡이지 않게)
    const grid = $('#callGrid', box);
    if (grid && grid.dataset.ids === ids.join(',')) {
      ids.forEach(id => { const t = $(`[data-tile="${CSS.escape(id)}"]`, grid); $('.tile-name', t).innerHTML = nameHTML(id); attachTile(id); });
      const mic = $('#cbMic', box), cam = $('#cbCam', box);
      mic.className = `cb ${call.mic ? '' : 'off'}`; mic.setAttribute('aria-pressed', !call.mic); mic.setAttribute('aria-label', call.mic ? '마이크 끄기' : '마이크 켜기'); mic.innerHTML = ic(call.mic ? 'mic' : 'micOff', 20);
      cam.className = `cb ${call.cam ? '' : 'off'}`; cam.setAttribute('aria-pressed', !call.cam); cam.setAttribute('aria-label', call.cam ? '카메라 끄기' : '카메라 켜기'); cam.innerHTML = ic(call.cam ? 'video' : 'videoOff', 20);
      return;
    }
    box.innerHTML = `<div class="call-grid n${Math.min(ids.length, 6)}" id="callGrid" data-ids="${esc(ids.join(','))}">${ids.map(id => `<div class="tile" data-tile="${esc(id)}">
        <video playsinline autoplay ${id === me() ? 'muted class="self"' : ''}></video>
        <div class="tile-ph">${avatar(person(id), 'lg')}</div>
        <div class="tile-name">${nameHTML(id)}</div></div>`).join('')}</div>
      <div class="call-bar">
        <button type="button" class="cb ${call.mic ? '' : 'off'}" id="cbMic" aria-pressed="${!call.mic}" aria-label="${call.mic ? '마이크 끄기' : '마이크 켜기'}">${ic(call.mic ? 'mic' : 'micOff', 20)}</button>
        <button type="button" class="cb ${call.cam ? '' : 'off'}" id="cbCam" aria-pressed="${!call.cam}" aria-label="${call.cam ? '카메라 끄기' : '카메라 켜기'}">${ic(call.cam ? 'video' : 'videoOff', 20)}</button>
        <button type="button" class="cb leave" id="cbLeave" aria-label="통화 나가기">${ic('phoneOff', 22)}</button>
      </div>`;
    ids.forEach(id => attachTile(id));
    $('#cbMic', box).addEventListener('click', toggleMic);
    $('#cbCam', box).addEventListener('click', toggleCam);
    $('#cbLeave', box).addEventListener('click', () => leaveCall());
  }
  function attachTile(id) {
    const t = document.querySelector(`#callGrid [data-tile="${CSS.escape(id)}"]`); if (!t || !call) return;
    const v = $('video', t);
    const st = id === me() ? call.stream : call.remote.get(id);
    if (st && v.srcObject !== st) { v.srcObject = st; v.play?.().catch(() => {}); }
    const camOn = id === me() ? call.cam : !!call.flags(id).cam && !!st?.getVideoTracks().some(tr => tr.readyState === 'live' && !tr.muted);
    t.classList.toggle('cam', camOn);
  }
  // 회의 화면을 닫아도 통화 중이면 작은 알약 버튼으로 돌아갈 수 있게
  function drawPill() {
    let p = $('#callPill');
    if (!call || V?.m.id === call.meeting.id) { p?.remove(); return; }
    if (!p) { p = document.createElement('button'); p.type = 'button'; p.id = 'callPill'; p.className = 'call-pill'; document.body.appendChild(p); p.addEventListener('click', () => call && openMeeting(call.meeting.id)); }
    p.innerHTML = `<span class="mb-dot" aria-hidden="true"></span>${ic(call.cam ? 'video' : 'mic', 16)}<span>통화 중 · ${esc(call.meeting.title)}</span>`;
  }

  async function joinCall(video) {
    if (!V || V.m.ended_at) return;
    if (call && call.meeting.id !== V.m.id) {
      if (!await ask({ title: '다른 회의 통화 중이에요', text: `'${call.meeting.title}' 통화에서 나가고 이 회의 통화에 들어갈까요?`, ok: '옮기기' })) return;
      leaveCall(true);
    }
    if (callPeers().filter(k => k !== me()).length >= MEET_MAX_CALL) { toast(`통화는 최대 ${MEET_MAX_CALL}명까지 들어갈 수 있어요`, 'alert'); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) { toast('이 브라우저에서는 통화를 할 수 없어요', 'alert'); return; }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: video ? { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' } : false });
    } catch (ex) {
      if (video && (ex.name === 'NotFoundError' || ex.name === 'OverconstrainedError')) { toast('카메라를 찾지 못해 음성으로 들어가요', 'info'); return joinCall(false); }
      toast(ex.name === 'NotAllowedError' ? '카메라·마이크 사용을 허용해야 통화할 수 있어요. 주소창의 자물쇠 아이콘에서 허용해 주세요' : '카메라·마이크를 켜지 못했어요: ' + esc(ex.message || ex.name), 'alert');
      return;
    }
    if (!V) { stream.getTracks().forEach(t => t.stop()); return; }
    call = {
      meeting: V.m, room: V.room, stream, mic: true, cam: !!video, pcs: new Map(), remote: new Map(), peers: V.peers,
      flags(id) { return id === me() ? { mic: this.mic, cam: this.cam } : (this.peers[id] || {}); },
      state(id) { const p = this.pcs.get(id)?.pc; return this.peers[id]?.demo ? 'connected' : (p ? (p.connectionState === 'connected' ? 'connected' : p.connectionState === 'failed' ? 'failed' : 'connecting') : 'connecting'); },
    };
    pushMeta();
    syncPcs(); drawCall(); drawBar();
    addEventListener('pagehide', onPageHide);
  }
  function onPageHide() { leaveCall(true); }
  function pushMeta() { call?.room.set({ call: true, mic: call.mic, cam: call.cam }); }
  function leaveCall(silent) {
    if (!call) return;
    const c = call; call = null;
    removeEventListener('pagehide', onPageHide);
    c.stream.getTracks().forEach(t => t.stop());
    c.pcs.forEach(p => p.pc.close());
    if (V?.m.id === c.meeting.id) { V.room.set({ call: false }); drawCall(); }
    else c.room.close();
    drawPill(); drawBar();
    if (!silent) toast('통화에서 나왔어요', 'phoneOff');
  }
  function toggleMic() {
    if (!call) return;
    call.mic = !call.mic; call.stream.getAudioTracks().forEach(t => { t.enabled = call.mic; });
    pushMeta(); drawCall();
  }
  async function toggleCam() {
    if (!call) return;
    const vt = call.stream.getVideoTracks()[0];
    if (vt) { call.cam = !call.cam; vt.enabled = call.cam; pushMeta(); drawCall(); return; }
    // 음성으로 들어왔다가 카메라를 켠다: 영상 트랙을 새로 붙인다 (연결은 다시 협상된다)
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' } });
      if (!call) { s.getTracks().forEach(t => t.stop()); return; }
      const t = s.getVideoTracks()[0]; call.stream.addTrack(t);
      call.pcs.forEach(p => { if (!p.waiting) p.pc.addTrack(t, call.stream); });
      call.cam = true; pushMeta(); drawCall();
    } catch (ex) { toast(ex.name === 'NotAllowedError' ? '카메라 사용을 허용해 주세요' : '카메라를 켜지 못했어요', 'alert'); }
  }

  function onPeers(mid, state) {
    // 차단한 사람은 회의 화면에서도 보이지 않게
    const st = Object.fromEntries(Object.entries(state).filter(([k]) => k === me() || !isBlocked(k)));
    if (V?.m.id === mid) V.peers = st;
    if (call?.meeting.id === mid) { call.peers = st; syncPcs(); }
    if (V?.m.id === mid) drawCall();
  }
  // 통화 중인 사람마다 연결 하나 (perfect negotiation: id 가 큰 쪽이 양보)
  function syncPcs() {
    if (!call) return;
    const want = new Set(Object.entries(call.peers).filter(([k, v]) => k !== me() && v.call && !v.demo).map(([k]) => k));
    want.forEach(id => { if (!call.pcs.has(id)) makePc(id); });
    // 연결 신호가 참여자 표시보다 먼저 올 수 있으므로, 막 만든 연결은 잠시 기다렸다가 정리한다
    [...call.pcs.keys()].forEach(id => {
      const left = call.peers[id] ? !call.peers[id].call : Date.now() - call.pcs.get(id).at > 8000;
      if (!want.has(id) && left) { call.pcs.get(id).pc.close(); call.pcs.delete(id); call.remote.delete(id); }
    });
  }
  function makePc(id) {
    const pc = new RTCPeerConnection({ iceServers: MEET_ICE });
    const rec = { pc, polite: me() > id, making: false, ignore: false, at: Date.now(), q: Promise.resolve() };
    call.pcs.set(id, rec);
    // 처음 제안(offer)은 id 가 작은 쪽만 한다. 큰 쪽은 제안을 받은 뒤 내 영상·음성을 붙여 답한다 (양쪽이 동시에 제안해 꼬이지 않게)
    if (rec.polite) rec.waiting = true;
    else call.stream.getTracks().forEach(t => pc.addTrack(t, call.stream));
    pc.onnegotiationneeded = async () => {
      try { rec.making = true; await pc.setLocalDescription(); call?.room.signal(id, { sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription }); }
      catch (e) { console.warn('rtc offer', e); } finally { rec.making = false; }
    };
    pc.onicecandidate = ({ candidate }) => { if (candidate) call?.room.signal(id, { cand: candidate.toJSON() }); };
    pc.ontrack = ({ track, streams }) => {
      if (!call) return;
      const st = streams[0] || call.remote.get(id) || new MediaStream();
      if (!streams[0]) st.addTrack(track);
      call.remote.set(id, st);
      track.onunmute = () => attachTile(id); track.onmute = () => attachTile(id);
      attachTile(id);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce?.();
      if (V && call?.meeting.id === V.m.id) drawCall();
    };
    return rec;
  }
  async function onSignal(mid, from, data) {
    if (!call || call.meeting.id !== mid || isBlocked(from) || !data) return;
    // 상대가 통화 중이라고 표시되기 전에 신호가 먼저 와도 연결을 만든다 (신호를 보낸다는 건 통화 중이라는 뜻)
    if (call.peers[from] && !call.peers[from].call) return;
    const rec = call.pcs.get(from) || makePc(from);
    // 한 연결의 신호는 온 순서대로 하나씩 처리한다 (동시에 처리하면 협상이 꼬인다)
    rec.q = rec.q.then(() => handleSignal(rec, from, data));
  }
  async function handleSignal(rec, from, data) {
    const { pc } = rec;
    if (pc.signalingState === 'closed') return;
    try {
      if (data.sdp) {
        const collision = data.sdp.type === 'offer' && (rec.making || pc.signalingState !== 'stable');
        rec.ignore = !rec.polite && collision;
        if (rec.ignore) return;
        await pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer' && rec.waiting && call) {
          rec.waiting = false;
          for (const t of call.stream.getTracks()) {
            const tr = pc.getTransceivers().find(x => x.receiver.track?.kind === t.kind && !x.sender.track && x.direction !== 'stopped');
            if (tr) { await tr.sender.replaceTrack(t); tr.sender.setStreams?.(call.stream); tr.direction = 'sendrecv'; }
            else pc.addTrack(t, call.stream);
          }
        }
        if (data.sdp.type === 'offer') { await pc.setLocalDescription(); call?.room.signal(from, { sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription }); }
      } else if (data.cand) {
        try { await pc.addIceCandidate(data.cand); } catch (e) { if (!rec.ignore) throw e; }
      }
    } catch (e) { console.warn('rtc signal', e); }
  }

  /* ---------- 실시간 변경 ---------- */
  const handlers = {
    meeting(p) {
      const m = p.new?.id ? p.new : null;
      if (!m) return;
      const was = live.get(keyOf(m));
      setLive(m); drawBar();
      if (p.eventType === 'INSERT' && m.host !== me() && !isBlocked(m.host) && !m.ended_at) {
        toast(`<b>${esc(person(m.host).display_name)}</b>님이 ${m.group_id ? `<b>${esc(roomLabel(m))}</b>에서 ` : ''}회의를 열었어요 · ${esc(m.title)}`, 'meet', () => openMeeting(m.id));
      }
      if (V?.m.id === m.id) {
        const endedNow = !V.m.ended_at && m.ended_at;
        const minutesChanged = m.minutes !== V.m.minutes;
        V.m = m;
        if (endedNow) {
          if (call?.meeting.id === m.id) leaveCall(true);
          V.room?.close(); V.room = null; V.peers = {};
          toast('회의가 끝났어요. 회의록은 계속 고칠 수 있어요', 'meet');
          drawView(); return;
        }
        $('#mvTitle', V.el) && ($('#mvTitle', V.el).textContent = m.title);
        if (V.tab === 'minutes' && minutesChanged) {
          const t = $('#mnText', V.el);
          if (t && !V.dirty && document.activeElement !== t) t.value = m.minutes;
          const s = $('#mnState', V.el); if (s && !V.dirty) s.innerHTML = minutesState();
        }
        drawCounts();
      } else if (call?.meeting.id === m.id) {
        call.meeting = m;
        if (m.ended_at) { leaveCall(true); toast('통화하던 회의가 끝났어요', 'meet'); }
        drawPill();
      }
      if (was && m.ended_at && was.id === m.id && !V) drawBar();
    },
    meetingItem(p) {
      if (!V) return;
      if (p.eventType === 'DELETE') { V.items = V.items.filter(i => i.id !== p.old?.id); V.votes = V.votes.filter(v => v.item_id !== p.old?.id); }
      else if (p.new?.meeting_id === V.m.id) {
        const i = V.items.findIndex(z => z.id === p.new.id);
        if (i >= 0) V.items[i] = p.new; else V.items.push(p.new);
      } else return;
      if (V.tab !== 'minutes') drawPane();
      drawCounts();
    },
    meetingVote(p) {
      if (!V) return;
      const o = p.old || {}, n = p.new || {};
      if (p.eventType === 'DELETE') V.votes = V.votes.filter(v => !(v.item_id === o.item_id && v.user_id === o.user_id));
      else if (n.meeting_id === V.m.id) { V.votes = V.votes.filter(v => !(v.item_id === n.item_id && v.user_id === n.user_id)); V.votes.push(n); }
      else return;
      if (V.tab === 'vote') drawPane();
    },
  };

  return {
    openFor, openMeeting, loadRoom, drawBar, handlers,
    isLive: dest => !!live.get(destKey(dest)),
    leaveCall: () => leaveCall(true),
    get open() { return !!V; },
    close: closeView,
  };
}
