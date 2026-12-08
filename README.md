# Memory Garden · 겨울 편지 정원

2026년의 끝, 고마운 사람에게 **편지·꽃·무지개·하트**를 보내고, 카톡처럼 **1:1 메시지**를 주고받는 웹사이트입니다.
받은 마음은 나만의 파스텔 정원에 꽃과 무지개, 하트로 피어납니다.

- 미리보기(로그인 없이, 저장 안 됨): `index.html?demo=1`
- 빌드 과정 없는 정적 사이트입니다 (HTML · CSS · JS 모듈).

## 기능

| 영역 | 내용 |
| --- | --- |
| 로그인 | Google 로그인 (Supabase Auth, PKCE) · 첫 로그인 때 이름 설정, 만 14세 미만은 법정대리인 정보·동의 |
| 정원 | 받은 꽃(튤립·코스모스·데이지·장미·수국), 무지개, 하트, 편지가 정원에 놓임. 눌러서 열기 |
| 편지함 | 받은/보낸 편지, 종류별 보기, NEW·읽음 표시, 답장·하트로 답하기, 내 편지함에서 지우기 |
| 보내기 | 받는 사람, 종류, 편지지(눈꽃·벚꽃·민트·라벤더·겨울밤)/꽃 종류, 실시간 미리보기, 날아가는 편지 효과 |
| 메시지 | 대화 목록, 안 읽은 수, 말풍선, 날짜 구분선, 읽음 `1`, 입력 중 표시, 보낸 메시지 삭제, 사진·파일(25MB까지, 끌어다 놓기 가능)·링크 보내기, 사라지는 메시지(1:1, 5분·1시간·24시간·7일) |
| 단톡방 | 30명까지, 방 이름, 친구 초대, 나가기, 읽지 않은 사람 수, 입력 중 표시, `@` 로 친구 태그 (들어오기 전 대화는 안 보임) |
| 방장 | 단톡방을 만든 사람이 방장. 친구 내보내기, 방장 넘기기. 방장이 나가면 가장 먼저 들어온 친구가 방장 |
| 채팅봇 | 방장이 정해진 시각(한 번·매일·매주)에 '정원 봇'이 보낼 메시지를 예약. 방마다 10개까지, 1분마다 서버(pg_cron)가 보냄 |
| @모두 | 단톡방에서 `@모두` 로 모든 친구에게 알림 |
| 취향 카드 | 좋아하는 노래, 취미(8개까지), 좋아하는 음식·음료·계절·색깔·장소·영화·책·MBTI. 친구 카드에서 보고, 나와 겹치는 취향을 표시 |
| 관리자 | 설정 → 관리자 (관리자 계정에만 보임). 신고 처리(대화 사본 확인, 메시지 삭제), 회원 찾기·이용 정지·해제, 법정대리인 동의 승인, 누구의 차단이든 풀기, 관리자 지정·해제(자기 자신은 다른 관리자만 해제), 조치 기록. 관리자는 아무도 차단할 수 없고 친구 카드에 '운영자'로 표시. 새 관리자는 다음 접속 때 한 번 알림. 정지된 계정은 로그인해도 잠금 화면만 보이고(서버도 모든 읽기·쓰기를 막음), 탈퇴 후 같은 Google 계정으로 재가입 불가 |
| 내 ID | 프로필에서 내 ID(UUID)를 보고 복사. 친구 탭 ⋮ → ID로 친구 찾기 |
| 프로필 | 사진이 없으면 사람마다 다른 기본 캐릭터(눈사람·곰·고양이·토끼·펭귄·병아리·여우·새싹). 캐릭터·이름 첫 글자와 배경색을 직접 고르거나 사진 올리기. 프로필 카드: 배경(8가지), 게시물·팔로워·팔로잉 수, 생일·지역·하는 일·링크, 게시물·숏폼·취향·저장 탭, 비공개 계정(팔로우 요청 수락제). 편집 화면에서 바로 미리보기 |
| 피드 | 사진 게시물(최대 10장, 넘겨 보기)과 숏폼(60초·50MB 이하). 공개 범위: 전체 회원 / 팔로워만 / 친한 친구만. 좋아요(두 번 탭), 댓글·답글, #해시태그, 저장, 신고. 팔로잉·전체·숏폼 피드와 추천 친구 |
| 알림 | 🔔 팔로우(바로 맞팔), 팔로우 요청 수락·삭제, 좋아요·댓글·답글. 실시간으로 받고 90일 뒤 지움 |
| 답장 | 1:1·단톡방 모두. 말풍선을 길게 누르거나(휴대폰) 오른쪽 클릭·↩ 버튼(컴퓨터) → 답장·복사·삭제. 인용을 누르면 원래 메시지로 이동 |
| 친구들 | 접속 중 표시(Presence), 팔로우·맞팔로우, 친한 친구(나만 봄), 초대 링크(들어오면 서로 팔로우). 카드의 ⋮ 메뉴에 꽃·무지개·하트·눈뭉치, 방명록, 팔로워 보기, 신고·차단 |
| 방명록 | 친구의 방명록에 200자 한마디. 쓴 사람과 방명록 주인이 지울 수 있음, 정원에 내 방명록 카드 |
| 설정 | 화면 모드(밝게·어둡게·기기 설정), 메뉴 모양, 계절(봄·여름·가을·겨울 정원), 날씨·시간, 알림, 앱으로 설치(PWA) |
| 하단 | © 2026, 밑줄 친 `version 1.0.0` 버튼(눌러서 릴리스 노트와 눈송이 효과), 개인정보 처리방침(모달, `privacy.html`) |

## 파일

| 파일 | 역할 |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | 화면과 동작 |
| `api.js` | Supabase 연결과 `?demo=1` 미리보기용 메모리 데이터 |
| `privacy.js`, `privacy.html` | 개인정보 처리방침 (모달과 단독 페이지가 같은 내용 사용) |
| `config.js` | Supabase 주소·공개 키, 서비스명, 방침의 시행일·보호책임자 |
| `sw.js`, `manifest.webmanifest`, `icons/` | 앱 설치(PWA)와 알림. 서비스 워커는 파일을 저장하지 않고, 인터넷이 끊기면 안내 화면만 보여 줌 |
| `vendor/supabase-2.120.0.js` | supabase-js UMD 번들 (CDN 의존 없음, MIT) |
| `supabase/migrations/…_memory_garden.sql` | DB 스키마 (이미 적용됨) |

## 데이터베이스 (Supabase, 서울 리전에 적용 완료)

같은 프로젝트를 쓰는 다른 서비스와 섞이지 않도록 모든 객체에 `mg_` 접두어를 붙였습니다.

- `mg_profiles`: 이름·사진·소개 (로그인한 이용자끼리 조회). `status` 는 이용자가 직접 바꿀 수 없음
- `mg_letters`: 편지·꽃·무지개·하트. 보낸 사람과 받는 사람만 조회. 수정·삭제는 RPC로만
- `mg_messages`: 1:1 메시지. 두 사람만 조회, 보낸 사람만 삭제
- `mg_dm_timers`: 사라지는 메시지 설정(두 사람만 조회, 바꾸기는 `mg_dm_timer_set`). 켜진 뒤 보낸 메시지에 트리거가 `expires_at` 을 넣고, `mg_dm_expire()` 를 pg_cron 이 1분마다 실행해 지움. 첨부 파일은 `mg_file_trash` 에 넣고 보낸 사람의 앱이 접속할 때 저장소에서 지움 (SQL로는 저장소 파일을 못 지움)
- `mg_groups`, `mg_group_members`, `mg_group_messages`: 단톡방. 방에 있는 사람만 조회, 만들기·초대·나가기는 함수(`mg_group_*`)로만
- `mg_admins`, `mg_admin_actions`: 관리자 목록과 조치 기록. 클라이언트에서 직접 못 읽음, `mg_admin_*` 함수가 관리자인지 확인. 관리자 추가는 관리자 화면 → 회원 → '관리자로 정하기' (또는 `select mg_admin_grant(...)` 를 관리자 계정으로)
- `mg_group_bots`: 채팅봇 예약. 방 사람은 조회만, 추가·삭제는 방장만 함수로. `mg_group_bot_tick()` 을 pg_cron 이 1분마다 실행
- `mg_profiles.fav_song`, `hobbies`, `tastes`: 취향 카드 (멀티프로필을 보여 주는 친구에게는 숨김)
- 프로필 사진 대신 기본 캐릭터: `avatar_url = 'mg:<캐릭터|letter>:<색>'` (사진이 없으면 사람마다 정해진 캐릭터). `mg_profiles.cover`: 프로필 카드 배경 이름 (없으면 자동)
- `mg_posts`, `mg_post_likes`, `mg_post_comments`, `mg_post_saves`: 게시물·숏폼. 공개 범위는 `mg_can_see_post` 로 RLS에서 거름(차단·비공개 계정 포함). 목록은 `mg_feed`, 하나는 `mg_post_one`. 사진·영상은 비공개 버킷 `mg-posts`(50MB, 서명 URL)에 `<내 id>/<이름>` 으로 저장, 게시물을 지우면 `mg_file_trash` 를 거쳐 앱이 지움
- `mg_follow_requests`: 비공개 계정 팔로우 요청. 수락은 `mg_follow_accept`, 비공개를 끄면 대기 요청을 자동 수락
- `mg_notifications`: 트리거가 만드는 알림(팔로우·요청·수락·좋아요·댓글·답글). 본인만 조회, pg_cron `mg-notif-purge` 가 90일 지난 알림 삭제
- `mg_profiles.is_private`, `birthday`(MM-DD), `location`, `job`, `link`: 자세한 프로필 (멀티프로필을 보여 주는 친구에게는 숨김)
- `mg_guardian_consents`: 법정대리인 정보. 본인만 조회
- RPC: `mg_join`, `mg_conversations`, `mg_mark_messages_read`, `mg_mark_letter_read`, `mg_hide_letter`, `mg_leave`
- Realtime: 위 세 테이블 변경 구독 + 비공개 채널 `mg-garden`(접속자, 눈뭉치), `mg-dm:<id>_<id>`(입력 중)
- pg_cron `mg-guardian-pending-purge`: 동의 확인이 5일 넘게 안 된 아동 가입 정보 파기

### 아동 가입 승인 (운영자)

만 14세 미만 가입자는 `guardian_pending` 상태로 시작해 보내기가 막혀 있습니다. 법정대리인에게 동의를 확인한 뒤 Supabase SQL 에디터에서 실행하세요.

```sql
-- 대기 목록
select p.id, p.display_name, g.guardian_name, g.guardian_contact, g.requested_at
from mg_guardian_consents g join mg_profiles p on p.id = g.user_id
where g.verified_at is null;

-- 승인
select mg_verify_guardian('<user id>');
```

## 배포 전 할 일

1. **정적 호스팅**: 이 폴더를 그대로 GitHub Pages, Netlify, Vercel, Cloudflare Pages 등에 올립니다.
2. **Supabase 리디렉션 URL**: Supabase 대시보드 → Authentication → URL Configuration → Redirect URLs 에 배포 주소를 추가합니다 (예: `https://example.com/` 과 `https://example.com/index.html`).
   Google 로그인은 이 프로젝트에 이미 켜져 있어 Google Cloud 쪽은 바꿀 필요가 없습니다.
3. **`config.js`**: `OPERATOR_NAME`(개인정보 보호책임자 성명)과 `POLICY_EFFECTIVE_DATE`(시행일)를 채웁니다.
4. 로컬에서 보기: `python3 -m http.server 8000` 후 `http://localhost:8000` (로그인하려면 이 주소도 Redirect URLs 에 추가).

## 알아둘 점

- **회원 탈퇴**는 이 서비스의 프로필·편지·메시지를 모두 지웁니다. 같은 Supabase 프로젝트를 다른 서비스와 함께 쓰므로 Google 계정 자체(auth.users)는 지우지 않습니다.
- 나이는 이용자 본인이 선택합니다. 법정대리인 동의는 운영자가 직접 확인해야 가입이 완료됩니다.
- 친구 목록은 이 서비스에 가입한 모든 이용자입니다 (작은 모임용).

© 2026 Memory Garden
