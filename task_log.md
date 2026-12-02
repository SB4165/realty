# Task Log

## [2026-12-01 14:30] 부동산 매물 앱 v1 구축
- **Instruction**: 당근부동산 링크 입력→확인→매물 정보 자동 등록, 금리계산기 탭(부족금 자동 대출), 표 리스트(모바일 최적화), 삭제, 원문 링크 작은 버튼, 단독 사이트+앱 설치. 자산웹 연동은 마지막.
- **Changes**:
  - 카카오 디벨로퍼스 앱 `realty`(ID 1675006) 생성, 카카오맵 API 활성화(무료 쿼터)
  - `gas/Code.gs`, `gas/Parser.gs`, `gas/Transit.gs`: API·파서·버스정류장 조회
  - `index.html`, `css/app.css`, `js/{config,grid,app,calc}.js`: UI, 표 표준, 금리계산기
  - `manifest.webmanifest`, `sw.js`, `icons/*`: PWA 설치, Android 공유 대상
  - 파서는 실제 당근 매물 5건으로 검증, UI는 모의 API로 데스크톱/모바일(390px) 검증
- **Result & Status**: 코드 완료. 남은 일 → Apps Script 배포(사용자), `js/config.js` API_URL 입력, 실링크 테스트, 자산웹 부동산 탭 연동(마지막)

## [2026-12-02 08:10] 부동산 매물 앱 v1.1 다중 사이트 + 버스정류장
- **Instruction**: 직방·다방·피터팬·네이버부동산 링크도 등록, 버스정류장 연동 수정. 자산웹 연동은 제외
- **Changes**:
  - `gas/Sources.gs`(신규): 링크 판별, 직방 API·다방 API 수집, naver.me → 매물번호(lz-string 해제)
  - `gas/Code.gs`: 출처 열, add(자동/needManual), addManual, 출처+매물번호 중복 확인, 주소 변경 시 좌표 재계산
  - `gas/Transit.gs`: 카카오는 좌표·지하철만(카카오 로컬 API는 버스정류장 0건 확인)
  - `js/extra.js`(신규): 붙여넣기 자동 채우기, 버스정류장 OpenStreetMap(Overpass) 브라우저 조회
  - `js/app.js`: 출처 배지/열, 직접 입력·정보 수정 폼, 버스 조회 버튼, 등록 후 자동 버스 조회
  - Apps Script 배포 버전 2 (같은 URL)
- **확인 결과**: Google 서버에서 피터팬(403)·네이버 매물 API(접속 불가)·Overpass(접속 불가) 차단 → 피터팬·네이버는 붙여넣기/직접 입력, 버스는 브라우저 조회. 실서버: 당근·직방·다방 수집 정상, 네이버 매물번호 추출 정상, 직방 매물 버스 "삼전동현대APT 302m"
- **Result & Status**: 완료. 남은 일: 자산웹 부동산 탭 연동(보류)

## [2026-12-02 12:16] v1.2 피터팬·다방 앱 공유 단축링크 인식
- **Instruction**: 피터팬(peterpanz.onelink.me)·다방(redirect.dabangapp.com) 앱 공유 문구/링크 입력 시 "지원하는 매물 링크" 오류 수정. 직방은 정상
- **Changes**:
  - `js/app.js`: URL_RE에 두 단축링크 추가, needManual 시 공유 문구를 직접 입력 폼에 넘겨 자동 채우기, 매물번호 없는 신규도 붙여넣기 안내 표시
  - `js/app.js`: Android 공유하기로 들어온 문구 전체 전달
  - `js/extra.js`: 한 줄로 붙은 공유 문구 재분할, 공유 문구 인식 — `위치:`/`주소:`, `건물 형태:`, `가격:`(거래유형 없음 → `/` 있으면 월세, 없으면 전세), 원룸·투룸·쓰리룸 → 방 개수, 제목 자동 생성
  - `gas/Sources.gs`: `idFromShort_` 리다이렉트 추적(최대 6단계, 앱 스킴 미추적)으로 매물번호 추출
  - `gas/Code.gs`: 단축링크 해석 시 원문 주소로 저장, 번호 못 찾으면 needManual, `testShort()` 추가
  - `index.html`·`sw.js`: 캐시 버전 갱신(realty-v4, extra v4, app v3)
  - Apps Script 배포 버전 3 (같은 URL)
- **확인 결과**: 실서버 — onelink 301 → peterpanz.com/house/20132444(피터팬은 403이라 직접 입력, 공유 문구로 자동 채움), 다방 302 → room/6adb07c62621ff529db5a5e1 → 자동 수집 정상(투룸 전세 3억2500). 당근·직방·다방·네이버 기존 경로 정상
- **Result & Status**: 완료
