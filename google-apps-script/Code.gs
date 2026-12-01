/************************************************************************
 * 에코시티 포레나 상가번영회 포털 — Google Apps Script 백엔드
 * ----------------------------------------------------------------------
 * 이 파일 하나로 구글 시트 3개(Signatures / Notices / Feedback)를 자동 생성하고
 * 포털 웹앱의 저장·조회를 처리합니다.
 *
 * 처음 한 번만:
 *   1) 구글 시트 새로 만들기 → 확장 프로그램 → Apps Script
 *   2) 이 파일 내용 전체를 붙여넣고 저장
 *   3) 편집기에서 함수 `setup` 을 한 번 실행 (시트 3개 + 기본 공지 생성, 권한 승인)
 *   4) 배포 → 새 배포 → 유형 '웹 앱'
 *        - 실행 계정: 나
 *        - 액세스 권한: 모든 사용자
 *      → 배포 → URL(…/exec) 복사
 *   5) 포털 관리자 화면 '설정'에 URL 입력(또는 config.js 의 apiUrl)
 *
 * 관리자 PIN 변경: 편집기에서 `setAdminPin("새비밀번호")` 실행
 * (기본 PIN 은 1677 입니다. 반드시 바꿔 주세요.)
 ************************************************************************/

var SHEET_SIGN = 'Signatures';
var SHEET_FB = 'Feedback';
var SHEET_NOTICE = 'Notices';
var DEFAULT_PIN = '1677';
var MAX_PIN_FAILS_PER_HOUR = 30;

var SIGN_HEADERS = ['접수시각', '호수', '상호', '대표자', '연락처',
  '안건1_회장추인', '안건2_관리비공개', '개인정보동의', '서명이미지', '접수경로', '비고', 'ID'];
var FB_HEADERS = ['접수시각', '호수', '상호', '연락처', '제목', '내용', '비공개', '접수경로', 'ID'];
var NOTICE_HEADERS = ['게시일', '구분', '제목', '내용', '공개', 'ID'];

/* ============================ 진입점 ============================ */

function doGet(e) {
  var p = (e && e.parameter) ? e.parameter : {};
  var action = p.action || 'ping';
  try {
    if (action === 'ping') {
      return out_({ ok: true, service: 'forena-sangga', version: '1.0', time: nowIso_() });
    }
    if (action === 'notices') {
      return out_({ ok: true, notices: getNotices_() });
    }
    if (action === 'admin') {
      return out_(adminData_(p.pin || ''));
    }
    return out_({ ok: false, error: '알 수 없는 요청입니다. (action=' + action + ')' });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '';
    if (!raw) return out_({ ok: false, error: '내용이 비어 있습니다.' });

    var body;
    try { body = JSON.parse(raw); }
    catch (err) { return out_({ ok: false, error: '요청 형식이 올바르지 않습니다.' }); }

    var action = body.action;
    if (action === 'sign') return out_(saveSign_(body));
    if (action === 'feedback') return out_(saveFeedback_(body));
    return out_({ ok: false, error: '알 수 없는 요청입니다. (action=' + action + ')' });
  } catch (err) {
    return out_({ ok: false, error: '저장 중 오류: ' + String(err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/* ============================ 저장 ============================ */

function saveSign_(b) {
  var room = str_(b.room, 30);
  var shop = str_(b.shop, 60);
  var owner = str_(b.owner, 30);
  var phone = str_(b.phone, 20);
  var agendas = Array.isArray(b.agendas) ? b.agendas : [];

  if (!room) return { ok: false, error: '호수를 입력해 주세요.' };
  if (!shop) return { ok: false, error: '상호를 입력해 주세요.' };
  if (!owner) return { ok: false, error: '대표자 성명을 입력해 주세요.' };
  if (!/^0[0-9]{1,2}-?[0-9]{3,4}-?[0-9]{4}$/.test(phone.replace(/\s/g, ''))) {
    return { ok: false, error: '연락처 형식이 올바르지 않습니다.' };
  }
  if (agendas.length === 0) return { ok: false, error: '동의할 안건을 선택해 주세요.' };
  if (b.privacy !== true && b.privacy !== 'true') {
    return { ok: false, error: '개인정보 수집·이용 동의가 필요합니다.' };
  }
  var sig = String(b.sig || '');
  if (sig.indexOf('data:image/') !== 0) return { ok: false, error: '서명 이미지가 없습니다.' };
  if (sig.length > 48000) return { ok: false, error: '서명 이미지가 너무 큽니다. 다시 서명해 주세요.' };

  var sh = sheet_(SHEET_SIGN, SIGN_HEADERS);
  var id = uid_();
  var at = str_(b.at, 40) || nowIso_();
  sh.appendRow([
    at, room, shop, owner, phone,
    has_(agendas, 'A1') ? 'O' : '',
    has_(agendas, 'A2') ? 'O' : '',
    '동의',
    sig,
    str_(b.src, 20) || 'web',
    '',
    id
  ]);
  return { ok: true, id: id, at: at };
}

function saveFeedback_(b) {
  var title = str_(b.title, 100);
  var bodyTxt = str_(b.body, 4000);
  if (!title) return { ok: false, error: '제목을 입력해 주세요.' };
  if (!bodyTxt) return { ok: false, error: '건의 내용을 입력해 주세요.' };

  var sh = sheet_(SHEET_FB, FB_HEADERS);
  var id = uid_();
  var at = str_(b.at, 40) || nowIso_();
  sh.appendRow([
    at, str_(b.room, 30), str_(b.shop, 60), str_(b.phone, 20),
    title, bodyTxt,
    (b.isPrivate === true || b.isPrivate === 'true') ? '비공개' : '공개',
    str_(b.src, 20) || 'web',
    id
  ]);
  return { ok: true, id: id };
}

/* ============================ 관리자 조회 ============================ */

function adminData_(pin) {
  if (!checkPin_(pin)) {
    return { ok: false, code: 'bad_pin', error: 'PIN이 올바르지 않습니다.' };
  }
  resetPinFails_();
  return {
    ok: true,
    signatures: readSignatures_(),
    feedback: readFeedback_(),
    time: nowIso_()
  };
}

function readSignatures_() {
  var sh = sheet_(SHEET_SIGN, SIGN_HEADERS);
  var values = sh.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[1] && !r[2]) continue;
    list.push({
      at: String(r[0] instanceof Date ? r[0].toISOString() : r[0] || ''),
      room: String(r[1] || ''),
      shop: String(r[2] || ''),
      owner: String(r[3] || ''),
      phone: String(r[4] || ''),
      agendas: [String(r[5] || '') === 'O' ? 'A1' : '', String(r[6] || '') === 'O' ? 'A2' : ''].filter(function (x) { return x; }),
      privacy: String(r[7] || '') === '동의',
      sig: String(r[8] || ''),
      src: String(r[9] || ''),
      memo: String(r[10] || ''),
      id: String(r[11] || '')
    });
  }
  return list;
}

function readFeedback_() {
  var sh = sheet_(SHEET_FB, FB_HEADERS);
  var values = sh.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[4]) continue;
    list.push({
      at: String(r[0] instanceof Date ? r[0].toISOString() : r[0] || ''),
      room: String(r[1] || ''),
      shop: String(r[2] || ''),
      phone: String(r[3] || ''),
      title: String(r[4] || ''),
      body: String(r[5] || ''),
      isPrivate: String(r[6] || '') === '비공개',
      src: String(r[7] || ''),
      id: String(r[8] || '')
    });
  }
  return list;
}

function getNotices_() {
  var sh = sheet_(SHEET_NOTICE, NOTICE_HEADERS);
  var values = sh.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    var title = String(r[2] || '');
    if (!title) continue;
    var pub = String(r[4] || '');
    if (pub === 'N' || pub === '비공개') continue;
    var d = r[0];
    var dateStr = '';
    if (d instanceof Date) {
      dateStr = Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd');
    } else {
      dateStr = String(d || '');
    }
    list.push({
      id: String(r[5] || ''),
      date: dateStr,
      tag: String(r[1] || '공지'),
      title: title,
      body: String(r[3] || '')
    });
  }
  list.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  return list;
}

/* ============================ PIN ============================ */

function checkPin_(pin) {
  if (!pin) return false;
  if (isLockedOut_()) return false;
  var ok = String(pin) === getAdminPin_();
  if (!ok) bumpPinFail_();
  return ok;
}

function isLockedOut_() {
  var st = pinFailState_();
  if (!st.since || !st.count) return false;
  var elapsed = Date.now() - st.since;
  if (elapsed > 3600 * 1000) { resetPinFails_(); return false; }
  return st.count >= MAX_PIN_FAILS_PER_HOUR;
}

function bumpPinFail_() {
  var st = pinFailState_();
  var now = Date.now();
  if (!st.since || now - st.since > 3600 * 1000) st = { count: 0, since: now };
  st.count += 1;
  PropertiesService.getScriptProperties().setProperty('PIN_FAIL', JSON.stringify(st));
}

function resetPinFails_() {
  PropertiesService.getScriptProperties().deleteProperty('PIN_FAIL');
}

function pinFailState_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('PIN_FAIL');
    return raw ? JSON.parse(raw) : { count: 0, since: 0 };
  } catch (e) { return { count: 0, since: 0 }; }
}

function getAdminPin_() {
  var v = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  return v || DEFAULT_PIN;
}

/* ============================ 초기 설정 도구 ============================ */

/** 편집기에서 한 번 실행: 시트 3개와 기본 공지를 만듭니다. */
function setup() {
  sheet_(SHEET_SIGN, SIGN_HEADERS);
  sheet_(SHEET_FB, FB_HEADERS);
  var n = sheet_(SHEET_NOTICE, NOTICE_HEADERS);
  if (n.getLastRow() <= 1) {
    n.appendRow([
      '2026-12-01', '공지',
      '[안내] 구글 시트 공지 추가 방법',
      '이 시트에 행을 추가하시면 포털 공지·자료실 맨 위에 자동으로 표시됩니다.\n\n' +
      '· 게시일: 2026-12-02 형식\n· 구분: 공지 / 법률안내 / 자료 중 하나\n' +
      '· 제목: 목록에 보일 제목\n· 내용: 본문 (줄바꿈 가능, 두 번 줄바꿈은 문단 구분)\n' +
      '· 공개: Y (비공개로 두려면 N)\n· ID: 비워 두셔도 됩니다.',
      'Y', 'notice-guide'
    ]);
  }
  PropertiesService.getScriptProperties().setProperty('SETUP_AT', nowIso_());
  return 'setup 완료: Signatures / Feedback / Notices 시트를 확인하세요.';
}

/** 편집기에서 실행: 관리자 PIN 변경  예) setAdminPin('2468') */
function setAdminPin(newPin) {
  var p = String(newPin || '').trim();
  if (p.length < 4) throw new Error('PIN은 4자리 이상으로 정해 주세요.');
  PropertiesService.getScriptProperties().setProperty('ADMIN_PIN', p);
  return '관리자 PIN이 변경되었습니다.';
}

/** 현재 설정 상태 확인 */
function checkSetup() {
  return {
    sheets: {
      signatures: sheet_(SHEET_SIGN, SIGN_HEADERS).getLastRow(),
      feedback: sheet_(SHEET_FB, FB_HEADERS).getLastRow(),
      notices: sheet_(SHEET_NOTICE, NOTICE_HEADERS).getLastRow()
    },
    pinSet: !!PropertiesService.getScriptProperties().getProperty('ADMIN_PIN'),
    defaultPin: !PropertiesService.getScriptProperties().getProperty('ADMIN_PIN'),
    now: nowIso_()
  };
}

/* ============================ 내부 도우미 ============================ */

function sheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('스크립트를 스프레드시트에 연결해 주세요. (확장 프로그램 → Apps Script)');
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    var r = sh.getRange(1, 1, 1, headers.length);
    r.setFontWeight('bold').setBackground('#eef1f6');
    sh.setFrozenRows(1);
  }
  return sh;
}

function out_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function str_(v, max) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (max && s.length > max) s = s.slice(0, max);
  return s;
}

function has_(arr, v) {
  for (var i = 0; i < arr.length; i++) if (arr[i] === v) return true;
  return false;
}

function uid_() {
  return 'S' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function nowIso_() {
  return new Date().toISOString();
}
