// 꽃 도감: 보낼 수 있는 꽃과 꽃말. 키는 DB 의 style 값으로 저장된다 (20자 이하).
export const FLOWERS = {
  tulip:      { name: '튤립',      ink: '#e77fa6', tint: 'pink',   season: '봄',   meaning: '사랑의 고백',            note: '봄을 가장 먼저 알리는 꽃. 마음을 처음 전할 때 잘 어울려요.' },
  cosmos:     { name: '코스모스',  ink: '#a98be8', tint: 'lav',    season: '가을', meaning: '순정',                   note: '바람에 살랑이는 가을 길가의 꽃. 변하지 않는 마음을 담아요.' },
  daisy:      { name: '데이지',    ink: '#d9a93a', tint: 'butter', season: '봄',   meaning: '평화, 희망',             note: '해가 뜨면 피고 지면 오므리는 꽃. 소박한 응원을 전해요.' },
  rose:       { name: '장미',      ink: '#e8687f', tint: 'pink',   season: '늦봄', meaning: '사랑, 감사',             note: '가장 오래 사랑받아 온 꽃. 고마운 사람에게 건네 보세요.' },
  hydrangea:  { name: '수국',      ink: '#6f9be8', tint: 'sky',    season: '여름', meaning: '진심',                   note: '작은 꽃들이 모여 한 송이를 이뤄요. 함께여서 좋았던 사람에게.' },
  camellia:   { name: '동백',      ink: '#d9536e', tint: 'pink',   season: '겨울', meaning: '그 누구보다 당신을 사랑합니다', note: '눈 속에서도 붉게 피는 겨울 꽃. 한겨울의 고백에 어울려요.' },
  poinsettia: { name: '포인세티아', ink: '#e0605e', tint: 'peach', season: '겨울', meaning: '축복, 축하',             note: '연말을 밝히는 크리스마스 꽃. 한 해를 마무리하는 인사에.' },
  narcissus:  { name: '수선화',    ink: '#e0b53c', tint: 'butter', season: '초봄', meaning: '새로운 시작',            note: '겨울 끝자락에 피어 봄을 불러요. 새해를 맞는 친구에게.' },
  freesia:    { name: '프리지아',  ink: '#e3a63a', tint: 'butter', season: '봄',   meaning: '새로운 출발을 응원해',   note: '졸업과 입학 때 많이 건네는 꽃. 새 길을 걷는 사람에게.' },
  lilyvalley: { name: '은방울꽃',  ink: '#4fae86', tint: 'mint',   season: '봄',   meaning: '다시 찾은 행복',         note: '작은 종 모양 꽃이 조롱조롱. 힘든 시간을 지나온 친구에게.' },
  snowdrop:   { name: '스노드롭',  ink: '#7fa3d9', tint: 'sky',    season: '겨울', meaning: '희망, 위로',             note: '눈을 뚫고 피어나는 첫 꽃. 위로가 필요한 사람에게.' },
  sunflower:  { name: '해바라기',  ink: '#e8a23a', tint: 'peach',  season: '여름', meaning: '당신만을 바라봐요',      note: '해를 따라 고개를 돌리는 꽃. 늘 곁에 있어 준 사람에게.' },
};
export const FLOWER_KEYS = Object.keys(FLOWERS);
