/* =========================================================
 * 우리만의 3D 캠핑장 아지트 v8.3 · 🪙 오늘의 동전치기 (coinflick.js)
 *   - 2D Canvas · 양 모양 동전(내 양 캐릭터 얼굴/양털/포인트 색) · 나무 테이블 눈금 0~100cm · 빨간 끝선
 *   - 99.0cm ~ 100.0cm = 🔥 PERFECT 존(골드/불꽃) → 안착 시 즉시 +50코인
 *   - 조작: PC 마우스 드래그(당겨서 놓기) · Space 게이지 충전/떼기 · 모바일 화면 터치 드래그 · [튕기기!] 버튼 누르고 떼기
 *   - 물리: 발사 세기 → 초기 속도 v0 = sqrt(2·a·d(power)) → 마찰 감속(120cm/s²) → 정지 · 회차마다 미세한 바람(±2.5%) 공개
 *   - 하루 최대 5회 누진 비용: 무료(0) → 30 → 60 → 120 → 250코인 (누적 460) · 5회 완료 후 잠금
 *   - 도전 기본 보상(매 회차·낙하 포함): +10코인 / +15 XP
 *   - 성공(≤100.0cm)은 도달 거리(소수점 1자리) 기록 · 낙하(100.0cm 초과)는 0cm(낙하 실격) · 낙하는 기존 최고 기록을 덮어쓰지 않음
 *   - 오늘 라운드 최고 기록(Best cm) 1개만 순위표·마커에 반영 · 다른 친구 + 내 마커(닉네임 + cm) 겹침 방지 상/하 오프셋
 *   - 매일 20:35 KST 라운드 키 전환 · 지난 라운드 자동 정산(1~5위 차등 보상 · 중복 지급 방지 settledRounds · 🔔 settle-notice-modal 재사용)
 *   - 채팅 로그는 1회차 또는 본인의 최고 기록 갱신 시에만 전송(2~5회차 구매로 최고 기록을 못 넘으면 스팸 방지) — 게시판에는 절대 올리지 않음(채팅 전용)
 *   - 동기화: camp_players.profile.__v4.coinFlick(기존 JSONB) + broadcast("coinflick") + localStorage · DB 추가 SQL 없음
 * ========================================================= */
(function () {
  "use strict";

  var VERSION = "8.3";
  var MAX_ATTEMPTS = 5;
  var COSTS = [0, 30, 60, 120, 250];               // 1~5회차 비용 (누적 최대 460코인)
  var BASE_COINS = 10, BASE_XP = 15;               // 매 회차 기본 참여 보상 (낙하 포함)
  var PERFECT_MIN = 99.0, PERFECT_MAX = 100.0;     // 🔥 PERFECT 구간
  var PERFECT_BONUS = 50;                          // PERFECT 즉시 보너스 코인
  var MAX_CM = 100.0;                              // 이 거리를 넘으면 테이블 밖으로 낙하
  var ROUND_SPLIT_MS = (20 * 60 + 35) * 60 * 1000; // 매일 20:35:00 KST 라운드 전환
  var FRICTION_A = 120;                            // 테이블 마찰 감속도 (cm/s²)
  var DIST_MIN = 18, DIST_MAX = 104;               // power 0% → 18cm · 100% → 104cm (100cm 초과는 낙하)
  var CHARGE_EXP = 0.26;                           // 게이지 후반부 미세 조절 구간 (세기에 따른 초기 속도)
  var WIND_MAX = 0.025;                            // 회차마다 ±2.5% 미세 바람
  var CHARGE_MS = 1400;                            // Space / 버튼 홀드 시 0→100% 충전 시간
  var DRAG_MAX_LOGICAL = 280;                      // 캔버스 드래그 최대 거리 (논리 px)
  var MAX_ROUNDS_KEEP = 10;
  var MAX_SETTLED_KEEP = 30;

  // 순위별 일일 정산 보상 (1~5위)
  var SETTLE_REWARDS = {
    1: { coins: 500, xp: 120 },
    2: { coins: 250, xp: 70 },
    3: { coins: 120, xp: 40 },
    4: { coins: 60, xp: 20 },
    5: { coins: 30, xp: 10 }
  };

  // 2D Canvas 논리 좌표 (720 × 380)
  var CW = 720, CH = 380;
  var TABLE = { left: 86, right: 646, top: 120, bottom: 280 };
  var TABLE_BOX = { x: 54, y: 98, w: 628, h: 196, r: 18 };
  var COIN_R = 27;

  var host = null;
  var initialized = false;
  var clockOverride = null;
  var rngOverride = null;
  var animQueued = false;
  var animGen = 0;
  var testExtraMs = 0;

  function freshState() {
    return {
      phase: "idle",        // idle | armed | sliding | falling | result
      charging: false,
      chargeStart: 0,
      chargePower: 0,
      drag: null,
      wind: 0,
      shot: null,           // 이번 회차 결과 { cm, fall, perfect, power, wind, at, attemptNo }
      animStart: 0,
      animDur: 0,
      animSoundDone: false,
      banner: null
    };
  }
  var state = freshState();

  // ---------- helpers ----------
  function nowMs() { return clockOverride !== null ? clockOverride : Date.now(); }
  function rng() {
    try { if (rngOverride) return rngOverride(); } catch (e) {}
    return Math.random();
  }
  function el(id) { return document.getElementById(id); }
  function setText(id, t) { var e = el(id); if (e && e.textContent !== t) e.textContent = t; }
  function show(id, on) { var e = el(id); if (e) e.classList.toggle("hidden", !on); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function r1(x) { return Math.round((Number(x) || 0) * 10) / 10; }
  function r3(x) { return Math.round((Number(x) || 0) * 1000) / 1000; }
  function r4(x) { return Math.round((Number(x) || 0) * 10000) / 10000; }
  function clampCm(x) { var v = Number(x); if (!isFinite(v) || v < 0) return 0; if (v > MAX_CM) return MAX_CM; return r1(v); }
  function fmtCm(cm) { return (Math.round((Number(cm) || 0) * 10) / 10).toFixed(1) + "cm"; }
  function fmtNum(n) { return String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function normNick(s) { return String(s == null ? "" : s).trim().toLowerCase().replace(/\s+/g, " "); }
  function toast(msg) { if (host && host.showToast) { try { host.showToast(msg); } catch (e) {} } }
  function sfx(name) { try { if (host && host.sfx) host.sfx(name); } catch (e) {} }
  function updateDots() { try { if (host && host.updateDots) host.updateDots(); } catch (e) {} }

  // ---------- KST 라운드 (매일 20:35 KST 전환) ----------
  function kstDayInfo(ms) {
    var shifted = ms + 9 * 3600 * 1000;
    var d = new Date(shifted);
    var y = d.getUTCFullYear(), mo = d.getUTCMonth() + 1, day = d.getUTCDate();
    var msOfDay = ((d.getUTCHours() * 60 + d.getUTCMinutes()) * 60 + d.getUTCSeconds()) * 1000 + d.getUTCMilliseconds();
    return { dateKey: y + "-" + pad2(mo) + "-" + pad2(day), msOfDay: msOfDay };
  }
  function addDaysKey(dateKey, n) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ""));
    if (!m) return dateKey;
    var t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + n * 86400000;
    var d = new Date(t);
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }
  // 20:35:00 KST 이전 → 오늘 라운드 / 20:35:00 정각(경계 포함) → 다음 날 라운드
  function roundKeyFor(ms) {
    var t = (typeof ms === "number" && isFinite(ms)) ? ms : nowMs();
    var k = kstDayInfo(t);
    return k.msOfDay < ROUND_SPLIT_MS ? k.dateKey : addDaysKey(k.dateKey, 1);
  }
  // 라운드 키 D 는 D일 20:35 KST 까지 진행 → 초기화 시각 = D 20:35 KST
  function roundEndsAtMs(roundKey) { return Date.parse(String(roundKey) + "T20:35:00+09:00"); }
  function nextResetMs(ms) { return roundEndsAtMs(roundKeyFor(ms)); }
  function fmtCountdown(ms) {
    if (ms <= 0) ms = 0;
    var s = Math.floor(ms / 1000);
    var h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60), ss = s % 60;
    return pad2(h) + ":" + pad2(mi) + ":" + pad2(ss);
  }
  // v8.5: 5회 완료 문구 — 다음 초기화(20:35 KST)가 오늘이면 "오늘", 내일이면 "내일" (20:35 이전 → 오늘 20:35 · 이후 → 내일 20:35)
  function resetDayLabel(ms) {
    var t = (typeof ms === "number" && isFinite(ms)) ? ms : nowMs();
    var todayK = kstDayInfo(t).dateKey;
    return kstDayInfo(nextResetMs(t)).dateKey === todayK ? "오늘" : "내일";
  }
  function maxedText(ms) {
    return "오늘 5회 도전 완료! " + resetDayLabel(ms) + " 20:35에 초기화됩니다";
  }

  // ---------- 정규화 · 병합 (profile.__v4.coinFlick) ----------
  function normShot(s) {
    if (!s || typeof s !== "object") return null;
    var fall = !!s.fall;
    var cm = fall ? 0 : clampCm(s.cm);
    if (!fall && !(cm > 0)) return null;
    return {
      cm: cm, fall: fall,
      perfect: (!fall && cm >= PERFECT_MIN && cm <= PERFECT_MAX),
      power: r3(clamp(Number(s.power) || 0, 0, 1)),
      wind: r4(clamp(Number(s.wind) || 0, -WIND_MAX, WIND_MAX)),
      at: Math.max(0, Math.floor(Number(s.at) || 0)),
      attemptNo: Math.max(1, Math.min(MAX_ATTEMPTS, Math.floor(Number(s.attemptNo) || 1)))
    };
  }
  function normRoundSummary(s, key) {
    if (!s || typeof s !== "object") return null;
    var ks = String(s.roundKey || key || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ks)) return null;
    return {
      roundKey: ks,
      bestCm: clampCm(s.bestCm),
      attempts: Math.max(0, Math.min(MAX_ATTEMPTS, Math.floor(Number(s.attempts) || 0))),
      lastResult: normShot(s.lastResult),
      at: Math.max(0, Math.floor(Number(s.at) || 0))
    };
  }
  function normalize(src) {
    src = (src && typeof src === "object") ? src : {};
    var rk = String(src.roundKey || "");
    var out = {
      roundKey: /^\d{4}-\d{2}-\d{2}$/.test(rk) ? rk : "",
      attempts: Math.max(0, Math.min(MAX_ATTEMPTS, Math.floor(Number(src.attempts) || 0))),
      bestCm: clampCm(src.bestCm),
      history: [],
      lastResult: normShot(src.lastResult),
      rounds: {},
      settledRounds: []
    };
    if (Array.isArray(src.history)) {
      src.history.slice(-MAX_ATTEMPTS).forEach(function (h) { var n = normShot(h); if (n) out.history.push(n); });
    }
    out.history.forEach(function (h) { if (!h.fall && h.cm > out.bestCm) out.bestCm = h.cm; });
    if (src.rounds && typeof src.rounds === "object") {
      var keys = Object.keys(src.rounds).sort().slice(-MAX_ROUNDS_KEEP);
      keys.forEach(function (k) { var rs = normRoundSummary(src.rounds[k], k); if (rs) out.rounds[rs.roundKey] = rs; });
    }
    if (Array.isArray(src.settledRounds)) {
      src.settledRounds.forEach(function (k) {
        var ks = String(k);
        if (/^\d{4}-\d{2}-\d{2}$/.test(ks) && out.settledRounds.indexOf(ks) < 0) out.settledRounds.push(ks);
      });
      out.settledRounds.sort();
      if (out.settledRounds.length > MAX_SETTLED_KEEP) out.settledRounds = out.settledRounds.slice(-MAX_SETTLED_KEEP);
    }
    return out;
  }
  function unionKeys(a, b) {
    var out = [];
    (a || []).concat(b || []).forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
    out.sort();
    return out.slice(-MAX_SETTLED_KEEP);
  }
  function mergeShotLists(a, b) {
    var all = (a || []).concat(b || []);
    var seen = {}; var out = [];
    all.forEach(function (s) {
      var n = normShot(s); if (!n) return;
      var key = n.at + "|" + n.attemptNo + "|" + n.cm + "|" + (n.fall ? "f" : "l");
      if (seen[key]) return;
      seen[key] = true; out.push(n);
    });
    out.sort(function (x, y) { return (x.at - y.at) || (x.attemptNo - y.attemptNo); });
    if (out.length > MAX_ATTEMPTS) out = out.slice(-MAX_ATTEMPTS);
    return out;
  }
  function mergeSummaries(base, add) {
    var out = {};
    [base, add].forEach(function (src) {
      Object.keys(src || {}).forEach(function (k) {
        var s = normRoundSummary(src[k], k); if (!s) return;
        var p = out[s.roundKey];
        if (!p) { out[s.roundKey] = s; return; }
        p.bestCm = Math.max(p.bestCm, s.bestCm);
        p.attempts = Math.max(p.attempts, s.attempts);
        p.at = Math.max(p.at, s.at);
        if (s.lastResult && (!p.lastResult || s.lastResult.at > p.lastResult.at)) p.lastResult = s.lastResult;
      });
    });
    var keys = Object.keys(out).sort();
    if (keys.length > MAX_ROUNDS_KEEP) {
      var trimmed = {};
      keys.slice(-MAX_ROUNDS_KEEP).forEach(function (k) { trimmed[k] = out[k]; });
      out = trimmed;
    }
    return out;
  }
  function archiveCurrentInto(cf, target) {
    if (cf.roundKey && (cf.attempts > 0 || cf.bestCm > 0)) {
      var sum = target.rounds[cf.roundKey] || { roundKey: cf.roundKey, bestCm: 0, attempts: 0, lastResult: null, at: 0 };
      sum.bestCm = Math.max(sum.bestCm || 0, cf.bestCm || 0);
      sum.attempts = Math.max(sum.attempts || 0, cf.attempts || 0);
      if (cf.lastResult && (!sum.lastResult || (cf.lastResult.at || 0) > (sum.lastResult.at || 0))) sum.lastResult = cf.lastResult;
      sum.at = Math.max(sum.at || 0, (cf.lastResult && cf.lastResult.at) || 0);
      target.rounds[cf.roundKey] = sum;
    }
  }
  // 두 기록을 합칠 때: 더 최신 라운드를 현재 라운드로, 이전 라운드 기록은 rounds로 보존, settledRounds는 합집합
  function merge(a, b) {
    var x = normalize(a), y = normalize(b);
    var out;
    if (!x.roundKey || (y.roundKey && y.roundKey > x.roundKey)) {
      out = normalize(y);
      archiveCurrentInto(x, out);
      out.rounds = mergeSummaries(out.rounds, x.rounds);
      out.settledRounds = unionKeys(x.settledRounds, out.settledRounds);
      return out;
    }
    if (y.roundKey && y.roundKey < x.roundKey) {
      out = normalize(x);
      archiveCurrentInto(y, out);
      out.rounds = mergeSummaries(out.rounds, y.rounds);
      out.settledRounds = unionKeys(out.settledRounds, y.settledRounds);
      return out;
    }
    out = normalize(x);
    out.attempts = Math.max(x.attempts, y.attempts);
    out.bestCm = Math.max(x.bestCm, y.bestCm);
    out.history = mergeShotLists(x.history, y.history);
    out.history.forEach(function (h) { if (!h.fall && h.cm > out.bestCm) out.bestCm = h.cm; });
    if (y.lastResult && (!out.lastResult || y.lastResult.at > out.lastResult.at)) out.lastResult = y.lastResult;
    out.rounds = mergeSummaries(x.rounds, y.rounds);
    out.settledRounds = unionKeys(x.settledRounds, y.settledRounds);
    return out;
  }

  // ---------- 내 기록 접근 (progress.coinFlick) ----------
  function getCf() {
    if (host && typeof host.getCoinFlick === "function") {
      var c = host.getCoinFlick();
      if (c && typeof c === "object") return c;
    }
    return normalize(null);
  }
  function saveCf() { if (host && typeof host.saveCoinFlick === "function") { try { host.saveCoinFlick(); } catch (e) {} } }
  function syncFrom() { if (host && typeof host.sync === "function") { try { host.sync(); } catch (e) {} } }
  function sendRemote() { if (host && typeof host.sendCoinFlick === "function") { try { host.sendCoinFlick(); } catch (e) {} } }

  // 라운드가 바뀌었으면 지난 라운드를 rounds로 보관하고 새 라운드(0/5 · 기록 없음)로 전환
  function syncRound(now) {
    var cf = getCf();
    var cur = roundKeyFor(now);
    if (!cf.roundKey) { cf.roundKey = cur; return true; }
    if (cf.roundKey < cur) {
      archiveCurrentInto(cf, cf);
      var keys = Object.keys(cf.rounds || {}).sort();
      if (keys.length > MAX_ROUNDS_KEEP) keys.slice(0, keys.length - MAX_ROUNDS_KEEP).forEach(function (k) { delete cf.rounds[k]; });
      cf.roundKey = cur;
      cf.attempts = 0;
      cf.bestCm = 0;
      cf.history = [];
      cf.lastResult = null;
      resetShotState();
      return true;
    }
    return false;
  }

  // ---------- 플레이어 집계 (나 + camp_players rows + broadcast) ----------
  function myPid() {
    try {
      if (host && typeof host.getPid === "function") { var p = host.getPid(); if (p) return String(p); }
      if (typeof window !== "undefined" && window.__CAMP_PID__) return String(window.__CAMP_PID__);
    } catch (e) {}
    return "local";
  }
  function myNick() {
    var n = "";
    try { n = host && typeof host.getNick === "function" ? host.getNick() : ""; } catch (e) {}
    n = String(n || "").trim().slice(0, 10);
    return n || "캠퍼";
  }
  function collectPlayers() {
    var map = new Map();
    var meNorm = normNick(myNick());
    function put(name, data, isMe, pid) {
      var nm = String(name || "").trim().slice(0, 10);
      if (!nm && !isMe) return;
      var key = isMe ? ("me:" + meNorm) : (normNick(nm) || pid || nm);
      var cf = normalize(data);
      var prev = map.get(key);
      if (prev) {
        prev.cf = merge(prev.cf, cf);
        if (isMe) { prev.me = true; prev.name = myNick(); prev.pid = pid || prev.pid; }
      } else {
        map.set(key, { name: isMe ? myNick() : nm, cf: cf, me: !!isMe, pid: pid || key });
      }
    }
    put(myNick(), getCf(), true, myPid());
    // 1) camp_players 서버 행 (profile.__v4.coinFlick)
    (window.__REMOTE_RANKINGS__ || []).forEach(function (row) {
      if (!row || typeof row !== "object") return;
      var prof = (row.profile && typeof row.profile === "object") ? row.profile : {};
      var v4 = (prof.__v4 && typeof prof.__v4 === "object") ? prof.__v4 : {};
      if (!v4.coinFlick || typeof v4.coinFlick !== "object") return;
      var nm = String(row.name || prof.name || "").trim();
      var sameMe = (row.player_id && row.player_id === myPid()) || (!!meNorm && normNick(nm) === meNorm);
      put(nm, v4.coinFlick, sameMe, row.player_id);
    });
    // 2) 실시간 broadcast("coinflick")로 받은 친구 기록
    Object.keys(window.__REMOTE_COINFILICK__ || {}).forEach(function (pid) {
      var rec = window.__REMOTE_COINFILICK__[pid];
      if (!rec || !rec.coinFlick) return;
      if (pid === myPid()) return;
      var sameMe = normNick(rec.name || "") === meNorm;
      put(rec.name, rec.coinFlick, sameMe, pid);
    });
    return map;
  }
  function recordForRound(cf, roundKey) {
    if (!cf) return null;
    if (cf.roundKey === roundKey) return { bestCm: cf.bestCm || 0, attempts: cf.attempts || 0 };
    if (cf.rounds && cf.rounds[roundKey]) return { bestCm: cf.rounds[roundKey].bestCm || 0, attempts: cf.rounds[roundKey].attempts || 0 };
    return null;
  }
  function rankingForRound(roundKey) {
    var list = [];
    collectPlayers().forEach(function (p) {
      var r = recordForRound(p.cf, roundKey);
      if (!r || !(r.bestCm > 0)) return;
      list.push({ name: p.name, cm: r.bestCm, attempts: r.attempts || 0, me: p.me, pid: p.pid });
    });
    list.sort(function (a, b) {
      return (b.cm - a.cm) || (a.attempts - b.attempts) || String(a.name).localeCompare(String(b.name));
    });
    list.forEach(function (e, i) { e.rank = i + 1; });
    return list;
  }
  function leaderboard(now) { return rankingForRound(roundKeyFor(now === undefined ? nowMs() : now)); }
  // 테이블 마커: 오늘 최고 기록이 있는 모든 플레이어(친구 + 나) — 닉네임 + cm
  function markers(now) {
    return rankingForRound(roundKeyFor(now === undefined ? nowMs() : now)).map(function (e) {
      return { name: e.name, cm: e.cm, attempts: e.attempts, me: e.me, pid: e.pid };
    });
  }

  // ---------- 물리 & 판정 (순수 함수) ----------
  function powerToDistance(p) {
    var pp = clamp(Number(p) || 0, 0, 1);
    return DIST_MIN + (DIST_MAX - DIST_MIN) * Math.pow(pp, CHARGE_EXP);
  }
  // 발사 세기(power 0..1)와 바람(wind ±WIND_MAX) → 최종 거리·낙하·퍼펙트 판정
  function simulateShot(power, wind) {
    var p = clamp(Number(power) || 0, 0, 1);
    var w = clamp(Number(wind) || 0, -WIND_MAX, WIND_MAX);
    var baseDist = powerToDistance(p);
    var dist = baseDist * (1 + w);
    var fall = dist > MAX_CM;
    var cm = fall ? 0 : clampCm(dist);
    var perfect = !fall && cm >= PERFECT_MIN && cm <= PERFECT_MAX;
    var v0 = Math.sqrt(2 * FRICTION_A * Math.max(0.01, dist)); // 초기 속도 cm/s
    var stopSec = v0 / FRICTION_A;                            // 정지까지 걸리는 시간(초)
    return { power: p, wind: w, baseDist: baseDist, dist: dist, cm: cm, fall: fall, perfect: perfect, v0: v0, stopSec: stopSec };
  }
  function rollWind() {
    // 0에 아주 가까운 바람도 나오도록 균등 분포 (±WIND_MAX)
    return r4((rng() * 2 - 1) * WIND_MAX);
  }
  function windHintText(w) {
    var pct = Math.round((Number(w) || 0) * 1000) / 10;
    if (Math.abs(pct) < 0.15) return "🍃 바람: 없음 (0%)";
    if (pct > 0) return "🍃 순풍 +" + pct.toFixed(1) + "% (조금 더 멀리!)";
    return "🌬️ 맞바람 " + pct.toFixed(1) + "% (조금 덜 멀리!)";
  }

  // ---------- 시도(회차) 상태 ----------
  function nextAttemptNo() { return Math.min(MAX_ATTEMPTS, (getCf().attempts || 0) + 1); }
  function attemptCost(no) { return COSTS[clamp(Math.floor(no) || 1, 1, MAX_ATTEMPTS) - 1] || 0; }
  function buttonInfo(now) {
    var cf = getCf();
    var cur = roundKeyFor(now === undefined ? nowMs() : now);
    var attempts = (cf.roundKey === cur) ? (cf.attempts || 0) : 0;
    if (attempts >= MAX_ATTEMPTS) {
      return { maxed: true, disabled: true, cost: 0, n: MAX_ATTEMPTS, attempts: attempts, text: maxedText(now) };
    }
    var n = attempts + 1, cost = COSTS[n - 1];
    var coins = (host && host.getCoins) ? Math.max(0, Math.floor(Number(host.getCoins()) || 0)) : 0;
    if (n === 1) {
      return { maxed: false, disabled: false, cost: 0, n: 1, attempts: attempts, coins: coins, text: "🪙 오늘의 동전치기 시작 (무료 · 1/5회)" };
    }
    if (coins < cost) {
      return { maxed: false, disabled: true, poor: true, cost: cost, n: n, attempts: attempts, coins: coins, text: "🪙 한 번 더 도전! (-" + cost + "코인 · " + n + "/5회) · 코인 부족" };
    }
    return { maxed: false, disabled: false, cost: cost, n: n, attempts: attempts, coins: coins, text: "🪙 한 번 더 도전! (-" + cost + "코인 · " + n + "/5회)" };
  }

  function resetShotState() {
    state = freshState();
    state.lastResultBanner = null;
  }

  // ---------- 조작: 도전 시작(arm) → 게이지 충전/드래그 → 발사(launch) ----------
  function arm() {
    if (!initialized) return null;
    syncRound(nowMs());
    if (state.phase === "armed" || state.phase === "sliding" || state.phase === "falling") return null;
    var info = buttonInfo(nowMs());
    if (info.maxed) { toast(maxedText(nowMs())); render(); return null; }
    if (info.disabled) { toast("코인이 부족해요! (" + info.cost + "코인 필요 · 보유 " + info.coins + "코인)"); render(); return null; }
    state.phase = "armed";
    state.shot = null;
    state.wind = rollWind();
    state.charging = false;
    state.chargePower = 0;
    state.chargeStart = 0;
    state.drag = null;
    state.banner = null;
    state.animStart = 0; state.animDur = 0; state.animSoundDone = false;
    testExtraMs = 0;
    render();
    return { phase: state.phase, wind: state.wind, attemptNo: info.n, cost: info.cost };
  }

  function cancelCharge() {
    state.charging = false;
    state.chargePower = 0;
    var lb = el("coinflick-launch-btn");
    if (lb) lb.classList.remove("charging");
    updateGauge();
  }

  function beginCharge() {
    if (state.phase !== "armed" || state.charging) return false;
    state.charging = true;
    state.chargeStart = nowMs();
    state.chargePower = 0;
    var lb = el("coinflick-launch-btn");
    if (lb) lb.classList.add("charging");
    updateGauge();
    requestAnim();
    return true;
  }
  function chargePowerNow() {
    if (!state.charging) return state.chargePower;
    return clamp((nowMs() - state.chargeStart + testExtraMs) / CHARGE_MS, 0, 1);
  }
  function releaseCharge() {
    if (!state.charging) return null;
    var pw = chargePowerNow();
    state.charging = false;
    state.chargePower = pw;
    var lb = el("coinflick-launch-btn");
    if (lb) lb.classList.remove("charging");
    return launch(pw);
  }

  function launch(power) {
    if (state.phase !== "armed") return null;
    var now = nowMs();
    syncRound(now);
    var cf = getCf();
    var n = (cf.attempts || 0) + 1;
    if (n > MAX_ATTEMPTS) { toast(maxedText(now)); state.phase = "idle"; render(); return null; }
    var cost = COSTS[n - 1];
    if (cost > 0) {
      var ok = false;
      try { ok = host && typeof host.spendCoins === "function" ? host.spendCoins(cost) : false; } catch (e) { ok = false; }
      if (!ok) { toast("코인이 부족해요! (" + cost + "코인 필요)"); state.phase = "armed"; render(); return null; }
    }
    var pw = clamp(Number(power) || 0, 0.03, 1);
    var sim = simulateShot(pw, state.wind);
    var prevBest = cf.bestCm || 0;
    var res = {
      cm: sim.fall ? 0 : sim.cm, fall: !!sim.fall, perfect: !!sim.perfect,
      power: r3(pw), wind: r4(state.wind), at: now, attemptNo: n
    };
    cf.attempts = n;
    cf.history.push(res);
    if (cf.history.length > MAX_ATTEMPTS) cf.history = cf.history.slice(-MAX_ATTEMPTS);
    cf.lastResult = res;
    var isBest = !sim.fall && res.cm > prevBest;
    if (isBest) cf.bestCm = res.cm;

    // 기본 참여 보상 (매 회차 · 낙하 포함): +10코인 / +15 XP
    try { if (host && host.addCoins) host.addCoins(BASE_COINS); } catch (e) {}
    try { if (host && host.grantXP) host.grantXP(BASE_XP); } catch (e) {}
    // 🔥 PERFECT 안착: 즉시 보너스 +50코인
    if (sim.perfect) { try { if (host && host.addCoins) host.addCoins(PERFECT_BONUS); } catch (e) {} }
    // 오늘의 미션 3번째 항목(예측·로또·동전치기 1회)
    try { if (host && host.trackMission) host.trackMission("coinflick"); } catch (e) {}

    // 채팅 로그 — 1회차 또는 내 최고 기록 갱신 시에만 (게시판에는 절대 올리지 않음)
    var nick = myNick();
    var logCondition = (n === 1) || isBest;
    var chatLogs = [];
    if (!sim.fall) {
      if (logCondition) {
        chatLogs.push("🪙 " + nick + "님이 오늘의 동전치기에서 " + fmtCm(res.cm) + "에 안착했습니다!");
      }
      if (sim.perfect && logCondition) {
        chatLogs.push("🔥 " + nick + "님이 " + fmtCm(res.cm) + " 퍼펙트 샷을 성공했습니다!");
      }
    } else if (n === 1 && !(prevBest > 0)) {
      chatLogs.push("💦 " + nick + "님의 양 동전이 테이블 밖으로 떨어졌습니다! (0cm)");
    }
    chatLogs.forEach(function (msg) {
      try { if (host && host.postBoast) host.postBoast(msg, nick); } catch (e) {}
    });

    sfx("coinFlick"); // 튕기는 소리
    sfx("cfSlide");   // 미끄러지는 소리

    // 슬라이드/낙하 애니메이션 시작
    state.shot = Object.assign({}, sim, res);
    state.banner = null;
    state.armed = false;
    state.charging = false;
    state.drag = null;
    state.phase = sim.fall ? "falling" : "sliding";
    state.animStart = now;
    state.animSoundDone = false;
    // 슬라이드 시간: 정지까지 실제 시간(초) → ms, 낙하는 100cm 통과 후 0.55초 더 낙하
    if (sim.fall) {
      var tPass = Math.sqrt(2 * MAX_CM / FRICTION_A);
      state.animDur = Math.round((tPass + 0.55) * 1000);
    } else {
      state.animDur = Math.max(350, Math.round(sim.stopSec * 1000));
    }
    testExtraMs = 0;

    saveCf();
    syncFrom();
    sendRemote();
    updateDots();
    render();
    requestAnim();
    return res;
  }

  // ---------- 결과 정리 (애니메이션 종료) ----------
  function finishShot() {
    var shot = state.shot;
    if (!shot) { state.phase = "result"; return; }
    if (state.phase === "sliding" || state.phase === "falling") state.phase = "result";
    if (!state.animSoundDone) {
      state.animSoundDone = true;
      if (shot.fall) sfx("cfFall");
      else if (shot.perfect) sfx("cfPerfect");
      else sfx("cfLand");
      if (shot.perfect) { try { if (host && host.fireworkShow) host.fireworkShow(2500); } catch (e) {} }
    }
    if (shot.fall) {
      state.banner = { kind: "fail", text: "💦 0cm (낙하 실격!)" };
    } else if (shot.perfect) {
      state.banner = { kind: "perfect", text: "🔥 " + fmtCm(shot.cm) + " PERFECT! +" + PERFECT_BONUS + "코인" };
      toast("🔥 퍼펙트 샷! " + fmtCm(shot.cm) + " · +" + PERFECT_BONUS + "코인!");
    } else {
      state.banner = { kind: "ok", text: "✅ " + fmtCm(shot.cm) + " 안착! (+" + BASE_COINS + "코인 · +" + BASE_XP + "XP)" };
    }
    render();
  }

  function animElapsed() { return (nowMs() - state.animStart) + testExtraMs; }
  function animProgress() {
    if (!state.animDur) return 1;
    return clamp(animElapsed() / state.animDur, 0, 1);
  }
  // 애니메이션 중 코인 위치(cm) — 감속 운동 x(t) = v0·t − ½·a·t²
  function coinPositionDuringAnim() {
    var shot = state.shot;
    if (!shot) return { cm: 0, falling: false, fallT: 0 };
    var t = animElapsed() / 1000;
    if (state.phase === "falling" || shot.fall) {
      var tPass = Math.sqrt(2 * MAX_CM / FRICTION_A);
      var tt = Math.min(t, tPass);
      var x = Math.sqrt(2 * FRICTION_A * MAX_CM) * tt - 0.5 * FRICTION_A * tt * tt;
      if (t > tPass) {
        var ft = clamp((t - tPass) / 0.55, 0, 1);
        return { cm: MAX_CM + ft * 13, falling: true, fallT: ft };
      }
      return { cm: Math.min(MAX_CM, x), falling: false, fallT: 0 };
    }
    // 성공: 최종 cm 에서 정지하도록 같은 감속 곡선을 정규화
    var target = shot.cm;
    var prog = animProgress();
    return { cm: target * (1 - Math.pow(1 - prog, 2)), falling: false, fallT: 0 };
  }

  function requestAnim() {
    if (animQueued) return;
    animQueued = true;
    var gen = ++animGen;
    var raf = (typeof requestAnimationFrame === "function") ? requestAnimationFrame : function (cb) { return setTimeout(cb, 16); };
    raf(function () {
      animQueued = false;
      if (gen !== animGen) return;
      stepAnim();
    });
  }
  function stepAnim() {
    if (state.charging) {
      state.chargePower = chargePowerNow();
      updateGauge();
      draw();
      requestAnim();
      return;
    }
    if (state.phase === "sliding" || state.phase === "falling") {
      if (animElapsed() >= state.animDur) {
        finishShot();
        return;
      }
      draw();
      requestAnim();
      return;
    }
    draw();
  }

  // ---------- 자동 정산 (지난 라운드 1~5위 차등 보상 · 중복 방지) ----------
  function isLiveWaiting() {
    try {
      var net = window.__CAMP_NET__;
      var live = !!(net && typeof net.isSubscribed === "function" && net.isSubscribed());
      if (live && !window.__CAMP_RANKINGS_READY__) return true;
    } catch (e) {}
    return false;
  }
  function checkSettlement() {
    if (!initialized) return [];
    var now = nowMs();
    var changed = syncRound(now);
    var cf = getCf();
    var cur = roundKeyFor(now);
    if (isLiveWaiting()) { if (changed) { saveCf(); syncFrom(); } return []; }
    var candidates = Object.keys(cf.rounds || {}).filter(function (k) {
      return k < cur && (cf.rounds[k].bestCm > 0 || cf.rounds[k].attempts > 0) && cf.settledRounds.indexOf(k) < 0;
    }).sort();
    if (candidates.length === 0) {
      if (changed) { saveCf(); syncFrom(); updateDots(); render(); }
      return [];
    }
    var notices = [];
    var nick = myNick();
    var rewarded = false;
    candidates.forEach(function (rk) {
      var summ = cf.rounds[rk];
      cf.settledRounds.push(rk);
      try { if (host && host.markNotice) host.markNotice("coinflick:" + rk); } catch (e) {}
      if (!(summ.bestCm > 0)) return; // 낙하만 한 라운드는 순위 없음 → 조용히 정산 완료 처리
      var ranking = rankingForRound(rk);
      var mine = null;
      for (var i = 0; i < ranking.length; i++) { if (ranking[i].me) { mine = ranking[i]; break; } }
      if (!mine) return;
      var rank = mine.rank;
      var rew = SETTLE_REWARDS[rank];
      if (rew) {
        rewarded = true;
        try { if (host && host.addCoins) host.addCoins(rew.coins); } catch (e) {}
        try { if (host && host.grantXP) host.grantXP(rew.xp); } catch (e) {}
        notices.push({
          game: "coinflick",
          icon: rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : "🏅",
          title: "오늘의 동전치기 " + rank + "위! · " + rk + " 라운드",
          detail: "최고 기록 " + fmtCm(summ.bestCm) + " → +" + rew.coins + "코인 · +" + rew.xp + "XP",
          win: true
        });
        if (rank === 1) {
          // 1위 채팅 축하 로그 — 채팅 전용 (게시판 제외)
          var msg = "👑 [" + nick + "]님이 오늘의 동전치기 1위! (" + fmtCm(summ.bestCm) + ") → +" + rew.coins + "코인 · +" + rew.xp + "XP";
          try { if (host && host.postBoast) host.postBoast(msg, nick); } catch (e) {}
          try { if (host && host.fireworkShow) host.fireworkShow(3000); } catch (e) {}
          sfx("fanfare");
        }
      } else {
        notices.push({
          game: "coinflick",
          icon: "🪙",
          title: "오늘의 동전치기 결과 · " + rk + " 라운드",
          detail: "최고 기록 " + fmtCm(summ.bestCm) + " · " + rank + "위 (보상은 5위까지)",
          win: false
        });
      }
    });
    cf.settledRounds = unionKeys(cf.settledRounds, []);
    saveCf();
    if (rewarded) { syncFrom(); }
    if (notices.length > 0) {
      try { if (host && host.showSettleNotice) host.showSettleNotice(notices); } catch (e) {}
    }
    updateDots();
    render();
    return notices;
  }

  // ---------- 알림 배지: 오늘 최초 1회 무료 도전 전에만 ----------
  function hasNotify() {
    if (!initialized) return false;
    var cf = getCf();
    var cur = roundKeyFor(nowMs());
    if (cf.roundKey === cur) return !((cf.attempts || 0) > 0);
    return true;
  }

  // ---------- 시각화: 2D Canvas ----------
  function cmToX(cm) { return TABLE.left + (clamp(Number(cm) || 0, 0, MAX_CM + 14) / MAX_CM) * (TABLE.right - TABLE.left); }
  function getCtx() {
    var cv = el("coinflick-canvas");
    if (!cv || !cv.getContext) return null;
    try { return cv.getContext("2d"); } catch (e) { return null; }
  }
  function myLook() {
    var look = {};
    try { look = (host && host.getLook) ? host.getLook() : {}; } catch (e) {}
    var pal = (host && host.palettes) || {};
    var wool = (pal.WOOL_COLORS && pal.WOOL_COLORS[look.woolIdx]) || null;
    var face = (pal.FACE_TONES && pal.FACE_TONES[look.faceToneIdx]) || null;
    var accent = (pal.ACCENTS && pal.ACCENTS[look.accentIdx]) || null;
    return {
      wool: (wool && (wool.css || wool.hex)) || "#f7f4ee",
      face: (face && (face.css || face.hex)) || "#fdf0e3",
      accent: (accent && (accent.css || accent.hex)) || "#ff7a6b"
    };
  }
  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }
  function drawSheepCoin(ctx, cx, cy, r, angle, look, alpha, scale) {
    var sc = (scale === undefined) ? 1 : scale;
    ctx.save();
    if (ctx.globalAlpha !== undefined) ctx.globalAlpha = (alpha === undefined) ? 1 : alpha;
    ctx.translate(cx, cy);
    ctx.rotate(angle || 0);
    ctx.scale(sc, sc);
    // 동전 바깥 링 (골드)
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = "#e0a92b"; ctx.fill();
    ctx.strokeStyle = "#8a5a12"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.fillStyle = "#ffe28a"; ctx.fill();
    ctx.strokeStyle = "#b77f1c"; ctx.lineWidth = 1.5; ctx.stroke();
    // 포인트(액센트) 링
    ctx.beginPath(); ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
    ctx.strokeStyle = look.accent; ctx.lineWidth = 3; ctx.stroke();
    // 양털 뭉치 (wool 색)
    ctx.fillStyle = look.wool;
    [[-0.30, -0.18, 0.30], [0.30, -0.18, 0.30], [0, -0.34, 0.34], [-0.36, 0.10, 0.28], [0.36, 0.10, 0.28], [0, 0.16, 0.36]].forEach(function (p) {
      ctx.beginPath(); ctx.arc(p[0] * r, p[1] * r, p[2] * r, 0, Math.PI * 2); ctx.fill();
    });
    // 얼굴 (face 색)
    ctx.fillStyle = look.face;
    ctx.beginPath(); ctx.ellipse(0, -0.02 * r, r * 0.40, r * 0.44, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(120, 80, 40, 0.35)"; ctx.lineWidth = 1; ctx.stroke();
    // 귀
    ctx.fillStyle = look.wool;
    ctx.beginPath(); ctx.ellipse(-r * 0.52, -0.06 * r, r * 0.16, r * 0.09, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(r * 0.52, -0.06 * r, r * 0.16, r * 0.09, 0.5, 0, Math.PI * 2); ctx.fill();
    // 눈 · 볼 · 입
    ctx.fillStyle = "#3b2a20";
    ctx.beginPath(); ctx.arc(-r * 0.15, -r * 0.08, r * 0.065, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.15, -r * 0.08, r * 0.065, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = look.accent;
    ctx.beginPath(); ctx.arc(-r * 0.26, r * 0.10, r * 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.26, r * 0.10, r * 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#7a4a2a"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(0, r * 0.10, r * 0.09, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    // 목장식 포인트
    ctx.strokeStyle = look.accent; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(0, r * 0.28, r * 0.42, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.restore();
  }
  function markerBoxWidth(ctx, text) {
    ctx.font = "bold 11px system-ui, sans-serif";
    var w = 12;
    try { w = (ctx.measureText(text).width || 0) + 14; } catch (e) { w = text.length * 8 + 14; }
    return Math.max(46, Math.min(160, w));
  }
  // 마커 라벨이 서로 겹치지 않게 위(0) / 아래(1) 두 레인으로 배치
  function layoutMarkers(ctx, list) {
    var sorted = list.slice().sort(function (a, b) { return (a.cm - b.cm) || String(a.name).localeCompare(String(b.name)); });
    var laneRight = [-9999, -9999];
    var out = [];
    sorted.forEach(function (m) {
      var label = m.name + " " + fmtCm(m.cm);
      var w = markerBoxWidth(ctx, label);
      var poleX = cmToX(m.cm);
      var boxX = clamp(poleX - w / 2, 4, CW - w - 4);
      var lane = 0;
      if (boxX < laneRight[0] + 4) lane = 1;
      if (lane === 1 && boxX < laneRight[1] + 4) {
        lane = (laneRight[0] <= laneRight[1]) ? 0 : 1;
      }
      laneRight[lane] = boxX + w;
      out.push({ name: m.name, cm: m.cm, me: !!m.me, label: label, boxX: boxX, boxW: w, poleX: poleX, lane: lane });
    });
    return out;
  }
  function draw() {
    var ctx = getCtx();
    if (!ctx) return;
    ctx.clearRect(0, 0, CW, CH);
    // 배경 (밤 마당 바닥)
    ctx.fillStyle = "#1b2418";
    ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = "rgba(120, 160, 90, 0.08)";
    ctx.fillRect(0, 330, CW, 50);

    // 나무 테이블
    roundRect(ctx, TABLE_BOX.x, TABLE_BOX.y, TABLE_BOX.w, TABLE_BOX.h, TABLE_BOX.r);
    ctx.fillStyle = "#7a4a24"; ctx.fill();
    ctx.strokeStyle = "#3e2410"; ctx.lineWidth = 4; ctx.stroke();
    // 플랭크 결
    for (var p = 1; p <= 3; p++) {
      var py = TABLE_BOX.y + (TABLE_BOX.h / 4) * p;
      ctx.strokeStyle = "rgba(60, 32, 12, 0.45)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(TABLE_BOX.x + 8, py); ctx.lineTo(TABLE_BOX.x + TABLE_BOX.w - 8, py); ctx.stroke();
    }
    // 테이블 상판 밝은 면
    ctx.fillStyle = "rgba(255, 220, 150, 0.10)";
    ctx.fillRect(TABLE.left - 8, TABLE.top, TABLE.right - TABLE.left + 16, TABLE.bottom - TABLE.top);

    // 🔥 PERFECT 존 (99.0cm ~ 100.0cm)
    var px0 = cmToX(PERFECT_MIN), px1 = cmToX(PERFECT_MAX);
    var grad = ctx.createLinearGradient(px0 - 10, 0, px1 + 4, 0);
    grad.addColorStop(0, "rgba(255, 183, 3, 0)");
    grad.addColorStop(0.55, "rgba(255, 183, 3, 0.55)");
    grad.addColorStop(1, "rgba(255, 120, 20, 0.85)");
    ctx.fillStyle = grad;
    ctx.fillRect(px0 - 10, TABLE.top, (px1 - px0) + 14, TABLE.bottom - TABLE.top);
    ctx.fillStyle = "#ffb703";
    ctx.fillRect(px0, TABLE.top, Math.max(2, px1 - px0), TABLE.bottom - TABLE.top);
    // 불꽃 표시
    ctx.fillStyle = "rgba(255, 200, 40, 0.9)";
    [0.25, 0.55, 0.82].forEach(function (k) {
      var fx = px0 + (px1 - px0) * k;
      ctx.beginPath(); ctx.moveTo(fx - 4, TABLE.top); ctx.lineTo(fx, TABLE.top - 10); ctx.lineTo(fx + 4, TABLE.top); ctx.closePath(); ctx.fill();
    });
    ctx.font = "bold 11px system-ui, sans-serif"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffb703";
    ctx.fillText("🔥 PERFECT 99~100", TABLE.right + 2, TABLE.top - 12);

    // 빨간 끝선 (100.0cm)
    var endX = cmToX(PERFECT_MAX);
    ctx.strokeStyle = "#ff3b30"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(endX, TABLE_BOX.y - 10); ctx.lineTo(endX, TABLE_BOX.y + TABLE_BOX.h + 12); ctx.stroke();
    ctx.fillStyle = "#ff6b61"; ctx.font = "bold 11px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("100.0cm 끝선", endX - 30, CH - 26);

    // 눈금 0 ~ 100cm
    var tickBaseY = TABLE_BOX.y + TABLE_BOX.h + 2;
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (var i = 0; i <= 100; i++) {
      var tx = cmToX(i);
      if (i % 10 === 0) {
        ctx.strokeStyle = "rgba(255, 246, 232, 0.85)"; ctx.lineWidth = i === 0 ? 3 : 2;
        ctx.beginPath(); ctx.moveTo(tx, tickBaseY); ctx.lineTo(tx, tickBaseY + 10); ctx.stroke();
        ctx.fillStyle = i === 0 ? "#d1fae5" : "rgba(255, 246, 232, 0.88)"; ctx.font = "bold 11px system-ui, sans-serif";
        ctx.fillText(i + "cm", tx, tickBaseY + 13);
      } else if (i % 5 === 0) {
        ctx.strokeStyle = "rgba(255, 246, 232, 0.45)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(tx, tickBaseY); ctx.lineTo(tx, tickBaseY + 5); ctx.stroke();
      }
    }
    ctx.fillStyle = "rgba(255, 246, 232, 0.55)"; ctx.font = "bold 10px system-ui, sans-serif"; ctx.textAlign = "left";
    ctx.fillText("출발선", TABLE.left - 30, TABLE.top + 4);

    // 오늘의 최고 기록 마커 (친구 + 나) — 닉네임 + cm · 위/아래 레인으로 겹침 방지
    var mk = markers(nowMs());
    var laid = layoutMarkers(ctx, mk);
    laid.forEach(function (m) {
      var laneY = m.lane === 0 ? 16 : 44;
      var boxY = laneY;
      var poleTop = boxY + 22;
      // 깃대
      ctx.strokeStyle = m.me ? "#ffd166" : "rgba(255, 246, 232, 0.8)";
      ctx.lineWidth = m.me ? 3 : 2;
      ctx.beginPath(); ctx.moveTo(m.poleX, poleTop); ctx.lineTo(m.poleX, TABLE.top); ctx.stroke();
      // 깃발
      ctx.fillStyle = m.me ? "#ffb703" : "#4ade80";
      ctx.beginPath(); ctx.moveTo(m.poleX, poleTop); ctx.lineTo(m.poleX + 10, poleTop + 5); ctx.lineTo(m.poleX, poleTop + 10); ctx.closePath(); ctx.fill();
      // 라벨 박스
      roundRect(ctx, m.boxX, boxY, m.boxW, 22, 8);
      ctx.fillStyle = m.me ? "rgba(255, 183, 3, 0.95)" : "rgba(18, 28, 22, 0.9)";
      ctx.fill();
      ctx.strokeStyle = m.me ? "#fff3c4" : "rgba(255, 246, 232, 0.55)"; ctx.lineWidth = 1.5; ctx.stroke();
      // 마커 포인터(삼각형)
      var tipX = clamp(m.poleX, m.boxX + 10, m.boxX + m.boxW - 10);
      ctx.fillStyle = m.me ? "rgba(255, 183, 3, 0.95)" : "rgba(18, 28, 22, 0.9)";
      ctx.beginPath(); ctx.moveTo(tipX - 5, boxY + 22); ctx.lineTo(tipX, boxY + 28); ctx.lineTo(tipX + 5, boxY + 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = m.me ? "#2a1a00" : "#fff6e8";
      ctx.font = "bold 11px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText((m.me ? "★ " : "") + m.label, m.boxX + m.boxW / 2, boxY + 11.5);
    });

    // 내 양 동전 위치
    var look = myLook();
    var coinCm = 0, coinAlpha = 1, coinScale = 1, coinAngle = 0, coinY = TABLE.top + (TABLE.bottom - TABLE.top) / 2;
    if (state.phase === "sliding" || state.phase === "falling") {
      var pos = coinPositionDuringAnim();
      coinCm = pos.cm;
      coinAngle = (coinCm / COIN_R);
      if (pos.falling) {
        coinScale = Math.max(0.2, 1 - pos.fallT * 0.8);
        coinAlpha = Math.max(0.15, 1 - pos.fallT * 0.9);
        coinY = coinY + pos.fallT * pos.fallT * 120;
        coinAngle += pos.fallT * 9;
      }
    } else if (state.phase === "result" && state.shot) {
      if (state.shot.fall) { coinCm = MAX_CM + 13; coinScale = 0.2; coinAlpha = 0.15; coinY += 120; coinAngle = 12; }
      else { coinCm = state.shot.cm; coinAngle = state.shot.cm / COIN_R; }
    } else if (state.phase === "armed") {
      coinCm = 0; coinAngle = 0;
    }
    var coinX = cmToX(coinCm);
    // 동전 그림자
    if (coinAlpha > 0.3) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.beginPath(); ctx.ellipse(coinX, coinY + COIN_R * 0.82 * coinScale, COIN_R * 0.95 * coinScale, COIN_R * 0.32 * coinScale, 0, 0, Math.PI * 2); ctx.fill();
    }
    drawSheepCoin(ctx, coinX, coinY, COIN_R, coinAngle, look, coinAlpha, coinScale);

    // 발사 대기 중 세기 표시 (동전 위 말풍선)
    if (state.phase === "armed") {
      var pwPct = Math.round(state.chargePower * 100);
      ctx.font = "bold 11px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(10, 12, 10, 0.72)";
      var label = state.charging ? ("세기 " + pwPct + "%") : "드래그 · Space · 튕기기!";
      var lw = markerBoxWidth(ctx, label);
      roundRect(ctx, clamp(coinX - lw / 2, 4, CW - lw - 4), TABLE.top + 18, lw, 20, 8);
      ctx.fill();
      ctx.fillStyle = "#ffe066";
      ctx.fillText(label, clamp(coinX, 4 + lw / 2, CW - lw / 2 - 4), TABLE.top + 28.5);
    }
    // 바닥 힌트 (바람)
    if (state.phase === "armed" || (state.shot && (state.phase === "sliding" || state.phase === "falling" || state.phase === "result"))) {
      var wv = state.phase === "armed" ? state.wind : (state.shot ? state.shot.wind : 0);
      ctx.font = "bold 11px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255, 224, 102, 0.85)";
      ctx.fillText(windHintText(wv), 12, CH - 12);
    }
  }

  // ---------- DOM 렌더 ----------
  function updateGauge() {
    var livePower = state.charging ? chargePowerNow() : state.chargePower;
    var pct = Math.round(clamp(livePower, 0, 1) * 100);
    var fill = el("coinflick-gauge-fill");
    if (fill && fill.style) fill.style.width = pct + "%";
    setText("coinflick-power", "세기 " + pct + "%");
  }
  function renderRanking() {
    var box = el("coinflick-rank");
    if (!box) return;
    box.innerHTML = "";
    var lb = leaderboard(nowMs()).slice(0, 5);
    if (lb.length === 0) {
      var empty = document.createElement("div");
      empty.className = "cf-rank-empty";
      empty.textContent = "아직 오늘 기록이 없어요. 첫 번째 주인공이 되어 보세요!";
      box.appendChild(empty);
      return;
    }
    lb.forEach(function (e) {
      var row = document.createElement("div");
      row.className = "cf-rank-row" + (e.me ? " me" : "");
      row.setAttribute("data-rank", String(e.rank));
      row.setAttribute("data-name", e.name);
      var no = document.createElement("span");
      no.className = "cf-rank-no";
      no.textContent = e.rank === 1 ? "🥇" : e.rank === 2 ? "🥈" : e.rank === 3 ? "🥉" : String(e.rank);
      var nm = document.createElement("span");
      nm.className = "cf-rank-name";
      nm.textContent = e.name + (e.me ? " (나)" : "");
      var cm = document.createElement("span");
      cm.className = "cf-rank-cm";
      cm.textContent = fmtCm(e.cm);
      var tr = document.createElement("span");
      tr.className = "cf-rank-try";
      tr.textContent = e.attempts + "회";
      row.appendChild(no); row.appendChild(nm); row.appendChild(cm); row.appendChild(tr);
      box.appendChild(row);
    });
  }
  function render() {
    if (!initialized) return;
    var now = nowMs();
    var cf = getCf();
    var cur = roundKeyFor(now);
    var inRound = (cf.roundKey === cur);
    var attempts = inRound ? (cf.attempts || 0) : 0;
    var best = inRound ? (cf.bestCm || 0) : 0;
    setText("coinflick-coins", "🪙 " + fmtNum(host && host.getCoins ? host.getCoins() : 0));
    setText("coinflick-round-label", "🪙 " + cur + " 라운드 · 매일 20:35 초기화 (" + fmtCountdown(nextResetMs(now) - now) + ")");
    // 바람 / 컨디션 힌트
    var condText = "🎲 도전을 시작하면 이번 판 바람이 공개돼요";
    if (state.phase === "armed") condText = "이번 판 " + windHintText(state.wind);
    else if (state.shot && (state.phase === "sliding" || state.phase === "falling" || state.phase === "result")) condText = "이번 판 " + windHintText(state.shot.wind);
    setText("coinflick-condition", condText);

    // 게이지
    updateGauge();

    // 도전 버튼 / 튕기기 버튼
    var btn = el("coinflick-attempt-btn");
    var lbBtn = el("coinflick-launch-btn");
    var note = el("coinflick-attempt-note");
    var info = buttonInfo(now);
    var busy = (state.phase === "armed" || state.phase === "sliding" || state.phase === "falling");
    if (btn) {
      if (state.phase === "armed") {
        btn.disabled = true;
        btn.textContent = "🎯 발사 대기 중! (아래에서 세기를 정해 튕기세요)";
      } else if (state.phase === "sliding" || state.phase === "falling") {
        btn.disabled = true;
        btn.textContent = "🪙 동전이 미끄러지는 중...";
      } else {
        btn.disabled = !!info.disabled;
        btn.textContent = info.text;
      }
    }
    if (lbBtn) lbBtn.classList.toggle("hidden", state.phase !== "armed");
    if (note) {
      if (info.maxed) note.textContent = maxedText(now);
      else if (state.phase === "armed") note.textContent = "🖱 드래그 · ⌨️ Space 누르고 떼기 · 🖐 [튕기기!] 버튼(누르고 떼기) — 게이지가 길수록 멀리!";
      else if (info.poor) note.textContent = "코인 부족: 다음 도전에 " + info.cost + "코인이 필요해요 (보유 " + info.coins + "코인)";
      else if (info.attempts === 1 && state.phase === "result") note.textContent = "한 번 더 도전하려면 " + COSTS[1] + "코인이 들어요!";
      else note.textContent = "1회차는 무료! 🔥 99.0~100.0cm 퍼펙트 샷은 즉시 +" + PERFECT_BONUS + "코인!";
    }

    // 결과 배너
    var banner = el("coinflick-result-banner");
    if (banner) {
      if (state.phase === "result" && state.banner) {
        banner.textContent = state.banner.text;
        banner.className = "cf-result-banner" + (state.banner.kind === "perfect" ? " perfect" : state.banner.kind === "fail" ? " fail" : "");
      } else {
        banner.className = "cf-result-banner hidden";
        banner.textContent = "";
      }
    }

    // 내 기록
    var myRec = el("coinflick-my-record");
    if (myRec) {
      var myTxt = best > 0 ? ("내 최고 기록: " + fmtCm(best) + " · 오늘 " + attempts + "/" + MAX_ATTEMPTS + "회 도전") : ("내 기록: 아직 없음 · 오늘 " + attempts + "/" + MAX_ATTEMPTS + "회 도전");
      myTxt += " · 내 닉네임 마커: " + myNick() + (best > 0 ? (" " + fmtCm(best)) : " (기록 없음)");
      myRec.textContent = myTxt;
    }

    renderRanking();
    draw();
    updateDots();
  }

  // ---------- 이벤트 ----------
  function isCoinflickVisible() {
    var gm = el("games-modal");
    var cfp = el("coinflick-modal");
    return !!(gm && !gm.classList.contains("hidden") && cfp && !cfp.classList.contains("hidden"));
  }
  function onKeyDown(ev) {
    if (!initialized || !isCoinflickVisible()) return;
    var k = (ev && (ev.code || ev.key)) || "";
    if (k !== "Space" && k !== " " && k !== "Spacebar") return;
    if (ev.preventDefault) ev.preventDefault();
    if (ev.repeat) return;
    if (state.phase !== "armed" || state.charging) return;
    beginCharge();
  }
  function onKeyUp(ev) {
    if (!initialized) return;
    var k = (ev && (ev.code || ev.key)) || "";
    if (k !== "Space" && k !== " " && k !== "Spacebar") return;
    if (!state.charging) return;
    if (ev.preventDefault) ev.preventDefault();
    releaseCharge();
  }
  function canvasLogicalPos(ev) {
    var cv = el("coinflick-canvas");
    var r = (cv && cv.getBoundingClientRect) ? cv.getBoundingClientRect() : { left: 0, top: 0, width: CW, height: CH };
    var w = r.width || CW, h = r.height || CH;
    return {
      x: ((Number(ev && ev.clientX) || 0) - (r.left || 0)) * (CW / w),
      y: ((Number(ev && ev.clientY) || 0) - (r.top || 0)) * (CH / h)
    };
  }
  function updateDragPower(p) {
    if (!state.drag) return;
    var d = Math.hypot(p.x - state.drag.startX, p.y - state.drag.startY);
    state.drag.power = clamp(d / DRAG_MAX_LOGICAL, 0, 1);
    state.chargePower = state.drag.power;
    updateGauge();
    draw();
  }
  function onCanvasDown(ev) {
    if (!initialized || state.phase !== "armed") return;
    if (ev && ev.preventDefault) ev.preventDefault();
    var p = canvasLogicalPos(ev);
    state.drag = { startX: p.x, startY: p.y, power: 0 };
    updateDragPower(p);
  }
  function onCanvasMove(ev) {
    if (!state.drag) return;
    if (ev && ev.preventDefault) ev.preventDefault();
    updateDragPower(canvasLogicalPos(ev));
  }
  function onCanvasUp(ev) {
    if (!state.drag) return;
    if (ev && ev.preventDefault) ev.preventDefault();
    var pw = state.drag.power;
    state.drag = null;
    if (pw >= 0.03) launch(pw);
    else { state.chargePower = 0; updateGauge(); render(); }
  }
  function bindEvents() {
    var bindClick = function (id, fn) {
      var b = el(id);
      if (b && b.addEventListener) b.addEventListener("click", function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); fn(ev); });
    };
    bindClick("coinflick-attempt-btn", function () { arm(); });
    var lbBtn = el("coinflick-launch-btn");
    if (lbBtn && lbBtn.addEventListener) {
      lbBtn.addEventListener("pointerdown", function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); beginCharge(); });
      lbBtn.addEventListener("pointerup", function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); releaseCharge(); });
      lbBtn.addEventListener("pointercancel", function () { cancelCharge(); });
      lbBtn.addEventListener("pointerleave", function () { if (state.charging) releaseCharge(); });
    }
    var cv = el("coinflick-canvas");
    if (cv && cv.addEventListener) {
      cv.addEventListener("pointerdown", function (ev) { onCanvasDown(ev); });
      cv.addEventListener("pointermove", function (ev) { onCanvasMove(ev); });
      cv.addEventListener("pointerup", function (ev) { onCanvasUp(ev); });
      cv.addEventListener("pointercancel", function () { state.drag = null; });
    }
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
    }
  }

  // ---------- 모듈 생명주기 ----------
  function open() {
    if (!initialized) return;
    if (host && typeof host.openGamesTab === "function") host.openGamesTab("coinflick");
    else if (host && host.openModal) host.openModal("games-modal");
    syncRound(nowMs());
    checkSettlement();
    render();
  }
  function close() {
    cancelCharge();
    if (host && typeof host.closeGamesModal === "function") host.closeGamesModal();
    else if (host && host.closeModal) host.closeModal("games-modal");
  }
  function onGamesTabChange(tab) {
    if (tab !== "coinflick") {
      if (state.charging) cancelCharge();
      if (state.drag) state.drag = null;
    }
  }
  function onRemoteUpdate() {
    if (!initialized) return;
    checkSettlement();
    render();
  }
  function tick() {
    if (!initialized) return;
    var changed = syncRound(nowMs());
    if (changed) { saveCf(); syncFrom(); }
    checkSettlement();
    if (isCoinflickVisible()) render();
    else updateDots();
  }
  function init(h) {
    if (initialized) return;
    host = h || {};
    bindEvents();
    initialized = true;
    try { var _rc = syncRound(nowMs()); if (_rc) { saveCf(); syncFrom(); } } catch (e) {}
    render();
    updateDots();
    try { if (typeof setInterval === "function") setInterval(function () { tick(); }, 30000); } catch (e) {}
    try {
      Promise.resolve().then(function () {
        try { checkSettlement(); } catch (e) {}
        updateDots();
      });
    } catch (e) {}
  }

  // ---------- 테스트/디버그 훅 ----------
  function _test() {
    return {
      VERSION: VERSION,
      MAX_ATTEMPTS: MAX_ATTEMPTS,
      COSTS: COSTS,
      BASE_COINS: BASE_COINS, BASE_XP: BASE_XP,
      PERFECT_MIN: PERFECT_MIN, PERFECT_MAX: PERFECT_MAX, PERFECT_BONUS: PERFECT_BONUS,
      WIND_MAX: WIND_MAX, FRICTION_A: FRICTION_A, CHARGE_MS: CHARGE_MS,
      SETTLE_REWARDS: SETTLE_REWARDS,
      ROUND_SPLIT_MS: ROUND_SPLIT_MS,
      roundKeyFor: roundKeyFor,
      roundEndsAtMs: roundEndsAtMs,
      nextResetMs: nextResetMs,
      kstDayInfo: kstDayInfo,
      addDaysKey: addDaysKey,
      resetDayLabel: resetDayLabel,
      maxedText: maxedText,
      normalize: normalize,
      merge: merge,
      simulateShot: simulateShot,
      powerToDistance: powerToDistance,
      rollWind: rollWind,
      windHintText: windHintText,
      buttonInfo: buttonInfo,
      attemptCost: attemptCost,
      leaderboard: leaderboard,
      markers: markers,
      rankingForRound: rankingForRound,
      checkSettlement: checkSettlement,
      hasNotify: hasNotify,
      open: open,
      close: close,
      render: render,
      tick: tick,
      arm: arm,
      launch: launch,
      beginCharge: beginCharge,
      releaseCharge: releaseCharge,
      cancelCharge: cancelCharge,
      finishShot: finishShot,
      isOpen: isCoinflickVisible,
      state: function () { return JSON.parse(JSON.stringify({ phase: state.phase, charging: state.charging, chargePower: state.charging ? chargePowerNow() : state.chargePower, wind: state.wind, shot: state.shot, banner: state.banner, animDur: state.animDur, animElapsed: animElapsed() })); },
      now: nowMs,
      setClock: function (ms) { clockOverride = (ms === null || ms === undefined) ? null : ms; },
      setRng: function (fn) { rngOverride = (typeof fn === "function") ? fn : null; },
      // 테스트 편의: arm + 발사(power, wind 고정)
      flickAt: function (power, wind) {
        if (state.phase !== "armed") { if (!arm()) return null; }
        if (typeof wind === "number") state.wind = clamp(wind, -WIND_MAX, WIND_MAX);
        return launch(power);
      },
      chargeTo: function (power) {
        if (state.phase !== "armed") { if (!arm()) return false; }
        if (!state.charging) beginCharge();
        var pw = clamp(Number(power) || 0, 0, 1);
        state.chargeStart = nowMs() - pw * CHARGE_MS;
        state.chargePower = pw;
        updateGauge();
        return true;
      },
      advance: function (ms) { testExtraMs += Math.max(0, Number(ms) || 0); stepAnim(); return animElapsed(); },
      finishAnim: function () { testExtraMs = Math.max(testExtraMs, state.animDur + 1); if (state.phase === "sliding" || state.phase === "falling") finishShot(); return JSON.parse(JSON.stringify(state.banner)); },
      resetStateForTest: function () { resetShotState(); testExtraMs = 0; animGen++; animQueued = false; }
    };
  }

  window.CoinFlick = {
    VERSION: VERSION,
    init: init,
    open: open,
    close: close,
    render: render,
    tick: tick,
    hasNotify: hasNotify,
    onRemoteUpdate: onRemoteUpdate,
    onGamesTabChange: onGamesTabChange,
    checkSettlement: checkSettlement,
    normalize: normalize,
    merge: merge,
    roundKeyFor: roundKeyFor,
    leaderboard: leaderboard,
    markers: markers,
    _test: _test()
  };
})();
