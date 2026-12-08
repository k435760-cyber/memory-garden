import { CONFIG } from './config.js';

const SVC = CONFIG.SERVICE_NAME;
const ICON = {
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  child: '<circle cx="12" cy="6" r="3"/><path d="M12 9v7M8 12h8M9 21l3-5 3 5"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 11l7.6-4M8.2 13l7.6 4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  user: '<circle cx="10" cy="8" r="4"/><path d="M3 21c0-4 3-6 7-6 1.6 0 3 .3 4 .9M15 19l2 2 4-4"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  cookie: '<path d="M20 12a8 8 0 1 1-8-8 3 3 0 0 0 4 4 3 3 0 0 0 4 4z"/><circle cx="9" cy="10" r="1"/><circle cx="14" cy="15" r="1"/><circle cx="8.5" cy="15" r="1"/>',
  badge: '<rect x="4" y="3" width="16" height="18" rx="3"/><circle cx="12" cy="10" r="3"/><path d="M8 17c1-2 2.4-3 4-3s3 1 4 3"/>',
  scale: '<path d="M12 4v16M6 20h12M5 8h14M5 8l-3 6h6zM19 8l-3 6h6z"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
};
const TINT = ['sky', 'pink', 'mint', 'lav', 'butter', 'peach'];

function icon(name, i) {
  return `<span class="pp-icon tint-${TINT[i % TINT.length]}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[name]}</svg></span>`;
}
function section(i, ic, title, body) {
  return `<section class="pp-sec">${icon(ic, i)}<div class="pp-body"><h3>${i}. ${title}</h3>${body}</div></section>`;
}

// 좁은 화면에서는 표를 카드처럼 쌓아 보여 주도록, 칸마다 머리글을 data-label 로 붙인다
function labelCells(html) {
  return html.replace(/<table class="pp-table">([\s\S]*?)<\/table>/g, (all, inner) => {
    const heads = [...inner.match(/<thead>([\s\S]*?)<\/thead>/)[1].matchAll(/<th>([\s\S]*?)<\/th>/g)].map(m => m[1]);
    const body = inner.replace(/<tr>([\s\S]*?)<\/tr>/g, (row, cells) => {
      let i = 0;
      return '<tr>' + cells.replace(/<td>/g, () => `<td data-label="${heads[i++] ?? ''}">`) + '</tr>';
    });
    return `<table class="pp-table pp-stack">${body}</table>`;
  });
}

export function privacyHTML() {
  return labelCells(`
  <header class="pp-head">
    <h2>${SVC} 개인정보 처리방침</h2>
    <p class="pp-meta">시행일: ${CONFIG.POLICY_EFFECTIVE_DATE} · 버전 ${CONFIG.POLICY_VERSION}</p>
    <p>${SVC}은(는) 「개인정보 보호법」 제30조에 따라 이용자의 개인정보를 보호하고 관련 고충을 처리하기 위해 이 방침을 공개합니다.</p>
  </header>

  ${section(1, 'list', '처리 목적, 항목, 보유기간', `
    <div class="pp-table-wrap"><table class="pp-table">
      <thead><tr><th>구분</th><th>항목</th><th>목적</th><th>보유기간</th></tr></thead>
      <tbody>
        <tr><td>Google 로그인</td><td>이메일, 이름, 프로필 사진, 계정 식별자</td><td>회원 식별, 로그인</td><td>회원 탈퇴 시까지</td></tr>
        <tr><td>프로필</td><td>표시 이름, 한 줄 소개, 상태 메시지(기분·한마디와 보여 줄 기한), 직접 올린 프로필 사진(이미지 파일), 취향 카드(좋아하는 노래, 취미, 좋아하는 음식·음료·계절·색깔·장소·영화·책, MBTI — 모두 선택)</td><td>친구에게 프로필 표시</td><td>변경·삭제 또는 탈퇴 시까지</td></tr>
        <tr><td>멀티프로필</td><td>멀티프로필의 이름·한 줄 소개·사진(이미지 파일), 멀티프로필을 보여줄 친구 목록</td><td>지정한 친구에게 다른 프로필 표시</td><td>삭제 또는 탈퇴 시까지</td></tr>
        <tr><td>편지·선물</td><td>편지 내용, 손글씨 편지의 필기 정보, 꽃·무지개·하트 전송 내역, 보낸 사람, 받는 사람, 보낸 일시, 예약한 도착 일시</td><td>편지 및 선물 전달, 예약 배달</td><td>삭제 또는 탈퇴 시까지</td></tr>
        <tr><td>메시지</td><td>대화 내용, 대화에 넣은 링크 주소, 보낸 사진(이미지 파일과 가로·세로 크기), 보낸 파일(파일과 파일 이름·크기·종류), 답장한 메시지, 대화 상대, 일시, 읽음 여부</td><td>이용자 간 대화</td><td>삭제 또는 탈퇴 시까지</td></tr>
        <tr><td>단톡방</td><td>방 이름, 만든 사람, 방장, 참여한 사람과 들어온 시각, 마지막으로 읽은 시각, 단톡방 대화 내용(사진·파일·링크, 답장한 메시지, 태그한 친구 포함), 채팅봇(보낼 메시지·시각·반복 여부·만든 사람)</td><td>여러 이용자 간 대화, 읽지 않은 사람 수 표시, 방장의 내보내기, 정해진 시각에 자동 메시지 보내기</td><td>내가 보낸 메시지는 삭제 또는 탈퇴 시까지, 참여 기록은 나가기·내보내짐 또는 탈퇴 시까지, 채팅봇은 지우거나 한 번 보낸 뒤(반복 아님), 만든 사람 탈퇴 시까지 (모두 나가면 방 삭제)</td></tr>
        <tr><td>정원·앨범</td><td>정원 테마와 장식 배치, 추억앨범에 담은 편지와 메모</td><td>나만의 정원 꾸미기, 추억앨범</td><td>삭제 또는 탈퇴 시까지</td></tr>
        <tr><td>커플 공개</td><td>신청한 사람과 받은 사람, 신청·수락 일시</td><td>서로 동의한 두 사람을 친구들에게 커플로 표시</td><td>해제·거절·취소 또는 탈퇴 시까지</td></tr>
        <tr><td>이용 정지 계정 재가입 제한</td><td>이용 정지된 계정의 이메일 주소를 되돌릴 수 없게 바꾼 값(해시). 이메일 원문은 저장하지 않음</td><td>정지 후 탈퇴·재가입을 통한 부정이용 방지</td><td>정지 해제 시까지</td></tr>
        <tr><td>관리자 조치 기록</td><td>조치한 관리자, 대상 회원, 조치 내용(이용 정지·해제, 재가입 허용, 법정대리인 동의 승인, 신고 처리, 메시지 삭제, 차단 해제), 메모, 일시</td><td>부정이용 방지, 분쟁 대응</td><td>조치 후 1년</td></tr>
        <tr><td>대화 신고</td><td>신고한 사람, 신고 대상, 신고 사유와 내용, 신고 시점의 두 사람 최근 대화 20개와 함께 있는 단톡방에서 신고 대상이 보낸 최근 메시지 20개 사본(사진·파일은 위치와 이름만)</td><td>신고 확인, 이용 제한 등 조치, 분쟁 대응</td><td>신고 처리 완료 후 1년</td></tr>
        <tr><td>차단</td><td>차단한 사람과 차단된 사람, 차단 일시</td><td>차단한 상대와 메시지·편지·선물·눈뭉치를 주고받지 않게 함</td><td>차단 해제 또는 탈퇴 시까지</td></tr>
        <tr><td>팔로우</td><td>팔로우한 사람과 팔로우된 사람, 팔로우 일시</td><td>팔로워·팔로잉 목록과 수 표시, 새 팔로워 알림</td><td>팔로우 취소·팔로워 삭제 또는 탈퇴 시까지</td></tr>
        <tr><td>친한 친구</td><td>친한 친구로 표시한 친구 목록</td><td>친구 목록에서 친한 친구를 먼저 보여 줌</td><td>표시 해제 또는 탈퇴 시까지</td></tr>
        <tr><td>방명록</td><td>방명록 주인, 쓴 사람, 글 내용, 작성 일시</td><td>친구의 방명록에 짧은 글 남기기</td><td>삭제 또는 탈퇴 시까지</td></tr>
        <tr><td>친구 초대</td><td>초대 코드, 초대한 사람과 초대받아 들어온 사람, 일시</td><td>초대한 사람과 서로 팔로우로 연결, 초대한 수 표시</td><td>탈퇴 시까지</td></tr>
        <tr><td>접속 상태</td><td>지금 접속 중인지 여부, 최근 접속(사이트를 떠난) 일시</td><td>친구에게 접속 상태 표시</td><td>회원 탈퇴 시까지</td></tr>
        <tr><td>아동 가입</td><td>법정대리인의 성명, 연락처, 동의 여부와 일시</td><td>법정대리인 동의 확인</td><td>아동 회원 탈퇴 시까지</td></tr>
        <tr><td>자동 생성 정보</td><td>IP 주소, 접속 일시, 브라우저 정보, 로그인 세션 정보</td><td>보안, 부정이용 방지, 오류 확인</td><td>3개월</td></tr>
      </tbody>
    </table></div>
    <div class="pp-table-wrap"><table class="pp-table">
      <thead><tr><th>사진 종류</th><th>보관 방식</th><th>볼 수 있는 사람</th><th>삭제</th></tr></thead>
      <tbody>
        <tr><td>프로필 사진</td><td>가로·세로 256px로 줄여 저장</td><td>다른 이용자에게 보여 주기 위한 사진으로, 이미지 주소를 아는 사람은 볼 수 있음</td><td>사진을 바꾸거나 없애면 이전 파일을 바로 삭제</td></tr>
        <tr><td>멀티프로필 사진</td><td>가로·세로 256px로 줄여 저장</td><td>지정한 친구(이미지 주소를 아는 사람은 볼 수 있음)</td><td>멀티프로필 사진을 바꾸거나 삭제하면 바로 삭제</td></tr>
        <tr><td>채팅 사진</td><td>긴 변 1280px로 줄여 비공개 저장소에 저장</td><td>대화한 두 사람만(단톡방은 그 방 사람만), 1시간 동안 유효한 주소로 열람</td><td>보낸 사람이 메시지를 지우면 바로 삭제</td></tr>
        <tr><td>채팅 파일</td><td>25MB까지 원본 그대로 비공개 저장소에 저장. 소리·영상·그림이 아닌 파일은 내려받기 전용으로 저장</td><td>대화한 두 사람만(단톡방은 그 방 사람만), 1시간 동안 유효한 주소로 내려받기</td><td>보낸 사람이 메시지를 지우면 바로 삭제</td></tr>
      </tbody>
    </table></div>
    <p>사진은 이용자가 직접 고른 경우에만 올라가며, 사진 속 위치 정보 등 촬영 정보는 줄이는 과정에서 지워집니다. 탈퇴하면 올린 사진은 모두 삭제됩니다.</p>
    <p>서비스를 종료하는 경우에는 위 기간이 남아 있어도 종료일부터 30일 이내에 파기합니다. 법령에 보존 의무가 있으면 해당 기간 동안 보관합니다.</p>`)}

  ${section(2, 'child', '만 14세 미만 아동의 개인정보', `
    <p>만 14세 미만 아동은 법정대리인의 동의를 받아야 가입할 수 있습니다. 서비스는 아동에게 법정대리인의 성명과 연락처만 요청하며, 법정대리인의 동의 여부를 확인한 뒤 가입을 완료합니다. 동의가 확인되지 않으면 수집한 정보를 5일 이내에 파기합니다.</p>
    <p>법정대리인은 아동의 개인정보에 대해 열람, 정정, 삭제, 처리정지, 동의 철회를 요청할 수 있습니다.</p>`)}

  ${section(3, 'share', '제3자 제공', `
    <p>서비스는 이용자의 개인정보를 제3자에게 제공하지 않습니다. 다만 이용자의 별도 동의가 있거나 법령에 근거가 있는 경우는 예외입니다. 편지와 메시지(보낸 사진·파일·링크 포함), 이름, 한 줄 소개, 상태 메시지, 취향 카드, 프로필 사진, 접속 상태, 이용자 ID는 이용자의 이용 행위에 따라 다른 이용자에게 표시됩니다. 멀티프로필은 이용자가 지정한 친구에게만 표시됩니다. 커플 공개는 두 사람이 모두 동의한 경우에만 로그인한 모든 이용자에게 표시되며, 둘 중 누구나 언제든 해제할 수 있습니다. 신고 내용과 대화 사본은 운영자만 확인하며 신고 대상에게 알리지 않습니다. 차단 목록은 차단한 본인과 운영자(관리자)만 볼 수 있으며 상대에게 알리지 않습니다. 운영자는 분쟁 해결을 위해 차단을 풀 수 있고, 이 조치는 기록으로 남습니다. 팔로워·팔로잉 목록과 방명록 글은 로그인한 모든 이용자에게 표시되며, 방명록 글은 쓴 사람과 방명록 주인이 지울 수 있습니다. 친한 친구 목록은 본인만 볼 수 있으며 상대에게 알리지 않습니다. 초대 링크로 들어오면 초대한 사람에게 초대한 수가 표시됩니다. 단톡방의 대화, 참여한 사람, 방장, 채팅봇, 읽음 여부는 그 방에 참여한 이용자에게만 표시되며, 나중에 들어온 사람에게는 들어오기 전 대화가 보이지 않습니다.</p>`)}

  ${section(4, 'globe', '처리 위탁 및 국외 이전', `
    <p>서비스 제공(계약 이행)에 필요한 처리 위탁 및 보관을 위해 아래와 같이 개인정보를 이전합니다.</p>
    <div class="pp-table-wrap"><table class="pp-table pp-kv">
      <thead><tr><th>항목</th><th>내용</th></tr></thead>
      <tbody>
        <tr><th scope="row">이전받는 자</th><td>Supabase, Inc. (privacy@supabase.io)</td></tr>
        <tr><th scope="row">이전 국가</th><td>${CONFIG.TRANSFER_COUNTRY}</td></tr>
        <tr><th scope="row">이전 항목</th><td>제1항의 개인정보</td></tr>
        <tr><th scope="row">시기 및 방법</th><td>서비스 이용 시 암호화 통신(HTTPS)으로 전송</td></tr>
        <tr><th scope="row">업무</th><td>데이터베이스 저장, 인증, 실시간 메시지 처리, 사진·파일 저장(프로필 사진, 채팅 사진·파일)</td></tr>
        <tr><th scope="row">보유기간</th><td>제1항의 보유기간 또는 위탁계약 종료 시까지</td></tr>
        <tr><th scope="row">거부 방법과 영향</th><td>가입하지 않거나 탈퇴하여 거부할 수 있으며, 이 경우 서비스를 이용할 수 없습니다</td></tr>
      </tbody>
    </table></div>
    <p>Google 로그인 과정의 계정 인증에는 Google의 개인정보처리방침이 적용됩니다.</p>
    <p>정원 설정에서 ‘실제 날씨’를 고르면 이용자의 브라우저가 날씨 정보 제공자 Open-Meteo(스위스)에 고른 도시의 날씨를 직접 요청하며, 이때 접속 IP 주소가 Open-Meteo에 전달됩니다. 기기의 위치 정보는 사용하지 않습니다. 날씨를 ‘맑음·비·눈’ 중에서 직접 고르면 요청하지 않습니다.</p>`)}

  ${section(5, 'trash', '파기 절차와 방법', `
    <p>보유기간이 끝나거나 처리 목적을 달성한 개인정보는 지체 없이 파기합니다. 전자 파일은 복구하기 어려운 방법으로 삭제하고, 출력물은 분쇄합니다.</p>
    <p>프로필 사진을 바꾸거나 없애면 이전 사진 파일을, 보낸 사진·파일 메시지를 지우면 그 파일을 바로 삭제합니다. 탈퇴하면 프로필·멀티프로필 사진과 보낸 채팅 사진·파일, 단톡방 참여 기록과 보낸 단톡방 메시지, 만든 채팅봇, 취향 카드, 커플 공개, 차단 목록, 팔로우·친한 친구, 방명록(내가 쓴 글과 내 방명록), 초대 기록을 포함한 모든 정보를 삭제합니다. 상대를 차단하면 두 사람 사이의 팔로우와 방명록 글, 내 친한 친구 표시도 함께 지웁니다. 다만 대화 신고 기록은 부정이용 방지와 분쟁 대응을 위해 신고 처리 완료 후 1년간 보관한 뒤 파기합니다.</p>`)}

  ${section(6, 'user', '이용자의 권리와 행사 방법', `
    <p>이용자는 언제든지 개인정보의 열람, 정정, 삭제, 처리정지, 동의 철회, 회원 탈퇴를 요청할 수 있습니다. <a href="mailto:${CONFIG.CONTACT_EMAIL}">${CONFIG.CONTACT_EMAIL}</a> 로 요청하면 본인 확인 후 10일 이내에 조치하고 결과를 알립니다. 대리인을 통해서도 요청할 수 있습니다.</p>`)}

  ${section(7, 'shield', '안전성 확보 조치', `
    <ul class="pp-list">
      <li>전송 구간 암호화(HTTPS)</li>
      <li>데이터베이스 행 단위 접근 제어(RLS)로 권한 있는 이용자만 편지와 메시지 조회</li>
      <li>채팅 사진·파일은 비공개 저장소에 보관하고, 대화한 사람(단톡방은 그 방 사람)에게만 짧은 시간 유효한 주소로 제공</li>
      <li>웹페이지·실행 파일 등은 저장소에서 바로 열리지 않고 내려받기만 되도록 저장하며, 내려받기 전에 주의 안내</li>
      <li>멀티프로필이 지정된 친구는 원래 프로필을 조회할 수 없도록 접근 제어</li>
      <li>관리자 권한의 최소화와 관리 계정 보호</li>
      <li>접속 기록 보관과 점검</li>
    </ul>`)}

  ${section(8, 'cookie', '쿠키와 브라우저 저장소', `
    <p>서비스는 로그인 상태 유지와 화면·정원 설정(화면 모드, 메뉴 모양, 계절·날씨·시간·반딧불, 새해 카운트다운, 알림 소리·브라우저 알림 등)과 초대 링크로 들어온 경우의 초대 코드(로그인 전까지)를 기억하기 위해 브라우저 저장소(로컬 스토리지 등)를 사용합니다. 화면·정원 설정은 서버로 전송되지 않습니다. 브라우저 알림을 켜면 알림은 이용자의 기기 안에서만 만들어지며, 이를 위해 서버로 보내는 정보는 없습니다. 앱으로 설치(홈 화면에 추가)할 수 있도록 서비스 워커를 사용하며, 서비스 워커는 인터넷이 끊겼을 때 안내 화면을 보여 줄 뿐 파일이나 개인정보를 저장하지 않습니다. 브라우저 설정에서 삭제하거나 차단할 수 있으며, 이 경우 로그인이 유지되지 않을 수 있습니다.</p>`)}

  ${section(9, 'badge', '개인정보 보호책임자', `
    <div class="pp-table-wrap"><table class="pp-table pp-kv"><tbody>
      <tr><th scope="row">성명</th><td>${CONFIG.OPERATOR_NAME}</td></tr>
      <tr><th scope="row">직책</th><td>운영자</td></tr>
      <tr><th scope="row">이메일</th><td><a href="mailto:${CONFIG.CONTACT_EMAIL}">${CONFIG.CONTACT_EMAIL}</a></td></tr>
    </tbody></table></div>`)}

  ${section(10, 'scale', '권익침해 구제', `
    <div class="pp-table-wrap"><table class="pp-table">
      <thead><tr><th>기관</th><th>전화</th><th>누리집</th></tr></thead>
      <tbody>
        <tr><td>개인정보분쟁조정위원회</td><td>1833-6972</td><td><a href="https://www.kopico.go.kr" target="_blank" rel="noopener">www.kopico.go.kr</a></td></tr>
        <tr><td>개인정보침해신고센터</td><td>118</td><td><a href="https://privacy.kisa.or.kr" target="_blank" rel="noopener">privacy.kisa.or.kr</a></td></tr>
        <tr><td>대검찰청</td><td>1301</td><td><a href="https://www.spo.go.kr" target="_blank" rel="noopener">www.spo.go.kr</a></td></tr>
        <tr><td>경찰청</td><td>182</td><td><a href="https://ecrm.police.go.kr" target="_blank" rel="noopener">ecrm.police.go.kr</a></td></tr>
      </tbody>
    </table></div>`)}

  ${section(11, 'bell', '방침의 변경', `
    <p>이 방침이 바뀌면 시행 7일 전부터 서비스 화면에 알립니다. 이용자의 권리에 중대한 변경은 30일 전에 알립니다.</p>
    <div class="pp-table-wrap"><table class="pp-table">
      <thead><tr><th>버전</th><th>시행일</th><th>내용</th></tr></thead>
      <tbody>
        <tr><td>1.2.0</td><td>2026년 12월 14일</td><td>커플 공개, 대화 신고 항목 추가, 신고 기록 보관 기간(처리 완료 후 1년) 명시, 브라우저에 저장하는 화면 설정 항목 추가, 차단 항목 추가, 브라우저 알림 안내, 팔로우·친한 친구·방명록·친구 초대 항목 추가, 화면 모드·계절 설정과 앱 설치(서비스 워커) 안내, 상태 메시지·채팅 파일·단톡방(방장·채팅봇 포함)·취향 카드 항목 추가</td></tr>
        <tr><td>1.1.0</td><td>2026년 12월 7일</td><td>프로필 사진 올리기, 멀티프로필, 채팅 사진·링크, 손글씨·예약 편지, 정원 꾸미기·추억앨범, 접속 상태, 날씨 정보(Open-Meteo) 항목 추가</td></tr>
        <tr><td>1.0.0</td><td>2026년 12월 6일</td><td>최초 제정</td></tr>
      </tbody>
    </table></div>`)}

  <p class="pp-copy">© 2026 ${SVC}</p>`);
}
