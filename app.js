(function () {
  "use strict";

  // =========================================================
  // 0. Small helpers
  // =========================================================
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function saveJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m];
    });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function hslCss(h, s, l) { return "hsl(" + h + ", " + s + "%, " + l + "%)"; }

  // =========================================================
  // 1. Palettes & Data (v4 · 🐑 양 통일형)
  // =========================================================
  const WOOL_COLORS = [
    { name: "화이트", hex: 0xf7f4ee, css: "#f7f4ee" },
    { name: "크림", hex: 0xf2e0bd, css: "#f2e0bd" },
    { name: "피치핑크", hex: 0xffc6d2, css: "#ffc6d2" },
    { name: "민트", hex: 0xb6e6cf, css: "#b6e6cf" },
    { name: "하늘", hex: 0xb0d6f5, css: "#b0d6f5" },
    { name: "라벤더", hex: 0xd2c1f0, css: "#d2c1f0" },
    { name: "레몬", hex: 0xf7ea95, css: "#f7ea95" },
    { name: "코코아", hex: 0xad8560, css: "#ad8560" }
  ];

  const FACE_TONES = [
    { name: "라이트", hex: 0xfdf0e3, css: "#fdf0e3" },
    { name: "크림", hex: 0xf4d9bd, css: "#f4d9bd" },
    { name: "브라운", hex: 0xc7976d, css: "#c7976d" },
    { name: "차콜", hex: 0x6b6270, css: "#6b6270" }
  ];

  const ACCENTS = [
    { name: "코랄", hex: 0xff7a6b, css: "#ff7a6b" },
    { name: "스카이", hex: 0x5aaef2, css: "#5aaef2" },
    { name: "민트", hex: 0x4fc99a, css: "#4fc99a" },
    { name: "버터", hex: 0xffd166, css: "#ffd166" },
    { name: "라일락", hex: 0xb18cff, css: "#b18cff" },
    { name: "로즈", hex: 0xf06292, css: "#f06292" }
  ];

  const HORN_HATS = [
    { id: "none", label: "없음" },
    { id: "baby_horn", label: "아기 뿔" },
    { id: "gold_horn", label: "황금 뿔" },
    { id: "beanie", label: "비니" },
    { id: "camp_hat", label: "캠핑햇" },
    { id: "crown", label: "왕관" },
    { id: "ribbon", label: "리본" },
    { id: "flower_hat", label: "꽃관" }
  ];

  const GLASSES = [
    { id: "none", label: "없음" },
    { id: "round", label: "둥근 안경" },
    { id: "brow", label: "뿔테" },
    { id: "sun", label: "선글라스" },
    { id: "heart", label: "하트 선글" }
  ];

  const NECKS = [
    { id: "none", label: "없음" },
    { id: "bell", label: "금방울" },
    { id: "scarf_red", label: "빨간 스카프" },
    { id: "scarf_mint", label: "민트 머플러" },
    { id: "necktie", label: "리본 넥타이" },
    { id: "bandana", label: "반다나" },
    { id: "flower_lei", label: "꽃 목걸이" }
  ];

  const FACES = [
    { id: "basic", label: "기본" },
    { id: "smile", label: "방긋" },
    { id: "wink", label: "윙크" },
    { id: "sleepy", label: "졸림/시크" },
    { id: "wow", label: "놀람" }
  ];

  const TIMES = [
    { id: "night", icon: "🌙", sky: 0x141c33, fog: 0x141c33, fogFar: 112, amb: 0.52, ambColor: 0x9ab4ff, sun: 0.55, sunColor: 0xb7ccff, star: 1.0, lamp: 1.0 },
    { id: "sunset", icon: "🌇", sky: 0xc76957, fog: 0xb36459, fogFar: 126, amb: 0.76, ambColor: 0xffd2b8, sun: 1.0, sunColor: 0xffa666, star: 0.2, lamp: 0.8 },
    { id: "day", icon: "☀️", sky: 0x87c5f5, fog: 0xaad5f7, fogFar: 150, amb: 1.0, ambColor: 0xffffff, sun: 1.15, sunColor: 0xfff5de, star: 0.0, lamp: 0.18 }
  ];

  // 텐트 등급: Lv.1 ~ Lv.5 고정, Lv.6+ 무한 레벨업 (cost = 그 레벨에 도달하는 데 드는 코인)
  const TENT_TIERS = [
    { lv: 1, name: "Lv.1 기본 텐트", title: "새싹 캠퍼", desc: "작고 아늑한 시작 텐트예요.", color: "#9fb3c8", cost: 0 },
    { lv: 2, name: "Lv.2 가랜드 전구", title: "전구 수집가", desc: "밤에 반짝이는 전구 줄이 텐트를 감쌌어요!", color: "#ffb347", cost: 60 },
    { lv: 3, name: "Lv.3 별빛 글램핑", title: "별빛 글램퍼", desc: "별 장식과 러그가 있는 대형 글램핑 텐트!", color: "#ffe066", cost: 140 },
    { lv: 4, name: "Lv.4 나무 데크·테라스", title: "테라스 마스터", desc: "나무 데크와 난간, 계단이 딸린 테라스 텐트!", color: "#4ade80", cost: 260 },
    { lv: 5, name: "Lv.5 통나무 오두막", title: "오두막 주인", desc: "창문에 불이 켜진 진짜 통나무 오두막이에요!", color: "#a78bfa", cost: 460 },
    { lv: 6, name: "Lv.6 오라 텐트", title: "오라 각성자", desc: "빛나는 오라 링과 회전하는 별빛 파티클이 생겼어요!", color: "#38bdf8", cost: 700 },
    { lv: 7, name: "Lv.7 별빛 지배자", title: "별빛 지배자", desc: "더 크고 화려한 오라와 칭호가 따라와요!", color: "#f472b6", cost: 950 },
    { lv: 8, name: "Lv.8 캠핑장 전설", title: "캠핑장 전설", desc: "캠핑장에서 제일 눈에 띄는 전설의 텐트!", color: "#fb923c", cost: 1300 }
  ];
  const EXTRA_TENT_TITLES = ["초월 오라 마스터", "무지개 별빛 군주", "캠핑 신화"];

  function upgradeCostTo(lv) {
    if (lv <= 1) return 0;
    if (lv <= TENT_TIERS.length) return TENT_TIERS[lv - 1].cost;
    const raw = 1300 * Math.pow(1.4, lv - 8);
    return Math.round(raw / 50) * 50;
  }
  function tierInfo(lv) {
    const n = Math.max(1, Math.floor(lv || 1));
    if (n <= TENT_TIERS.length) {
      const t = TENT_TIERS[n - 1];
      return { lv: n, name: t.name, title: t.title, desc: t.desc, color: t.color, cost: t.cost };
    }
    const hue = (n * 47) % 360;
    const title = EXTRA_TENT_TITLES[(n - 9) % EXTRA_TENT_TITLES.length];
    return {
      lv: n,
      name: "Lv." + n + " " + title,
      title: title,
      desc: "무한 레벨업 구간! 레벨이 오를수록 오라·별빛 파티클이 더 커지고 색이 바뀌어요.",
      color: hslCss(hue, 85, 66),
      cost: upgradeCostTo(n)
    };
  }
  function scaleForLv(lv) {
    const n = Math.max(1, lv || 1);
    if (n === 1) return 1.0;
    if (n === 2) return 1.14;
    if (n === 3) return 1.3;
    if (n === 4) return 1.46;
    if (n === 5) return 1.62;
    return 1.62 + Math.min(9, n - 5) * 0.055;
  }
  function tentLabelText(name, lv) {
    return (name || "캠퍼") + "의 텐트 · Lv." + (lv || 1);
  }

  const FISH_TABLE = [
    { name: "피라미", icon: "🐟", min: 8, max: 18, coins: 8, xp: 10 },
    { name: "붕어", icon: "🐠", min: 18, max: 32, coins: 14, xp: 16 },
    { name: "무지개 송어", icon: "🐡", min: 30, max: 52, coins: 24, xp: 26 },
    { name: "황금 잉어", icon: "🦈", min: 52, max: 88, coins: 42, xp: 45 },
    { name: "장화 (꽝!)", icon: "🥾", min: 0, max: 0, coins: 2, xp: 5 }
  ];

  // 개인 마당 소품 상점 (8종)
  // slot = 마당 로컬 좌표 [x, z, rotY]
  const SHOP_ITEMS = [
    { id: "chair", name: "캠핑 의자", emoji: "🪑", cost: 40, desc: "텐트 옆 아늑한 접이식 의자", slot: [-3.1, 0.9, 1.0] },
    { id: "flower", name: "화분 꽃밭", emoji: "🌷", cost: 50, desc: "알록달록 꽃이 핀 작은 화단", slot: [2.4, 3.2, 0] },
    { id: "flag", name: "전용 깃발", emoji: "🚩", cost: 60, desc: "내 포인트 색의 마당 깃발", slot: [-3.0, 3.4, 0.4] },
    { id: "bbq", name: "바베큐 그릴", emoji: "🍖", cost: 70, desc: "불씨가 은은한 캠핑 그릴", slot: [3.2, 0.6, -0.6] },
    { id: "brazier", name: "미니 화로", emoji: "🔥", cost: 80, desc: "작지만 따뜻한 불빛 화로", slot: [3.4, -2.3, 0] },
    { id: "hammock", name: "해먹", emoji: "🛖", cost: 90, desc: "두 기둥 사이에 매달린 해먹", slot: [-3.3, -1.7, 0.35] },
    { id: "table", name: "피크닉 테이블", emoji: "🧺", cost: 110, desc: "간식 올려 두기 좋은 나무 테이블", slot: [0.9, 3.5, 0] },
    { id: "lamp", name: "캠핑 조명 스탠드", emoji: "🏮", cost: 120, desc: "밤에 마당을 밝혀 주는 랜턴 스탠드", slot: [-1.9, 4.0, 0] }
  ];

  // =========================================================
  // 2. Persistence state
  // =========================================================
  const defaultProfile = {
    name: "준범",
    woolIdx: 0,
    faceToneIdx: 0,
    hornHat: "none",
    glasses: "none",
    neck: "bell",
    face: "smile",
    accentIdx: 0
  };
  const profile = Object.assign({}, defaultProfile, loadJSON("camp_v4_profile", {}));
  function sanitizeProfile() {
    if (typeof profile.name !== "string" || !profile.name.trim()) profile.name = "캠퍼";
    profile.name = profile.name.trim().slice(0, 10);
    if (!WOOL_COLORS[profile.woolIdx]) profile.woolIdx = 0;
    if (!FACE_TONES[profile.faceToneIdx]) profile.faceToneIdx = 0;
    if (!ACCENTS[profile.accentIdx]) profile.accentIdx = 0;
    if (!HORN_HATS.some(function (h) { return h.id === profile.hornHat; })) profile.hornHat = "none";
    if (!GLASSES.some(function (h) { return h.id === profile.glasses; })) profile.glasses = "none";
    if (!NECKS.some(function (h) { return h.id === profile.neck; })) profile.neck = "none";
    if (!FACES.some(function (h) { return h.id === profile.face; })) profile.face = "smile";
  }
  sanitizeProfile();

  const defaultProgress = {
    coins: 20,
    xp: 0,
    logs: 3,
    fireLevelLogs: 3,
    goals: 0,
    fishCount: 0,
    fishBest: 0,
    tentLv: 1,
    streak: 1,
    lastCheckIn: "",
    archeryBest: 0,
    archeryPlays: 0,
    comboBest: 0,
    trainingHits: 0,
    yardItems: []
  };
  const progress = Object.assign({}, defaultProgress, loadJSON("camp_v2_progress", {}));
  if (!Array.isArray(progress.yardItems)) progress.yardItems = [];
  progress.yardItems = progress.yardItems.filter(function (id) {
    return SHOP_ITEMS.some(function (it) { return it.id === id; });
  });
  progress.tentLv = Math.max(1, Math.floor(progress.tentLv || 1));
  ["coins", "xp", "logs", "fireLevelLogs", "goals", "fishCount", "fishBest", "streak", "archeryBest", "archeryPlays", "comboBest", "trainingHits"].forEach(function (k) {
    if (typeof progress[k] !== "number" || !isFinite(progress[k])) progress[k] = defaultProgress[k];
  });

  const defaultNotes = [
    { id: 1, author: "친구 2", text: "연못에서 52cm 송어 잡았다! 이겨 봐라 🎣", time: "방금 전", likes: 2, liked: false },
    { id: 2, author: "친구 3", text: "장작 10콤보 성공~ 모닥불 활활 🔥", time: "10분 전", likes: 1, liked: false }
  ];
  let notes = loadJSON("camp_v2_notes", defaultNotes);
  if (!Array.isArray(notes)) notes = defaultNotes.slice();

  function saveAll() {
    saveJSON("camp_v4_profile", profile);
    saveJSON("camp_v2_progress", progress);
    saveJSON("camp_v2_notes", notes);
  }

  function getLevel() {
    return 1 + Math.floor(progress.xp / 100);
  }
  function getScore() {
    return Math.round(
      progress.xp +
      progress.goals * 25 +
      progress.fishBest * 2 +
      (progress.tentLv - 1) * 120 +
      progress.comboBest * 4 +
      progress.archeryBest * 5 +
      progress.yardItems.length * 35
    );
  }

  function checkDailyStreak() {
    const today = new Date();
    const key = today.getFullYear() + "-" + (today.getMonth() + 1) + "-" + today.getDate();
    if (progress.lastCheckIn === key) return;
    const yesterday = new Date(today.getTime() - 86400000);
    const yKey = yesterday.getFullYear() + "-" + (yesterday.getMonth() + 1) + "-" + yesterday.getDate();
    if (progress.lastCheckIn === yKey) progress.streak += 1;
    else progress.streak = 1;
    progress.lastCheckIn = key;
    progress.coins += 15;
    progress.xp += 20;
    saveAll();
  }

  // =========================================================
  // 3. DOM refs & shared small UI
  // =========================================================
  const wrap = document.getElementById("scene-wrap");
  const labelsLayer = document.getElementById("labels-layer");
  const toastEl = document.getElementById("toast");
  const entryOverlay = document.getElementById("entry-overlay");
  const hud = document.getElementById("hud");
  const contextBtn = document.getElementById("context-btn");
  const nickInput = document.getElementById("nick-input");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  const lastChatBar = document.getElementById("last-chat-bar");
  const hudComboEl = document.getElementById("hud-combo");

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2400);
  }

  function updateHUD() {
    document.getElementById("hud-name").textContent = profile.name || "캠퍼";
    document.getElementById("hud-lv").textContent = "Lv." + getLevel();
    document.getElementById("hud-coins").textContent = "🪙 " + progress.coins;
    document.getElementById("hud-goals").textContent = "⚽ " + progress.goals;
    if (hudComboEl) {
      if (comboCount >= 2) {
        hudComboEl.textContent = "⚔️ x" + comboCount;
        hudComboEl.classList.remove("hidden");
      } else {
        hudComboEl.classList.add("hidden");
      }
    }
  }

  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }
  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }
  document.querySelectorAll("[data-close]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const id = btn.getAttribute("data-close");
      closeModal(id);
      if (id === "chop-modal") stopChopLoop();
      if (id === "fish-modal") resetFishState();
      if (id === "archery-modal") stopArcheryLoop();
    });
  });

  // =========================================================
  // 4. Last-chat fixed banner (마지막 대화 상단 고정)
  // =========================================================
  const lastChats = []; // { key, name, text, time, isMe }

  function pushLastChat(key, name, text, isMe) {
    const msg = String(text || "").trim().slice(0, 36);
    if (!msg) return;
    const idx = lastChats.findIndex(function (c) { return c.key === key; });
    if (idx >= 0) lastChats.splice(idx, 1);
    lastChats.unshift({ key: key, name: name || "친구", text: msg, time: Date.now(), isMe: !!isMe });
    if (lastChats.length > 6) lastChats.length = 6;
    renderLastChatBar();
  }
  function renderLastChatBar() {
    if (!lastChatBar) return;
    lastChatBar.innerHTML = "";
    if (lastChats.length === 0) return;
    const lbl = document.createElement("span");
    lbl.className = "lc-label";
    lbl.textContent = "💬 마지막 대화";
    lastChatBar.appendChild(lbl);
    lastChats.slice(0, 3).forEach(function (c, i) {
      const chip = document.createElement("div");
      chip.className = "lc-chip" + (i === 0 ? " newest" : "") + (c.isMe ? "" : " other");
      const em = document.createElement("span");
      em.className = "lc-emoji";
      em.textContent = "🐑";
      const nm = document.createElement("span");
      nm.className = "lc-name";
      nm.textContent = c.name + ":";
      const tx = document.createElement("span");
      tx.className = "lc-text";
      tx.textContent = c.text;
      chip.appendChild(em);
      chip.appendChild(nm);
      chip.appendChild(tx);
      lastChatBar.appendChild(chip);
    });
  }
  function updateOwnChatName() {
    const mine = lastChats.find(function (c) { return c.key === "me"; });
    if (mine) {
      mine.name = profile.name || "나";
      renderLastChatBar();
    }
  }

  const savedChat = loadJSON("camp_v4_lastchat", null);
  let chatText = (savedChat && typeof savedChat.text === "string") ? savedChat.text.slice(0, 36) : "";

  // =========================================================
  // 5. Customizer UI
  // =========================================================
  function makeSwatches(containerId, list, currentIdx, onPick) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = "";
    list.forEach(function (item, i) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch-btn" + (i === currentIdx ? " active" : "");
      b.style.background = item.css;
      b.title = item.name;
      b.setAttribute("aria-label", item.name);
      b.onclick = function () { onPick(i); renderCustomizerUI(); refreshPlayerModel(); };
      el.appendChild(b);
    });
  }
  function makeChips(containerId, list, currentId, onPick) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = "";
    list.forEach(function (item) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip-btn" + (item.id === currentId ? " active" : "");
      b.textContent = item.label;
      b.onclick = function () { onPick(item.id); renderCustomizerUI(); refreshPlayerModel(); };
      el.appendChild(b);
    });
  }
  function renderCustomizerUI() {
    nickInput.value = profile.name || "";
    makeSwatches("wool-row", WOOL_COLORS, profile.woolIdx, function (i) { profile.woolIdx = i; });
    makeSwatches("facetone-row", FACE_TONES, profile.faceToneIdx, function (i) { profile.faceToneIdx = i; });
    makeChips("hornhat-row", HORN_HATS, profile.hornHat, function (id) { profile.hornHat = id; });
    makeChips("glasses-row", GLASSES, profile.glasses, function (id) { profile.glasses = id; });
    makeChips("neck-row", NECKS, profile.neck, function (id) { profile.neck = id; });
    makeChips("face-row", FACES, profile.face, function (id) { profile.face = id; });
    makeSwatches("accent-row", ACCENTS, profile.accentIdx, function (i) { profile.accentIdx = i; });
  }
  nickInput.addEventListener("input", function () {
    profile.name = nickInput.value.trim().slice(0, 10) || "캠퍼";
    if (playerLbl) playerLbl.name.textContent = profile.name;
    updateOwnChatName();
    syncMyTentOwner();
  });

  // =========================================================
  // 6. Bulletin Board
  // =========================================================
  function renderNotes() {
    const list = document.getElementById("note-list");
    list.innerHTML = "";
    notes.forEach(function (n) {
      const card = document.createElement("div");
      card.className = "note-card";
      const head = document.createElement("div");
      head.className = "note-head";
      head.innerHTML = "<strong>" + escapeHtml(n.author) + "</strong><span>" + escapeHtml(n.time) + "</span>";
      const body = document.createElement("div");
      body.className = "note-body";
      body.textContent = n.text;
      const likeBtn = document.createElement("button");
      likeBtn.type = "button";
      likeBtn.className = "like-btn";
      likeBtn.textContent = (n.liked ? "🐾 " : "🤍 ") + "발도장 " + n.likes;
      likeBtn.onclick = function () {
        n.liked = !n.liked;
        n.likes += n.liked ? 1 : -1;
        saveAll();
        renderNotes();
      };
      card.appendChild(head);
      card.appendChild(body);
      card.appendChild(likeBtn);
      list.appendChild(card);
    });
  }
  document.getElementById("post-note-btn").addEventListener("click", function () {
    const inp = document.getElementById("note-input");
    const text = inp.value.trim();
    if (!text) return showToast("내용을 입력해 주세요!");
    notes.unshift({ id: Date.now(), author: profile.name || "캠퍼", text: text, time: "방금 전", likes: 0, liked: false });
    if (notes.length > 25) notes.pop();
    inp.value = "";
    progress.xp += 10;
    progress.coins += 5;
    saveAll();
    updateHUD();
    renderNotes();
    showToast("게시판에 쪽지를 남겼어요! (+5 코인)");
  });

  // =========================================================
  // 7. Woodchopping Mini-game
  // =========================================================
  let chopActive = false, chopPos = 0, chopDir = 1, chopCombo = 0, chopRaf = null;
  let zoneStart = 0.35, zoneWidth = 0.28;
  function updateChopUI() {
    document.getElementById("chop-logs").textContent = progress.logs;
    document.getElementById("chop-combo").textContent = chopCombo;
    document.getElementById("chop-coins").textContent = progress.coins;
    const z = document.getElementById("chop-zone");
    const pf = document.getElementById("chop-perfect");
    z.style.left = (zoneStart * 100) + "%";
    z.style.width = (zoneWidth * 100) + "%";
    pf.style.left = ((zoneStart + zoneWidth * 0.33) * 100) + "%";
    pf.style.width = (zoneWidth * 0.34 * 100) + "%";
  }
  function startChopLoop() {
    chopActive = true;
    zoneStart = 0.2 + Math.random() * 0.5;
    zoneWidth = Math.max(0.18, 0.3 - chopCombo * 0.015);
    updateChopUI();
    let last = performance.now();
    function tick(now) {
      if (!chopActive) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const speed = 1.05 + Math.min(1.2, chopCombo * 0.14);
      chopPos += chopDir * speed * dt;
      if (chopPos >= 1) { chopPos = 1; chopDir = -1; }
      if (chopPos <= 0) { chopPos = 0; chopDir = 1; }
      document.getElementById("chop-marker").style.left = (chopPos * 100) + "%";
      chopRaf = requestAnimationFrame(tick);
    }
    chopRaf = requestAnimationFrame(tick);
  }
  function stopChopLoop() {
    chopActive = false;
    if (chopRaf) cancelAnimationFrame(chopRaf);
  }
  document.getElementById("chop-hit-btn").addEventListener("click", function () {
    const res = document.getElementById("chop-result");
    const pStart = zoneStart + zoneWidth * 0.33;
    const pEnd = pStart + zoneWidth * 0.34;
    if (chopPos >= pStart && chopPos <= pEnd) {
      chopCombo += 1;
      const gain = 10 + chopCombo * 2;
      progress.logs += 2;
      progress.coins += gain;
      progress.xp += 18;
      res.textContent = "🔥 퍼펙트! 장작 +2 · 코인 +" + gain + " (" + chopCombo + "콤보)";
      res.style.color = "#ffe066";
      spawnFirework(chopSpot.x, 1.4, chopSpot.z);
    } else if (chopPos >= zoneStart && chopPos <= zoneStart + zoneWidth) {
      chopCombo += 1;
      progress.logs += 1;
      progress.coins += 6;
      progress.xp += 10;
      res.textContent = "👍 성공! 장작 +1 · 코인 +6";
      res.style.color = "#86efac";
    } else {
      chopCombo = 0;
      res.textContent = "💦 빗나갔어요! 콤보 초기화";
      res.style.color = "#fda4af";
    }
    saveAll();
    updateHUD();
    zoneStart = 0.16 + Math.random() * 0.56;
    zoneWidth = Math.max(0.18, 0.3 - chopCombo * 0.015);
    updateChopUI();
  });

  // =========================================================
  // 8. Pond Fishing Mini-game
  // =========================================================
  let fishPhase = "idle"; // idle | waiting | bite
  let fishTimer = null;
  function updateFishUI() {
    document.getElementById("fish-count").textContent = progress.fishCount;
    document.getElementById("fish-best").textContent = progress.fishBest + "cm";
    document.getElementById("fish-coins").textContent = progress.coins;
  }
  function resetFishState() {
    clearTimeout(fishTimer);
    fishPhase = "idle";
    document.getElementById("fish-icon").textContent = "🌊";
    document.getElementById("fish-msg").textContent = "찌를 던져 볼까요?";
    document.getElementById("fish-action-btn").textContent = "🎣 찌 던지기";
  }
  document.getElementById("fish-action-btn").addEventListener("click", function () {
    const icon = document.getElementById("fish-icon");
    const msg = document.getElementById("fish-msg");
    const btn = document.getElementById("fish-action-btn");
    if (fishPhase === "idle") {
      fishPhase = "waiting";
      icon.textContent = "🎣";
      msg.textContent = "입질을 기다리는 중... 조용~";
      btn.textContent = "기다리는 중...";
      const waitMs = 1300 + Math.random() * 2400;
      fishTimer = setTimeout(function () {
        fishPhase = "bite";
        icon.textContent = "❗🐟❗";
        msg.textContent = "입질 왔다!! 지금 챔질하세요!";
        btn.textContent = "⚡ 지금 낚아채기!";
        fishTimer = setTimeout(function () {
          if (fishPhase === "bite") {
            msg.textContent = "놓쳤어요... 너무 늦었어요!";
            icon.textContent = "💨";
            fishPhase = "idle";
            btn.textContent = "🎣 다시 던지기";
          }
        }, 1600);
      }, waitMs);
    } else if (fishPhase === "waiting") {
      clearTimeout(fishTimer);
      msg.textContent = "성급했어요! 물고기가 놀라 도망갔어요.";
      icon.textContent = "💧";
      fishPhase = "idle";
      btn.textContent = "🎣 다시 던지기";
    } else if (fishPhase === "bite") {
      clearTimeout(fishTimer);
      const roll = Math.random();
      const caught = roll < 0.12 ? FISH_TABLE[4] : roll < 0.48 ? FISH_TABLE[0] : roll < 0.78 ? FISH_TABLE[1] : roll < 0.93 ? FISH_TABLE[2] : FISH_TABLE[3];
      const size = caught.max > 0 ? Math.floor(caught.min + Math.random() * (caught.max - caught.min + 1)) : 0;
      progress.coins += caught.coins;
      progress.xp += caught.xp;
      if (size > 0) progress.fishCount += 1;
      let bestText = "";
      if (size > progress.fishBest) {
        progress.fishBest = size;
        bestText = " (신기록!)";
      }
      icon.textContent = caught.icon;
      msg.textContent = size > 0 ? caught.name + " " + size + "cm" + bestText + " · +" + caught.coins + "코인" : caught.name + " · +2코인";
      spawnFirework(pondSpot.x, 1.5, pondSpot.z);
      saveAll();
      updateHUD();
      updateFishUI();
      fishPhase = "idle";
      btn.textContent = "🎣 한 번 더 던지기";
    }
  });

  // =========================================================
  // 9. Archery Range Mini-game (🎯 양궁장)
  // =========================================================
  const ARCH_TIERS = [
    { max: 10, pts: 10, coins: 25, xp: 30, cls: "gold", text: "🎯 골드 불스아이! +10점 · 🪙+25 · +30XP" },
    { max: 22, pts: 7, coins: 12, xp: 16, cls: "red", text: "🔴 빨간 영역! +7점 · 🪙+12 · +16XP" },
    { max: 34, pts: 4, coins: 6, xp: 8, cls: "blue", text: "🔵 파란 영역! +4점 · 🪙+6 · +8XP" },
    { max: 48, pts: 1, coins: 2, xp: 3, cls: "white", text: "⚪ 흰 영역! +1점 · 🪙+2 · +3XP" },
    { max: 999, pts: 0, coins: 0, xp: 0, cls: "miss", text: "💨 빗나갔어요! 다음 화살을 노려요" }
  ];
  const ARCH_ARROWS_PER_ROUND = 5;
  let archOpen = false, archRaf = null;
  let archT0 = 0, archCx = 50, archCy = 50, archRound = 0, archArrows = ARCH_ARROWS_PER_ROUND;
  let archPhase = "aim"; // aim | paused | done

  function updateArcheryUI() {
    document.getElementById("arch-round").textContent = archRound;
    document.getElementById("arch-arrows").textContent = archArrows;
    document.getElementById("arch-best").textContent = progress.archeryBest;
  }
  function startArcheryRound() {
    archRound = 0;
    archArrows = ARCH_ARROWS_PER_ROUND;
    archPhase = "aim";
    archT0 = performance.now();
    document.getElementById("arch-result").textContent = "조준점이 골드에 오면 발사하세요!";
    document.getElementById("arch-result").style.color = "#ffd699";
    document.getElementById("arch-shoot-btn").textContent = "🏹 발사!";
    document.getElementById("arch-target").classList.remove("hit-gold");
    updateArcheryUI();
  }
  function startArcheryLoop() {
    archOpen = true;
    const cross = document.getElementById("arch-cross");
    const target = document.getElementById("arch-target");
    function tick(now) {
      if (!archOpen) return;
      if (archPhase === "aim") {
        const t = (now - archT0) / 1000;
        archCx = 50 + 38 * Math.sin(t * 1.9);
        archCy = 50 + 38 * Math.sin(t * 2.53 + 1.1);
        cross.style.left = archCx + "%";
        cross.style.top = archCy + "%";
        const r = Math.hypot(archCx - 50, archCy - 50);
        if (r <= 10) cross.classList.add("gold"); else cross.classList.remove("gold");
        target.classList.remove("hit-gold");
      }
      archRaf = requestAnimationFrame(tick);
    }
    archRaf = requestAnimationFrame(tick);
  }
  function stopArcheryLoop() {
    archOpen = false;
    if (archRaf) cancelAnimationFrame(archRaf);
  }
  function shootArchery() {
    if (!archOpen) return;
    const resEl = document.getElementById("arch-result");
    if (archPhase === "done") {
      startArcheryRound();
      return;
    }
    if (archPhase !== "aim" || archArrows <= 0) return;

    const r = Math.hypot(archCx - 50, archCy - 50);
    let tierIdx = ARCH_TIERS.length - 1;
    for (let i = 0; i < ARCH_TIERS.length; i++) {
      if (r <= ARCH_TIERS[i].max) { tierIdx = i; break; }
    }
    const tier = ARCH_TIERS[tierIdx];
    archRound += tier.pts;
    archArrows -= 1;
    progress.coins += tier.coins;
    progress.xp += tier.xp;
    let recordText = "";
    if (archRound > progress.archeryBest) {
      progress.archeryBest = archRound;
      recordText = " (신기록!)";
    }
    resEl.textContent = tier.text + recordText;
    resEl.style.color = tier.cls === "gold" ? "#ffe066" : tier.cls === "miss" ? "#fda4af" : "#86efac";
    if (tier.cls === "gold") {
      document.getElementById("arch-target").classList.add("hit-gold");
      spawnFirework(archTargets[1].x + 0.5, 1.6, archTargets[1].z);
      spawnRing(archTargets[1].x + 0.6, 1.6, archTargets[1].z, 0xffe066, 0.3, 2.2, 0.5, 0.07);
    } else if (tier.pts > 0) {
      spawnBurst(archTargets[1].x + 0.5, 1.6, archTargets[1].z, [0xffffff, 0x60a5fa, 0xf87171], 6, 0.09);
    }
    archPhase = "paused";
    saveAll();
    updateHUD();
    updateArcheryUI();

    if (archArrows <= 0) {
      let bonus = 0;
      if (archRound >= 30) bonus = 20;
      if (bonus > 0) {
        progress.coins += bonus;
        progress.xp += bonus;
      }
      progress.archeryPlays = (progress.archeryPlays || 0) + 1;
      saveAll();
      updateHUD();
      archPhase = "done";
      resEl.textContent = "🏁 한 판 종료! 합계 " + archRound + "점" + (bonus > 0 ? " · 보너스 🪙+" + bonus : "") + " · 최고 기록 " + progress.archeryBest + "점";
      resEl.style.color = "#ffe066";
      document.getElementById("arch-shoot-btn").textContent = "🔄 새 판 시작";
      return;
    }
    setTimeout(function () {
      if (archOpen && archArrows > 0) {
        archPhase = "aim";
        archT0 = performance.now();
        document.getElementById("arch-shoot-btn").textContent = "🏹 다음 화살 발사!";
      }
    }, 550);
  }
  document.getElementById("arch-shoot-btn").addEventListener("click", shootArchery);

  // =========================================================
  // 10. Yard Shop (🛒 개인 마당 소품 상점)
  // =========================================================
  function renderShop() {
    const list = document.getElementById("shop-list");
    if (!list) return;
    document.getElementById("shop-coins").textContent = progress.coins;
    list.innerHTML = "";
    SHOP_ITEMS.forEach(function (it) {
      const owned = progress.yardItems.indexOf(it.id) >= 0;
      const row = document.createElement("div");
      row.className = "shop-item" + (owned ? " owned" : "");
      const em = document.createElement("div");
      em.className = "shop-emoji";
      em.textContent = it.emoji;
      const info = document.createElement("div");
      info.className = "shop-info";
      const nm = document.createElement("div");
      nm.className = "shop-name";
      nm.textContent = it.name;
      const ds = document.createElement("div");
      ds.className = "shop-desc";
      ds.textContent = it.desc;
      info.appendChild(nm);
      info.appendChild(ds);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "shop-buy" + (owned ? " owned" : "");
      if (owned) {
        btn.textContent = "배치됨 ✓";
        btn.disabled = true;
      } else {
        btn.textContent = "🪙 " + it.cost + " 구매";
        btn.disabled = progress.coins < it.cost;
        btn.addEventListener("click", function () { buyShopItem(it.id); });
      }
      row.appendChild(em);
      row.appendChild(info);
      row.appendChild(btn);
      list.appendChild(row);
    });
  }
  function buyShopItem(id) {
    const it = SHOP_ITEMS.find(function (x) { return x.id === id; });
    if (!it) return;
    if (progress.yardItems.indexOf(id) >= 0) return;
    if (progress.coins < it.cost) return showToast("코인이 부족해요! (필요 🪙 " + it.cost + ")");
    progress.coins -= it.cost;
    progress.yardItems.push(id);
    progress.xp += 15;
    saveAll();
    if (tentOwner[2]) tentOwner[2].yard = progress.yardItems.slice();
    rebuildYardItems(2);
    updateHUD();
    renderShop();
    spawnFirework(yards[2].cx, 1.8, yards[2].cz);
    spawnRing(yards[2].cx, 0.1, yards[2].cz, ACCENTS[profile.accentIdx].hex, 0.6, 3.6, 0.6, 0.09);
    showToast(it.emoji + " " + it.name + " 구매 완료! 내 마당에 배치했어요 🎉");
    if (window.__CAMP_SYNC__) window.__CAMP_SYNC__();
  }

  // =========================================================
  // 11. Ranking & Tent Upgrade UI (Lv.6+ 무한 레벨업)
  // =========================================================
  function renderRankModal() {
    document.getElementById("stat-lv").textContent = "Lv." + getLevel();
    document.getElementById("stat-streak").textContent = progress.streak + "일";
    document.getElementById("stat-coins").textContent = progress.coins;
    document.getElementById("stat-arch").textContent = progress.archeryBest + "점";
    document.getElementById("stat-combo").textContent = "x" + progress.comboBest;
    document.getElementById("stat-tent").textContent = "Lv." + progress.tentLv;

    const tier = tierInfo(progress.tentLv);
    const nextLv = progress.tentLv + 1;
    const nextTier = tierInfo(nextLv);
    const nextCost = upgradeCostTo(nextLv);
    document.getElementById("tent-tier-label").textContent = tier.name + " · " + tier.title;
    document.getElementById("tent-tier-label").style.color = tier.color;
    document.getElementById("tent-upgrade-desc").textContent =
      tier.desc + " 다음: " + nextTier.name + " (" + nextTier.title + ") · 비용 🪙 " + nextCost + " / Lv.6부터는 무한 레벨업!";
    const upBtn = document.getElementById("upgrade-tent-btn");
    upBtn.textContent = "⬆ Lv." + nextLv + " " + nextTier.title + " 업그레이드 (🪙 " + nextCost + ")";
    upBtn.disabled = progress.coins < nextCost;

    const remote = window.__REMOTE_RANKINGS__;
    const ranking = (remote && remote.length > 0)
      ? remote.map(function (r) { return { name: r.name, score: r.score, tent: r.tent_lv, me: r.player_id === window.__CAMP_PID__ }; }).sort(function (a, b) { return b.score - a.score; })
      : [
          { name: profile.name || "나", score: getScore(), tent: progress.tentLv, me: true },
          { name: "친구 2 (예시)", score: 290, tent: 2, me: false },
          { name: "친구 3 (예시)", score: 215, tent: 2, me: false },
          { name: "친구 4 (예시)", score: 130, tent: 1, me: false },
          { name: "친구 5 (예시)", score: 85, tent: 1, me: false }
        ].sort(function (a, b) { return b.score - a.score; });

    const list = document.getElementById("rank-list");
    list.innerHTML = "";
    ranking.forEach(function (r, idx) {
      const row = document.createElement("div");
      row.className = "rank-row" + (r.me ? " me" : "");
      const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : (idx + 1) + "위";
      row.innerHTML = "<span><strong>" + medal + "</strong> " + escapeHtml(r.name) + " · 텐트 Lv." + r.tent + "</span><strong>" + r.score + "점</strong>";
      list.appendChild(row);
    });
  }

  document.getElementById("upgrade-tent-btn").addEventListener("click", function () {
    const nextLv = progress.tentLv + 1;
    const cost = upgradeCostTo(nextLv);
    if (progress.coins < cost) return showToast("코인이 부족해요! (필요 🪙 " + cost + ")");
    progress.coins -= cost;
    progress.tentLv = nextLv;
    progress.xp += 50 + nextLv * 10;
    syncMyTentOwner();
    saveAll();
    updateHUD();
    renderRankModal();
    spawnFirework(tentCoords[2].x, 2.8, tentCoords[2].z);
    spawnRing(tentCoords[2].x, 0.12, tentCoords[2].z, 0xffe066, 1.0, 5.5, 0.8, 0.12);
    const t = tierInfo(nextLv);
    showToast("🎉 " + t.name + " 업그레이드 완료! (" + t.title + ")");
    if (nextLv === 6) setTimeout(function () { showToast("✨ Lv.6부터는 무한 레벨업! 오라와 별빛 파티클이 계속 강화돼요"); }, 2500);
    if (window.__CAMP_SYNC__) window.__CAMP_SYNC__();
  });

  // ---- Top Quick Menu Buttons ----
  document.getElementById("open-chop-btn").addEventListener("click", function () { openModal("chop-modal"); startChopLoop(); });
  document.getElementById("open-fish-btn").addEventListener("click", function () { updateFishUI(); resetFishState(); openModal("fish-modal"); });
  document.getElementById("open-arch-btn").addEventListener("click", function () {
    openModal("archery-modal");
    startArcheryRound();
    startArcheryLoop();
  });
  document.getElementById("open-shop-btn").addEventListener("click", function () { renderShop(); openModal("shop-modal"); });
  document.getElementById("open-board-btn").addEventListener("click", function () { renderNotes(); openModal("board-modal"); });
  document.getElementById("open-rank-btn").addEventListener("click", function () { renderRankModal(); openModal("rank-modal"); });

  // =========================================================
  // 12. Three.js Scene (확장된 캠핑장 · WORLD_RADIUS 30)
  // =========================================================
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  wrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  let timeIdx = 0;
  scene.background = new THREE.Color(TIMES[0].sky);
  scene.fog = new THREE.Fog(TIMES[0].fog, 34, TIMES[0].fogFar);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 340);

  const hemiLight = new THREE.HemisphereLight(TIMES[0].ambColor, 0x2d3b2b, TIMES[0].amb);
  const sunLight = new THREE.DirectionalLight(TIMES[0].sunColor, TIMES[0].sun);
  sunLight.position.set(30, 48, 26);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  const shD = 44;
  sunLight.shadow.camera.left = -shD; sunLight.shadow.camera.right = shD;
  sunLight.shadow.camera.top = shD; sunLight.shadow.camera.bottom = -shD;
  sunLight.shadow.camera.far = 140;
  const fireLight = new THREE.PointLight(0xff9438, 2.5, 26, 1.4);
  fireLight.position.set(0, 1.8, 0);
  scene.add(hemiLight, sunLight, fireLight);

  const WORLD_RADIUS = 30.0;
  const CAM_MIN = 5.0;
  const CAM_MAX = 46.0;
  const colliders = [];

  // ---- Ground ----
  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(WORLD_RADIUS + 1.5, WORLD_RADIUS + 2.8, 2, 72),
    new THREE.MeshStandardMaterial({ color: 0x456b42, roughness: 0.96 })
  );
  ground.position.y = -1; ground.receiveShadow = true;
  scene.add(ground);

  const outerGround = new THREE.Mesh(
    new THREE.CylinderGeometry(95, 95, 1.6, 48),
    new THREE.MeshStandardMaterial({ color: 0x2a452d, roughness: 1 })
  );
  outerGround.position.y = -1.4;
  scene.add(outerGround);

  const dirtRing = new THREE.Mesh(
    new THREE.CylinderGeometry(4.6, 5.0, 0.06, 28),
    new THREE.MeshStandardMaterial({ color: 0x7d6548, roughness: 0.98 })
  );
  dirtRing.position.y = 0.01; dirtRing.receiveShadow = true;
  scene.add(dirtRing);

  // ---- Stars ----
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(320 * 3);
  for (let i = 0; i < 320; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(0.14 + Math.random() * 0.86);
    const r = 130;
    starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i * 3 + 1] = r * Math.cos(ph);
    starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xfff3d4, size: 1.1, transparent: true });
  scene.add(new THREE.Points(starGeo, starMat));

  // ---- Shared materials ----
  const sharedMats = [];
  const logMat = new THREE.MeshStandardMaterial({ color: 0x6a4326, roughness: 0.92 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x707580, roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c7248, roughness: 0.88 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x6e4a2c, roughness: 0.9 });
  sharedMats.push(logMat, stoneMat, woodMat, darkWoodMat);

  // ---- Campfire ----
  const fireGroup = new THREE.Group();
  scene.add(fireGroup);
  colliders.push({ x: 0, z: 0, r: 1.45 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), stoneMat);
    s.position.set(Math.cos(a) * 1.15, 0.16, Math.sin(a) * 1.15);
    s.scale.set(1, 0.7, 1);
    fireGroup.add(s);
  }
  for (let i = 0; i < 4; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.45, 7), logMat);
    l.position.y = 0.24; l.rotation.z = Math.PI / 2 - 0.18; l.rotation.y = (i / 4) * Math.PI;
    fireGroup.add(l);
  }
  const flames = [
    { r: 0.46, h: 1.3, c: 0xff5722, sp: 5.5, ph: 0 },
    { r: 0.32, h: 1.0, c: 0xff9800, sp: 7.0, ph: 1.4 },
    { r: 0.22, h: 0.82, c: 0xffea70, sp: 8.2, ph: 2.6 }
  ].map(function (f) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(f.r, f.h, 6), new THREE.MeshBasicMaterial({ color: f.c }));
    m.position.y = 0.35 + f.h / 2;
    fireGroup.add(m);
    return { mesh: m, h: f.h, sp: f.sp, ph: f.ph };
  });

  // Benches around the campfire
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(a) * 3.4, bz = Math.sin(a) * 3.4;
    const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 1.9, 8), logMat);
    bench.position.set(bx, 0.28, bz); bench.rotation.z = Math.PI / 2; bench.rotation.y = -a + Math.PI / 2;
    bench.castShadow = true;
    scene.add(bench);
    colliders.push({ x: bx, z: bz, r: 0.6 });
  }

  // ---- Spot coordinates (all inside WORLD_RADIUS 30) ----
  const chopSpot = { x: -21.5, z: -1.5 };
  const pondSpot = { x: 23.0, z: 2.2 };
  const dockPos = { x: pondSpot.x - 2.8 * 0.995, z: pondSpot.z - 2.8 * 0.095 };
  const boardSpot = { x: -7.6, z: 7.4 };
  const shopSpot = { x: 7.2, z: 7.2 };
  const PITCH_Z = 19.0;
  const PITCH_HALF_W = 7.0;
  const PITCH_HALF_D = 4.0;
  const archSpot = { x: -20.2, z: 8.0 };
  const archTargets = [
    { x: -26.5, z: 4.6 },
    { x: -26.5, z: 8.0 },
    { x: -26.5, z: 11.4 }
  ];
  const trainCenter = { x: 19.5, z: 12.0 };

  // =========================================================
  // 13. 5 Personal Yards + Tents + Level Labels (Sprite)
  // =========================================================
  const YARD_RADIUS = 5.0;
  const TENT_LOCAL_Z = -2.6;
  const yards = [];
  const tentCoords = [];
  const tentOwner = [];
  const tentLabels = [];
  const tentColliders = [];

  const NPC_TENT_DEFAULTS = [
    { name: "친구 2", lv: 2, accentIdx: 1 },
    { name: "친구 3", lv: 1, accentIdx: 3 },
    { name: "친구 4", lv: 2, accentIdx: 4 },
    { name: "친구 5", lv: 3, accentIdx: 5 }
  ];
  for (let i = 0; i < 5; i++) {
    if (i === 2) {
      tentOwner.push({ name: profile.name || "캠퍼", lv: progress.tentLv, accentIdx: profile.accentIdx, yard: progress.yardItems.slice(), isMe: true });
    } else {
      const d = i < 2 ? NPC_TENT_DEFAULTS[i] : NPC_TENT_DEFAULTS[i - 1];
      tentOwner.push({ name: d.name, lv: d.lv, accentIdx: d.accentIdx, yard: [], isMe: false });
    }
  }

  for (let i = 0; i < 5; i++) {
    const a = Math.PI + (i - 2) * 0.62;
    const dist = 20.5 + (i % 2) * 1.3;
    const tx = Math.sin(a) * dist, tz = Math.cos(a) * dist;
    const rotY = Math.atan2(-tx, -tz);
    const f = 1 - (-TENT_LOCAL_Z) / dist; // yard center is pulled inward from the tent
    const cx = tx * f, cz = tz * f;
    tentCoords.push({ x: tx, z: tz, rotY: rotY });

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    scene.add(g);

    const lawn = new THREE.Mesh(
      new THREE.CylinderGeometry(YARD_RADIUS, YARD_RADIUS + 0.28, 0.08, 44),
      new THREE.MeshStandardMaterial({ color: 0x588252, roughness: 0.95 })
    );
    lawn.position.y = 0.02; lawn.receiveShadow = true; g.add(lawn);

    const ringMat = new THREE.MeshBasicMaterial({ color: ACCENTS[i % ACCENTS.length].hex, transparent: true, opacity: 0.6, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(YARD_RADIUS - 0.55, YARD_RADIUS, 48), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.075; g.add(ring);

    for (let k = 0; k < 18; k++) {
      const sa = (k / 18) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), stoneMat);
      st.position.set(Math.cos(sa) * (YARD_RADIUS + 0.06), 0.1, Math.sin(sa) * (YARD_RADIUS + 0.06));
      st.scale.set(1.1, 0.72, 1.1);
      st.rotation.y = k * 1.3;
      g.add(st);
    }

    const itemsGroup = new THREE.Group();
    itemsGroup.position.y = 0.055;
    g.add(itemsGroup);

    yards.push({ idx: i, cx: cx, cz: cz, rotY: rotY, group: g, lawn: lawn, ringMat: ringMat, ring: ring, tent: null, itemsGroup: itemsGroup });

    const tc = { x: tx, z: tz, r: 1.5 };
    tentColliders.push(tc);
    colliders.push(tc);
  }

  function makeTentLabelSprite() {
    const canvas = document.createElement("canvas");
    canvas.width = 640; canvas.height = 160;
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(6.6, 1.65, 1);
    sp.renderOrder = 30;
    sp.userData.canvas = canvas;
    sp.userData.tex = tex;
    return sp;
  }
  function drawTentLabel(sprite, text, colorCss) {
    const canvas = sprite.userData.canvas;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(18, 22, 36, 0.9)";
    roundRect(ctx, 8, 8, W - 16, H - 16, 46); ctx.fill();
    ctx.lineWidth = 9; ctx.strokeStyle = colorCss || "#ffb347";
    roundRect(ctx, 8, 8, W - 16, H - 16, 46); ctx.stroke();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let fs = 62;
    do {
      ctx.font = "900 " + fs + "px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
      fs -= 2;
    } while (ctx.measureText(text).width > W - 72 && fs > 24);
    ctx.fillStyle = "#fff8ee";
    ctx.fillText(text, W / 2, H / 2 + 3);
    sprite.userData.tex.needsUpdate = true;
  }
  function updateTentLabel(idx) {
    const ow = tentOwner[idx];
    const sp = tentLabels[idx];
    if (!ow || !sp) return;
    const t = tierInfo(ow.lv);
    drawTentLabel(sp, tentLabelText(ow.name, ow.lv), t.color);
    const s = scaleForLv(ow.lv);
    sp.position.set(tentCoords[idx].x, 2.3 * s + 1.6, tentCoords[idx].z);
  }

  // ---- Tent mesh builder: Lv.1~Lv.5 + Lv.6+ infinite aura ----
  function buildTentMesh(lv, accentHex) {
    const g = new THREE.Group();
    const scale = scaleForLv(lv);
    const tier = tierInfo(lv);
    const tierHex = new THREE.Color(tier.color).getHex();
    const baseY = (lv >= 4) ? 0.18 : 0;

    if (lv <= 4) {
      const sides = lv === 1 ? 4 : 6;
      const bodyMat = new THREE.MeshStandardMaterial({ color: lv === 3 ? 0xf5e8cf : accentHex, roughness: 0.82, flatShading: true });
      const body = new THREE.Mesh(new THREE.ConeGeometry(1.7 * scale, 1.85 * scale, sides), bodyMat);
      body.rotation.y = lv === 1 ? Math.PI / 4 : 0;
      body.scale.set(1.05, 1, 1.25);
      body.position.y = baseY + 0.92 * scale;
      body.castShadow = true;
      g.add(body);

      const door = new THREE.Mesh(new THREE.ConeGeometry(0.65 * scale, 1.05 * scale, 3), new THREE.MeshStandardMaterial({ color: 0x222633, roughness: 0.95 }));
      door.position.set(0, baseY + 0.5 * scale, 1.08 * scale);
      door.scale.set(1, 1, 0.32);
      g.add(door);

      // Lv.2+ garland bulbs
      if (lv >= 2) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const b = new THREE.Mesh(
            new THREE.SphereGeometry(0.11, 8, 8),
            new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffe49e : 0xffb370 })
          );
          b.position.set(Math.cos(a) * 1.38 * scale, baseY + 0.74 * scale, Math.sin(a) * 1.66 * scale);
          g.add(b);
        }
      }
      // Lv.3+ star topper + cozy rug
      if (lv >= 3) {
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
        star.position.y = baseY + 2.02 * scale;
        g.add(star);
        const rug = new THREE.Mesh(
          new THREE.CylinderGeometry(1.05, 1.05, 0.04, 16),
          new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.9 })
        );
        rug.position.set(0, 0.065, 1.65 * scale);
        g.add(rug);
      }
      // Side lantern
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffe49e }));
      bulb.position.set(1.4 * scale, baseY + 1.05, 0.95 * scale);
      g.add(bulb);

      // Lv.4 wooden deck + terrace railing + steps
      if (lv >= 4) {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.18, 5.4), woodMat);
        deck.position.set(0, 0.09, 0.25); deck.receiveShadow = true;
        g.add(deck);
        const railH = 0.95;
        const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.95, 6);
        [[-2.1, 2.65], [2.1, 2.65], [-2.1, 1.35], [2.1, 1.35], [-2.1, 0.05], [2.1, 0.05]].forEach(function (p) {
          const post = new THREE.Mesh(postGeo, darkWoodMat);
          post.position.set(p[0], 0.6, p[1]);
          g.add(post);
        });
        const frontBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.2, 6), darkWoodMat);
        frontBar.rotation.z = Math.PI / 2; frontBar.position.set(0, railH, 2.65);
        g.add(frontBar);
        [-2.1, 2.1].forEach(function (sx) {
          const sideBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.6, 6), darkWoodMat);
          sideBar.rotation.x = Math.PI / 2; sideBar.position.set(sx, railH, 1.35);
          g.add(sideBar);
        });
        for (let i = 0; i < 5; i++) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 6), new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffe49e : 0xffb370 }));
          b.position.set(-1.6 + i * 0.8, railH + 0.02, 2.68);
          g.add(b);
        }
        const step1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.55), woodMat);
        step1.position.set(0, 0.05, 3.12); g.add(step1);
        const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.5), woodMat);
        step2.position.set(0, 0.14, 2.86); g.add(step2);
      }
      return g;
    }

    // ---- Lv.5+ : log cabin (+ aura from Lv.6) ----
    const grow = 1 + Math.min(7, lv - 5) * 0.05;
    const cab = new THREE.Group();
    cab.scale.setScalar(grow);
    g.add(cab);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.18, 5.6), woodMat);
    deck.position.set(0, 0.09, 0.35); deck.receiveShadow = true;
    cab.add(deck);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x9a6b42, roughness: 0.9, flatShading: true });
    const walls = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.55, 2.7), wallMat);
    walls.position.set(0, 0.96, -0.55); walls.castShadow = true;
    cab.add(walls);
    // corner logs
    [[-1.45, -1.9], [1.45, -1.9], [-1.45, 0.8], [1.45, 0.8]].forEach(function (p) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.62, 8), darkWoodMat);
      c.position.set(p[0], 0.99, p[1]);
      cab.add(c);
    });
    // log stripes on the front wall
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.95, 7), i % 2 === 0 ? logMat : darkWoodMat);
      log.rotation.z = Math.PI / 2;
      log.position.set(0, 0.38 + i * 0.4, 0.82);
      cab.add(log);
    }
    // roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.3, 4), new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.8, flatShading: true }));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.05, 1, 1.0);
    roof.position.set(0, 2.32, -0.55);
    roof.castShadow = true;
    cab.add(roof);
    // door
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.18, 0.1), new THREE.MeshStandardMaterial({ color: 0x5d3a22, roughness: 0.9 }));
    door.position.set(0, 0.85, 0.83);
    cab.add(door);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.5, roughness: 0.3 }));
    knob.position.set(0.25, 0.86, 0.89);
    cab.add(knob);
    // glowing windows
    [-1.0, 1.0].forEach(function (wx) {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.06), darkWoodMat);
      fr.position.set(wx, 1.25, 0.83);
      cab.add(fr);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.43, 0.07), new THREE.MeshBasicMaterial({ color: 0xffe49e }));
      win.position.set(wx, 1.25, 0.85);
      cab.add(win);
    });
    // chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.0, 0.34), stoneMat);
    chimney.position.set(0.75, 2.72, -1.2);
    cab.add(chimney);
    // terrace railing + steps
    const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.95, 6);
    [[-2.15, 3.05], [2.15, 3.05], [-2.15, 1.6], [2.15, 1.6]].forEach(function (p) {
      const post = new THREE.Mesh(postGeo, darkWoodMat);
      post.position.set(p[0], 0.6, p[1]);
      cab.add(post);
    });
    const frontBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.3, 6), darkWoodMat);
    frontBar.rotation.z = Math.PI / 2; frontBar.position.set(0, 0.95, 3.05);
    cab.add(frontBar);
    [-2.15, 2.15].forEach(function (sx) {
      const sideBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.45, 6), darkWoodMat);
      sideBar.rotation.x = Math.PI / 2; sideBar.position.set(sx, 0.95, 2.32);
      cab.add(sideBar);
    });
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 6), new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffe49e : 0xffb370 }));
      b.position.set(-1.75 + i * 0.7, 0.97, 3.08);
      cab.add(b);
    }
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.55), woodMat);
    step1.position.set(0, 0.05, 3.5); cab.add(step1);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.5), woodMat);
    step2.position.set(0, 0.14, 3.24); cab.add(step2);

    // ---- Lv.6+ Aura & rotating starlight particles ----
    if (lv >= 5) {
      const apex = new THREE.Mesh(new THREE.OctahedronGeometry(lv >= 6 ? 0.36 : 0.24, 0), new THREE.MeshBasicMaterial({ color: tierHex }));
      apex.position.set(0, 3.1 * grow, -0.55);
      g.add(apex);
      if (lv >= 6) {
        const auraMat1 = new THREE.MeshBasicMaterial({ color: tierHex, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
        const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.9 * grow, 0.085, 8, 56), auraMat1);
        ring1.rotation.x = Math.PI / 2; ring1.position.y = 0.22;
        g.add(ring1);
        const auraMat2 = new THREE.MeshBasicMaterial({ color: tierHex, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.35 * grow, 0.05, 6, 56), auraMat2);
        ring2.rotation.x = Math.PI / 2; ring2.position.y = 1.4;
        g.add(ring2);
        const stars = [];
        const starCount = 6 + Math.min(6, lv - 6);
        for (let i = 0; i < starCount; i++) {
          const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? tierHex : 0xffffff }));
          g.add(st);
          stars.push(st);
        }
        g.userData.aura = { ring1: ring1, ring2: ring2, stars: stars, colorHex: tierHex, radius: 2.95 * grow, grow: grow };
      }
    }
    return g;
  }

  // ---- Yard item builders (3D 소품 8종) ----
  function buildYardItem(id, accentHex) {
    const g = new THREE.Group();
    if (id === "chair") {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.56), new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.8 }));
      seat.position.y = 0.45; seat.rotation.x = -0.06; g.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.06), new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.8 }));
      back.position.set(0, 0.7, -0.3); back.rotation.x = 0.22; g.add(back);
      [[-0.26, 0.2], [0.26, 0.2], [-0.26, -0.24], [0.26, -0.24]].forEach(function (p) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 6), darkWoodMat);
        leg.position.set(p[0], 0.23, p[1]); g.add(leg);
      });
    } else if (id === "flower") {
      const soil = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.72), new THREE.MeshStandardMaterial({ color: 0x6b4b34, roughness: 1 }));
      soil.position.y = 0.08; g.add(soil);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.1, 0.82), woodMat);
      frame.position.y = 0.05; g.add(frame);
      const petalCols = [0xff7aa2, 0xffd166, 0xb18cff, 0xffffff, 0xff9c54];
      for (let i = 0; i < 5; i++) {
        const fx = -0.44 + i * 0.22, fz = (i % 2 === 0 ? -0.14 : 0.14);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 5), new THREE.MeshStandardMaterial({ color: 0x3f8f4f }));
        stem.position.set(fx, 0.28, fz); g.add(stem);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 6), new THREE.MeshStandardMaterial({ color: petalCols[i % petalCols.length], roughness: 0.7 }));
        head.position.set(fx, 0.45, fz); head.scale.set(1, 0.75, 1); g.add(head);
      }
    } else if (id === "flag") {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.16, 8), stoneMat);
      base.position.y = 0.08; g.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.6, 7), woodMat);
      pole.position.y = 1.36; g.add(pole);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.58), new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide }));
      cloth.position.set(0.52, 2.24, 0); g.add(cloth);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
      top.position.y = 2.7; g.add(top);
    } else if (id === "bbq") {
      const legGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.52, 6);
      [[-0.28, 0.16], [0.28, 0.16], [0, -0.3]].forEach(function (p) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(p[0], 0.26, p[1]); leg.rotation.x = p[1] < 0 ? 0.25 : -0.15; g.add(leg);
      });
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.3, 0.28, 12), new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5, metalness: 0.4 }));
      bowl.position.y = 0.62; g.add(bowl);
      const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 10), new THREE.MeshBasicMaterial({ color: 0xff8c42 }));
      coals.position.y = 0.78; g.add(coals);
      for (let i = 0; i < 4; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.025, 0.025), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.35 }));
        bar.position.set(0, 0.82, -0.24 + i * 0.16); g.add(bar);
      }
    } else if (id === "brazier") {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.62, 6), darkWoodMat);
        leg.position.set(Math.cos(a) * 0.24, 0.28, Math.sin(a) * 0.24);
        leg.rotation.z = Math.cos(a) * 0.28; leg.rotation.x = -Math.sin(a) * 0.28;
        g.add(leg);
      }
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.26, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0x33373f, roughness: 0.55, metalness: 0.35 }));
      pan.position.y = 0.66; g.add(pan);
      const fl1 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 6), new THREE.MeshBasicMaterial({ color: 0xff7a1a }));
      fl1.position.y = 0.96; g.add(fl1);
      const fl2 = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 6), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
      fl2.position.y = 1.0; g.add(fl2);
      g.userData.flicker = fl1;
    } else if (id === "hammock") {
      [-1.0, 1.0].forEach(function (sx) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.35, 7), logMat);
        post.position.set(sx, 0.67, 0); post.rotation.z = sx * 0.1; g.add(post);
      });
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.62), new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.85 }));
      cloth.position.set(0, 0.82, 0); cloth.rotation.z = 0.02; g.add(cloth);
      const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
      pillow.position.set(-0.62, 0.92, 0); pillow.scale.set(1.1, 0.6, 1.2); g.add(pillow);
      [-0.98, 0.98].forEach(function (sx) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 5), darkWoodMat);
        rope.position.set(sx * 0.92, 0.95, 0); rope.rotation.z = sx * 0.8; g.add(rope);
      });
    } else if (id === "table") {
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.72), woodMat);
      top.position.y = 0.72; g.add(top);
      [[-0.52, -0.26], [0.52, -0.26], [-0.52, 0.26], [0.52, 0.26]].forEach(function (p) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.72, 6), darkWoodMat);
        leg.position.set(p[0], 0.36, p[1]); g.add(leg);
      });
      [-0.46, 0.46].forEach(function (bz) {
        const bench = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.26), woodMat);
        bench.position.set(0, 0.42, bz * 1.75); g.add(bench);
      });
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.2, 8), new THREE.MeshStandardMaterial({ color: 0xc79a5b, roughness: 0.9 }));
      basket.position.set(0.3, 0.86, 0); g.add(basket);
    } else if (id === "lamp") {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.12, 8), stoneMat);
      base.position.y = 0.06; g.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 1.9, 7), darkWoodMat);
      pole.position.y = 1.02; g.add(pole);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), darkWoodMat);
      arm.rotation.z = Math.PI / 2; arm.position.set(0.22, 1.95, 0); g.add(arm);
      const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.26), new THREE.MeshBasicMaterial({ color: 0xffe49e }));
      lantern.position.set(0.44, 1.76, 0); g.add(lantern);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 4), darkWoodMat);
      cap.position.set(0.44, 1.99, 0); cap.rotation.y = Math.PI / 4; g.add(cap);
    } else {
      return null;
    }
    return g;
  }

  function disposeTree(obj) {
    if (!obj) return;
    if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach(function (m) { if (m && m.dispose && sharedMats.indexOf(m) < 0) m.dispose(); });
    }
    if (obj.children) for (let i = 0; i < obj.children.length; i++) disposeTree(obj.children[i]);
  }

  function rebuildYardItems(idx) {
    const ow = tentOwner[idx];
    const yd = yards[idx];
    if (!ow || !yd) return;
    const grp = yd.itemsGroup;
    while (grp.children.length > 0) { const old = grp.children[0]; grp.remove(old); disposeTree(old); }
    const accentHex = ACCENTS[(ow.accentIdx || 0) % ACCENTS.length].hex;
    (ow.yard || []).forEach(function (id) {
      const it = SHOP_ITEMS.find(function (x) { return x.id === id; });
      if (!it) return;
      const m = buildYardItem(id, accentHex);
      if (!m) return;
      m.position.set(it.slot[0], 0, it.slot[1]);
      m.rotation.y = it.slot[2] || 0;
      grp.add(m);
    });
  }

  function rebuildTent(idx) {
    const ow = tentOwner[idx];
    const yd = yards[idx];
    if (!ow || !yd) return;
    if (yd.tent) { yd.group.remove(yd.tent); disposeTree(yd.tent); }
    const accentHex = ACCENTS[(ow.accentIdx || 0) % ACCENTS.length].hex;
    const tent = buildTentMesh(ow.lv, accentHex);
    tent.position.set(0, 0, TENT_LOCAL_Z);
    yd.group.add(tent);
    yd.tent = tent;
    yd.ringMat.color.setHex(accentHex);
    tentColliders[idx].r = 1.5 * scaleForLv(ow.lv);
    rebuildYardItems(idx);
    updateTentLabel(idx);
  }

  function syncMyTentOwner() {
    const ow = tentOwner[2];
    if (!ow) return;
    ow.name = profile.name || "캠퍼";
    ow.lv = progress.tentLv;
    ow.accentIdx = profile.accentIdx;
    ow.yard = progress.yardItems.slice();
    rebuildTent(2);
  }

  // Build all 5 tents + labels
  for (let i = 0; i < 5; i++) {
    const sp = makeTentLabelSprite();
    scene.add(sp);
    tentLabels.push(sp);
    rebuildTent(i);
  }

  // =========================================================
  // 14. Mini-game Zones & Props
  // =========================================================
  // 1) Woodchopping stump (West-North)
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.65, 10), logMat);
  stump.position.set(chopSpot.x, 0.32, chopSpot.z); stump.castShadow = true;
  scene.add(stump);
  const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6), new THREE.MeshStandardMaterial({ color: 0xa67c52 }));
  axeHandle.position.set(chopSpot.x + 0.15, 0.85, chopSpot.z); axeHandle.rotation.z = -0.35;
  scene.add(axeHandle);
  const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 0.08), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.3 }));
  axeBlade.position.set(chopSpot.x + 0.32, 1.2, chopSpot.z);
  scene.add(axeBlade);
  colliders.push({ x: chopSpot.x, z: chopSpot.z, r: 0.95 });
  // log pile decoration
  for (let i = 0; i < 3; i++) {
    const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 7), logMat);
    lp.rotation.x = Math.PI / 2; lp.position.set(chopSpot.x - 1.4, 0.17 + (i === 2 ? 0.3 : 0), chopSpot.z - 0.35 + (i === 1 ? 0.35 : 0) + (i === 2 ? 0.17 : 0));
    if (i === 2) lp.position.x += 0.02;
    scene.add(lp);
  }

  // 2) Fishing Pond (East-North)
  const pondRim = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.6, 0.12, 28),
    new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.9 })
  );
  pondRim.position.set(pondSpot.x, 0.02, pondSpot.z);
  scene.add(pondRim);
  const pondWater = new THREE.Mesh(
    new THREE.CylinderGeometry(3.0, 3.0, 0.16, 28),
    new THREE.MeshStandardMaterial({ color: 0x3b8ec4, roughness: 0.2, metalness: 0.2 })
  );
  pondWater.position.set(pondSpot.x, 0.04, pondSpot.z);
  scene.add(pondWater);
  const dock = new THREE.Mesh(
    new THREE.BoxGeometry(2.7, 0.18, 1.3),
    new THREE.MeshStandardMaterial({ color: 0x8f623d, roughness: 0.9 })
  );
  dock.position.set(dockPos.x, 0.15, dockPos.z);
  dock.rotation.y = -Math.atan2(pondSpot.z, pondSpot.x);
  scene.add(dock);
  colliders.push({ x: pondSpot.x, z: pondSpot.z, r: 2.1 });
  // reeds
  for (let i = 0; i < 5; i++) {
    const a = -2.3 + i * 0.5;
    const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.9, 5), new THREE.MeshStandardMaterial({ color: 0x4d7c3f }));
    reed.position.set(pondSpot.x + Math.cos(a) * 2.9, 0.45, pondSpot.z + Math.sin(a) * 2.9);
    scene.add(reed);
  }

  // 3) Bulletin Board (Front-left)
  const bGroup = new THREE.Group();
  bGroup.position.set(boardSpot.x, 0, boardSpot.z); bGroup.rotation.y = 0.6;
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.2, 6), logMat);
  p1.position.set(-0.9, 1.1, 0);
  const p2 = p1.clone(); p2.position.x = 0.9;
  const bPanel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 0.14), new THREE.MeshStandardMaterial({ color: 0x8f623d }));
  bPanel.position.set(0, 1.6, 0);
  bGroup.add(p1, p2, bPanel);
  [0xfff3b0, 0xd0ebff, 0xffd6e0].forEach(function (c, i) {
    const nt = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.44), new THREE.MeshBasicMaterial({ color: c }));
    nt.position.set(-0.55 + i * 0.55, 1.62 + (i % 2) * 0.12, 0.08);
    bGroup.add(nt);
  });
  scene.add(bGroup);
  colliders.push({ x: boardSpot.x, z: boardSpot.z, r: 1.05 });

  // 4) Shop Stall (Front-right)
  const shopGroup = new THREE.Group();
  shopGroup.position.set(shopSpot.x, 0, shopSpot.z);
  shopGroup.rotation.y = Math.atan2(-shopSpot.x, -shopSpot.z);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.9, 0.75), woodMat);
  counter.position.set(0, 0.45, 0.25); counter.castShadow = true;
  shopGroup.add(counter);
  [[-1.05, 0.55], [1.05, 0.55], [-1.05, -0.05], [1.05, -0.05]].forEach(function (p) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.4, 6), darkWoodMat);
    post.position.set(p[0], 1.2, p[1]);
    shopGroup.add(post);
  });
  for (let i = 0; i < 5; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 1.5), new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xff7a6b : 0xfff4e0, roughness: 0.8 }));
    stripe.position.set(-1.0 + i * 0.5, 2.52, 0.25);
    stripe.rotation.x = 0.22;
    shopGroup.add(stripe);
  }
  const goods = [
    [0xffe49e, -0.75, 0.98, 0.3, 0.2],
    [0x5aaef2, 0.0, 0.98, 0.28, 0.24],
    [0x4fc99a, 0.75, 0.98, 0.24, 0.26]
  ];
  goods.forEach(function (gd) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(gd[3], gd[4], 0.24), new THREE.MeshStandardMaterial({ color: gd[0], roughness: 0.7 }));
    m.position.set(gd[1], gd[2], 0.25);
    shopGroup.add(m);
  });
  scene.add(shopGroup);
  colliders.push({ x: shopSpot.x, z: shopSpot.z, r: 1.35 });

  // 5) Mini Soccer Field (South-center) — 공이 경계를 벗어나면 센터 자동 복귀
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH_HALF_W * 2, PITCH_HALF_D * 2),
    new THREE.MeshStandardMaterial({ color: 0x4e7c49, roughness: 0.95 })
  );
  pitch.rotation.x = -Math.PI / 2; pitch.position.set(0, 0.025, PITCH_Z); pitch.receiveShadow = true;
  scene.add(pitch);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 });
  const midLine = new THREE.Mesh(new THREE.PlaneGeometry(0.12, PITCH_HALF_D * 2 - 0.2), lineMat);
  midLine.rotation.x = -Math.PI / 2; midLine.position.set(0, 0.032, PITCH_Z);
  scene.add(midLine);
  const centerCircle = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.5, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  centerCircle.rotation.x = -Math.PI / 2; centerCircle.position.set(0, 0.034, PITCH_Z);
  scene.add(centerCircle);
  const centerSpot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85 }));
  centerSpot.rotation.x = -Math.PI / 2; centerSpot.position.set(0, 0.036, PITCH_Z);
  scene.add(centerSpot);
  const touchL = new THREE.Mesh(new THREE.PlaneGeometry(0.12, PITCH_HALF_D * 2 - 0.2), lineMat);
  touchL.rotation.x = -Math.PI / 2; touchL.position.set(-PITCH_HALF_W + 0.06, 0.032, PITCH_Z);
  scene.add(touchL);
  const touchR = touchL.clone(); touchR.position.x = PITCH_HALF_W - 0.06;
  scene.add(touchR);

  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  sharedMats.push(postMat);
  function makeGoal(gx) {
    const g = new THREE.Group();
    g.position.set(gx, 0, PITCH_Z);
    const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 8), postMat);
    lPost.position.set(0, 1.0, -1.5);
    const rPost = lPost.clone(); rPost.position.z = 1.5;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.1, 8), postMat);
    bar.rotation.x = Math.PI / 2; bar.position.set(0, 2.0, 0);
    const net = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.95, 2.95),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.35 })
    );
    net.position.set(gx < 0 ? -0.45 : 0.45, 0.98, 0);
    g.add(lPost, rPost, bar, net);
    scene.add(g);
  }
  makeGoal(-PITCH_HALF_W);
  makeGoal(PITCH_HALF_W);

  const ball = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.44, 1),
    new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: 0.4, flatShading: true })
  );
  ball.position.set(0, 0.44, PITCH_Z); ball.castShadow = true;
  scene.add(ball);
  const ballState = { vx: 0, vy: 0, vz: 0 };
  const BALL_BOUND_X = PITCH_HALF_W + 1.7;
  const BALL_BOUND_Z = PITCH_HALF_D + 1.7;
  let ballResetCooldown = 0;

  // 6) Archery Range (West-South) 🎯
  const archLine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 8.0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }));
  archLine.position.set(archSpot.x + 0.6, 0.035, archSpot.z);
  scene.add(archLine);
  function buildArcheryTarget(tx, tz) {
    const g = new THREE.Group();
    g.position.set(tx, 0, tz);
    g.rotation.y = Math.PI / 2; // face +x (toward shooting line)
    const leg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.7, 6), darkWoodMat);
    leg1.position.set(-0.35, 0.85, 0); g.add(leg1);
    const leg2 = leg1.clone(); leg2.position.x = 0.35; g.add(leg2);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), darkWoodMat);
    bar.rotation.z = Math.PI / 2; bar.position.set(0, 0.4, 0); g.add(bar);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.14, 24), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.8 }));
    back.rotation.x = Math.PI / 2; back.position.set(0, 1.95, 0); g.add(back);
    const blue = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.16, 24), new THREE.MeshStandardMaterial({ color: 0x60a5fa }));
    blue.rotation.x = Math.PI / 2; blue.position.set(0, 1.95, 0.01); g.add(blue);
    const red = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.18, 24), new THREE.MeshStandardMaterial({ color: 0xf87171 }));
    red.rotation.x = Math.PI / 2; red.position.set(0, 1.95, 0.02); g.add(red);
    const gold = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 24), new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0x3a2a00 }));
    gold.rotation.x = Math.PI / 2; gold.position.set(0, 1.95, 0.03); g.add(gold);
    scene.add(g);
    colliders.push({ x: tx, z: tz, r: 0.7 });
    return g;
  }
  const archTargetMeshes = archTargets.map(function (t) { return buildArcheryTarget(t.x, t.z); });
  // wooden fence behind targets
  for (let i = 0; i < 9; i++) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.1, 6), darkWoodMat);
    f.position.set(-28.3, 0.55, 3.2 + i * 1.2);
    scene.add(f);
  }
  // bow rack near the shooting line
  const rack = new THREE.Group();
  rack.position.set(archSpot.x + 1.6, 0, archSpot.z - 3.6);
  const rackPost = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.5, 6), darkWoodMat);
  rackPost.position.y = 0.75; rack.add(rackPost);
  const rackBar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.1), woodMat);
  rackBar.position.y = 1.35; rack.add(rackBar);
  const bowArc = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 6, 14, Math.PI), new THREE.MeshStandardMaterial({ color: 0xc79a5b }));
  bowArc.position.set(0.25, 1.15, 0.1); bowArc.rotation.z = -Math.PI / 2; rack.add(bowArc);
  scene.add(rack);

  // 7) Training Yard 🥊 (East-South) — 허수아비 & 샌드백
  const trainTargets = [];
  function addScarecrow(x, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.0, 7), logMat);
    post.position.y = 1.0; g.add(post);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 0.1), logMat);
    cross.position.y = 1.42; g.add(cross);
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.95, 8), new THREE.MeshStandardMaterial({ color: 0xe0b85c, roughness: 0.95 }));
    skirt.position.y = 1.05; g.add(skirt);
    [-0.78, 0.78].forEach(function (sx) {
      const arm = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0xe0b85c, roughness: 0.95 }));
      arm.rotation.z = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      arm.position.set(sx, 1.42, 0); g.add(arm);
    });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf0d8a8, roughness: 0.85 }));
    head.position.y = 2.04; g.add(head);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2b2420 });
    [-0.11, 0.11].forEach(function (ex) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), eyeMat);
      eye.position.set(ex, 2.08, 0.3); g.add(eye);
    });
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.42, 8), new THREE.MeshStandardMaterial({ color: 0x9c7a4f, roughness: 0.9 }));
    hatCone.position.y = 2.52; g.add(hatCone);
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.58, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0x9c7a4f, roughness: 0.9 }));
    hatBrim.position.y = 2.33; g.add(hatBrim);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.48, 0.1, 8), new THREE.MeshStandardMaterial({ color: 0xc2543f }));
    belt.position.y = 1.22; g.add(belt);
    scene.add(g);
    colliders.push({ x: x, z: z, r: 0.65 });
    trainTargets.push({ group: g, x: x, z: z, kind: "scarecrow", wobble: 0, baseRotY: rotY });
  }
  function addSandbag(x, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY;
    [-0.95, 0.95].forEach(function (sx) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.35, 7), darkWoodMat);
      post.position.set(sx, 1.17, 0); g.add(post);
    });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.1, 7), darkWoodMat);
    top.rotation.z = Math.PI / 2; top.position.y = 2.3; g.add(top);
    [-0.35, 0.35].forEach(function (ox) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 5), new THREE.MeshStandardMaterial({ color: 0xd9c9a8 }));
      rope.position.set(ox, 2.02, 0); g.add(rope);
    });
    const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 1.0, 10), new THREE.MeshStandardMaterial({ color: 0xb4473f, roughness: 0.8 }));
    bag.position.y = 1.25; g.add(bag);
    const bagTop = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 6), new THREE.MeshStandardMaterial({ color: 0xb4473f, roughness: 0.8 }));
    bagTop.position.y = 1.75; bagTop.scale.y = 0.55; g.add(bagTop);
    const strap1 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 5, 12), new THREE.MeshStandardMaterial({ color: 0xf1ead8 }));
    strap1.rotation.x = Math.PI / 2; strap1.position.y = 1.5; g.add(strap1);
    const strap2 = strap1.clone(); strap2.position.y = 1.05; g.add(strap2);
    scene.add(g);
    colliders.push({ x: x, z: z, r: 0.7 });
    trainTargets.push({ group: g, x: x, z: z, kind: "sandbag", wobble: 0, baseRotY: rotY });
  }
  addScarecrow(17.6, 9.6, 0.4);
  addSandbag(21.8, 11.2, -0.5);
  addScarecrow(18.4, 14.8, 0.2);
  // training water barrel / sign
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.9, 10), new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9 }));
  barrel.position.set(22.0, 0.45, 13.6); barrel.castShadow = true;
  scene.add(barrel);
  colliders.push({ x: 22.0, z: 13.6, r: 0.5 });
  // weight plate stack
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.4, roughness: 0.5 }));
  plate.position.set(16.4, 0.06, 12.6); scene.add(plate);

  // 8) Pine Trees (perimeter, avoids game zones)
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f633e, roughness: 0.9, flatShading: true });
  sharedMats.push(leafMat);
  const treeSpots = [
    [27.0, -6.0, 1.25], [28.4, 4.6, 1.1], [23.5, 17.5, 1.2], [17.0, 24.5, 1.05], [8.5, 27.8, 1.2], [-3.5, 28.6, 1.1],
    [-13.0, 26.4, 1.25], [-21.5, 20.0, 1.15], [-24.5, 14.8, 1.0], [-29.0, -1.5, 1.2], [-27.5, -10.5, 1.1], [-21.5, -24.0, 1.15],
    [-11.0, -28.5, 1.2], [0.5, -30.0, 1.1], [12.0, -28.0, 1.25], [22.0, -22.0, 1.1], [29.5, -13.0, 1.2]
  ];
  treeSpots.forEach(function (ts) {
    const x = ts[0], z = ts[1], s = ts[2];
    const r = Math.hypot(x, z);
    const t = new THREE.Group();
    t.position.set(x, r > 31 ? -0.6 : 0, z); t.scale.setScalar(s);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 6), logMat);
    tr.position.y = 0.6;
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 6), leafMat);
    c1.position.y = 1.9; c1.castShadow = true;
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.8, 6), leafMat);
    c2.position.y = 3.1; c2.castShadow = true;
    t.add(tr, c1, c2);
    scene.add(t);
    if (r < 29.8) colliders.push({ x: x, z: z, r: 0.75 * s });
  });

  // =========================================================
  // 15. Particles / Rings / Slashes / Popups
  // =========================================================
  const particles = [];
  const rings = [];
  const slashes = [];
  const popups = [];

  function spawnFirework(x, y, z) {
    const palette = [0xff6b6b, 0xffd166, 0x5ab2ff, 0x52d1a0, 0xb18cff];
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: palette[i % palette.length] }));
      m.position.set(x, y, z);
      scene.add(m);
      const a = Math.random() * Math.PI * 2;
      const sp = 2.0 + Math.random() * 4.2;
      particles.push({ mesh: m, vx: Math.cos(a) * sp, vy: 2.5 + Math.random() * 4.2, vz: Math.sin(a) * sp, gravity: 7.5, life: 1.1, max: 1.1, spin: 6 });
    }
  }
  function spawnBurst(x, y, z, colors, count, size) {
    for (let i = 0; i < count; i++) {
      const c = colors[i % colors.length];
      const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial({ color: c }));
      m.position.set(x, y, z);
      scene.add(m);
      const a = Math.random() * Math.PI * 2;
      const el = Math.random() * 1.2 - 0.1;
      const sp = 2.2 + Math.random() * 3.0;
      particles.push({ mesh: m, vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp + 1.2, vz: Math.sin(a) * Math.cos(el) * sp, gravity: 9, life: 0.55, max: 0.55, spin: 8 });
    }
  }
  function spawnRing(x, y, z, color, startR, maxR, life, thick) {
    const geo = new THREE.TorusGeometry(startR, thick || 0.07, 6, 32);
    const mat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    scene.add(m);
    rings.push({ mesh: m, mat: mat, life: life, max: life, startR: startR, maxR: maxR });
  }
  function spawnPopup(x, y, z, text, cls) {
    const el = document.createElement("div");
    el.className = "dmg-pop" + (cls ? " " + cls : "");
    el.textContent = text;
    labelsLayer.appendChild(el);
    popups.push({ el: el, x: x, y: y, z: z, life: 0.95, max: 0.95 });
  }
  function spawnSlash() {
    const pivot = new THREE.Group();
    const ry = playerObj.root.rotation.y;
    pivot.position.set(playerObj.root.position.x, playerObj.root.position.y + 0.95, playerObj.root.position.z);
    pivot.rotation.y = ry;
    const inner = new THREE.Group();
    inner.rotation.y = -Math.PI / 2;
    const geo = new THREE.RingGeometry(0.75, 1.65, 22, 1, -0.95, 1.9);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    inner.add(mesh);
    pivot.add(inner);
    scene.add(pivot);
    slashes.push({ pivot: pivot, mesh: mesh, mat: mat, life: ATTACK_ANIM, max: ATTACK_ANIM, baseYaw: ry });
  }

  // =========================================================
  // 16. 🐑 Sheep Character Builder (v4)
  // =========================================================
  function buildCharacter(cfg) {
    cfg = cfg || {};
    const root = new THREE.Group();
    const bg = new THREE.Group();
    root.add(bg);

    const woolIdx = WOOL_COLORS[cfg.woolIdx] ? cfg.woolIdx : 0;
    const toneIdx = FACE_TONES[cfg.faceToneIdx] ? cfg.faceToneIdx : 0;
    const accIdx = ACCENTS[cfg.accentIdx] ? cfg.accentIdx : 0;
    const woolHex = WOOL_COLORS[woolIdx].hex;
    const toneHex = FACE_TONES[toneIdx].hex;
    const accHex = ACCENTS[accIdx].hex;

    const woolMat = new THREE.MeshStandardMaterial({ color: woolHex, roughness: 0.96, flatShading: true });
    const faceMat = new THREE.MeshStandardMaterial({ color: toneHex, roughness: 0.78 });
    const accMat = new THREE.MeshStandardMaterial({ color: accHex, roughness: 0.72 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x26232b, roughness: 0.55 });
    const hoofMat = new THREE.MeshStandardMaterial({ color: 0x4a3b35, roughness: 0.85 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xffa3b5, roughness: 0.8 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.3, metalness: 0.55 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });

    // ---- Legs (4) ----
    const legs = [];
    [[-0.26, 0.3], [0.26, 0.3], [-0.26, -0.32], [0.26, -0.32]].forEach(function (d) {
      const legG = new THREE.Group();
      legG.position.set(d[0], 0.42, d[1]);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.42, 8), hoofMat);
      l.position.y = -0.21; l.castShadow = true;
      legG.add(l);
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.1, 8), darkMat);
      hoof.position.y = -0.37;
      legG.add(hoof);
      const cuff = new THREE.Mesh(new THREE.SphereGeometry(0.125, 7, 6), woolMat);
      cuff.position.y = -0.02;
      legG.add(cuff);
      root.add(legG);
      legs.push(legG);
    });

    // ---- Fluffy wool body ----
    const bodyG = new THREE.Group();
    bodyG.position.y = 0.86;
    bg.add(bodyG);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), woolMat);
    core.scale.set(1.0, 0.86, 1.12); core.castShadow = true; bodyG.add(core);
    const puffDefs = [
      [0.0, 0.42, 0.08, 0.34], [0.0, 0.36, -0.42, 0.32], [0.36, 0.2, -0.34, 0.3], [-0.36, 0.2, -0.34, 0.3],
      [0.42, 0.1, 0.28, 0.3], [-0.42, 0.1, 0.28, 0.3], [0.2, 0.3, 0.5, 0.28], [-0.2, 0.3, 0.5, 0.28],
      [0.0, -0.32, 0.32, 0.28], [0.0, -0.28, -0.36, 0.28], [0.4, -0.18, 0.05, 0.28], [-0.4, -0.18, 0.05, 0.28]
    ];
    puffDefs.forEach(function (p) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(p[3], 7, 6), woolMat);
      m.position.set(p[0], p[1], p[2]);
      m.castShadow = true;
      bodyG.add(m);
    });
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 6), woolMat);
    tail.position.set(0, 0.14, -0.76);
    bodyG.add(tail);

    // ---- Head ----
    const headG = new THREE.Group();
    headG.position.set(0, 1.2, 0.5);
    bg.add(headG);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 12), faceMat);
    head.scale.set(0.98, 0.92, 0.96);
    head.castShadow = true;
    headG.add(head);
    [[0, 0.29, -0.06, 0.25], [0.19, 0.25, 0.0, 0.18], [-0.19, 0.25, 0.0, 0.18], [0, 0.24, 0.13, 0.17]].forEach(function (t) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(t[3], 7, 6), woolMat);
      m.position.set(t[0], t[1], t[2]);
      headG.add(m);
    });
    [-1, 1].forEach(function (s) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), faceMat);
      ear.position.set(s * 0.4, 0.1, -0.03);
      ear.scale.set(1.5, 0.5, 0.8);
      ear.rotation.z = -s * 0.5;
      headG.add(ear);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), pinkMat);
      inner.position.set(s * 0.42, 0.08, 0.02);
      inner.scale.set(1.3, 0.3, 0.6);
      inner.rotation.z = -s * 0.5;
      headG.add(inner);
    });
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfbe3d3, roughness: 0.8 }));
    muzzle.position.set(0, -0.1, 0.28); muzzle.scale.set(1.05, 0.72, 0.62);
    headG.add(muzzle);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), pinkMat);
    nose.position.set(0, -0.055, 0.385); nose.scale.set(1.3, 0.8, 0.6);
    headG.add(nose);

    // ---- Expression ----
    const faceId = FACES.some(function (f) { return f.id === cfg.face; }) ? cfg.face : "smile";
    const eyeGeo = new THREE.SphereGeometry(0.062, 8, 8);
    const eL = new THREE.Mesh(eyeGeo, darkMat); eL.position.set(-0.15, 0.04, 0.315);
    const eR = new THREE.Mesh(eyeGeo, darkMat); eR.position.set(0.15, 0.04, 0.315);
    if (faceId === "wink") { eR.scale.set(1.25, 0.24, 0.8); }
    else if (faceId === "sleepy") { eL.scale.set(1.2, 0.42, 0.8); eR.scale.set(1.2, 0.42, 0.8); }
    else if (faceId === "wow") { eL.scale.set(1.25, 1.25, 1); eR.scale.set(1.25, 1.25, 1); }
    else if (faceId === "smile") { eL.scale.set(1.05, 0.85, 1); eR.scale.set(1.05, 0.85, 1); }
    headG.add(eL, eR);
    [-1, 1].forEach(function (s) {
      if ((faceId === "wink" && s === 1) || faceId === "sleepy") return;
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.02, 5, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      shine.position.set(s * 0.15 + 0.02, 0.065, 0.365);
      headG.add(shine);
    });
    [-1, 1].forEach(function (s) {
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 5), pinkMat);
      ch.position.set(s * 0.25, -0.06, 0.24); ch.scale.set(1.3, 0.62, 0.4);
      headG.add(ch);
    });
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0x3a2c2c, roughness: 0.8 });
    if (faceId === "smile" || faceId === "wink") {
      const smile = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 5, 12, Math.PI), mouthMat);
      smile.position.set(0, -0.14, 0.345); smile.rotation.z = Math.PI;
      headG.add(smile);
    } else if (faceId === "wow") {
      const om = new THREE.Mesh(new THREE.SphereGeometry(0.05, 7, 6), mouthMat);
      om.position.set(0, -0.15, 0.34); om.scale.set(1, 1.25, 0.5);
      headG.add(om);
    } else {
      const flat = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.018, 0.02), mouthMat);
      flat.position.set(0, -0.15, 0.35);
      headG.add(flat);
    }

    // ---- Glasses ----
    const gId = GLASSES.some(function (g) { return g.id === cfg.glasses; }) ? cfg.glasses : "none";
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.35, metalness: 0.35 });
    if (gId === "round") {
      [-1, 1].forEach(function (s) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.02, 6, 16), frameMat);
        ring.position.set(s * 0.15, 0.04, 0.35);
        headG.add(ring);
      });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.02), frameMat);
      bridge.position.set(0, 0.04, 0.35); headG.add(bridge);
      [-1, 1].forEach(function (s) {
        const temple = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.34), frameMat);
        temple.position.set(s * 0.30, 0.07, 0.19); headG.add(temple);
      });
    } else if (gId === "brow") {
      const lensMat = new THREE.MeshStandardMaterial({ color: 0x4a3428, transparent: true, opacity: 0.5, roughness: 0.3 });
      [-1, 1].forEach(function (s) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.225, 0.165, 0.028), lensMat);
        lens.position.set(s * 0.15, 0.035, 0.345); headG.add(lens);
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.04, 0.045), frameMat);
        top.position.set(s * 0.15, 0.12, 0.35); headG.add(top);
        const outer = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.04), frameMat);
        outer.position.set(s * 0.27, 0.035, 0.348); headG.add(outer);
      });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.04), frameMat);
      bridge.position.set(0, 0.075, 0.35); headG.add(bridge);
    } else if (gId === "sun") {
      [-1, 1].forEach(function (s) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.16, 0.035), darkMat);
        lens.position.set(s * 0.155, 0.04, 0.345); headG.add(lens);
      });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.03, 0.04), darkMat);
      bar.position.set(0, 0.11, 0.35); headG.add(bar);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.04), darkMat);
      bridge.position.set(0, 0.07, 0.35); headG.add(bridge);
    } else if (gId === "heart") {
      const heartMat = new THREE.MeshStandardMaterial({ color: 0xff4d6d, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 });
      [-1, 1].forEach(function (s) {
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), heartMat);
        lens.position.set(s * 0.155, 0.03, 0.335); lens.scale.set(1.0, 0.92, 0.32); headG.add(lens);
        [-0.05, 0.05].forEach(function (ox) {
          const bump = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), heartMat);
          bump.position.set(s * 0.155 + ox, 0.095, 0.335); bump.scale.set(1, 1, 0.32); headG.add(bump);
        });
      });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 0.03), heartMat);
      bridge.position.set(0, 0.08, 0.35); headG.add(bridge);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.03), new THREE.MeshStandardMaterial({ color: 0x8a1f35 }));
      bar.position.set(0, 0.145, 0.345); headG.add(bar);
    }

    // ---- Horns / Hats ----
    const hh = HORN_HATS.some(function (h) { return h.id === cfg.hornHat; }) ? cfg.hornHat : "none";
    if (hh === "baby_horn") {
      const hornMat = new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.6 });
      [-1, 1].forEach(function (s) {
        const h = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 6), hornMat);
        h.position.set(s * 0.2, 0.43, 0.02); h.rotation.z = -s * 0.28;
        headG.add(h);
      });
    } else if (hh === "gold_horn") {
      [-1, 1].forEach(function (s) {
        const h = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.052, 7, 12, Math.PI * 0.9), goldMat);
        h.position.set(s * 0.31, 0.27, 0.02);
        h.rotation.y = Math.PI / 2 * s;
        h.rotation.z = 0.3 * s;
        headG.add(h);
      });
    } else if (hh === "beanie") {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56), accMat);
      dome.position.set(0, 0.14, -0.02); dome.scale.set(1, 0.95, 0.98);
      headG.add(dome);
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.385, 0.065, 6, 16), whiteMat);
      brim.position.set(0, 0.15, -0.02); brim.rotation.x = Math.PI / 2; brim.scale.set(1, 0.98, 1);
      headG.add(brim);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 7), whiteMat);
      pom.position.set(0, 0.59, -0.02);
      headG.add(pom);
    } else if (hh === "camp_hat") {
      const hatMat = new THREE.MeshStandardMaterial({ color: 0xcaa472, roughness: 0.85 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.68, 0.06, 16), hatMat);
      brim.position.set(0, 0.34, -0.01); headG.add(brim);
      const cr = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.4, 0.28, 12), hatMat);
      cr.position.set(0, 0.5, -0.01); headG.add(cr);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.395, 0.41, 0.075, 12), accMat);
      band.position.set(0, 0.395, -0.01); headG.add(band);
    } else if (hh === "crown") {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 0.16, 10), goldMat);
      base.position.set(0, 0.43, -0.01); headG.add(base);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.17, 4), goldMat);
        spike.position.set(Math.cos(a) * 0.27, 0.59, Math.sin(a) * 0.27 - 0.01);
        headG.add(spike);
      }
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), new THREE.MeshStandardMaterial({ color: 0xff4d6d, roughness: 0.3 }));
      gem.position.set(0, 0.44, 0.305); headG.add(gem);
    } else if (hh === "ribbon") {
      [-1, 1].forEach(function (s) {
        const loop = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.3, 4), accMat);
        loop.rotation.z = s * Math.PI / 2;
        loop.position.set(s * 0.19, 0.44, 0.02);
        headG.add(loop);
      });
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 6), accMat);
      knot.position.set(0, 0.44, 0.04); headG.add(knot);
    } else if (hh === "flower_hat") {
      const cols = [0xff7aa2, 0xffffff, 0xffd166, 0xb18cff, 0xff9c54, 0x7fd1f0];
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const fx = Math.cos(a) * 0.3, fz = Math.sin(a) * 0.28 - 0.02, fy = 0.36 + Math.sin(a * 2) * 0.02;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 6), new THREE.MeshStandardMaterial({ color: cols[k % cols.length], roughness: 0.7 }));
        petal.position.set(fx, fy, fz); petal.scale.set(1, 0.75, 1); headG.add(petal);
        const cen = new THREE.Mesh(new THREE.SphereGeometry(0.045, 5, 5), new THREE.MeshStandardMaterial({ color: 0xffd166 }));
        cen.position.set(fx, fy + 0.05, fz); headG.add(cen);
      }
    }

    // ---- Neck accessory ----
    const neckG = new THREE.Group();
    neckG.position.set(0, 1.04, 0.28);
    bg.add(neckG);
    const nk = NECKS.some(function (n) { return n.id === cfg.neck; }) ? cfg.neck : "none";
    if (nk === "bell") {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.05, 6, 16), new THREE.MeshStandardMaterial({ color: 0xd94b4b, roughness: 0.8 }));
      collar.rotation.x = Math.PI / 2; collar.position.set(0, 0.02, -0.06); collar.scale.set(1, 1, 0.8);
      neckG.add(collar);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.105, 9, 8), goldMat);
      bell.position.set(0, -0.14, 0.24); neckG.add(bell);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.02), darkMat);
      slit.position.set(0, -0.16, 0.33); neckG.add(slit);
    } else if (nk === "scarf_red" || nk === "scarf_mint") {
      const scMat = new THREE.MeshStandardMaterial({ color: nk === "scarf_red" ? 0xe8484f : 0x6fe0b8, roughness: 0.85 });
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.095, 7, 16), scMat);
      wrap.rotation.x = Math.PI / 2; wrap.position.set(0, 0.03, -0.06); wrap.scale.set(1, 1, 0.85);
      neckG.add(wrap);
      const tailSc = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.36, 0.07), scMat);
      tailSc.position.set(0.17, -0.19, 0.2); tailSc.rotation.z = 0.14; tailSc.rotation.x = -0.22;
      neckG.add(tailSc);
    } else if (nk === "necktie") {
      [-1, 1].forEach(function (s) {
        const loop = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 4), accMat);
        loop.rotation.z = s * Math.PI / 2; loop.position.set(s * 0.13, -0.02, 0.26);
        neckG.add(loop);
      });
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), accMat);
      knot.position.set(0, -0.02, 0.3); neckG.add(knot);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.04), accMat);
      tie.position.set(0, -0.2, 0.23); tie.rotation.x = -0.2; neckG.add(tie);
    } else if (nk === "bandana") {
      const bMat = new THREE.MeshStandardMaterial({ color: 0xe85d5d, roughness: 0.85 });
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.17, 10), bMat);
      wrap.position.set(0, -0.02, -0.04); wrap.rotation.x = 0.35; neckG.add(wrap);
      const flap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.26, 3), bMat);
      flap.position.set(0, -0.16, 0.28); flap.rotation.x = 2.55; neckG.add(flap);
    } else if (nk === "flower_lei") {
      const cols = [0xff7aa2, 0xffffff, 0xffd166, 0xb18cff, 0xff9c54, 0x7fd1f0, 0xff6b6b];
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 6), new THREE.MeshStandardMaterial({ color: cols[k % cols.length], roughness: 0.7 }));
        f.position.set(Math.cos(a) * 0.34, -0.06 - Math.sin(a) * 0.08, Math.sin(a) * 0.3 - 0.05);
        f.scale.set(1, 0.8, 1);
        neckG.add(f);
      }
    }

    return { root: root, bg: bg, bodyG: bodyG, headG: headG, legs: legs };
  }

  function animateRemote(mesh, rec, dt, elapsed) {
    if (!mesh || !mesh.bg) return;
    const L = mesh.legs || [];
    mesh.bg.position.z = 0;
    mesh.bg.rotation.x = 0;
    mesh.bg.rotation.y = 0;
    mesh.bg.scale.set(1, 1, 1);
    if (rec.moving) {
      if (rec.walkPhase === undefined) rec.walkPhase = 0;
      rec.walkPhase += dt * (rec.sprint ? 16 : 11.2);
      const amp = rec.sprint ? 0.85 : 0.58;
      const sw = Math.sin(rec.walkPhase) * amp;
      if (L.length >= 4) { L[0].rotation.x = sw; L[3].rotation.x = sw; L[1].rotation.x = -sw; L[2].rotation.x = -sw; }
      mesh.bg.position.y = Math.abs(Math.sin(rec.walkPhase)) * (rec.sprint ? 0.11 : 0.07);
      mesh.headG.rotation.z = 0;
    } else {
      L.forEach(function (lg) { lg.rotation.x *= 0.85; });
      mesh.bg.position.y = Math.sin(elapsed * 2.4 + (rec.tx || 0)) * 0.025;
      mesh.headG.rotation.z *= 0.85;
    }
    if (!rec.grounded) {
      if (L.length >= 4) { L[0].rotation.x = -0.5; L[1].rotation.x = -0.5; L[2].rotation.x = 0.55; L[3].rotation.x = 0.55; }
    }
    if (rec.waving) {
      mesh.headG.rotation.z = Math.sin(elapsed * 15) * 0.22;
      if (L.length >= 4) L[1].rotation.x = -1.25 + Math.sin(elapsed * 18) * 0.3;
    }
    if (rec.attacking) {
      mesh.bg.rotation.y = (elapsed * 22) % (Math.PI * 2);
    }
  }

  // =========================================================
  // 17. Labels (DOM) · Player · NPCs · Spot labels
  // =========================================================
  function mkLabel(text, cls) {
    const anchor = document.createElement("div");
    anchor.className = "tag-anchor";
    const bubble = document.createElement("div");
    bubble.className = "speech-bubble";
    bubble.style.display = "none";
    const name = document.createElement("div");
    name.className = "name-tag " + (cls || "");
    name.textContent = text;
    anchor.appendChild(bubble); anchor.appendChild(name);
    labelsLayer.appendChild(anchor);
    return { anchor: anchor, bubble: bubble, name: name };
  }

  let playerObj = buildCharacter(profile);
  playerObj.root.position.set(0, 0, 7.2);
  playerObj.root.rotation.y = Math.PI;
  scene.add(playerObj.root);
  const playerLbl = mkLabel(profile.name || "나", "me");

  function syncOwnBubble() {
    if (chatText) {
      playerLbl.bubble.textContent = chatText;
      playerLbl.bubble.style.display = "block";
    } else {
      playerLbl.bubble.style.display = "none";
    }
  }

  function refreshPlayerModel() {
    const px = playerObj.root.position.x, py = playerObj.root.position.y, pz = playerObj.root.position.z, ry = playerObj.root.rotation.y;
    scene.remove(playerObj.root);
    playerObj = buildCharacter(profile);
    playerObj.root.position.set(px, py, pz);
    playerObj.root.rotation.y = ry;
    scene.add(playerObj.root);
    playerLbl.name.textContent = profile.name || "나";
    syncOwnBubble();
    syncMyTentOwner();
  }

  // Example friends (local mode NPC sheep, each a different sheep combo!)
  const npcDefs = [
    { name: "친구 2 (zzZ)", profile: { woolIdx: 1, faceToneIdx: 1, hornHat: "beanie", glasses: "round", neck: "scarf_red", face: "smile", accentIdx: 0 }, x: yards[0].cx + 0.4, z: yards[0].cz + 0.4, rotY: yards[0].rotY, zzz: true },
    { name: "친구 3", profile: { woolIdx: 3, faceToneIdx: 2, hornHat: "gold_horn", glasses: "brow", neck: "necktie", face: "wink", accentIdx: 3 }, x: 3.6, z: 2.6, rotY: -2.3, zzz: false },
    { name: "친구 4 (zzZ)", profile: { woolIdx: 5, faceToneIdx: 0, hornHat: "ribbon", glasses: "heart", neck: "bell", face: "sleepy", accentIdx: 5 }, x: yards[3].cx - 0.3, z: yards[3].cz + 0.5, rotY: yards[3].rotY, zzz: true },
    { name: "친구 5", profile: { woolIdx: 7, faceToneIdx: 3, hornHat: "crown", glasses: "sun", neck: "flower_lei", face: "wow", accentIdx: 4 }, x: -3.8, z: -2.4, rotY: 0.9, zzz: false }
  ];
  const npcObjs = npcDefs.map(function (d) {
    const m = buildCharacter(d.profile);
    m.root.position.set(d.x, 0, d.z); m.root.rotation.y = d.rotY;
    scene.add(m.root);
    const col = { x: d.x, z: d.z, r: 0.6 };
    colliders.push(col);
    return { d: d, m: m, lbl: mkLabel(d.name, d.zzz ? "zzz" : ""), col: col };
  });

  const spotLabels = [
    { x: chopSpot.x, y: 2.0, z: chopSpot.z, lbl: mkLabel("🪓 장작 패기", "spot") },
    { x: dockPos.x, y: 1.9, z: dockPos.z, lbl: mkLabel("🎣 연못 낚시", "spot") },
    { x: boardSpot.x, y: 2.75, z: boardSpot.z, lbl: mkLabel("📋 게시판", "spot") },
    { x: shopSpot.x, y: 3.15, z: shopSpot.z, lbl: mkLabel("🛒 소품 상점", "spot") },
    { x: 0, y: 2.75, z: PITCH_Z, lbl: mkLabel("⚽ 미니 축구", "spot") },
    { x: -25.6, y: 3.35, z: archSpot.z, lbl: mkLabel("🎯 양궁장", "spot") },
    { x: trainCenter.x, y: 3.1, z: trainCenter.z, lbl: mkLabel("🥊 훈련장", "spot") }
  ];

  // =========================================================
  // 18. Controls & Player Actions
  // =========================================================
  let entered = false;
  let camYaw = 0, camPitch = 0.46, camDist = 17.0, previewAngle = 0;
  let pVy = 0, grounded = true, walkPhase = 0, waveTimer = 0, fireBoost = 0;
  let jumpsUsed = 0, flipTimer = 0, squashTimer = 0;
  let isMoving = false, isSprinting = false;
  let attackCooldown = 0, attackTimer = 0;
  const ATTACK_ANIM = 0.26;
  const ATTACK_COOLDOWN = 0.36;
  const FLIP_TIME = 0.48;
  let comboCount = 0, comboTimer = 0, lastHitAt = 0;

  const keys = {};
  window.addEventListener("keydown", function (e) {
    if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA")) return;
    const archModal = document.getElementById("archery-modal");
    if (archModal && !archModal.classList.contains("hidden")) {
      if (e.code === "Space") { e.preventDefault(); shootArchery(); }
      return;
    }
    keys[e.code] = true;
    if (e.code === "Space" && entered) { e.preventDefault(); doJump(); }
    if ((e.code === "KeyE" || e.code === "KeyJ") && entered) { e.preventDefault(); doAttack(); }
    if (e.code === "KeyF" && entered) doAddLog();
  });
  window.addEventListener("keyup", function (e) { keys[e.code] = false; });

  // Pinch zoom + drag orbit via active pointers Map
  const pointers = new Map();
  let lastPinchDist = null;
  renderer.domElement.addEventListener("pointerdown", function (e) {
    if (!entered) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });
  renderer.domElement.addEventListener("pointermove", function (e) {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist !== null) {
        const diff = lastPinchDist - dist;
        camDist = clamp(camDist + diff * 0.06, CAM_MIN, CAM_MAX);
      }
      lastPinchDist = dist;
    } else if (pointers.size === 1) {
      camYaw -= dx * 0.007;
      camPitch = Math.max(0.18, Math.min(1.22, camPitch + dy * 0.005));
    }
  });
  function dropPtr(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = null;
  }
  renderer.domElement.addEventListener("pointerup", dropPtr);
  renderer.domElement.addEventListener("pointercancel", dropPtr);
  renderer.domElement.addEventListener("wheel", function (e) {
    camDist = clamp(camDist + e.deltaY * 0.012, CAM_MIN, CAM_MAX);
  }, { passive: true });

  document.getElementById("zoom-out-btn").addEventListener("click", function () {
    camDist = Math.min(CAM_MAX, camDist + 4.5);
  });
  document.getElementById("zoom-in-btn").addEventListener("click", function () {
    camDist = Math.max(CAM_MIN, camDist - 4.5);
  });

  // Virtual Joystick
  const joyZone = document.getElementById("joystick-zone");
  const joyKnob = document.getElementById("joystick-knob");
  let joyActive = false, joyId = null, joyX = 0, joyY = 0;
  function updateJoy(cx0, cy0) {
    const r = joyZone.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const maxR = r.width * 0.36;
    let dx = cx0 - cx, dy = cy0 - cy;
    const len = Math.hypot(dx, dy);
    if (len > maxR) { dx = (dx / len) * maxR; dy = (dy / len) * maxR; }
    joyKnob.style.transform = "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";
    joyX = dx / maxR; joyY = dy / maxR;
  }
  joyZone.addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    joyActive = true; joyId = e.pointerId;
    if (joyZone.setPointerCapture) joyZone.setPointerCapture(e.pointerId);
    updateJoy(e.clientX, e.clientY);
  });
  joyZone.addEventListener("pointermove", function (e) {
    if (!joyActive || e.pointerId !== joyId) return;
    updateJoy(e.clientX, e.clientY);
  });
  function endJoy(e) {
    if (e.pointerId !== joyId) return;
    joyActive = false; joyId = null; joyX = 0; joyY = 0;
    joyKnob.style.transform = "translate(-50%, -50%)";
  }
  joyZone.addEventListener("pointerup", endJoy);
  joyZone.addEventListener("pointercancel", endJoy);

  // ---- Actions ----
  function doJump() {
    if (!entered) return;
    const p = playerObj.root.position;
    if (grounded) {
      pVy = 6.6; grounded = false; jumpsUsed = 1; squashTimer = 0.16;
      spawnRing(p.x, 0.08, p.z, 0xffffff, 0.4, 1.5, 0.35, 0.06);
    } else if (jumpsUsed < 2) {
      jumpsUsed = 2; pVy = 6.5; flipTimer = FLIP_TIME;
      spawnRing(p.x, p.y + 0.06, p.z, 0xa5f3fc, 0.5, 2.4, 0.5, 0.09);
      spawnRing(p.x, p.y + 0.06, p.z, 0xffffff, 0.3, 1.5, 0.38, 0.07);
      spawnBurst(p.x, p.y + 0.4, p.z, [0xffffff, 0xe0f2fe, 0xbae6fd, 0xfff3d4], 14, 0.12);
      spawnPopup(p.x, p.y + 1.7, p.z, "2단 점프!", "combo");
      showToast("🐑 2단 점프! 퐁당~");
    }
  }
  function doAddLog() {
    if (progress.logs <= 0) {
      showToast("장작이 없어요! 장작 패기 미니게임에서 캐 와요 🪓");
      return;
    }
    progress.logs -= 1;
    progress.fireLevelLogs += 1;
    progress.xp += 8;
    fireBoost = 1.6;
    saveAll();
    updateHUD();
    showToast("장작을 넣었어요! 불이 더 커졌어요 🔥 (+8 XP)");
  }
  function setSpeech(t) {
    const msg = String(t || "").trim().slice(0, 36);
    if (!msg) return;
    chatText = msg;
    playerLbl.bubble.textContent = chatText;
    playerLbl.bubble.style.display = "block";
    pushLastChat("me", profile.name || "나", chatText, true);
    saveJSON("camp_v4_lastchat", { text: chatText });
  }
  function updateComboHud() {
    if (!hudComboEl) return;
    if (comboCount >= 2) {
      hudComboEl.textContent = "⚔️ x" + comboCount;
      hudComboEl.classList.remove("hidden");
    } else {
      hudComboEl.classList.add("hidden");
    }
  }
  function hitTrainingTarget(t) {
    const now = performance.now();
    if (comboTimer > 0 && comboCount > 0) comboCount += 1; else comboCount = 1;
    lastHitAt = now; comboTimer = 1.6;
    t.wobble = 1.0;
    const dmg = 8 + comboCount * 2 + Math.floor(Math.random() * 5);
    const cy = t.kind === "sandbag" ? 1.9 : 1.7;
    spawnBurst(t.x, cy, t.z, [0xffd166, 0xffe9a8, 0xb08968, 0xffffff], 10, 0.11);
    spawnPopup(t.x, cy + 0.3, t.z, "-" + dmg, comboCount >= 5 ? "gold" : "");
    if (comboCount >= 3) spawnPopup(t.x, cy + 0.95, t.z, "x" + comboCount + " COMBO!", "combo");
    const coins = 1 + Math.floor(comboCount / 4);
    const xp = 3 + Math.min(12, Math.floor(comboCount / 2));
    progress.coins += coins;
    progress.xp += xp;
    progress.trainingHits = (progress.trainingHits || 0) + 1;
    if (comboCount > (progress.comboBest || 0)) progress.comboBest = comboCount;
    if (comboCount === 5 || comboCount === 10 || comboCount === 20 || comboCount === 35) {
      const bonus = comboCount === 5 ? 10 : comboCount === 10 ? 25 : comboCount === 20 ? 60 : 120;
      progress.coins += bonus;
      progress.xp += bonus;
      spawnFirework(t.x, cy + 0.6, t.z);
      showToast("🔥 " + comboCount + "콤보 달성! 보너스 🪙 +" + bonus);
    }
    saveAll();
    updateHUD();
    updateComboHud();
  }
  function doAttack() {
    if (!entered || attackCooldown > 0) return;
    attackCooldown = ATTACK_COOLDOWN;
    attackTimer = ATTACK_ANIM;
    spawnSlash();
    const ry = playerObj.root.rotation.y;
    const fx = Math.sin(ry), fz = Math.cos(ry);
    const pxp = playerObj.root.position.x, pzp = playerObj.root.position.z;
    trainTargets.forEach(function (t) {
      const dx = t.x - pxp, dz = t.z - pzp;
      const d = Math.hypot(dx, dz);
      if (d < 3.0) {
        const dot = d > 0.001 ? (dx * fx + dz * fz) / d : 1;
        if (dot > 0.05 || d < 1.5) hitTrainingTarget(t);
      }
    });
    // 축구공도 공격으로 강하게 차기
    const bdx = ball.position.x - pxp, bdz = ball.position.z - pzp;
    const bd = Math.hypot(bdx, bdz);
    if (bd < 2.7) {
      const dot = bd > 0.001 ? (bdx * fx + bdz * fz) / bd : 1;
      if (dot > 0.1 || bd < 1.5) {
        ballState.vx = fx * 11 + bdx * 1.5;
        ballState.vz = fz * 11 + bdz * 1.5;
        ballState.vy = 3.8;
        spawnBurst(ball.position.x, ball.position.y + 0.3, ball.position.z, [0xffffff, 0xffe066], 6, 0.08);
      }
    }
  }

  document.getElementById("jump-btn").addEventListener("pointerdown", function (e) { e.preventDefault(); doJump(); });
  document.getElementById("attack-btn").addEventListener("pointerdown", function (e) { e.preventDefault(); doAttack(); });
  document.getElementById("log-btn").addEventListener("click", doAddLog);
  document.getElementById("wave-btn").addEventListener("click", function () {
    waveTimer = 1.5;
    const g = ["안녕! 🐑👋", "장작 패기 한 판?", "낚시 대어 잡자!", "양궁 한 발 쏠 사람! 🎯", "내 텐트 구경 와~", "축구 골 넣을 사람! ⚽"];
    setSpeech(g[Math.floor(Math.random() * g.length)]);
  });
  chatForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!chatInput.value.trim()) return;
    setSpeech(chatInput.value);
    chatInput.value = "";
    chatInput.blur();
  });
  document.getElementById("time-btn").addEventListener("click", function () {
    timeIdx = (timeIdx + 1) % TIMES.length;
    const t = TIMES[timeIdx];
    document.getElementById("time-btn").textContent = t.icon;
    scene.background.setHex(t.sky);
    scene.fog.color.setHex(t.fog);
    scene.fog.far = t.fogFar;
    hemiLight.intensity = t.amb; hemiLight.color.setHex(t.ambColor);
    sunLight.intensity = t.sun; sunLight.color.setHex(t.sunColor);
    starMat.opacity = t.star;
  });
  document.getElementById("enter-btn").addEventListener("click", function () {
    profile.name = nickInput.value.trim().slice(0, 10) || "캠퍼";
    checkDailyStreak();
    saveAll();
    refreshPlayerModel();
    updateHUD();
    updateOwnChatName();
    if (chatText) pushLastChat("me", profile.name || "나", chatText, true);
    entered = true;
    entryOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    showToast(profile.name + "님 환영해요! 연속 " + progress.streak + "일 출석 ✨");
  });
  document.getElementById("profile-btn").addEventListener("click", function () {
    entered = false;
    renderCustomizerUI();
    hud.classList.add("hidden");
    entryOverlay.classList.remove("hidden");
  });

  // Contextual interaction near spots
  let activeContextAction = null;
  contextBtn.addEventListener("click", function () {
    if (activeContextAction) activeContextAction();
  });

  // Projection helper
  const projV = new THREE.Vector3();
  function placeLabel(x, y, z, lbl) {
    projV.set(x, y, z); projV.project(camera);
    if (projV.z > 1 || projV.z < -1) { lbl.anchor.style.opacity = "0"; return; }
    lbl.anchor.style.opacity = "1";
    lbl.anchor.style.transform = "translate(" + ((projV.x * 0.5 + 0.5) * window.innerWidth).toFixed(1) + "px, " + ((-projV.y * 0.5 + 0.5) * window.innerHeight).toFixed(1) + "px) translate(-50%, -100%)";
  }

  window.addEventListener("resize", function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function resetBallToCenter(isGoal) {
    ball.position.set(0, isGoal ? 1.2 : 0.6, PITCH_Z);
    ballState.vx = 0; ballState.vz = 0; ballState.vy = isGoal ? 2.0 : 0;
    ballResetCooldown = 0.6;
    if (!isGoal) {
      spawnRing(0, 0.08, PITCH_Z, 0xffe066, 0.6, 3.6, 0.75, 0.1);
      spawnRing(0, 0.08, PITCH_Z, 0xffffff, 0.5, 2.1, 0.5, 0.07);
      spawnBurst(0, 0.7, PITCH_Z, [0xffe066, 0xffffff, 0x5ab2ff], 14, 0.1);
      spawnPopup(0, 1.9, PITCH_Z, "센터로 복귀!", "gold");
      showToast("⚽ 축구공이 축구장 밖으로 나가서 센터로 자동 복귀!");
    } else {
      spawnRing(0, 0.08, PITCH_Z, 0x86efac, 0.6, 3.0, 0.6, 0.09);
    }
  }

  // =========================================================
  // 19. Main Loop
  // =========================================================
  let lastT = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;
    const elapsed = now * 0.001;

    // Campfire flicker
    if (fireBoost > 0) fireBoost = Math.max(0, fireBoost - dt * 1.1);
    const bs = 1 + Math.min(0.5, progress.fireLevelLogs * 0.015) + fireBoost * 0.45;
    flames.forEach(function (f) {
      const s = 0.88 + Math.sin(elapsed * f.sp + f.ph) * 0.14;
      f.mesh.scale.set(bs, bs * s, bs);
      f.mesh.position.y = 0.32 + f.h * bs * s * 0.48;
    });
    fireLight.intensity = (2.3 + Math.sin(elapsed * 9) * 0.32) * (1 + fireBoost * 0.55) * TIMES[timeIdx].lamp + 0.4;

    // Timers
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0 && comboCount > 0) { comboCount = 0; updateComboHud(); }
    }
    if (attackCooldown > 0) attackCooldown = Math.max(0, attackCooldown - dt);

    // ---- Movement ----
    let ix = joyX, iy = joyY;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;
    const mag = Math.hypot(ix, iy);
    if (mag > 1) { ix /= mag; iy /= mag; }

    const sprintKey = !!(keys["ShiftLeft"] || keys["ShiftRight"]);
    isMoving = false; isSprinting = false;
    if (entered && mag > 0.08) {
      isMoving = true;
      isSprinting = sprintKey || mag > 0.985;
      const sp = isSprinting ? 8.2 : 5.8;
      const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
      const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
      const mx = (rx * ix - fx * iy) * sp;
      const mz = (rz * ix - fz * iy) * sp;
      playerObj.root.position.x += mx * dt;
      playerObj.root.position.z += mz * dt;
      const targetRot = Math.atan2(mx, mz);
      let diff = targetRot - playerObj.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerObj.root.rotation.y += diff * Math.min(1, dt * 12);
      walkPhase += dt * (isSprinting ? 16 : 11.2) * Math.max(0.55, mag);
    }

    // ---- Sheep animation (walk / run / jump / double jump / wave / attack) ----
    const L = playerObj.legs;
    const bob = grounded ? (isMoving ? Math.abs(Math.sin(walkPhase)) * (isSprinting ? 0.11 : 0.07) : Math.sin(elapsed * 2.4) * 0.025) : 0.02;
    playerObj.bg.position.y = bob;
    playerObj.bg.position.z = 0;
    playerObj.bg.rotation.y = 0;
    playerObj.bg.rotation.x = 0;
    playerObj.bg.scale.set(1, 1, 1);
    if (grounded && isMoving) {
      const amp = isSprinting ? 0.85 : 0.58;
      const sw = Math.sin(walkPhase) * amp;
      L[0].rotation.x = sw; L[3].rotation.x = sw; L[1].rotation.x = -sw; L[2].rotation.x = -sw;
    } else if (!grounded) {
      L[0].rotation.x += (-0.5 - L[0].rotation.x) * 0.25;
      L[1].rotation.x += (-0.5 - L[1].rotation.x) * 0.25;
      L[2].rotation.x += (0.55 - L[2].rotation.x) * 0.25;
      L[3].rotation.x += (0.55 - L[3].rotation.x) * 0.25;
    } else {
      L.forEach(function (lg) { lg.rotation.x *= 0.82; });
    }
    playerObj.headG.rotation.z = 0;
    playerObj.headG.rotation.x = 0;
    if (waveTimer > 0) {
      waveTimer -= dt;
      playerObj.headG.rotation.z = Math.sin(elapsed * 15) * 0.22;
      L[1].rotation.x = -1.25 + Math.sin(elapsed * 18) * 0.3;
    }
    if (squashTimer > 0) {
      squashTimer -= dt;
      const q = Math.max(0, squashTimer / 0.18);
      playerObj.bg.scale.set(1 + 0.14 * q, 1 - 0.2 * q, 1 + 0.14 * q);
    }
    if (attackTimer > 0) {
      attackTimer -= dt;
      const p = 1 - Math.max(0, attackTimer) / ATTACK_ANIM;
      playerObj.bg.rotation.y = p * Math.PI * 2;
      playerObj.bg.position.z = Math.sin(p * Math.PI) * 0.35;
    }
    if (flipTimer > 0) {
      flipTimer -= dt;
      const a = (1 - Math.max(0, flipTimer) / FLIP_TIME) * Math.PI * 2;
      playerObj.bg.rotation.x = a;
      playerObj.bg.position.y = 0.9 - 0.9 * Math.cos(a) + bob;
    }

    // ---- Gravity & landing ----
    if (!grounded || pVy !== 0) {
      playerObj.root.position.y += pVy * dt;
      pVy -= 18.5 * dt;
      if (playerObj.root.position.y <= 0) {
        playerObj.root.position.y = 0; pVy = 0;
        if (!grounded) {
          grounded = true; jumpsUsed = 0; flipTimer = 0; squashTimer = 0.18;
          spawnRing(playerObj.root.position.x, 0.07, playerObj.root.position.z, 0xffffff, 0.35, 1.3, 0.32, 0.05);
        }
      }
    }

    // ---- Collisions ----
    const px = playerObj.root.position.x, pz = playerObj.root.position.z;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.r <= 0) continue;
      const dx = playerObj.root.position.x - c.x;
      const dz = playerObj.root.position.z - c.z;
      const d = Math.hypot(dx, dz);
      if (d < c.r + 0.45 && d > 0.001) {
        playerObj.root.position.x += (dx / d) * (c.r + 0.45 - d);
        playerObj.root.position.z += (dz / d) * (c.r + 0.45 - d);
      }
    }
    const dc = Math.hypot(playerObj.root.position.x, playerObj.root.position.z);
    if (dc > WORLD_RADIUS - 0.7) {
      const s = (WORLD_RADIUS - 0.7) / dc;
      playerObj.root.position.x *= s; playerObj.root.position.z *= s;
    }

    // ---- Context prompt near spots ----
    if (entered) {
      const npx = playerObj.root.position.x, npz = playerObj.root.position.z;
      let ctxText = "", ctxAct = null;
      if (Math.hypot(npx - chopSpot.x, npz - chopSpot.z) < 2.8) {
        ctxText = "🪓 장작 패기 시작";
        ctxAct = function () { openModal("chop-modal"); startChopLoop(); };
      } else if (Math.hypot(npx - dockPos.x, npz - dockPos.z) < 3.0) {
        ctxText = "🎣 연못 낚시하기";
        ctxAct = function () { updateFishUI(); resetFishState(); openModal("fish-modal"); };
      } else if (Math.hypot(npx - boardSpot.x, npz - boardSpot.z) < 2.9) {
        ctxText = "📋 게시판 열기";
        ctxAct = function () { renderNotes(); openModal("board-modal"); };
      } else if (Math.hypot(npx - shopSpot.x, npz - shopSpot.z) < 2.9) {
        ctxText = "🛒 소품 상점 열기";
        ctxAct = function () { renderShop(); openModal("shop-modal"); };
      } else if (Math.hypot(npx - archSpot.x, npz - archSpot.z) < 3.6) {
        ctxText = "🏹 양궁 활 쏘기";
        ctxAct = function () { openModal("archery-modal"); startArcheryRound(); startArcheryLoop(); };
      } else if (Math.hypot(npx - trainCenter.x, npz - trainCenter.z) < 4.2) {
        ctxText = "🥊 허수아비·샌드백 공격!";
        ctxAct = function () { doAttack(); };
      }
      if (ctxAct) {
        if (contextBtn.textContent !== ctxText) contextBtn.textContent = ctxText;
        contextBtn.classList.remove("hidden");
        activeContextAction = ctxAct;
      } else {
        contextBtn.classList.add("hidden");
        activeContextAction = null;
      }
    }

    // ---- Soccer ball physics + goal + out-of-bounds auto center return ----
    if (ballResetCooldown > 0) ballResetCooldown -= dt;
    const bdx = ball.position.x - playerObj.root.position.x;
    const bdz = ball.position.z - playerObj.root.position.z;
    const bdist = Math.hypot(bdx, bdz);
    if (entered && ballResetCooldown <= 0 && bdist < 1.05 && playerObj.root.position.y < 1.2 && bdist > 0.001) {
      const nx = bdx / bdist, nz = bdz / bdist;
      const kickPow = isSprinting ? 9.2 : 7.8;
      ballState.vx = nx * kickPow; ballState.vz = nz * kickPow; ballState.vy = 2.6;
      ball.position.x += nx * 0.16; ball.position.z += nz * 0.16;
    }
    ball.position.x += ballState.vx * dt;
    ball.position.z += ballState.vz * dt;
    ball.position.y += ballState.vy * dt;
    ball.rotation.x += ballState.vz * dt * 1.4;
    ball.rotation.z -= ballState.vx * dt * 1.4;
    ballState.vx *= Math.pow(0.3, dt);
    ballState.vz *= Math.pow(0.3, dt);
    ballState.vy -= 12 * dt;
    if (ball.position.y < 0.44) {
      ball.position.y = 0.44;
      ballState.vy = Math.abs(ballState.vy) > 0.6 ? -ballState.vy * 0.5 : 0;
    }
    // Goal!
    if (Math.abs(ball.position.x) > PITCH_HALF_W - 0.12 && Math.abs(ball.position.x) < PITCH_HALF_W + 1.5 && Math.abs(ball.position.z - PITCH_Z) < 1.5 && ball.position.y < 2.05) {
      progress.goals += 1;
      progress.coins += 15;
      progress.xp += 20;
      saveAll();
      updateHUD();
      spawnFirework(ball.position.x, 2.0, PITCH_Z);
      showToast("⚽ GOAL!! +15 코인 · +20 XP 🎉");
      resetBallToCenter(true);
    } else if (ballResetCooldown <= 0 && (
      Math.abs(ball.position.x) > BALL_BOUND_X ||
      Math.abs(ball.position.z - PITCH_Z) > BALL_BOUND_Z ||
      Math.hypot(ball.position.x, ball.position.z) > WORLD_RADIUS - 1.2
    )) {
      resetBallToCenter(false);
    }

    // ---- Training target wobble ----
    for (let i = 0; i < trainTargets.length; i++) {
      const t = trainTargets[i];
      if (t.wobble > 0) {
        t.wobble = Math.max(0, t.wobble - dt * 2.6);
        const w = t.wobble * Math.sin(elapsed * 26) * 0.28;
        t.group.rotation.x = w;
        t.group.rotation.z = w * 0.35;
      } else if (t.group.rotation.x !== 0 || t.group.rotation.z !== 0) {
        t.group.rotation.x = 0; t.group.rotation.z = 0;
      }
    }

    // ---- Particles / rings / slashes / popups ----
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= p.gravity * dt;
      p.mesh.rotation.x += dt * p.spin;
      p.mesh.rotation.y += dt * p.spin * 0.7;
      p.mesh.scale.setScalar(Math.max(0.01, p.life / p.max));
      if (p.life <= 0) { scene.remove(p.mesh); particles.splice(i, 1); }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt;
      const tr = 1 - Math.max(0, r.life) / r.max;
      const sc = 1 + tr * (r.maxR / r.startR - 1);
      r.mesh.scale.set(sc, sc, 1);
      r.mat.opacity = Math.max(0, (1 - tr) * 0.9);
      if (r.life <= 0) { scene.remove(r.mesh); rings.splice(i, 1); }
    }
    for (let i = slashes.length - 1; i >= 0; i--) {
      const sl = slashes[i];
      sl.life -= dt;
      const tr = 1 - Math.max(0, sl.life) / sl.max;
      sl.pivot.rotation.y = sl.baseYaw + (tr - 0.5) * 1.5;
      sl.mat.opacity = Math.max(0, (1 - tr) * 0.95);
      sl.mesh.scale.setScalar(0.85 + tr * 0.45);
      if (sl.life <= 0) { scene.remove(sl.pivot); slashes.splice(i, 1); }
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      p.life -= dt;
      if (p.life <= 0) {
        if (p.el.parentNode) p.el.parentNode.removeChild(p.el);
        popups.splice(i, 1);
        continue;
      }
      const tr = 1 - p.life / p.max;
      projV.set(p.x, p.y + tr * 1.1, p.z); projV.project(camera);
      if (projV.z > 1 || projV.z < -1) { p.el.style.opacity = "0"; continue; }
      p.el.style.opacity = String(Math.min(1, p.life / 0.3));
      p.el.style.transform = "translate(" + ((projV.x * 0.5 + 0.5) * window.innerWidth).toFixed(1) + "px, " + ((-projV.y * 0.5 + 0.5) * window.innerHeight).toFixed(1) + "px) translate(-50%, -100%)";
    }

    // ---- Tent auras (Lv.6+) ----
    for (let i = 0; i < 5; i++) {
      const tn = yards[i].tent;
      const aura = tn && tn.userData ? tn.userData.aura : null;
      if (!aura) continue;
      aura.ring1.rotation.z += dt * 0.9;
      aura.ring2.rotation.z -= dt * 1.3;
      aura.ring1.material.opacity = 0.6 + 0.28 * Math.sin(elapsed * 3 + i);
      aura.ring2.material.opacity = 0.4 + 0.25 * Math.sin(elapsed * 4.2 + i * 2);
      for (let k = 0; k < aura.stars.length; k++) {
        const st = aura.stars[k];
        const ang = elapsed * 1.1 + (k / aura.stars.length) * Math.PI * 2 + i;
        st.position.set(Math.cos(ang) * aura.radius, 1.9 + 0.55 * Math.sin(elapsed * 2 + k * 1.7), Math.sin(ang) * aura.radius);
        st.rotation.y += dt * 2.2;
        st.rotation.x += dt * 1.4;
      }
      if (aura.ring1.material.color && aura.ring1.material.color.getHex() !== aura.colorHex) {
        aura.ring1.material.color.setHex(aura.colorHex);
        aura.ring2.material.color.setHex(aura.colorHex);
      }
    }

    // ---- Camera ----
    if (!entered) {
      previewAngle += dt * 0.42;
      const px0 = playerObj.root.position.x, pz0 = playerObj.root.position.z;
      const camX = px0 + Math.sin(previewAngle) * 4.4;
      const camZ = pz0 + Math.cos(previewAngle) * 4.4;
      camera.position.set(camX, 2.15, camZ);
      camera.lookAt(px0, 0.1, pz0);
    } else {
      const tx = playerObj.root.position.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
      const ty = playerObj.root.position.y + 1.5 + Math.sin(camPitch) * camDist;
      const tz = playerObj.root.position.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist;
      camera.position.x += (tx - camera.position.x) * Math.min(1, dt * 8);
      camera.position.y += (ty - camera.position.y) * Math.min(1, dt * 8);
      camera.position.z += (tz - camera.position.z) * Math.min(1, dt * 8);
      camera.lookAt(playerObj.root.position.x, playerObj.root.position.y + 1.3, playerObj.root.position.z);
    }

    renderer.render(scene, camera);

    // Remote players smooth lerp & labels (multiplayer.js hook)
    if (window.__CAMP_TICK__) window.__CAMP_TICK__(dt, elapsed);

    // Floating labels
    if (entered) {
      playerLbl.anchor.style.display = "flex";
      placeLabel(playerObj.root.position.x, playerObj.root.position.y + 2.35, playerObj.root.position.z, playerLbl);
    } else {
      playerLbl.anchor.style.display = "none";
    }
    npcObjs.forEach(function (o) {
      if (o.m.root.visible) placeLabel(o.d.x, 2.3, o.d.z, o.lbl);
      else { o.lbl.anchor.style.opacity = "0"; o.lbl.anchor.style.display = "none"; }
    });
    spotLabels.forEach(function (s) { placeLabel(s.x, s.y, s.z, s.lbl); });
  }

  // =========================================================
  // 20. Bridge for Supabase Multiplayer (multiplayer.js)
  // =========================================================
  window.__CAMP__ = {
    getState: function () {
      return {
        entered: entered,
        x: playerObj.root.position.x,
        y: playerObj.root.position.y,
        z: playerObj.root.position.z,
        rot: playerObj.root.rotation.y,
        moving: isMoving,
        sprint: isSprinting,
        waving: waveTimer > 0,
        attacking: attackTimer > 0,
        chat: chatText,
        profile: Object.assign({}, profile),
        progress: Object.assign({}, progress),
        score: getScore(),
        name: profile.name || "캠퍼",
        tentLv: progress.tentLv,
        yardItems: progress.yardItems.slice()
      };
    },
    scene: scene,
    camera: camera,
    buildCharacter: buildCharacter,
    mkLabel: mkLabel,
    placeLabel: placeLabel,
    showToast: showToast,
    animateRemote: animateRemote,
    setNotes: function (list) { notes = list; renderNotes(); },
    addFireLogs: function (n) { progress.fireLevelLogs = Math.max(progress.fireLevelLogs, n); fireBoost = 1.0; },
    hideExampleNPCs: function () {
      npcObjs.forEach(function (o) {
        o.m.root.visible = false;
        o.lbl.anchor.style.opacity = "0";
        o.lbl.anchor.style.display = "none";
        o.col.r = 0; o.col.x = 9999; o.col.z = 9999;
      });
    },
    setRemoteRankings: function (rows) { window.__REMOTE_RANKINGS__ = rows; },
    pushRemoteChat: function (id, name, text) { pushLastChat("p:" + id, name, text, false); },
    setRemoteTent: function (slot, name, lv, yard, accentIdx) {
      if (slot === 2 || !tentOwner[slot]) return;
      tentOwner[slot].name = String(name || "친구").slice(0, 10);
      tentOwner[slot].lv = Math.max(1, Math.floor(lv || 1));
      tentOwner[slot].accentIdx = (typeof accentIdx === "number" && ACCENTS[accentIdx]) ? accentIdx : 0;
      tentOwner[slot].yard = Array.isArray(yard) ? yard.slice() : [];
      rebuildTent(slot);
    },
    clearRemoteTent: function (slot) {
      if (slot === 2 || !tentOwner[slot]) return;
      const i = slot < 2 ? slot : slot - 1;
      const d = NPC_TENT_DEFAULTS[i];
      tentOwner[slot].name = d.name;
      tentOwner[slot].lv = d.lv;
      tentOwner[slot].accentIdx = d.accentIdx;
      tentOwner[slot].yard = [];
      rebuildTent(slot);
    }
  };

  // ---- Init ----
  renderCustomizerUI();
  updateHUD();
  updateComboHud();
  if (chatText) pushLastChat("me", profile.name || "나", chatText, true);
  syncOwnBubble();
  requestAnimationFrame(animate);
})();
