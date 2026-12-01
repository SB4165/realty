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
