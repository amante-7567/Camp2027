/* =========================================================
 * 우리만의 3D 캠핑장 아지트 v8.7 · 🕹️ 미니게임 허브 (arcade.js)
 *   - v8.7: 🏛️ 주간 명예의 전당 — [🔥 이번 주 랭킹] / [🏆 역대 최고 기록(영구)] 2탭 · 월요일 00:00 KST 초기화 카운트다운 · 주간 아카이브
 *   - 2D Canvas 미니게임 3종: 갈매기똥 피하기 / 고라니 잡기 / 양 Run
 *   - 내 양 캐릭터(양털 색 wool · 얼굴 톤 face · 뿔/모자 hat · 안경 glasses · 목장식 neck · 표정 expr)를
 *     모든 게임에 귀엽고 선명한 2D 양으로 반영
 *   - 기록·보상·랭킹·1위 탈환 채팅 공유·칭호는 app.js 호스트(host)와 연동
 *   - 사운드는 기존 Sound 시스템(host.sfx → app.js sfx) + camp_v65_sound 음소거 토글 그대로 사용
 *   - v7.2: 뷰 전환 시 모달 스크롤 최상단 복귀 · 플레이 중(stage-open) 한 화면 맞춤 ·
 *           시작 3·2·1·GO! READY 카운트다운(0.3초×4=1.2초, 끝나면 자동 시작)
 *   - v7.3: 초대 링크(?code=...) 자동 입장 연동(기능 변화 없음 · 버전/캐시버스터 갱신)
 *   - v7.4: 초성 대결 참여 초대와의 연동(허브/스테이지 상태 조회 API 그대로 사용) · 버전/캐시버스터 갱신
 * ========================================================= */
(function () {
  "use strict";

  var W = 640, H = 420;
  var GAME_IDS = ["poop", "elk", "run"];
  var GAME_UI = {
    poop: { id: "poop", title: "갈매기똥 피하기", icon: "💩", help: "←/→ 또는 A/D · 모바일 화면 좌/우 터치(유지) · 🛡 캠핑 모자 방패는 1회 피격 무시!" },
    elk: { id: "elk", title: "고라니 잡기", icon: "🦌", help: "3×3 오브젝트를 클릭/터치! 일반 +10 · 황금 +30 · 우리 양 친구는 -20(콤보 초기화)" },
    run: { id: "run", title: "양 Run", icon: "🐑", help: "Space/↑(2단 점프) · ↓(슬라이드) · 모바일 왼쪽 탭 점프 · 오른쪽 탭 슬라이드" }
  };

  var host = null;
  var canvas = null, ctx = null;
  var activeGame = null;   // "poop" | "elk" | "run" | null
  var phase = "idle";      // idle | playing | over
  var stageOpen = false;
  var lastSummary = null;
  var drawColors = { poop: {}, elk: {}, run: {} };
  var drawCount = { poop: 0, elk: 0, run: 0 };

  // ---- v7.2: 시작 READY 카운트다운 (3 · 2 · 1 · GO! · 0.3초 × 4 = 1.2초) ----
  var CD_STEP = 0.3;
  var CD_LABELS = ["3", "2", "1", "GO!"];
  var CD_TOTAL = CD_STEP * CD_LABELS.length;
  var countdownEnabled = true; // 테스트 훅(또는 디버그)으로 스킵 가능
  var countdown = { active: false, t: 0, step: -1, label: "" };
  // ---- v8.7: 주간 명예의 전당 — 랭킹 범위 탭 ("week" 이번 주 랭킹 | "all" 역대 최고 기록(영구)) ----
  var rankScope = "week";
  var weekBarAcc = 0;

  // ---- helpers ----
  function rnd() { return Math.random(); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function fmt1(v) { return (Math.round((Number(v) || 0) * 10) / 10).toFixed(1); }
  function fmtNum(n) { return String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function fmtDist(m) { var v = r1(Number(m) || 0); return (Math.abs(v - Math.round(v)) < 1e-9) ? String(Math.round(v)) : v.toFixed(1); }
  function pick(arr) { return arr[Math.floor(rnd() * arr.length) % arr.length]; }
  function el(id) { return document.getElementById(id); }
  function text(id, t) { var e = el(id); if (e && e.textContent !== t) e.textContent = t; }
  function show(id, on) { var e = el(id); if (e) e.classList.toggle("hidden", !on); }

  // =========================================================
  // v7.2: 모달 스크롤 최상단 복귀 + stage-open 클래스 토글
  // =========================================================
  function scrollTargets() {
    var list = [];
    var ids = ["arcade-modal", "arcade-modal-card", "arcade-hub-view", "arcade-stage-view"];
    for (var i = 0; i < ids.length; i++) { var e = el(ids[i]); if (e) list.push(e); }
    try {
      if (typeof document.querySelectorAll === "function") {
        var nodes = document.querySelectorAll("#arcade-modal, .arcade-modal-card, #arcade-hub-view, #arcade-stage-view");
        for (var k = 0; k < (nodes ? nodes.length : 0); k++) if (nodes[k]) list.push(nodes[k]);
      }
    } catch (err) {}
    return list;
  }
  // 모든 뷰 전환(게임 시작·재시작·목록 복귀·결과 팝업 오픈/닫기·허브 열기/닫기)에서 즉시 + RAF 한 프레임 뒤 + setTimeout 0으로 scrollTop = 0
  function resetArcadeScroll() {
    function zero() {
      var list = scrollTargets();
      for (var i = 0; i < list.length; i++) { try { list[i].scrollTop = 0; } catch (err) {} }
    }
    zero();
    try { if (typeof requestAnimationFrame === "function") requestAnimationFrame(function () { zero(); }); } catch (err2) {}
    try { if (typeof setTimeout === "function") setTimeout(zero, 0); } catch (err3) {}
    return true;
  }
  function setStageOpen(on) {
    stageOpen = !!on;
    var modal = el("arcade-modal");
    if (modal && modal.classList) modal.classList.toggle("stage-open", !!on);
    var body = (typeof document !== "undefined") ? document.body : null;
    if (body && body.classList) body.classList.toggle("arcade-active", !!on);
  }

  // =========================================================
  // v7.2: READY 카운트다운 — 캔버스 오버레이 + 자동 시작 + 사운드(음소거 존중)
  // =========================================================
  function stopCountdown() { countdown.active = false; countdown.t = 0; countdown.step = -1; countdown.label = ""; }
  function resetCountdown(autoStart) {
    if (autoStart && countdownEnabled) {
      countdown.active = true; countdown.t = 0; countdown.step = 0; countdown.label = CD_LABELS[0];
      sfx("countdown");
    } else {
      stopCountdown();
    }
  }
  function updateCountdown(dt) {
    if (!countdown.active) return;
    countdown.t += dt;
    if (countdown.t >= CD_TOTAL) { stopCountdown(); return; }
    var step = Math.floor(countdown.t / CD_STEP);
    if (step !== countdown.step) {
      countdown.step = step;
      countdown.label = CD_LABELS[step] || "GO!";
      sfx(step >= CD_LABELS.length - 1 ? "go" : "countdown");
    }
  }
  function drawCountdownOverlay(c) {
    if (!c || !countdown.active) return;
    var step = countdown.step < 0 ? 0 : Math.min(countdown.step, CD_LABELS.length - 1);
    var label = CD_LABELS[step];
    var frac = clamp((countdown.t - step * CD_STEP) / CD_STEP, 0, 1); // 0→1 (단계 진행률)
    var pop = 1 - frac; // 1→0 (등장 직후가 가장 큼)
    var isGo = (label === "GO!");
    // 어둡게 딤 처리 — 게임 화면은 정지된 시작 상태
    c.fillStyle = "rgba(8, 12, 26, 0.62)";
    c.fillRect(0, 0, W, H);
    // 중앙 카드
    rr(c, W / 2 - 150, H / 2 - 128, 300, 256, 36);
    c.fillStyle = "rgba(15, 23, 42, 0.88)"; c.fill();
    c.strokeStyle = isGo ? "rgba(255, 224, 102, 0.95)" : "rgba(255, 244, 224, 0.35)";
    c.lineWidth = 4; c.stroke();
    // READY 캐탑션
    c.textAlign = "center"; c.textBaseline = "middle";
    c.font = "bold 24px sans-serif";
    c.fillStyle = "#ffb347";
    c.fillText("READY", W / 2, H / 2 - 86);
    // 단계 점 4개 (3 · 2 · 1 · GO!)
    for (var i = 0; i < CD_LABELS.length; i++) {
      var px = W / 2 - 39 + i * 26;
      circ(c, px, H / 2 - 50, i === step ? 8 : 5, i <= step ? (isGo ? "#ffe066" : "#ff9c54") : "rgba(255,244,224,0.25)");
    }
    // 큰 숫자 / GO!
    var size = Math.round((isGo ? 84 : 108) * (1 + pop * 0.22));
    c.font = "900 " + size + "px sans-serif";
    c.fillStyle = isGo ? "#ffe066" : "#ffffff";
    c.fillText(label, W / 2, H / 2 + 8);
    // 보조 문구
    c.font = "bold 15px sans-serif";
    c.fillStyle = "rgba(255, 244, 224, 0.8)";
    c.fillText(isGo ? "출발!" : "곧 시작합니다...", W / 2, H / 2 + 94);
  }

  function getCanvas() {
    if (!canvas) canvas = el("arcade-canvas");
    if (canvas) {
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      if (!ctx) { try { ctx = canvas.getContext("2d"); } catch (e) { ctx = null; } }
    }
    return canvas;
  }
  function sfx(name, opts) { if (host && host.sfx) { try { host.sfx(name, opts); } catch (e) {} } }
  function toast(msg) { if (host && host.showToast) { try { host.showToast(msg); } catch (e) {} } }

  // =========================================================
  // Palettes & look
  // =========================================================
  function lookOf() {
    var p = (host && host.getLook && host.getLook()) || {};
    var pal = (host && host.palettes) || { WOOL_COLORS: [{ css: "#f7f4ee" }], FACE_TONES: [{ css: "#fdf0e3" }], ACCENTS: [{ css: "#ff7a6b" }] };
    return {
      wool: pal.WOOL_COLORS[p.woolIdx] || pal.WOOL_COLORS[0],
      faceTone: pal.FACE_TONES[p.faceToneIdx] || pal.FACE_TONES[0],
      accent: pal.ACCENTS[p.accentIdx] || pal.ACCENTS[0],
      hornHat: p.hornHat || "none",
      glasses: p.glasses || "none",
      neck: p.neck || "none",
      face: p.face || "basic",
      name: p.name || "나"
    };
  }
  function noteSheepDrawn(gameId, look) {
    var d = drawColors[gameId] || (drawColors[gameId] = {});
    d.wool = look.wool.css; d.faceTone = look.faceTone.css; d.accent = look.accent.css;
    d.hornHat = look.hornHat; d.glasses = look.glasses; d.neck = look.neck; d.face = look.face;
    drawCount[gameId] = (drawCount[gameId] || 0) + 1;
  }

  // =========================================================
  // 2D primitives + 양 캐릭터 렌더링 (커스터마이징 6종 반영)
  // =========================================================
  function circ(c, x, y, r, fill, stroke, lw) {
    c.beginPath();
    c.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 2; c.stroke(); }
  }
  function rr(c, x, y, w, h, r) {
    var rad = Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad);
    c.arcTo(x + w, y + h, x, y + h, rad);
    c.arcTo(x, y + h, x, y, rad);
    c.arcTo(x, y, x + w, y, rad);
    c.closePath();
  }
  function poly(c, pts, fill, stroke, lw) {
    if (!pts || !pts.length) return;
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 2; c.stroke(); }
  }
  function line(c, x1, y1, x2, y2, color, lw) {
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.strokeStyle = color;
    c.lineWidth = lw || 2;
    c.stroke();
  }

  function drawSheep(c, cx, cy, r, look, opts) {
    opts = opts || {};
    var facing = opts.facing === -1 ? -1 : 1;
    var t = opts.t || 0;
    var wool = look.wool.css;
    var faceC = look.faceTone.css;
    var accent = look.accent.css;
    var sliding = !!opts.sliding;
    var bob = opts.noBob ? 0 : Math.sin(t * 8) * (opts.running ? r * 0.05 : r * 0.02);
    cy += bob;
    c.save();
    if (opts.alpha !== undefined) { c.globalAlpha = opts.alpha; }
    // --- legs (4 short) ---
    var legC = "#4a3a2e";
    if (sliding) {
      rr(c, cx - r * 0.9, cy + r * 0.55, r * 0.7, r * 0.28, r * 0.14); c.fillStyle = legC; c.fill();
      rr(c, cx - r * 0.3, cy + r * 0.62, r * 0.7, r * 0.28, r * 0.14); c.fill();
      rr(c, cx + r * 0.35, cy + r * 0.55, r * 0.6, r * 0.28, r * 0.14); c.fill();
    } else {
      var lg = opts.running ? Math.sin(t * 18) * r * 0.12 : 0;
      rr(c, cx - r * 0.62, cy + r * 0.68 + lg, r * 0.26, r * 0.5, r * 0.12); c.fillStyle = legC; c.fill();
      rr(c, cx - r * 0.2, cy + r * 0.68 - lg, r * 0.26, r * 0.5, r * 0.12); c.fill();
      rr(c, cx + r * 0.18, cy + r * 0.68 + lg, r * 0.26, r * 0.5, r * 0.12); c.fill();
      rr(c, cx + r * 0.56, cy + r * 0.68 - lg, r * 0.26, r * 0.5, r * 0.12); c.fill();
    }
    // --- tail puff ---
    circ(c, cx - facing * r * 0.98, cy - r * 0.05, r * 0.3, wool);
    // --- fluffy wool body (cloud of circles) ---
    var puffs = [[0, 0, 0.9], [-0.62, -0.28, 0.52], [0.62, -0.28, 0.52], [-0.68, 0.32, 0.5], [0.68, 0.32, 0.5],
      [-0.3, -0.72, 0.5], [0.3, -0.72, 0.5], [0, 0.72, 0.52], [-0.95, 0.02, 0.42], [0.95, 0.02, 0.42]];
    for (var i = 0; i < puffs.length; i++) {
      var pf = puffs[i];
      circ(c, cx + pf[0] * r, cy + pf[1] * r, pf[2] * r, wool);
    }
    // wool outline (soft shading)
    c.strokeStyle = "rgba(0,0,0,0.16)";
    c.lineWidth = Math.max(1.2, r * 0.07);
    c.beginPath(); c.arc(cx, cy, r * 0.98, 0.2, Math.PI - 0.2); c.stroke();

    // --- head ---
    var hx = cx + facing * r * 0.8, hy = cy - r * 0.24, hr = r * 0.62;
    // ears
    circ(c, hx - hr * 0.82, hy - hr * 0.42, hr * 0.3, faceC);
    circ(c, hx + hr * 0.82, hy - hr * 0.42, hr * 0.3, faceC);
    // head fluff (top)
    circ(c, hx - hr * 0.36, hy - hr * 0.72, hr * 0.42, wool);
    circ(c, hx + hr * 0.12, hy - hr * 0.86, hr * 0.44, wool);
    circ(c, hx + hr * 0.5, hy - hr * 0.6, hr * 0.36, wool);
    // face
    circ(c, hx, hy, hr, faceC);
    // --- face expression ---
    var ex1 = hx - hr * 0.36, ex2 = hx + hr * 0.36, ey = hy - hr * 0.04;
    var eyeC = "#2b2320";
    if (opts.sad) {
      line(c, ex1 - hr * 0.18, ey + hr * 0.1, ex1 + hr * 0.18, ey - hr * 0.08, eyeC, hr * 0.12);
      line(c, ex2 - hr * 0.18, ey - hr * 0.08, ex2 + hr * 0.18, ey + hr * 0.1, eyeC, hr * 0.12);
    } else if (look.face === "wink") {
      circ(c, ex1, ey, hr * 0.15, eyeC);
      line(c, ex2 - hr * 0.16, ey, ex2 + hr * 0.16, ey, eyeC, hr * 0.12);
    } else if (look.face === "sleepy") {
      line(c, ex1 - hr * 0.16, ey, ex1 + hr * 0.16, ey, eyeC, hr * 0.12);
      line(c, ex2 - hr * 0.16, ey, ex2 + hr * 0.16, ey, eyeC, hr * 0.12);
    } else if (look.face === "wow") {
      circ(c, ex1, ey, hr * 0.2, "#ffffff", eyeC, hr * 0.09);
      circ(c, ex1, ey, hr * 0.1, eyeC);
      circ(c, ex2, ey, hr * 0.2, "#ffffff", eyeC, hr * 0.09);
      circ(c, ex2, ey, hr * 0.1, eyeC);
    } else {
      circ(c, ex1, ey, hr * 0.15, eyeC);
      circ(c, ex2, ey, hr * 0.15, eyeC);
    }
    // cheeks
    circ(c, hx - hr * 0.6, hy + hr * 0.32, hr * 0.16, "rgba(255,120,140,0.45)");
    circ(c, hx + hr * 0.6, hy + hr * 0.32, hr * 0.16, "rgba(255,120,140,0.45)");
    // nose / mouth
    circ(c, hx, hy + hr * 0.26, hr * 0.14, "#e58f9a");
    if (look.face === "smile") {
      c.beginPath(); c.arc(hx, hy + hr * 0.38, hr * 0.34, 0.15 * Math.PI, 0.85 * Math.PI); c.strokeStyle = eyeC; c.lineWidth = hr * 0.1; c.stroke();
    } else if (look.face === "wow" || opts.sad) {
      circ(c, hx, hy + hr * 0.56, hr * 0.16, "#8a3b45");
    } else if (look.face === "wink") {
      c.beginPath(); c.arc(hx, hy + hr * 0.4, hr * 0.28, 0.1 * Math.PI, 0.9 * Math.PI); c.strokeStyle = eyeC; c.lineWidth = hr * 0.1; c.stroke();
    }
    // --- glasses ---
    drawGlasses(c, hx, hy, hr, look.glasses, ex1, ex2, ey, facing);
    // --- neck accessory ---
    drawNeck(c, cx + facing * r * 0.52, cy + r * 0.42, r, look.neck, accent);
    // --- hat / horns ---
    drawHat(c, hx, hy, hr, look.hornHat, accent, facing);
    // --- shield (캠핑 모자 방패) ---
    if (opts.shield) {
      c.beginPath();
      c.arc(cx, cy - r * 0.15, r * 1.28, Math.PI * 0.08, Math.PI * 0.92, true);
      c.strokeStyle = "#7dd3fc"; c.lineWidth = Math.max(2.5, r * 0.16); c.stroke();
      circ(c, cx - r * 1.05, cy - r * 1.05, r * 0.26, "#38bdf8");
      circ(c, cx + r * 1.05, cy - r * 1.05, r * 0.26, "#38bdf8");
    }
    c.restore();
  }

  function drawGlasses(c, hx, hy, hr, glasses, ex1, ex2, ey, facing) {
    if (!glasses || glasses === "none") return;
    if (glasses === "round") {
      circ(c, ex1, ey, hr * 0.3, null, "#2b2320", hr * 0.09);
      circ(c, ex2, ey, hr * 0.3, null, "#2b2320", hr * 0.09);
      line(c, ex1 + hr * 0.3, ey, ex2 - hr * 0.3, ey, "#2b2320", hr * 0.08);
    } else if (glasses === "brow") {
      rr(c, ex1 - hr * 0.28, ey - hr * 0.24, hr * 0.56, hr * 0.42, hr * 0.1); c.strokeStyle = "#3b2a20"; c.lineWidth = hr * 0.12; c.stroke();
      rr(c, ex2 - hr * 0.28, ey - hr * 0.24, hr * 0.56, hr * 0.42, hr * 0.1); c.stroke();
    } else if (glasses === "sun") {
      circ(c, ex1, ey, hr * 0.28, "#1f2937", "#0f172a", hr * 0.08);
      circ(c, ex2, ey, hr * 0.28, "#1f2937", "#0f172a", hr * 0.08);
      line(c, ex1 + hr * 0.28, ey, ex2 - hr * 0.28, ey, "#0f172a", hr * 0.1);
    } else if (glasses === "heart") {
      circ(c, ex1 - hr * 0.1, ey - hr * 0.04, hr * 0.18, "#ff5c8a");
      circ(c, ex1 + hr * 0.1, ey - hr * 0.04, hr * 0.18, "#ff5c8a");
      circ(c, ex2 - hr * 0.1, ey - hr * 0.04, hr * 0.18, "#ff5c8a");
      circ(c, ex2 + hr * 0.1, ey - hr * 0.04, hr * 0.18, "#ff5c8a");
      poly(c, [[ex1 - hr * 0.24, ey + hr * 0.04], [ex1 + hr * 0.24, ey + hr * 0.04], [ex1, ey + hr * 0.28]], "#ff5c8a");
      poly(c, [[ex2 - hr * 0.24, ey + hr * 0.04], [ex2 + hr * 0.24, ey + hr * 0.04], [ex2, ey + hr * 0.28]], "#ff5c8a");
    }
  }

  function drawNeck(c, nx, ny, r, neck, accent) {
    if (!neck || neck === "none") return;
    if (neck === "bell") {
      circ(c, nx, ny + r * 0.2, r * 0.2, "#ffd166", "#8a6a00", r * 0.06);
      circ(c, nx, ny + r * 0.26, r * 0.06, "#7a5a00");
    } else if (neck === "scarf_red" || neck === "scarf_mint") {
      var sc = neck === "scarf_red" ? "#e04848" : "#7fd6b4";
      rr(c, nx - r * 0.44, ny - r * 0.06, r * 0.88, r * 0.26, r * 0.12); c.fillStyle = sc; c.fill();
      rr(c, nx + r * 0.14, ny + r * 0.1, r * 0.22, r * 0.5, r * 0.1); c.fill();
    } else if (neck === "necktie") {
      poly(c, [[nx - r * 0.3, ny + r * 0.06], [nx - r * 0.04, ny + r * 0.18], [nx - r * 0.3, ny + r * 0.32]], accent);
      poly(c, [[nx + r * 0.3, ny + r * 0.06], [nx + r * 0.04, ny + r * 0.18], [nx + r * 0.3, ny + r * 0.32]], accent);
      circ(c, nx, ny + r * 0.18, r * 0.09, accent);
    } else if (neck === "bandana") {
      poly(c, [[nx - r * 0.44, ny], [nx + r * 0.44, ny], [nx, ny + r * 0.46]], "#3b82f6");
    } else if (neck === "flower_lei") {
      for (var k = 0; k < 5; k++) {
        var fx = nx - r * 0.4 + k * r * 0.2;
        circ(c, fx, ny + r * 0.1 + Math.sin(k) * r * 0.08, r * 0.13, k % 2 ? "#ffd166" : "#ff9fbf");
      }
    }
  }

  function drawHat(c, hx, hy, hr, hat, accent, facing) {
    if (!hat || hat === "none") return;
    var top = hy - hr * 1.05;
    if (hat === "baby_horn") {
      poly(c, [[hx - hr * 0.55, top + hr * 0.12], [hx - hr * 0.78, top - hr * 0.42], [hx - hr * 0.34, top - hr * 0.02]], "#f5e6c8", "#c9b48f", hr * 0.07);
      poly(c, [[hx + hr * 0.55, top + hr * 0.12], [hx + hr * 0.78, top - hr * 0.42], [hx + hr * 0.34, top - hr * 0.02]], "#f5e6c8", "#c9b48f", hr * 0.07);
    } else if (hat === "gold_horn") {
      poly(c, [[hx - hr * 0.55, top + hr * 0.14], [hx - hr * 0.92, top - hr * 0.52], [hx - hr * 0.3, top - hr * 0.04]], "#ffd166", "#c98a00", hr * 0.07);
      poly(c, [[hx + hr * 0.55, top + hr * 0.14], [hx + hr * 0.92, top - hr * 0.52], [hx + hr * 0.3, top - hr * 0.04]], "#ffd166", "#c98a00", hr * 0.07);
    } else if (hat === "beanie") {
      c.beginPath(); c.arc(hx, hy - hr * 0.35, hr * 0.82, Math.PI, Math.PI * 2); c.closePath();
      c.fillStyle = accent; c.fill();
      rr(c, hx - hr * 0.86, hy - hr * 0.5, hr * 1.72, hr * 0.24, hr * 0.1); c.fillStyle = accent; c.fill();
      circ(c, hx, hy - hr * 1.24, hr * 0.2, "#ffffff");
    } else if (hat === "camp_hat") {
      c.beginPath(); c.arc(hx, hy - hr * 0.35, hr * 0.66, Math.PI, Math.PI * 2); c.closePath();
      c.fillStyle = "#8a6a3f"; c.fill();
      rr(c, hx - hr * 1.0, hy - hr * 0.46, hr * 2.0, hr * 0.2, hr * 0.09); c.fillStyle = "#6f5330"; c.fill();
      rr(c, hx - hr * 0.66, hy - hr * 0.6, hr * 1.32, hr * 0.14, hr * 0.06); c.fillStyle = accent; c.fill();
    } else if (hat === "crown") {
      poly(c, [[hx - hr * 0.62, hy - hr * 0.55], [hx - hr * 0.62, hy - hr * 1.2], [hx - hr * 0.3, hy - hr * 0.86], [hx, hy - hr * 1.36],
        [hx + hr * 0.3, hy - hr * 0.86], [hx + hr * 0.62, hy - hr * 1.2], [hx + hr * 0.62, hy - hr * 0.55]], "#ffd700", "#c98a00", hr * 0.07);
      circ(c, hx, hy - hr * 0.72, hr * 0.1, "#ff5c8a");
    } else if (hat === "ribbon") {
      circ(c, hx - hr * 0.42, top + hr * 0.08, hr * 0.3, accent);
      circ(c, hx + hr * 0.42, top + hr * 0.08, hr * 0.3, accent);
      circ(c, hx, top + hr * 0.08, hr * 0.16, "#ffffff");
    } else if (hat === "flower_hat") {
      for (var i = 0; i < 5; i++) {
        var ang = Math.PI + (i / 4) * Math.PI;
        circ(c, hx + Math.cos(ang) * hr * 0.72, hy - hr * 0.25 + Math.sin(ang) * hr * 0.55, hr * 0.2, i % 2 ? "#ff9fbf" : "#ffd166");
      }
    }
  }

  // =========================================================
  // Hub UI
  // =========================================================
  function openHub() {
    if (!host) return;
    activeGame = null; phase = "idle";
    stopCountdown();
    setStageOpen(false);
    show("arcade-hub-view", true);
    show("arcade-stage-view", false);
    refreshHub();
    host.openModal("arcade-modal");
    resetArcadeScroll();
  }
  function closeHub(skipModal) {
    activeGame = null; phase = "idle";
    stopCountdown();
    setStageOpen(false);
    if (poop) poop.touchDir = 0;
    if (run) { run.slideHold = false; run.slideT = 0; run.sliding = false; }
    resetArcadeScroll();
    if (!skipModal && host) host.closeModal("arcade-modal");
  }
  function backToHub() {
    activeGame = null; phase = "idle";
    stopCountdown();
    setStageOpen(false);
    if (poop) poop.touchDir = 0;
    show("arcade-stage-view", false);
    show("arcade-hub-view", true);
    refreshHub();
    resetArcadeScroll();
  }
  function getRankScope() { return rankScope === "all" ? "all" : "week"; }
  function setRankScope(scope) {
    rankScope = (scope === "all") ? "all" : "week";
    refreshHub();
    return rankScope;
  }
  function refreshHub() {
    if (!host) return;
    text("arcade-modal-title", "🕹️ 미니게임 허브");
    var scope = getRankScope();
    var tabWeek = el("arcade-rank-tab-week"), tabAll = el("arcade-rank-tab-all");
    if (tabWeek) { tabWeek.classList.toggle("active", scope === "week"); tabWeek.setAttribute("aria-selected", scope === "week" ? "true" : "false"); }
    if (tabAll) { tabAll.classList.toggle("active", scope === "all"); tabAll.setAttribute("aria-selected", scope === "all" ? "true" : "false"); }
    for (var i = 0; i < GAME_IDS.length; i++) {
      var id = GAME_IDS[i];
      text("arcade-name-" + id, GAME_UI[id].title);
      var labelTxt = (scope === "week") ? "이번 주 내 최고 기록:" : "역대 내 최고 기록:";
      text("arcade-best-label-" + id, labelTxt);
      var best = (scope === "week") ? (host.getWeeklyMyBest ? host.getWeeklyMyBest(id) : null) : (host.getMyBest ? host.getMyBest(id) : null);
      text("arcade-best-" + id, best ? best.display : "아직 없음");
      renderTop3(id);
    }
    var lineTxt = (scope === "week") ? "👑 이번 주 종합 1위: 아직 기록 없음" : "👑 역대 종합 1위: 아직 기록 없음";
    var og = (scope === "week") ? (host.getWeeklyOverall ? host.getWeeklyOverall() : null) : (host.getOverall ? host.getOverall() : null);
    if (og && og.champion) {
      lineTxt = (scope === "week" ? "👑 이번 주 종합 1위: " : "👑 역대 종합 1위: ") + og.champion.name + (og.champion.me ? " (나!)" : "") + " · " + og.champion.points + "점";
    }
    text("arcade-king-line", lineTxt);
    updateWeekBar();
    renderHallOfFame();
  }
  // v8.7: 초기화까지 남은 시간 카운트다운 (실시간 갱신은 tick 에서도 호출)
  function updateWeekBar() {
    if (!host) return;
    var info = host.getWeekInfo ? host.getWeekInfo() : null;
    if (info && info.text) text("arcade-week-countdown", info.text);
  }
  // v8.7: 명예의 전당 아카이브 (지난주 게임별 1위 + 주간 종합 1위)
  function renderHallOfFame() {
    var box = el("arcade-hall-of-fame");
    if (!box || !host) return;
    box.innerHTML = "";
    var hof = host.getHallOfFame ? host.getHallOfFame() : [];
    var titleEl = document.createElement("div");
    titleEl.className = "arcade-hof-title";
    titleEl.textContent = "🏛️ 주간 명예의 전당 (역대 주간 1위 아카이브)";
    box.appendChild(titleEl);
    if (!hof || !hof.length) {
      var empty = document.createElement("div");
      empty.className = "arcade-hof-empty";
      empty.textContent = "아직 주간 정산 전이에요 — 매주 월요일 00:00 KST에 지난주 1위가 아카이브됩니다!";
      box.appendChild(empty);
      return;
    }
    hof.slice(0, 3).forEach(function (h) {
      var row = document.createElement("div");
      row.className = "arcade-hof-row";
      row.setAttribute("data-week", String(h.weekKey || ""));
      var ch = h.champion;
      var bits = ["🏆 " + (h.range || h.weekKey) + " 종합 1위 " + (ch ? ch.name + " (" + ch.points + "점)" : "-")];
      var gPoop = h.games && h.games.poop, gElk = h.games && h.games.elk, gRun = h.games && h.games.run;
      if (gPoop) bits.push("💩 " + gPoop.name + " " + gPoop.display);
      if (gElk) bits.push("🦌 " + gElk.name + " " + gElk.display);
      if (gRun) bits.push("🐑 " + gRun.name + " " + gRun.display);
      row.textContent = bits.join(" · ");
      box.appendChild(row);
    });
  }
  function renderTop3(gameId) {
    var box = el("arcade-top-" + gameId);
    if (!box || !host) return;
    box.innerHTML = "";
    var scope = getRankScope();
    var list = (scope === "week")
      ? (host.getWeeklyLeaderboard ? host.getWeeklyLeaderboard(gameId) : [])
      : (host.getLeaderboard ? host.getLeaderboard(gameId) : []);
    list = (list || []).slice(0, 3);
    if (!list.length) {
      var empty = document.createElement("div");
      empty.className = "arcade-rank-empty";
      empty.textContent = (scope === "week") ? "이번 주 아직 기록이 없어요 — 첫 주간 1위가 되어 보세요!" : "아직 기록이 없어요 — 첫 1위가 되어 보세요!";
      box.appendChild(empty);
      return;
    }
    var medals = ["🥇", "🥈", "🥉"];
    list.forEach(function (e, i) {
      var row = document.createElement("div");
      row.className = "arcade-rank-row rank-" + (i + 1) + (e.me ? " me" : "");
      row.setAttribute("data-rank", String(i + 1));
      row.setAttribute("data-name", String(e.name));
      row.textContent = medals[i] + " " + e.name + (e.me ? " (나)" : "") + " · " + e.display;
      box.appendChild(row);
    });
  }
  function renderSummary() {
    if (!host) return;
    var p = host.getMyBest ? host.getMyBest("poop") : null;
    var e = host.getMyBest ? host.getMyBest("elk") : null;
    var r = host.getMyBest ? host.getMyBest("run") : null;
    text("arcade-sum-poop", p ? p.display : "기록 없음");
    text("arcade-sum-elk", e ? e.display : "기록 없음");
    text("arcade-sum-run", r ? r.display : "기록 없음");
    var og = host.getOverall ? host.getOverall() : null;
    text("arcade-sum-king", (og && og.champion) ? ("👑 미니게임 허브 종합 1위: " + og.champion.name + (og.champion.me ? " (나!)" : "") + " (" + og.champion.points + "점)") : "👑 미니게임 허브 종합 1위: 아직 기록 없음");
  }

  // =========================================================
  // Stage / game start · finish · result popup
  // =========================================================
  function renderActive() {
    if (activeGame === "poop") renderPoop();
    else if (activeGame === "elk") renderElk();
    else if (activeGame === "run") renderRun();
  }

  function startGame(gameId) {
    if (!GAME_UI[gameId] || !host) return;
    getCanvas();
    activeGame = gameId; phase = "playing"; lastSummary = null;
    if (host.ensureAudio) { try { host.ensureAudio(); } catch (e) {} }
    sfx("click");
    setStageOpen(true);
    show("arcade-hub-view", false);
    show("arcade-stage-view", true);
    show("arcade-result", false);
    show("arcade-retry-btn", false);
    var res = el("arcade-result"); if (res) { res.innerHTML = ""; }
    text("arcade-stage-title", GAME_UI[gameId].icon + " " + GAME_UI[gameId].title);
    text("arcade-help", GAME_UI[gameId].help);
    // touch controls per game
    var isPoop = gameId === "poop", isRun = gameId === "run";
    show("arcade-touch-left", isPoop); show("arcade-touch-right", isPoop);
    show("arcade-touch-jump", isRun); show("arcade-touch-slide", isRun);
    if (gameId === "poop") poop = newPoopState();
    else if (gameId === "elk") elk = newElkState();
    else if (gameId === "run") run = newRunState();
    resetCountdown(true); // v7.2: 시작 READY 카운트다운 (3 · 2 · 1 · GO! → 끝나면 자동 시작)
    resetArcadeScroll();  // v7.2: 시작·재시작 시 모달 스크롤 최상단 복귀
    updateStageHud();
    renderActive();
    if (countdown.active) drawCountdownOverlay(ctx);
  }

  function finishGame(gameId, outcome) {
    if (phase !== "playing") return null;
    phase = "over";
    stopCountdown();
    if (poop) poop.keyLeft = poop.keyRight = false; if (poop) poop.touchDir = 0;
    if (run) { run.slideHold = false; run.sliding = false; }
    sfx("gameover");
    var summary = host.submitArcadeResult(gameId, outcome);
    lastSummary = summary;
    if (summary && (summary.isPB || summary.isTakeover)) sfx("newrecord");
    renderResult(gameId, outcome, summary);
    show("arcade-result", true);
    show("arcade-retry-btn", true);
    updateStageHud();
    refreshHub();
    resetArcadeScroll(); // v7.2: 결과 팝업 오픈 시도 스크롤 최상단
    return summary;
  }

  function renderResult(gameId, outcome, s) {
    var box = el("arcade-result");
    if (!box || !s) return;
    var lines = [];
    var head = "";
    if (gameId === "poop") head = "💩 갈매기똥 피하기 종료! 생존 " + fmt1(outcome.time) + "초 · 점수 " + Math.floor(outcome.score || 0) + "점";
    else if (gameId === "elk") head = "🦌 고라니 잡기 종료! 점수 " + Math.floor(outcome.score || 0) + "점";
    else head = "🐑 양 Run 종료! " + fmtDist(outcome.dist) + "m · " + fmtNum(outcome.score) + "점";
    lines.push('<div class="arc-final">' + head + "</div>");
    lines.push('<div class="arc-sep">──────────────</div>');
    lines.push("기본 보상: +" + s.base.coins + " 코인 / +" + s.base.xp + " XP");
    if (gameId === "poop" && !(Number(outcome.time) >= 10)) {
      lines.push("성과 보상: 없음 (생존 10초 미만은 기본 보상만 지급)");
    } else {
      var detail = "";
      if (gameId === "poop") detail = "5초당 +2코인/+5XP × " + s.perf.steps + " (" + fmt1(outcome.time) + "초)";
      else if (gameId === "elk") detail = "20점당 +1코인/+2XP × " + s.perf.steps + " (" + Math.max(0, Math.floor(outcome.score || 0)) + "점)";
      else detail = "100m당 +3코인/+8XP × " + s.perf.steps + " (" + fmtDist(outcome.dist) + "m)";
      lines.push("성과 보상: +" + s.perf.coins + " 코인 / +" + s.perf.xp + " XP (" + detail + ")");
    }
    if (s.items && s.items.coins > 0) {
      var itD = gameId === "poop" ? "게임 중 획득 코인·황금사과" : "게임 중 마시멜로·황금사과";
      lines.push("게임 중 아이템: +" + s.items.coins + " 코인 (" + itD + ")");
    }
    if (s.capReached) lines.push('<div class="arc-cap">(최대 보상 도달 — 판당 코인 상한 ' + s.cap + '코인 적용)</div>');
    var bLines = [];
    if (s.bonus.pb.hit) bLines.push("⭐ 개인 최고 기록(PB) 경신: +" + s.bonus.pb.coins + " 코인 / +" + s.bonus.pb.xp + " XP");
    if (s.bonus.takeover.hit) bLines.push("🚨 " + s.title + " 1위 탈환!: +" + s.bonus.takeover.coins + " 코인 / +" + s.bonus.takeover.xp + " XP");
    if (s.bonus.daily.hit) bLines.push("📅 일일 3판 미션 완료(3종 각 1판): +" + s.bonus.daily.coins + " 코인");
    if (bLines.length) lines.push('<span class="arc-bonus">보너스(상한선 별도): ' + bLines.join(" · ") + "</span>");
    else lines.push("보너스: 없음");
    var xpTxt = s.xp2x ? ("⭐ XP 2배 적용 (기본 " + s.totalXpBase + " XP → " + s.gainedXp + " XP)") : "";
    lines.push('<div class="arc-final">최종 획득: +' + s.totalCoins + " 코인 / +" + s.gainedXp + " XP" + (xpTxt ? " · " + xpTxt : "") + "</div>");
    if (s.isTakeover && s.message) lines.push("📣 채팅 자동 공유: " + s.message);
    else if (s.isPB) lines.push("🏆 내 최고 기록 갱신! (1위 기록보다 낮아 랭킹 1위 탈환은 아님)");
    box.innerHTML = lines.join("<br>");
  }

  function updateStageHud() {
    var t = "";
    if (activeGame === "poop" && poop) {
      t = "⏱ " + fmt1(poop.time) + "초 · Lv." + poop.level + " · 점수 " + poop.score + (poop.shield > 0 ? " · 🛡1" : "");
    } else if (activeGame === "elk" && elk) {
      t = "⏱ " + Math.max(0, elk.time).toFixed(1) + "초 · 점수 " + elk.score + " · 🔥 콤보 " + elk.combo;
    } else if (activeGame === "run" && run) {
      t = fmtDist(run.dist) + "m · " + fmtNum(run.score) + "점" + (run.magnetT > 0 ? " · 🧲" + Math.ceil(run.magnetT) : "") + (run.rocketT > 0 ? " · 🚀" + Math.ceil(run.rocketT) : "");
    }
    if (countdown.active) t = "READY " + (countdown.label || CD_LABELS[0]) + " · " + t; // v7.2 시작 카운트다운 표시
    text("arcade-stage-hud", t);
  }

  // =========================================================
  // ① 갈매기똥 피하기 (회피 / 생존형)
  // =========================================================
  var POOP = {
    groundY: 372, playerR: 26, moveSpeed: 340,
    baseFall: 150, warnTime: 0.5,
    coinCoins: 2, appleCoins: 5, coinScore: 5, appleScore: 15
  };
  var poop = null;
  function poopLevelAt(t) { return 1 + Math.floor(t / 10); }
  function poopFallMul(lv) { return 1 + 0.16 * (lv - 1); }
  function poopSpawnInterval(lv) { return Math.max(0.3, 0.95 * Math.pow(0.86, lv - 1)); }
  function poopMaxDrops(lv) { return Math.min(7, lv); } // Lv.1=1개 → Lv.N=N개 (10초마다 동시 낙하 증가)

  function newPoopState() {
    return {
      time: 0, level: 1, score: 0, pickupCoins: 0, shield: 0, shieldFlash: 0,
      px: W / 2, dir: 0, keyLeft: false, keyRight: false, touchDir: 0, touchId: null,
      drops: [], warns: [], spawnT: 0.8, invuln: 0, ended: false,
      stats: { dodged: 0, coins: 0, apples: 0, shields: 0, blocked: 0, hits: 0, fastWarns: 0, fastSpawned: 0 }
    };
  }
  function poopSpawn(type, x) {
    if (!poop) return null;
    var mul = poopFallMul(poop.level);
    var d = { type: type, x: x !== undefined ? x : 30 + rnd() * (W - 60), y: -34, w: 28, h: 30, vy: POOP.baseFall * mul, bonus: false, dead: false, passed: false };
    if (type === "poop") { d.w = 30; d.h = 30; d.vy = 150 * mul; }
    else if (type === "pinecone") { d.w = 26; d.h = 30; d.vy = 165 * mul; }
    else if (type === "fast") { d.w = 26; d.h = 30; d.vy = 360 * mul; }
    else if (type === "rock") { d.w = 76; d.h = 56; d.vy = 82 * mul; }
    else if (type === "log") { d.w = 108; d.h = 38; d.vy = 92 * mul; }
    else if (type === "coin") { d.w = 26; d.h = 26; d.vy = 132 * mul; d.bonus = true; }
    else if (type === "goldapple") { d.w = 30; d.h = 32; d.vy = 140 * mul; d.bonus = true; }
    else if (type === "shield") { d.w = 40; d.h = 32; d.vy = 120 * mul; d.bonus = true; }
    d.x = clamp(d.x, d.w / 2 + 4, W - d.w / 2 - 4);
    poop.drops.push(d);
    return d;
  }
  function poopWarn(x) {
    if (!poop) return null;
    var wx = (x !== undefined) ? x : 40 + rnd() * (W - 80);
    var w = { x: clamp(wx, 30, W - 30), t: POOP.warnTime, max: POOP.warnTime };
    poop.warns.push(w);
    poop.stats.fastWarns++;
    return w;
  }
  function poopSpawnRandom() {
    var r = rnd();
    if (r < 0.32) poopSpawn("poop");
    else if (r < 0.48) poopSpawn("pinecone");
    else if (r < 0.65) poopWarn();
    else if (r < 0.74) poopSpawn("rock");
    else if (r < 0.81) poopSpawn("log");
    else if (r < 0.92) poopSpawn("coin");
    else if (r < 0.97) poopSpawn("goldapple");
    else poopSpawn("shield");
  }
  function updatePoop(dt) {
    if (!poop || poop.ended) return;
    poop.time += dt;
    var lv = poopLevelAt(poop.time);
    if (lv !== poop.level) { poop.level = lv; }
    if (poop.invuln > 0) poop.invuln = Math.max(0, poop.invuln - dt);
    if (poop.shieldFlash > 0) poop.shieldFlash = Math.max(0, poop.shieldFlash - dt);
    // move
    var mv = 0;
    if (poop.keyLeft) mv -= 1;
    if (poop.keyRight) mv += 1;
    if (poop.touchDir) mv = poop.touchDir;
    poop.dir = mv;
    poop.px = clamp(poop.px + mv * POOP.moveSpeed * dt, POOP.playerR + 4, W - POOP.playerR - 4);
    // warnings → fast drops after 0.5s
    for (var w = poop.warns.length - 1; w >= 0; w--) {
      var wn = poop.warns[w];
      wn.t -= dt;
      if (wn.t <= 0) {
        poop.warns.splice(w, 1);
        poop.drops.push({ type: "fast", x: wn.x, y: -34, w: 26, h: 30, vy: 360 * poopFallMul(poop.level), bonus: false, dead: false, passed: false });
        poop.stats.fastSpawned++;
      }
    }
    // spawn (난이도: 10초마다 속도·동시 낙하 개수·간격 조절)
    poop.spawnT -= dt;
    if (poop.spawnT <= 0) {
      var obstacles = poop.warns.length;
      for (var k = 0; k < poop.drops.length; k++) if (!poop.drops[k].bonus) obstacles++;
      if (obstacles < poopMaxDrops(poop.level)) poopSpawnRandom();
      poop.spawnT = poopSpawnInterval(poop.level) * (0.78 + rnd() * 0.44);
    }
    // player hitbox
    var pL = poop.px - POOP.playerR + 4, pR = poop.px + POOP.playerR - 4;
    var pT = POOP.groundY - POOP.playerR * 2 + 6, pB = POOP.groundY;
    for (var i = poop.drops.length - 1; i >= 0; i--) {
      var d = poop.drops[i];
      d.y += d.vy * dt;
      var dL = d.x - d.w / 2, dR = d.x + d.w / 2, dT = d.y - d.h / 2, dB = d.y + d.h / 2;
      var hit = !d.dead && dR > pL && dL < pR && dB > pT && dT < pB;
      if (hit) {
        if (d.bonus) {
          d.dead = true;
          if (d.type === "coin") { poop.pickupCoins += POOP.coinCoins; poop.score += POOP.coinScore; poop.stats.coins++; sfx("item"); }
          else if (d.type === "goldapple") { poop.pickupCoins += POOP.appleCoins; poop.score += POOP.appleScore; poop.stats.apples++; sfx("item"); }
          else if (d.type === "shield") { poop.shield = 1; poop.stats.shields++; sfx("shield"); }
        } else if (poop.invuln <= 0) {
          if (poop.shield > 0) {
            poop.shield = 0; poop.shieldFlash = 0.45; poop.invuln = 0.5; d.dead = true;
            poop.stats.blocked++; sfx("shield");
          } else {
            d.dead = true; poop.stats.hits++;
            poop.ended = true;
            finishGame("poop", { time: r1(poop.time), pickupCoins: poop.pickupCoins, score: poop.score });
            return;
          }
        }
      }
      if (d.y > H + 60) {
        if (!d.bonus && !d.passed) { d.passed = true; poop.stats.dodged++; sfx("dodge"); }
        poop.drops.splice(i, 1);
      } else if (d.dead) {
        poop.drops.splice(i, 1);
      }
    }
  }

  function drawCloud(c, x, y, s, col) {
    circ(c, x, y, 22 * s, col); circ(c, x + 24 * s, y - 8 * s, 26 * s, col); circ(c, x + 52 * s, y, 20 * s, col); circ(c, x + 26 * s, y + 8 * s, 20 * s, col);
  }
  function drawPoopDrop(c, d, t) {
    var x = d.x, y = d.y;
    if (d.type === "poop" || d.type === "fast") {
      if (d.type === "fast") {
        circ(c, x, y, d.w * 0.62, "rgba(255,70,70,0.22)");
        line(c, x, y - 26, x, y - 50, "rgba(255,80,80,0.65)", 3);
      }
      circ(c, x, y + 3, d.w * 0.42, "#f8fafc", "#cbd5e1", 2);
      circ(c, x - d.w * 0.22, y - d.w * 0.18, d.w * 0.24, "#ffffff", "#cbd5e1", 1.5);
      circ(c, x + d.w * 0.22, y - d.w * 0.16, d.w * 0.22, "#ffffff", "#cbd5e1", 1.5);
      circ(c, x, y + d.w * 0.1, d.w * 0.18, "#e2e8f0");
    } else if (d.type === "pinecone") {
      circ(c, x, y, d.w * 0.48, "#8a5a32", "#5b3a1e", 2);
      line(c, x - d.w * 0.24, y, x + d.w * 0.24, y, "#5b3a1e", 1.5);
      line(c, x, y - d.h * 0.3, x, y + d.h * 0.3, "#5b3a1e", 1.5);
    } else if (d.type === "rock") {
      poly(c, [[x - d.w * 0.5, y + d.h * 0.42], [x - d.w * 0.42, y - d.h * 0.2], [x - d.w * 0.1, y - d.h * 0.5],
        [x + d.w * 0.28, y - d.h * 0.42], [x + d.w * 0.5, y + d.h * 0.05], [x + d.w * 0.38, y + d.h * 0.44]], "#9ca3af", "#6b7280", 2.5);
      line(c, x - d.w * 0.2, y - d.h * 0.16, x + d.w * 0.06, y + d.h * 0.06, "#6b7280", 2);
    } else if (d.type === "log") {
      rr(c, x - d.w / 2, y - d.h / 2, d.w, d.h, 12); c.fillStyle = "#9a6b3e"; c.fill(); c.strokeStyle = "#5b3a1e"; c.lineWidth = 2.5; c.stroke();
      circ(c, x - d.w / 2 + 6, y, d.h * 0.3, "#d4a373", "#5b3a1e", 2);
      circ(c, x + d.w / 2 - 6, y, d.h * 0.3, "#d4a373", "#5b3a1e", 2);
    } else if (d.type === "coin") {
      circ(c, x, y, d.w * 0.48, "#fde047", "#ca8a04", 2.5);
      circ(c, x, y, d.w * 0.28, "#facc15", "#ca8a04", 1.5);
    } else if (d.type === "goldapple") {
      circ(c, x, y + 1, d.w * 0.46, "#fbbf24", "#b45309", 2.5);
      circ(c, x - d.w * 0.14, y - d.w * 0.12, d.w * 0.12, "#fef9c3");
      line(c, x, y - d.w * 0.44, x + d.w * 0.12, y - d.w * 0.62, "#65a30d", 2.5);
      if (Math.floor(t * 6) % 2 === 0) line(c, x + d.w * 0.5, y - d.w * 0.3, x + d.w * 0.5, y - d.w * 0.5, "#fef08a", 2);
    } else if (d.type === "shield") {
      c.beginPath(); c.arc(x, y, d.w * 0.42, Math.PI, Math.PI * 2); c.closePath(); c.fillStyle = "#8a6a3f"; c.fill();
      rr(c, x - d.w * 0.58, y, d.w * 1.16, d.h * 0.24, 6); c.fillStyle = "#6f5330"; c.fill();
      rr(c, x - d.w * 0.42, y - d.h * 0.16, d.w * 0.84, d.h * 0.16, 4); c.fillStyle = "#f59e0b"; c.fill();
    }
  }
  function renderPoop() {
    if (!ctx || !poop) return;
    var c = ctx;
    // sky
    c.fillStyle = "#8ecdf5"; c.fillRect(0, 0, W, H);
    c.fillStyle = "#c9e9ff"; c.fillRect(0, H * 0.42, W, H * 0.58);
    // sun & clouds
    circ(c, W - 78, 68, 30, "#fff3b0");
    drawCloud(c, 70, 74, 1.0, "#ffffff");
    drawCloud(c, 320, 52, 0.7, "#ffffff");
    // hills + grass
    circ(c, 110, POOP.groundY + 70, 150, "#7cc47f");
    circ(c, 520, POOP.groundY + 80, 170, "#6fb673");
    c.fillStyle = "#5fae62"; c.fillRect(0, POOP.groundY, W, H - POOP.groundY);
    c.fillStyle = "#4e9a52"; c.fillRect(0, POOP.groundY, W, 6);
    // small tent & trees
    poly(c, [[60, POOP.groundY], [100, POOP.groundY - 54], [140, POOP.groundY]], "#f97316", "#9a3412", 2.5);
    poly(c, [[92, POOP.groundY], [100, POOP.groundY - 22], [108, POOP.groundY]], "#7c2d12");
    circ(c, 560, POOP.groundY - 40, 26, "#2f7d4f"); circ(c, 560, POOP.groundY - 62, 18, "#3f9d63");
    rr(c, 556, POOP.groundY - 18, 8, 18, 2); c.fillStyle = "#6b4423"; c.fill();

    // fast-drop warning zone: red "!" + warning line (0.5s before fall)
    for (var w = 0; w < poop.warns.length; w++) {
      var wn = poop.warns[w];
      var blink = Math.floor(wn.t * 16) % 2 === 0;
      c.fillStyle = blink ? "rgba(255,60,60,0.85)" : "rgba(255,120,120,0.55)";
      c.fillRect(wn.x - 16, 6, 32, 40);
      c.font = "bold 30px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = "#ffffff";
      c.fillText("!", wn.x, 27);
      c.strokeStyle = "rgba(255,60,60,0.85)"; c.lineWidth = 3;
      c.beginPath(); c.moveTo(wn.x, 48); c.lineTo(wn.x, 86); c.stroke();
    }
    // drops
    for (var i = 0; i < poop.drops.length; i++) drawPoopDrop(c, poop.drops[i], poop.time);
    // player sheep (커스텀 외형)
    var look = lookOf();
    noteSheepDrawn("poop", look);
    drawSheep(c, poop.px, POOP.groundY - POOP.playerR, POOP.playerR, look, {
      t: poop.time, facing: poop.dir < 0 ? -1 : 1, shield: poop.shield > 0, alpha: poop.invuln > 0 && Math.floor(poop.invuln * 20) % 2 === 0 ? 0.45 : 1
    });
    if (poop.shieldFlash > 0) circ(c, poop.px, POOP.groundY - POOP.playerR, POOP.playerR * 1.5, "rgba(125,211,252,0.35)");
    // HUD
    c.font = "bold 20px sans-serif"; c.textAlign = "left"; c.textBaseline = "top";
    c.fillStyle = "rgba(15,23,42,0.72)"; rr(c, 12, 10, 250, 34, 10); c.fill();
    c.fillStyle = "#fff3b0";
    c.fillText("⏱ " + fmt1(poop.time) + "초  Lv." + poop.level + "  점수 " + poop.score, 22, 17);
    if (poop.shield > 0) { c.fillStyle = "#7dd3fc"; c.fillText("🛡 방패 1", W - 120, 17); }
    if (poop.shieldFlash > 0) { c.fillStyle = "#7dd3fc"; c.font = "bold 26px sans-serif"; c.textAlign = "center"; c.fillText("방패로 막았다!", W / 2, 90); }
  }

  // =========================================================
  // ② 고라니 잡기 (3×3 · 20초 · 순발력)
  // =========================================================
  var ELK = {
    timeLimit: 20,
    bx: 57, by: 58, cw: 170, ch: 106, gap: 8,
    cells: [
      { name: "텐트 입구", emoji: "⛺" }, { name: "장작더미", emoji: "🪵" }, { name: "덤불", emoji: "🌿" },
      { name: "통나무", emoji: "🪓" }, { name: "화롯불", emoji: "🔥" }, { name: "랜턴", emoji: "🏮" },
      { name: "바위", emoji: "🪨" }, { name: "배낭", emoji: "🎒" }, { name: "나무 그루터기", emoji: "🌲" }
    ]
  };
  var elk = null;
  function elkCellRect(i) {
    var col = i % 3, row = Math.floor(i / 3);
    return { x: ELK.bx + col * (ELK.cw + ELK.gap), y: ELK.by + row * (ELK.ch + ELK.gap), w: ELK.cw, h: ELK.ch };
  }
  function elkCellCenter(i) { var r = elkCellRect(i); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; }
  function elkCellAt(x, y) {
    for (var i = 0; i < 9; i++) { var r = elkCellRect(i); if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i; }
    return -1;
  }
  function newElkState() {
    return {
      time: ELK.timeLimit, score: 0, combo: 0, maxCombo: 0, active: [], spawnT: 0.4,
      hits: 0, golden: 0, traps: 0, escapes: 0, hammerT: 0, hammerCell: -1, popups: [], ended: false
    };
  }
  function elkSpawn(cell, type) {
    if (!elk) return null;
    cell = clamp(Math.floor(Number(cell) || 0), 0, 8);
    elk.active = elk.active.filter(function (a) { return a.cell !== cell; });
    var dur = type === "golden" ? 0.55 : (type === "trap" ? 0.95 : 1.1);
    var a = { cell: cell, type: type === "golden" ? "golden" : (type === "trap" ? "trap" : "elk"), t: dur, dur: dur };
    elk.active.push(a);
    return a;
  }
  function updateElk(dt) {
    if (!elk || elk.ended) return;
    elk.time = Math.max(0, elk.time - dt);
    if (elk.hammerT > 0) elk.hammerT = Math.max(0, elk.hammerT - dt);
    for (var i = elk.popups.length - 1; i >= 0; i--) { elk.popups[i].t -= dt; if (elk.popups[i].t <= 0) elk.popups.splice(i, 1); }
    for (var k = elk.active.length - 1; k >= 0; k--) {
      elk.active[k].t -= dt;
      if (elk.active[k].t <= 0) { elk.active.splice(k, 1); elk.escapes++; }
    }
    elk.spawnT -= dt;
    if (elk.spawnT <= 0) {
      if (elk.active.length < 2) {
        var r = rnd();
        var type = r < 0.16 ? "golden" : (r < 0.34 ? "trap" : "elk");
        var free = [];
        for (var c = 0; c < 9; c++) { var used = false; for (var j = 0; j < elk.active.length; j++) if (elk.active[j].cell === c) used = true; if (!used) free.push(c); }
        if (free.length) elkSpawn(pick(free), type);
      }
      var prog = 1 - elk.time / ELK.timeLimit;
      elk.spawnT = (0.62 - 0.24 * prog) * (0.8 + rnd() * 0.4);
    }
    if (elk.time <= 0 && !elk.ended) {
      elk.ended = true;
      finishGame("elk", { score: elk.score });
    }
  }
  function elkHitAt(x, y) {
    if (!elk || phase !== "playing" || countdown.active || activeGame !== "elk") return null;
    var cell = elkCellAt(x, y);
    if (cell < 0) return null;
    var idx = -1;
    for (var i = 0; i < elk.active.length; i++) if (elk.active[i].cell === cell) { idx = i; break; }
    var cen = elkCellCenter(cell);
    elk.hammerT = 0.25; elk.hammerCell = cell;
    if (idx < 0) { sfx("click"); elk.popups.push({ cell: cell, text: "허공!", color: "#cbd5e1", t: 0.45 }); return "miss"; }
    var a = elk.active[idx];
    elk.active.splice(idx, 1);
    if (a.type === "elk") {
      elk.score += 10; elk.combo += 1; elk.hits++; sfx("hammer");
      elk.popups.push({ cell: cell, text: "+10", color: "#86efac", t: 0.5 });
    } else if (a.type === "golden") {
      elk.score += 30; elk.combo += 1; elk.golden++; sfx("hammer"); sfx("coin");
      elk.popups.push({ cell: cell, text: "+30 황금!", color: "#ffe066", t: 0.6 });
    } else {
      elk.score -= 20; elk.combo = 0; elk.traps++; sfx("penalty");
      elk.popups.push({ cell: cell, text: "-20 앗! 우리 양!", color: "#fda4af", t: 0.7 });
    }
    if (elk.combo > elk.maxCombo) elk.maxCombo = elk.combo;
    return a.type;
  }
  function drawElkCritter(c, x, y, s, golden, t) {
    var body = golden ? "#fbbf24" : "#8b5e34";
    var dark = golden ? "#b45309" : "#5b3a1e";
    // body
    circ(c, x - s * 0.15, y + s * 0.18, s * 0.46, body, dark, 2.5);
    // legs
    rr(c, x - s * 0.44, y + s * 0.42, s * 0.15, s * 0.38, 5); c.fillStyle = dark; c.fill();
    rr(c, x + s * 0.04, y + s * 0.42, s * 0.15, s * 0.38, 5); c.fill();
    // neck + head
    line(c, x + s * 0.14, y + s * 0.02, x + s * 0.34, y - s * 0.3, body, s * 0.24);
    circ(c, x + s * 0.38, y - s * 0.36, s * 0.26, body, dark, 2.5);
    poly(c, [[x + s * 0.56, y - s * 0.32], [x + s * 0.8, y - s * 0.24], [x + s * 0.56, y - s * 0.16]], dark);
    circ(c, x + s * 0.42, y - s * 0.42, s * 0.06, "#1f2937");
    // antlers
    line(c, x + s * 0.3, y - s * 0.6, x + s * 0.18, y - s * 0.98, dark, 4);
    line(c, x + s * 0.44, y - s * 0.6, x + s * 0.58, y - s * 0.98, dark, 4);
    line(c, x + s * 0.24, y - s * 0.8, x + s * 0.08, y - s * 0.84, dark, 3);
    line(c, x + s * 0.5, y - s * 0.8, x + s * 0.68, y - s * 0.84, dark, 3);
    if (golden) {
      var tw = 0.5 + 0.5 * Math.sin(t * 12);
      circ(c, x - s * 0.6, y - s * 0.2, s * 0.12 * tw + 2, "#fef9c3");
      circ(c, x + s * 0.05, y - s * 0.62, s * 0.1 * tw + 2, "#fef9c3");
    }
  }
  function renderElk() {
    if (!ctx || !elk) return;
    var c = ctx;
    c.fillStyle = "#1f2d1c"; c.fillRect(0, 0, W, H);
    c.fillStyle = "#2f4527"; c.fillRect(0, 0, W, 46);
    c.font = "bold 19px sans-serif"; c.textAlign = "left"; c.textBaseline = "middle";
    c.fillStyle = "#ffe066";
    c.fillText("🦌 고라니 잡기  ⏱ " + elk.time.toFixed(1) + "초  점수 " + elk.score + "  🔥 콤보 " + elk.combo, 16, 24);
    // 3×3 board
    for (var i = 0; i < 9; i++) {
      var r = elkCellRect(i), cell = ELK.cells[i];
      rr(c, r.x, r.y, r.w, r.h, 14); c.fillStyle = "#3b5a30"; c.fill(); c.strokeStyle = "#5f8447"; c.lineWidth = 3; c.stroke();
      rr(c, r.x + 6, r.y + 6, r.w - 12, r.h - 12, 10); c.fillStyle = "#2f4a27"; c.fill();
      // hole
      rr(c, r.x + r.w / 2 - 46, r.y + r.h - 46, 92, 30, 15); c.fillStyle = "#14210f"; c.fill();
      c.font = "26px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(cell.emoji, r.x + 28, r.y + 30);
      c.font = "bold 12px sans-serif"; c.fillStyle = "rgba(255,244,224,0.75)";
      c.fillText(cell.name, r.x + r.w - 52, r.y + 22);
    }
    var look = lookOf();
    var t = ELK.timeLimit - elk.time;
    for (var k = 0; k < elk.active.length; k++) {
      var a = elk.active[k];
      var cen = elkCellCenter(a.cell);
      var prog = 1 - a.t / a.dur; // 0→1
      var rise = Math.min(1, prog * 4) * Math.min(1, a.t / 0.18);
      var oy = (1 - rise) * 46;
      if (a.type === "trap") {
        noteSheepDrawn("elk", look); // 우리 양 친구 함정 — 유저 외형 그대로!
        drawSheep(c, cen.x + 4, cen.y + 22 + oy, 34, look, { t: t, facing: -1, sad: true, noBob: true });
        c.font = "bold 13px sans-serif"; c.textAlign = "center"; c.fillStyle = "#fecdd3";
        c.fillText("우리 양 친구! -20", cen.x, cen.y - 34);
      } else {
        drawElkCritter(c, cen.x + 6, cen.y + 18 + oy, 48, a.type === "golden", t);
        if (a.type === "golden") { c.font = "bold 13px sans-serif"; c.textAlign = "center"; c.fillStyle = "#ffe066"; c.fillText("황금 +30!", cen.x, cen.y - 34); }
      }
    }
    // hammer effect
    if (elk.hammerT > 0 && elk.hammerCell >= 0) {
      var hr = elkCellRect(elk.hammerCell);
      var hp = 1 - elk.hammerT / 0.25;
      var hx = hr.x + hr.w / 2 + (hp - 0.4) * 26, hy = hr.y + hr.h / 2 - 18 - Math.sin(hp * Math.PI) * 18;
      c.font = "50px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("🔨", hx, hy);
      circ(c, hr.x + hr.w / 2, hr.y + hr.h / 2 + 10, 20 + hp * 34, null, "rgba(255,220,120," + (1 - hp).toFixed(2) + ")", 4);
    }
    // popups
    for (var p = 0; p < elk.popups.length; p++) {
      var pu = elk.popups[p], pc = elkCellCenter(pu.cell);
      c.font = "bold 22px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = pu.color; c.fillText(pu.text, pc.x, pc.y - 6 - (0.5 - pu.t) * 30);
    }
    // combo gauge
    if (elk.combo > 0) {
      c.font = "bold 14px sans-serif"; c.textAlign = "left"; c.fillStyle = "#ffe066";
      c.fillText("🔥 " + elk.combo + "콤보!", 18, H - 16);
    }
  }

  // =========================================================
  // ③ 양 Run (횡스크롤 러닝 · 2단 점프/슬라이드 · 자석/거대화 로켓)
  // =========================================================
  var RUN = {
    groundY: 338, pxPerMeter: 10, baseSpeed: 260, gravity: 2000, jumpV: 660, jump2V: 600,
    playerX: 112, standH: 62, slideH: 30, standW: 36, slideW: 44
  };
  var LOW_TYPES = ["campfire", "woodpile", "icebox"];
  var AIR_TYPES = ["gull", "clothesline", "ropeline"];
  var LOW_DEF = { campfire: { w: 46, h: 40 }, woodpile: { w: 54, h: 34 }, icebox: { w: 44, h: 42 } };
  var AIR_DEF = { gull: { w: 44, h: 26 }, clothesline: { w: 124, h: 14 }, ropeline: { w: 92, h: 14 } };
  var run = null;
  function newRunState() {
    return {
      time: 0, worldX: 0, dist: 0, score: 0, itemCoins: 0,
      y: 0, vy: 0, jumps: 0, grounded: true,
      sliding: false, slideT: 0, slideHold: false, slideKey: false, slidePtrId: null,
      obstacles: [], items: [], nextSpawnX: 780,
      magnetT: 0, rocketT: 0, zone: "day", speedMul: 1, ended: false,
      stats: { marsh: 0, apple: 0, magnet: 0, rocket: 0, smashed: 0, jumps: 0 }
    };
  }
  function runAddObstacle(o) {
    o = o || {};
    var def;
    if (o.type === "pit") def = { w: o.w || 110, h: 0 };
    else if (LOW_DEF[o.type]) def = LOW_DEF[o.type];
    else if (AIR_DEF[o.type]) def = AIR_DEF[o.type];
    else return null;
    var x = (o.x !== undefined) ? o.x : (run.worldX + W + 60);
    var ob = { type: o.type, x: x, w: o.w || def.w, h: def.h };
    if (LOW_DEF[o.type]) { ob.band = "low"; }
    else if (AIR_DEF[o.type]) { ob.band = "air"; }
    else { ob.band = "pit"; }
    run.obstacles.push(ob);
    return ob;
  }
  function runAddItem(type, opts) {
    opts = opts || {};
    var x = (opts.x !== undefined) ? opts.x : (run.worldX + W + 60);
    var it = { type: type, x: x, y: (opts.y !== undefined) ? opts.y : 34, taken: false, w: type === "goldapple" ? 28 : 24, h: type === "goldapple" ? 30 : 24 };
    run.items.push(it);
    return it;
  }
  function runAddArcItems(x0, span, type, n, peak) {
    for (var i = 0; i < n; i++) {
      var f = n > 1 ? i / (n - 1) : 0.5;
      var x = x0 + span * f;
      var y = 30 + Math.sin(f * Math.PI) * (peak || 70);
      runAddItem(type, { x: x, y: y });
    }
  }
  function runAddLine(x0, type, n, gap, y) {
    for (var i = 0; i < n; i++) runAddItem(type, { x: x0 + i * (gap || 40), y: (y === undefined ? 34 : y) });
  }
  function spawnRunPattern(atX) {
    var r = rnd();
    var spacing = 260;
    if (r < 0.22) {
      runAddObstacle({ type: pick(LOW_TYPES), x: atX });
      if (rnd() < 0.55) runAddArcItems(atX - 10, 84, "marshmallow", 3, 76);
      spacing = 250 + rnd() * 150;
    } else if (r < 0.40) {
      runAddObstacle({ type: pick(AIR_TYPES), x: atX + 20 });
      if (rnd() < 0.5) runAddLine(atX, "marshmallow", 3, 36, 10);
      spacing = 250 + rnd() * 150;
    } else if (r < 0.58) {
      var pw = rnd() < 0.5 ? 100 : 145;
      runAddObstacle({ type: "pit", x: atX, w: pw });
      runAddArcItems(atX + 12, pw - 24, "marshmallow", 4, 86);
      spacing = pw + 230 + rnd() * 140;
    } else if (r < 0.72) {
      runAddObstacle({ type: pick(LOW_TYPES), x: atX });
      runAddObstacle({ type: pick(LOW_TYPES), x: atX + 175 });
      spacing = 430 + rnd() * 120;
    } else if (r < 0.84) {
      runAddLine(atX, "marshmallow", 5, 40, 30);
      if (rnd() < 0.4) runAddItem("goldapple", { x: atX + 150, y: 64 });
      spacing = 230 + rnd() * 120;
    } else if (r < 0.93) {
      runAddObstacle({ type: "pit", x: atX, w: 110 });
      runAddObstacle({ type: pick(LOW_TYPES), x: atX + 160 });
      spacing = 430 + rnd() * 100;
    } else {
      runAddItem(rnd() < 0.5 ? "magnet" : "rocket", { x: atX + 40, y: 42 });
      spacing = 220 + rnd() * 120;
    }
    run.nextSpawnX = atX + spacing;
  }
  function runSpawnAhead() {
    var aheadEnd = run.worldX + W + 280;
    var guard = 0;
    while (run.nextSpawnX < aheadEnd && guard < 8) { guard++; spawnRunPattern(run.nextSpawnX); }
  }
  function runOverPit(worldLeft, worldRight) {
    for (var i = 0; i < run.obstacles.length; i++) {
      var o = run.obstacles[i];
      if (o.band !== "pit" || o.dead) continue;
      if (worldRight > o.x + 6 && worldLeft < o.x + o.w - 6) return true;
    }
    return false;
  }
  function runJump() {
    if (!run || activeGame !== "run" || phase !== "playing" || countdown.active) return false;
    if (run.grounded) {
      run.vy = RUN.jumpV; run.grounded = false; run.jumps = 1; run.slideT = 0; run.sliding = false;
      run.stats.jumps++; sfx("jump"); return true;
    }
    if (run.jumps < 2) {
      run.vy = RUN.jump2V; run.jumps = 2; run.stats.jumps++; sfx("jump"); return true;
    }
    return false;
  }
  function runStartSlide(src) {
    if (!run || activeGame !== "run" || phase !== "playing" || countdown.active) return false;
    if (src === "key") run.slideKey = true;
    else if (src === "ptr") { if (run.slidePtrId === null || run.slidePtrId === undefined) run.slidePtrId = "touch"; }
    run.slideHold = true;
    if (run.grounded) {
      if (!run.sliding) sfx("slide");
      run.slideT = Math.max(run.slideT || 0, 0.55);
      run.sliding = true;
      return true;
    }
    return false;
  }
  function runSlideRelease(src) {
    if (!run) return;
    if (src === "key") run.slideKey = false;
    else if (src === "ptr") run.slidePtrId = null;
    run.slideHold = (run.slideKey || run.slidePtrId !== null);
  }
  function updateRun(dt) {
    if (!run || run.ended) return;
    run.time += dt;
    var lvl = Math.floor(run.time / 10); // 10초마다 이동 속도 점진적 상승
    run.speedMul = 1 + 0.12 * lvl;
    var speed = RUN.baseSpeed * run.speedMul;
    run.worldX += speed * dt;
    run.dist = run.worldX / RUN.pxPerMeter;
    run.zone = run.dist < 500 ? "day" : (run.dist < 1000 ? "sunset" : "night");
    if (run.magnetT > 0) run.magnetT = Math.max(0, run.magnetT - dt);
    if (run.rocketT > 0) run.rocketT = Math.max(0, run.rocketT - dt);
    // slide timer
    if (!run.slideHold && run.slideT > 0.16) run.slideT = 0.16; // 짧게 탭해도 최소 슬라이드 유지
    if (run.grounded) {
      if (run.slideT > 0) run.slideT = Math.max(0, run.slideT - dt);
      run.sliding = run.slideT > 0 || run.slideHold;
    } else {
      run.sliding = false;
      if (run.slideT > 0) run.slideT = Math.max(0, run.slideT - dt);
    }
    // vertical physics
    var pWorldLeft = run.worldX + RUN.playerX - RUN.standW / 2;
    var pWorldRight = run.worldX + RUN.playerX + RUN.standW / 2;
    if (!run.grounded) {
      run.vy -= RUN.gravity * dt;
      run.y += run.vy * dt;
      if (run.y <= 0) {
        if (runOverPit(pWorldLeft, pWorldRight)) { run.y = 0; run.ended = true; finishGame("run", { dist: r1(run.dist), score: run.score, itemCoins: run.itemCoins }); return; }
        run.y = 0; run.vy = 0; run.grounded = true; run.jumps = 0;
      }
    } else {
      if (runOverPit(pWorldLeft, pWorldRight)) {
        run.ended = true;
        finishGame("run", { dist: r1(run.dist), score: run.score, itemCoins: run.itemCoins });
        return;
      }
    }
    runSpawnAhead();
    // player hitbox in screen coords
    var pH = run.sliding ? RUN.slideH : RUN.standH;
    var pW = run.sliding ? RUN.slideW : RUN.standW;
    var pBottom = RUN.groundY - run.y;
    var pTop = pBottom - pH;
    var pLeft = RUN.playerX - pW / 2, pRight = RUN.playerX + pW / 2;
    // obstacles
    for (var i = run.obstacles.length - 1; i >= 0; i--) {
      var o = run.obstacles[i];
      var sx = o.x - run.worldX;
      if (sx + o.w < -80) { run.obstacles.splice(i, 1); continue; }
      if (o.band === "pit") continue;
      var oTop, oBot = RUN.groundY - (o.band === "air" ? 56 : 0);
      oTop = oBot - o.h;
      var oL = sx, oR = sx + o.w;
      if (oR > pLeft && oL < pRight && oBot > pTop && oTop < pBottom) {
        if (run.rocketT > 0) { // 거대화 / 로켓 질주: 무적 + 장애물 파괴
          o.dead = true; run.score += 20; run.stats.smashed++; sfx("hammer");
        } else {
          run.ended = true;
          finishGame("run", { dist: r1(run.dist), score: run.score, itemCoins: run.itemCoins });
          return;
        }
      }
      if (o.dead) run.obstacles.splice(i, 1);
    }
    // items
    var pCx = RUN.playerX, pCy = pBottom - pH / 2;
    for (var k = run.items.length - 1; k >= 0; k--) {
      var it = run.items[k];
      var ix = it.x - run.worldX;
      if (ix < -60) { run.items.splice(k, 1); continue; }
      var iy = RUN.groundY - it.y;
      var collect = false;
      // 자석(5초): 주변 수집품 흡수 (반경 170px)
      if (run.magnetT > 0 && (it.type === "marshmallow" || it.type === "goldapple" || it.type === "magnet" || it.type === "rocket")) {
        var dxm = ix - pCx, dym = iy - pCy;
        if (Math.hypot(dxm, dym) < 170) { collect = true; it.x = run.worldX + pCx; it.y = RUN.groundY - pCy; }
      }
      if (!collect && ix + it.w / 2 > pLeft - 6 && ix - it.w / 2 < pRight + 6 && iy + it.h / 2 > pTop - 4 && iy - it.h / 2 < pBottom + 4) collect = true;
      if (run.rocketT > 0 && !collect) {
        // 거대화 중에는 몸이 커져 더 넓게 흡수
        if (Math.abs(ix - pCx) < 70 && Math.abs(iy - pCy) < 70) collect = true;
      }
      if (!collect) continue;
      run.items.splice(k, 1);
      if (it.type === "marshmallow") { run.score += 10; run.itemCoins += 1; run.stats.marsh++; sfx("item"); }
      else if (it.type === "goldapple") { run.score += 30; run.itemCoins += 3; run.stats.apple++; sfx("item"); }
      else if (it.type === "magnet") { run.magnetT = 5; run.stats.magnet++; sfx("powerup"); }
      else if (it.type === "rocket") { run.rocketT = 5; run.stats.rocket++; sfx("powerup"); }
    }
  }
  function drawRunBackground(c, zone, t) {
    if (zone === "day") {
      c.fillStyle = "#8ed0f7"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#d3efff"; c.fillRect(0, H * 0.45, W, H * 0.55);
      circ(c, W - 86, 62, 30, "#fff3b0");
      drawCloud(c, 90, 70, 0.9, "#ffffff");
      drawCloud(c, 360, 48, 0.65, "#ffffff");
      circ(c, 160, RUN.groundY + 78, 150, "#7cc47f");
      circ(c, 540, RUN.groundY + 92, 180, "#6fb673");
    } else if (zone === "sunset") {
      c.fillStyle = "#f08a5d"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#f9b26b"; c.fillRect(0, H * 0.34, W, H * 0.3);
      c.fillStyle = "#a44a5e"; c.fillRect(0, H * 0.58, W, H * 0.42);
      circ(c, W - 120, 150, 46, "#ffe08a");
      circ(c, W - 120, 150, 64, "rgba(255,224,138,0.3)");
      poly(c, [[0, RUN.groundY], [140, RUN.groundY - 120], [300, RUN.groundY - 60], [450, RUN.groundY - 150], [640, RUN.groundY - 70], [640, RUN.groundY]], "#8c3f5c");
      poly(c, [[0, RUN.groundY], [200, RUN.groundY - 60], [420, RUN.groundY - 90], [640, RUN.groundY - 40], [640, RUN.groundY]], "#6e2f4c");
    } else {
      c.fillStyle = "#0b1430"; c.fillRect(0, 0, W, H);
      c.fillStyle = "#13204a"; c.fillRect(0, H * 0.5, W, H * 0.5);
      for (var i = 0; i < 46; i++) {
        var sx = (i * 137.5 + 23) % W, sy = (i * 71.3) % (RUN.groundY - 60);
        circ(c, sx, sy + 6, (i % 5 === 0 ? 2.2 : 1.3), i % 7 === 0 ? "#fef9c3" : "#e0e7ff");
      }
      circ(c, W - 100, 70, 30, "#f5f3c4");
      circ(c, W - 112, 62, 26, "#0b1430");
      // starry forest silhouettes
      for (var k = 0; k < 7; k++) {
        var tx = 60 + k * 96, th = 90 + (k % 3) * 28;
        poly(c, [[tx - 34, RUN.groundY], [tx, RUN.groundY - th], [tx + 34, RUN.groundY]], "#0f2b22");
        rr(c, tx - 4, RUN.groundY - 18, 8, 18, 2); c.fillStyle = "#0a1f19"; c.fill();
      }
      c.fillStyle = "#163126"; c.fillRect(0, RUN.groundY, W, H - RUN.groundY);
    }
  }
  function drawRunObstacle(c, o, sx, zone) {
    var groundY = RUN.groundY;
    if (o.band === "pit") {
      rr(c, sx, groundY - 6, o.w, 70, 8); c.fillStyle = zone === "night" ? "#050914" : (zone === "sunset" ? "#3a1a2c" : "#3b2a1a"); c.fill();
      c.fillStyle = zone === "night" ? "#163126" : (zone === "sunset" ? "#8c3f5c" : "#5fae62");
      c.fillRect(sx - 4, groundY - 2, 8, 8); c.fillRect(sx + o.w - 4, groundY - 2, 8, 8);
      c.font = "bold 12px sans-serif"; c.textAlign = "center"; c.textBaseline = "top"; c.fillStyle = "#fda4af";
      c.fillText("⚡ 2단 점프!", sx + o.w / 2, groundY + 12);
      return;
    }
    if (o.type === "campfire") {
      poly(c, [[sx + 4, groundY], [sx + o.w / 2, groundY - o.h - 16], [sx + o.w - 4, groundY]], "#f97316");
      poly(c, [[sx + 12, groundY], [sx + o.w / 2, groundY - o.h + 2], [sx + o.w - 12, groundY]], "#fde047");
      rr(c, sx, groundY - 10, o.w, 10, 4); c.fillStyle = "#7c2d12"; c.fill();
    } else if (o.type === "woodpile") {
      rr(c, sx, groundY - o.h, o.w, o.h, 8); c.fillStyle = "#9a6b3e"; c.fill(); c.strokeStyle = "#5b3a1e"; c.lineWidth = 2; c.stroke();
      line(c, sx + 6, groundY - o.h / 2, sx + o.w - 6, groundY - o.h / 2, "#5b3a1e", 2);
      circ(c, sx + 10, groundY - o.h + 10, 6, "#d4a373"); circ(c, sx + o.w - 10, groundY - o.h + 10, 6, "#d4a373");
    } else if (o.type === "icebox") {
      rr(c, sx, groundY - o.h, o.w, o.h, 8); c.fillStyle = "#38bdf8"; c.fill(); c.strokeStyle = "#0369a1"; c.lineWidth = 2.5; c.stroke();
      rr(c, sx + 4, groundY - o.h + 14, o.w - 8, 8, 3); c.fillStyle = "#e0f2fe"; c.fill();
      rr(c, sx + o.w / 2 - 3, groundY - o.h + 10, 6, 16, 2); c.fillStyle = "#0369a1"; c.fill();
    } else if (o.type === "gull") {
      var gy = groundY - 56 - o.h, flap = Math.sin(Date.now() / 90) * 6;
      poly(c, [[sx, gy + 14], [sx + o.w / 2, gy + 4 + flap], [sx + o.w, gy + 14], [sx + o.w / 2, gy + 20]], "#f8fafc", "#64748b", 2);
      circ(c, sx + o.w / 2, gy + 14, 8, "#ffffff", "#64748b", 1.5);
      poly(c, [[sx + o.w / 2 + 7, gy + 14], [sx + o.w / 2 + 18, gy + 17], [sx + o.w / 2 + 7, gy + 19]], "#f59e0b");
      circ(c, sx + o.w / 2 + 3, gy + 12, 1.6, "#1f2937");
    } else if (o.type === "clothesline" || o.type === "ropeline") {
      var ly = groundY - 56 - o.h;
      // poles + line
      line(c, sx + 4, groundY, sx + 4, ly, "#5b3a1e", 4);
      line(c, sx + o.w - 4, groundY, sx + o.w - 4, ly, "#5b3a1e", 4);
      line(c, sx + 4, ly + 6, sx + o.w - 4, ly + 6, o.type === "clothesline" ? "#f472b6" : "#fbbf24", 3);
      if (o.type === "clothesline") {
        rr(c, sx + 20, ly + 8 + 2, 22, 24, 4); c.fillStyle = "#93c5fd"; c.fill();
        rr(c, sx + 56, ly + 8 + 2, 18, 18, 4); c.fillStyle = "#fca5a5"; c.fill();
        rr(c, sx + 86, ly + 8 + 2, 20, 22, 4); c.fillStyle = "#86efac"; c.fill();
      } else {
        for (var q = 0; q < 4; q++) line(c, sx + 18 + q * 22, ly + 6, sx + 26 + q * 22, ly + o.h + 4, "#fbbf24", 2);
      }
    }
  }
  function drawRunItem(c, it, ix, t) {
    var y = RUN.groundY - it.y;
    if (it.type === "marshmallow") {
      rr(c, ix - 11, y - 9, 22, 18, 8); c.fillStyle = "#fff7fb"; c.fill(); c.strokeStyle = "#f9a8d4"; c.lineWidth = 2; c.stroke();
      rr(c, ix - 8, y - 4, 16, 8, 4); c.fillStyle = "#ffe4f0"; c.fill();
    } else if (it.type === "goldapple") {
      circ(c, ix, y, 14, "#fbbf24", "#b45309", 2.5);
      circ(c, ix - 4, y - 4, 4, "#fef9c3");
      line(c, ix, y - 12, ix + 4, y - 18, "#65a30d", 2.5);
    } else if (it.type === "magnet") {
      c.font = "24px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("🧲", ix, y);
    } else if (it.type === "rocket") {
      c.font = "26px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("🚀", ix, y);
    }
  }
  function renderRun() {
    if (!ctx || !run) return;
    var c = ctx, groundY = RUN.groundY, t = run.time;
    drawRunBackground(c, run.zone, t);
    // ground
    var groundCol = run.zone === "night" ? "#1f4a35" : (run.zone === "sunset" ? "#a45444" : "#5fae62");
    c.fillStyle = groundCol;
    // draw ground segments excluding pits
    var segs = [[-20, W + 20]];
    for (var i = 0; i < run.obstacles.length; i++) {
      var o = run.obstacles[i];
      if (o.band !== "pit") continue;
      var sx = o.x - run.worldX;
      var next = [];
      for (var s = 0; s < segs.length; s++) {
        var a = segs[s][0], b = segs[s][1];
        if (sx + o.w <= a || sx >= b) { next.push([a, b]); continue; }
        if (sx > a) next.push([a, sx]);
        if (sx + o.w < b) next.push([sx + o.w, b]);
      }
      segs = next;
    }
    for (var g = 0; g < segs.length; g++) c.fillRect(segs[g][0], groundY, segs[g][1] - segs[g][0], H - groundY);
    // scrolling decor ticks on ground
    c.fillStyle = run.zone === "night" ? "#2f6a4c" : (run.zone === "sunset" ? "#c26a54" : "#4e9a52");
    for (var k = 0; k < 14; k++) {
      var tx = ((k * 70 - (run.worldX * 0.9) % 70) + W + 70) % (W + 70) - 35;
      c.fillRect(tx, groundY + 12, 22, 4);
    }
    // obstacles & items
    for (var j = 0; j < run.obstacles.length; j++) {
      var ob = run.obstacles[j];
      var ox = ob.x - run.worldX;
      if (ox > W + 80 || ox + ob.w < -80) continue;
      drawRunObstacle(c, ob, ox, run.zone);
    }
    for (var m = 0; m < run.items.length; m++) {
      var it = run.items[m];
      var ix = it.x - run.worldX;
      if (ix < -50 || ix > W + 50) continue;
      drawRunItem(c, it, ix, t);
    }
    // player sheep
    var look = lookOf();
    noteSheepDrawn("run", look);
    var sheepY = groundY - run.y - (run.sliding ? 16 : 30);
    var big = run.rocketT > 0 ? 1.35 : 1;
    // magnet aura
    if (run.magnetT > 0) circ(c, RUN.playerX, sheepY, 150, null, "rgba(96,165,250,0.4)", 3);
    if (run.rocketT > 0) {
      // flame trail
      poly(c, [[RUN.playerX - 30 * big, sheepY - 4], [RUN.playerX - 66 - rnd() * 14, sheepY + 6], [RUN.playerX - 30 * big, sheepY + 16]], "#fb923c");
      poly(c, [[RUN.playerX - 30 * big, sheepY], [RUN.playerX - 50 - rnd() * 8, sheepY + 6], [RUN.playerX - 30 * big, sheepY + 12]], "#fde047");
      circ(c, RUN.playerX, sheepY, 48 * big, "rgba(255,209,102,0.22)");
    }
    drawSheep(c, RUN.playerX, sheepY, 22 * big, look, { t: t, facing: 1, running: run.grounded && !run.sliding, sliding: run.sliding, noBob: false });
    // HUD
    c.font = "bold 19px sans-serif"; c.textAlign = "left"; c.textBaseline = "top";
    c.fillStyle = "rgba(15,23,42,0.65)"; rr(c, 10, 10, 290, 32, 10); c.fill();
    c.fillStyle = "#fff3b0";
    var zoneName = run.zone === "day" ? "☀️ 낮 캠핑장" : (run.zone === "sunset" ? "🌅 노을 계곡" : "🌌 별밤 숲");
    c.fillText(fmtDist(run.dist) + "m  " + fmtNum(run.score) + "점  " + zoneName, 20, 16);
    if (run.magnetT > 0) { c.fillStyle = "#93c5fd"; c.fillText("🧲 " + run.magnetT.toFixed(1) + "초", 330, 16); }
    if (run.rocketT > 0) { c.fillStyle = "#fde047"; c.fillText("🚀 무적 " + run.rocketT.toFixed(1) + "초", 330, 36); }
    c.font = "bold 12px sans-serif"; c.fillStyle = "rgba(255,255,255,0.75)"; c.textAlign = "left";
    c.fillText("Lv." + (Math.floor(run.time / 10) + 1) + " · 속도 ×" + run.speedMul.toFixed(2), 20, 48);
  }

  // =========================================================
  // Input
  // =========================================================
  function canvasPos(e) {
    var cv = getCanvas();
    var r = (cv && cv.getBoundingClientRect) ? cv.getBoundingClientRect() : { left: 0, top: 0, width: W, height: H };
    var rw = r.width || W, rh = r.height || H;
    return { x: (e.clientX - r.left) / rw * W, y: (e.clientY - r.top) / rh * H };
  }
  function onPointerDown(e) {
    if (!activeGame || phase !== "playing" || countdown.active) return;
    var p = canvasPos(e);
    var pid = (e && e.pointerId !== undefined) ? e.pointerId : 1;
    if (e && e.preventDefault) { try { e.preventDefault(); } catch (err) {} }
    if (activeGame === "poop") {
      if (poop.touchId === null) { poop.touchId = pid; poop.touchDir = p.x < W / 2 ? -1 : 1; }
    } else if (activeGame === "elk") {
      elkHitAt(p.x, p.y);
    } else if (activeGame === "run") {
      if (p.x < W / 2) runJump();
      else { run.slidePtrId = pid; runStartSlide("ptr"); }
    }
  }
  function onPointerMove(e) {
    if (activeGame !== "poop" || !poop || phase !== "playing" || countdown.active) return;
    var pid = (e && e.pointerId !== undefined) ? e.pointerId : 1;
    if (poop.touchId === pid) { var p = canvasPos(e); poop.touchDir = p.x < W / 2 ? -1 : 1; }
  }
  function onPointerUp(e) {
    var pid = (e && e.pointerId !== undefined) ? e.pointerId : 1;
    if (activeGame === "poop" && poop && poop.touchId === pid) { poop.touchId = null; poop.touchDir = 0; }
    if (activeGame === "run" && run && run.slidePtrId === pid) { run.slidePtrId = null; runSlideRelease("ptr"); }
  }
  function handleKeyDown(e) {
    if (!activeGame || phase !== "playing" || countdown.active || !e) return false;
    var code = e.code;
    if (activeGame === "poop") {
      if (code === "ArrowLeft" || code === "KeyA") { if (e.preventDefault) e.preventDefault(); poop.keyLeft = true; return true; }
      if (code === "ArrowRight" || code === "KeyD") { if (e.preventDefault) e.preventDefault(); poop.keyRight = true; return true; }
    } else if (activeGame === "run") {
      if (code === "Space" || code === "ArrowUp" || code === "KeyW") { if (e.preventDefault) e.preventDefault(); if (!e.repeat) runJump(); return true; }
      if (code === "ArrowDown" || code === "KeyS") { if (e.preventDefault) e.preventDefault(); if (!e.repeat) runStartSlide("key"); return true; }
    }
    return false;
  }
  function handleKeyUp(e) {
    if (!e) return;
    var code = e.code;
    if (poop) {
      if (code === "ArrowLeft" || code === "KeyA") poop.keyLeft = false;
      if (code === "ArrowRight" || code === "KeyD") poop.keyRight = false;
    }
    if (run && (code === "ArrowDown" || code === "KeyS")) runSlideRelease("key");
  }

  // =========================================================
  // tick + init
  // =========================================================
  function tick(dt) {
    // v8.7: 허브(랭킹 화면)가 열려 있으면 초기화 카운트다운을 실시간 갱신
    if (!stageOpen) {
      var hm = el("arcade-modal");
      if (hm && !hm.classList.contains("hidden")) {
        weekBarAcc += dt;
        if (weekBarAcc >= 0.5) { weekBarAcc = 0; updateWeekBar(); }
      }
    }
    if (!stageOpen || !activeGame) return;
    if (!ctx) getCanvas();
    if (countdown.active) updateCountdown(dt);
    if (countdown.active) {
      // v7.2 카운트다운 중: 시간 차감·낙하·피격 없음 — 정지 화면 + READY 오버레이만
      renderActive();
      drawCountdownOverlay(ctx);
      updateStageHud();
      return;
    }
    if (activeGame === "poop") { if (phase === "playing") updatePoop(dt); renderPoop(); }
    else if (activeGame === "elk") { if (phase === "playing") updateElk(dt); renderElk(); }
    else if (activeGame === "run") { if (phase === "playing") updateRun(dt); renderRun(); }
    updateStageHud();
  }

  function init(h) {
    host = h;
    getCanvas();
    var cv = canvas;
    if (cv && cv.addEventListener) {
      cv.addEventListener("pointerdown", onPointerDown);
      cv.addEventListener("pointermove", onPointerMove);
      cv.addEventListener("pointerup", onPointerUp);
      cv.addEventListener("pointercancel", onPointerUp);
    }
    // start buttons
    ["poop", "elk", "run"].forEach(function (id) {
      var b = el("arcade-start-" + id);
      if (b) b.addEventListener("click", function () { startGame(id); });
    });
    var rb = el("arcade-retry-btn"); if (rb) rb.addEventListener("click", function () { if (activeGame) startGame(activeGame); });
    // v8.7: [🔥 이번 주 랭킹] / [🏆 역대 최고 기록(영구)] 탭
    var tw = el("arcade-rank-tab-week"); if (tw) tw.addEventListener("click", function () { setRankScope("week"); });
    var ta = el("arcade-rank-tab-all"); if (ta) ta.addEventListener("click", function () { setRankScope("all"); });
    var bb = el("arcade-hub-btn"); if (bb) bb.addEventListener("click", backToHub);
    var bk = el("arcade-back-btn"); if (bk) bk.addEventListener("click", backToHub);
    // touch buttons
    function bindHold(id, downFn, upFn) {
      var b = el(id); if (!b || !b.addEventListener) return;
      b.addEventListener("pointerdown", function (e) { if (e && e.preventDefault) e.preventDefault(); downFn(e); });
      b.addEventListener("pointerup", function (e) { if (upFn) upFn(e); });
      b.addEventListener("pointercancel", function (e) { if (upFn) upFn(e); });
      b.addEventListener("pointerleave", function (e) { if (upFn) upFn(e); });
    }
    bindHold("arcade-touch-left", function () { if (poop && activeGame === "poop") poop.touchDir = -1; }, function () { if (poop && poop.touchDir === -1) poop.touchDir = 0; });
    bindHold("arcade-touch-right", function () { if (poop && activeGame === "poop") poop.touchDir = 1; }, function () { if (poop && poop.touchDir === 1) poop.touchDir = 0; });
    bindHold("arcade-touch-jump", function () { runJump(); }, null);
    bindHold("arcade-touch-slide", function () { runStartSlide("ptr"); }, function () { runSlideRelease("ptr"); });
    refreshHub();
    renderSummary();
  }

  function arcadeTest() {
    return {
      start: startGame, finish: finishGame, backToHub: backToHub,
      getRankScope: getRankScope, setRankScope: setRankScope, refreshHub: refreshHub, renderHallOfFame: renderHallOfFame,
      poopSpawn: poopSpawn, poopWarn: poopWarn,
      elkSpawn: elkSpawn, elkCellCenter: elkCellCenter, elkCellRect: elkCellRect, elkCellAt: elkCellAt, elkHitAt: elkHitAt,
      runJump: runJump, runStartSlide: runStartSlide, runSlideRelease: runSlideRelease,
      runAddObstacle: runAddObstacle, runAddItem: runAddItem,
      canvasPoint: function (x, y) { // canvas coords → clientX/clientY (harness rect 118x118 / 브라우저 실제 rect)
        var cv = getCanvas();
        var r = (cv && cv.getBoundingClientRect) ? cv.getBoundingClientRect() : { left: 0, top: 0, width: W, height: H };
        return { clientX: r.left + x / W * r.width, clientY: r.top + y / H * r.height };
      },
      clearRunObstacles: function () { if (run) run.obstacles.length = 0; },
      clearRunItems: function () { if (run) run.items.length = 0; },
      // ---- v7.2: READY 카운트다운 · 스크롤 리셋 테스트 훅 ----
      countdownState: function () { return { active: countdown.active, t: countdown.t, label: countdown.label, step: countdown.step, enabled: countdownEnabled, total: CD_TOTAL, stepDur: CD_STEP, labels: CD_LABELS.slice() }; },
      setCountdownEnabled: function (on) { countdownEnabled = !!on; if (!on) stopCountdown(); },
      skipCountdown: function () { stopCountdown(); },
      resetScroll: resetArcadeScroll
    };
  }

  window.Arcade = {
    VERSION: "7.4",
    getRankScope: getRankScope,
    setRankScope: setRankScope,
    renderHallOfFame: renderHallOfFame,
    updateWeekBar: updateWeekBar,
    GAMES: GAME_IDS,
    GAME_UI: GAME_UI,
    init: init,
    openHub: openHub,
    closeHub: closeHub,
    refreshHub: refreshHub,
    renderSummary: renderSummary,
    isHubOpen: function () { var m = el("arcade-modal"); return !!(m && !m.classList.contains("hidden")); },
    isStageOpen: function () { return stageOpen; },
    isPlaying: function () { return phase === "playing"; },
    getActiveGame: function () { return activeGame; },
    getPhase: function () { return phase; },
    getLastSummary: function () { return lastSummary; },
    // v7.2: READY 카운트다운 · 스크롤 헬퍼
    isCountdown: function () { return countdown.active; },
    getCountdown: function () { return { active: countdown.active, t: countdown.t, label: countdown.label, step: countdown.step, total: CD_TOTAL }; },
    resetScroll: resetArcadeScroll,
    COUNTDOWN_TOTAL: CD_TOTAL,
    COUNTDOWN_STEP: CD_STEP,
    handleKeyDown: handleKeyDown,
    handleKeyUp: handleKeyUp,
    tick: tick,
    // 테스트/디버그용 상태 (내부 객체 직접 참조)
    poopState: function () { return poop; },
    elkState: function () { return elk; },
    runState: function () { return run; },
    getDrawInfo: function () { return { colors: JSON.parse(JSON.stringify(drawColors)), counts: JSON.parse(JSON.stringify(drawCount)) }; },
    resetDrawInfo: function () { drawColors = { poop: {}, elk: {}, run: {} }; drawCount = { poop: 0, elk: 0, run: 0 }; },
    _test: arcadeTest(),
    lookOf: lookOf,
    drawSheep: drawSheep
  };
})();
