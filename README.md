# 에코시티 포레나 상가번영회 포털

전주 에코시티 포레나 상가번영회의 공식 모바일 포털입니다.
빌드 도구 없이 **순수 HTML/CSS/JavaScript**로 동작하며 GitHub Pages에 바로 배포됩니다.

- **포털 주소**: https://eery1677-lab.github.io/forena-sangga/
- **연결 안내서**: [SETUP.md](SETUP.md)

## 메뉴 4개

| 탭 | 내용 |
|---|---|
| ✍️ 전자서명 | 안건 선택 → 호수·상호·대표자·연락처 → 개인정보 동의 → 손가락 자필 서명 → 제출 |
| 📋 공지·자료 | 관리비 분석, 법률안내, 포털 사용법 (구글 시트 `Notices`에 추가하면 자동 표시) |
| 📢 건의함 | 상인 애로사항 접수(비공개 선택 가능) |
| 🔒 회장님 | PIN 잠금 → 접수 현황, **인쇄용 연명부 PDF**, CSV 내려받기, 구글 시트 연결 설정 |

## 구성 파일

```
index.html                 화면 4개 탭
config.js                  웹앱 URL·안건 문구·PIN(테스트용) 설정
assets/style.css           화면 + A4 인쇄용 CSS
assets/data.js             기본 내장 공지 3건
assets/app.js              서명 패드·제출·관리자·인쇄 로직
google-apps-script/Code.gs 구글 시트 백엔드 (Signatures / Feedback / Notices 자동 생성)
SETUP.md                   구글 시트 연결 5분 안내서
```

## 동작 방식

1. 상인이 포털에서 서명 → 앱이 Apps Script 웹 앱으로 JSON 전송(`text/plain`, CORS 프리플라이트 없음)
2. Apps Script가 구글 시트 `Signatures`에 행 추가(서명은 PNG DataURL로 저장, 셀 길이 제한 대응해 축소)
3. 회장님이 PIN 인증 → Apps Script가 PIN 확인 후에만 목록 반환
4. `window.print()` + `@media print` 로 A4 연명부 출력(호수·상호·대표자·연락처·안건·개인정보 동의·자필 서명)

`config.js`의 `apiUrl`이 비어 있으면 **테스트(Demo) 모드**로 동작하며 제출 내용은 그 기기 브라우저(localStorage)에만 저장됩니다.

## 보안·개인정보

- 개인정보와 서명은 **구글 시트에만** 저장됩니다. 정적 사이트에는 저장되지 않습니다.
- 관리자 목록은 서버(Apps Script)에서 PIN을 검사한 뒤에만 반환됩니다. PIN은 `Code.gs`의 Script Properties에 있습니다.
- 기본 PIN `1677`은 **반드시 변경**해 주세요. (`setAdminPin('새번호')`)
- 안건 처리·제출 완료 후 시트 데이터를 파기해 주세요.

## 수정할 때

`assets/`·`config.js`를 고쳐 배포하면 브라우저가 최대 10분간 예전 파일을 캐시할 수 있습니다.
`index.html`의 `?v=날짜` 값을 함께 올려 주세요(예: `app.js?v=20261202`).
