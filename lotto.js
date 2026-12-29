/* =========================================================
 * 우리만의 3D 캠핑장 아지트 v8.3 · 🎟️ 미니로또 (lotto.js)
 *   - 1~15 중 중복 없는 숫자 4개 선택 (🎲 자동 · 번호판 수동) · 매일 20:35 KST 추첨 (당첨 4개 + 보너스 1개)
 *   - 회차(KST): 20:30:00 이전 구매 → 오늘 회차 / 20:30:00 이후 구매 → 자동으로 다음날 회차
 *   - 티켓 20코인/장 · 회차당 1인 최대 10장 · 🎲 자동 5장(100코인) · 🎰 가챠 10연차(180코인 · 10% 할인, 남은 한도 10장일 때 활성)
 *   - 1등 4개(누적 잭팟: 기본 1,500 + 이전 회차 1등 없을 때마다 +300 이월 · 여러 명이면 Math.max(1500, floor(잭팟/당첨자수))) + 칭호 [💸 인생역전]
 *     2등 3개+보너스 500 · 3등 3개 150 · 4등 2개 30(소소한 이득) · 정산 멱등(claimed)
 *   - v8.3: 미니로또 등위별 보상 상향 — 오늘의 미션(500코인) · 동전치기 1위(500코인)에 맞춘 합리적 밸런스 (티켓 가격·자동 5장 100코인·가챠 10연차 180코인 유지)
 *   - 20:35 이후 첫 접속/모달 오픈 시 DB(camp_lotto_draws)에 없으면 1회만 공정 랜덤 추첨 → round_date PK 충돌 무시 insert/재조회로 모두 동일 번호
 *   - 20:35 이전에는 친구별 구매 장수만 공개 (선택 번호 비공개) · 20:35 이후 공개
 *   - 당첨 번호 공 굴러나오기 애니메이션 · 가챠 뽑기 팝 연출 (음소거 존중 Web Audio) · 당첨 시 폭죽 + 채팅 축하 로그(채팅 전용 — 게시판에는 사용자 글만) · 정산 결과 자동 알림 팝업(중복 방지 키)
 *   - Supabase 신규 테이블 미적용(404/42P01) 시 '로컬 모드' 폴백 (v8.2: 개발용 문구 정리)
 *   - v8.2: 🍀 예측 · 로또 통합 허브(내부 탭 전환)로 열림 · 일일 미션 '예측·로또·동전치기 1회' 연동
 * ========================================================= */
(function () {
  "use strict";

  var TITLE_ID = "lottoJackpot";
  var NUM_MAX = 15;
  var PICK_COUNT = 4;
  var MAX_TICKETS = 10;      // 회차당 1인 최대 구매 수 (v8.0: 5 → 10)
  var TICKET_PRICE = 20;
  var GACHA5_COUNT = 5, GACHA5_PRICE = 100;          // 20×5 = 100 (할인 없음)
  var GACHA10_COUNT = 10, GACHA10_PRICE = 180;       // 20×10 = 200 → 10% 할인 180
  var DEADLINE_MS = (20 * 60 + 30) * 60 * 1000;      // 20:30:00.000 KST
  var DRAW_MS = (20 * 60 + 35) * 60 * 1000;          // 20:35:00.000 KST
  var JACKPOT_BASE = 1500;   // v8.3: 300 → 1,500
  var JACKPOT_STEP = 300;    // v8.3: 60 → 300 (1등 없을 때마다 +300 이월)
  var PRIZE = { 1: 0, 2: 500, 3: 150, 4: 30 }; // v8.3: 2등 500 · 3등 150 · 4등 30 (소소한 이득)
  var GACHA_STEP_MS = 140;
  var DRAW_STEP_MS = 450;

  var TICKETS_KEY = "camp_v8_lotto_tickets";
  var DRAWS_KEY = "camp_v8_lotto_draws";
  var SEEN_KEY = "camp_v8_lotto_seen";

  var host = null;
  var initialized = false;
  var clockOverride = null;

  var state = {
    tickets: {},     // id -> ticket
    draws: {},       // round_date -> draw
    selected: [],    // current number picks
    tab: "buy",      // buy | mine | history
    dbMode: "idle",  // idle | live | local
    localReason: "",
    gachaAnim: { active: false, tickets: [], revealed: 0, mode: "" },
    drawAnim: { active: false, round: "", numbers: [], bonus: null, revealed: 0 },
    lastAnimatedRound: "",
    drawing: null
  };
  var gachaTimer = null;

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
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function fmtNum(n) { return String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function normNick(s) { return String(s == null ? "" : s).trim().toLowerCase().replace(/\s+/g, " "); }
  function isInt(n) { return typeof n === "number" && isFinite(n) && Math.floor(n) === n; }
  function validNumbers(nums) {
    if (!Array.isArray(nums) || nums.length !== PICK_COUNT) return false;
    var seen = {};
    for (var i = 0; i < nums.length; i++) {
      var n = nums[i];
      if (!isInt(n) || n < 1 || n > NUM_MAX) return false;
      if (seen[n]) return false;
      seen[n] = true;
    }
    return true;
  }
  function sortNums(nums) { return nums.slice().map(Number).sort(function (a, b) { return a - b; }); }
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
  function isMine(t) {
    if (!t) return false;
    if (t.player_id === myPid()) return true;
    var mn = normNick(myNick());
    return !!mn && mn !== "캠퍼" && normNick(t.name) === mn;
  }
  function coinsNow() {
    try { return host && typeof host.getCoins === "function" ? Math.max(0, Math.floor(Number(host.getCoins()) || 0)) : 0; } catch (e) { return 0; }
  }
  function toast(msg) { if (host && host.showToast) { try { host.showToast(msg); } catch (e) {} } }
  function updateDots() { try { if (host && host.updateDots) host.updateDots(); } catch (e) {} }

  // ---------- KST 회차 / 시간 ----------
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
  // 당일 20:30:00 KST 이전 구매 → 오늘 회차 / 이후(경계 포함) → 다음날 회차
  function roundForPurchase(now) {
    now = (now === undefined) ? nowMs() : now;
    var k = kstDayInfo(now);
    return k.msOfDay < DEADLINE_MS ? k.dateKey : addDaysKey(k.dateKey, 1);
  }
  function deadlineMsOfRound(round) { return Date.parse(String(round) + "T20:30:00+09:00"); }
  function drawMsOfRound(round) { return Date.parse(String(round) + "T20:35:00+09:00"); }
  // 20:35:00 KST 이후면 오늘 회차가 추첨 대상, 그 전이면 어제 회차가 가장 최근 추첨 대상
  function latestDrawableRound(now) {
    now = (now === undefined) ? nowMs() : now;
    var k = kstDayInfo(now);
    return k.msOfDay >= DRAW_MS ? k.dateKey : addDaysKey(k.dateKey, -1);
  }
  function nextDailyMs(now, targetMsOfDay) {
    var k = kstDayInfo(now);
    return now - k.msOfDay + (k.msOfDay < targetMsOfDay ? targetMsOfDay : 86400000 + targetMsOfDay);
  }
  function fmtCountdown(ms) {
    if (ms <= 0) ms = 0;
    var s = Math.floor(ms / 1000);
    var h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60), ss = s % 60;
    return pad2(h) + ":" + pad2(mi) + ":" + pad2(ss);
  }

  // ---------- random & draw evaluation ----------
  function randInt(n) {
    try {
      if (typeof crypto !== "undefined" && crypto && typeof crypto.getRandomValues === "function") {
        var a = new Uint32Array(1);
        crypto.getRandomValues(a);
        return a[0] % n;
      }
    } catch (e) {}
    return Math.floor(Math.random() * n);
  }
  function randomNumbers(count) {
    var pool = [];
    for (var i = 1; i <= NUM_MAX; i++) pool.push(i);
    var out = [];
    for (var c = 0; c < count; c++) {
      var idx = randInt(pool.length);
      out.push(pool[idx]);
      pool.splice(idx, 1);
    }
    return sortNums(out);
  }
  function randomDrawResult() {
    var nums = randomNumbers(PICK_COUNT);
    var bonusPool = [];
    for (var i = 1; i <= NUM_MAX; i++) if (nums.indexOf(i) < 0) bonusPool.push(i);
    var bonus = bonusPool[randInt(bonusPool.length)];
    return { numbers: nums, bonus: bonus };
  }
  function countMatches(numbers, draw) {
    var nums = sortNums(Array.isArray(numbers) ? numbers : []);
    var win = sortNums(Array.isArray(draw && draw.numbers) ? draw.numbers : []);
    var m = 0;
    for (var i = 0; i < nums.length; i++) if (win.indexOf(nums[i]) >= 0) m += 1;
    return m;
  }
  function evaluateTicket(numbers, draw) {
    if (!draw) return 0;
    var match = countMatches(numbers, draw);
    var bonusHit = sortNums(numbers).indexOf(Number(draw.bonus)) >= 0;
    if (match === 4) return 1;
    if (match === 3 && bonusHit) return 2;
    if (match === 3) return 3;
    if (match === 2) return 4;
    return 0;
  }
  function rankName(rank) {
    return rank === 1 ? "🥇 1등" : rank === 2 ? "🥈 2등" : rank === 3 ? "🥉 3등" : rank === 4 ? "4등" : "꽝";
  }

  // ---------- local storage ----------
  function normalizeTicket(t) {
    var nums = Array.isArray(t.numbers) ? sortNums(t.numbers) : [];
    return {
      id: String(t.id || (t.round_date + ":" + t.player_id + ":" + (t.ticket_no || 1))),
      round_date: String(t.round_date || ""),
      player_id: String(t.player_id || ""),
      name: String(t.name || "캠퍼").slice(0, 10),
      numbers: nums,
      ticket_no: Math.max(1, Math.floor(Number(t.ticket_no) || 1)),
      price: Math.max(0, Math.floor(Number(t.price) || TICKET_PRICE)),
      claimed: !!t.claimed,
      prize: Math.max(0, Math.floor(Number(t.prize) || 0)),
      rank: Math.max(0, Math.floor(Number(t.rank) || 0)),
      created_at: t.created_at || new Date(nowMs()).toISOString()
    };
  }
  function normalizeDraw(d) {
    return {
      round_date: String(d.round_date || ""),
      numbers: Array.isArray(d.numbers) ? sortNums(d.numbers) : [],
      bonus: Math.floor(Number(d.bonus) || 0),
      jackpot: Math.max(JACKPOT_BASE, Math.floor(Number(d.jackpot) || JACKPOT_BASE)),
      winner_count: Math.max(0, Math.floor(Number(d.winner_count) || 0)),
      created_at: d.created_at || new Date(nowMs()).toISOString()
    };
  }
  function loadLocal() {
    try {
      var arr = JSON.parse(localStorage.getItem(TICKETS_KEY) || "[]");
      if (Array.isArray(arr)) arr.forEach(function (t) {
        if (!t || !t.id) return;
        var row = normalizeTicket(t);
        if (!state.tickets[row.id]) state.tickets[row.id] = row;
      });
    } catch (e) {}
    try {
      var dr = JSON.parse(localStorage.getItem(DRAWS_KEY) || "[]");
      if (Array.isArray(dr)) dr.forEach(function (d) {
        if (!d || !d.round_date) return;
        var row = normalizeDraw(d);
        if (!state.draws[row.round_date]) state.draws[row.round_date] = row;
      });
    } catch (e) {}
  }
  function saveLocalTickets() {
    try {
      var out = [];
      Object.keys(state.tickets).forEach(function (k) { out.push(state.tickets[k]); });
      localStorage.setItem(TICKETS_KEY, JSON.stringify(out));
    } catch (e) {}
  }
  function saveLocalDraws() {
    try {
      var out = [];
      Object.keys(state.draws).forEach(function (k) { out.push(state.draws[k]); });
      localStorage.setItem(DRAWS_KEY, JSON.stringify(out));
    } catch (e) {}
  }
  function loadSeen() { try { return localStorage.getItem(SEEN_KEY) || ""; } catch (e) { return ""; } }
  function saveSeen(round) { try { localStorage.setItem(SEEN_KEY, String(round || "")); } catch (e) {} }

  function ticketsList() {
    return Object.keys(state.tickets).map(function (k) { return state.tickets[k]; });
  }
  function ticketsForRound(round) {
    return ticketsList().filter(function (t) { return t.round_date === round; });
  }
  function myTicketsForRound(round) {
    return ticketsForRound(round).filter(isMine).sort(function (a, b) { return a.ticket_no - b.ticket_no; });
  }
  function getDraw(round) { return state.draws[round] || null; }
  function mergeTickets(rows) {
    (rows || []).forEach(function (r) {
      if (!r || !r.id) return;
      var row = normalizeTicket(r);
      var prev = state.tickets[row.id];
      if (prev && prev.claimed && !row.claimed) return; // 로컬 정산(claimed) 우선 보존 (중복 지급 방지)
      state.tickets[row.id] = row;
    });
  }
  function mergeDraws(rows) {
    (rows || []).forEach(function (r) {
      if (!r || !r.round_date) return;
      var row = normalizeDraw(r);
      if (!state.draws[row.round_date]) state.draws[row.round_date] = row;
    });
  }

  // ---------- Supabase bridge (테이블 미적용 시 로컬 폴백) ----------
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
  function setLocal(reason) { state.dbMode = "local"; state.localReason = reason || "missing-table"; updateBadges(); }
  function setLive() { state.dbMode = "live"; state.localReason = ""; updateBadges(); }
  function refreshFromDb() {
    var db = getDb();
    if (!db) { setLocal("no-db"); loadLocal(); return Promise.resolve({ mode: "local" }); }
    return selectTable("camp_lotto_tickets").then(function (tRes) {
      if (tRes && tRes.noDb) { setLocal("no-db"); loadLocal(); return { mode: "local" }; }
      if (tRes && tRes.error && isMissingTable(tRes)) { setLocal("missing-table"); loadLocal(); return { mode: "local", error: tRes.error }; }
      if (tRes && tRes.error) return { mode: state.dbMode, error: tRes.error };
      mergeTickets((tRes && Array.isArray(tRes.data)) ? tRes.data : []);
      return selectTable("camp_lotto_draws").then(function (dRes) {
        if (dRes && dRes.error && isMissingTable(dRes)) { setLocal("missing-table"); return { mode: "local", error: dRes.error }; }
        if (!dRes || !dRes.error) mergeDraws((dRes && Array.isArray(dRes.data)) ? dRes.data : []);
        saveLocalTickets();
        saveLocalDraws();
        setLive();
        return { mode: "live", tickets: Object.keys(state.tickets).length, draws: Object.keys(state.draws).length };
      });
    });
  }
  function insertTicketDb(row) {
    var db = getDb();
    if (!db || state.dbMode === "local") { if (!db) setLocal("no-db"); return Promise.resolve({ error: null }); }
    try {
      return runQuery(db.from("camp_lotto_tickets").insert(row)).then(function (res) {
        if (res && res.error && isMissingTable(res)) setLocal("missing-table");
        return res;
      });
    } catch (e) { return Promise.resolve({ error: e }); }
  }
  function updateTicketDb(row) {
    var db = getDb();
    if (!db || state.dbMode === "local") return Promise.resolve({ error: null });
    try {
      return runQuery(db.from("camp_lotto_tickets").update({ claimed: true, prize: row.prize, rank: row.rank }).eq("id", row.id));
    } catch (e) { return Promise.resolve({ error: e }); }
  }

  // ---------- peer broadcast ----------
  function sendPeer(kind, extra) {
    try {
      if (typeof window.__CAMP_SEND_V8__ === "function") {
        var payload = { app: "lotto", kind: kind };
        if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) payload[k] = extra[k];
        window.__CAMP_SEND_V8__(payload);
      }
    } catch (e) {}
  }
  function onPeerEvent(p) {
    if (!p || typeof p !== "object") return false;
    if (p.kind === "ticket" || p.kind === "claim" || p.kind === "draw") {
      if (state.dbMode === "local") return false;
      refreshFromDb().then(function () {
        if (p.kind === "claim") claimTickets(nowMs());
        if (isOpen() && !(state.drawAnim && state.drawAnim.active)) render();
        updateDots();
      });
      return true;
    }
    return false;
  }

  // ---------- prizes / jackpot ----------
  function countFirstWinners(round, draw) {
    if (!draw) return 0;
    var n = 0;
    ticketsForRound(round).forEach(function (t) {
      if (evaluateTicket(t.numbers, draw) === 1) n += 1;
    });
    return n;
  }
  function computeJackpotFor(round) {
    var prev = Object.keys(state.draws).map(function (k) { return state.draws[k]; })
      .filter(function (d) { return d.round_date < round; })
      .sort(function (a, b) { return a.round_date < b.round_date ? 1 : -1; });
    var jackpot = JACKPOT_BASE;
    for (var i = 0; i < prev.length; i++) {
      if (Number(prev[i].winner_count || 0) === 0) jackpot += JACKPOT_STEP; else break;
    }
    return jackpot;
  }
  function prizeFor(rank, draw, round) {
    if (rank === 1) {
      var winners = Math.max(1, countFirstWinners(round, draw));
      return Math.max(JACKPOT_BASE, Math.floor(Number(draw && draw.jackpot || JACKPOT_BASE) / winners));
    }
    return PRIZE[rank] || 0;
  }

  // ---------- purchase ----------
  function toggleNum(n) {
    n = Number(n);
    if (n < 1 || n > NUM_MAX) return;
    var idx = state.selected.indexOf(n);
    if (idx >= 0) state.selected.splice(idx, 1);
    else {
      if (state.selected.length >= PICK_COUNT) { toast("숫자는 4개까지만 선택할 수 있어요!"); return; }
      state.selected.push(n);
      state.selected = sortNums(state.selected);
    }
    render();
  }
  function autoPick() {
    state.selected = randomNumbers(PICK_COUNT);
    if (host && host.sfx) { try { host.sfx("click"); } catch (e) {} }
    render();
    return state.selected.slice();
  }
  function buySingle() {
    if (!validNumbers(state.selected)) { toast("1~15 중 서로 다른 숫자 4개를 선택해 주세요!"); return null; }
    var rows = buyBatch([state.selected.slice()], TICKET_PRICE, "single");
    if (rows) state.selected = [];
    return rows;
  }
  function buyGacha5() { return buyBatchAuto(GACHA5_COUNT, GACHA5_PRICE, "gacha5"); }
  function buyGacha10() { return buyBatchAuto(GACHA10_COUNT, GACHA10_PRICE, "gacha10"); }
  function buyBatchAuto(count, price, mode) {
    var list = [];
    for (var i = 0; i < count; i++) list.push(randomNumbers(PICK_COUNT));
    return buyBatch(list, price, mode);
  }
  function buyBatch(numbersList, totalPrice, mode) {
    var now = nowMs();
    var round = roundForPurchase(now);
    var count = numbersList.length;
    var mine = myTicketsForRound(round);
    var remaining = MAX_TICKETS - mine.length;
    if (count <= 0) return null;
    if (count > remaining) {
      toast("이번 회차 구매 한도(" + MAX_TICKETS + "장)를 넘을 수 없어요! 남은 한도 " + remaining + "장");
      return null;
    }
    for (var v = 0; v < count; v++) {
      if (!validNumbers(numbersList[v])) { toast("숫자 선택이 올바르지 않아요! (1~15 중 중복 없는 4개)"); return null; }
    }
    var coins = coinsNow();
    if (coins < totalPrice) {
      toast("🪙 코인이 부족해요! 필요 " + fmtNum(totalPrice) + "코인 · 보유 " + fmtNum(coins) + "코인");
      return null;
    }
    var spent = host && typeof host.spendCoins === "function" ? host.spendCoins(totalPrice) : false;
    if (!spent) { toast("🪙 코인이 부족해요!"); return null; }
    var nextNo = 1;
    mine.forEach(function (t) { if (t.ticket_no >= nextNo) nextNo = t.ticket_no + 1; });
    var perPrice = Math.round(totalPrice / count);
    var created = [];
    for (var i = 0; i < count; i++) {
      var no = nextNo + i;
      var row = normalizeTicket({
        id: round + ":" + myPid() + ":" + no,
        round_date: round, player_id: myPid(), name: myNick(),
        numbers: numbersList[i], ticket_no: no, price: perPrice,
        claimed: false, prize: 0, rank: 0, created_at: new Date(now).toISOString()
      });
      state.tickets[row.id] = row;
      created.push(row);
      insertTicketDb(row);
    }
    saveLocalTickets();
    sendPeer("ticket", { round: round });
    try { if (host && host.sync) host.sync(); } catch (e) {}
    try { if (host && typeof host.trackMission === "function") host.trackMission("predict"); } catch (e) {}
    if (mode === "gacha5") {
      toast("🎲 자동 5장 구매! " + fmtNum(GACHA5_PRICE) + "코인 · " + round + " 회차");
      startGachaAnim(created, "gacha5");
      if (host && host.sfx) { try { host.sfx("coin"); } catch (e) {} }
    } else if (mode === "gacha10") {
      toast("🎰 가챠 10연차!! " + fmtNum(GACHA10_PRICE) + "코인 (10% 할인) · " + round + " 회차");
      startGachaAnim(created, "gacha10");
      if (host && host.sfx) { try { host.sfx("fanfare"); } catch (e) {} }
    } else {
      toast("🎟️ 미니로또 1장 구매! " + created[0].numbers.join(", ") + " · " + round + " 회차 (" + TICKET_PRICE + "코인)");
      if (host && host.sfx) { try { host.sfx("coin"); } catch (e) {} }
    }
    render();
    updateDots();
    return created;
  }

  // ---------- draw ----------
  // 20:35 KST 이후: 회차 당첨번호가 없으면 1회만 공정 랜덤 추첨 → camp_lotto_draws(round_date PK, 충돌 무시 insert/재조회)
  function ensureDraw(now) {
    now = (now === undefined) ? nowMs() : now;
    var round = latestDrawableRound(now);
    var existing = getDraw(round);
    if (existing) return Promise.resolve(existing);
    if (state.drawing) return state.drawing;
    state.drawing = (function () {
      var ready = (state.dbMode === "local") ? Promise.resolve() : refreshFromDb();
      return Promise.resolve(ready).then(function () {
        var again = getDraw(round);
        if (again) return again;
        if (state.dbMode === "local" || !getDb()) return localDraw(round, now);
        return drawOnDb(round, now);
      }).then(function (d) { state.drawing = null; return d; }, function (e) { state.drawing = null; return null; });
    })();
    return state.drawing;
  }
  function localDraw(round, now) {
    var have = getDraw(round);
    if (have) return have;
    var res = randomDrawResult();
    var row = normalizeDraw({
      round_date: round, numbers: res.numbers, bonus: res.bonus,
      jackpot: computeJackpotFor(round), winner_count: 0, created_at: new Date(now).toISOString()
    });
    // 1등 배출 수는 이 기기가 알고 있는 티켓 기준으로 기록(로컬 모드)
    row.winner_count = countFirstWinners(round, row);
    state.draws[round] = row;
    saveLocalDraws();
    return row;
  }
  function drawOnDb(round, now) {
    var db = getDb();
    var res = randomDrawResult();
    var jackpot = computeJackpotFor(round);
    var preview = { round_date: round, numbers: res.numbers, bonus: res.bonus };
    var winners = countFirstWinners(round, preview);
    var row = normalizeDraw({
      round_date: round, numbers: res.numbers, bonus: res.bonus,
      jackpot: jackpot, winner_count: winners, created_at: new Date(now).toISOString()
    });
    return runQuery(db.from("camp_lotto_draws").upsert(row, { onConflict: "round_date", ignoreDuplicates: true })).then(function (u) {
      if (u && u.error && isMissingTable(u)) { setLocal("missing-table"); return localDraw(round, now); }
      if (u && u.error) return localDraw(round, now);
      // 충돌 무시 insert 뒤 재조회 → 먼저 저장된(진짜) 당첨번호를 모든 친구가 동일하게 사용
      return runQuery(db.from("camp_lotto_draws").select("*").eq("round_date", round).maybeSingle()).then(function (s) {
        if (s && !s.error && s.data && s.data.round_date) {
          var stored = normalizeDraw(s.data);
          state.draws[stored.round_date] = stored;
          saveLocalDraws();
          return stored;
        }
        state.draws[row.round_date] = row;
        saveLocalDraws();
        return row;
      });
    });
  }

  // ---------- claim (정산 멱등: claimed) ----------
  function claimTickets(now) {
    now = (now === undefined) ? nowMs() : now;
    var latest = latestDrawableRound(now);
    var claims = [];
    ticketsList().forEach(function (t) {
      if (!isMine(t) || t.claimed) return;
      if (t.round_date > latest) return; // 아직 추첨 전 회차
      var d = getDraw(t.round_date);
      if (!d) return;
      var rank = evaluateTicket(t.numbers, d);
      var prize = prizeFor(rank, d, t.round_date);
      if (rank === 0) prize = 0;
      t.claimed = true; t.rank = rank; t.prize = prize;
      if (prize > 0 && host && host.addCoins) { try { host.addCoins(prize); } catch (e) {} }
      updateTicketDb(t);
      claims.push({ ticket: t, draw: d, rank: rank, prize: prize });
    });
    if (claims.length > 0) {
      saveLocalTickets();
      feedbackClaims(claims);
      try { if (host && host.sync) host.sync(); } catch (e) {}
      try { if (host && host.checkTitles) host.checkTitles(); } catch (e) {}
      sendPeer("claim");
    }
    return claims;
  }
  // v8.2: 정산 결과 — 새로 확정된 건만 1회 알림(중복 방지 키) · 당첨(코인 획득) 시 채팅에만 축하 로그 · 팝업/토스트 알림
  function feedbackClaims(claims) {
    var noticeItems = [];
    claims.forEach(function (c) {
      var t = c.ticket;
      var nkey = "lotto:" + t.id + ":" + t.round_date;
      var already = false;
      try { if (host && typeof host.hasNotice === "function") already = !!host.hasNotice(nkey); } catch (e) {}
      if (already) return;
      try { if (host && typeof host.markNotice === "function") host.markNotice(nkey); } catch (e) {}
      var matched = countMatches(t.numbers, c.draw);
      if (c.rank === 1) {
        var msg = "💸 [인생역전!] " + t.name + " · 미니로또 1등! 4개 일치 (" + t.numbers.join(", ") + ") → +" + fmtNum(c.prize) + "코인!! (" + t.round_date + " 회차)";
        toast("💸💸 미니로또 1등!! +" + fmtNum(c.prize) + "코인 · 칭호 [💸 인생역전] 해금!");
        if (host && host.unlockTitle) { try { host.unlockTitle(TITLE_ID); } catch (e) {} }
        if (host && host.sfx) { try { host.sfx("fanfare"); } catch (e) {} }
        if (host && host.fireworkShow) { try { host.fireworkShow(4500); } catch (e) {} }
        if (host && host.postBoast) { try { host.postBoast(msg, t.name); } catch (e) {} }
        noticeItems.push({ game: "lotto", icon: "💸", title: "미니로또 1등! · " + t.round_date + " 회차", detail: t.numbers.join(" ") + " → +" + fmtNum(c.prize) + "코인 · 칭호 [💸 인생역전] 해금!", win: true });
      } else if (c.rank === 2) {
        var msg2 = "🎉 [미니로또 2등!] " + t.name + " · 3개+보너스 적중 → +" + fmtNum(c.prize) + "코인! (" + t.round_date + " 회차)";
        toast("🎉 미니로또 2등!! 3개+보너스 → +" + fmtNum(c.prize) + "코인!");
        if (host && host.sfx) { try { host.sfx("fanfare"); } catch (e) {} }
        if (host && host.fireworkShow) { try { host.fireworkShow(3000); } catch (e) {} }
        if (host && host.postBoast) { try { host.postBoast(msg2, t.name); } catch (e) {} }
        noticeItems.push({ game: "lotto", icon: "🎉", title: "미니로또 2등! · " + t.round_date + " 회차", detail: t.numbers.join(" ") + " · 3개+보너스 적중 → +" + fmtNum(c.prize) + "코인", win: true });
      } else if (c.rank === 3) {
        var msg3 = "🥉 [미니로또 3등!] " + t.name + " · 3개 일치 → +" + fmtNum(c.prize) + "코인 (" + t.round_date + " 회차)";
        toast("🥉 미니로또 3등! 3개 일치 → +" + fmtNum(c.prize) + "코인");
        if (host && host.sfx) { try { host.sfx("coin"); } catch (e) {} }
        if (host && host.postBoast) { try { host.postBoast(msg3, t.name); } catch (e) {} }
        noticeItems.push({ game: "lotto", icon: "🥉", title: "미니로또 3등! · " + t.round_date + " 회차", detail: t.numbers.join(" ") + " · 3개 일치 → +" + fmtNum(c.prize) + "코인", win: true });
      } else if (c.rank === 4) {
        var msg4 = "🎟️ [미니로또 4등!] " + t.name + " · 2개 일치 → +" + fmtNum(c.prize) + "코인 (" + t.round_date + " 회차)";
        toast("4등! 2개 일치 → +" + fmtNum(c.prize) + "코인 (소소한 이득)");
        if (host && host.postBoast) { try { host.postBoast(msg4, t.name); } catch (e) {} }
        noticeItems.push({ game: "lotto", icon: "🎟️", title: "미니로또 4등 · " + t.round_date + " 회차", detail: t.numbers.join(" ") + " · 2개 일치 → +" + fmtNum(c.prize) + "코인 (소소한 이득)", win: true });
      } else {
        noticeItems.push({ game: "lotto", icon: "😢", title: "미니로또 결과 · " + t.round_date + " 회차", detail: t.numbers.join(" ") + " · 꽝… (" + matched + "개 일치)", win: false });
      }
    });
    if (noticeItems.length > 0) {
      try { if (host && typeof host.showSettleNotice === "function") host.showSettleNotice(noticeItems); } catch (e) {}
    }
  }

  // ---------- animations ----------
  function startGachaAnim(tickets, mode) {
    state.gachaAnim = { active: true, tickets: tickets.map(function (t) { return { numbers: t.numbers.slice(), no: t.ticket_no }; }), revealed: 0, mode: mode || "gacha" };
    renderGachaStage();
    (function step() {
      if (!state.gachaAnim || !state.gachaAnim.active) return;
      state.gachaAnim.revealed += 1;
      if (host && host.sfx) { try { host.sfx("click"); } catch (e) {} } // 한 장씩 팡! (음소거 존중)
      if (state.gachaAnim.revealed >= state.gachaAnim.tickets.length) {
        state.gachaAnim.active = false;
        renderGachaStage();
        return;
      }
      renderGachaStage();
      try { gachaTimer = setTimeout(step, GACHA_STEP_MS); } catch (e) {}
    })();
  }
  function stopGachaAnim() {
    state.gachaAnim.active = false;
    gachaTimer = null;
  }
  function startDrawAnim(draw) {
    state.drawAnim = { active: true, round: draw.round_date, numbers: draw.numbers.slice(), bonus: draw.bonus, revealed: 0 };
    (function step() {
      if (!state.drawAnim || !state.drawAnim.active) return;
      state.drawAnim.revealed += 1;
      var total = PICK_COUNT + 1;
      if (state.drawAnim.revealed >= total) {
        state.drawAnim.active = false;
        renderDrawStage();
        return;
      }
      if (host && host.sfx) { try { host.sfx(state.drawAnim.revealed >= PICK_COUNT ? "fanfare" : "item"); } catch (e) {} }
      renderDrawStage();
      try { setTimeout(step, DRAW_STEP_MS); } catch (e) {}
    })();
  }
  function maybeStartDrawAnim(draw) {
    if (!draw || state.lastAnimatedRound === draw.round_date) return false;
    state.lastAnimatedRound = draw.round_date;
    startDrawAnim(draw);
    return true;
  }

  // ---------- rendering ----------
  function updateBadges() {
    // v8.2: 개발용·기술용 문구 정리 — 로컬 동작은 '로컬 모드' · DB 연동 시 '실시간 연동 중'
    setText("lotto-local-badge", "로컬 모드");
    setText("lotto-sync-badge", "실시간 연동 중");
    show("lotto-local-badge", state.dbMode === "local");
    show("lotto-sync-badge", state.dbMode === "live");
  }
  function currentJackpot(now) {
    now = (now === undefined) ? nowMs() : now;
    var latest = latestDrawableRound(now);
    var next = addDaysKey(latest, 1);
    return computeJackpotFor(next);
  }
  function isOpen() { var m = el("lotto-modal"); return !!(m && !m.classList.contains("hidden")); }

  function render() {
    if (!initialized) return;
    updateBadges();
    ["buy", "mine", "history"].forEach(function (t) {
      var b = el("lotto-tab-" + t);
      if (b) b.classList.toggle("active", state.tab === t);
      show("lotto-panel-" + t, state.tab === t);
    });
    setText("lotto-coins", "🪙 " + fmtNum(coinsNow()));
    renderBuy();
    renderMine();
    renderHistory();
  }

  function renderCountdowns(now) {
    var dl = nextDailyMs(now, DEADLINE_MS) - now;
    var dr = nextDailyMs(now, DRAW_MS) - now;
    setText("lotto-countdown-deadline", "⏰ 20:30 마감까지 " + fmtCountdown(dl));
    setText("lotto-countdown-draw", "🎲 20:35 추첨까지 " + fmtCountdown(dr));
  }

  function renderBuy() {
    var now = nowMs();
    var round = roundForPurchase(now);
    var mine = myTicketsForRound(round);
    var remaining = Math.max(0, MAX_TICKETS - mine.length);
    var coins = coinsNow();
    renderCountdowns(now);
    setText("lotto-round-label", "🎟️ " + round + " 회차 · 20:30 KST 마감 (20:30 이후 구매는 다음날 회차)");
    setText("lotto-my-count", "이번 회차 내 티켓 " + mine.length + " / " + MAX_TICKETS + "장 · 남은 한도 " + remaining + "장");
    setText("lotto-jackpot", "💰 현재 누적 잭팟 " + fmtNum(currentJackpot(now)) + "코인 (기본 " + JACKPOT_BASE + " + 1등 없을 때마다 이월 +" + JACKPOT_STEP + ")");
    setText("lotto-selected", "선택: " + (state.selected.length ? state.selected.join(", ") : "없음") + " (" + state.selected.length + "/4)");

    // 1~15 번호판
    var board = el("lotto-board");
    if (board) {
      board.innerHTML = "";
      for (var n = 1; n <= NUM_MAX; n++) {
        (function (num) {
          var on = state.selected.indexOf(num) >= 0;
          var b = mk("button", "lotto-num-btn" + (on ? " active" : ""), String(num));
          b.type = "button";
          b.id = "lotto-num-" + num;
          b.setAttribute("data-num", String(num));
          b.setAttribute("aria-pressed", on ? "true" : "false");
          b.onclick = function () { toggleNum(num); };
          board.appendChild(b);
        })(n);
      }
    }

    // 원클릭 버튼: 자동 / 1장 / 자동 5장 / 가챠 10연차
    var autoBtn = el("lotto-auto-btn");
    if (autoBtn) { autoBtn.disabled = false; autoBtn.classList.remove("disabled"); autoBtn.textContent = "🎲 자동"; }
    var buyBtn = el("lotto-buy-btn");
    if (buyBtn) {
      var canSingle = validNumbers(state.selected) && remaining >= 1 && coins >= TICKET_PRICE;
      buyBtn.disabled = !canSingle;
      buyBtn.classList.toggle("disabled", !canSingle);
      buyBtn.textContent = "🎟️ 1장 구매 (" + TICKET_PRICE + "코인)";
    }
    var g5 = el("lotto-gacha5-btn");
    if (g5) {
      var can5 = remaining >= GACHA5_COUNT && coins >= GACHA5_PRICE;
      g5.disabled = !can5;
      g5.classList.toggle("disabled", !can5);
      g5.textContent = "🎲 자동 5장 (" + GACHA5_PRICE + "코인)";
    }
    var g10 = el("lotto-gacha10-btn");
    if (g10) {
      var can10 = remaining >= GACHA10_COUNT && coins >= GACHA10_PRICE;
      g10.disabled = !can10;
      g10.classList.toggle("disabled", !can10);
      g10.textContent = "🎰 가챠 10연차 (" + GACHA10_PRICE + "코인 · 10% 할인!)";
    }
    var g10Note = el("lotto-gacha10-note");
    if (g10Note) {
      var note = "";
      if (remaining < GACHA10_COUNT) note = "※ 남은 한도가 " + GACHA10_COUNT + "장일 때만 활성 (현재 " + remaining + "장 남음)";
      else if (coins < GACHA10_PRICE) note = "※ 잔액 부족 (필요 " + GACHA10_PRICE + "코인 · 보유 " + fmtNum(coins) + "코인)";
      else note = "※ " + GACHA10_COUNT + "장을 " + GACHA10_PRICE + "코인에! (정가 " + (TICKET_PRICE * GACHA10_COUNT) + "코인 → 10% 할인)";
      g10Note.textContent = note;
    }

    renderGachaStage();
    renderBuyers(round, now);
    renderDrawStage();
    renderRevealList(now);
  }

  function renderGachaStage() {
    var box = el("lotto-gacha-stage");
    if (!box) return;
    box.innerHTML = "";
    var ga = state.gachaAnim;
    if (!ga || !ga.tickets || ga.tickets.length === 0) {
      show("lotto-gacha-stage", false);
      return;
    }
    show("lotto-gacha-stage", true);
    ga.tickets.forEach(function (t, i) {
      var shown = !ga.active || i < ga.revealed;
      var chip = mk("span", "lotto-gacha-chip" + (shown ? " pop" : " pending"), shown ? (t.numbers.join(" ")) : "?? ??");
      chip.setAttribute("data-gacha-index", String(i));
      box.appendChild(chip);
    });
  }

  // 20:30/20:35 이전에는 친구별 "몇 장 샀는지"만 — 선택 번호는 비공개
  function renderBuyers(round, now) {
    var box = el("lotto-buyers");
    if (!box) return;
    box.innerHTML = "";
    var list = ticketsForRound(round);
    var byPlayer = {};
    list.forEach(function (t) {
      var key = isMine(t) ? "__me__" : t.player_id;
      if (!byPlayer[key]) byPlayer[key] = { name: isMine(t) ? myNick() + " (나)" : t.name, count: 0, isMe: isMine(t) };
      byPlayer[key].count += 1;
    });
    var keys = Object.keys(byPlayer);
    if (keys.length === 0) {
      box.appendChild(mk("div", "lotto-buyers-empty", "아직 " + round + " 회차에 구매한 친구가 없어요 — 1등이 되고 싶다면 먼저 사 보세요!"));
      return;
    }
    box.appendChild(mk("div", "lotto-buyers-title", "👥 " + round + " 회차 구매 현황 (20:35 추첨 전에는 장수만 공개 · 번호는 비공개)"));
    keys.sort(function (a, b) { return byPlayer[b].count - byPlayer[a].count; }).forEach(function (k) {
      var p = byPlayer[k];
      box.appendChild(mk("div", "lotto-buyer-row" + (p.isMe ? " me" : ""), "🎟️ " + p.name + " · " + p.count + "장"));
    });
  }

  function renderDrawStage() {
    var box = el("lotto-draw-stage");
    if (!box) return;
    box.innerHTML = "";
    var now = nowMs();
    var latest = latestDrawableRound(now);
    var draw = getDraw(latest);
    var anim = state.drawAnim;
    if (!draw) {
      setText("lotto-draw-result", "🎲 " + latest + " 회차 추첨 대기 중 — 20:35 KST 이후 첫 접속/모달 오픈 시 1회만 공정 추첨되어 저장됩니다.");
      return;
    }
    var animating = !!(anim && anim.active && anim.round === draw.round_date);
    var revealed = animating ? anim.revealed : (PICK_COUNT + 1);
    // 공 4개 + 보너스 1개
    var row = mk("div", "lotto-balls-row");
    for (var i = 0; i < PICK_COUNT; i++) {
      var shown = i < revealed;
      var ball = mk("span", "lotto-ball" + (shown ? " pop" : " pending") + (animating && i === revealed - 1 ? " rolling" : ""), shown ? String(draw.numbers[i]) : "?");
      ball.setAttribute("data-ball", String(i));
      row.appendChild(ball);
    }
    row.appendChild(mk("span", "lotto-plus", "+"));
    var bonusShown = revealed > PICK_COUNT;
    var bonusBall = mk("span", "lotto-ball bonus" + (bonusShown ? " pop" : " pending"), bonusShown ? String(draw.bonus) : "?");
    bonusBall.setAttribute("data-ball", "bonus");
    row.appendChild(bonusBall);
    box.appendChild(row);
    var winners = countFirstWinners(draw.round_date, draw);
    setText("lotto-draw-result", "🎉 " + draw.round_date + " 회차 당첨번호 — 일반 " + draw.numbers.join(", ") + " + 보너스 " + draw.bonus
      + " · 잭팟 " + fmtNum(draw.jackpot) + "코인 · 1등 " + winners + "명"
      + (draw.winner_count === 0 && winners === 0 ? " · 1등 없음 → 다음 회차 잭팟 +" + JACKPOT_STEP + " 이월!" : ""));
  }

  // 20:35 이후 공개: 친구 티켓 번호 + 등수
  function renderRevealList(now) {
    var box = el("lotto-reveal-list");
    if (!box) return;
    box.innerHTML = "";
    var round = latestDrawableRound(now);
    var list = ticketsForRound(round);
    var draw = getDraw(round);
    box.appendChild(mk("div", "lotto-reveal-title", "📜 " + round + " 회차 티켓 공개 (20:35 추첨 후 번호 공개)"));
    if (list.length === 0) {
      box.appendChild(mk("div", "lotto-buyers-empty", "이 회차에 구매된 티켓이 없어요."));
      return;
    }
    var byPlayer = {};
    list.forEach(function (t) {
      var key = isMine(t) ? "__me__" : t.player_id;
      if (!byPlayer[key]) byPlayer[key] = { name: isMine(t) ? myNick() + " (나)" : t.name, tickets: [], isMe: isMine(t) };
      byPlayer[key].tickets.push(t);
    });
    Object.keys(byPlayer).forEach(function (k) {
      var p = byPlayer[k];
      p.tickets.sort(function (a, b) { return a.ticket_no - b.ticket_no; });
      var lines = p.tickets.map(function (t) {
        var nums = (draw && Array.isArray(t.numbers)) ? t.numbers.join(" ") : "비공개";
        var rank = draw ? evaluateTicket(t.numbers, draw) : 0;
        return "#" + t.ticket_no + " " + nums + (draw ? " → " + rankName(rank) : "");
      });
      var row = mk("div", "lotto-reveal-row" + (p.isMe ? " me" : ""));
      row.setAttribute("data-reveal-player", p.name);
      row.appendChild(mk("span", "lotto-reveal-name", p.name + " (" + p.tickets.length + "장): "));
      row.appendChild(mk("span", "lotto-reveal-nums", lines.join(" / ")));
      box.appendChild(row);
    });
  }

  function renderMine() {
    var box = el("lotto-panel-mine");
    if (!box) return;
    box.innerHTML = "";
    var now = nowMs();
    var latest = latestDrawableRound(now);
    var mine = ticketsList().filter(isMine).sort(function (a, b) {
      if (a.round_date !== b.round_date) return a.round_date < b.round_date ? 1 : -1;
      return a.ticket_no - b.ticket_no;
    });
    if (mine.length === 0) {
      box.appendChild(mk("div", "lotto-empty", "아직 구매한 티켓이 없어요. 구매·추첨 탭에서 1~15 중 4개를 골라 도전!"));
      return;
    }
    mine.forEach(function (t) {
      var d = getDraw(t.round_date);
      var drawn = !!d && t.round_date <= latest;
      var stateTxt, cls = "lotto-mine-row";
      if (!drawn) { stateTxt = "⏳ 추첨 전"; cls += " pending"; }
      else {
        var rank = evaluateTicket(t.numbers, d);
        if (rank === 1) { stateTxt = "🥇 1등! +" + fmtNum(t.prize || prizeFor(1, d, t.round_date)) + "코인"; cls += " win1"; }
        else if (rank === 2) { stateTxt = "🥈 2등! +" + fmtNum(t.prize || PRIZE[2]) + "코인"; cls += " win"; }
        else if (rank === 3) { stateTxt = "🥉 3등! +" + fmtNum(t.prize || PRIZE[3]) + "코인"; cls += " win"; }
        else if (rank === 4) { stateTxt = "4등 +" + fmtNum(t.prize || PRIZE[4]) + "코인 (소소한 이득)"; cls += " win4"; }
        else stateTxt = "꽝… (" + countMatches(t.numbers, d) + "개 일치)";
      }
      var row = mk("div", cls);
      row.setAttribute("data-ticket-id", t.id);
      row.setAttribute("data-round", t.round_date);
      row.appendChild(mk("span", "lotto-mine-nums", "🎟️ " + t.round_date + " #" + t.ticket_no + " · " + t.numbers.join(" ")));
      row.appendChild(mk("span", "lotto-mine-state", " · " + stateTxt));
      box.appendChild(row);
    });
  }

  function renderHistory() {
    var box = el("lotto-panel-history");
    if (!box) return;
    box.innerHTML = "";
    var draws = Object.keys(state.draws).map(function (k) { return state.draws[k]; }).sort(function (a, b) { return a.round_date < b.round_date ? 1 : -1; });
    box.appendChild(mk("div", "lotto-history-head", "📚 역대 당첨 번호 (최신순 · 잭팟은 1등 없을 때 +" + JACKPOT_STEP + " 이월)"));
    if (draws.length === 0) {
      box.appendChild(mk("div", "lotto-empty", "아직 추첨 기록이 없어요. 매일 20:35 KST에 추첨합니다!"));
      return;
    }
    draws.forEach(function (d) {
      var row = mk("div", "lotto-history-row");
      row.setAttribute("data-draw-round", d.round_date);
      var winners = countFirstWinners(d.round_date, d);
      row.textContent = "🎲 " + d.round_date + " · " + d.numbers.join(", ") + " + 보너스 " + d.bonus
        + " · 잭팟 " + fmtNum(d.jackpot) + "코인 · 1등 " + winners + "명";
      box.appendChild(row);
    });
  }

  // ---------- notify / tick / open / init ----------
  function hasNotify() {
    var now = nowMs();
    var latest = latestDrawableRound(now);
    var d = getDraw(latest);
    if (d) {
      var mineInRound = ticketsForRound(latest).some(isMine);
      if (mineInRound && loadSeen() !== latest) return true; // 추첨 완료 → 아직 안 본 결과
    }
    // 미정산(미수령) 티켓
    var pending = ticketsList().some(function (t) {
      if (!isMine(t) || t.claimed) return false;
      if (t.round_date > latest) return false;
      return !!getDraw(t.round_date);
    });
    return pending;
  }
  function tick() {
    if (!initialized) return;
    var now = nowMs();
    var latest = latestDrawableRound(now);
    if (!getDraw(latest) && !state.drawing) { ensureDrawData(); return; }
    var claims = claimTickets(now);
    if (claims.length > 0) { markSeen(latest); render(); }
    else if (isOpen() && !(state.gachaAnim && state.gachaAnim.active) && !(state.drawAnim && state.drawAnim.active)) render();
    updateDots();
  }
  function ensureDrawData() {
    var now = nowMs();
    var ready = (state.dbMode === "local") ? Promise.resolve() : refreshFromDb();
    return Promise.resolve(ready).then(function () {
      return ensureDraw(now);
    }).then(function (draw) {
      if (draw) {
        maybeStartDrawAnim(draw);
        markSeen(draw.round_date);
      }
      claimTickets(now);
      updateDots();
      if (isOpen()) render();
      return draw;
    });
  }
  function markSeen(round) {
    if (!round) return;
    var latest = latestDrawableRound(nowMs());
    if (round === latest && loadSeen() !== round) saveSeen(round);
  }
  function open() {
    if (!initialized) return;
    if (host && typeof host.openGamesTab === "function") host.openGamesTab("lotto");
    else if (host && host.openModal) host.openModal("lotto-modal");
    state.tab = "buy";
    render();
    ensureDrawData();
  }
  function close() {
    if (host && typeof host.closeGamesModal === "function") host.closeGamesModal();
    else if (host && host.closeModal) host.closeModal("games-modal");
  }

  function init(h) {
    if (initialized) return;
    host = h || {};
    loadLocal();
    var bind = function (id, fn) {
      var b = el(id);
      if (b) b.addEventListener("click", function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); fn(ev); });
    };
    bind("open-lotto-btn", open);
    bind("lotto-tab-buy", function () { state.tab = "buy"; render(); });
    bind("lotto-tab-mine", function () { state.tab = "mine"; render(); });
    bind("lotto-tab-history", function () { state.tab = "history"; render(); });
    bind("lotto-auto-btn", function () { autoPick(); });
    bind("lotto-buy-btn", function () { buySingle(); });
    bind("lotto-gacha5-btn", function () { buyGacha5(); });
    bind("lotto-gacha10-btn", function () { buyGacha10(); });

    initialized = true;
    updateBadges();
    updateDots();
    try {
      if (typeof setInterval === "function") setInterval(function () { tick(); }, 30000);
    } catch (e) {}
    // v8.2: 접속 시 자동 정산 — 내 티켓이 있을 때만 지난 회차 추첨/수령 확인 후 결과 알림
    try { Promise.resolve().then(function () { return autoSettleOnBoot(); }).catch(function () {}); } catch (e) {}
  }

  function autoSettleOnBoot() {
    var mineAll = ticketsList().filter(isMine);
    if (mineAll.length === 0) { updateDots(); return Promise.resolve(null); }
    var ready = (state.dbMode === "local") ? Promise.resolve() : refreshFromDb();
    return Promise.resolve(ready).then(function () {
      var now = nowMs();
      var latest = latestDrawableRound(now);
      var mine = ticketsList().filter(function (t) { return isMine(t) && t.round_date <= latest; });
      if (mine.length === 0) { updateDots(); return null; }
      var needDraw = mine.some(function (t) { return !t.claimed && !getDraw(t.round_date); });
      if (needDraw) return ensureDrawData();
      var claims = claimTickets(now);
      if (claims.length > 0) { markSeen(latest); render(); }
      updateDots();
      return null;
    });
  }

  // ---------- test/debug hooks ----------
  function _test() {
    return {
      VERSION: "8.3",
      TITLE_ID: TITLE_ID,
      NUM_MAX: NUM_MAX,
      PICK_COUNT: PICK_COUNT,
      MAX_TICKETS: MAX_TICKETS,
      TICKET_PRICE: TICKET_PRICE,
      GACHA5_COUNT: GACHA5_COUNT, GACHA5_PRICE: GACHA5_PRICE,
      GACHA10_COUNT: GACHA10_COUNT, GACHA10_PRICE: GACHA10_PRICE,
      DEADLINE_MS: DEADLINE_MS, DRAW_MS: DRAW_MS,
      JACKPOT_BASE: JACKPOT_BASE, JACKPOT_STEP: JACKPOT_STEP,
      PRIZE: PRIZE,
      roundForPurchase: roundForPurchase,
      latestDrawableRound: latestDrawableRound,
      deadlineMsOfRound: deadlineMsOfRound,
      drawMsOfRound: drawMsOfRound,
      kstDayInfo: kstDayInfo,
      validNumbers: validNumbers,
      randomNumbers: randomNumbers,
      randomDrawResult: randomDrawResult,
      evaluateTicket: evaluateTicket,
      prizeFor: prizeFor,
      computeJackpotFor: computeJackpotFor,
      currentJackpot: currentJackpot,
      countFirstWinners: countFirstWinners,
      open: open,
      close: close,
      isOpen: isOpen,
      ensureDraw: ensureDraw,
      ensureDrawData: ensureDrawData,
      refreshFromDb: refreshFromDb,
      claimTickets: claimTickets,
      tick: tick,
      toggleNum: toggleNum,
      autoPick: autoPick,
      buySingle: buySingle,
      buyGacha5: buyGacha5,
      buyGacha10: buyGacha10,
      buyBatch: buyBatch,
      startDrawAnim: startDrawAnim,
      hasNotify: hasNotify,
      render: render,
      now: nowMs,
      setClock: function (ms) { clockOverride = (ms === null || ms === undefined) ? null : ms; },
      state: function () { return state; },
      tickets: function () { return JSON.parse(JSON.stringify(state.tickets)); },
      draws: function () { return JSON.parse(JSON.stringify(state.draws)); },
      selected: function () { return state.selected.slice(); },
      gachaState: function () { return { active: !!state.gachaAnim.active, total: state.gachaAnim.tickets.length, revealed: state.gachaAnim.revealed, mode: state.gachaAnim.mode }; },
      drawAnimState: function () { return { active: !!state.drawAnim.active, round: state.drawAnim.round, revealed: state.drawAnim.revealed, total: PICK_COUNT + 1 }; },
      dbMode: function () { return state.dbMode; },
      localReason: function () { return state.localReason; },
      localBadge: function () { var e = el("lotto-local-badge"); return !!(e && !e.classList.contains("hidden")); },
      syncBadge: function () { var e = el("lotto-sync-badge"); return !!(e && !e.classList.contains("hidden")); },
      textOf: function (id) { var e = el(id); return e ? e.textContent : ""; },
      resetStateForTest: function () {
        state.tickets = {}; state.draws = {}; state.selected = []; state.tab = "buy";
        state.dbMode = "idle"; state.localReason = ""; state.lastAnimatedRound = "";
        state.gachaAnim = { active: false, tickets: [], revealed: 0, mode: "" };
        state.drawAnim = { active: false, round: "", numbers: [], bonus: null, revealed: 0 };
        state.drawing = null;
      }
    };
  }

  window.Lotto = {
    VERSION: "8.3",
    init: init,
    open: open,
    close: close,
    render: render,
    tick: tick,
    onPeerEvent: onPeerEvent,
    titleQualified: function () { return ticketsList().some(function (t) { return isMine(t) && t.claimed && t.rank === 1; }); },
    hasNotify: hasNotify,
    evaluateTicket: evaluateTicket,
    _test: _test()
  };
})();
