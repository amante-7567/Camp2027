(function () {
  "use strict";

  // ---- Constants & Customization Palettes ----
  const SKIN_TONES = [
    { name: "밝음", hex: 0xffe6cf, css: "#ffe6cf" },
    { name: "복숭아", hex: 0xfad2b4, css: "#fad2b4" },
    { name: "웜톤", hex: 0xe6b48c, css: "#e6b48c" },
    { name: "탠", hex: 0xc48b63, css: "#c48b63" }
  ];

  const BODY_TYPES = [
    { id: "petite", label: "아담", sx: 0.92, sy: 0.84, torsoW: 0.95, headS: 1.06, legH: 0.78 },
    { id: "normal", label: "보통", sx: 1.0, sy: 1.0, torsoW: 1.0, headS: 1.0, legH: 1.0 },
    { id: "tall", label: "장신", sx: 0.92, sy: 1.18, torsoW: 0.92, headS: 0.96, legH: 1.28 },
    { id: "stocky", label: "듬직", sx: 1.18, sy: 1.0, torsoW: 1.28, headS: 1.02, legH: 0.96 }
  ];

  const GLASSES = [
    { id: "none", label: "없음" },
    { id: "round", label: "둥근" },
    { id: "square", label: "뿔테" },
    { id: "sun", label: "선글" }
  ];

  const BEARDS = [
    { id: "none", label: "없음" },
    { id: "mustache", label: "콧수염" },
    { id: "goatee", label: "턱수염" },
    { id: "full", label: "풀수염" }
  ];

  const HAIR_STYLES = [
    { id: "none", label: "없음" },
    { id: "short", label: "숏컷" },
    { id: "bangs", label: "앞머리" },
    { id: "bob", label: "단발" },
    { id: "curly", label: "곱슬" },
    { id: "pony", label: "포니테일" }
  ];

  const HAIR_COLORS = [
    { name: "블랙", hex: 0x262328, css: "#262328" },
    { name: "브라운", hex: 0x6b452d, css: "#6b452d" },
    { name: "골드", hex: 0xd9a750, css: "#d9a750" },
    { name: "애쉬", hex: 0x7b808c, css: "#7b808c" },
    { name: "핑크", hex: 0xea8ca6, css: "#ea8ca6" },
    { name: "네이비", hex: 0x3b4d7a, css: "#3b4d7a" }
  ];

  const FACE_STYLES = [
    { id: "basic", label: "기본" },
    { id: "smile", label: "웃음" },
    { id: "wink", label: "윙크" },
    { id: "wow", label: "놀람" }
  ];

  const SHIRT_COLORS = [
    { name: "코랄", hex: 0xff6b6b, css: "#ff6b6b" },
    { name: "스카이", hex: 0x5ab2ff, css: "#5ab2ff" },
    { name: "민트", hex: 0x52d1a0, css: "#52d1a0" },
    { name: "버터", hex: 0xffd166, css: "#ffd166" },
    { name: "라일락", hex: 0xb18cff, css: "#b18cff" },
    { name: "크림", hex: 0xf4ead8, css: "#f4ead8" }
  ];

  const PANTS_COLORS = [
    { name: "차콜", hex: 0x2c303a, css: "#2c303a" },
    { name: "데님", hex: 0x3f6491, css: "#3f6491" },
    { name: "카키", hex: 0x5d6b4a, css: "#5d6b4a" },
    { name: "베이지", hex: 0xc2ab8a, css: "#c2ab8a" }
  ];

  const HATS = [
    { id: "none", label: "없음" },
    { id: "beanie", label: "비니" },
    { id: "camp", label: "캠핑햇" },
    { id: "ribbon", label: "리본" },
    { id: "crown", label: "왕관" }
  ];

  const PROPS = [
    { id: "backpack", label: "백팩" },
    { id: "lantern", label: "랜턴" },
    { id: "coffee", label: "커피" },
    { id: "none", label: "없음" }
  ];

  const TIMES = [
    { id: "night", icon: "🌙", sky: 0x141c33, fog: 0x141c33, fogFar: 66, amb: 0.48, ambColor: 0x9ab4ff, sun: 0.48, sunColor: 0xb7ccff, star: 1.0, lamp: 1.0 },
    { id: "sunset", icon: "🌇", sky: 0xc76957, fog: 0xb36459, fogFar: 74, amb: 0.72, ambColor: 0xffd2b8, sun: 0.95, sunColor: 0xffa666, star: 0.2, lamp: 0.75 },
    { id: "day", icon: "☀️", sky: 0x87c5f5, fog: 0xaad5f7, fogFar: 88, amb: 0.98, ambColor: 0xffffff, sun: 1.15, sunColor: 0xfff5de, star: 0.0, lamp: 0.15 }
  ];

  const TENT_TIERS = [
    { lv: 1, name: "Lv.1 기본 텐트", cost: 0, desc: "작고 아늑한 시작 텐트예요. 코인 60개로 가랜드 전구 텐트(Lv.2)로 업그레이드!" },
    { lv: 2, name: "Lv.2 가랜드 전구 텐트", cost: 60, desc: "밤에 반짝이는 전구 줄이 걸렸어요! 코인 140개로 대형 별빛 글램핑(Lv.3) 도전!" },
    { lv: 3, name: "Lv.3 별빛 글램핑", cost: 140, desc: "최고 등급 달성! 캠핑장 대표 럭셔리 글램핑이에요 ✨" }
  ];

  const FISH_TABLE = [
    { name: "피라미", icon: "🐟", min: 8, max: 18, coins: 8, xp: 10 },
    { name: "붕어", icon: "🐠", min: 18, max: 32, coins: 14, xp: 16 },
    { name: "무지개 송어", icon: "🐡", min: 30, max: 52, coins: 24, xp: 26 },
    { name: "황금 잉어", icon: "🦈", min: 52, max: 88, coins: 42, xp: 45 },
    { name: "장화 (꽝!)", icon: "🥾", min: 0, max: 0, coins: 2, xp: 5 }
  ];

  // ---- Persistence ----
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

  const defaultProfile = {
    name: "준범",
    bodyType: "normal",
    skinIdx: 0,
    hairStyle: "short",
    hairColorIdx: 0,
    face: "smile",
    glasses: "none",
    beard: "none",
    shirtIdx: 0,
    pantsIdx: 1,
    hat: "camp",
    prop: "backpack"
  };
  const profile = Object.assign({}, defaultProfile, loadJSON("camp_v2_profile", {}));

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
    lastCheckIn: ""
  };
  const progress = Object.assign({}, defaultProgress, loadJSON("camp_v2_progress", {}));

  const defaultNotes = [
    { id: 1, author: "친구 2", text: "연못에서 52cm 송어 잡았다! 이겨 봐라 🎣", time: "방금 전", likes: 2, liked: false },
    { id: 2, author: "친구 3", text: "장작 10콤보 성공~ 모닥불 활활 🔥", time: "10분 전", likes: 1, liked: false }
  ];
  let notes = loadJSON("camp_v2_notes", defaultNotes);

  function saveAll() {
    saveJSON("camp_v2_profile", profile);
    saveJSON("camp_v2_progress", progress);
    saveJSON("camp_v2_notes", notes);
  }

  function getLevel() {
    return 1 + Math.floor(progress.xp / 100);
  }
  function getScore() {
    return progress.xp + progress.goals * 25 + progress.fishBest * 2 + (progress.tentLv - 1) * 120;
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

  // ---- DOM Refs ----
  const wrap = document.getElementById("scene-wrap");
  const labelsLayer = document.getElementById("labels-layer");
  const toastEl = document.getElementById("toast");
  const entryOverlay = document.getElementById("entry-overlay");
  const hud = document.getElementById("hud");
  const contextBtn = document.getElementById("context-btn");
  const nickInput = document.getElementById("nick-input");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  function updateHUD() {
    document.getElementById("hud-name").textContent = profile.name || "캠퍼";
    document.getElementById("hud-lv").textContent = "Lv." + getLevel();
    document.getElementById("hud-coins").textContent = "🪙 " + progress.coins;
    document.getElementById("hud-goals").textContent = "⚽ " + progress.goals;
  }

  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }
  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }
  document.querySelectorAll("[data-close]").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-close");
      closeModal(id);
      if (id === "chop-modal") stopChopLoop();
      if (id === "fish-modal") resetFishState();
    });
  });

  // ---- Customizer UI ----
  function makeSwatches(containerId, list, currentIdx, onPick) {
    const el = document.getElementById(containerId);
    el.innerHTML = "";
    list.forEach((item, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch-btn" + (i === currentIdx ? " active" : "");
      b.style.background = item.css;
      b.setAttribute("aria-label", item.name);
      b.onclick = () => { onPick(i); renderCustomizerUI(); refreshPlayerModel(); };
      el.appendChild(b);
    });
  }
  function makeChips(containerId, list, currentId, onPick) {
    const el = document.getElementById(containerId);
    el.innerHTML = "";
    list.forEach(item => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip-btn" + (item.id === currentId ? " active" : "");
      b.textContent = item.label;
      b.onclick = () => { onPick(item.id); renderCustomizerUI(); refreshPlayerModel(); };
      el.appendChild(b);
    });
  }
  function renderCustomizerUI() {
    nickInput.value = profile.name || "";
    makeChips("body-type-row", BODY_TYPES, profile.bodyType || "normal", id => profile.bodyType = id);
    makeSwatches("skin-row", SKIN_TONES, profile.skinIdx, i => profile.skinIdx = i);
    makeChips("hair-style-row", HAIR_STYLES, profile.hairStyle, id => profile.hairStyle = id);
    makeSwatches("hair-color-row", HAIR_COLORS, profile.hairColorIdx, i => profile.hairColorIdx = i);
    makeChips("face-row", FACE_STYLES, profile.face, id => profile.face = id);
    makeChips("glasses-row", GLASSES, profile.glasses || "none", id => profile.glasses = id);
    makeChips("beard-row", BEARDS, profile.beard || "none", id => profile.beard = id);
    makeSwatches("shirt-row", SHIRT_COLORS, profile.shirtIdx, i => profile.shirtIdx = i);
    makeSwatches("pants-row", PANTS_COLORS, profile.pantsIdx, i => profile.pantsIdx = i);
    makeChips("hat-row", HATS, profile.hat, id => profile.hat = id);
    makeChips("prop-row", PROPS, profile.prop, id => profile.prop = id);
  }
  nickInput.addEventListener("input", () => {
    profile.name = nickInput.value.trim().slice(0, 10) || "캠퍼";
  });

  // ---- Bulletin Board UI ----
  function renderNotes() {
    const list = document.getElementById("note-list");
    list.innerHTML = "";
    notes.forEach(n => {
      const card = document.createElement("div");
      card.className = "note-card";
      const head = document.createElement("div");
      head.className = "note-head";
      head.innerHTML = `<strong>${escapeHtml(n.author)}</strong><span>${escapeHtml(n.time)}</span>`;
      const body = document.createElement("div");
      body.className = "note-body";
      body.textContent = n.text;
      const likeBtn = document.createElement("button");
      likeBtn.type = "button";
      likeBtn.className = "like-btn";
      likeBtn.textContent = (n.liked ? "🐾 " : "🤍 ") + "발도장 " + n.likes;
      likeBtn.onclick = () => {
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
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m]));
  }
  document.getElementById("post-note-btn").addEventListener("click", () => {
    const inp = document.getElementById("note-input");
    const text = inp.value.trim();
    if (!text) return showToast("내용을 입력해 주세요!");
    notes.unshift({ id: Date.now(), author: profile.name || "캠퍼", text, time: "방금 전", likes: 0, liked: false });
    if (notes.length > 25) notes.pop();
    inp.value = "";
    progress.xp += 10;
    progress.coins += 5;
    saveAll();
    updateHUD();
    renderNotes();
    showToast("게시판에 쪽지를 남겼어요! (+5 코인)");
  });

  // ---- Woodchopping Mini-game ----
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
  document.getElementById("chop-hit-btn").addEventListener("click", () => {
    const res = document.getElementById("chop-result");
    const pStart = zoneStart + zoneWidth * 0.33;
    const pEnd = pStart + zoneWidth * 0.34;
    if (chopPos >= pStart && chopPos <= pEnd) {
      chopCombo += 1;
      const gain = 10 + chopCombo * 2;
      progress.logs += 2;
      progress.coins += gain;
      progress.xp += 18;
      res.textContent = `🔥 퍼펙트! 장작 +2 · 코인 +${gain} (${chopCombo}콤보)`;
      res.style.color = "#ffe066";
      spawnFirework(chopSpot.x, 1.4, chopSpot.z);
    } else if (chopPos >= zoneStart && chopPos <= zoneStart + zoneWidth) {
      chopCombo += 1;
      progress.logs += 1;
      progress.coins += 6;
      progress.xp += 10;
      res.textContent = `👍 성공! 장작 +1 · 코인 +6`;
      res.style.color = "#86efac";
    } else {
      chopCombo = 0;
      res.textContent = `💦 빗나갔어요! 콤보 초기화`;
      res.style.color = "#fda4af";
    }
    saveAll();
    updateHUD();
    zoneStart = 0.16 + Math.random() * 0.56;
    zoneWidth = Math.max(0.18, 0.3 - chopCombo * 0.015);
    updateChopUI();
  });

  // ---- Pond Fishing Mini-game ----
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
  document.getElementById("fish-action-btn").addEventListener("click", () => {
    const icon = document.getElementById("fish-icon");
    const msg = document.getElementById("fish-msg");
    const btn = document.getElementById("fish-action-btn");
    if (fishPhase === "idle") {
      fishPhase = "waiting";
      icon.textContent = "🎣";
      msg.textContent = "입질을 기다리는 중... 조용~";
      btn.textContent = "기다리는 중...";
      const waitMs = 1300 + Math.random() * 2400;
      fishTimer = setTimeout(() => {
        fishPhase = "bite";
        icon.textContent = "❗🐟❗";
        msg.textContent = "입질 왔다!! 지금 챔질하세요!";
        btn.textContent = "⚡ 지금 낚아채기!";
        fishTimer = setTimeout(() => {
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
      msg.textContent = size > 0 ? `${caught.name} ${size}cm${bestText} · +${caught.coins}코인` : `${caught.name} · +2코인`;
      spawnFirework(pondSpot.x, 1.5, pondSpot.z);
      saveAll();
      updateHUD();
      updateFishUI();
      fishPhase = "idle";
      btn.textContent = "🎣 한 번 더 던지기";
    }
  });

  // ---- Ranking & Tent Upgrade UI ----
  function renderRankModal() {
    document.getElementById("stat-lv").textContent = "Lv." + getLevel();
    document.getElementById("stat-streak").textContent = progress.streak + "일";
    document.getElementById("stat-coins").textContent = progress.coins;

    const tier = TENT_TIERS[progress.tentLv - 1] || TENT_TIERS[0];
    document.getElementById("tent-tier-label").textContent = tier.name;
    document.getElementById("tent-upgrade-desc").textContent = tier.desc;
    const upBtn = document.getElementById("upgrade-tent-btn");
    if (progress.tentLv >= 3) {
      upBtn.textContent = "최고 등급 완료 ✨";
      upBtn.disabled = true;
    } else {
      const next = TENT_TIERS[progress.tentLv];
      upBtn.textContent = `${next.name} 업그레이드 (🪙 ${next.cost})`;
      upBtn.disabled = progress.coins < next.cost;
    }

    const remote = window.__REMOTE_RANKINGS__;
    const ranking = (remote && remote.length > 0)
      ? remote.map(r => ({ name: r.name, score: r.score, tent: r.tent_lv, me: r.player_id === window.__CAMP_PID__ })).sort((a, b) => b.score - a.score)
      : [
          { name: profile.name || "나", score: getScore(), tent: progress.tentLv, me: true },
          { name: "친구 2 (예시)", score: 290, tent: 2, me: false },
          { name: "친구 3 (예시)", score: 215, tent: 2, me: false },
          { name: "친구 4 (예시)", score: 130, tent: 1, me: false },
          { name: "친구 5 (예시)", score: 85, tent: 1, me: false }
        ].sort((a, b) => b.score - a.score);

    const list = document.getElementById("rank-list");
    list.innerHTML = "";
    ranking.forEach((r, idx) => {
      const row = document.createElement("div");
      row.className = "rank-row" + (r.me ? " me" : "");
      const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `${idx + 1}위`;
      row.innerHTML = `<span><strong>${medal}</strong> ${escapeHtml(r.name)} · 텐트 Lv.${r.tent}</span><strong>${r.score}점</strong>`;
      list.appendChild(row);
    });
  }

  document.getElementById("upgrade-tent-btn").addEventListener("click", () => {
    if (progress.tentLv >= 3) return;
    const next = TENT_TIERS[progress.tentLv];
    if (progress.coins < next.cost) return showToast("코인이 부족해요!");
    progress.coins -= next.cost;
    progress.tentLv += 1;
    progress.xp += 50;
    rebuildPlayerTent();
    saveAll();
    updateHUD();
    renderRankModal();
    spawnFirework(tentCoords[2].x, 2.2, tentCoords[2].z);
    showToast(`${next.name} 업그레이드 완료! 🎉`);
  });

  // ---- Top Quick Menu Buttons ----
  document.getElementById("open-chop-btn").addEventListener("click", () => { openModal("chop-modal"); startChopLoop(); });
  document.getElementById("open-fish-btn").addEventListener("click", () => { updateFishUI(); resetFishState(); openModal("fish-modal"); });
  document.getElementById("open-board-btn").addEventListener("click", () => { renderNotes(); openModal("board-modal"); });
  document.getElementById("open-rank-btn").addEventListener("click", () => { renderRankModal(); openModal("rank-modal"); });

  // ---- Three.js Scene ----
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  wrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  let timeIdx = 0;
  scene.background = new THREE.Color(TIMES[0].sky);
  scene.fog = new THREE.Fog(TIMES[0].fog, 26, TIMES[0].fogFar);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 180);

  const hemiLight = new THREE.HemisphereLight(TIMES[0].ambColor, 0x2d3b2b, TIMES[0].amb);
  const sunLight = new THREE.DirectionalLight(TIMES[0].sunColor, TIMES[0].sun);
  sunLight.position.set(18, 30, 16);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  const shD = 26;
  sunLight.shadow.camera.left = -shD; sunLight.shadow.camera.right = shD;
  sunLight.shadow.camera.top = shD; sunLight.shadow.camera.bottom = -shD;
  const fireLight = new THREE.PointLight(0xff9438, 2.5, 24, 1.4);
  fireLight.position.set(0, 1.8, 0);
  scene.add(hemiLight, sunLight, fireLight);

  const WORLD_RADIUS = 20.0;
  const colliders = [];

  // Ground
  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(WORLD_RADIUS + 1.5, WORLD_RADIUS + 2.8, 2, 48),
    new THREE.MeshStandardMaterial({ color: 0x456b42, roughness: 0.96 })
  );
  ground.position.y = -1; ground.receiveShadow = true;
  scene.add(ground);

  const outerGround = new THREE.Mesh(
    new THREE.CylinderGeometry(52, 52, 1.6, 36),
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

  // Stars
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(260 * 3);
  for (let i = 0; i < 260; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(0.14 + Math.random() * 0.86);
    const r = 82;
    starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i * 3 + 1] = r * Math.cos(ph);
    starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xfff3d4, size: 0.85, transparent: true });
  scene.add(new THREE.Points(starGeo, starMat));

  // Shared materials
  const logMat = new THREE.MeshStandardMaterial({ color: 0x6a4326, roughness: 0.92 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x707580, roughness: 0.9 });

  // Campfire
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
  ].map(f => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(f.r, f.h, 6), new THREE.MeshBasicMaterial({ color: f.c }));
    m.position.y = 0.35 + f.h / 2;
    fireGroup.add(m);
    return { mesh: m, h: f.h, sp: f.sp, ph: f.ph };
  });

  // Benches
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(a) * 3.4, bz = Math.sin(a) * 3.4;
    const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 1.9, 8), logMat);
    bench.position.set(bx, 0.28, bz); bench.rotation.z = Math.PI / 2; bench.rotation.y = -a + Math.PI / 2;
    bench.castShadow = true;
    scene.add(bench);
    colliders.push({ x: bx, z: bz, r: 0.6 });
  }

  // ---- 5 Tents (Index 2 = player's upgradable tent!) ----
  const tentCoords = [];
  const tentMeshes = [];
  function buildTentMesh(lv, colorHex) {
    const g = new THREE.Group();
    const scale = lv === 1 ? 1.0 : lv === 2 ? 1.18 : 1.38;
    const body = new THREE.Mesh(
      new THREE.ConeGeometry(1.7 * scale, 1.85 * scale, lv === 3 ? 6 : 4),
      new THREE.MeshStandardMaterial({ color: lv === 3 ? 0xf5e8cf : colorHex, roughness: 0.82, flatShading: true })
    );
    body.rotation.y = Math.PI / 4;
    body.scale.set(1.05, 1, 1.25);
    body.position.y = 0.92 * scale;
    body.castShadow = true;
    g.add(body);

    const door = new THREE.Mesh(
      new THREE.ConeGeometry(0.65 * scale, 1.05 * scale, 3),
      new THREE.MeshStandardMaterial({ color: 0x222633, roughness: 0.95 })
    );
    door.position.set(0, 0.5 * scale, 1.08 * scale);
    door.scale.set(1, 1, 0.32);
    g.add(door);

    // Lv.2+ Garland bulbs
    if (lv >= 2) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffe49e : 0xffb370 })
        );
        b.position.set(Math.cos(a) * 1.35 * scale, 0.72 * scale, Math.sin(a) * 1.35 * scale);
        g.add(b);
      }
    }
    // Lv.3 Star topper + cozy rug
    if (lv >= 3) {
      const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.28, 0),
        new THREE.MeshBasicMaterial({ color: 0xffe066 })
      );
      star.position.y = 2.08 * scale;
      g.add(star);
      const rug = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.1, 0.04, 14),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.9 })
      );
      rug.position.set(0, 0.02, 2.0);
      g.add(rug);
    }
    // Side lantern
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffe49e }));
    bulb.position.set(1.35 * scale, 1.1, 0.95);
    g.add(bulb);
    return g;
  }

  for (let i = 0; i < 5; i++) {
    const a = Math.PI + ((i - 2) * 0.62);
    const dist = 10.6 + (i % 2) * 0.9;
    const tx = Math.sin(a) * dist, tz = Math.cos(a) * dist;
    const rotY = Math.atan2(-tx, -tz);
    tentCoords.push({ x: tx, z: tz, rotY, color: SHIRT_COLORS[i].hex });
    const lv = i === 2 ? progress.tentLv : (i === 0 || i === 1 ? 2 : 1);
    const m = buildTentMesh(lv, SHIRT_COLORS[i].hex);
    m.position.set(tx, 0, tz); m.rotation.y = rotY;
    scene.add(m);
    tentMeshes.push(m);
    colliders.push({ x: tx, z: tz, r: 1.55 });
  }
  function rebuildPlayerTent() {
    scene.remove(tentMeshes[2]);
    const tc = tentCoords[2];
    const m = buildTentMesh(progress.tentLv, SHIRT_COLORS[profile.shirtIdx].hex);
    m.position.set(tc.x, 0, tc.z); m.rotation.y = tc.rotY;
    scene.add(m);
    tentMeshes[2] = m;
  }

  // ---- Mini-game Spots ----
  // 1) Woodchopping stump (Left)
  const chopSpot = { x: -10.5, z: 3.5 };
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

  // 2) Fishing Pond (Right)
  const pondSpot = { x: 10.8, z: 3.4 };
  const pondRim = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.6, 0.12, 24),
    new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.9 })
  );
  pondRim.position.set(pondSpot.x, 0.02, pondSpot.z);
  scene.add(pondRim);
  const pondWater = new THREE.Mesh(
    new THREE.CylinderGeometry(3.0, 3.0, 0.16, 24),
    new THREE.MeshStandardMaterial({ color: 0x3b8ec4, roughness: 0.2, metalness: 0.2 })
  );
  pondWater.position.set(pondSpot.x, 0.04, pondSpot.z);
  scene.add(pondWater);
  const dock = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.18, 1.2),
    new THREE.MeshStandardMaterial({ color: 0x8f623d, roughness: 0.9 })
  );
  dock.position.set(pondSpot.x - 2.4, 0.15, pondSpot.z);
  scene.add(dock);
  colliders.push({ x: pondSpot.x + 0.3, z: pondSpot.z, r: 2.3 });

  // 3) Bulletin Board (Front-left)
  const boardSpot = { x: -6.2, z: 7.4 };
  const bGroup = new THREE.Group();
  bGroup.position.set(boardSpot.x, 0, boardSpot.z); bGroup.rotation.y = 0.6;
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.2, 6), logMat);
  p1.position.set(-0.9, 1.1, 0);
  const p2 = p1.clone(); p2.position.x = 0.9;
  const bPanel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 0.14), new THREE.MeshStandardMaterial({ color: 0x8f623d }));
  bPanel.position.set(0, 1.6, 0);
  bGroup.add(p1, p2, bPanel);
  [0xfff3b0, 0xd0ebff, 0xffd6e0].forEach((c, i) => {
    const nt = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.44), new THREE.MeshBasicMaterial({ color: c }));
    nt.position.set(-0.55 + i * 0.55, 1.62 + (i % 2) * 0.12, 0.08);
    bGroup.add(nt);
  });
  scene.add(bGroup);
  colliders.push({ x: boardSpot.x, z: boardSpot.z, r: 1.05 });

  // 4) Mini Soccer Field with 2 Goals (Front)
  const pitchZ = 12.2;
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 6.2),
    new THREE.MeshStandardMaterial({ color: 0x4e7c49, roughness: 0.95 })
  );
  pitch.rotation.x = -Math.PI / 2; pitch.position.set(0, 0.025, pitchZ); pitch.receiveShadow = true;
  scene.add(pitch);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 });
  const midLine = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 6.0), lineMat);
  midLine.rotation.x = -Math.PI / 2; midLine.position.set(0, 0.032, pitchZ);
  scene.add(midLine);

  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  function makeGoal(gx) {
    const g = new THREE.Group();
    g.position.set(gx, 0, pitchZ);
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
  makeGoal(-5.3);
  makeGoal(5.3);

  const ball = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.44, 1),
    new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: 0.4, flatShading: true })
  );
  ball.position.set(0, 0.44, pitchZ); ball.castShadow = true;
  scene.add(ball);
  const ballState = { vx: 0, vy: 0, vz: 0 };

  // Pine trees around perimeter
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f633e, roughness: 0.9, flatShading: true });
  const treeCoords = [
    [-15.5, -10.5, 1.25], [-10.5, -15.5, 1.15], [-4.2, -17.5, 1.35], [4.2, -17.2, 1.2],
    [11.0, -14.8, 1.25], [16.2, -9.2, 1.15], [17.5, -2.5, 1.25], [16.2, 6.2, 1.1],
    [13.4, 13.0, 1.15], [8.5, 16.4, 1.0], [-9.2, 16.0, 1.15], [-14.2, 11.2, 1.2],
    [-17.2, 4.0, 1.25], [-17.4, -3.5, 1.1]
  ];
  treeCoords.forEach(([x, z, s]) => {
    const t = new THREE.Group();
    t.position.set(x, 0, z); t.scale.setScalar(s);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 6), logMat);
    tr.position.y = 0.6;
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 6), leafMat);
    c1.position.y = 1.9; c1.castShadow = true;
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.8, 6), leafMat);
    c2.position.y = 3.1; c2.castShadow = true;
    t.add(tr, c1, c2);
    scene.add(t);
  });

  // ---- Fireworks Particles ----
  const fireworks = [];
  function spawnFirework(x, y, z) {
    const palette = [0xff6b6b, 0xffd166, 0x5ab2ff, 0x52d1a0, 0xb18cff];
    for (let i = 0; i < 20; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.14, 0.14),
        new THREE.MeshBasicMaterial({ color: palette[i % palette.length] })
      );
      m.position.set(x, y, z);
      scene.add(m);
      const a = Math.random() * Math.PI * 2;
      const sp = 2.0 + Math.random() * 4.0;
      fireworks.push({ mesh: m, vx: Math.cos(a) * sp, vy: 2.5 + Math.random() * 4.0, vz: Math.sin(a) * sp, life: 1.1 });
    }
  }

  // ---- Full Customizable Character Builder ----
  function buildCharacter(cfg) {
    const root = new THREE.Group();
    const bg = new THREE.Group();
    root.add(bg);

    const shirtMat = new THREE.MeshStandardMaterial({ color: SHIRT_COLORS[cfg.shirtIdx].hex, roughness: 0.65 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: PANTS_COLORS[cfg.pantsIdx].hex, roughness: 0.78 });
    const skinMat = new THREE.MeshStandardMaterial({ color: SKIN_TONES[cfg.skinIdx].hex, roughness: 0.7 });
    const hairMat = new THREE.MeshStandardMaterial({ color: HAIR_COLORS[cfg.hairColorIdx].hex, roughness: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x222026 });

    const bt = BODY_TYPES.find(b => b.id === (cfg.bodyType || "normal")) || BODY_TYPES[1];
    const legOff = (bt.legH - 1.0) * 0.24;

    // Torso (scaled by body type)
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * bt.torsoW, 0.36 * bt.torsoW, 0.48 * bt.sy, 12), shirtMat);
    body.position.y = 0.64 + legOff + (bt.sy - 1) * 0.14; body.castShadow = true; bg.add(body);
    const pants = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * bt.torsoW, 0.3 * bt.torsoW, 0.24 * bt.legH, 12), pantsMat);
    pants.position.y = 0.31 + legOff * 0.45; bg.add(pants);

    // Head
    const headY = body.position.y + 0.52 * bt.sy;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42 * bt.headS, 16, 14), skinMat);
    head.position.y = headY; head.castShadow = true; bg.add(head);

    // Eyes / Face
    const faceG = new THREE.Group(); faceG.position.set(0, headY, 0.36 * bt.headS); bg.add(faceG);
    const eyeGeo = new THREE.SphereGeometry(0.052, 8, 8);
    const eL = new THREE.Mesh(eyeGeo, darkMat); eL.position.set(-0.14 * bt.headS, 0.01, 0);
    const eR = new THREE.Mesh(eyeGeo, darkMat); eR.position.set(0.14 * bt.headS, 0.01, 0);
    if (cfg.face === "wink") eR.scale.y = 0.22;
    if (cfg.face === "smile") {
      eL.scale.set(1.1, 0.55, 1); eR.scale.set(1.1, 0.55, 1);
    }
    if (cfg.face === "wow") {
      eL.scale.set(1.2, 1.25, 1); eR.scale.set(1.2, 1.25, 1);
      const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshBasicMaterial({ color: 0xea6a7d }));
      mouth.position.set(0, -0.13, 0.02); faceG.add(mouth);
    }
    faceG.add(eL, eR);
    const chGeo = new THREE.SphereGeometry(0.048, 8, 8);
    const chMat = new THREE.MeshBasicMaterial({ color: 0xff8fa3 });
    const cL = new THREE.Mesh(chGeo, chMat); cL.position.set(-0.22 * bt.headS, -0.08, -0.02); cL.scale.set(1.2, 0.65, 0.5);
    const cR = cL.clone(); cR.position.x = 0.22 * bt.headS;
    faceG.add(cL, cR);

    // Glasses
    const gId = cfg.glasses || "none";
    if (gId !== "none") {
      const frameColor = gId === "sun" ? 0x181a20 : 0x2a2420;
      const gMat = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.35, metalness: 0.35 });
      if (gId === "round") {
        const ringGeo = new THREE.TorusGeometry(0.11 * bt.headS, 0.018, 6, 16);
        const rL = new THREE.Mesh(ringGeo, gMat); rL.position.set(-0.14 * bt.headS, 0.01, 0.055);
        const rR = rL.clone(); rR.position.x = 0.14 * bt.headS;
        const br = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.018, 0.02), gMat); br.position.set(0, 0.01, 0.055);
        faceG.add(rL, rR, br);
      } else if (gId === "square") {
        const sqGeo = new THREE.BoxGeometry(0.19 * bt.headS, 0.14 * bt.headS, 0.028);
        const sL = new THREE.Mesh(sqGeo, new THREE.MeshStandardMaterial({ color: 0x3b2f2a, transparent: true, opacity: 0.45 }));
        sL.position.set(-0.14 * bt.headS, 0.01, 0.052);
        const sR = sL.clone(); sR.position.x = 0.14 * bt.headS;
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.48 * bt.headS, 0.028, 0.032), gMat); top.position.set(0, 0.07 * bt.headS, 0.056);
        faceG.add(sL, sR, top);
      } else if (gId === "sun") {
        const lnGeo = new THREE.BoxGeometry(0.21 * bt.headS, 0.13 * bt.headS, 0.032);
        const sL = new THREE.Mesh(lnGeo, gMat); sL.position.set(-0.14 * bt.headS, 0.01, 0.055);
        const sR = sL.clone(); sR.position.x = 0.14 * bt.headS;
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.48 * bt.headS, 0.026, 0.034), gMat); top.position.set(0, 0.05 * bt.headS, 0.056);
        faceG.add(sL, sR, top);
      }
    }

    // Beard
    const bdId = cfg.beard || "none";
    if (bdId !== "none") {
      if (bdId === "mustache" || bdId === "full") {
        const mu = new THREE.Mesh(new THREE.BoxGeometry(0.26 * bt.headS, 0.055, 0.05), hairMat);
        mu.position.set(0, -0.095 * bt.headS, 0.05);
        faceG.add(mu);
      }
      if (bdId === "goatee" || bdId === "full") {
        const gt = new THREE.Mesh(new THREE.BoxGeometry(bdId === "full" ? 0.34 * bt.headS : 0.14 * bt.headS, bdId === "full" ? 0.16 : 0.1, 0.06), hairMat);
        gt.position.set(0, -0.22 * bt.headS, 0.025);
        faceG.add(gt);
      }
    }

    // Hair
    const hairG = new THREE.Group(); hairG.position.y = headY + 0.02; bg.add(hairG);
    if (cfg.hairStyle !== "none") {
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.435 * bt.headS, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
      hairG.add(top);
      if (cfg.hairStyle === "bangs" || cfg.hairStyle === "bob") {
        const bang = new THREE.Mesh(new THREE.BoxGeometry(0.56 * bt.headS, 0.15, 0.2), hairMat);
        bang.position.set(0, 0.12 * bt.headS, 0.34 * bt.headS); hairG.add(bang);
      }
      if (cfg.hairStyle === "bob") {
        const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.48), hairMat);
        sideL.position.set(-0.36 * bt.headS, -0.08, -0.04);
        const sideR = sideL.clone(); sideR.position.x = 0.36 * bt.headS;
        hairG.add(sideL, sideR);
      }
      if (cfg.hairStyle === "curly") {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.17 * bt.headS, 8, 8), hairMat);
          puff.position.set(Math.cos(a) * 0.34 * bt.headS, 0.24 * bt.headS, Math.sin(a) * 0.34 * bt.headS);
          hairG.add(puff);
        }
      }
      if (cfg.hairStyle === "pony") {
        const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.42, 8), hairMat);
        tail.position.set(0, 0.05, -0.44 * bt.headS);
        tail.rotation.x = 0.45;
        hairG.add(tail);
      }
    }

    // Arms & Feet
    const armGeo = new THREE.SphereGeometry(0.115 * Math.min(1.22, bt.torsoW), 8, 8);
    const armL = new THREE.Mesh(armGeo, shirtMat); armL.position.set(-0.41 * bt.torsoW, body.position.y + 0.02, 0.02); armL.scale.set(0.85, 1.2, 0.85);
    const armR = armL.clone(); armR.position.x = 0.41 * bt.torsoW;
    bg.add(armL, armR);
    const footGeo = new THREE.SphereGeometry(0.135, 8, 8);
    const footL = new THREE.Mesh(footGeo, darkMat); footL.position.set(-0.15 * bt.torsoW, 0.12, 0.04); footL.scale.set(0.95, 0.7, 1.25);
    const footR = footL.clone(); footR.position.x = 0.15 * bt.torsoW;
    root.add(footL, footR);

    // Hat
    const hatG = new THREE.Group(); hatG.position.y = headY + 0.32 * bt.headS; bg.add(hatG);
    if (cfg.hat === "beanie") {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), shirtMat);
      d.position.y = -0.14;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
      pom.position.y = 0.29;
      hatG.add(d, pom);
    } else if (cfg.hat === "camp") {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.07, 14), new THREE.MeshStandardMaterial({ color: 0xcaa472 }));
      b.position.y = -0.04;
      const cr = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.28, 12), new THREE.MeshStandardMaterial({ color: 0xcaa472 }));
      cr.position.y = 0.12;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.375, 0.06, 12), shirtMat);
      band.position.y = 0.04;
      hatG.add(b, cr, band);
    } else if (cfg.hat === "ribbon") {
      const rm = new THREE.MeshStandardMaterial({ color: 0xff75a0 });
      const l = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.26, 4), rm);
      l.rotation.z = -Math.PI / 2; l.position.set(-0.14, 0.06, 0.08);
      const r = l.clone(); r.rotation.z = Math.PI / 2; r.position.x = 0.14;
      hatG.add(l, r);
    } else if (cfg.hat === "crown") {
      const gm = new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.4, roughness: 0.3 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.22, 6), gm);
      base.position.y = 0.12; hatG.add(base);
    }

    // Prop
    if (cfg.prop === "backpack") {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.22), new THREE.MeshStandardMaterial({ color: 0x8f623d }));
      pack.position.set(0, 0.64, -0.34); bg.add(pack);
    } else if (cfg.prop === "lantern") {
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 8), new THREE.MeshBasicMaterial({ color: 0xffe49e }));
      bulb.position.set(0.48, 0.48, 0.22); bg.add(bulb);
    } else if (cfg.prop === "coffee") {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.18, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
      cup.position.set(0.45, 0.56, 0.24); bg.add(cup);
    }

    return { root, bg, armL, armR, footL, footR };
  }

  // ---- Labels ----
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
    return { anchor, bubble, name };
  }

  let playerObj = buildCharacter(profile);
  playerObj.root.position.set(0, 0, 5.4);
  playerObj.root.rotation.y = Math.PI;
  scene.add(playerObj.root);
  const playerLbl = mkLabel(profile.name || "나", "me");

  function refreshPlayerModel() {
    const px = playerObj.root.position.x, py = playerObj.root.position.y, pz = playerObj.root.position.z, ry = playerObj.root.rotation.y;
    scene.remove(playerObj.root);
    playerObj = buildCharacter(profile);
    playerObj.root.position.set(px, py, pz);
    playerObj.root.rotation.y = ry;
    scene.add(playerObj.root);
    playerLbl.name.textContent = profile.name || "나";
  }

  // Example Friends + Spot Labels
  const npcDefs = [
    { name: "친구 2 (zzZ)", cfg: { bodyType: "petite", skinIdx: 1, hairStyle: "bob", hairColorIdx: 1, face: "smile", glasses: "round", beard: "none", shirtIdx: 1, pantsIdx: 0, hat: "none", prop: "backpack" }, x: tentCoords[0].x * 0.78, z: tentCoords[0].z * 0.78, rotY: tentCoords[0].rotY, zzz: true },
    { name: "친구 3", cfg: { bodyType: "tall", skinIdx: 2, hairStyle: "short", hairColorIdx: 2, face: "wink", glasses: "square", beard: "mustache", shirtIdx: 2, pantsIdx: 2, hat: "beanie", prop: "coffee" }, x: 3.1, z: 1.5, rotY: -2.0, zzz: false },
    { name: "친구 4 (zzZ)", cfg: { bodyType: "normal", skinIdx: 0, hairStyle: "pony", hairColorIdx: 4, face: "basic", glasses: "none", beard: "none", shirtIdx: 3, pantsIdx: 3, hat: "ribbon", prop: "none" }, x: tentCoords[3].x * 0.78, z: tentCoords[3].z * 0.78, rotY: tentCoords[3].rotY, zzz: true },
    { name: "친구 5", cfg: { bodyType: "stocky", skinIdx: 3, hairStyle: "curly", hairColorIdx: 0, face: "wow", glasses: "sun", beard: "full", shirtIdx: 4, pantsIdx: 0, hat: "crown", prop: "lantern" }, x: -3.2, z: -1.4, rotY: 1.1, zzz: false }
  ];
  const npcObjs = npcDefs.map(d => {
    const m = buildCharacter(d.cfg);
    m.root.position.set(d.x, 0, d.z); m.root.rotation.y = d.rotY;
    scene.add(m.root);
    colliders.push({ x: d.x, z: d.z, r: 0.55 });
    return { d, m, lbl: mkLabel(d.name, d.zzz ? "zzz" : "") };
  });

  const spotLabels = [
    { x: chopSpot.x, y: 1.9, z: chopSpot.z, lbl: mkLabel("🪓 장작 패기", "spot") },
    { x: pondSpot.x - 1.5, y: 1.8, z: pondSpot.z, lbl: mkLabel("🎣 연못 낚시", "spot") },
    { x: boardSpot.x, y: 2.7, z: boardSpot.z, lbl: mkLabel("📋 게시판", "spot") },
    { x: 0, y: 2.7, z: pitchZ, lbl: mkLabel("⚽ 미니 축구", "spot") }
  ];

  // ---- Controls (Keyboard + Joystick + Multi-touch Pinch Zoom!) ----
  let entered = false;
  let camYaw = 0, camPitch = 0.44, camDist = 11.5, previewAngle = 0;
  let pVy = 0, grounded = true, walkPhase = 0, waveTimer = 0, fireBoost = 0;
  let chatText = "", chatTimer = 0;

  const keys = {};
  window.addEventListener("keydown", e => {
    if (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA") return;
    keys[e.code] = true;
    if (e.code === "Space" && entered) { e.preventDefault(); doJump(); }
    if (e.code === "KeyF" && entered) doAddLog();
  });
  window.addEventListener("keyup", e => { keys[e.code] = false; });

  // Pinch zoom + drag orbit via active pointers Map
  const pointers = new Map();
  let lastPinchDist = null;
  renderer.domElement.addEventListener("pointerdown", e => {
    if (!entered) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });
  renderer.domElement.addEventListener("pointermove", e => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist !== null) {
        const diff = lastPinchDist - dist;
        camDist = Math.max(4.8, Math.min(28, camDist + diff * 0.045));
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
  renderer.domElement.addEventListener("wheel", e => {
    camDist = Math.max(4.8, Math.min(28, camDist + e.deltaY * 0.008));
  }, { passive: true });

  document.getElementById("zoom-out-btn").addEventListener("click", () => {
    camDist = Math.min(28, camDist + 3.2);
  });
  document.getElementById("zoom-in-btn").addEventListener("click", () => {
    camDist = Math.max(4.8, camDist - 3.2);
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
    joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    joyX = dx / maxR; joyY = dy / maxR;
  }
  joyZone.addEventListener("pointerdown", e => {
    e.stopPropagation();
    joyActive = true; joyId = e.pointerId;
    if (joyZone.setPointerCapture) joyZone.setPointerCapture(e.pointerId);
    updateJoy(e.clientX, e.clientY);
  });
  joyZone.addEventListener("pointermove", e => {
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

  // Actions
  function doJump() { if (grounded) { pVy = 6.2; grounded = false; } }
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
    chatText = t.trim().slice(0, 36);
    if (!chatText) return;
    chatTimer = 4.2;
    playerLbl.bubble.textContent = chatText;
    playerLbl.bubble.style.display = "block";
  }
  document.getElementById("jump-btn").addEventListener("pointerdown", e => { e.preventDefault(); doJump(); });
  document.getElementById("log-btn").addEventListener("click", doAddLog);
  document.getElementById("wave-btn").addEventListener("click", () => {
    waveTimer = 1.5;
    const g = ["안녕! 👋", "장작 패기 한 판?", "낚시 대어 잡자!", "축구 골 넣을 사람! ⚽"];
    setSpeech(g[Math.floor(Math.random() * g.length)]);
  });
  chatForm.addEventListener("submit", e => {
    e.preventDefault();
    if (!chatInput.value.trim()) return;
    setSpeech(chatInput.value);
    chatInput.value = "";
    chatInput.blur();
  });
  document.getElementById("time-btn").addEventListener("click", () => {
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
  document.getElementById("enter-btn").addEventListener("click", () => {
    profile.name = nickInput.value.trim().slice(0, 10) || "캠퍼";
    checkDailyStreak();
    saveAll();
    refreshPlayerModel();
    rebuildPlayerTent();
    updateHUD();
    entered = true;
    entryOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    showToast(`${profile.name}님 환영해요! 연속 ${progress.streak}일 출석 ✨`);
  });
  document.getElementById("profile-btn").addEventListener("click", () => {
    entered = false;
    renderCustomizerUI();
    hud.classList.add("hidden");
    entryOverlay.classList.remove("hidden");
  });

  // Contextual interaction near spots
  let activeContextAction = null;
  contextBtn.addEventListener("click", () => {
    if (activeContextAction) activeContextAction();
  });

  // Projection helper
  const projV = new THREE.Vector3();
  function placeLabel(x, y, z, lbl) {
    projV.set(x, y, z); projV.project(camera);
    if (projV.z > 1 || projV.z < -1) { lbl.anchor.style.opacity = "0"; return; }
    lbl.anchor.style.opacity = "1";
    lbl.anchor.style.transform = `translate(${((projV.x * 0.5 + 0.5) * window.innerWidth).toFixed(1)}px, ${((-projV.y * 0.5 + 0.5) * window.innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
  }

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  renderCustomizerUI();
  updateHUD();

  // ---- Main Loop ----
  let lastT = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;
    const elapsed = now * 0.001;

    // Campfire flicker
    if (fireBoost > 0) fireBoost = Math.max(0, fireBoost - dt * 1.1);
    const bs = 1 + Math.min(0.5, progress.fireLevelLogs * 0.015) + fireBoost * 0.45;
    flames.forEach(f => {
      const s = 0.88 + Math.sin(elapsed * f.sp + f.ph) * 0.14;
      f.mesh.scale.set(bs, bs * s, bs);
      f.mesh.position.y = 0.32 + f.h * bs * s * 0.48;
    });
    fireLight.intensity = (2.3 + Math.sin(elapsed * 9) * 0.32) * (1 + fireBoost * 0.55) * TIMES[timeIdx].lamp + 0.4;

    // Movement
    let ix = joyX, iy = joyY;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;
    const mag = Math.hypot(ix, iy);
    if (mag > 1) { ix /= mag; iy /= mag; }

    if (entered && mag > 0.08) {
      const sp = 5.8;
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
      walkPhase += dt * 11.5 * Math.max(0.5, mag);
      playerObj.bg.position.y = Math.abs(Math.sin(walkPhase)) * 0.09;
      playerObj.footL.position.z = Math.sin(walkPhase) * 0.16;
      playerObj.footR.position.z = -Math.sin(walkPhase) * 0.16;
      playerObj.armL.position.z = -Math.sin(walkPhase) * 0.12;
      playerObj.armR.position.z = Math.sin(walkPhase) * 0.12;
    } else {
      playerObj.bg.position.y = Math.sin(elapsed * 2.4) * 0.025;
      playerObj.footL.position.z *= 0.85; playerObj.footR.position.z *= 0.85;
      playerObj.armL.position.z *= 0.85; playerObj.armR.position.z *= 0.85;
    }

    if (waveTimer > 0) {
      waveTimer -= dt;
      playerObj.armR.position.y = 0.96 + Math.sin(elapsed * 18) * 0.08;
    } else {
      playerObj.armR.position.y += (0.66 - playerObj.armR.position.y) * 0.2;
    }

    if (!grounded || pVy !== 0) {
      playerObj.root.position.y += pVy * dt;
      pVy -= 17.5 * dt;
      if (playerObj.root.position.y <= 0) { playerObj.root.position.y = 0; pVy = 0; grounded = true; }
    }

    // Collisions
    const px = playerObj.root.position.x, pz = playerObj.root.position.z;
    colliders.forEach(c => {
      const dx = playerObj.root.position.x - c.x;
      const dz = playerObj.root.position.z - c.z;
      const d = Math.hypot(dx, dz);
      if (d < c.r + 0.45 && d > 0.001) {
        playerObj.root.position.x += (dx / d) * (c.r + 0.45 - d);
        playerObj.root.position.z += (dz / d) * (c.r + 0.45 - d);
      }
    });
    const dc = Math.hypot(playerObj.root.position.x, playerObj.root.position.z);
    if (dc > WORLD_RADIUS - 0.7) {
      const s = (WORLD_RADIUS - 0.7) / dc;
      playerObj.root.position.x *= s; playerObj.root.position.z *= s;
    }

    // Context prompt near spots
    if (entered) {
      if (Math.hypot(px - chopSpot.x, pz - chopSpot.z) < 2.6) {
        contextBtn.textContent = "🪓 장작 패기 시작";
        contextBtn.classList.remove("hidden");
        activeContextAction = () => { openModal("chop-modal"); startChopLoop(); };
      } else if (Math.hypot(px - (pondSpot.x - 2.3), pz - pondSpot.z) < 2.8) {
        contextBtn.textContent = "🎣 연못 낚시하기";
        contextBtn.classList.remove("hidden");
        activeContextAction = () => { updateFishUI(); resetFishState(); openModal("fish-modal"); };
      } else if (Math.hypot(px - boardSpot.x, pz - boardSpot.z) < 2.8) {
        contextBtn.textContent = "📋 게시판 열기";
        contextBtn.classList.remove("hidden");
        activeContextAction = () => { renderNotes(); openModal("board-modal"); };
      } else {
        contextBtn.classList.add("hidden");
        activeContextAction = null;
      }
    }

    // Soccer ball physics + Goal detection!
    const bdx = ball.position.x - playerObj.root.position.x;
    const bdz = ball.position.z - playerObj.root.position.z;
    const bdist = Math.hypot(bdx, bdz);
    if (bdist < 0.95 && playerObj.root.position.y < 1.1 && bdist > 0.001) {
      const nx = bdx / bdist, nz = bdz / bdist;
      ballState.vx = nx * 7.2; ballState.vz = nz * 7.2; ballState.vy = 2.6;
      ball.position.x += nx * 0.14; ball.position.z += nz * 0.14;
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
    const bCenter = Math.hypot(ball.position.x, ball.position.z);
    if (bCenter > WORLD_RADIUS - 0.8) {
      const s = (WORLD_RADIUS - 0.8) / bCenter;
      ball.position.x *= s; ball.position.z *= s;
      ballState.vx *= -0.65; ballState.vz *= -0.65;
    }
    // Check goals!
    if (Math.abs(ball.position.z - pitchZ) < 1.5 && Math.abs(ball.position.x) > 5.05 && Math.abs(ball.position.x) < 6.4) {
      progress.goals += 1;
      progress.coins += 15;
      progress.xp += 20;
      saveAll();
      updateHUD();
      spawnFirework(ball.position.x, 2.0, pitchZ);
      showToast("⚽ GOAL!! +15 코인 · +20 XP 🎉");
      ball.position.set(0, 1.2, pitchZ);
      ballState.vx = 0; ballState.vz = 0; ballState.vy = 2.0;
    }

    // Fireworks update
    for (let i = fireworks.length - 1; i >= 0; i--) {
      const fw = fireworks[i];
      fw.life -= dt;
      fw.mesh.position.x += fw.vx * dt;
      fw.mesh.position.y += fw.vy * dt;
      fw.mesh.position.z += fw.vz * dt;
      fw.vy -= 7.5 * dt;
      fw.mesh.scale.setScalar(Math.max(0.01, fw.life));
      if (fw.life <= 0) {
        scene.remove(fw.mesh);
        fireworks.splice(i, 1);
      }
    }

    if (chatTimer > 0) {
      chatTimer -= dt;
      if (chatTimer <= 0) playerLbl.bubble.style.display = "none";
    }

    // Camera
    if (!entered) {
      // Live close-up avatar preview above bottom-sheet!
      previewAngle += dt * 0.42;
      const px0 = playerObj.root.position.x, pz0 = playerObj.root.position.z;
      const camX = px0 + Math.sin(previewAngle) * 3.8;
      const camZ = pz0 + Math.cos(previewAngle) * 3.8;
      camera.position.set(camX, 1.95, camZ);
      camera.lookAt(px0, 0.45, pz0);
    } else {
      const tx = playerObj.root.position.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
      const ty = playerObj.root.position.y + 1.5 + Math.sin(camPitch) * camDist;
      const tz = playerObj.root.position.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist;
      camera.position.x += (tx - camera.position.x) * Math.min(1, dt * 8);
      camera.position.y += (ty - camera.position.y) * Math.min(1, dt * 8);
      camera.position.z += (tz - camera.position.z) * Math.min(1, dt * 8);
      camera.lookAt(playerObj.root.position.x, playerObj.root.position.y + 1.2, playerObj.root.position.z);
    }

    renderer.render(scene, camera);

    // Remote players smooth lerp & labels (multiplayer.js hook)
    if (window.__CAMP_TICK__) window.__CAMP_TICK__(dt, elapsed);

    // Floating labels
    if (entered) {
      playerLbl.anchor.style.display = "flex";
      placeLabel(playerObj.root.position.x, playerObj.root.position.y + 2.15, playerObj.root.position.z, playerLbl);
    } else {
      playerLbl.anchor.style.display = "none";
    }
    npcObjs.forEach(o => {
      if (o.m.root.visible) placeLabel(o.d.x, 2.05, o.d.z, o.lbl);
      else o.lbl.anchor.style.opacity = "0";
    });
    spotLabels.forEach(s => placeLabel(s.x, s.y, s.z, s.lbl));
  }

  // ---- Bridge for Stage 3 Supabase Multiplayer ----
  window.__CAMP__ = {
    getState: () => ({
      entered,
      x: playerObj.root.position.x,
      y: playerObj.root.position.y,
      z: playerObj.root.position.z,
      rot: playerObj.root.rotation.y,
      waving: waveTimer > 0,
      chat: chatTimer > 0 ? chatText : "",
      profile: Object.assign({}, profile),
      progress: Object.assign({}, progress),
      score: getScore()
    }),
    scene,
    buildCharacter,
    mkLabel,
    placeLabel,
    showToast,
    setNotes: (list) => { notes = list; renderNotes(); },
    addFireLogs: (n) => { progress.fireLevelLogs = Math.max(progress.fireLevelLogs, n); fireBoost = 1.0; },
    hideExampleNPCs: () => {
      npcObjs.forEach(o => {
        o.m.root.visible = false;
        o.lbl.anchor.style.opacity = "0";
      });
    },
    setRemoteRankings: (rows) => { window.__REMOTE_RANKINGS__ = rows; }
  };

  requestAnimationFrame(animate);
})();
