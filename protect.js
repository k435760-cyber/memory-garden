// 복사방지: 글자 선택·우클릭·복사·잘라내기·끌기·저장/소스보기/인쇄 단축키를 막는다.
// 입력칸(편지·메시지 작성)은 예외로 두어 평소처럼 쓸 수 있다.
// 브라우저 개발자 도구나 화면 캡처까지 막을 수는 없으므로, 가벼운 복사를 줄이는 장치다.
export function enableCopyProtection(onBlocked) {
  const editable = t => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"], [data-allow-save]');
  const block = e => { if (editable(e.target)) return; e.preventDefault(); onBlocked?.(); };
  // 끌기·선택 시작은 조용히 막는다 (손글씨·정원 꾸미기에서 끌 때 안내가 뜨지 않도록)
  const quiet = e => { if (!editable(e.target)) e.preventDefault(); };

  document.documentElement.classList.add('no-copy');
  for (const ev of ['copy', 'cut', 'contextmenu']) document.addEventListener(ev, block, { capture: true });
  for (const ev of ['selectstart', 'dragstart']) document.addEventListener(ev, quiet, { capture: true });
  document.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    const inField = editable(e.target);
    // 입력칸 안에서는 복사·붙여넣기·전체선택 허용
    if (mod && !e.shiftKey && ['c', 'x', 'a'].includes(k) && inField) return;
    const blocked =
      (mod && !e.shiftKey && ['c', 'x', 'a', 's', 'u', 'p'].includes(k)) ||   // 복사, 잘라내기, 전체선택, 저장, 소스보기, 인쇄
      (mod && e.shiftKey && ['i', 'j', 'c'].includes(k)) ||                     // 개발자 도구
      (mod && e.altKey && ['i', 'j', 'c', 'u'].includes(k)) ||                 // macOS 개발자 도구·소스보기
      k === 'f12';
    if (blocked) { e.preventDefault(); e.stopPropagation(); onBlocked?.(); }
  }, { capture: true });
  // 인쇄 시 내용 숨김
  const style = document.createElement('style');
  style.textContent = '@media print { body > * { display: none !important; } body::after { content: "인쇄할 수 없는 페이지예요"; display: block; padding: 40px; font-size: 20px; } }';
  document.head.appendChild(style);
}
