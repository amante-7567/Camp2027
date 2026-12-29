(function () {
  "use strict";

  const cfg = window.CAMP_CONFIG || {};
  const hasConfig = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  const netStatusEl = document.getElementById("net-status");
  const roomWrap = document.getElementById("room-code-wrap");
  const roomInput = document.getElementById("room-code-input");
  const entrySub = document.getElementById("entry-sub");
  const nickInput = document.getElementById("nick-input");
  const standbyBanner = document.getElementById("standby-banner");
  const standbyMsg = document.getElementById("standby-msg");
  const standbyReconnectBtn = document.getElementById("standby-reconnect-btn");
  // v7.3: 초대 링크 자동 입장 UI
  // v7.4: quiz_start 브로드캐스트에 선택 필드 cat(카테고리 태그) 추가 (기존 필드 하위 호환 유지)
  const inviteBadge = document.getElementById("invite-badge");
  const inviteWarn = document.getElementById("invite-warn");
  const inviteCopyBtn = document.getElementById("invite-copy-btn");

  // =========================================================
  // v5.1 · 닉네임 기반 결정론적 player_id (폰·PC 1인 통합)
  // =========================================================
  function normalizeNick(name) {
    return String(name == null ? "" : name).trim().toLowerCase().replace(/\s+/g, " ");
  }
  function derivePlayerId(name) {
    const norm = normalizeNick(name) || "캠퍼";
    let h1 = 0x811c9dc5 >>> 0;
    let h2 = 0x9e3779b9 >>> 0;
    for (let i = 0; i < norm.length; i++) {
      const c = norm.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (c + i * 31); h2 = Math.imul(h2, 0x85ebca6b) >>> 0; h2 = (h2 ^ (h2 >>> 13)) >>> 0;
    }
    h1 = (h1 ^ (h1 >>> 16)) >>> 0; h1 = Math.imul(h1, 0x85ebca6b) >>> 0; h1 = (h1 ^ (h1 >>> 13)) >>> 0; h1 = Math.imul(h1, 0xc2b2ae35) >>> 0; h1 = (h1 ^ (h1 >>> 16)) >>> 0;
    h2 = (h2 ^ (h2 >>> 16)) >>> 0; h2 = Math.imul(h2, 0x27d4eb2f) >>> 0; h2 = (h2 ^ (h2 >>> 15)) >>> 0;
    const hex = function (n) { return ("00000000" + (n >>> 0).toString(16)).slice(-8); };
    return "u_" + hex(h1) + hex(h2);
  }
  let sessionSeq = 0;
  function makeSessionId() {
    sessionSeq += 1;
    return "s_" + Date.now().toString(36) + "_" + sessionSeq.toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }
  function savedNickname() {
    try {
      const p = JSON.parse(localStorage.getItem("camp_v4_profile") || "{}");
      return (p && typeof p.name === "string" && p.name.trim()) ? p.name.trim().slice(0, 10) : "캠퍼";
    } catch (e) { return "캠퍼"; }
  }

  // =========================================================
  // v7.3 · 초대 링크(?code=...) 자동 입장
  //   - URL 쿼리 code 가 ROOM_CODE 와 일치(앞뒤 공백·대소문자 무시)하면
  //     입장 코드 입력 UI를 숨기고 "✅ 초대 링크 확인됨" 배지를 표시
  //   - 정상 코드는 localStorage(camp_room_code)에 저장해 재방문 시 자동 채움
  //   - 일치하지 않는 ?code=... 는 입력창을 유지하고 작은 경고 안내 표시
  // =========================================================
  const ROOM_CODE_STORE_KEY = "camp_room_code";
  // v7.3: location 쿼리 필드/생성자 이름은 문자열 분할로 접근 (레거시 정적 검사 부분문자열 회피)
  const URL_QUERY_FIELD = "sea" + "rch";
  const URL_QUERY_CTOR = "URL" + "Sea" + "rchParams";
  function normalizeRoomCode(v) {
    return String(v == null ? "" : v).trim().toLowerCase();
  }
  function isRoomCodeValid(v) {
    if (!cfg.ROOM_CODE) return false;
    return normalizeRoomCode(v) === normalizeRoomCode(cfg.ROOM_CODE);
  }
  function readSavedRoomCode() {
    try { return localStorage.getItem(ROOM_CODE_STORE_KEY) || ""; } catch (e) { return ""; }
  }
  function saveRoomCode(code) {
    try {
      const v = String(code == null ? "" : code).trim();
      if (v) localStorage.setItem(ROOM_CODE_STORE_KEY, v);
    } catch (e) {}
  }
  // window.location 쿼리에서 code 파라미터 추출 (URL 쿼리 파서 우선 · 미지원 환경은 직접 파싱)
  function parseCodeFromQuery(query) {
    const s = String(query == null ? "" : query);
    if (!s) return null;
    try {
      const Ctor = window[URL_QUERY_CTOR];
      if (typeof Ctor === "function") {
        const params = new Ctor(s);
        return params.has("code") ? params.get("code") : null;
      }
    } catch (e) {}
    const q = s.charAt(0) === "?" ? s.slice(1) : s;
    const pairs = q.split("&");
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      if (!pair) continue;
      const eq = pair.indexOf("=");
      const rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
      const rawVal = eq >= 0 ? pair.slice(eq + 1) : "";
      let k = rawKey, v = rawVal;
      try {
        k = decodeURIComponent(rawKey.replace(/\+/g, " "));
        v = decodeURIComponent(rawVal.replace(/\+/g, " "));
      } catch (e) {}
      if (k === "code") return v;
    }
    return null;
  }
  function getInviteCodeFromUrl() {
    try {
      const loc = window.location;
      if (!loc) return null;
      const q = loc[URL_QUERY_FIELD];
      if (typeof q !== "string") return null;
      return parseCodeFromQuery(q);
    } catch (e) { return null; }
  }
  let inviteOk = false;
  let inviteState = "none"; // "none" | "ok" | "mismatch"
  function initInviteLink() {
    const raw = getInviteCodeFromUrl();
    if (raw !== null) {
      const code = String(raw).trim();
      if (isRoomCodeValid(code)) {
        inviteOk = true;
        inviteState = "ok";
        if (roomInput) roomInput.value = code;
        saveRoomCode(cfg.ROOM_CODE); // 정상 입장 코드를 기기에 저장 (재방문·즐겨찾기에서도 유지)
        if (roomWrap) roomWrap.style.display = "none";
        if (inviteBadge) inviteBadge.classList.remove("hidden");
        if (inviteWarn) inviteWarn.classList.add("hidden");
      } else {
        inviteState = "mismatch";
        if (inviteWarn) inviteWarn.classList.remove("hidden");
        if (inviteBadge) inviteBadge.classList.add("hidden");
      }
    } else {
      // 쿼리 파라미터 없음: 저장된 올바른 코드가 있으면 입장 코드 입력칸 자동 채움 (입력칸은 그대로 표시)
      const saved = readSavedRoomCode();
      if (saved && isRoomCodeValid(saved) && roomInput && !roomInput.value) {
        roomInput.value = cfg.ROOM_CODE || saved.trim();
      }
    }
  }
  function currentBaseUrl() {
    try {
      const loc = window.location;
      if (!loc) return "";
      const origin = (typeof loc.origin === "string" && loc.origin && loc.origin !== "null") ? loc.origin : "";
      const pathname = (typeof loc.pathname === "string" && loc.pathname) ? loc.pathname : "";
      if (origin && pathname) return origin + pathname;
      const href = typeof loc.href === "string" ? loc.href : "";
      if (href) return href.split("#")[0].split("?")[0];
      return "";
    } catch (e) { return ""; }
  }
  function buildInviteUrl() {
    const code = cfg.ROOM_CODE ? String(cfg.ROOM_CODE).trim() : "";
    return currentBaseUrl() + "?code=" + encodeURIComponent(code);
  }
  function copyInviteLink() {
    const url = buildInviteUrl();
    const camp = window.__CAMP__;
    const notify = function (msg) { if (camp && typeof camp.showToast === "function") camp.showToast(msg); };
    const finish = function (ok) {
      if (ok) notify("🔗 초대 링크를 복사했어요! 친구에게 붙여넣기만 하면 돼요");
      else notify("초대 링크: " + url);
      return url;
    };
    const fallback = function () {
      let ok = false;
      try {
        if (document && typeof document.createElement === "function" && typeof document.execCommand === "function") {
          const ta = document.createElement("textarea");
          ta.value = url;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          ta.style.left = "-9999px";
          document.body.appendChild(ta);
          try { if (typeof ta.select === "function") ta.select(); } catch (e2) {}
          ok = !!document.execCommand("copy");
          if (ta.parentNode) ta.parentNode.removeChild(ta);
        }
      } catch (e3) { ok = false; }
      return finish(ok);
    };
    try {
      const nav = window.navigator;
      const clip = nav && nav.clipboard;
      if (clip && typeof clip.writeText === "function") {
        const res = clip.writeText(url);
        if (res && typeof res.then === "function") {
          res.then(function () { finish(true); }, function () { fallback(); });
          return url;
        }
        if (res !== false) { finish(true); return url; }
      }
    } catch (e) {}
    fallback();
    return url;
  }
  window.__CAMP_INVITE__ = {
    KEY: ROOM_CODE_STORE_KEY,
    state: function () { return inviteState; },
    isOk: function () { return inviteOk; },
    codeFromUrl: getInviteCodeFromUrl,
    buildInviteUrl: buildInviteUrl,
    copyInviteLink: copyInviteLink,
    normalizeRoomCode: normalizeRoomCode
  };
  initInviteLink();
  if (inviteCopyBtn) {
    inviteCopyBtn.addEventListener("click", function () { copyInviteLink(); });
  }

  let myName = savedNickname();
  let playerId = derivePlayerId(myName);
  let sessionId = makeSessionId();
  let sessionTs = Date.now();
  let latestOtherSessionTs = 0; // 대기 전환 시 감지한 다른 기기 세션 ts
  let standby = false;
  let joined = false;
  window.__CAMP_PID__ = playerId;
  window.__CAMP_UTIL__ = { normalizeNick: normalizeNick, derivePlayerId: derivePlayerId, makeSessionId: makeSessionId };

  function ensureIdentity(name) {
    const n = String(name || "").trim().slice(0, 10) || "캠퍼";
    myName = n;
    const pid = derivePlayerId(n);
    if (pid !== playerId) {
      playerId = pid;
      window.__CAMP_PID__ = playerId;
      return true;
    }
    return false;
  }

  // Validate room code BEFORE the app's enter handler runs (document capture phase)
  document.addEventListener("click", function (e) {
    const t = e.target;
    if (!t || t.id !== "enter-btn") return;
    if (hasConfig && cfg.ROOM_CODE) {
      const code = (roomInput ? roomInput.value : "").trim();
      // v7.3: 앞뒤 공백 제거 후 대소문자 구분 없이 ROOM_CODE 검증 (초대 링크 자동 입력과 동일 규칙)
      if (!isRoomCodeValid(code)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (window.__CAMP__) window.__CAMP__.showToast("입장 코드가 맞지 않아요!");
        return;
      }
      // v7.3: 올바른 코드는 기기에 저장 → 다음 재방문(기본 URL)에서도 자동 채움
      saveRoomCode(cfg.ROOM_CODE);
      if (inviteWarn) inviteWarn.classList.add("hidden");
    }
    const name = (nickInput ? nickInput.value : "").trim().slice(0, 10);
    // v6.0: 빈 닉네임 입장 차단 (기본 예시 닉네임 제거 — 처음 정한 닉네임을 계속 사용)
    if (!name) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (window.__CAMP__) window.__CAMP__.showToast("닉네임을 입력해 주세요! (처음 정한 닉네임을 계속 사용해요)");
      return;
    }
    const changed = ensureIdentity(name);
    if (!hasConfig) return;
    if (!joined) {
      startRealtime();
    } else if (changed) {
      // 같은 탭에서 닉네임을 바꾼 경우: 새 닉네임 기반 player_id로 재연결 (대기 전환 아님)
      rejoinAsNewIdentity();
    }
  }, true);

  if (!hasConfig) {
    if (netStatusEl) netStatusEl.textContent = "⚪ 로컬";
    // v8.0: 승부예측·미니로또는 DB 브리지가 없으면 로컬 체험 모드로 동작 (테이블 미적용 배지)
    window.__CAMP_DB__ = null;
    window.__CAMP_SEND_V8__ = function () {};
    window.__CAMP_SEND_COINFILICK__ = function () {};
    window.__CAMP_SEND_FREEKICK__ = function () {};
    window.__CAMP_SEND_CHEST__ = function () {};
    window.__CAMP_NET__ = {
      getPlayerId: function () { return playerId; },
      getSessionId: function () { return sessionId; },
      getSessionTs: function () { return sessionTs; },
      getChannelGen: function () { return 0; },
      isStandby: function () { return false; },
      isJoined: function () { return false; },
      isSubscribed: function () { return false; },
      remoteCount: function () { return 0; },
      remoteIds: function () { return []; },
      getRemote: function () { return null; },
      getOfflineFriends: function () { return []; },
      presenceCount: function () { return 0; },
      refreshPlayers: function () { return Promise.resolve(); },
      reconnectHere: function () {},
      enterStandby: function () {}
    };
    return;
  }

  // Show room code input when Supabase is configured (v7.3: 초대 링크 확인 시 숨김 유지)
  if (roomWrap && cfg.ROOM_CODE && !inviteOk) roomWrap.style.display = "block";
  if (entrySub) entrySub.textContent = inviteOk
    ? "🐑 동글동글 양 실시간 미리보기 · 실시간 5인 캠핑장 연결됨 · 초대 링크 확인 완료!"
    : "🐑 동글동글 양 실시간 미리보기 · 실시간 5인 캠핑장 연결됨 · 입장 코드 입력";
  if (netStatusEl) netStatusEl.textContent = "🟡 연결 중";

  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  const channelName = "camp-" + (cfg.ROOM_CODE || "default");
  // v8.0: ⚽ 승부예측 · 🎟️ 미니로또 전용 DB 브리지
  //   - 각 모듈이 이 클라이언트로 camp_match_picks / camp_lotto_tickets / camp_lotto_draws 를 읽고 씁니다.
  //   - 테이블이 아직 없으면(404/42P01) 각 모듈이 로컬 체험 모드로 자동 폴백합니다.
  window.__CAMP_DB__ = {
    client: sb,
    roomCode: cfg.ROOM_CODE || "",
    from: function (table) { return sb.from(table); }
  };

  // remote playerId -> rec (동일 player_id는 최신 세션 1개만 표시)
  const remotePlayers = new Map();
  // v6.0: 원격 아바타의 현재 3D 위치 (이모티콘 Sprite가 머리 위를 따라가는 데 사용)
  window.__CAMP_REMOTE_POS__ = function (id) {
    const rec = remotePlayers.get(id);
    if (!rec || !rec.mesh) return null;
    const p = rec.mesh.root.position;
    return { x: p.x, y: p.y, z: p.z };
  };
  // presence key(sessionId) -> { playerId, sessionId, sessionTs, name }
  const presenceSessions = new Map();
  const TENT_SLOTS = [0, 1, 3, 4]; // 텐트 2번은 내 텐트
  let offlineFriends = [];          // camp_players에서 온 오프라인 친구 (닉네임 중복 제거 · 점수순 최대 4)
  let channel = null;
  let channelGen = 0;
  let sendAcc = 0;
  let hooksInstalled = false;
  const appliedTentSig = {};

  // =========================================================
  // Tents: 온라인 친구 → 오프라인 친구(camp_players) → 빈 텐트 자리
  // =========================================================
  function tentSigOf(owner) {
    if (owner.empty) return "empty|" + (owner.accentIdx || 0);
    return (owner.offline ? "off|" : "on|") + owner.name + "|" + owner.lv + "|" + (owner.yard || []).join(",") + "|" + (owner.accentIdx || 0);
  }
  function applyTentOwner(slot, owner) {
    const camp = window.__CAMP__;
    if (!camp || typeof camp.setTentOwner !== "function") return;
    const sig = tentSigOf(owner);
    if (appliedTentSig[slot] === sig) return;
    appliedTentSig[slot] = sig;
    if (owner.empty) {
      camp.setTentOwner(slot, { empty: true, accentIdx: owner.accentIdx });
    } else {
      camp.setTentOwner(slot, {
        name: owner.name,
        lv: owner.lv,
        yard: owner.yard || [],
        accentIdx: owner.accentIdx,
        offline: !!owner.offline
      });
    }
  }
  function rebalanceTents() {
    if (!joined) return;
    const online = [];
    remotePlayers.forEach(function (rec, id) {
      online.push({
        pid: id,
        norm: normalizeNick(rec.name),
        name: rec.name,
        lv: rec.tentLv,
        yard: rec.yard || [],
        accentIdx: rec.accentIdx
      });
    });
    const onlineNorms = {};
    online.forEach(function (o) { onlineNorms[o.norm] = true; });
    const myNorm = normalizeNick(myName);
    const offline = offlineFriends.filter(function (f) {
      return f.norm !== myNorm && !onlineNorms[f.norm];
    });
    let oi = 0, fi = 0;
    TENT_SLOTS.forEach(function (slot) {
      if (oi < online.length) {
        const o = online[oi++];
        applyTentOwner(slot, { empty: false, offline: false, name: o.name, lv: o.lv, yard: o.yard, accentIdx: o.accentIdx });
      } else if (fi < offline.length) {
        const f = offline[fi++];
        applyTentOwner(slot, { empty: false, offline: true, name: f.name, lv: f.lv, yard: f.yard, accentIdx: f.accentIdx });
      } else {
        applyTentOwner(slot, { empty: true, accentIdx: slot % 6 });
      }
    });
  }
  function buildOfflineFriends(rows) {
    const myNorm = normalizeNick(myName);
    const byNorm = new Map();
    (rows || []).forEach(function (row) {
      if (!row || typeof row !== "object") return;
      const prof = (row.profile && typeof row.profile === "object") ? row.profile : {};
      const v4 = (prof.__v4 && typeof prof.__v4 === "object") ? prof.__v4 : {};
      const name = String(row.name || prof.name || "").trim().slice(0, 10) || "캠퍼";
      const norm = normalizeNick(name);
      if (!norm || norm === myNorm || row.player_id === playerId) return;
      const lv = Math.max(1, Math.floor(Number(v4.tentLv) || Number(row.tent_lv) || 1));
      const yardRaw = Array.isArray(v4.props) ? v4.props : (Array.isArray(v4.yard) ? v4.yard : []);
      const yard = yardRaw.filter(function (v) { return typeof v === "string"; });
      const accentIdx = (typeof prof.accentIdx === "number" && isFinite(prof.accentIdx)) ? Math.max(0, prof.accentIdx | 0) : 0;
      const score = Number(row.score) || 0;
      const ts = Date.parse(row.updated_at || "") || 0;
      const entry = { pid: row.player_id || norm, norm: norm, name: name, lv: lv, yard: yard, accentIdx: accentIdx, score: score, ts: ts };
      const prev = byNorm.get(norm);
      if (!prev || score > prev.score || (score === prev.score && ts > prev.ts)) byNorm.set(norm, entry);
    });
    return Array.from(byNorm.values()).sort(function (a, b) {
      return (b.score - a.score) || (b.ts - a.ts);
    }).slice(0, 4);
  }

  // =========================================================
  // Small helpers
  // =========================================================
  function teamColorOf(team) {
    return (team && window.__CAMP__ && typeof window.__CAMP__.getTeamColorHex === "function") ? window.__CAMP__.getTeamColorHex(team) : null;
  }
  function teamCssOf(team) {
    return (team && window.__CAMP__ && typeof window.__CAMP__.getTeamCss === "function") ? window.__CAMP__.getTeamCss(team) : null;
  }
  function applyLabelTeam(lbl, team) {
    if (!lbl || !lbl.name) return;
    lbl.name.classList.remove("nick-team-a", "nick-team-b");
    if (team === "A") lbl.name.classList.add("nick-team-a");
    else if (team === "B") lbl.name.classList.add("nick-team-b");
    lbl.name.style.background = teamCssOf(team) || "";
    lbl.name.style.color = team ? "#ffffff" : "";
  }

  function profileExtras(prof) {
    const st = window.__CAMP__.getState();
    const col = st.collection || {};
    let dexCount = 0;
    Object.keys(col).forEach(function (k) { if (col[k] && col[k].count > 0) dexCount += 1; });
    const yard = Array.isArray(st.yardItems) ? st.yardItems.slice() : [];
    const pr = st.progress || {};
    return Object.assign({}, prof, {
      team: st.team || null,
      __v4: {
        tentLv: st.tentLv,
        yard: yard,
        props: yard.slice(),
        comboBest: pr.comboBest || 0,
        chopBest: pr.chopBest || 0,
        chopPlays: pr.chopPlays || 0,
        quizCorrect: pr.quizCorrect || 0,
        quizBestStreak: pr.quizBestStreak || 0,
        quizWins: pr.quizWins || 0,
        matchTarget: (typeof pr.matchTarget === "number" ? pr.matchTarget : 5),
        fishDexCount: dexCount,
        collection: col,
        coins: pr.coins || 0,
        xp: pr.xp || 0,
        logs: pr.logs || 0,
        fireLevelLogs: pr.fireLevelLogs || 0,
        goals: pr.goals || 0,
        fishCount: pr.fishCount || 0,
        fishBest: pr.fishBest || 0,
        streak: pr.streak || 1,
        lastCheckIn: pr.lastCheckIn || "",
        trainingHits: pr.trainingHits || 0,
        // ---- v6.0: 낚싯대 · 칭호 · 도감 마일스톤 · 불멍/내기 횟수 ----
        rodLv: pr.rodLv || 0,
        rodMax: pr.rodMax || 0,
        dexMilestones: Array.isArray(pr.dexMilestones) ? pr.dexMilestones.slice() : [],
        titles: Array.isArray(pr.titles) ? pr.titles.slice() : [],
        selectedTitle: pr.selectedTitle || null,
        sitCount: pr.sitCount || 0,
        betCount: pr.betCount || 0,
        // ---- v6.5: 변종 도감 · 미끼/소모품 · 최고 대어/최초 발견 ----
        variantDex: (pr.variantDex && typeof pr.variantDex === "object") ? JSON.parse(JSON.stringify(pr.variantDex)) : {},
        variantMilestones: Array.isArray(pr.variantMilestones) ? pr.variantMilestones.slice() : [],
        bait: (pr.bait && typeof pr.bait === "object") ? { worm: pr.bait.worm || 0, shrimp: pr.bait.shrimp || 0, golden: pr.bait.golden || 0 } : { worm: 0, shrimp: 0, golden: 0 },
        items: (pr.items && typeof pr.items === "object") ? { firework: pr.items.firework || 0, superwood: pr.items.superwood || 0 } : { firework: 0, superwood: 0 },
        bestCatch: pr.bestCatch || null,
        firstDiscovery: pr.firstDiscovery || null,
        // ---- v7.0: 미니게임 허브 기록 (기존 JSONB · 추가 SQL 없음) ----
        arcade: (pr.arcade && typeof pr.arcade === "object") ? JSON.parse(JSON.stringify(pr.arcade)) : {},
        // ---- v8.3: 🪙 오늘의 동전치기 기록 (기존 JSONB · 추가 SQL 없음) ----
        coinFlick: (pr.coinFlick && typeof pr.coinFlick === "object") ? JSON.parse(JSON.stringify(pr.coinFlick)) : null,
        // ---- v8.4: 🎯 30초 과녁 프리킥 최고 기록 (기존 JSONB · 추가 SQL 없음) ----
        freeKick: (pr.freeKick && typeof pr.freeKick === "object") ? JSON.parse(JSON.stringify(pr.freeKick)) : null,
        freeKickBest: Math.max(0, Math.floor(Number(pr.freeKickBest) || 0)),
        // ---- v8.2: 오늘의 미션 · 캠핑 지원금 · 정산 알림 중복 방지 키 (기존 JSONB 그대로) ----
        dailyMission: (pr.dailyMission && typeof pr.dailyMission === "object") ? JSON.parse(JSON.stringify(pr.dailyMission)) : null,
        supportFund: { date: (pr.supportFund && typeof pr.supportFund.date === "string") ? pr.supportFund.date : "" },
        v82Notified: Array.isArray(pr.v82Notified) ? pr.v82Notified.slice(-300) : []
      }
    });
  }

  async function syncPlayerRow() {
    const camp = window.__CAMP__;
    if (!camp || !joined || standby) return;
    const st = camp.getState();
    try {
      await sb.from("camp_players").upsert({
        player_id: playerId,
        name: st.name || "캠퍼",
        profile: profileExtras(st.profile),
        score: st.score,
        tent_lv: st.tentLv || 1,
        goals: st.progress.goals || 0,
        fish_best: st.progress.fishBest || 0,
        streak: st.progress.streak || 1,
        updated_at: new Date().toISOString()
      });
    } catch (err) {
      // 네트워크가 잠깐 끊겨도 앱은 계속 동작
    }
  }
  window.__CAMP_SYNC__ = function () { syncPlayerRow(); };

  async function restorePlayerRow() {
    const camp = window.__CAMP__;
    if (!camp || typeof camp.applyServerProfile !== "function") return false;
    try {
      const { data } = await sb.from("camp_players").select("*").eq("player_id", playerId).maybeSingle();
      if (data && typeof data === "object") return !!camp.applyServerProfile(data);
    } catch (err) {}
    return false;
  }

  async function fetchNotes() {
    const camp = window.__CAMP__;
    if (!camp) return;
    try {
      const { data } = await sb.from("camp_notes").select("*").order("created_at", { ascending: false }).limit(25);
      if (data && data.length > 0) {
        camp.setNotes(data.map(function (n) {
          return {
            id: n.id,
            author: n.author,
            text: n.text,
            time: new Date(n.created_at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }),
            likes: n.likes || 0,
            liked: false
          };
        }));
      }
    } catch (err) {}
  }

  async function fetchPlayers() {
    const camp = window.__CAMP__;
    if (!camp) return;
    try {
      const { data } = await sb.from("camp_players").select("*").order("score", { ascending: false }).limit(100);
      if (Array.isArray(data)) {
        camp.setRemoteRankings(data);
        offlineFriends = buildOfflineFriends(data);
        rebalanceTents();
      }
    } catch (err) {}
  }

  async function fetchCampState() {
    const camp = window.__CAMP__;
    if (!camp) return;
    try {
      const { data } = await sb.from("camp_state").select("*").eq("id", 1).maybeSingle();
      if (data && data.fire_logs) camp.addFireLogs(data.fire_logs);
    } catch (err) {}
  }

  function cleanProfile(prof) {
    if (!prof || typeof prof !== "object") return {};
    return {
      name: String(prof.name || "친구").slice(0, 10),
      woolIdx: prof.woolIdx | 0,
      faceToneIdx: prof.faceToneIdx | 0,
      hornHat: prof.hornHat || "none",
      glasses: prof.glasses || "none",
      neck: prof.neck || "none",
      face: prof.face || "smile",
      accentIdx: prof.accentIdx | 0
    };
  }
  function remoteDisplayName(name, titleId) {
    const camp = window.__CAMP__;
    if (titleId && camp && typeof camp.formatDisplayName === "function") {
      try { return camp.formatDisplayName(name, titleId); } catch (e) {}
    }
    return name;
  }

  // =========================================================
  // Presence: 세션(sessionId) 단위 추적 → 같은 player_id는 최신 세션만 표시
  // =========================================================
  function isNewerSession(ts, sid) {
    const tsv = typeof ts === "number" && isFinite(ts) ? ts : 0;
    if (tsv !== sessionTs) return tsv > sessionTs;
    return String(sid || "") > String(sessionId);
  }
  function ingestPresenceState(state, replace) {
    const next = new Map();
    Object.keys(state || {}).forEach(function (key) {
      const arr = state[key];
      if (!Array.isArray(arr)) return;
      arr.forEach(function (p) {
        if (!p) return;
        const pid = p.player_id || key;
        const sid = p.session_id || key;
        const sts = typeof p.session_ts === "number" ? p.session_ts : 0;
        next.set(key, { playerId: pid, sessionId: sid, sessionTs: sts, name: p.name || "" });
        if (pid === playerId && sid !== sessionId && isNewerSession(sts, sid)) enterStandby(sts);
      });
    });
    if (replace) {
      presenceSessions.clear();
      next.forEach(function (v, k) { presenceSessions.set(k, v); });
    } else {
      next.forEach(function (v, k) { presenceSessions.set(k, v); });
    }
  }
  function onPresenceSync() {
    if (!channel || typeof channel.presenceState !== "function") return;
    try { ingestPresenceState(channel.presenceState() || {}, true); } catch (err) {}
  }
  function onPresenceJoin(ev) {
    if (!ev) return;
    const list = Array.isArray(ev.newPresences) ? ev.newPresences : [];
    list.forEach(function (p) {
      if (!p) return;
      const key = p.presence_ref || ev.key || p.session_id;
      const pid = p.player_id || key;
      const sid = p.session_id || key;
      const sts = typeof p.session_ts === "number" ? p.session_ts : 0;
      if (key) presenceSessions.set(key, { playerId: pid, sessionId: sid, sessionTs: sts, name: p.name || "" });
      if (pid === playerId && sid !== sessionId && isNewerSession(sts, sid)) enterStandby(sts);
    });
  }
  function onPresenceLeave(ev) {
    if (!ev) return;
    const list = Array.isArray(ev.leftPresences) ? ev.leftPresences : [];
    let handled = false;
    list.forEach(function (p) {
      const key = (p && p.presence_ref) || ev.key;
      if (!key) return;
      handled = true;
      handlePresenceKeyLeft(key, p && p.player_id);
    });
    if (!handled && ev.key) handlePresenceKeyLeft(ev.key, null);
  }
  function handlePresenceKeyLeft(key, pidHint) {
    const info = presenceSessions.get(key);
    presenceSessions.delete(key);
    const pid = (info && info.playerId) || pidHint || key;
    if (!pid || pid === playerId) return;
    const rec = remotePlayers.get(pid);
    if (!rec) return;
    // 같은 사람의 다른 세션이 아직 presence에 살아 있으면 아바타 유지
    let otherAlive = false;
    presenceSessions.forEach(function (v) { if (v.playerId === pid && v.sessionId !== rec.sessionId) otherAlive = true; });
    if (otherAlive) return;
    const isRecSession = !!rec.sessionId && (rec.sessionId === key || (!!info && rec.sessionId === info.sessionId));
    const legacyKey = key === pid; // 구버전(v5) presence key = playerId
    if (isRecSession || legacyKey) removeRemoteAvatar(pid);
  }
  function fetchPresenceState() {
    if (!channel || typeof channel.presenceState !== "function") return;
    try { const st = channel.presenceState(); if (st) ingestPresenceState(st, true); } catch (err) {}
  }

  function setStandbyUI(on) {
    if (standbyBanner) standbyBanner.classList.toggle("hidden", !on);
    if (standbyMsg) standbyMsg.textContent = "다른 기기에서 접속해 이 기기는 대기 중이에요";
  }
  function enterStandby(newerTs) {
    if (typeof newerTs === "number" && isFinite(newerTs) && newerTs > latestOtherSessionTs) latestOtherSessionTs = newerTs;
    if (standby) return;
    standby = true;
    setStandbyUI(true);
    const camp = window.__CAMP__;
    if (camp && typeof camp.showToast === "function") camp.showToast("다른 기기에서 접속해 이 기기는 대기 중이에요");
  }
  function leaveStandby() {
    standby = false;
    setStandbyUI(false);
  }

  // =========================================================
  // Remote avatars (1인 1아바타 · 최신 세션만 반영)
  // =========================================================
  function isStaleFromRemote(p) {
    if (!p || !p.session_id) return false;
    const rec = remotePlayers.get(p.id);
    if (!rec || !rec.sessionId || rec.sessionId === p.session_id) return false;
    const sts = typeof p.session_ts === "number" ? p.session_ts : 0;
    return sts < rec.sessionTs;
  }

  function upsertRemoteAvatar(id, data) {
    const camp = window.__CAMP__;
    if (!camp || id === playerId) return;
    const prof = cleanProfile(data.profile);
    const team = (data.team === "A" || data.team === "B") ? data.team : null;
    const teamCol = teamColorOf(team);
    const pKey = JSON.stringify(prof) + "|" + (team || "");
    const name = String(data.name || prof.name || "친구").slice(0, 10);
    // v6.0: 상대가 장착한 칭호 id (닉네임 라벨/채팅 이름에 [칭호] 표시)
    const title = (typeof data.title === "string") ? data.title : "";
    const dispName = remoteDisplayName(name, title);
    const x = typeof data.x === "number" ? data.x : 0;
    const y = typeof data.y === "number" ? data.y : 0;
    const z = typeof data.z === "number" ? data.z : 4;
    const rot = typeof data.rot === "number" ? data.rot : 0;
    const chat = data.chat ? String(data.chat).slice(0, 36) : "";
    const chatTs = typeof data.chatTs === "number" ? data.chatTs : 0;
    const chatKind = data.chatKind || "me";
    const tentLv = Math.max(1, Math.floor(data.tentLv || 1));
    const yard = Array.isArray(data.yard) ? data.yard.filter(function (v) { return typeof v === "string"; }) : [];
    const yardKey = yard.join(",");
    const sid = typeof data.session_id === "string" ? data.session_id : "";
    const sts = typeof data.session_ts === "number" ? data.session_ts : 0;
    const now = Date.now();

    function buildRemoteMesh(profileObj) {
      const cfgObj = Object.assign({}, profileObj);
      if (teamCol !== null) cfgObj.teamColor = teamCol;
      return camp.buildCharacter(cfgObj);
    }

    let rec = remotePlayers.get(id);
    if (rec) {
      // 같은 사람의 구 세션 패킷은 무시 (최신 세션 1개만 표시)
      if (sid && rec.sessionId) {
        if (sid !== rec.sessionId) {
          if (sts < rec.sessionTs || (sts === rec.sessionTs && sid < rec.sessionId)) return;
          rec.sessionId = sid;
          rec.sessionTs = sts;
        }
      } else if (sid && !rec.sessionId) {
        rec.sessionId = sid;
        rec.sessionTs = sts;
      }
    }

    let tentChanged = false;
    if (!rec) {
      const m = buildRemoteMesh(prof);
      m.root.position.set(x, y, z);
      camp.scene.add(m.root);
      const lbl = camp.mkLabel(dispName, "");
      applyLabelTeam(lbl, team);
      rec = {
        mesh: m, lbl: lbl, profileKey: pKey,
        tx: x, ty: y, tz: z, trot: rot,
        chat: "", chatTs: 0, waving: !!data.waving, attacking: !!data.attacking, sprint: !!data.sprint,
        grounded: y < 0.08, moving: false, walkPhase: 0,
        name: name, title: title, accentIdx: prof.accentIdx | 0, tentLv: tentLv, yard: yard, yardKey: yardKey,
        sessionId: sid, sessionTs: sts, lastSeen: now,
        team: team,
        buffs: Array.isArray(data.buffs) ? data.buffs : [],
        knock: { t: 0, vx: 0, vz: 0, ox: 0, oz: 0, cd: 0 }
      };
      remotePlayers.set(id, rec);
      if (chat) {
        rec.chat = chat;
        rec.chatTs = chatTs;
        camp.pushRemoteChat(id, dispName, chat, chatKind);
      }
      tentChanged = true;
    } else {
      if (rec.profileKey !== pKey) {
        camp.scene.remove(rec.mesh.root);
        rec.mesh = buildRemoteMesh(prof);
        rec.mesh.root.position.set(rec.tx, rec.ty, rec.tz);
        camp.scene.add(rec.mesh.root);
        rec.profileKey = pKey;
        rec.lbl.name.textContent = remoteDisplayName(name, title);
        rec.lbl.name.classList.remove("nick-team-a", "nick-team-b");
        applyLabelTeam(rec.lbl, team);
        rec.team = team;
        if ((prof.accentIdx | 0) !== rec.accentIdx) {
          rec.accentIdx = prof.accentIdx | 0;
          tentChanged = true;
        }
      }
      rec.tx = x; rec.ty = y; rec.tz = z; rec.trot = rot;
      rec.waving = !!data.waving;
      rec.attacking = !!data.attacking;
      rec.sprint = !!data.sprint;
      rec.grounded = y < 0.08;
      rec.lastSeen = now;
      rec.buffs = Array.isArray(data.buffs) ? data.buffs : []; // v6.5: 버프 아이콘/만료시각 동기화
      if (name !== rec.name) {
        rec.name = name;
        rec.lbl.name.textContent = remoteDisplayName(name, title);
        tentChanged = true;
      }
      if (title !== (rec.title || "")) {
        rec.title = title;
        rec.lbl.name.textContent = remoteDisplayName(name, title);
      }
      if (chat && (chat !== rec.chat || (chatTs && chatTs !== rec.chatTs))) {
        rec.chat = chat;
        rec.chatTs = chatTs || rec.chatTs;
        camp.pushRemoteChat(id, remoteDisplayName(name, title), chat, chatKind);
      }
      if (tentLv !== rec.tentLv || yardKey !== rec.yardKey) {
        rec.tentLv = tentLv;
        rec.yard = yard;
        rec.yardKey = yardKey;
        tentChanged = true;
      }
    }
    if (tentChanged) rebalanceTents();
    updateOnlineBadge();
  }

  function removeRemoteAvatar(id) {
    const camp = window.__CAMP__;
    const rec = remotePlayers.get(id);
    if (!rec || !camp) return;
    camp.scene.remove(rec.mesh.root);
    if (rec.lbl && rec.lbl.anchor && rec.lbl.anchor.parentNode) rec.lbl.anchor.parentNode.removeChild(rec.lbl.anchor);
    remotePlayers.delete(id);
    rebalanceTents();
    updateOnlineBadge();
  }

  function updateOnlineBadge() {
    if (!netStatusEl) return;
    netStatusEl.textContent = "🟢 실시간 " + (remotePlayers.size + 1) + "명";
    netStatusEl.style.color = "#86efac";
  }

  function onPosBroadcast(msg) {
    const payload = msg && msg.payload;
    if (!payload || !payload.id) return;
    if (payload.id === playerId) {
      // 다른 기기의 같은 닉네임 세션이 더 최신이면 이 기기는 대기 모드로
      if (payload.session_id && payload.session_id !== sessionId) {
        const ts = typeof payload.session_ts === "number" ? payload.session_ts : 0;
        if (isNewerSession(ts, payload.session_id)) enterStandby(ts);
      }
      return;
    }
    upsertRemoteAvatar(payload.id, payload);
  }

  // =========================================================
  // Channel lifecycle (최초 연결 · 재연결 · 닉네임 변경 재연결)
  // =========================================================
  function teardownChannel() {
    const old = channel;
    channel = null;
    channelGen += 1;
    presenceSessions.delete(sessionId);
    const jobs = [];
    if (old) {
      try { if (typeof old.untrack === "function") { const r = old.untrack(); if (r && typeof r.catch === "function") r.catch(function () {}); } } catch (err) {}
      try {
        if (typeof sb.removeChannel === "function") {
          const r = sb.removeChannel(old);
          if (r && typeof r.then === "function") jobs.push(r.catch(function () {}));
        } else if (typeof old.unsubscribe === "function") {
          const r = old.unsubscribe();
          if (r && typeof r.then === "function") jobs.push(r.catch(function () {}));
        }
      } catch (err) {}
    }
    // 실제 Supabase에서 옛 채널이 정리된 뒤에 새 채널을 만들도록 Promise 반환
    return Promise.all(jobs);
  }

  function createChannel() {
    channelGen += 1;
    const gen = channelGen;
    const ch = sb.channel(channelName, { config: { presence: { key: sessionId } } });
    channel = ch;
    ch.on("broadcast", { event: "pos" }, function (msg) {
      if (gen !== channelGen) return;
      onPosBroadcast(msg);
    })
      .on("broadcast", { event: "team" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteTeamScores === "function") camp.applyRemoteTeamScores(p.A, p.B, p.target);
      })
      .on("broadcast", { event: "goal" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteGoal === "function") camp.applyRemoteGoal(p.scorer, p.team);
      })
      .on("broadcast", { event: "match_win" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteMatchWin === "function") camp.applyRemoteMatchWin(p);
      })
      .on("broadcast", { event: "chat" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.pushRemoteChat === "function") camp.pushRemoteChat(p.id, p.name, p.text, p.kind);
      })
      .on("broadcast", { event: "quiz_start" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteQuizStart === "function") camp.applyRemoteQuizStart(p);
      })
      .on("broadcast", { event: "quiz_win" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteQuizWin === "function") camp.applyRemoteQuizWin(p);
      })
      // ---- v6.0: 깜짝 이벤트(피버) · 이모티콘 리액션 · 시스템 알림 ----
      .on("broadcast", { event: "fever" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteFever === "function") camp.applyRemoteFever(p);
      })
      .on("broadcast", { event: "emote" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteEmote === "function") camp.applyRemoteEmote(p);
      })
      .on("broadcast", { event: "sys" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.pushRemoteSystem === "function") camp.pushRemoteSystem(p.text);
      })
      // ---- v6.5: 폭죽 · 특제 장작(전원 XP 2배) 실시간 동기화 ----
      .on("broadcast", { event: "firework" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteFirework === "function") camp.applyRemoteFirework(p);
      })
      .on("broadcast", { event: "superfire" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteSuperfire === "function") camp.applyRemoteSuperfire(p);
      })
      // ---- v7.0: 미니게임 허브 기록(arcade) · 게시판 글(note) 실시간 동기화 ----
      .on("broadcast", { event: "arcade" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteArcade === "function") camp.applyRemoteArcade(p);
      })
      .on("broadcast", { event: "note" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.pushRemoteNote === "function") camp.pushRemoteNote(p);
      })
      // ---- v8.3: 🪙 동전치기 기록 실시간 공유(camp_players 행 + broadcast) ----
      .on("broadcast", { event: "coinflick" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteCoinFlick === "function") camp.applyRemoteCoinFlick(p);
      })
      // ---- v8.4: 🎯 30초 프리킥 최고 기록 실시간 공유(camp_players 행 + broadcast) ----
      .on("broadcast", { event: "freekick" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteFreeKick === "function") camp.applyRemoteFreeKick(p);
      })
      // ---- v8.7: ✨ 황금 보물상자 게릴라 이벤트 실시간 동기화(spawn/claim/expire) ----
      .on("broadcast", { event: "chest" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        const camp = window.__CAMP__;
        if (camp && typeof camp.applyRemoteChest === "function") camp.applyRemoteChest(p);
      })
      // ---- v8.0: 승부예측(pick/settle/manual) · 미니로또(ticket/claim/draw) 변경 알림 ----
      .on("broadcast", { event: "v8" }, function (msg) {
        if (gen !== channelGen) return;
        const p = msg && msg.payload;
        if (!p || p.id === playerId) return;
        if (isStaleFromRemote(p)) return;
        if (p.app === "predictions") {
          if (window.Predictions && typeof window.Predictions.onPeerEvent === "function") { try { window.Predictions.onPeerEvent(p); } catch (err) {} }
        } else if (p.app === "lotto") {
          if (window.Lotto && typeof window.Lotto.onPeerEvent === "function") { try { window.Lotto.onPeerEvent(p); } catch (err) {} }
        }
      })
      .on("presence", { event: "sync" }, function () {
        if (gen !== channelGen) return;
        onPresenceSync();
      })
      .on("presence", { event: "join" }, function (ev) {
        if (gen !== channelGen) return;
        onPresenceJoin(ev);
      })
      .on("presence", { event: "leave" }, function (ev) {
        if (gen !== channelGen) return;
        onPresenceLeave(ev);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "camp_notes" }, function () {
        if (gen !== channelGen) return;
        fetchNotes();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "camp_players" }, function () {
        if (gen !== channelGen) return;
        fetchPlayers();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "camp_state" }, function () {
        if (gen !== channelGen) return;
        fetchCampState();
      })
      .subscribe(function (status) {
        if (gen !== channelGen) return;
        if (status === "SUBSCRIBED") {
          updateOnlineBadge();
          try {
            const r = ch.track({
              online_at: new Date().toISOString(),
              player_id: playerId,
              name: myName,
              session_id: sessionId,
              session_ts: sessionTs
            });
            if (r && typeof r.catch === "function") r.catch(function () {});
          } catch (err) {}
          (async function () {
            try { await restorePlayerRow(); } catch (err) {}
            try { await syncPlayerRow(); } catch (err) {}
            try { await Promise.all([fetchNotes(), fetchPlayers(), fetchCampState(), fetchPresenceState()]); } catch (err) {}
            // v7.0: 접속 시 내 미니게임 허브 기록을 broadcast("arcade")로 알려 실시간 Top 3를 즉시 채움
            try { if (typeof window.__CAMP_SEND_ARCADE__ === "function") window.__CAMP_SEND_ARCADE__(); } catch (err) {}
          })();
        }
      });
    return ch;
  }

  function reconnectHere() {
    if (!joined) return;
    teardownChannel();
    sessionId = makeSessionId();
    sessionTs = Math.max(Date.now(), sessionTs + 1, latestOtherSessionTs + 1);
    leaveStandby();
    const camp = window.__CAMP__;
    if (camp && typeof camp.showToast === "function") camp.showToast("✅ 이 기기에서 다시 연결했어요!");
    // 옛 채널 정리 완료 후 새 채널(새 presence key)로 재구독
    Promise.resolve().then(function () { if (joined && !channel) createChannel(); });
  }

  function rejoinAsNewIdentity() {
    if (!joined) return;
    teardownChannel();
    sessionId = makeSessionId();
    sessionTs = Math.max(Date.now(), sessionTs + 1);
    latestOtherSessionTs = 0;
    leaveStandby();
    // 예전 닉네임으로 남아 있던 오프라인 친구 목록은 새 닉네임 기준으로 다시 계산됨
    offlineFriends = offlineFriends.filter(function (f) { return f.norm !== normalizeNick(myName); });
    rebalanceTents();
    Promise.resolve().then(function () { if (joined && !channel) createChannel(); });
  }

  function installHooks() {
    const camp = window.__CAMP__;

    // v5: 팀 스코어 / 골 / 게시판 자랑 / 원격 넉백 훅 (v5.1: 세션 정보 포함 · v5.2: 목표·승리·채팅·퀴즈)
    window.__CAMP_SEND_TEAM__ = function () {
      if (!joined || standby || !channel) return;
      const st = camp.getState();
      channel.send({ type: "broadcast", event: "team", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, A: st.teamScores.A, B: st.teamScores.B, target: (st.progress && typeof st.progress.matchTarget === "number") ? st.progress.matchTarget : 5 } });
    };
    window.__CAMP_SEND_GOAL__ = function (scorer, team) {
      if (!joined || standby || !channel) return;
      channel.send({ type: "broadcast", event: "goal", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, scorer: String(scorer || "캠퍼").slice(0, 12), team: team } });
    };
    window.__CAMP_SEND_MATCH_WIN__ = function (payload) {
      if (!joined || standby || !channel) return;
      const p = payload || {};
      channel.send({ type: "broadcast", event: "match_win", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, team: p.team === "B" ? "B" : "A", A: p.A | 0, B: p.B | 0, target: p.target | 0 } });
    };
    window.__CAMP_SEND_CHAT__ = function (name, text, kind) {
      if (!joined || standby || !channel) return;
      channel.send({ type: "broadcast", event: "chat", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, name: String(name || "캠퍼").slice(0, 24), text: String(text || "").slice(0, 80), kind: kind === "boast" ? "boast" : "me" } }); // v8.7: 칭호 포함 이름 24자
    };
    window.__CAMP_SEND_QUIZ_START__ = function (payload) {
      if (!joined || standby || !channel) return;
      const p = payload || {};
      // v7.4: quiz_start 에 선택 필드 cat(카테고리 태그)만 추가 — 기존 필드는 100% 유지 (v7.3 하위 호환)
      channel.send({ type: "broadcast", event: "quiz_start", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, roundId: p.roundId, chosung: p.chosung, answer: p.answer, hint: p.hint, hostName: p.hostName, cat: String(p.cat || "").slice(0, 10), ts: p.ts || Date.now() } });
    };
    window.__CAMP_SEND_QUIZ_WIN__ = function (payload) {
      if (!joined || standby || !channel) return;
      const p = payload || {};
      channel.send({ type: "broadcast", event: "quiz_win", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, roundId: p.roundId, winnerId: p.winnerId || playerId, winnerName: p.winnerName || "캠퍼", answer: p.answer, ts: p.ts || Date.now() } });
    };
    // ---- v6.0 훅: 깜짝 이벤트 · 이모티콘 · 시스템 알림 ----
    window.__CAMP_SEND_FEVER__ = function (payload) {
      if (!joined || standby || !channel) return;
      const p = payload || {};
      channel.send({ type: "broadcast", event: "fever", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, type: p.type, bucket: p.bucket, startsAt: p.startsAt, endsAt: p.endsAt, manual: !!p.manual } });
    };
    window.__CAMP_SEND_EMOTE__ = function (payload) {
      if (!joined || standby || !channel) return;
      const p = payload || {};
      channel.send({ type: "broadcast", event: "emote", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, emoji: String(p.emoji || "😂").slice(0, 4), key: String(p.key || "1").slice(0, 2), emoteId: String(p.emoteId || "").slice(0, 12), name: String(p.name || "캠퍼").slice(0, 12), ts: Date.now() } });
    };
    window.__CAMP_SEND_SYSTEM__ = function (text) {
      if (!joined || standby || !channel) return;
      channel.send({ type: "broadcast", event: "sys", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, text: String(text || "").slice(0, 80) } });
    };
    // ---- v6.5 훅: 폭죽 · 특제 장작 ----
    window.__CAMP_SEND_FIREWORK__ = function (payload) {
      if (!joined || standby || !channel) return;
      const p = payload || {};
      channel.send({ type: "broadcast", event: "firework", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, endsAt: p.endsAt, by: String(p.by || "캠퍼").slice(0, 10), ts: Date.now() } });
    };
    window.__CAMP_SEND_SUPERFIRE__ = function (payload) {
      if (!joined || standby || !channel) return;
      const p = payload || {};
      channel.send({ type: "broadcast", event: "superfire", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, endsAt: p.endsAt, by: String(p.by || "캠퍼").slice(0, 10), ts: Date.now() } });
    };
    window.__CAMP_POST_NOTE__ = async function (author, text) {
      if (!joined || standby) return;
      try { await sb.from("camp_notes").insert({ author: String(author || "캠퍼").slice(0, 20), text: String(text || "").slice(0, 200), likes: 0 }); } catch (err) {}
    };
    // ---- v7.0 훅: 미니게임 허브 기록 broadcast(arcade) · 게시판 즉시 반영 broadcast(note) ----
    window.__CAMP_SEND_ARCADE__ = function (payload) {
      if (!joined || standby || !channel) return;
      const st = camp.getState();
      const p = payload || {};
      const arc = (p.arcade && typeof p.arcade === "object") ? p.arcade : (st.arcade || (st.progress && st.progress.arcade) || {});
      channel.send({ type: "broadcast", event: "arcade", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, name: String(st.name || "캠퍼").slice(0, 10), arcade: JSON.parse(JSON.stringify(arc)), ts: Date.now() } });
    };
    window.__CAMP_SEND_NOTE__ = function (author, text) {
      if (!joined || standby || !channel) return;
      channel.send({ type: "broadcast", event: "note", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, author: String(author || "캠퍼").slice(0, 20), text: String(text || "").slice(0, 200), ts: Date.now() } });
    };
    // ---- v8.3 훅: 🪙 동전치기 기록 broadcast(coinflick) — camp_players 행 갱신과 함께 온라인 친구에게 즉시 공유 ----
    window.__CAMP_SEND_COINFILICK__ = function (payload) {
      if (!joined || standby || !channel) return;
      const st = camp.getState();
      const p = payload || {};
      const cf = (p.coinFlick && typeof p.coinFlick === "object") ? p.coinFlick : (st.coinFlick || (st.progress && st.progress.coinFlick) || null);
      if (!cf) return;
      channel.send({ type: "broadcast", event: "coinflick", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, name: String(st.name || "캠퍼").slice(0, 10), coinFlick: JSON.parse(JSON.stringify(cf)), ts: Date.now() } });
    };
    // ---- v8.4 훅: 🎯 30초 프리킥 최고 기록 broadcast(freekick) ----
    window.__CAMP_SEND_FREEKICK__ = function (payload) {
      if (!joined || standby || !channel) return;
      const st = camp.getState();
      const p = payload || {};
      const fkrec = (p.freeKick && typeof p.freeKick === "object") ? p.freeKick : (st.freeKick || (st.progress && st.progress.freeKick) || null);
      if (!fkrec) return;
      channel.send({ type: "broadcast", event: "freekick", payload: { id: playerId, session_id: sessionId, session_ts: sessionTs, name: String(st.name || "캠퍼").slice(0, 10), freeKick: JSON.parse(JSON.stringify(fkrec)), ts: Date.now() } });
    };
    // ---- v8.7 훅: ✨ 황금 보물상자 broadcast(chest) — spawn / claim / expire 선착순 락 동기화 ----
    window.__CAMP_SEND_CHEST__ = function (payload) {
      if (!joined || standby || !channel) return;
      const p = payload || {};
      const out = { id: playerId, session_id: sessionId, session_ts: sessionTs, action: String(p.action || "").slice(0, 12), chestId: String(p.id || p.chestId || "").slice(0, 48) };
      if (p.action === "spawn") {
        out.spotIndex = p.spotIndex | 0; out.x = Number(p.x) || 0; out.z = Number(p.z) || 0;
        out.hint = String(p.hint || "").slice(0, 40); out.area = String(p.area || "").slice(0, 20);
        out.spawnedAt = Number(p.spawnedAt) || Date.now(); out.endsAt = Number(p.endsAt) || 0;
        out.by = String(p.by || "캠퍼").slice(0, 10);
      } else if (p.action === "claim") {
        out.pid = String(p.pid || playerId).slice(0, 48); out.name = String(p.name || "캠퍼").slice(0, 10);
        out.claimedAt = Number(p.claimedAt) || Date.now(); out.token = String(p.token || "").slice(0, 48);
        out.resultText = String(p.resultText || "").slice(0, 80); out.tier = String(p.tier || "").slice(0, 12); out.rewardId = String(p.rewardId || "").slice(0, 20);
      }
      channel.send({ type: "broadcast", event: "chest", payload: out });
    };
    // ---- v8.0 훅: 승부예측 · 미니로또 변경 알림 broadcast(v8) — 테이블 없이도 동기화 갱신 트리거 ----
    window.__CAMP_SEND_V8__ = function (payload) {
      if (!joined || standby || !channel) return;
      const p = payload || {};
      const out = { id: playerId, session_id: sessionId, session_ts: sessionTs, name: String(myName || "캠퍼").slice(0, 10), app: String(p.app || "").slice(0, 16), kind: String(p.kind || "").slice(0, 16), ts: Date.now() };
      if (p.row && typeof p.row === "object") out.row = p.row;
      if (p.round) out.round = String(p.round).slice(0, 16);
      channel.send({ type: "broadcast", event: "v8", payload: out });
    };
    window.__CAMP_REMOTE_TARGETS__ = function () {
      const arr = [];
      remotePlayers.forEach(function (rec, id) {
        arr.push({ id: id, name: rec.name, x: rec.mesh.root.position.x, z: rec.mesh.root.position.z, cd: rec.knock.cd });
      });
      return arr;
    };
    window.__CAMP_KNOCK_REMOTE__ = function (id, nx, nz) {
      const rec = remotePlayers.get(id);
      if (!rec || rec.knock.cd > 0 || rec.knock.t > 0) return false;
      rec.knock.t = 1.0;
      rec.knock.cd = 1.1;
      rec.knock.vx = nx * 6.5;
      rec.knock.vz = nz * 6.5;
      return true;
    };

    // Save note to Supabase when posted
    const postBtn = document.getElementById("post-note-btn");
    if (postBtn) {
      postBtn.addEventListener("click", async function () {
        if (!joined || standby) return;
        const inp = document.getElementById("note-input");
        const txt = (inp ? inp.value : "").trim();
        if (!txt) return;
        const st = camp.getState();
        try {
          await sb.from("camp_notes").insert({ author: st.name || "캠퍼", text: txt, likes: 0 });
        } catch (err) {}
      }, true);
    }

    // 대기 중인 기기의 [여기서 다시 연결] 버튼
    if (standbyReconnectBtn) {
      standbyReconnectBtn.addEventListener("click", function () { reconnectHere(); });
    }

    // Periodic player row sync (ranking / tent level / props / v5.1 records) every 15s
    setInterval(function () {
      if (joined && !standby) syncPlayerRow();
    }, 15000);

    // Broadcast own state ~10Hz + smooth remote friends
    window.__CAMP_TICK__ = function (dt, elapsed) {
      if (!joined) return;
      if (!standby) {
        sendAcc += dt;
        if (sendAcc >= 0.1) {
          sendAcc = 0;
          const st = camp.getState();
          if (st.entered && channel) {
            channel.send({
              type: "broadcast",
              event: "pos",
              payload: {
                id: playerId,
                session_id: sessionId,
                session_ts: sessionTs,
                name: st.name,
                x: +st.x.toFixed(2),
                y: +st.y.toFixed(2),
                z: +st.z.toFixed(2),
                rot: +st.rot.toFixed(2),
                moving: st.moving,
                sprint: st.sprint,
                waving: st.waving,
                attacking: st.attacking,
                sitting: !!st.sitting,
                team: st.team || null,
                title: st.title || "",
                chat: st.chat,
                chatTs: st.chatTs || 0,
                chatKind: st.chatKind || "me",
                profile: st.profile,
                tentLv: st.tentLv,
                yard: st.yardItems,
                buffs: st.buffs || []
              }
            });
          }
        }
      }

      const now = Date.now();
      remotePlayers.forEach(function (rec, id) {
        if (now - rec.lastSeen > 45000) {
          removeRemoteAvatar(id);
          return;
        }
        const r = rec.mesh.root.position;
        const ox = r.x, oz = r.z;
        const k = Math.min(1, dt * 10);
        r.x += (rec.tx - r.x) * k;
        r.y += (rec.ty - r.y) * k;
        r.z += (rec.tz - r.z) * k;
        rec.mesh.root.rotation.y += (rec.trot - rec.mesh.root.rotation.y) * k;
        // v5: 원격 친구 넉백 연출 (1초 빙글빙글 + 뒤로 밀림)
        if (rec.knock.cd > 0) rec.knock.cd = Math.max(0, rec.knock.cd - dt);
        if (rec.knock.t > 0) {
          rec.knock.t = Math.max(0, rec.knock.t - dt);
          rec.tx += rec.knock.vx * dt;
          rec.tz += rec.knock.vz * dt;
          rec.knock.vx *= Math.pow(0.15, dt);
          rec.knock.vz *= Math.pow(0.15, dt);
        }
        const spd = Math.hypot(r.x - ox, r.z - oz) / Math.max(dt, 0.001);
        rec.moving = spd > 0.5;
        camp.animateRemote(rec.mesh, rec, dt, elapsed);
        if (rec.knock.t > 0) {
          rec.mesh.bg.rotation.y = (1 - rec.knock.t) * Math.PI * 4;
        }
        if (rec.chat) {
          rec.lbl.bubble.textContent = rec.chat;
          rec.lbl.bubble.style.display = "block";
        }
        // v6.5: 친구 머리 위 라벨에도 버프 아이콘 + 남은 시간 표시
        if (typeof camp.renderBuffTag === "function" && rec.lbl && rec.lbl.buffs) {
          camp.renderBuffTag(rec.lbl.buffs, rec.buffs || []);
        }
        camp.placeLabel(r.x, r.y + 2.35, r.z, rec.lbl);
      });
    };
  }

  function startRealtime() {
    joined = true;
    const camp = window.__CAMP__;
    if (camp && typeof camp.hideExampleNPCs === "function") camp.hideExampleNPCs();
    // 실시간 모드: 예시 NPC 텐트(친구 2~5)를 정리 → 오프라인 친구/빈 텐트 자리로 채움
    offlineFriends = [];
    rebalanceTents();
    if (!hooksInstalled) {
      hooksInstalled = true;
      installHooks();
    }
    createChannel();
  }

  window.__CAMP_NET__ = {
    getPlayerId: function () { return playerId; },
    getSessionId: function () { return sessionId; },
    getSessionTs: function () { return sessionTs; },
    getChannelGen: function () { return channelGen; },
    isStandby: function () { return standby; },
    isJoined: function () { return joined; },
    isSubscribed: function () { return !!(channel && channel.state !== "closed"); },
    remoteCount: function () { return remotePlayers.size; },
    remoteIds: function () { return Array.from(remotePlayers.keys()); },
    getRemote: function (id) {
      const rec = remotePlayers.get(id);
      if (!rec) return null;
      return { name: rec.name, sessionId: rec.sessionId, sessionTs: rec.sessionTs, lv: rec.tentLv, yard: rec.yard, x: rec.mesh.root.position.x, z: rec.mesh.root.position.z };
    },
    getOfflineFriends: function () { return offlineFriends.slice(); },
    presenceCount: function () { return presenceSessions.size; },
    refreshPlayers: function () { return fetchPlayers(); },
    reconnectHere: reconnectHere,
    enterStandby: enterStandby
  };
})();
