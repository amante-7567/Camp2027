/* =========================================================
 * 우리만의 3D 캠핑장 아지트 v8.3 · ⚽ 승부예측 (predictions.js)
 *   - EPL(프리미어리그) · 라리가 1부 순위 기반 차등 배당
 *   - 경기 시작 10분 전 자동 마감 · 무료(0) / 20 / 50 / 100 / 200 / 🔥 올인(최대 1,000코인) 베팅
 *   - 100코인 이상·올인은 인라인 확인 팝업("정말 N코인을 걸까요? 실패 시 전액 소멸!")으로 오터치 방지
 *   - FINISHED 경기 자동 정산(유저별 settled 멱등) · 적중 시 채팅 축하 로그(채팅 전용 — 게시판에는 사용자 글만) · 정산 결과 자동 알림 팝업(중복 방지 키)
 *   - 친구 분포(승 N · 무 N · 패 N) · 랭킹(적중 수·적중률·획득 코인·연승) · 칭호 [🔮 축구 도사]
 *   - 🛠️ 관리 탭: 수동 경기 추가 · 결과 입력(로컬 + camp_state.manual_matches)
 *   - Supabase 신규 테이블(camp_match_picks) 미적용(404/42P01) 시 '로컬 모드' 폴백 (v8.2: 개발용 문구 정리)
 *   - 일정: matches.json 자동 로드(fetch 불가/실패 시 내장 샘플 사용 · source==="sample" 이면 "샘플 일정" 배지 ·
 *           source==="espn" 이면 "실시간 일정 (ESPN)" 배지)
 *   - v8.1 카드 UX: ① 승무패 선택(큼직한 둥근 사각 카드 · 선택 시 초록/시안 강조 · 배당 수치 강조) ↔
 *                   구분선 · ② 베팅 코인 (선택 · 미선택 시 무료)(작은 알약(pill) 칩 · 골드/앰버 강조 · 올인 주황-빨강 그라데이션) 분리
 *   - v8.2: 🍀 예측 · 로또 통합 허브(내부 탭 전환)로 열림 · 일일 미션 '예측·로또·동전치기 1회' 연동
 * ========================================================= */
(function () {
  "use strict";

  var TITLE_ID = "footballGuru";
  var LOCK_BEFORE_MS = 10 * 60 * 1000; // 경기 시작 10분 전 마감
  var ALLIN_CAP = 1000;                 // 🔥 올인 최대 상한
  var HIGH_BET = 100;                   // 100코인 이상 = 고액 베팅(확인 팝업 + 대박 연출)
  var HIGH_ODDS = 2.2;                  // 2.2x 이상 = 고배당 적중 박제
  var PICKS_KEY = "camp_v8_match_picks";
  var MANUAL_KEY = "camp_v8_manual_matches";
  var PICK_KEYS = ["HOME_TEAM", "DRAW", "AWAY_TEAM"];
  var PICK_LABELS = { HOME_TEAM: "홈 승", DRAW: "무", AWAY_TEAM: "원정 승" };
  var ODDS_FIELD = { HOME_TEAM: "home", DRAW: "draw", AWAY_TEAM: "away" };
  var BET_OPTIONS = [
    { key: "0", label: "무료 0" },
    { key: "20", label: "20" },
    { key: "50", label: "50" },
    { key: "100", label: "100" },
    { key: "200", label: "200" },
    { key: "allin", label: "🔥 올인" }
  ];

  // matches.json 을 불러올 수 없을 때(로컬 파일/테스트) 사용하는 내장 샘플 (matches.json 과 동일 내용)
  var FALLBACK_MATCHES = {
    source: "sample",
    updatedAt: "2026-12-28T12:00:00.000Z",
    leagues: { PL: { name: "Premier League", short: "EPL" }, PD: { name: "LaLiga", short: "라리가" } },
    standings: {},
    matches: [
      { id: "PL-1001", league: "PL", leagueName: "EPL", home: "Arsenal", away: "Everton", homeKo: "아스널", awayKo: "에버턴", homeRank: 1, awayRank: 11, kickoff: "2026-12-27T14:00:00Z", status: "FINISHED", homeScore: 3, awayScore: 0, winner: "HOME_TEAM", odds: { home: 1.1, draw: 2.0, away: 2.8 } },
      { id: "PL-1002", league: "PL", leagueName: "EPL", home: "Manchester City", away: "Newcastle United", homeKo: "맨체스터 시티", awayKo: "뉴캐슬", homeRank: 2, awayRank: 7, kickoff: "2026-12-27T17:30:00Z", status: "FINISHED", homeScore: 1, awayScore: 1, winner: "DRAW", odds: { home: 1.3, draw: 1.9, away: 2.2 } },
      { id: "PL-1003", league: "PL", leagueName: "EPL", home: "Arsenal", away: "Manchester United", homeKo: "아스널", awayKo: "맨체스터 유나이티드", homeRank: 1, awayRank: 4, kickoff: "2026-12-30T20:00:00Z", status: "SCHEDULED", homeScore: null, awayScore: null, winner: null, odds: { home: 1.4, draw: 1.8, away: 1.9 } },
      { id: "PL-1004", league: "PL", leagueName: "EPL", home: "Chelsea", away: "Liverpool", homeKo: "첼시", awayKo: "리버풀", homeRank: 5, awayRank: 3, kickoff: "2026-12-31T17:30:00Z", status: "SCHEDULED", homeScore: null, awayScore: null, winner: null, odds: { home: 1.5, draw: 1.9, away: 1.5 } },
      { id: "PD-2001", league: "PD", leagueName: "라리가", home: "Real Madrid CF", away: "Sevilla FC", homeKo: "레알 마드리드", awayKo: "세비야", homeRank: 2, awayRank: 14, kickoff: "2026-12-26T20:00:00Z", status: "FINISHED", homeScore: 2, awayScore: 0, winner: "HOME_TEAM", odds: { home: 1.0, draw: 2.1, away: 3.0 } },
      { id: "PD-2002", league: "PD", leagueName: "라리가", home: "FC Barcelona", away: "Villarreal CF", homeKo: "바르셀로나", awayKo: "비야레알", homeRank: 1, awayRank: 5, kickoff: "2026-12-27T20:00:00Z", status: "FINISHED", homeScore: 3, awayScore: 2, winner: "HOME_TEAM", odds: { home: 1.3, draw: 1.8, away: 2.0 } },
      { id: "PD-2003", league: "PD", leagueName: "라리가", home: "Club Atlético de Madrid", away: "Real Madrid CF", homeKo: "아틀레티코 마드리드", awayKo: "레알 마드리드", homeRank: 3, awayRank: 2, kickoff: "2026-12-30T19:00:00Z", status: "SCHEDULED", homeScore: null, awayScore: null, winner: null, odds: { home: 1.5, draw: 1.9, away: 1.5 } },
      { id: "PD-2004", league: "PD", leagueName: "라리가", home: "FC Barcelona", away: "Real Betis Balompié", homeKo: "바르셀로나", awayKo: "레알 베티스", homeRank: 1, awayRank: 6, kickoff: "2027-01-01T19:00:00Z", status: "SCHEDULED", homeScore: null, awayScore: null, winner: null, odds: { home: 1.3, draw: 1.9, away: 2.2 } }
    ]
  };
  var host = null;
  var initialized = false;
  var clockOverride = null;
  var refreshTimer = null;

  var state = {
    matchesData: FALLBACK_MATCHES,
    manual: { matches: [], results: {} },
    picks: {},          // "matchId|playerId" -> pick row
    drafts: {},         // matchId -> { pick, betKey }
    tab: "list",        // list | mine | rank | admin
    league: "ALL",      // ALL | PL | PD
    adminLeague: "PL",
    pendingConfirm: null,
    dbMode: "idle",     // idle | live | local
    localReason: "",
    settling: {}
  };

  // ---------- helpers ----------
  function nowMs() { return clockOverride !== null ? clockOverride : Date.now(); }
  function el(id) { return document.getElementById(id); }
  function setText(id, t) { var e = el(id); if (e && e.textContent !== t) e.textContent = t; }
  function show(id, on) { var e = el(id); if (e) e.classList.toggle("hidden", !on); }
  function mk(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined && txt !== null) e.textContent = txt;
    return e;
  }
  function r1(x) { return Math.round((Number(x) || 0) * 10) / 10; }
  function fmtX(x) { return r1(x).toFixed(1) + "x"; }
  function fmtNum(n) { return String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function normNick(s) { return String(s == null ? "" : s).trim().toLowerCase().replace(/\s+/g, " "); }
  function clampRank(r) {
    var n = Math.floor(Number(r));
    if (!isFinite(n) || n < 1) return 10;
    return Math.min(20, n);
  }
  function validPick(p) { return p === "HOME_TEAM" || p === "DRAW" || p === "AWAY_TEAM"; }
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
  function isMine(p) {
    if (!p) return false;
    if (p.player_id === myPid()) return true;
    var mn = normNick(myNick());
    return !!mn && mn !== "캠퍼" && normNick(p.name) === mn;
  }

  // ---------- 순위 기반 차등 배당 (fetch-matches.mjs 와 동일 규칙) ----------
  function computeOdds(homeRank, awayRank) {
    var hr = clampRank(homeRank), ar = clampRank(awayRank);
    var gap = ar - hr, abs = Math.abs(gap);
    if (abs <= 2) return { home: 1.5, draw: 1.9, away: 1.5 };
    var draw = r1(1.7 + Math.min(0.5, abs * 0.03));
    var fav = r1(Math.max(1.0, 1.4 - (abs - 2) * 0.04));
    var dog = r1(Math.min(3.0, 1.8 + (abs - 2) * 0.12));
    return gap > 0 ? { home: fav, draw: draw, away: dog } : { home: dog, draw: draw, away: fav };
  }
  function oddsOf(m) {
    var o = m && m.odds;
    if (o && typeof o.home === "number" && typeof o.draw === "number" && typeof o.away === "number" &&
      o.home >= 1 && o.draw >= 1 && o.away >= 1) {
      return { home: r1(o.home), draw: r1(o.draw), away: r1(o.away) };
    }
    return computeOdds(m && m.homeRank, m && m.awayRank);
  }
  function multFor(m, pickKey) {
    if (!validPick(pickKey)) return 1;
    var o = oddsOf(m);
    return r1(o[ODDS_FIELD[pickKey]] || 1);
  }

  // ---------- team names / time formatting (KST) ----------
  function teamName(m, side) {
    var ko = side === "home" ? m.homeKo : m.awayKo;
    if (ko) return ko;
    return (side === "home" ? m.home : m.away) || (side === "home" ? "홈팀" : "원정팀");
  }
  function matchTitle(m) { return teamName(m, "home") + " vs " + teamName(m, "away"); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function kstParts(ms) {
    var d = new Date(ms + 9 * 3600 * 1000);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay() };
  }
  var DOW = ["일", "월", "화", "수", "목", "금", "토"];
  function fmtKickoff(iso) {
    var ms = Date.parse(iso);
    if (!isFinite(ms)) return "시간 미정";
    var p = kstParts(ms);
    return p.mo + "." + p.d + " (" + DOW[p.dow] + ") " + pad2(p.h) + ":" + pad2(p.mi) + " KST";
  }
  function fmtRemain(ms) {
    if (ms <= 0) return "00:00";
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), mi = Math.floor((s % 3600) / 60), ss = s % 60;
    if (d > 0) return d + "일 " + pad2(h) + ":" + pad2(mi);
    if (h > 0) return pad2(h) + ":" + pad2(mi) + ":" + pad2(ss);
    return pad2(mi) + ":" + pad2(ss);
  }

  // ---------- matches ----------
  function applyResult(m) {
    var w = state.manual.results && state.manual.results[m.id];
    if (validPick(w)) {
      var c = {};
      for (var k in m) if (Object.prototype.hasOwnProperty.call(m, k)) c[k] = m[k];
      c.status = "FINISHED"; c.winner = w; c.manualResult = true;
      if (c.homeScore === undefined) c.homeScore = null;
      if (c.awayScore === undefined) c.awayScore = null;
      return c;
    }
    return m;
  }
  function effectiveMatches() {
    var out = [];
    var base = (state.matchesData && Array.isArray(state.matchesData.matches)) ? state.matchesData.matches : [];
    base.forEach(function (m) { if (m && m.id) out.push(applyResult(m)); });
    (state.manual.matches || []).forEach(function (m) { if (m && m.id && !out.some(function (x) { return x.id === m.id; })) out.push(applyResult(m)); });
    return out;
  }
  function matchById(id) {
    var list = effectiveMatches();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function kickoffMs(m) { var t = Date.parse(m && m.kickoff); return isFinite(t) ? t : NaN; }
  function isLocked(m, now) {
    if (!m) return true;
    if (m.status === "FINISHED" || m.status === "IN_PLAY" || m.status === "POSTPONED") return true;
    var ko = kickoffMs(m);
    if (!isFinite(ko)) return true;
    return now >= ko - LOCK_BEFORE_MS;
  }
  function statusInfo(m, now) {
    if (m.status === "FINISHED") return { cls: "finished", text: "종료" };
    if (m.status === "IN_PLAY") return { cls: "live", text: "경기 중" };
    if (m.status === "POSTPONED") return { cls: "locked", text: "연기" };
    var ko = kickoffMs(m);
    if (!isFinite(ko)) return { cls: "locked", text: "시간 미정" };
    if (now >= ko - LOCK_BEFORE_MS) return { cls: "locked", text: "🔒 마감" };
    return { cls: "open", text: "⏳ 마감까지 " + fmtRemain(ko - LOCK_BEFORE_MS - now) };
  }

  // ---------- local storage ----------
  function loadLocalPicks() {
    var arr = [];
    try { arr = JSON.parse(localStorage.getItem(PICKS_KEY) || "[]"); } catch (e) { arr = []; }
    if (!Array.isArray(arr)) arr = [];
    arr.forEach(function (p) {
      if (!p || !p.match_id || !p.player_id) return;
      var key = pickKey(p.match_id, p.player_id);
      if (!state.picks[key]) state.picks[key] = normalizePick(p);
    });
  }
  function saveLocalPicks() {
    try {
      var out = [];
      Object.keys(state.picks).forEach(function (k) { out.push(state.picks[k]); });
      localStorage.setItem(PICKS_KEY, JSON.stringify(out));
    } catch (e) {}
  }
  function loadLocalManual() {
    var obj = null;
    try { obj = JSON.parse(localStorage.getItem(MANUAL_KEY) || "null"); } catch (e) { obj = null; }
    if (obj && typeof obj === "object") {
      state.manual.matches = Array.isArray(obj.matches) ? obj.matches : [];
      state.manual.results = (obj.results && typeof obj.results === "object") ? obj.results : {};
    }
  }
  function saveLocalManual() {
    try { localStorage.setItem(MANUAL_KEY, JSON.stringify(state.manual)); } catch (e) {}
  }
  function pickKey(matchId, pid) { return String(matchId) + "|" + String(pid); }
  function normalizePick(p) {
    return {
      match_id: String(p.match_id),
      player_id: String(p.player_id),
      name: String(p.name || "캠퍼").slice(0, 10),
      pick: validPick(p.pick) ? p.pick : "HOME_TEAM",
      bet: Math.max(0, Math.floor(Number(p.bet) || 0)),
      all_in: !!p.all_in,
      odds: Number(p.odds) || 1.5,
      settled: !!p.settled,
      won: (p.won === true) ? true : (p.won === false ? false : null),
      payout: Math.max(0, Math.floor(Number(p.payout) || 0)),
      xp: Math.max(0, Math.floor(Number(p.xp) || 0)),
      created_at: p.created_at || new Date(nowMs()).toISOString(),
      settled_at: p.settled_at || null
    };
  }
  function mergePicks(rows) {
    (rows || []).forEach(function (r) {
      if (!r || !r.match_id || !r.player_id) return;
      var row = normalizePick(r);
      var key = pickKey(row.match_id, row.player_id);
      var prev = state.picks[key];
      if (!prev) { state.picks[key] = row; return; }
      // 로컬에서 이미 정산(settled)했으면 로컬 정산 결과를 우선 보존 (중복 지급 방지)
      if (prev.settled && !row.settled) return;
      state.picks[key] = row;
    });
  }
  function myPickFor(matchId) {
    var out = null;
    Object.keys(state.picks).forEach(function (k) {
      var p = state.picks[k];
      if (p.match_id === matchId && isMine(p)) out = p;
    });
    return out;
  }

  // ---------- Supabase bridge (없거나 테이블 미적용이면 로컬 폴백) ----------
  function getDb() {
    try {
      var db = window.__CAMP_DB__;
      return (db && typeof db.from === "function") ? db : null;
    } catch (e) { return null; }
  }
  function isMissingTable(res) {
    if (!res) return false;
    var err = res.error || res;
    if (!err || typeof err !== "object") return false;
    var code = String(err.code || "");
    var status = Number(err.status || res.status || 0);
    var msg = String(err.message || err.details || err.hint || "");
    if (code === "42P01" || code === "404" || code === "PGRST205" || code === "PGRST204") return true;
    if (status === 404) return true;
    return /does not exist|Could not find the table|relation .* does not exist|schema cache/i.test(msg);
  }
  function runQuery(promiseLike) {
    try {
      if (promiseLike && typeof promiseLike.then === "function") {
        return Promise.resolve(promiseLike).then(function (res) { return res || { data: null, error: null }; },
          function (e) { return { data: null, error: e || { message: "network error" } }; });
      }
    } catch (e) { return Promise.resolve({ data: null, error: e }); }
    return Promise.resolve({ data: null, error: null });
  }
  function selectTable(table) {
    var db = getDb();
    if (!db) return Promise.resolve({ data: null, error: { code: "NO_DB", message: "no db" }, noDb: true });
    try { return runQuery(db.from(table).select("*")); }
    catch (e) { return Promise.resolve({ data: null, error: e }); }
  }
  function setLocal(reason) {
    state.dbMode = "local";
    state.localReason = reason || "missing-table";
    updateBadges();
  }
  function setLive() {
    state.dbMode = "live";
    state.localReason = "";
    updateBadges();
  }
  function refreshFromDb() {
    var db = getDb();
    if (!db) {
      setLocal("no-db");
      loadLocalPicks();
      return Promise.resolve({ mode: "local" });
    }
    return selectTable("camp_match_picks").then(function (res) {
      if (res && res.noDb) { setLocal("no-db"); loadLocalPicks(); return { mode: "local" }; }
      if (res && res.error && isMissingTable(res)) {
        setLocal("missing-table");
        loadLocalPicks();
        return { mode: "local", error: res.error };
      }
      if (res && res.error) return { mode: state.dbMode, error: res.error };
      var rows = (res && Array.isArray(res.data)) ? res.data : [];
      mergePicks(rows);
      saveLocalPicks();
      setLive();
      return loadManualFromDb().then(function () { return { mode: "live", rows: rows.length }; });
    });
  }
  function upsertPickDb(row) {
    var db = getDb();
    if (!db) { setLocal("no-db"); return Promise.resolve({ error: { code: "NO_DB" } }); }
    try {
      return runQuery(db.from("camp_match_picks").upsert(row, { onConflict: "match_id,player_id" })).then(function (res) {
        if (res && res.error && isMissingTable(res)) setLocal("missing-table");
        return res;
      });
    } catch (e) { return Promise.resolve({ error: e }); }
  }
  function updatePickDb(row) {
    var db = getDb();
    if (!db || state.dbMode === "local") return Promise.resolve({ error: null });
    try {
      var q = db.from("camp_match_picks")
        .update({ settled: true, won: row.won, payout: row.payout, xp: row.xp, settled_at: row.settled_at })
        .eq("match_id", row.match_id).eq("player_id", row.player_id).eq("settled", false);
      return runQuery(q);
    } catch (e) { return Promise.resolve({ error: e }); }
  }

  // camp_state.manual_matches (없는 컬럼/테이블이어도 승부예측은 계속 동작 · 로컬만 유지)
  function manualDbNote(t) { var e = el("predictions-admin-hint"); if (e && t !== undefined) e.textContent = t; }
  function loadManualFromDb() {
    var db = getDb();
    if (!db) return Promise.resolve({ ok: false });
    try {
      return runQuery(db.from("camp_state").select("*").eq("id", 1).maybeSingle()).then(function (res) {
        if (res && res.data && res.data.manual_matches && typeof res.data.manual_matches === "object") {
          var mm = res.data.manual_matches;
          var arr = Array.isArray(mm.matches) ? mm.matches : [];
          arr.forEach(function (m) {
            if (!m || !m.id) return;
            if (!state.manual.matches.some(function (x) { return x.id === m.id; })) state.manual.matches.push(m);
          });
          if (mm.results && typeof mm.results === "object") {
            Object.keys(mm.results).forEach(function (k) {
              if (validPick(mm.results[k]) && !state.manual.results[k]) state.manual.results[k] = mm.results[k];
            });
          }
          saveLocalManual();
          manualDbNote("🛠️ 실시간 연동됨 — 친구 화면에도 수동 경기·결과가 공유됩니다.");
          return { ok: true };
        }
        return { ok: true, empty: true };
      });
    } catch (e) { return Promise.resolve({ ok: false, error: e }); }
  }
  function syncManualToDb() {
    var db = getDb();
    if (!db || state.dbMode === "local") { manualDbNote("🛠️ 로컬 모드 — 수동 경기·결과가 이 기기에만 저장됩니다."); return Promise.resolve(false); }
    try {
      return runQuery(db.from("camp_state").upsert({ id: 1, manual_matches: state.manual })).then(function (res) {
        if (res && res.error) { manualDbNote("🛠️ 저장 실패 — 이 기기에만 저장됩니다."); return false; }
        manualDbNote("🛠️ 실시간 연동됨 — 친구 화면에도 수동 경기·결과가 공유됩니다.");
        return true;
      });
    } catch (e) { manualDbNote("🛠️ 저장 실패 — 이 기기에만 저장됩니다."); return Promise.resolve(false); }
  }

  // ---------- peer broadcast ----------
  function sendPeer(kind, extra) {
    try {
      if (typeof window.__CAMP_SEND_V8__ === "function") {
        var payload = { app: "predictions", kind: kind };
        if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) payload[k] = extra[k];
        window.__CAMP_SEND_V8__(payload);
      }
    } catch (e) {}
  }
  function scheduleRefresh() {
    try {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(function () { refreshTimer = null; ensureData(); }, 300);
    } catch (e) {}
  }
  function onPeerEvent(p) {
    if (!p || typeof p !== "object") return false;
    if (p.kind === "pick" && p.row) {
      var row = normalizePick(p.row);
      if (row.player_id === myPid()) return false;
      mergePicks([row]); saveLocalPicks(); render(); updateDots();
      return true;
    }
    if (p.kind === "settle") { scheduleRefresh(); return true; }
    if (p.kind === "manual") { loadManualFromDb().then(function () { settleFinished(); render(); }); return true; }
    return false;
  }

  // ---------- pick submission ----------
  function coinsNow() {
    try { return host && typeof host.getCoins === "function" ? Math.max(0, Math.floor(Number(host.getCoins()) || 0)) : 0; } catch (e) { return 0; }
  }
  function betAmountOf(betKey, coins) {
    if (betKey === "allin") return Math.min(Math.max(0, Math.floor(coins)), ALLIN_CAP);
    var n = Math.floor(Number(betKey) || 0);
    if (n < 0) n = 0;
    return n;
  }
  function betLabelOf(p) {
    if (p.all_in) return "🔥 올인 " + fmtNum(p.bet) + "코인";
    return p.bet > 0 ? fmtNum(p.bet) + "코인" : "무료";
  }
  function draftFor(matchId) {
    if (!state.drafts[matchId]) state.drafts[matchId] = { pick: null, betKey: "0" };
    return state.drafts[matchId];
  }

  function submitPick(matchId, pickKey, betKey, confirmOk) {
    var now = nowMs();
    var m = matchById(matchId);
    if (!m) { toast("경기를 찾을 수 없어요."); return false; }
    if (!validPick(pickKey)) { toast("홈 승 / 무 / 원정 승 중 하나를 선택해 주세요!"); return false; }
    if (myPickFor(matchId)) { toast("이미 이 경기에 예측을 제출했어요! (경기당 1회)"); return false; }
    if (isLocked(m, now)) { toast("⏰ 마감된 경기예요! (경기 시작 10분 전 마감)"); return false; }
    var coins = coinsNow();
    var bet = betAmountOf(betKey, coins);
    var allIn = betKey === "allin";
    if (allIn && coins <= 0) { toast("🪙 코인이 없어 🔥 올인을 할 수 없어요!"); return false; }
    if (bet > 0 && coins < bet) { toast("🪙 코인이 부족해요! (보유 " + fmtNum(coins) + "코인)"); return false; }
    if (bet >= HIGH_BET && !confirmOk) {
      state.pendingConfirm = { matchId: matchId, pick: pickKey, betKey: betKey, bet: bet, allIn: allIn };
      renderConfirm();
      renderList();
      return "confirm";
    }
    state.pendingConfirm = null;
    renderConfirm();
    if (bet > 0) {
      var spent = host && typeof host.spendCoins === "function" ? host.spendCoins(bet) : false;
      if (!spent) { toast("🪙 코인이 부족해요!"); return false; }
    }
    var mult = multFor(m, pickKey);
    var row = normalizePick({
      match_id: matchId, player_id: myPid(), name: myNick(), pick: pickKey,
      bet: bet, all_in: allIn, odds: mult, settled: false, won: null, payout: 0, xp: 0,
      created_at: new Date(now).toISOString()
    });
    state.picks[pickKeyOfRow(row)] = row;
    delete state.drafts[matchId];
    saveLocalPicks();
    upsertPickDb(row);
    sendPeer("pick", { row: row });
    try { if (host && host.sync) host.sync(); } catch (e) {}
    toast((bet > 0 ? "🔥 " + fmtNum(bet) + "코인 베팅 완료! " : "⚽ 무료 예측 완료! ") + matchTitle(m) + " → " + PICK_LABELS[pickKey] + " (" + fmtX(mult) + ")");
    try { if (host && typeof host.trackMission === "function") host.trackMission("predict"); } catch (e) {}
    render();
    updateDots();
    return true;
  }
  function pickKeyOfRow(row) { return pickKey(row.match_id, row.player_id); }

  function confirmPending(ok) {
    var pc = state.pendingConfirm;
    state.pendingConfirm = null;
    renderConfirm();
    if (!ok || !pc) { render(); return false; }
    return submitPick(pc.matchId, pc.pick, pc.betKey, true);
  }

  // ---------- settlement (멱등: 유저별 settled 1회) ----------
  function settleFinished() {
    var now = nowMs();
    var list = effectiveMatches();
    var byId = {};
    list.forEach(function (m) { byId[m.id] = m; });
    var results = [];
    Object.keys(state.picks).forEach(function (key) {
      var p = state.picks[key];
      if (!p || p.settled || !isMine(p)) return;
      var m = byId[p.match_id];
      if (!m || m.status !== "FINISHED" || !validPick(m.winner)) return;
      if (state.settling[key]) return;
      state.settling[key] = true;
      var won = p.pick === m.winner;
      var bet = Math.max(0, Math.floor(Number(p.bet) || 0));
      var mult = Number(p.odds) || 1;
      var payout = 0, xp = 0;
      if (won) {
        payout = bet > 0 ? Math.round(bet * mult) : Math.round(20 * mult);
        xp = bet > 0 ? Math.round(30 * mult) : Math.round(25 * mult);
      } else {
        payout = 0;
        xp = bet > 0 ? 5 : 0;
      }
      p.settled = true; p.won = won; p.payout = payout; p.xp = xp;
      p.settled_at = new Date(now).toISOString();
      delete state.settling[key];
      if (payout > 0 && host && host.addCoins) { try { host.addCoins(payout); } catch (e) {} }
      if (xp > 0 && host && host.grantXP) { try { host.grantXP(xp); } catch (e) {} }
      updatePickDb(p);
      results.push({ pick: p, match: m, won: won, payout: payout, xp: xp, highBet: (bet >= HIGH_BET || p.all_in), highOdds: mult >= HIGH_ODDS });
    });
    if (results.length > 0) {
      saveLocalPicks();
      feedbackForResults(results);
      try { if (host && host.sync) host.sync(); } catch (e) {}
      try { if (host && host.checkTitles) host.checkTitles(); } catch (e) {}
      sendPeer("settle");
    }
    return results;
  }
  // v8.2: 정산 결과 — 새로 확정된 건만 1회 알림(중복 방지 키) · 적중(코인 획득) 시 채팅에만 축하 로그 · 팝업/토스트 알림
  function feedbackForResults(results) {
    var noticeItems = [];
    results.forEach(function (r) {
      var p = r.pick, m = r.match;
      var title = matchTitle(m);
      var label = PICK_LABELS[p.pick];
      var nkey = "pred:" + p.match_id + ":" + (p.settled_at || "settled");
      var already = false;
      try { if (host && typeof host.hasNotice === "function") already = !!host.hasNotice(nkey); } catch (e) {}
      if (already) return;
      try { if (host && typeof host.markNotice === "function") host.markNotice(nkey); } catch (e) {}
      var detail;
      if (r.won) {
        if (r.highBet) {
          var big = "🔥 [대박 적중!] " + p.name + " · " + title + " " + label + (p.all_in ? " · 🔥올인 " : " · ") + fmtNum(p.bet) + "코인 베팅 → +" + fmtNum(r.payout) + "코인 · +" + r.xp + "XP! (" + fmtX(p.odds) + ")";
          toast("🔥🔥 대박 적중!! +" + fmtNum(r.payout) + "코인 · +" + r.xp + "XP (" + fmtX(p.odds) + ")");
          if (host && host.sfx) { try { host.sfx("fanfare"); } catch (e) {} }
          if (host && host.fireworkShow) { try { host.fireworkShow(4500); } catch (e) {} }
          if (host && host.postBoast) { try { host.postBoast(big, p.name); } catch (e) {} }
          detail = "🔥 대박 적중! " + title + " " + label + (p.all_in ? " · 🔥올인 " : " · ") + fmtNum(p.bet) + "코인 베팅 → +" + fmtNum(r.payout) + "코인 · +" + r.xp + "XP (" + fmtX(p.odds) + ")";
        } else if (r.highOdds) {
          var hi = "🎯 [역배 적중!] " + p.name + " · " + title + " " + label + " (" + fmtX(p.odds) + ") → +" + fmtNum(r.payout) + "코인 · +" + r.xp + "XP!";
          toast("🎯 역배 적중!! +" + fmtNum(r.payout) + "코인 · +" + r.xp + "XP (" + fmtX(p.odds) + ")");
          if (host && host.sfx) { try { host.sfx("fanfare"); } catch (e) {} }
          if (host && host.fireworkShow) { try { host.fireworkShow(3000); } catch (e) {} }
          if (host && host.postBoast) { try { host.postBoast(hi, p.name); } catch (e) {} }
          detail = "🎯 역배 적중! " + title + " " + label + " (" + fmtX(p.odds) + ") → +" + fmtNum(r.payout) + "코인 · +" + r.xp + "XP";
        } else {
          var congrats = "🎯 [승부예측 적중!] " + p.name + " · " + title + " " + label + " → +" + fmtNum(r.payout) + "코인 · +" + r.xp + "XP";
          toast("🎯 적중! " + title + " " + label + " → +" + fmtNum(r.payout) + "코인 · +" + r.xp + "XP");
          if (host && host.sfx) { try { host.sfx("coin"); } catch (e) {} }
          if (host && host.fireworkShow) { try { host.fireworkShow(3000); } catch (e) {} }
          if (host && host.postBoast) { try { host.postBoast(congrats, p.name); } catch (e) {} }
          detail = "🎯 적중! " + title + " " + label + " → +" + fmtNum(r.payout) + "코인 · +" + r.xp + "XP";
        }
      } else if (p.bet > 0) {
        toast("😢 빗나갔어요… " + title + " " + label + " · 베팅 " + fmtNum(p.bet) + "코인 소멸 (+5 XP 위로)");
        detail = "😢 빗나감 · " + title + " " + label + " · 베팅 " + fmtNum(p.bet) + "코인 소멸 (+5 XP 위로)";
      } else {
        toast("😢 빗나갔어요… " + title + " " + label + " (무료 예측 · 손실 없음)");
        detail = "😢 빗나감 · " + title + " " + label + " (무료 예측 · 손실 없음)";
      }
      noticeItems.push({
        game: "predictions",
        icon: r.won ? (r.highBet || r.highOdds ? "🔥" : "🎯") : "😢",
        title: (r.won ? "승부예측 적중!" : "승부예측 결과") + " · " + title,
        detail: detail,
        win: !!r.won
      });
    });
    if (noticeItems.length > 0) {
      try { if (host && typeof host.showSettleNotice === "function") host.showSettleNotice(noticeItems); } catch (e) {}
    }
  }
  function toast(msg) { if (host && host.showToast) { try { host.showToast(msg); } catch (e) {} } }
  function updateDots() { try { if (host && host.updateDots) host.updateDots(); } catch (e) {} }

  // ---------- stats / ranking / title ----------
  function computeStats() {
    var list = effectiveMatches();
    var byId = {};
    list.forEach(function (m) { byId[m.id] = m; });
    var map = {};
    Object.keys(state.picks).forEach(function (k) {
      var p = state.picks[k];
      if (!p.settled) return;
      var pid = isMine(p) ? "__me__" : p.player_id;
      if (!map[pid]) map[pid] = { playerId: pid, name: isMine(p) ? myNick() : p.name, picks: [], isMe: isMine(p) };
      map[pid].picks.push(p);
    });
    var rows = [];
    Object.keys(map).forEach(function (pid) {
      var g = map[pid];
      g.picks.sort(function (a, b) {
        var ma = byId[a.match_id], mb = byId[b.match_id];
        var ta = ma ? (kickoffMs(ma) || 0) : (Date.parse(a.settled_at || a.created_at) || 0);
        var tb = mb ? (kickoffMs(mb) || 0) : (Date.parse(b.settled_at || b.created_at) || 0);
        if (ta !== tb) return ta - tb;
        return String(a.match_id).localeCompare(String(b.match_id));
      });
      var total = g.picks.length, correct = 0, coinsEarned = 0, cur = 0, best = 0;
      g.picks.forEach(function (p) {
        if (p.won) { correct += 1; cur += 1; if (cur > best) best = cur; } else { cur = 0; }
        coinsEarned += Math.max(0, Number(p.payout) || 0);
      });
      rows.push({
        playerId: g.playerId, name: g.name, isMe: g.isMe, total: total, correct: correct,
        rate: total > 0 ? Math.round(correct / total * 100) : 0,
        coinsEarned: coinsEarned, streak: cur, bestStreak: best
      });
    });
    rows.sort(function (a, b) {
      if (b.correct !== a.correct) return b.correct - a.correct;
      if (b.coinsEarned !== a.coinsEarned) return b.coinsEarned - a.coinsEarned;
      if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
      return String(a.name).localeCompare(String(b.name));
    });
    var totalCorrect = 0, bestStreakAll = 0, me = null;
    rows.forEach(function (r) {
      totalCorrect += r.correct;
      if (r.bestStreak > bestStreakAll) bestStreakAll = r.bestStreak;
      if (r.isMe) me = r;
    });
    return { rows: rows, totalCorrect: totalCorrect, bestStreak: bestStreakAll, me: me };
  }
  function titleQualified() {
    var s = computeStats();
    return s.totalCorrect >= 5 || s.bestStreak >= 3;
  }
  function getDistribution(matchId) {
    var home = 0, draw = 0, away = 0;
    Object.keys(state.picks).forEach(function (k) {
      var p = state.picks[k];
      if (p.match_id !== matchId) return;
      if (p.pick === "HOME_TEAM") home += 1;
      else if (p.pick === "DRAW") draw += 1;
      else away += 1;
    });
    return { home: home, draw: draw, away: away, total: home + draw + away };
  }
  function hasNotify() {
    // 정산 대기 중인 내 적중(종료 경기)이 아직 정산되지 않았을 때 알림 점
    var now = nowMs();
    var list = effectiveMatches();
    var byId = {};
    list.forEach(function (m) { byId[m.id] = m; });
    var pending = false;
    Object.keys(state.picks).forEach(function (k) {
      var p = state.picks[k];
      if (!isMine(p) || p.settled) return;
      var m = byId[p.match_id];
      if (m && m.status === "FINISHED" && validPick(m.winner)) pending = true;
    });
    return pending;
  }

  // ---------- badges / render ----------
  function updateBadges() {
    // v8.2: 개발용·기술용 문구 정리 — 로컬 동작은 '로컬 모드' · DB 연동 시 '실시간 연동 중'
    setText("predictions-local-badge", "로컬 모드");
    setText("predictions-sync-badge", "실시간 연동 중");
    show("predictions-local-badge", state.dbMode === "local");
    show("predictions-sync-badge", state.dbMode === "live");
    var src = state.matchesData && state.matchesData.source;
    show("predictions-sample-badge", src === "sample");
    // v8.1: ESPN 실제 일정 배지 ("실시간 일정 (ESPN)")
    var isLive = src === "espn" || src === "football-data.org";
    var liveEl = el("predictions-live-badge");
    if (liveEl) {
      liveEl.textContent = src === "espn" ? "실시간 일정 (ESPN)" : "EPL · 라리가 실제 일정";
      show("predictions-live-badge", isLive);
    }
  }
  function setTab(tab) {
    if (["list", "mine", "rank", "admin"].indexOf(tab) < 0) tab = "list";
    state.tab = tab;
    render();
  }
  function setLeague(lg) {
    state.league = (lg === "PL" || lg === "PD") ? lg : "ALL";
    render();
  }
  function render() {
    if (!initialized) return;
    updateBadges();
    ["list", "mine", "rank", "admin"].forEach(function (t) {
      var b = el("predictions-tab-" + t);
      if (b) b.classList.toggle("active", state.tab === t);
      show("predictions-panel-" + t, state.tab === t);
    });
    var fmap = { ALL: "predictions-filter-all", PL: "predictions-filter-pl", PD: "predictions-filter-pd" };
    Object.keys(fmap).forEach(function (k) {
      var b = el(fmap[k]);
      if (b) b.classList.toggle("active", state.league === k);
    });
    setText("predictions-coins", "🪙 " + fmtNum(coinsNow()));
    renderList();
    renderMine();
    renderRank();
    renderAdmin();
    renderConfirm();
  }

  function renderList() {
    var box = el("predictions-panel-list");
    if (!box) return;
    box.innerHTML = "";
    var now = nowMs();
    var all = effectiveMatches().filter(function (m) { return state.league === "ALL" || m.league === state.league; });
    var open = all.filter(function (m) { return !isLocked(m, now); }).sort(function (a, b) { return (kickoffMs(a) || 0) - (kickoffMs(b) || 0); });
    var locked = all.filter(function (m) { return isLocked(m, now) && m.status !== "FINISHED"; }).sort(function (a, b) { return (kickoffMs(a) || 0) - (kickoffMs(b) || 0); });
    var fin = all.filter(function (m) { return m.status === "FINISHED"; }).sort(function (a, b) { return (kickoffMs(b) || 0) - (kickoffMs(a) || 0); });
    var ordered = open.concat(locked, fin);
    if (ordered.length === 0) {
      box.appendChild(mk("div", "pred-empty", "표시할 경기가 없어요. 🛠️ 관리 탭에서 경기를 직접 추가해 보세요!"));
      return;
    }
    ordered.forEach(function (m) { box.appendChild(buildMatchCard(m, now)); });
  }

  function buildMatchCard(m, now) {
    var card = mk("div", "pred-card");
    card.setAttribute("data-match-id", m.id);
    var st = statusInfo(m, now);
    var odds = oddsOf(m);
    if (st.cls !== "open") card.classList.add("locked");
    if (m.status === "FINISHED") card.classList.add("finished");

    var head = mk("div", "pred-head");
    head.appendChild(mk("span", "pred-league", m.leagueName || (m.league === "PL" ? "EPL" : "라리가")));
    var sb = mk("span", "pred-status " + st.cls, st.text);
    head.appendChild(sb);
    head.appendChild(mk("span", "pred-kickoff", fmtKickoff(m.kickoff)));
    card.appendChild(head);

    var teams = mk("div", "pred-teams");
    teams.appendChild(mk("span", "pred-team home", teamName(m, "home") + " (" + clampRank(m.homeRank) + "위)"));
    teams.appendChild(mk("span", "pred-vs", "vs"));
    teams.appendChild(mk("span", "pred-team away", teamName(m, "away") + " (" + clampRank(m.awayRank) + "위)"));
    card.appendChild(teams);

    if (m.status === "FINISHED" && m.winner) {
      var scoreTxt = (m.homeScore !== null && m.homeScore !== undefined && m.awayScore !== null && m.awayScore !== undefined)
        ? (m.homeScore + " : " + m.awayScore + " · 결과: " + PICK_LABELS[m.winner])
        : ("결과: " + PICK_LABELS[m.winner]);
      card.appendChild(mk("div", "pred-score", "🏁 " + scoreTxt + (m.manualResult ? " (수동 입력)" : "")));
    }

    // 친구 분포: 승 N · 무 N · 패 N
    var dist = getDistribution(m.id);
    var distEl = mk("div", "pred-dist", "친구 분포: 승 " + dist.home + " · 무 " + dist.draw + " · 패 " + dist.away);
    distEl.setAttribute("data-role", "dist");
    card.appendChild(distEl);

    var mine = myPickFor(m.id);
    if (mine) {
      var line = mk("div", "pred-mypick" + (mine.settled ? (mine.won ? " won" : " lost") : ""), "내 예측: " + PICK_LABELS[mine.pick] + " · " + betLabelOf(mine) + " (" + fmtX(mine.odds) + ") · " + pickResultText(mine));
      line.setAttribute("data-role", "mypick");
      card.appendChild(line);
      return card;
    }
    if (isLocked(m, now)) {
      var lockedEl = mk("div", "pred-locked", m.status === "FINISHED" ? "🏁 종료된 경기 — 예측이 없어요" : "🔒 마감됨 (경기 시작 10분 전 마감)");
      lockedEl.setAttribute("data-role", "locked");
      card.appendChild(lockedEl);
      return card;
    }

    // ① 승무패 선택 — 큼직한 둥근 사각 카드 · 선택 시 초록/시안 강조 · 배당 수치(1.4x) 별도 강조
    var draft = draftFor(m.id);
    var pickStep = mk("div", "pred-step pred-pick-step");
    pickStep.setAttribute("data-role", "pick-step");
    pickStep.appendChild(mk("div", "pred-step-label pred-pick-label", "① 승무패 선택"));
    var oddsRow = mk("div", "pred-odds-row");
    PICK_KEYS.forEach(function (pk) {
      var btn = mk("button", "pred-odds-btn" + (draft.pick === pk ? " active" : ""));
      btn.type = "button";
      btn.setAttribute("data-pick", pk);
      btn.setAttribute("data-odds", String(odds[ODDS_FIELD[pk]]));
      btn.appendChild(mk("span", "pred-odds-pick", PICK_LABELS[pk] + " "));
      btn.appendChild(mk("span", "pred-odds-mult", fmtX(odds[ODDS_FIELD[pk]])));
      btn.onclick = function () { draftFor(m.id).pick = pk; render(); };
      oddsRow.appendChild(btn);
    });
    pickStep.appendChild(oddsRow);
    card.appendChild(pickStep);

    // 얇은 구분선 — ① 승무패 선택과 ② 베팅 코인 영역을 시각적으로 분리
    var stepDivider = mk("div", "pred-step-divider");
    stepDivider.setAttribute("data-role", "step-divider");
    card.appendChild(stepDivider);

    // ② 베팅 코인 (선택 · 미선택 시 무료) — 작고 납작한 알약(pill) 칩 · 골드/앰버 강조 · 🔥 올인은 주황-빨강 그라데이션
    var coins = coinsNow();
    var betStep = mk("div", "pred-step pred-bet-step");
    betStep.setAttribute("data-role", "bet-step");
    betStep.appendChild(mk("div", "pred-step-label pred-bet-label", "② 베팅 코인 (선택 · 미선택 시 무료)"));
    var betRow = mk("div", "pred-bet-row");
    BET_OPTIONS.forEach(function (o) {
      var amt = betAmountOf(o.key, coins);
      var lbl = o.key === "allin" ? ("🔥 올인 (" + fmtNum(amt) + ")") : (o.key === "0" ? "무료" : ("🪙 " + o.label));
      var btn = mk("button", "pred-bet-btn" + (o.key === "allin" ? " pred-bet-allin" : "") + (draft.betKey === o.key ? " active" : ""), lbl);
      btn.type = "button";
      btn.setAttribute("data-bet", o.key);
      var disabled = o.key === "allin" ? (coins <= 0) : (amt > coins);
      if (disabled) { btn.disabled = true; btn.classList.add("disabled"); }
      btn.onclick = function () {
        if (btn.disabled) return;
        draftFor(m.id).betKey = o.key;
        render();
      };
      betRow.appendChild(btn);
    });
    betStep.appendChild(betRow);
    card.appendChild(betStep);

    // 예상 보상 미리보기
    var rewardTxt = "승부를 고르면 예상 보상을 보여 드려요!";
    if (draft.pick) {
      var mult = multFor(m, draft.pick);
      var bet = betAmountOf(draft.betKey, coins);
      if (draft.betKey === "allin" ? coins <= 0 : (bet > 0 && coins < bet)) {
        rewardTxt = "🪙 코인이 부족해 이 베팅은 선택할 수 없어요.";
      } else if (bet > 0) {
        rewardTxt = "적중 시 🪙 +" + fmtNum(Math.round(bet * mult)) + " · +" + Math.round(30 * mult) + "XP / 실패 시 " + fmtNum(bet) + "코인 소멸 (+5XP 위로)";
      } else {
        rewardTxt = "적중 시 🪙 +" + fmtNum(Math.round(20 * mult)) + " · +" + Math.round(25 * mult) + "XP (무료 · 실패해도 손실 없음)";
      }
    }
    var rewardEl = mk("div", "pred-reward", rewardTxt);
    rewardEl.setAttribute("data-role", "reward");
    card.appendChild(rewardEl);

    var betNow = betAmountOf(draft.betKey, coins);
    var isHigh = betNow >= HIGH_BET;
    var sub = mk("button", "primary-btn pred-submit-btn", isHigh ? ("🔥 " + fmtNum(betNow) + "코인 베팅하기") : "예측 제출");
    sub.type = "button";
    sub.setAttribute("data-submit", m.id);
    if (!draft.pick) sub.disabled = true;
    sub.onclick = function () { submitPick(m.id, draftFor(m.id).pick, draftFor(m.id).betKey); };
    card.appendChild(sub);
    return card;
  }

  function pickResultText(p) {
    if (!p.settled) return "⏳ 정산 대기";
    if (p.won) return "✅ 적중! +" + fmtNum(p.payout) + "코인 · +" + p.xp + "XP";
    return p.bet > 0 ? ("❌ 빗나감 (베팅 " + fmtNum(p.bet) + "코인 소멸 · +5XP 위로)") : "❌ 빗나감 (무료 · 손실 없음)";
  }

  function renderConfirm() {
    var box = el("predictions-confirm");
    if (!box) return;
    var pc = state.pendingConfirm;
    if (!pc) { box.classList.add("hidden"); setText("predictions-confirm-text", ""); return; }
    box.classList.remove("hidden");
    setText("predictions-confirm-text", "⚠️ 정말 " + fmtNum(pc.bet) + "코인을 걸까요? 실패 시 전액 소멸!");
  }

  function renderMine() {
    var box = el("predictions-panel-mine");
    if (!box) return;
    box.innerHTML = "";
    var s = computeStats();
    var me = s.me || { total: 0, correct: 0, rate: 0, coinsEarned: 0, bestStreak: 0, streak: 0 };
    var grid = mk("div", "stat-grid pred-summary");
    [["내 적중", me.correct + "회"], ["적중률", me.rate + "%"], ["총 획득 코인", fmtNum(me.coinsEarned)], ["최고 연승", me.bestStreak + "연승"]].forEach(function (kv) {
      var b = mk("div", "stat-box");
      b.appendChild(mk("div", "lbl", kv[0]));
      b.appendChild(mk("div", "val", kv[1]));
      grid.appendChild(b);
    });
    box.appendChild(grid);
    var mine = Object.keys(state.picks).map(function (k) { return state.picks[k]; }).filter(isMine);
    var list = effectiveMatches();
    var byId = {};
    list.forEach(function (m) { byId[m.id] = m; });
    mine.sort(function (a, b) {
      var ma = byId[a.match_id], mb = byId[b.match_id];
      var ta = ma ? (kickoffMs(ma) || 0) : (Date.parse(a.created_at) || 0);
      var tb = mb ? (kickoffMs(mb) || 0) : (Date.parse(b.created_at) || 0);
      return tb - ta;
    });
    if (mine.length === 0) {
      box.appendChild(mk("div", "pred-empty", "아직 제출한 예측이 없어요. 경기 목록 탭에서 첫 예측을 걸어 보세요!"));
      return;
    }
    mine.forEach(function (p) {
      var m = byId[p.match_id];
      var title = m ? matchTitle(m) : p.match_id;
      var row = mk("div", "pred-mine-row" + (p.settled ? (p.won ? " won" : " lost") : " pending"));
      row.setAttribute("data-match-id", p.match_id);
      row.appendChild(mk("div", "pred-mine-title", title));
      row.appendChild(mk("div", "pred-mine-info", PICK_LABELS[p.pick] + " · " + betLabelOf(p) + " (" + fmtX(p.odds) + ") → " + pickResultText(p)));
      box.appendChild(row);
    });
  }

  function renderRank() {
    var box = el("predictions-panel-rank");
    if (!box) return;
    box.innerHTML = "";
    var s = computeStats();
    box.appendChild(mk("div", "pred-rank-head", "🏆 친구별 적중 수 · 적중률 · 총 획득 코인 · 연승 랭킹"));
    if (s.rows.length === 0) {
      box.appendChild(mk("div", "pred-empty", "아직 정산된 예측이 없어요. 경기가 끝나고 정산되면 랭킹이 쌓입니다!"));
      return;
    }
    var medals = ["🥇", "🥈", "🥉"];
    s.rows.forEach(function (r, i) {
      var row = mk("div", "pred-rank-row" + (r.isMe ? " me" : ""));
      row.setAttribute("data-name", r.name);
      row.appendChild(mk("span", "pred-rank-no", medals[i] || String(i + 1)));
      row.appendChild(mk("span", "pred-rank-name", r.name + (r.isMe ? " (나)" : "")));
      row.appendChild(mk("span", "pred-rank-stat", "적중 " + r.correct + "회 · " + r.rate + "% · 🪙" + fmtNum(r.coinsEarned) + " · 🔥" + r.bestStreak + "연승"));
      box.appendChild(row);
    });
  }

  function renderAdmin() {
    var box = el("predictions-panel-admin");
    if (!box) return;
    var lp = el("predictions-admin-league-pl"), ld = el("predictions-admin-league-pd");
    if (lp) lp.classList.toggle("active", state.adminLeague === "PL");
    if (ld) ld.classList.toggle("active", state.adminLeague === "PD");
    var listBox = el("predictions-admin-list");
    if (!listBox) return;
    listBox.innerHTML = "";
    var now = nowMs();
    var list = effectiveMatches();
    var head = mk("div", "pred-admin-head", "경기 결과 입력 (수동 결과는 즉시 정산됩니다)");
    listBox.appendChild(head);
    list.forEach(function (m) {
      var row = mk("div", "pred-admin-row");
      row.setAttribute("data-admin-match", m.id);
      var stTxt = m.status === "FINISHED" ? ("종료 · " + (m.winner ? PICK_LABELS[m.winner] : "결과 없음")) : (isLocked(m, now) ? "마감" : "예정");
      row.appendChild(mk("div", "pred-admin-title", "[" + (m.leagueName || m.league) + "] " + matchTitle(m) + " · " + stTxt + " · " + fmtX(oddsOf(m).home) + "/" + fmtX(oddsOf(m).draw) + "/" + fmtX(oddsOf(m).away)));
      var btnRow = mk("div", "pred-admin-btns");
      PICK_KEYS.forEach(function (wk) {
        var b = mk("button", "chip-btn pred-admin-result-btn" + (m.status === "FINISHED" && m.winner === wk ? " active" : ""), PICK_LABELS[wk]);
        b.type = "button";
        b.setAttribute("data-result-match", m.id);
        b.setAttribute("data-result", wk);
        b.onclick = function () { setManualResult(m.id, wk); };
        btnRow.appendChild(b);
      });
      row.appendChild(btnRow);
      listBox.appendChild(row);
    });
  }

  function addManualMatch() {
    var homeEl = el("predictions-admin-home"), awayEl = el("predictions-admin-away");
    var hrEl = el("predictions-admin-home-rank"), arEl = el("predictions-admin-away-rank");
    var koEl = el("predictions-admin-kickoff");
    var home = String(homeEl && homeEl.value || "").trim().slice(0, 24);
    var away = String(awayEl && awayEl.value || "").trim().slice(0, 24);
    if (!home || !away) { toast("홈팀·원정팀 이름을 모두 입력해 주세요!"); return null; }
    var hr = clampRank(hrEl && hrEl.value !== "" ? hrEl.value : 10);
    var ar = clampRank(arEl && arEl.value !== "" ? arEl.value : 10);
    var koMs = NaN;
    var rawKo = String(koEl && koEl.value || "").trim();
    if (rawKo) {
      var s = rawKo.replace(" ", "T");
      if (!/[zZ]$|[+-]\d\d:?\d\d$/.test(s)) s = s + "+09:00";
      koMs = Date.parse(s);
    }
    if (!isFinite(koMs)) koMs = nowMs() + 86400000;
    var id = "MAN-" + nowMs() + "-" + Math.floor(Math.random() * 1000);
    var lg = state.adminLeague === "PD" ? "PD" : "PL";
    var match = {
      id: id, league: lg, leagueName: lg === "PL" ? "EPL" : "라리가",
      home: home, away: away, homeKo: home, awayKo: away,
      homeRank: hr, awayRank: ar, kickoff: new Date(koMs).toISOString(),
      status: "SCHEDULED", homeScore: null, awayScore: null, winner: null,
      odds: computeOdds(hr, ar), manual: true
    };
    state.manual.matches.push(match);
    saveLocalManual();
    syncManualToDb();
    sendPeer("manual");
    if (homeEl) homeEl.value = "";
    if (awayEl) awayEl.value = "";
    if (koEl) koEl.value = "";
    toast("🛠️ 수동 경기 추가: " + home + " vs " + away);
    render();
    return match;
  }

  function setManualResult(matchId, winner) {
    if (!validPick(winner)) return false;
    var m = matchById(matchId);
    if (!m) return false;
    state.manual.results[matchId] = winner;
    // 수동 경기 자체도 종료 상태로 기록해 둔다
    state.manual.matches.forEach(function (x) { if (x.id === matchId) { x.status = "FINISHED"; x.winner = winner; } });
    saveLocalManual();
    syncManualToDb();
    sendPeer("manual");
    toast("🛠️ 결과 입력: " + matchTitle(m) + " → " + PICK_LABELS[winner] + " (정산 반영 중…)");
    settleFinished();
    render();
    return true;
  }

  // ---------- matches.json 로드 ----------
  function adoptMatchesJson(j) {
    if (!j || typeof j !== "object" || !Array.isArray(j.matches)) return false;
    state.matchesData = j;
    updateBadges();
    settleFinished();
    render();
    updateDots();
    return true;
  }
  function loadMatchesJson() {
    try {
      if (typeof fetch !== "function") return; // Node 테스트/오프라인: 내장 샘플 사용
      var res = fetch("matches.json?ts=" + Date.now());
      if (res && typeof res.then === "function") {
        res.then(function (r) { return r && typeof r.json === "function" ? r.json() : null; })
          .then(function (j) { adoptMatchesJson(j); })
          .catch(function () {});
      }
    } catch (e) {}
  }

  // ---------- open / tick / init ----------
  function open() {
    if (!initialized) return;
    if (host && typeof host.openGamesTab === "function") host.openGamesTab("predictions");
    else if (host && host.openModal) host.openModal("predictions-modal");
    render();
    ensureData();
  }
  function ensureData() {
    settleFinished();
    var p = refreshFromDb();
    return Promise.resolve(p).then(function () {
      settleFinished();
      updateDots();
      render();
    });
  }
  function isOpen() {
    var m = el("predictions-modal");
    return !!(m && !m.classList.contains("hidden"));
  }
  function tick() {
    if (!initialized) return;
    var res = settleFinished();
    if (res.length > 0) render();
    else if (isOpen() && state.tab === "list") {
      // 마감 카운트다운 갱신
      renderList();
    }
    updateDots();
  }

  function init(h) {
    if (initialized) return;
    host = h || {};
    loadLocalPicks();
    loadLocalManual();
    state.matchesData = FALLBACK_MATCHES;

    var bind = function (id, fn) {
      var b = el(id);
      if (b) b.addEventListener("click", function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); fn(ev); });
    };
    bind("open-predictions-btn", open);
    bind("predictions-tab-list", function () { setTab("list"); });
    bind("predictions-tab-mine", function () { setTab("mine"); });
    bind("predictions-tab-rank", function () { setTab("rank"); });
    bind("predictions-tab-admin", function () { setTab("admin"); });
    bind("predictions-filter-all", function () { setLeague("ALL"); });
    bind("predictions-filter-pl", function () { setLeague("PL"); });
    bind("predictions-filter-pd", function () { setLeague("PD"); });
    bind("predictions-confirm-ok", function () { confirmPending(true); });
    bind("predictions-confirm-cancel", function () { confirmPending(false); });
    bind("predictions-admin-league-pl", function () { state.adminLeague = "PL"; render(); });
    bind("predictions-admin-league-pd", function () { state.adminLeague = "PD"; render(); });
    bind("predictions-admin-add-btn", function () { addManualMatch(); });

    initialized = true;
    updateBadges();
    settleFinished();
    updateDots();
    loadMatchesJson();
    try {
      if (typeof setInterval === "function") {
        setInterval(function () { tick(); }, 30000);
      }
    } catch (e) {}
  }

  // ---------- test/debug hooks ----------
  function _test() {
    return {
      VERSION: "8.3",
      TITLE_ID: TITLE_ID,
      LOCK_BEFORE_MS: LOCK_BEFORE_MS,
      ALLIN_CAP: ALLIN_CAP,
      HIGH_BET: HIGH_BET,
      HIGH_ODDS: HIGH_ODDS,
      BET_OPTIONS: BET_OPTIONS,
      FALLBACK_MATCHES: FALLBACK_MATCHES,
      computeOdds: computeOdds,
      oddsOf: oddsOf,
      multFor: multFor,
      isLocked: isLocked,
      isOpen: isOpen,
      open: open,
      ensureData: ensureData,
      refreshFromDb: refreshFromDb,
      tick: tick,
      settleFinished: settleFinished,
      computeStats: computeStats,
      getDistribution: getDistribution,
      titleQualified: titleQualified,
      hasNotify: hasNotify,
      submitPick: submitPick,
      confirmPending: confirmPending,
      addManualMatch: addManualMatch,
      setManualResult: setManualResult,
      adoptMatchesJson: adoptMatchesJson,
      setTab: setTab,
      setLeague: setLeague,
      betAmountOf: betAmountOf,
      render: render,
      now: nowMs,
      setClock: function (ms) { clockOverride = (ms === null || ms === undefined) ? null : ms; },
      setCoinsForTest: null,
      state: function () { return state; },
      picks: function () { return JSON.parse(JSON.stringify(state.picks)); },
      matches: function () { return JSON.parse(JSON.stringify(effectiveMatches())); },
      drafts: function () { return state.drafts; },
      pendingConfirm: function () { return state.pendingConfirm; },
      dbMode: function () { return state.dbMode; },
      localReason: function () { return state.localReason; },
      localBadge: function () { var e = el("predictions-local-badge"); return !!(e && !e.classList.contains("hidden")); },
      sampleBadge: function () { var e = el("predictions-sample-badge"); return !!(e && !e.classList.contains("hidden")); },
      liveBadge: function () { var e = el("predictions-live-badge"); return !!(e && !e.classList.contains("hidden")); },
      liveBadgeText: function () { var e = el("predictions-live-badge"); return e ? e.textContent : ""; },
      syncBadge: function () { var e = el("predictions-sync-badge"); return !!(e && !e.classList.contains("hidden")); },
      confirmText: function () { return el("predictions-confirm-text") ? el("predictions-confirm-text").textContent : ""; },
      confirmVisible: function () { var e = el("predictions-confirm"); return !!(e && !e.classList.contains("hidden")); },
      resetStateForTest: function () {
        state.picks = {}; state.drafts = {}; state.pendingConfirm = null; state.manual = { matches: [], results: {} };
        state.matchesData = FALLBACK_MATCHES; state.dbMode = "idle"; state.localReason = ""; state.tab = "list"; state.league = "ALL";
      }
    };
  }

  window.Predictions = {
    VERSION: "8.3",
    init: init,
    open: open,
    close: function () { if (host && host.closeModal) host.closeModal("games-modal"); },
    render: render,
    tick: tick,
    onPeerEvent: onPeerEvent,
    computeOdds: computeOdds,
    titleQualified: titleQualified,
    hasNotify: hasNotify,
    getStats: computeStats,
    getDistribution: getDistribution,
    getMatches: effectiveMatches,
    _test: _test()
  };
})();
