/* ============================================================
   에코시티 포레나 상가번영회 포털 — 동작 스크립트
   순수 바닐라 JS / 빌드 없음 / 카카오톡 인앱 브라우저 대응
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.FORENA_CONFIG || {};
  var BUILTIN = window.FORENA_NOTICES || [];
  var LS_API = "forena_api_url_v1";
  var LS_DEMO_SIG = "forena_demo_sig_v1";
  var LS_DEMO_FB = "forena_demo_fb_v1";
  var LS_DEMO_AGENDA = "forena_demo_agenda_v1";
  var LS_DEMO_NOTICE = "forena_demo_notice_v1";

  var $ = function (id) { return document.getElementById(id); };

  var state = {
    tab: "sign",
    apiUrl: "",
    live: false,
    pin: "",
    signatures: [],
    feedback: [],
    agendas: [],        // 방문자에게 보이는 진행 중 안건
    adminAgendas: [],   // 관리자 화면의 전체 안건(마감 포함)
    loaded: false,
    noticesLoaded: false,
    agendasLoaded: false,
    serverAgendaOK: false,  // 서버(Apps Script)가 안건·공지 관리 기능을 지원하는지
    agendaFilter: ""        // 관리자 화면 「안건별로 보기」 선택값 (""=전체)
  };

  /* ---------------- 공통 유틸 ---------------- */
  function toast(msg, ms) {
    var el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove("show"); }, ms || 2600);
  }

  function lsGet(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function fmtAt(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function fmtAtFull(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.getFullYear() + "." + pad2(d.getMonth() + 1) + "." + pad2(d.getDate()) + " " +
      pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function todayKr() {
    var d = new Date();
    return d.getFullYear() + ". " + (d.getMonth() + 1) + ". " + d.getDate() + ".";
  }

  /* ---------------- 안건 목록 ---------------- */

  /** 안건 한 건을 화면용으로 정리 */
  function normalizeAgenda(a) {
    var title = String(a.title || a.label || "").trim();
    var short = String(a.label || "").trim();
    if (!short) short = title.length > 18 ? title.slice(0, 18) + "…" : title;
    return {
      id: String(a.id || "").trim(),
      no: Number(a.no) || 0,
      title: title,
      short: short,
      description: String(a.description || a.desc || "").trim(),
      status: a.status === "closed" ? "closed" : "active",
      defaultChecked: !(a.defaultChecked === false || a.defaultChecked === "false" || a.defaultChecked === "N")
    };
  }

  // config.js 의 agendas 는 연결 전/실패 시 쓰는 기본값
  var FALLBACK_AGENDAS = (function () {
    var src = CFG.agendas || [];
    return src.map(function (a, i) {
      return normalizeAgenda({
        id: a.id || ("A" + (i + 1)),
        no: i + 1,
        title: a.title || a.label || ("안건 " + (i + 1)),
        label: a.label || "",
        description: a.description || a.desc || "",
        status: "active",
        defaultChecked: a.defaultChecked !== false
      });
    });
  })();

  function demoAgendas() {
    var saved = lsGet(LS_DEMO_AGENDA, null);
    if (saved && saved.length) return saved.map(normalizeAgenda);
    return FALLBACK_AGENDAS.map(normalizeAgenda);
  }

  function agendaSource() {
    if (state.adminAgendas.length) return state.adminAgendas;
    if (state.agendasLoaded) return state.agendas;
    return FALLBACK_AGENDAS;
  }

  function agendaMap() {
    var map = {};
    agendaSource().forEach(function (a, i) {
      map[a.id] = { no: a.no || (i + 1), short: a.short, title: a.title };
    });
    return map;
  }

  function agendaShort(id) {
    var map = agendaMap();
    return map[id] ? map[id].short : id;
  }

  function agendaTitleOf(id) {
    var map = agendaMap();
    return map[id] ? map[id].title : id;
  }

  /** 방문자 화면 안건 목록 렌더 */
  function renderAgendaList() {
    var box = $("agendaList");
    if (!box) return;
    var list = agendaSource().filter(function (a) { return a.status !== "closed"; });
    if (!list.length) {
      box.innerHTML = '<p class="hint">지금은 진행 중인 안건이 없습니다. 관리자에게 문의해 주세요.</p>';
      return;
    }
    box.innerHTML = list.map(function (a, i) {
      return '<label class="agenda">' +
        '<input type="checkbox" name="agenda" value="' + esc(a.id) + '"' + (a.defaultChecked ? " checked" : "") + '>' +
        '<span class="agenda-body">' +
          '<span class="agenda-no">안건 ' + (i + 1) + '</span>' +
          '<span class="agenda-title">' + esc(a.title) + '</span>' +
          (a.description ? '<span class="agenda-desc">' + esc(a.description).replace(/\n/g, "<br>") + '</span>' : '') +
        '</span>' +
      '</label>';
    }).join("");
    Array.prototype.forEach.call(box.querySelectorAll('input[name="agenda"]'), function (b) {
      b.addEventListener("change", function () { clearErr("errAgenda"); });
    });
    var hint = $("agendaHint");
    if (hint) {
      hint.textContent = list.length > 1
        ? "모두 동의하시면 그대로 두시면 됩니다. 일부만 동의하셔도 됩니다."
        : "동의하시면 체크된 그대로 제출해 주세요.";
    }
  }

  /** 서버(또는 기본값)에서 안건 목록 불러오기 */
  function loadAgendas() {
    if (!state.live) {
      state.agendas = demoAgendas();
      state.adminAgendas = state.agendas;
      state.agendasLoaded = true;
      renderAgendaList();
      return;
    }
    apiGet("action=agendas").then(function (res) {
      if (Array.isArray(res.agendas)) {
        state.agendas = res.agendas.map(normalizeAgenda).filter(function (a) { return !!a.id; });
        state.agendasLoaded = true;
      }
      renderAgendaList();
    }).catch(function () {
      // 구버전 Apps Script(안건 목록 미지원)나 일시 오류 → 기본 안건 그대로 유지
      state.agendasLoaded = false;
      renderAgendaList();
    });
  }

  /* ---------------- 탭 ---------------- */
  var TABS = ["sign", "notices", "feedback", "admin"];

  function switchTab(name, silent) {
    if (TABS.indexOf(name) < 0) name = "sign";
    state.tab = name;
    TABS.forEach(function (t) {
      var btn = $("tab-" + t);
      var panel = $("panel-" + t);
      var on = t === name;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      panel.classList.toggle("is-active", on);
      if (on) { panel.removeAttribute("hidden"); } else { panel.setAttribute("hidden", ""); }
    });
    if (!silent) {
      if (history.replaceState) history.replaceState(null, "", "#" + name);
      window.scrollTo(0, 0);
    }
    if (name === "sign" && pad.canvas && pad.canvas.width < 10) padResize();
    if (name === "notices") renderNotices();
    if (name === "admin" && state.pin) loadAdmin();
  }

  TABS.forEach(function (t) {
    $("tab-" + t).addEventListener("click", function () { switchTab(t); });
  });

  /* ---------------- 설정 / 모드 ---------------- */
  function resolveApi() {
    var saved = "";
    try { saved = localStorage.getItem(LS_API) || ""; } catch (e) { saved = ""; }
    saved = saved.trim();
    var cfg = (CFG.apiUrl || "").trim();
    // 사이트 전체 설정(config.js)이 있으면 그것이 우선, 없으면 이 기기 설정 사용
    return cfg || saved;
  }

  function refreshMode() {
    state.apiUrl = resolveApi();
    state.live = !!state.apiUrl;
    var line = $("modeLine");
    var text = $("modeText");
    if (!line) return;
    line.hidden = false;
    if (state.live) {
      line.classList.remove("demo");
      text.innerHTML = "구글 시트와 연결되어 있습니다. 제출 내용이 실시간으로 저장됩니다.";
    } else {
      line.classList.add("demo");
      text.innerHTML = "<b>테스트(Demo) 모드</b> — 구글 시트 연결 전이라 제출 내용이 <b>이 기기에만</b> 임시 저장됩니다.";
    }
  }

  /* ---------------- 서명 패드 ---------------- */
  var pad = {
    canvas: null, ctx: null, dpr: 1,
    drawing: false, hasInk: false, last: null
  };

  function padResize() {
    var c = pad.canvas;
    var rect = c.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    c.width = Math.max(1, Math.round(rect.width * dpr));
    c.height = Math.max(1, Math.round(rect.height * dpr));
    var ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#12274a";
    pad.ctx = ctx;
    pad.dpr = dpr;
    if (pad.hasInk) pad.hasInk = false;
    setPadGuide();
  }

  function setPadGuide() {
    var wrap = pad.canvas.parentNode;
    wrap.classList.toggle("is-signed", pad.hasInk);
  }

  function padPoint(e) {
    var r = pad.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function padStart(e) {
    if (e.button !== undefined && e.button !== 0) return;
    pad.drawing = true;
    pad.last = padPoint(e);
    if (pad.canvas.setPointerCapture && e.pointerId != null) {
      try { pad.canvas.setPointerCapture(e.pointerId); } catch (err) {}
    }
    // 점 하나만 찍어도 보이게
    pad.ctx.beginPath();
    pad.ctx.arc(pad.last.x, pad.last.y, 1.2, 0, Math.PI * 2);
    pad.ctx.fillStyle = "#12274a";
    pad.ctx.fill();
    pad.hasInk = true;
    setPadGuide();
    clearErr("errSign");
  }

  function padMove(e) {
    if (!pad.drawing) return;
    var p = padPoint(e);
    pad.ctx.beginPath();
    pad.ctx.moveTo(pad.last.x, pad.last.y);
    pad.ctx.lineTo(p.x, p.y);
    pad.ctx.stroke();
    pad.last = p;
  }

  function padEnd() {
    pad.drawing = false;
    pad.last = null;
  }

  function clearPad() {
    pad.ctx.clearRect(0, 0, pad.canvas.width, pad.canvas.height);
    pad.hasInk = false;
    setPadGuide();
  }

  /** 서명 영역만 잘라 PNG DataURL 로 만든다 (시트 셀 길이 제한 대응) */
  function padDataUrl() {
    if (!pad.hasInk) return "";
    var c = pad.canvas;
    var w = c.width, h = c.height;
    var data;
    try { data = pad.ctx.getImageData(0, 0, w, h).data; }
    catch (e) { return safeCanvasUrl(c); }

    var minX = w, minY = h, maxX = -1, maxY = -1;
    for (var y = 0; y < h; y++) {
      var row = y * w * 4;
      for (var x = 0; x < w; x++) {
        if (data[row + x * 4 + 3] > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return "";

    var m = Math.round(8 * pad.dpr);
    minX = Math.max(0, minX - m); minY = Math.max(0, minY - m);
    maxX = Math.min(w - 1, maxX + m); maxY = Math.min(h - 1, maxY + m);

    var cw = maxX - minX + 1;
    var ch = maxY - minY + 1;
    var maxCssW = 460, maxCssH = 200;
    var outW = Math.min(cw / pad.dpr, maxCssW);
    var outH = outW * (ch / cw);
    if (outH > maxCssH) { outH = maxCssH; outW = outH * (cw / ch); }
    outW = Math.max(60, Math.round(outW));
    outH = Math.max(24, Math.round(outH));

    var tmp = document.createElement("canvas");
    tmp.width = outW; tmp.height = outH;
    var tctx = tmp.getContext("2d");
    tctx.fillStyle = "#ffffff";
    tctx.fillRect(0, 0, outW, outH);
    tctx.drawImage(c, minX, minY, cw, ch, 0, 0, outW, outH);

    var url = tmp.toDataURL("image/png");
    // 시트 셀 5만 자 제한 대비: 너무 길면 축소 재시도
    var scale = 0.8;
    var guard = 0;
    while (url.length > 42000 && guard < 3) {
      outW = Math.round(outW * scale);
      outH = Math.round(outH * scale);
      tmp.width = outW; tmp.height = outH;
      tctx = tmp.getContext("2d");
      tctx.fillStyle = "#ffffff";
      tctx.fillRect(0, 0, outW, outH);
      tctx.drawImage(c, minX, minY, cw, ch, 0, 0, outW, outH);
      url = tmp.toDataURL("image/png");
      guard++;
    }
    return url;
  }

  function safeCanvasUrl(c) {
    try {
      var tmp = document.createElement("canvas");
      tmp.width = Math.round(c.width / pad.dpr);
      tmp.height = Math.round(c.height / pad.dpr);
      var t = tmp.getContext("2d");
      t.fillStyle = "#fff"; t.fillRect(0, 0, tmp.width, tmp.height);
      t.drawImage(c, 0, 0, tmp.width, tmp.height);
      return tmp.toDataURL("image/png");
    } catch (e) { return ""; }
  }

  function initPad() {
    var c = $("signaturePad");
    pad.canvas = c;
    padResize();
    c.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      padStart(e);
    });
    c.addEventListener("pointermove", function (e) {
      if (!pad.drawing) return;
      e.preventDefault();
      padMove(e);
    });
    c.addEventListener("pointerup", padEnd);
    c.addEventListener("pointercancel", padEnd);
    c.addEventListener("pointerleave", padEnd);

    $("clearPad").addEventListener("click", function () {
      clearPad();
      toast("서명을 지웠습니다. 다시 써 주세요.");
    });

    var rt;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () {
        var had = pad.hasInk;
        padResize();
        if (had) { pad.hasInk = false; setPadGuide(); }
      }, 250);
    });
  }

  /* ---------------- 오류 표시 헬퍼 ---------------- */
  function showErr(id, input) {
    var el = $(id);
    if (el) { el.hidden = false; el.removeAttribute("hidden"); }
    if (input) input.classList.add("is-error");
  }
  function clearErr(id, input) {
    var el = $(id);
    if (el) { el.hidden = true; }
    if (input) input.classList.remove("is-error");
  }
  function clearAllErrors() {
    ["errAgenda", "errRoom", "errShop", "errOwner", "errPhone", "errPrivacy", "errSign"].forEach(function (id) {
      var el = $(id); if (el) el.hidden = true;
    });
    ["room", "shop", "owner", "phone"].forEach(function (id) {
      var el = $(id); if (el) el.classList.remove("is-error");
    });
    var chk = document.querySelector(".check-strong");
    if (chk) chk.classList.remove("is-error");
  }

  /* ---------------- 연락처 자동 포맷 ---------------- */
  function formatPhone(v) {
    var d = String(v || "").replace(/[^0-9]/g, "").slice(0, 11);
    if (d.length < 4) return d;
    if (d.length < 8) {
      return d.slice(0, 3) + "-" + d.slice(3);
    }
    if (d.length < 11) {
      return d.slice(0, 3) + "-" + d.slice(3, 6) + "-" + d.slice(6);
    }
    return d.slice(0, 3) + "-" + d.slice(3, 7) + "-" + d.slice(7);
  }

  function isValidPhone(v) {
    var d = String(v || "").replace(/[^0-9]/g, "");
    return /^01[0-9]{8,9}$/.test(d) || /^0[2-6][0-9]{7,8}$/.test(d);
  }

  /* ---------------- 서버 통신 ---------------- */
  function apiGet(params) {
    var url = state.apiUrl + (state.apiUrl.indexOf("?") >= 0 ? "&" : "?") + params;
    return fetchJson(url, null);
  }

  function apiPost(payload) {
    // Content-Type 을 지정하지 않아 text/plain 으로 전송 → Apps Script CORS 프리플라이트 회피
    return fetchJson(state.apiUrl, payload);
  }

  function fetchJson(url, payload) {
    var opts = {};
    if (payload) {
      opts.method = "POST";
      opts.body = JSON.stringify(payload);
      opts.redirect = "follow";
      opts.headers = { "Content-Type": "text/plain;charset=utf-8" };
    }
    var ctrl = null;
    if (window.AbortController) {
      ctrl = new AbortController();
      opts.signal = ctrl.signal;
      setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 25000);
    }
    return fetch(url, opts).then(function (res) {
      return res.text().then(function (txt) {
        var data;
        try { data = JSON.parse(txt); }
        catch (e) {
          throw new Error("서버 응답을 이해할 수 없습니다. (Apps Script 배포 설정: 액세스 권한 '모든 사용자'인지 확인)");
        }
        if (data && data.ok === false) {
          var err = new Error(data.error || "처리 중 오류가 발생했습니다.");
          err.code = data.code || "";
          throw err;
        }
        return data;
      });
    });
  }

  /* ---------------- 전자서명 제출 ---------------- */
  function collectSignForm() {
    var agendas = [];
    var boxes = document.querySelectorAll('input[name="agenda"]');
    for (var i = 0; i < boxes.length; i++) if (boxes[i].checked) agendas.push(boxes[i].value);
    return {
      agendas: agendas,
      room: $("room").value.trim(),
      shop: $("shop").value.trim(),
      owner: $("owner").value.trim(),
      phone: $("phone").value.trim(),
      privacy: $("privacyAgree").checked,
      sig: padDataUrl(),
      at: new Date().toISOString(),
      src: "web"
    };
  }

  function validateSign(f) {
    clearAllErrors();
    var ok = true;
    if (!f.agendas.length) { showErr("errAgenda"); ok = false; }
    if (!f.room) { showErr("errRoom", $("room")); ok = false; }
    if (!f.shop) { showErr("errShop", $("shop")); ok = false; }
    if (!f.owner) { showErr("errOwner", $("owner")); ok = false; }
    if (!isValidPhone(f.phone)) { showErr("errPhone", $("phone")); ok = false; }
    if (!f.privacy) {
      showErr("errPrivacy");
      var chk = document.querySelector(".check-strong");
      if (chk) chk.classList.add("is-error");
      ok = false;
    }
    if (!f.sig) { showErr("errSign"); ok = false; }
    return ok;
  }

  function submitSign(e) {
    if (e) e.preventDefault();
    var f = collectSignForm();
    if (!validateSign(f)) {
      var firstErr = document.querySelector(".err:not([hidden])");
      if (firstErr) firstErr.scrollIntoView({ behavior: "smooth", block: "center" });
      toast("입력하지 않으신 항목이 있습니다.");
      return;
    }

    var btn = $("submitBtn");
    btn.disabled = true;
    btn.textContent = "제출 중…";

    var done = function (mode) {
      btn.disabled = false;
      btn.textContent = "동의서 제출하기";
      $("signForm").hidden = true;
      $("signForm").style.display = "none";
      var doneCard = $("doneCard");
      doneCard.hidden = false;
      doneCard.removeAttribute("hidden");
      if (mode === "live") {
        $("doneText").innerHTML = "제출 내용이 <b>구글 시트에 저장</b>되었습니다.<br>관리자가 확인 후 관리단에 제출합니다. 감사합니다.";
      } else {
        $("doneText").innerHTML = "지금은 <b>테스트 모드</b>라 이 기기에만 저장되었습니다.<br>(구글 시트 연결 후 실제 접수로 전달됩니다.)";
      }
      window.scrollTo(0, 0);
    };

    if (!state.live) {
      var list = lsGet(LS_DEMO_SIG, []);
      f.id = "demo-" + Date.now();
      list.unshift(f);
      lsSet(LS_DEMO_SIG, list);
      setTimeout(function () { done("demo"); }, 350);
      return;
    }

    var summary = f.agendas.map(agendaShort).join(" / ");
    apiPost({
      action: "sign",
      room: f.room, shop: f.shop, owner: f.owner, phone: f.phone,
      agendas: f.agendas, agendasSummary: summary,
      privacy: f.privacy, sig: f.sig, src: f.src,
      at: f.at
    }).then(function (res) {
      done("live");
      if (res && res.id) { /* 접수번호 표시용으로 남겨둠 */ }
    }).catch(function (err) {
      btn.disabled = false;
      btn.textContent = "동의서 제출하기";
      toast("저장에 실패했습니다: " + (err.message || "네트워크 오류") + " 잠시 후 다시 시도해 주세요.", 5200);
    });
  }

  function resetAgendaChecks() {
    var list = agendaSource().filter(function (a) { return a.status !== "closed"; });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="agenda"]'), function (b) {
      var def = true;
      for (var i = 0; i < list.length; i++) if (list[i].id === b.value) def = list[i].defaultChecked;
      b.checked = def;
    });
  }

  function resetSignForm() {
    var form = $("signForm");
    form.reset();
    form.hidden = false;
    form.style.display = "";
    resetAgendaChecks();
    clearPad();
    clearAllErrors();
    $("doneCard").hidden = true;
    var chk = document.querySelector(".check-strong");
    if (chk) chk.classList.remove("is-error");
    window.scrollTo(0, 0);
  }

  /* ---------------- 건의함 ---------------- */
  function submitFeedback(e) {
    if (e) e.preventDefault();
    var title = $("fbTitle").value.trim();
    var body = $("fbBody").value.trim();
    var ok = true;
    clearErr("errFbTitle", $("fbTitle"));
    clearErr("errFbBody", $("fbBody"));
    if (!title) { showErr("errFbTitle", $("fbTitle")); ok = false; }
    if (!body) { showErr("errFbBody", $("fbBody")); ok = false; }
    if (!ok) { toast("제목과 내용을 적어 주세요."); return; }

    var payload = {
      action: "feedback",
      room: $("fbRoom").value.trim(),
      shop: $("fbShop").value.trim(),
      phone: $("fbPhone").value.trim(),
      title: title,
      body: body,
      isPrivate: $("fbPrivate").checked,
      at: new Date().toISOString(),
      src: "web"
    };

    var btn = $("fbSubmitBtn");
    btn.disabled = true;
    btn.textContent = "보내는 중…";

    var finish = function () {
      btn.disabled = false;
      btn.textContent = "건의사항 보내기";
      $("feedbackForm").style.display = "none";
      $("fbDoneCard").hidden = false;
      window.scrollTo(0, 0);
    };

    if (!state.live) {
      var list = lsGet(LS_DEMO_FB, []);
      payload.id = "demo-" + Date.now();
      list.unshift(payload);
      lsSet(LS_DEMO_FB, list);
      setTimeout(finish, 300);
      return;
    }

    apiPost(payload).then(finish).catch(function (err) {
      btn.disabled = false;
      btn.textContent = "건의사항 보내기";
      toast("전송에 실패했습니다: " + (err.message || "네트워크 오류"), 5000);
    });
  }

  /* ---------------- 공지 렌더 ---------------- */
  function normalizeNotice(n) {
    var body = n.body || "";
    if (body && body.indexOf("<") < 0) {
      body = body.split(/\n{2,}/).map(function (p) {
        return "<p>" + esc(p).replace(/\n/g, "<br>") + "</p>";
      }).join("");
    }
    return {
      id: n.id || ("n-" + Math.random().toString(36).slice(2)),
      date: n.date || "",
      tag: n.tag || "공지",
      tagType: n.tagType || "notice-t",
      title: n.title || "(제목 없음)",
      body: body
    };
  }

  function renderNotices() {
    var box = $("noticeList");
    var items = BUILTIN.map(normalizeNotice);
    if (!state.live) {
      // 테스트 모드: 이 기기에서 관리자 화면으로 등록한 공지
      window.__remoteNotices = lsGet(LS_DEMO_NOTICE, [])
        .filter(function (n) { return n.publish !== false; })
        .map(normalizeNotice);
    }
    if (state.live && !state.noticesLoaded) {
      state.noticesLoaded = true;
      apiGet("action=notices").then(function (res) {
        var remote = (res.notices || []).map(normalizeNotice);
        // 같은 제목은 내장 공지를 유지
        var titles = {};
        items.forEach(function (n) { titles[n.title] = true; });
        remote = remote.filter(function (n) { return !titles[n.title]; });
        window.__remoteNotices = remote;
        renderNotices();
      }).catch(function () {
        state.noticesLoaded = false;
      });
    }
    var all = items.concat(window.__remoteNotices || []);
    // 같은 제목은 한 번만 (내장 공지 우선)
    var seenTitle = {};
    all = all.filter(function (n) {
      if (seenTitle[n.title]) return false;
      seenTitle[n.title] = true;
      return true;
    });
    all.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });

    box.innerHTML = all.map(function (n) {
      return '<details class="notice"' + (n === all[0] ? " open" : "") + '>' +
        '<summary>' +
          '<span class="notice-top">' +
            '<span class="tag ' + esc(n.tagType) + '">' + esc(n.tag) + '</span>' +
            '<span class="notice-date">' + esc(n.date) + '</span>' +
          '</span>' +
          '<h3 class="notice-title">' + esc(n.title) + '</h3>' +
        '</summary>' +
        '<div class="notice-body">' + n.body + '</div>' +
      '</details>';
    }).join("");
  }

  /* ---------------- 관리자 ---------------- */
  function loadAdmin() {
    if (!state.pin) return;
    if (!state.live) {
      state.signatures = lsGet(LS_DEMO_SIG, []);
      state.feedback = lsGet(LS_DEMO_FB, []);
      state.adminAgendas = demoAgendas();
      state.agendas = state.adminAgendas;
      state.agendasLoaded = true;
      state.serverAgendaOK = true;
      state.loaded = true;
      renderAgendaList();
      renderAdmin();
      return;
    }
    $("adminUpdated").textContent = "불러오는 중…";
    apiGet("action=admin&pin=" + encodeURIComponent(state.pin)).then(applyAdminData).catch(function (err) {
      state.loaded = false;
      $("adminUpdated").textContent = "";
      if (err.code === "bad_pin") {
        showErr("errPin", $("pinInput"));
        $("adminBody").hidden = true;
        $("adminLogin").hidden = false;
        state.pin = "";
      } else {
        toast("불러오기 실패: " + (err.message || "네트워크 오류"), 5000);
      }
    });
  }

  /** 관리자 응답(접수·건의·안건) 반영 */
  function applyAdminData(res) {
    state.signatures = (res && res.signatures) || [];
    state.feedback = (res && res.feedback) || [];
    state.serverAgendaOK = !!(res && Array.isArray(res.agendas));
    if (res && Array.isArray(res.agendas)) {
      state.adminAgendas = res.agendas.map(normalizeAgenda).filter(function (a) { return !!a.id; });
      state.agendas = state.adminAgendas;
      state.agendasLoaded = true;
      renderAgendaList();
    }
    state.loaded = true;
    renderAdmin();
  }

  /* ---------------- 관리자 · 안건별 필터 ---------------- */

  /** 현재 선택된 안건 객체 (없으면 null) */
  function agendaFilterAgenda() {
    if (!state.agendaFilter) return null;
    var list = agendaSource();
    for (var i = 0; i < list.length; i++) if (list[i].id === state.agendaFilter) return list[i];
    return null;
  }

  /** 선택한 안건에 동의한 점포만 (검색어는 적용 전) */
  function agendaFilteredSignatures() {
    var list = state.signatures.slice();
    list.sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); });
    var id = state.agendaFilter;
    if (!id) return list;
    return list.filter(function (s) { return (s.agendas || []).indexOf(id) >= 0; });
  }

  /** 필터 선택기를 현재 안건·건수에 맞춰 갱신 (선택값은 유지) */
  function syncFilterSelect() {
    var sel = $("agendaFilter");
    if (!sel) return;
    var list = agendaSource();

    var stillThere = false;
    for (var i = 0; i < list.length; i++) if (list[i].id === state.agendaFilter) stillThere = true;
    if (state.agendaFilter && !stillThere) state.agendaFilter = "";

    var key = [state.signatures.length, state.agendaFilter].join("|");
    list.forEach(function (a, i) {
      key += "|" + a.id + ":" + (a.no || (i + 1)) + ":" + a.status + ":" + a.short + ":" + countAgenda(state.signatures, a.id);
    });

    if (sel.getAttribute("data-key") !== key) {
      var opts = ['<option value="">전체 안건 보기 (' + state.signatures.length + '개소)</option>'];
      list.forEach(function (a, i) {
        opts.push('<option value="' + esc(a.id) + '">' +
          "안건 " + (a.no || (i + 1)) + (a.status === "closed" ? " · 마감" : "") +
          ": " + esc(a.short) +
          " (" + countAgenda(state.signatures, a.id) + "개소)</option>");
      });
      sel.innerHTML = opts.join("");
      sel.setAttribute("data-key", key);
    }
    sel.value = state.agendaFilter;

    var box = $("agendaFilterBox");
    if (box) box.classList.toggle("is-filtered", !!state.agendaFilter);

    var hint = $("agendaFilterHint");
    if (hint) {
      var a = agendaFilterAgenda();
      if (a) {
        hint.innerHTML = "<b>안건 " + (a.no || "") + ": " + esc(a.short) + "</b>에 동의한 <b>" +
          agendaFilteredSignatures().length + "개소</b>만 표시합니다. (전체 접수 " + state.signatures.length +
          "건) — 인쇄·CSV도 이 안건 기준으로 만들어집니다.";
      } else {
        hint.textContent = "안건을 고르면 그 안건에 동의한 점포만 표·인쇄물·CSV에 들어갑니다.";
      }
    }
  }

  function filteredSignatures() {
    var q = ($("searchInput").value || "").trim().toLowerCase();
    var list = agendaFilteredSignatures();
    if (!q) return list;
    return list.filter(function (s) {
      return [s.room, s.shop, s.owner, s.phone].join(" ").toLowerCase().indexOf(q) >= 0;
    });
  }

  function countAgenda(list, id) {
    var n = 0;
    list.forEach(function (s) {
      var ag = s.agendas || [];
      if (ag.indexOf(id) >= 0) n++;
    });
    return n;
  }

  function renderAdmin() {
    $("adminLogin").hidden = true;
    var body = $("adminBody");
    body.hidden = false;
    body.removeAttribute("hidden");

    syncFilterSelect();

    var sigs = state.signatures;
    var agList = agendaSource();
    var base = state.agendaFilter ? agendaFilteredSignatures() : sigs;   // 필터 선택 시 그 안건 동의 점포 기준
    var stats = '<div class="stat hl"><b>' + base.length + '</b><span>' +
      (state.agendaFilter ? "선택 안건 동의" : "전체 접수") + '</span></div>';
    agList.forEach(function (a, i) {
      stats += '<div class="stat' + (a.id === state.agendaFilter ? " on" : "") + '"><b>' + countAgenda(base, a.id) + '</b>' +
        '<span title="' + esc(a.title) + '">안건 ' + (a.no || (i + 1)) + (a.status === "closed" ? " · 마감" : "") + '</span></div>';
    });
    var grid = $("statGrid");
    grid.className = agList.length > 2 ? "stat-grid wide" : "stat-grid";
    grid.innerHTML = stats;

    var updText = (state.live ? "구글 시트에서 " : "이 기기(테스트 모드)에서 ") +
      fmtAtFull(new Date().toISOString()) + " 기준 · 건의 " + state.feedback.length + "건";
    if (state.agendaFilter) {
      var fa = agendaFilterAgenda();
      updText += " · 안건별 보기: " + (fa ? "안건 " + (fa.no || "") + " " + fa.short : state.agendaFilter) +
        " (" + base.length + "/" + sigs.length + "개소)";
    }
    $("adminUpdated").textContent = updText;
    $("apiStatus").textContent = state.live
      ? "연결됨: " + state.apiUrl
      : "아직 구글 시트에 연결되지 않았습니다. (테스트 모드)";

    var rows = filteredSignatures();
    var tbody = $("sigTable").querySelector("tbody");
    tbody.innerHTML = rows.map(function (s, i) {
      var ag = (s.agendas || []).map(function (id) {
        return '<span class="badge" title="' + esc(agendaTitleOf(id)) + '">' + esc(agendaShort(id)) + '</span>';
      }).join("");
      return "<tr>" +
        "<td>" + (i + 1) + "</td>" +
        "<td>" + esc(fmtAt(s.at)) + "</td>" +
        "<td>" + esc(s.room || "") + "</td>" +
        "<td>" + esc(s.shop || "") + "</td>" +
        "<td>" + esc(s.owner || "") + "</td>" +
        "<td>" + esc(s.phone || "") + "</td>" +
        "<td>" + ag + "</td>" +
        '<td class="sig">' + (s.sig ? '<img src="' + s.sig + '" alt="서명">' : "-") + "</td>" +
      "</tr>";
    }).join("");
    var emptyEl = $("sigEmpty");
    emptyEl.hidden = rows.length > 0;
    if (!rows.length) {
      emptyEl.textContent = state.agendaFilter
        ? "선택한 안건에 동의한 점포가 없습니다."
        : (($("searchInput").value || "").trim() ? "검색 결과가 없습니다." : "아직 제출된 동의서가 없습니다.");
    }
    var subEl = $("sigTableSub");
    if (subEl) {
      var fAg = agendaFilterAgenda();
      var qNow = ($("searchInput").value || "").trim();
      subEl.textContent = fAg
        ? "안건 " + (fAg.no || "") + " 동의 " + rows.length + "개소"
        : (qNow ? "검색 결과 " + rows.length + "개소" : rows.length + "개소");
    }

    var fbBox = $("fbList");
    fbBox.innerHTML = state.feedback.map(function (f) {
      return '<div class="fb-item">' +
        '<div class="fb-head">' +
          (f.isPrivate ? '<span class="tag private">비공개</span>' : "") +
          "<h4>" + esc(f.title || "(제목 없음)") + "</h4>" +
        "</div>" +
        '<div class="fb-meta">' + esc(fmtAtFull(f.at)) +
          (f.room ? " · " + esc(f.room) : "") +
          (f.shop ? " · " + esc(f.shop) : "") +
          (f.phone ? " · " + esc(f.phone) : "") +
        "</div>" +
        "<p>" + esc(f.body || "") + "</p>" +
      "</div>";
    }).join("");
    $("fbEmpty").hidden = state.feedback.length > 0;

    renderAgendaAdmin();
    if ($("noticeDate") && !$("noticeDate").value) $("noticeDate").value = todayIso();
  }

  /* ---------------- 관리자 · 안건 관리 ---------------- */

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function findAdminAgenda(id) {
    var list = state.adminAgendas.length ? state.adminAgendas : agendaSource();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function renderAgendaAdmin() {
    var box = $("agendaAdminList");
    if (!box) return;

    // 구버전 Apps Script(안건 기능 없음)라면 안내만 보여 주고 입력 폼은 감춘다
    var supported = state.serverAgendaOK || !state.live;
    if ($("agendaAdminNote")) $("agendaAdminNote").hidden = supported;
    if ($("noticeAdminNote")) $("noticeAdminNote").hidden = supported;
    if ($("agendaForm")) $("agendaForm").hidden = !supported;
    if ($("noticeForm")) $("noticeForm").hidden = !supported;

    var list = state.adminAgendas.length ? state.adminAgendas : agendaSource();
    if (!list.length) {
      box.innerHTML = '<p class="empty">아직 등록된 안건이 없습니다. 아래에서 첫 안건을 추가해 주세요.</p>';
      return;
    }
    box.innerHTML = list.map(function (a, i) {
      var actions = supported
        ? '<div class="ag-row-actions">' +
            '<span class="tag ' + (a.status === "closed" ? "closed" : "live") + '">' +
              (a.status === "closed" ? "마감" : "진행 중") + '</span>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-ag-edit="' + esc(a.id) + '">수정</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-ag-toggle="' + esc(a.id) + '">' +
              (a.status === "closed" ? "다시 열기" : "마감") + '</button>' +
          '</div>'
        : '';
      return '<div class="ag-row' + (a.status === "closed" ? " is-closed" : "") + '">' +
        '<div class="ag-row-main">' +
          '<span class="ag-no">' + (a.no || (i + 1)) + '</span>' +
          '<div class="ag-row-text">' +
            '<b>' + esc(a.title) + '</b>' +
            (a.description ? '<span class="ag-sub">' + esc(a.description) + '</span>' : '') +
            (a.defaultChecked ? '<span class="ag-sub">기본 체크됨</span>' : '') +
          '</div>' +
        '</div>' +
        actions +
      '</div>';
    }).join("");
  }

  function resetAgendaForm() {
    if (!$("agendaForm")) return;
    $("agendaId").value = "";
    $("agendaTitle").value = "";
    $("agendaDesc").value = "";
    $("agendaDefault").checked = true;
    $("agendaSaveBtn").textContent = "안건 추가";
    $("agendaCancelBtn").hidden = true;
  }

  function editAgenda(id) {
    var a = findAdminAgenda(id);
    if (!a) return;
    $("agendaId").value = a.id;
    $("agendaTitle").value = a.title;
    $("agendaDesc").value = a.description;
    $("agendaDefault").checked = a.defaultChecked;
    $("agendaSaveBtn").textContent = "안건 수정 저장";
    $("agendaCancelBtn").hidden = false;
    try { $("agendaForm").scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {}
  }

  function applyAgendaResult(res, msg) {
    if (res && Array.isArray(res.agendas)) {
      state.adminAgendas = res.agendas.map(normalizeAgenda).filter(function (a) { return !!a.id; });
      state.agendas = state.adminAgendas;
      state.agendasLoaded = true;
    }
    renderAgendaAdmin();
    renderAgendaList();
    if (state.loaded) renderAdmin();
    if (msg) toast(msg, 3000);
  }

  function saveAgendaRequest(payload, done, fail) {
    if (!state.live) {
      var list = demoAgendas();
      if (!payload.id) {
        var maxNo = 0, maxSeq = 0;
        list.forEach(function (a) {
          if (a.no > maxNo) maxNo = a.no;
          var m = /^A(\d+)$/.exec(String(a.id).toUpperCase());
          if (m && Number(m[1]) > maxSeq) maxSeq = Number(m[1]);
        });
        list.push(normalizeAgenda({
          id: "A" + (maxSeq + 1), no: maxNo + 1,
          title: payload.title, description: payload.desc || "",
          status: "active", defaultChecked: payload.defaultChecked !== false
        }));
      } else {
        list = list.map(function (a) {
          if (a.id !== payload.id) return a;
          return normalizeAgenda({
            id: a.id, no: a.no,
            title: payload.title === undefined ? a.title : payload.title,
            description: payload.desc === undefined ? a.description : payload.desc,
            status: payload.status === undefined ? a.status : payload.status,
            defaultChecked: payload.defaultChecked === undefined ? a.defaultChecked : payload.defaultChecked
          });
        });
      }
      lsSet(LS_DEMO_AGENDA, list);
      if (done) done({ ok: true, agendas: list });
      return;
    }
    var body = { action: "saveAgenda", pin: state.pin };
    Object.keys(payload).forEach(function (k) { body[k] = payload[k]; });
    apiPost(body).then(done).catch(fail || function (err) {
      toast("저장 실패: " + (err.message || "네트워크 오류"), 5200);
    });
  }

  function onAgendaSubmit(e) {
    if (e) e.preventDefault();
    var id = ($("agendaId").value || "").trim();
    var title = ($("agendaTitle").value || "").trim();
    var desc = ($("agendaDesc").value || "").trim();
    var def = $("agendaDefault").checked;
    if (!title) { toast("안건 제목을 적어 주세요."); $("agendaTitle").focus(); return; }

    var btn = $("agendaSaveBtn");
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "저장 중…";
    var payload = id
      ? { id: id, title: title, desc: desc, defaultChecked: def }
      : { title: title, desc: desc, defaultChecked: def };
    var finish = function (msg) {
      return function (res) {
        btn.disabled = false;
        btn.textContent = label;
        resetAgendaForm();
        applyAgendaResult(res, msg);
      };
    };
    saveAgendaRequest(payload, finish(id ? "안건을 수정했습니다." : "안건을 추가했습니다."), function (err) {
      btn.disabled = false;
      btn.textContent = label;
      toast("저장 실패: " + (err.message || "네트워크 오류"), 5200);
    });
  }

  function toggleAgendaStatus(id) {
    var a = findAdminAgenda(id);
    if (!a) return;
    var next = a.status === "closed" ? "active" : "closed";
    saveAgendaRequest({ id: id, status: next }, function (res) {
      applyAgendaResult(res, next === "closed"
        ? "마감했습니다. 방문자 화면에서는 숨겨지고 기록만 남습니다."
        : "다시 열었습니다. 방문자 화면에 표시됩니다.");
    });
  }

  /* ---------------- 관리자 · 공지 등록 ---------------- */

  function saveNoticeRequest(p, done, fail) {
    if (!state.live) {
      var list = lsGet(LS_DEMO_NOTICE, []);
      list.push({
        id: "demo-n-" + Date.now(), date: p.date || todayIso(),
        tag: p.tag, title: p.title, body: p.body, publish: p.publish !== false
      });
      lsSet(LS_DEMO_NOTICE, list);
      if (done) done({ ok: true, notices: list.filter(function (n) { return n.publish !== false; }) });
      return;
    }
    apiPost({
      action: "saveNotice", pin: state.pin,
      date: p.date, tag: p.tag, title: p.title, body: p.body, publish: p.publish
    }).then(done).catch(fail || function (err) {
      toast("등록 실패: " + (err.message || "네트워크 오류"), 5200);
    });
  }

  function onNoticeSubmit(e) {
    if (e) e.preventDefault();
    var title = ($("noticeTitle").value || "").trim();
    var bodyTxt = ($("noticeBody").value || "").trim();
    var tag = $("noticeTag").value || "공지";
    var date = $("noticeDate").value || todayIso();
    var publish = $("noticePublish").checked;
    if (!title) { toast("공지 제목을 적어 주세요."); $("noticeTitle").focus(); return; }
    if (!bodyTxt) { toast("공지 내용을 적어 주세요."); $("noticeBody").focus(); return; }

    var btn = $("noticeSaveBtn");
    btn.disabled = true;
    btn.textContent = "등록 중…";
    saveNoticeRequest({ title: title, body: bodyTxt, tag: tag, date: date, publish: publish }, function (res) {
      btn.disabled = false;
      btn.textContent = "공지 등록";
      $("noticeTitle").value = "";
      $("noticeBody").value = "";
      $("noticeDate").value = todayIso();
      if (res && Array.isArray(res.notices)) {
        window.__remoteNotices = res.notices.map(normalizeNotice).filter(function (n) { return !!n.title; });
      }
      setTimeout(renderNotices, 0);
      toast("공지를 등록했습니다. '공지·자료' 탭에서 확인하세요.", 3600);
    }, function (err) {
      btn.disabled = false;
      btn.textContent = "공지 등록";
      toast("등록 실패: " + (err.message || "네트워크 오류"), 5200);
    });
  }

  function tryPin() {
    var pin = ($("pinInput").value || "").trim();
    clearErr("errPin", $("pinInput"));
    if (!pin) { showErr("errPin", $("pinInput")); return; }

    if (!state.live) {
      var expect = String(CFG.demoPin || "1677");
      if (pin !== expect) { showErr("errPin", $("pinInput")); return; }
      state.pin = pin;
      loadAdmin();
      return;
    }

    var btn = $("pinBtn");
    btn.disabled = true;
    btn.textContent = "확인 중…";
    apiGet("action=admin&pin=" + encodeURIComponent(pin)).then(function (res) {
      btn.disabled = false;
      btn.textContent = "열기";
      state.pin = pin;
      $("pinInput").value = "";
      applyAdminData(res);
    }).catch(function (err) {
      btn.disabled = false;
      btn.textContent = "열기";
      if (err.code === "bad_pin") {
        showErr("errPin", $("pinInput"));
      } else {
        toast("연결 실패: " + (err.message || "네트워크 오류"), 5000);
      }
    });
  }

  /* ---------------- 인쇄용 연명부 ---------------- */
  /** 연명부에 실을 안건 ID 순서 (관리 목록 + 접수에만 있는 ID, only 가 있으면 그 안건만) */
  function printAgendaIds(sigs, only) {
    var ids = [], seen = {};
    var keep = function (id) { return !only || only.indexOf(id) >= 0; };
    agendaSource().forEach(function (a) {
      if (a.id && !seen[a.id] && keep(a.id)) { seen[a.id] = true; ids.push(a.id); }
    });
    sigs.forEach(function (s) {
      (s.agendas || []).forEach(function (id) {
        if (id && !seen[id] && keep(id)) { seen[id] = true; ids.push(id); }
      });
    });
    return ids;
  }

  /** 안건 번호 표기 — 등록된 안건은 원래 번호, 모르는 ID는 순서 번호 */
  function agendaNoOf(id, idx) {
    var map = agendaMap();
    return (map[id] && map[id].no) ? map[id].no : (idx + 1);
  }

  function buildPrint(sigs, title, opts) {
    opts = opts || {};
    var ids = printAgendaIds(sigs, opts.onlyIds);
    var map = agendaMap();
    var compact = ids.length > 6;   // 안건이 7개 이상이면 한 열에 번호로 표시

    var rows = sigs.map(function (s, i) {
      var ag = s.agendas || [];
      var agendaCells = "";
      if (compact) {
        var nums = [];
        ag.forEach(function (id) {
          var idx = ids.indexOf(id);
          if (idx >= 0) nums.push(agendaNoOf(id, idx));
        });
        agendaCells = "<td>" + esc(nums.join(",")) + "</td>";
      } else {
        ids.forEach(function (id) {
          agendaCells += "<td>" + (ag.indexOf(id) >= 0 ? "○" : "") + "</td>";
        });
      }
      return "<tr>" +
        "<td>" + (i + 1) + "</td>" +
        '<td class="txt">' + esc(s.room || "") + "</td>" +
        '<td class="txt">' + esc(s.shop || "") + "</td>" +
        '<td class="txt">' + esc(s.owner || "") + "</td>" +
        '<td class="txt">' + esc(s.phone || "") + "</td>" +
        agendaCells +
        "<td>" + (s.privacy ? "동의" : "") + "</td>" +
        '<td class="sig-cell">' + (s.sig ? '<img src="' + s.sig + '" alt="">' : "") + "</td>" +
      "</tr>";
    }).join("");

    var counts = ids.map(function (id, i) {
      return "안건" + agendaNoOf(id, i) + " " + countAgenda(sigs, id) + "개소";
    }).join(" · ");

    var agendasHtml = ids.length
      ? '<div class="pr-agenda"><ul>' + ids.map(function (id, i) {
          return "<li><b>안건" + agendaNoOf(id, i) + "</b> " + esc(map[id] ? map[id].title : id) + "</li>";
        }).join("") + "</ul></div>"
      : "";

    var colgroup = compact
      ? '<col style="width:6%"><col style="width:11%"><col style="width:18%"><col style="width:10%">' +
        '<col style="width:14%"><col style="width:10%"><col style="width:7%"><col style="width:24%">'
      : '<col style="width:6%"><col style="width:12%"><col style="width:19%"><col style="width:10%"><col style="width:14%">' +
        ids.map(function () {
          return '<col style="width:' + (ids.length === 1 ? 9 : (19 / (ids.length || 1)).toFixed(1)) + '%">';
        }).join("") +
        (ids.length === 1
          ? '<col style="width:12%"><col style="width:18%">'   // 안건 1건만 실릴 때는 동의·서명 칸을 넓게
          : '<col style="width:7%"><col style="width:13%">');

    var headAgenda = compact
      ? "<th>동의<br>안건</th>"
      : ids.map(function (id, i) { return "<th>안건<br>" + agendaNoOf(id, i) + "</th>"; }).join("");

    var html =
      '<div class="pr-head">' +
        '<div class="pr-org">에코시티 포레나 상가번영회</div>' +
        '<h1>' + esc(title) + '</h1>' +
        (opts.target ? '<div class="pr-target">' + esc(opts.target) + '</div>' : "") +
        '<div class="pr-docno">전자 접수 출력본 · 출력일 ' + esc(fmtAtFull(new Date().toISOString())) + '</div>' +
      "</div>" +
      '<table class="pr-meta">' +
        "<tr><th>제출(작성)</th><td>에코시티 포레나 상가번영회 회장 " + esc(CFG.chairName || "안일") +
          " · " + esc(CFG.chairPhone || "") + "</td></tr>" +
        "<tr><th>수신</th><td>에코시티 포레나 상가 관리단(관리사무소) 귀중</td></tr>" +
        "<tr><th>접수 현황</th><td>" + (opts.onlyIds ? "동의 " : "전체 ") + sigs.length + "개소" + (counts ? " · " + counts : "") + "</td></tr>" +
      "</table>" +
      '<p class="pr-desc">' +
        "본 연명부는 상가번영회 포털(전자서명)을 통해 접수된 동의 내용을 출력한 것으로, 각 점포 대표자가 직접 입력하고 자필 서명한 내용을 그대로 수록하였습니다. " +
        "표의 ○표는 해당 안건에 동의한 점포이며, 안건별 내용은 아래와 같습니다. " +
        "수집된 개인정보는 동의서 제출 목적으로만 사용하며, 안건 처리 완료 후 파기합니다." +
      "</p>" +
      agendasHtml +
      '<table class="pr-table">' +
        "<colgroup>" + colgroup + "</colgroup>" +
        "<thead><tr>" +
          "<th>연번</th><th>호수</th><th>상호</th><th>대표자</th><th>연락처</th>" +
          headAgenda +
          "<th>개인정보<br>동의</th><th>자필 서명</th>" +
        "</tr></thead>" +
        "<tbody>" + rows + "</tbody>" +
      "</table>" +
      '<div class="pr-foot">' +
        "위 " + sigs.length + "개 점포가 상기 안건에 동의하였음을 확인합니다." +
        '<div class="pr-sign">' + esc(todayKr()) + "　　에코시티 포레나 상가번영회 회장　" +
          esc(CFG.chairName || "안일") + "　(서명 또는 직인)</div>" +
      "</div>" +
      '<p class="pr-note">※ ' + (counts || "") + (counts ? " / " : "") + (opts.onlyIds ? "동의 " : "전체 ") + sigs.length + "개소. " +
        "행정 인쇄 시 [인쇄] 대화상자에서 '여백 없음' 또는 기본 여백으로 두시고, 배율 100%로 출력해 주세요.</p>";

    $("printRoot").innerHTML = html;
  }

  function doPrint() {
    if (!state.signatures.length && state.live) {
      toast("접수 목록을 먼저 불러옵니다. 잠시 후 다시 눌러 주세요.");
      loadAdmin();
      return;
    }
    var list = agendaFilteredSignatures();
    if (!list.length) {
      toast(state.agendaFilter ? "선택한 안건에 동의한 점포가 없습니다." : "출력할 동의서가 없습니다.");
      return;
    }
    var ag = agendaFilterAgenda();
    if (ag) {
      var no = ag.no || "";
      buildPrint(list, "안건 " + no + " 동의 연명부", {
        onlyIds: [ag.id],
        target: "안건 " + no + " · " + ag.title
      });
    } else {
      buildPrint(list, "안건 동의 전자서명 연명부");
    }
    setTimeout(function () {
      try { window.print(); }
      catch (e) { toast("이 브라우저에서는 인쇄가 지원되지 않습니다. 다른 브라우저로 열어 주세요.", 5000); }
    }, 120);
  }

  function safeFileTag(s) {
    return String(s || "").replace(/[\\/:*?"<>|\s]+/g, "").slice(0, 20);
  }

  function downloadCsv() {
    var list = agendaFilteredSignatures();
    if (!list.length) {
      toast(state.agendaFilter ? "선택한 안건에 동의한 점포가 없습니다." : "내려받을 자료가 없습니다.");
      return;
    }
    var ag = agendaFilterAgenda();
    var agendaIds = printAgendaIds(list, ag ? [ag.id] : null);
    var head = ["연번", "접수시각", "호수", "상호", "대표자", "연락처"]
      .concat(agendaIds.map(function (id, i) { return "안건" + agendaNoOf(id, i) + "_" + agendaShort(id); }))
      .concat(["개인정보동의", "서명파일유무"]);
    var lines = [head.join(",")];
    list.forEach(function (s, i) {
      var ag2 = s.agendas || [];
      var cells = [i + 1, fmtAtFull(s.at), s.room || "", s.shop || "", s.owner || "", s.phone || ""]
        .concat(agendaIds.map(function (id) { return ag2.indexOf(id) >= 0 ? "O" : ""; }))
        .concat([s.privacy ? "동의" : "", s.sig ? "있음" : "없음"]);
      lines.push(cells.map(function (c) {
        var v = String(c == null ? "" : c);
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(","));
    });
    var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "포레나상가번영회_동의서_" +
      (ag ? "안건" + (ag.no || "") + "_" + safeFileTag(ag.short) + "_" : "전체_") +
      new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
    toast("CSV 파일을 내려받았습니다. (" + (ag ? "안건 " + (ag.no || "") + " · " : "전체 · ") +
      list.length + "건, 서명 이미지는 포함되지 않습니다)", 3600);
  }

  /* ---------------- 연결 설정 ---------------- */
  function saveApi() {
    var url = ($("apiInput").value || "").trim();
    if (!url) { toast("웹 앱 URL을 입력해 주세요."); return; }
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec/.test(url)) {
      toast("주소 형식이 올바르지 않습니다. …/exec 로 끝나는 웹 앱 URL을 넣어 주세요.", 5000);
      return;
    }
    var btn = $("apiSaveBtn");
    btn.disabled = true;
    btn.textContent = "확인 중…";
    var testUrl = url + "?action=ping";
    fetchJson(testUrl, null).then(function (res) {
      try { localStorage.setItem(LS_API, url); } catch (e) {}
      state.apiUrl = url;
      state.live = true;
      state.loaded = false;
      state.noticesLoaded = false;
      state.agendasLoaded = false;
      refreshMode();
      loadAgendas();
      btn.disabled = false;
      btn.textContent = "연결 테스트 후 저장";
      $("configSnippet").textContent = '// config.js\nwindow.FORENA_CONFIG = {\n  apiUrl: "' + url + '",\n  ...\n};';
      toast("연결되었습니다. 관리 화면으로 다시 들어가 주세요.", 3600);
      state.pin = "";
      $("adminBody").hidden = true;
      $("adminLogin").hidden = false;
      $("pinHint").textContent = "새로 연결되었습니다. PIN을 다시 입력해 주세요.";
    }).catch(function (err) {
      btn.disabled = false;
      btn.textContent = "연결 테스트 후 저장";
      toast("연결 확인 실패: " + (err.message || "네트워크 오류") + "\nApps Script 배포의 '액세스 권한: 모든 사용자'를 확인해 주세요.", 6000);
    });
  }

  /* ---------------- 초기화 ---------------- */
  function init() {
    initPad();
    refreshMode();

    $("signForm").addEventListener("submit", submitSign);
    $("feedbackForm").addEventListener("submit", submitFeedback);
    $("againBtn").addEventListener("click", resetSignForm);
    $("fbAgainBtn").addEventListener("click", function () {
      $("feedbackForm").reset();
      $("feedbackForm").style.display = "";
      $("fbDoneCard").hidden = true;
      clearErr("errFbTitle", $("fbTitle"));
      clearErr("errFbBody", $("fbBody"));
      window.scrollTo(0, 0);
    });

    $("room").addEventListener("input", function () { clearErr("errRoom", $("room")); });
    $("shop").addEventListener("input", function () { clearErr("errShop", $("shop")); });
    $("owner").addEventListener("input", function () { clearErr("errOwner", $("owner")); });
    // 전화번호: 끝에서 입력 중일 때만 자동 하이픈 (중간 수정 시 글자가 섞이지 않도록)
    ["phone", "fbPhone"].forEach(function (id) {
      var el = $(id);
      el.addEventListener("input", function () {
        var atEnd = el.selectionStart === el.value.length;
        if (id === "phone") clearErr("errPhone", el);
        if (atEnd) el.value = formatPhone(el.value);
      });
      el.addEventListener("blur", function () { el.value = formatPhone(el.value); });
    });
    $("privacyAgree").addEventListener("change", function () {
      clearErr("errPrivacy");
      var chk = document.querySelector(".check-strong");
      if (chk) chk.classList.remove("is-error");
    });
    document.querySelectorAll('input[name="agenda"]').forEach(function (b) {
      b.addEventListener("change", function () { clearErr("errAgenda"); });
    });

    $("pinBtn").addEventListener("click", tryPin);
    $("pinInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); tryPin(); }
    });
    $("logoutBtn").addEventListener("click", function () {
      state.pin = "";
      state.loaded = false;
      state.signatures = [];
      state.feedback = [];
      state.agendaFilter = "";
      var fsel = $("agendaFilter");
      if (fsel) { fsel.removeAttribute("data-key"); fsel.value = ""; }
      $("adminBody").hidden = true;
      $("adminLogin").hidden = false;
      $("pinInput").value = "";
      $("pinHint").textContent = "";
      window.scrollTo(0, 0);
    });
    if ($("agendaFilter")) {
      $("agendaFilter").addEventListener("change", function () {
        state.agendaFilter = this.value || "";
        if (state.loaded) renderAdmin();
      });
    }
    $("printBtn").addEventListener("click", doPrint);
    $("csvBtn").addEventListener("click", downloadCsv);
    $("reloadBtn").addEventListener("click", function () { state.loaded = false; loadAdmin(); });
    $("searchInput").addEventListener("input", function () { if (state.loaded) renderAdmin(); });
    $("apiSaveBtn").addEventListener("click", saveApi);

    // 안건 관리·공지 등록
    if ($("agendaForm")) $("agendaForm").addEventListener("submit", onAgendaSubmit);
    if ($("agendaCancelBtn")) $("agendaCancelBtn").addEventListener("click", resetAgendaForm);
    if ($("noticeForm")) $("noticeForm").addEventListener("submit", onNoticeSubmit);
    if ($("agendaAdminList")) {
      $("agendaAdminList").addEventListener("click", function (e) {
        var t = e.target;
        while (t && t !== this && !t.getAttribute) t = t.parentNode;
        if (!t || t === this) return;
        var editId = t.getAttribute("data-ag-edit");
        if (editId) { editAgenda(editId); return; }
        var toggleId = t.getAttribute("data-ag-toggle");
        if (toggleId) toggleAgendaStatus(toggleId);
      });
    }
    $("apiClearBtn").addEventListener("click", function () {
      try { localStorage.removeItem(LS_API); } catch (e) {}
      $("apiInput").value = "";
      refreshMode();
      toast("이 기기 설정을 해제했습니다.");
    });

    $("apiInput").value = (function () {
      try { return localStorage.getItem(LS_API) || (CFG.apiUrl || ""); } catch (e) { return CFG.apiUrl || ""; }
    })();

    if (!state.live) {
      $("pinHint").textContent = "테스트 모드 PIN: " + (CFG.demoPin || "1677") + " (구글 시트 연결 후에는 시트의 PIN이 적용됩니다)";
    }

    // 해시 라우팅
    var h = (location.hash || "").replace("#", "");
    switchTab(TABS.indexOf(h) >= 0 ? h : "sign", true);

    renderAgendaList();
    loadAgendas();
    renderNotices();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
