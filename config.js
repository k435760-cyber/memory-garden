// 사이트 설정. 배포 전에 [대괄호] 항목을 채워 주세요.
export const CONFIG = {
  SUPABASE_URL: 'https://dbneonomwrqwlbitwdtr.supabase.co',
  // 공개(publishable) 키: 브라우저에 노출되어도 되는 키입니다. 데이터는 RLS 로 보호됩니다.
  SUPABASE_KEY: 'sb_publishable_Smg0o4U5qYTkrLygwhVUSA_YM7HwKjM',

  SERVICE_NAME: 'Memory Garden',
  SERVICE_NAME_KO: '겨울 편지 정원',
  VERSION: '1.2.2',
  POLICY_VERSION: '1.2.0', // 개인정보 처리방침 버전 (앱 버전과 별도)

  // 개인정보 처리방침
  POLICY_EFFECTIVE_DATE: '2026년 12월 14일',
  POLICY_NOTICE_UNTIL: '2026-12-21', // 이 날짜까지 앱 안에 개정 안내를 띄운다
  OPERATOR_NAME: '[운영자 성명]',
  CONTACT_EMAIL: 'hello@studychair.kr',
  TRANSFER_COUNTRY: '대한민국 (서울, AWS ap-northeast-2)',
};
