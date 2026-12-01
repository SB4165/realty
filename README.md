# 부동산 매물 (realty)

당근부동산 매물 링크를 붙여넣으면 정보를 자동으로 정리하고, 금리(이자)를 계산하는 PWA.

- 사이트: https://sb4165.github.io/realty/
- 화면: GitHub Pages (이 레포 루트)
- 서버: Google Apps Script 웹앱 (`gas/`) → 자산현황 스프레드시트의 `매물` 탭에 저장

## 구조
| 경로 | 내용 |
|---|---|
| `index.html`, `css/`, `js/` | 화면 (매물리스트 · 금리계산기) |
| `js/grid.js` | 표 표준 컴포넌트 (틀 고정, 전 열 필터·정렬, 열 너비 자동 맞춤, 엑셀 다운로드, 범위 복사, 모바일 카드) |
| `manifest.webmanifest`, `sw.js`, `icons/` | 앱 설치(PWA), Android 공유하기 대상 |
| `gas/Code.gs` | API (auth / list / add / update / delete), PIN 확인 |
| `gas/Parser.gs` | 당근부동산 페이지 파서 |
| `gas/Transit.gs` | 카카오 로컬 API: 버스정류장(필요 시 지하철) |

## Apps Script 설정
1. [script.new](https://script.new) 로 새 프로젝트 → 이름 `realty-api`
2. `gas/` 의 3개 파일 내용을 같은 이름으로 붙여넣기
3. 프로젝트 설정 → 스크립트 속성
   - `SHEET_ID`: 자산현황 스프레드시트 ID (URL의 `/d/` 와 `/edit` 사이)
   - `PIN`: 접속 PIN (6자리 이상 권장)
   - `KAKAO_KEY`: 카카오 REST API 키 (선택)
4. 편집기에서 `setupCheck` 실행 → 권한 승인 → 로그 확인 (`매물` 탭 자동 생성)
5. 배포 → 새 배포 → 웹앱 / 실행: 나 / 액세스: 모든 사용자 → URL(`…/exec`)을 `js/config.js` 의 `API_URL` 에 입력

## 보안
- 레포는 공개. 키·PIN·시트 ID는 코드에 없고 Apps Script 스크립트 속성에만 저장.
- 모든 API 요청은 PIN 확인. 10분 내 10회 실패 시 10분 잠금.
