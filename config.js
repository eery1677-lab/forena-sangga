/**
 * 에코시티 포레나 상가번영회 포털 — 사이트 설정
 * ------------------------------------------------------------
 * API_URL : 구글 Apps Script 웹 앱 주소(…/exec). 비워 두면 "테스트(Demo) 모드"로
 *           동작하며, 제출 내용은 이 기기 브라우저에만 임시로 저장됩니다.
 *           ※ 이 파일은 공개 저장소에 올라갑니다. 비밀번호나 개인정보를 넣지 마세요.
 *           ※ 실제 데이터는 구글 시트에만 저장됩니다.
 */
window.FORENA_CONFIG = {
  // 예: "https://script.google.com/macros/s/AKfycb.../exec"
  apiUrl: "https://script.google.com/macros/s/AKfycbwlBlW8wRMxUyJ-appjmyoc1EmTHcLQqDEPvb1O7UhAWOHmLPTZnLox8h-sZQEgQyhx/exec",

  // Demo 모드에서 관리자 화면을 열 때 쓰는 PIN (실제 모드에서는 서버가 검사합니다)
  demoPin: "1677",

  // 안건 기본값 — 연결 전/서버 응답이 없을 때만 쓰입니다.
  //   실제 안건은 회장님 관리자 화면(「안건 관리」)에서 추가·수정·마감합니다. (구글 시트 'Agendas')
  agendas: [
    {
      id: "A1",
      label: "회장 선출 추인",
      title: "에코시티 포레나 상가번영회 회장(안일) 선출 추인 동의",
      description: "전임 회장 사임에 따라 후임 회장으로 선출된 안일 님의 취임을 추인합니다.",
      defaultChecked: true
    },
    {
      id: "A2",
      label: "관리비 공개·주차수익 차감",
      title: "관리비 장부 공개 및 주차수익 공용관리비 차감 공동 요구",
      description: "집합건물법 제26조에 따른 관리비·주차수익 장부 공개와, 주차장 유지비의 수익금 우선 차감을 관리단에 공동으로 요구합니다.",
      defaultChecked: true
    }
  ],

  orgName: "에코시티 포레나 상가번영회",
  orgAddress: "전북 전주시 덕진구 세병로 21 에코시티 포레나 상가 2동 136호",
  chairName: "안일",
  chairPhone: "010-3625-1677"
};
