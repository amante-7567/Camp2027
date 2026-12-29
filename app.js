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
  // v5.1: 닉네임 정규화(공백 trim + 소문자 + 연속 공백 1칸) — 순위 중복 제거용
  function normNickKey(s) {
    return String(s == null ? "" : s).trim().toLowerCase().replace(/\s+/g, " ");
  }
  // v5.1: 같은 닉네임(정규화 기준) 중복 행을 점수·최신순으로 1개만 남김
  function dedupeRankings(rows) {
    const map = new Map();
    (rows || []).forEach(function (r) {
      if (!r) return;
      const key = normNickKey(r.name) || "?";
      const prev = map.get(key);
      if (!prev) { map.set(key, r); return; }
      const ps = Number(prev.score) || 0, cs = Number(r.score) || 0;
      const pt = Date.parse(prev.updated_at || "") || 0, ct = Date.parse(r.updated_at || "") || 0;
      if (cs > ps || (cs === ps && ct > pt)) map.set(key, r);
    });
    return Array.from(map.values());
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
  // 0-B. v6.5: Web Audio API 무용량 합성 효과음 5종 + [🔊/🔇] 토글
  //   - 외부 MP3 없이 순수 AudioContext 합성 (오디오 컨텍스트는 첫 클릭/입장 시 지연 생성)
  //   - AudioContext 미지원 환경(Node/헤드리스)에서도 안전하게 no-op
  //   - 토글 상태는 localStorage(camp_v65_sound)에 저장
  // =========================================================
  const SOUND_STORE_KEY = "camp_v65_sound";
  let soundEnabled = true;
  try { const sv = localStorage.getItem(SOUND_STORE_KEY); if (sv !== null) soundEnabled = (sv !== "0"); } catch (e) {}
  let audioCtx = null;
  const soundStats = { ctxCreated: 0, chop: 0, bite: 0, fanfare: 0, kick: 0, goal: 0, firework: 0, click: 0, coin: 0, lastChopFreq: 0, tones: 0,
    // v7.0: 미니게임 허브 효과음 (회피/아이템/방패/뿅망치/감점/점프/슬라이드/파워업/종료/신기록)
    dodge: 0, item: 0, shield: 0, hammer: 0, penalty: 0, jump: 0, slide: 0, powerup: 0, gameover: 0, newrecord: 0,
    // v7.2: 시작 카운트다운 효과음 (3·2·1 삑 / GO!)
    countdown: 0, go: 0,
    // v8.3: 🪙 동전치기 효과음 (튕기기/미끄러짐/안착/퍼펙트/낙하)
    coinFlick: 0, cfSlide: 0, cfLand: 0, cfPerfect: 0, cfFall: 0,
    // v8.5: 🧤 프리킥 골키퍼 선방 효과음 + 🛝 방방이 바운스 효과음
    save: 0, boing: 0 };
  function getAudioCtor() {
    try { return (typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext)) || null; } catch (e) { return null; }
  }
  function ensureAudioContext() {
    if (audioCtx) {
      try { if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") audioCtx.resume(); } catch (e) {}
      return audioCtx;
    }
    const Ctor = getAudioCtor();
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
      soundStats.ctxCreated += 1;
      if (audioCtx && audioCtx.state === "suspended" && typeof audioCtx.resume === "function") { try { audioCtx.resume(); } catch (e) {} }
    } catch (e) { audioCtx = null; }
    return audioCtx;
  }
  function playTone(freq, startAt, dur, wave, vol, slideTo) {
    const ctx = audioCtx;
    if (!ctx) return false;
    try {
      const t0 = (typeof ctx.currentTime === "number" ? ctx.currentTime : 0) + startAt;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave || "sine";
      if (osc.frequency) {
        if (typeof osc.frequency.setValueAtTime === "function") osc.frequency.setValueAtTime(freq, t0);
        else osc.frequency.value = freq;
        if (slideTo && typeof osc.frequency.exponentialRampToValueAtTime === "function") osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      }
      if (gain.gain) {
        if (typeof gain.gain.setValueAtTime === "function") gain.gain.setValueAtTime(vol, t0);
        if (typeof gain.gain.exponentialRampToValueAtTime === "function") gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      }
      if (typeof osc.connect === "function") osc.connect(gain);
      if (typeof gain.connect === "function") gain.connect(ctx.destination);
      if (typeof osc.start === "function") osc.start(t0);
      if (typeof osc.stop === "function") osc.stop(t0 + dur + 0.02);
      soundStats.tones += 1;
      return true;
    } catch (e) { return false; }
  }
  // 5종 합성음: chop(탁!) · bite(띠링 2연타) · fanfare(도미솔도) · kick/goal/firework(퍽!/펑!) · click/coin(띡/짤랑)
  function sfx(name, opts) {
    opts = opts || {};
    if (!soundEnabled) return false;
    if (soundStats[name] !== undefined) soundStats[name] += 1;
    const ctx = ensureAudioContext();
    if (!ctx) return true; // no-op (AudioContext 없는 환경에서도 안전)
    try {
      if (name === "chop") {
        const combo = Math.max(0, Math.min(30, Number(opts.combo) || 0));
        const f = 170 + combo * 8; // 콤보가 오를수록 음높이 미세 상승
        soundStats.lastChopFreq = f;
        playTone(f, 0, 0.075, "square", 0.22, f * 0.6);
        playTone(f * 0.5, 0, 0.11, "sine", 0.2);
      } else if (name === "bite") {
        playTone(1318.5, 0, 0.1, "triangle", 0.26);
        playTone(1760, 0.11, 0.13, "triangle", 0.26);
      } else if (name === "fanfare") {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { playTone(f, i * 0.085, 0.17, "triangle", 0.24); });
      } else if (name === "kick") {
        playTone(170, 0, 0.14, "sine", 0.5, 48);
        playTone(95, 0, 0.18, "square", 0.16, 40);
      } else if (name === "goal") {
        playTone(110, 0, 0.32, "sawtooth", 0.3, 38);
        playTone(880, 0.02, 0.22, "triangle", 0.16, 1320);
      } else if (name === "firework") {
        playTone(120, 0, 0.34, "sawtooth", 0.3, 36);
        playTone(1400, 0.03, 0.06, "square", 0.1, 600);
        playTone(1000, 0.1, 0.06, "square", 0.08, 400);
      } else if (name === "click") {
        playTone(660, 0, 0.03, "square", 0.06);
      } else if (name === "coin") {
        playTone(1318.5, 0, 0.055, "sine", 0.2);
        playTone(1760, 0.055, 0.09, "sine", 0.2);
      // ---- v7.0: 미니게임 허브 효과음 (기존 Sound 시스템 + camp_v65_sound 음소거 토글 그대로 사용) ----
      } else if (name === "dodge") {
        playTone(520, 0, 0.06, "sine", 0.09, 860);            // 회피: 스르륵 지나감
      } else if (name === "item") {
        playTone(1046.5, 0, 0.06, "triangle", 0.2);           // 아이템 획득: 반짝
        playTone(1568, 0.06, 0.09, "triangle", 0.2);
      } else if (name === "shield") {
        playTone(240, 0, 0.12, "square", 0.2, 150);           // 방패: 퍽! 막음
        playTone(880, 0.02, 0.12, "triangle", 0.16, 1200);
      } else if (name === "hammer") {
        playTone(520, 0, 0.045, "square", 0.26, 180);         // 뿅망치: 뿅!
        playTone(180, 0.01, 0.09, "sine", 0.24, 70);
      } else if (name === "penalty") {
        playTone(330, 0, 0.09, "sawtooth", 0.2, 220);         // 감점: 뿌우
        playTone(196, 0.09, 0.14, "sawtooth", 0.2, 110);
      } else if (name === "jump") {
        playTone(420, 0, 0.09, "square", 0.14, 780);          // 점프: 퐁
      } else if (name === "slide") {
        playTone(300, 0, 0.1, "sine", 0.16, 120);             // 슬라이드: 슈우
      } else if (name === "powerup") {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { playTone(f, i * 0.055, 0.1, "square", 0.15); }); // 파워업: 상승 아르페지오
      } else if (name === "gameover") {
        [523.25, 415.3, 329.6, 261.6].forEach(function (f, i) { playTone(f, i * 0.1, 0.16, "triangle", 0.22); }); // 종료: 내려가는 4음
      } else if (name === "newrecord") {
        [783.99, 987.77, 1174.66, 1567.98].forEach(function (f, i) { playTone(f, i * 0.075, 0.16, "triangle", 0.24); }); // 신기록: 팡파레
      // ---- v7.2: 시작 카운트다운 효과음 ----
      } else if (name === "countdown") {
        playTone(660, 0, 0.08, "square", 0.18);               // 3·2·1: 삑
      } else if (name === "go") {
        playTone(880, 0, 0.09, "square", 0.2);                // GO!: 띠링
        playTone(1320, 0.07, 0.16, "triangle", 0.22);
      // ---- v8.3: 🪙 동전치기 효과음 (기존 [🔊/🔇] 음소거 토글 그대로 존중) ----
      } else if (name === "coinFlick") {
        playTone(660, 0, 0.05, "square", 0.22, 1180);        // 동전 튕기기: 찝!
        playTone(1320, 0.045, 0.09, "triangle", 0.18);
      } else if (name === "cfSlide") {
        playTone(420, 0, 0.42, "sine", 0.12, 150);           // 테이블 미끄러짐: 스르르
        playTone(840, 0.08, 0.28, "triangle", 0.05, 300);
      } else if (name === "cfLand") {
        playTone(784, 0, 0.08, "triangle", 0.22);            // 안착: 텅!
        playTone(988, 0.07, 0.14, "triangle", 0.22);
      } else if (name === "cfPerfect") {
        [784, 988, 1175, 1568].forEach(function (f, i) { playTone(f, i * 0.065, 0.15, "triangle", 0.24); }); // 퍼펙트: 팡파레
        playTone(1319, 0.27, 0.22, "sine", 0.2);
      } else if (name === "cfFall") {
        playTone(880, 0, 0.36, "sine", 0.22, 160);          // 낙하: 쿵- 떨어지는 휘슬
        playTone(220, 0.34, 0.16, "square", 0.16, 90);
      // ---- v8.5: 🧤 프리킥 골키퍼 선방 효과음 (묵직한 장갑 퍽! + 튕김) ----
      } else if (name === "save") {
        playTone(260, 0, 0.11, "square", 0.28, 140);        // 장갑에 막힘: 퍽!
        playTone(760, 0.04, 0.14, "triangle", 0.18, 420);   // 공이 튕겨 나감
      // ---- v8.5: 🛝 방방이 바운스 효과음 (통통 튀는 물방울 같은 슬라이드 — 바운스마다 살짝 올라가는 음) ----
      } else if (name === "boing") {
        const bn = Math.max(1, Number(opts.bounce) || 1);
        const bf = 230 + Math.min(6, bn) * 20;
        playTone(bf, 0, 0.17, "sine", 0.34, bf * 2.6);
        playTone(bf * 1.5, 0.03, 0.1, "triangle", 0.14, bf * 2.2);
      }
    } catch (e) {}
    return true;
  }
  function renderSoundToggle() {
    const b = document.getElementById("sound-toggle-btn");
    if (!b) return;
    b.textContent = soundEnabled ? "🔊 효과음 켜짐" : "🔇 효과음 꺼짐";
    b.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
    b.classList.toggle("off", !soundEnabled);
  }
  function toggleSound(force) {
    soundEnabled = (force === undefined) ? !soundEnabled : !!force;
    try { localStorage.setItem(SOUND_STORE_KEY, soundEnabled ? "1" : "0"); } catch (e) {}
    renderSoundToggle();
    return soundEnabled;
  }

  // =========================================================
  // 1. Palettes & Data (v5 · 🐑 동글동글 아기자기 양)
  // =========================================================
  // v5: 원클릭 프리셋 (세부 옵션은 접힌 [⚙️ 세부 꾸미기] 안에)
  const SHEEP_PRESETS = [
    { id: "camp", name: "캠핑룩", emoji: "🏕️", cfg: { woolIdx: 1, faceToneIdx: 1, hornHat: "camp_hat", glasses: "none", neck: "scarf_red", face: "smile", accentIdx: 0 } },
    { id: "hipster", name: "힙스터", emoji: "😎", cfg: { woolIdx: 7, faceToneIdx: 2, hornHat: "beanie", glasses: "sun", neck: "bandana", face: "sleepy", accentIdx: 4 } },
    { id: "gentleman", name: "신사양", emoji: "🎩", cfg: { woolIdx: 0, faceToneIdx: 0, hornHat: "gold_horn", glasses: "brow", neck: "necktie", face: "smile", accentIdx: 1 } },
    { id: "pastel", name: "파스텔", emoji: "🍬", cfg: { woolIdx: 2, faceToneIdx: 0, hornHat: "ribbon", glasses: "heart", neck: "flower_lei", face: "wink", accentIdx: 5 } },
    { id: "adventurer", name: "모험가", emoji: "🧭", cfg: { woolIdx: 3, faceToneIdx: 2, hornHat: "baby_horn", glasses: "round", neck: "bell", face: "wow", accentIdx: 2 } },
    { id: "fluffcream", name: "복슬크림", emoji: "🧸", cfg: { woolIdx: 1, faceToneIdx: 1, hornHat: "flower_hat", glasses: "none", neck: "scarf_mint", face: "smile", accentIdx: 3 } }
  ];

  // v5: 팀 컬러 (축구장 A/B팀 발판)
  const TEAMS = {
    A: { id: "A", name: "A팀", label: "A팀(빨강)", colorHex: 0xff4d5a, css: "#ff4d5a", chipClass: "team-a", nickClass: "nick-team-a" },
    B: { id: "B", name: "B팀", label: "B팀(파랑)", colorHex: 0x3b82f6, css: "#3b82f6", chipClass: "team-b", nickClass: "nick-team-b" }
  };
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

  // 텐트 등급: Lv.1 ~ Lv.20 고정 구간 + Lv.21+ 무한 레벨업 (cost = 그 레벨에 도달하는 데 드는 코인)
  //   v7.4: Lv.6~7 오라 각성 · Lv.8~9 캠핑장 전설 · Lv.10~14 신화 구간 · Lv.15~19 초월 구간 · Lv.20+ 최상위 무한 구간
  const TENT_TIERS = [
    { lv: 1, name: "Lv.1 기본 텐트", title: "새싹 캠퍼", desc: "작고 아늑한 시작 텐트예요.", color: "#9fb3c8", cost: 0 },
    { lv: 2, name: "Lv.2 가랜드 전구", title: "전구 수집가", desc: "밤에 반짝이는 전구 줄이 텐트를 감쌌어요!", color: "#ffb347", cost: 60 },
    { lv: 3, name: "Lv.3 별빛 글램핑", title: "별빛 글램퍼", desc: "별 장식과 러그가 있는 대형 글램핑 텐트!", color: "#ffe066", cost: 140 },
    { lv: 4, name: "Lv.4 나무 데크·테라스", title: "테라스 마스터", desc: "나무 데크와 난간, 계단이 딸린 테라스 텐트!", color: "#4ade80", cost: 260 },
    { lv: 5, name: "Lv.5 통나무 오두막", title: "오두막 주인", desc: "창문에 불이 켜진 진짜 통나무 오두막이에요!", color: "#a78bfa", cost: 460 },
    { lv: 6, name: "Lv.6 오라 텐트", title: "오라 각성자", desc: "빛나는 오라 링과 회전하는 별빛 파티클, 은은한 바닥 글로우가 생겼어요!", color: "#38bdf8", cost: 700 },
    { lv: 7, name: "Lv.7 별빛 지배자", title: "별빛 지배자", desc: "더 선명한 오라와 촘촘해진 별빛 파티클이 감싸요!", color: "#f472b6", cost: 950 },
    { lv: 8, name: "Lv.8 캠핑장 전설", title: "캠핑장 전설", desc: "역회전 룬 링과 황금 등불·깃발이 어우러진 전설의 텐트!", color: "#fb923c", cost: 1300 },
    { lv: 9, name: "Lv.9 황금 전설", title: "황금 전설", desc: "한층 커진 쌍오라와 황금 장식이 캠핑장을 환하게 밝혀요!", color: "#facc15", cost: 1800 },
    { lv: 10, name: "Lv.10 신화의 빛기둥", title: "신화의 수호자", desc: "하늘로 뻗는 빛기둥과 황금 왕관이 떠오르는 신화 구간 시작!", color: "#c084fc", cost: 2550 },
    { lv: 11, name: "Lv.11 별빛 신화", title: "별빛 신화", desc: "빛기둥과 왕관이 더 선명해지고 포인트 라이트가 은은히 번져요.", color: "#a78bfa", cost: 3550 },
    { lv: 12, name: "Lv.12 은하 신화", title: "은하 신화", desc: "황금 왕관과 빛기둥이 한층 웅장해진 신화 텐트!", color: "#8b5cf6", cost: 5000 },
    { lv: 13, name: "Lv.13 천상 신화", title: "천상 신화", desc: "은은한 왕관 광채가 밤하늘 위로 이어져요.", color: "#818cf8", cost: 7000 },
    { lv: 14, name: "Lv.14 신화의 정점", title: "신화의 정점", desc: "빛기둥과 황금 왕관이 완성된 신화 구간의 정점!", color: "#60a5fa", cost: 9800 },
    { lv: 15, name: "Lv.15 초월의 별자리", title: "초월의 별자리", desc: "다중 헤일로와 별자리 링, 바닥 파동과 오로라 빛기둥이 피어나요!", color: "#22d3ee", cost: 13700 },
    { lv: 16, name: "Lv.16 오로라 초월자", title: "오로라 초월자", desc: "오로라 빛기둥과 별자리 헤일로가 밤하늘을 물들여요.", color: "#2dd4bf", cost: 19200 },
    { lv: 17, name: "Lv.17 별바다 초월자", title: "별바다 초월자", desc: "겹겹의 헤일로와 퍼지는 파동이 별바다처럼 번져요.", color: "#34d399", cost: 26850 },
    { lv: 18, name: "Lv.18 우주 초월자", title: "우주 초월자", desc: "초월 구간이 깊어질수록 별자리 링이 더 풍성해져요.", color: "#38bdf8", cost: 37500 },
    { lv: 19, name: "Lv.19 초월의 왕", title: "초월의 왕", desc: "초월 구간의 마지막 — 오로라와 별자리가 완전히 피어났어요!", color: "#818cf8", cost: 52650 },
    { lv: 20, name: "Lv.20 캠핑 신화왕", title: "캠핑 신화왕", desc: "이중 빛기둥과 황금 후광이 감도는 최상위 무한 구간 돌입!", color: "#fde047", cost: 73700 }
  ];
  const EXTRA_TENT_TITLES = ["무한 신화왕", "우주 초월신", "영원의 별빛 군주"];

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
    const title = EXTRA_TENT_TITLES[(n - 20) % EXTRA_TENT_TITLES.length];
    return {
      lv: n,
      name: "Lv." + n + " " + title,
      title: title,
      desc: "최상위 무한 구간! 레벨이 오를수록 이중 빛기둥·황금 후광·별자리가 더 웅장해져요.",
      color: hslCss(hue, 85, 66),
      cost: upgradeCostTo(n)
    };
  }
  // v7.4: scaleForLv 상한 유지 (Lv.14+ 2.115 고정) — 마당(반경 5.0)·콜라이더(r = 1.5×scale ≤ 3.17) 침범 방지
  const TENT_SCALE_MAX = 1.62 + 9 * 0.055; // 2.115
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

  // =========================================================
  // v6.0: 연못 낚시 대확장 → 3개 카테고리 · 38종 도감
  //   🐟 어류 16종 / ✨ 희귀 생물 8종 / 🤣 황당 쓰레기·보물 14종
  //   time: "day"(낮/노을 전용) | "night"(밤 전용) | "both"(밤낮 공통)
  //   prob = 시간대별 가중치 (day 합계 1000 · night 합계 1000 · 비율 계산으로 정확히 동작)
  //   기존 16종 id(pirami·bungeo·ingeo·mikkuraji·leaf·can·trout·catfish·eel·sock·shoe·goldcarp·shrimp·compass·goldboot·legendcat) 모두 유지!
  // =========================================================
  const FISH_GRADES = {
    common: { id: "common", name: "일반", color: "#cbd5e1", css: "#cbd5e1", textColor: "#1b1f2a" },
    uncommon: { id: "uncommon", name: "고급", color: "#4ade80", css: "#4ade80", textColor: "#0d2a1f" },
    rare: { id: "rare", name: "희귀", color: "#60a5fa", css: "#60a5fa", textColor: "#0b1a33" },
    legend: { id: "legend", name: "전설", color: "#fbbf24", css: "#fbbf24", textColor: "#2b1d00" }
  };
  const FISH_CATEGORIES = {
    fish: { id: "fish", name: "🐟 어류", label: "어류", icon: "🐟" },
    rare: { id: "rare", name: "✨ 희귀", label: "희귀 생물", icon: "✨" },
    trash: { id: "trash", name: "🤣 쓰레기·보물", label: "쓰레기·보물", icon: "🤣" }
  };
  const FISH_DEX = [
    // ---- 🐟 어류 (16종) ----
    { id: "pirami", cat: "fish", name: "피라미", grade: "common", icon: "🐟", min: 8, max: 18, coins: 6, xp: 8, prob: 130, time: "day", desc: "냇가의 개구쟁이! 잽싸게 도망다녀요." },
    { id: "bungeo", cat: "fish", name: "붕어", grade: "common", icon: "🐠", min: 15, max: 30, coins: 8, xp: 10, prob: 120, time: "day", desc: "연못의 터줏대감 붕어 예요." },
    { id: "ingeo", cat: "fish", name: "잉어", grade: "common", icon: "🎏", min: 28, max: 55, coins: 12, xp: 14, prob: 100, time: "day", desc: "힘 좋은 잉어! 끌어올릴 때 묵직해요." },
    { id: "mikkuraji", cat: "fish", name: "미꾸라지", grade: "common", icon: "🪱", min: 8, max: 16, coins: 5, xp: 7, prob: 80, time: "day", desc: "미끌미끌! 손에서 자꾸 빠져나가요." },
    { id: "songsari", cat: "fish", name: "송사리", grade: "common", icon: "🐟", min: 5, max: 11, coins: 5, xp: 6, prob: 90, time: "day", desc: "떼로 헤엄치는 작고 귀여운 송사리." },
    { id: "bingeo", cat: "fish", name: "빙어", grade: "common", icon: "🐟", min: 7, max: 14, coins: 7, xp: 9, prob: 63, time: "day", desc: "반짝반짝 은빛 빙어! 오늘따라 유난히 차가워요." },
    { id: "trout", cat: "fish", name: "무지개송어", grade: "uncommon", icon: "🐡", min: 30, max: 52, coins: 20, xp: 22, prob: 65, time: "day", desc: "비늘에 무지개빛이 번쩍이는 송어!" },
    { id: "catfish", cat: "fish", name: "메기", grade: "uncommon", icon: "🐟", min: 35, max: 68, coins: 24, xp: 26, prob: 40, time: "day", desc: "수염이 멋진 메기 아저씨." },
    { id: "gamulchi", cat: "fish", name: "가물치", grade: "uncommon", icon: "🐍", min: 40, max: 75, coins: 28, xp: 30, prob: 25, time: "day", desc: "연못의 숨은 포식자 가물치! 눈빛이 매서워요." },
    { id: "goldcarp", cat: "fish", name: "황금 잉어", grade: "rare", icon: "✨", min: 55, max: 92, coins: 50, xp: 55, prob: 10, time: "day", desc: "온몸이 황금빛! 보기만 해도 복이 와요." },
    { id: "kingbungeo", cat: "fish", name: "대왕 붕어", grade: "rare", icon: "🐠", min: 60, max: 98, coins: 65, xp: 70, prob: 5, time: "day", desc: "연못을 접수한 대왕 붕어! 두 팔로 겨우 안아요." },
    { id: "eel", cat: "fish", name: "밤낚시 장어", grade: "uncommon", icon: "🐍", min: 40, max: 80, coins: 30, xp: 32, prob: 250, time: "night", desc: "달이 뜨면 나오는 꼬물꼬물 밤낚시 장어! 힘이 장사예요." },
    { id: "fireflybass", cat: "fish", name: "반딧불이 쏘가리", grade: "rare", icon: "✨", min: 30, max: 58, coins: 55, xp: 58, prob: 150, time: "night", desc: "반딧불처럼 몸이 반짝이는 야행성 쏘가리!" },
    { id: "glowloach", cat: "fish", name: "야광 미꾸라지", grade: "uncommon", icon: "🪱", min: 12, max: 22, coins: 22, xp: 26, prob: 200, time: "night", desc: "어둠 속에서 초록빛으로 빛나는 야광 미꾸라지!" },
    { id: "mooncatfish", cat: "fish", name: "달빛 메기", grade: "rare", icon: "🌙", min: 45, max: 85, coins: 60, xp: 64, prob: 105, time: "night", desc: "달빛을 머금은 은은한 메기. 밤 연못의 주인공!" },
    { id: "mooncarp", cat: "fish", name: "전설의 달빛 잉어", grade: "legend", icon: "🌙", min: 110, max: 160, coins: 160, xp: 160, prob: 5, time: "night", desc: "밤 연못 깊은 곳에 산다는 전설의 달빛 잉어! 0.5%의 주인공." },
    // ---- ✨ 희귀 생물 (8종) ----
    { id: "shrimp", cat: "rare", name: "왕새우", grade: "rare", icon: "🦐", min: 18, max: 32, coins: 44, xp: 48, prob: 10, time: "day", desc: "집게가 커다란 왕새우. 바비큐용은 아니에요!" },
    { id: "rivcrab", cat: "rare", name: "민물 게", grade: "rare", icon: "🦀", min: 10, max: 20, coins: 46, xp: 50, prob: 7, time: "day", desc: "옆으로 사뿐사뿐 걷는 연못 민물 게." },
    { id: "babyturtle", cat: "rare", name: "거북이 아기", grade: "rare", icon: "🐢", min: 12, max: 25, coins: 50, xp: 54, prob: 5, time: "day", desc: "느긋느긋 아기 거북이. 만지면 목을 쏙 숨겨요." },
    { id: "pearlclam", cat: "rare", name: "진주 조개", grade: "rare", icon: "🦪", min: 8, max: 16, coins: 60, xp: 64, prob: 3, time: "day", desc: "입을 벌리면 반짝이는 진주가 들어 있어요!" },
    { id: "kinggoldcarp", cat: "rare", name: "황금 잉어 왕", grade: "legend", icon: "👑", min: 90, max: 130, coins: 180, xp: 180, prob: 5, time: "day", desc: "황금 잉어들의 왕! 0.5% 확률의 연못 지배자." },
    { id: "moonjelly", cat: "rare", name: "달빛 해파리", grade: "rare", icon: "🪼", min: 15, max: 35, coins: 58, xp: 62, prob: 25, time: "night", desc: "밤이 되면 연못에 나타나는 신비한 달빛 해파리." },
    { id: "starshrimp", cat: "rare", name: "별빛 새우", grade: "rare", icon: "✨", min: 12, max: 24, coins: 62, xp: 66, prob: 18, time: "night", desc: "별가루를 뿌린 듯 반짝이는 별빛 새우!" },
    { id: "legendcat", cat: "rare", name: "전설의 메기", grade: "legend", icon: "🐉", min: 120, max: 180, coins: 150, xp: 150, prob: 5, time: "night", desc: "연못 깊은 곳에 산다는 전설의 메기! 0.5%의 주인공." },
    // ---- 🤣 황당 쓰레기·보물 (14종 · 밤낮 공통) ----
    { id: "leaf", cat: "trash", name: "젖은 낙엽", grade: "common", icon: "🍂", min: 4, max: 10, coins: 1, xp: 3, prob: 40, time: "both", desc: "가을 냄새 솔솔~ 낚은 건 낙엽이에요." },
    { id: "can", cat: "trash", name: "빈 캔", grade: "common", icon: "🥫", min: 6, max: 12, coins: 1, xp: 3, prob: 35, time: "both", desc: "누군가 버린 빈 캔... 그래도 분리수거 완료!" },
    { id: "soju", cat: "trash", name: "빈 소주병", grade: "common", icon: "🍾", min: 10, max: 18, coins: 2, xp: 4, prob: 23, time: "both", desc: "어젯밤 불멍의 흔적... 빈 소주병이 낚였어요." },
    { id: "dentedpot", cat: "trash", name: "찌그러진 냄비", grade: "common", icon: "🥘", min: 12, max: 20, coins: 2, xp: 4, prob: 18, time: "both", desc: "라면 끓이다 실수한 찌그러진 냄비. 아쉬워~" },
    { id: "oddsock", cat: "trash", name: "잃어버린 양말 한 짝", grade: "common", icon: "🧦", min: 8, max: 14, coins: 2, xp: 5, prob: 15, time: "both", desc: "그 짝은 대체 어디로 갔을까? 잃어버린 양말 한 짝." },
    { id: "sock", cat: "trash", name: "낡은 양말", grade: "uncommon", icon: "🧦", min: 15, max: 30, coins: 3, xp: 7, prob: 22, time: "both", desc: "한 짝만 나온 낡은 양말. 누구 거지?" },
    { id: "shoe", cat: "trash", name: "깨진 고무신", grade: "uncommon", icon: "🥿", min: 18, max: 28, coins: 3, xp: 7, prob: 18, time: "both", desc: "짝짝이 고무신. 옛날 이야기가 담긴 듯." },
    { id: "slipper", cat: "trash", name: "친구가 잃어버린 슬리퍼", grade: "uncommon", icon: "🩴", min: 22, max: 28, coins: 6, xp: 10, prob: 25, time: "both", desc: "아까 텐트 앞에 두고 온 그 슬리퍼! 친구가 난리 났어요." },
    { id: "rustlantern", cat: "trash", name: "녹슨 캠핑 랜턴", grade: "uncommon", icon: "🔦", min: 18, max: 30, coins: 12, xp: 14, prob: 12, time: "both", desc: "녹슬었지만 아직 불이 들어오는 캠핑 랜턴. 반짝!" },
    { id: "wetphone", cat: "trash", name: "물에 젖은 휴대폰", grade: "uncommon", icon: "📱", min: 12, max: 16, coins: 15, xp: 18, prob: 10, time: "both", desc: "누가 연못에 빠뜨린 휴대폰... 쌀밥에 넣어 두세요." },
    { id: "compass", cat: "trash", name: "오래된 나침반", grade: "rare", icon: "🧭", min: 8, max: 14, coins: 40, xp: 45, prob: 8, time: "both", desc: "바늘은 아직 북쪽을 가리켜요. 보물지도 냄새?" },
    { id: "wet50000", cat: "trash", name: "젖은 5만원권", grade: "rare", icon: "💵", min: 14, max: 18, coins: 50, xp: 55, prob: 6, time: "both", desc: "물에 불었어도 5만원은 5만원! 펴서 말려 쓰면 돼요." },
    { id: "goldboot", cat: "trash", name: "황금 장화", grade: "legend", icon: "🥾", min: 28, max: 34, coins: 150, xp: 150, prob: 5, time: "both", desc: "어부의 전설! 0.5% 확률의 황금 장화예요." },
    { id: "goldwool", cat: "trash", name: "황금 양털", grade: "legend", icon: "🐑", min: 20, max: 26, coins: 150, xp: 150, prob: 5, time: "both", desc: "양들이 빠뜨린 황금 양털! 0.5% 확률의 보물이에요." }
  ];
  function fishEligibleFor(f, period) {
    return f.time === "both" || f.time === period;
  }
  function fishPoolFor(period) {
    return FISH_DEX.filter(function (f) { return fishEligibleFor(f, period); });
  }
  function fishProbSum(period) {
    const p = period || "day";
    return fishPoolFor(p).reduce(function (a, f) { return a + f.prob; }, 0);
  }
  const FISH_RARITY_THRESHOLD = { common: 0, uncommon: 1, rare: 2, legend: 3 };
  function fishById(id) {
    return FISH_DEX.find(function (f) { return f.id === id; }) || null;
  }
  function dexCollectedCount() {
    if (!progress || !progress.collection) return 0;
    let n = 0;
    FISH_DEX.forEach(function (f) { if (progress.collection[f.id] && progress.collection[f.id].count > 0) n += 1; });
    return n;
  }

  // =========================================================
  // v6.5: 380종 조합형 변종 도감 = 기본 어종 38종 × 변종 접두사 10종
  //   - 기존 collection(기본 38종 수집)은 '일반' 변종으로 자동 인정/보존
  //   - 새 수집 내역은 profile.__v4.variantDex = { [fishId]: { [prefixId]: true } } 로 가볍게 저장
  //   - weight 합 = 100 (일반 62.5 · 거대/미니 10 · 반짝이는 6 · 졸린 4 · 화난 3 · 얼어붙은 2 · 황금빛 1.2 · 고대의 0.8 · 무지개 0.5)
  // =========================================================
  const FISH_VARIANTS = [
    { id: "normal", name: "일반", glyph: "●", weight: 62.5, rare: false, sizeMul: 1.0, coinMul: 1.0, xpMul: 1.0, color: "#cbd5e1" },
    { id: "giant", name: "거대", glyph: "★", weight: 10, rare: false, sizeMul: 1.35, coinMul: 1.5, xpMul: 1.4, color: "#fb923c" },
    { id: "mini", name: "미니", glyph: "•", weight: 10, rare: false, sizeMul: 0.65, coinMul: 1.0, xpMul: 1.0, color: "#a7f3d0" },
    { id: "shiny", name: "반짝이는", glyph: "✦", weight: 6, rare: false, sizeMul: 1.0, coinMul: 1.3, xpMul: 1.3, color: "#f0abfc" },
    { id: "sleepy", name: "졸린", glyph: "z", weight: 4, rare: false, sizeMul: 0.9, coinMul: 1.1, xpMul: 1.1, color: "#93c5fd" },
    { id: "angry", name: "화난", glyph: "!", weight: 3, rare: false, sizeMul: 1.1, coinMul: 1.1, xpMul: 1.1, color: "#f87171" },
    { id: "frozen", name: "얼어붙은", glyph: "❄", weight: 2, rare: false, sizeMul: 1.0, coinMul: 1.2, xpMul: 1.2, color: "#67e8f9" },
    { id: "golden", name: "황금빛", glyph: "✧", weight: 1.2, rare: true, sizeMul: 1.15, coinMul: 2.0, xpMul: 2.0, color: "#fbbf24" },
    { id: "ancient", name: "고대의", glyph: "♛", weight: 0.8, rare: true, sizeMul: 1.25, coinMul: 2.2, xpMul: 2.2, color: "#a78bfa" },
    { id: "rainbow", name: "무지개", glyph: "✹", weight: 0.5, rare: true, sizeMul: 1.2, coinMul: 2.5, xpMul: 2.5, color: "#f472b6" }
  ];
  const VARIANT_TOTAL = FISH_VARIANTS.length; // 10
  const FISH_DEX_TOTAL = FISH_DEX.length * VARIANT_TOTAL; // 380
  function variantById(id) { return FISH_VARIANTS.find(function (v) { return v.id === id; }) || null; }
  function variantNameOf(v) { return (v && v.id !== "normal") ? (v.name + " ") : ""; }
  function fishDisplayName(fish, variant) { return variantNameOf(variant) + (fish ? fish.name : ""); }
  function isVariantCollected(fishId, variantId, prog) {
    const pr = prog || progress;
    if (!pr) return false;
    const vd = pr.variantDex;
    if (vd && vd[fishId] && vd[fishId][variantId]) return true;
    // 기존 collection 호환: 기본 어종을 한 번이라도 잡았으면 '일반' 변종으로 자동 인정
    if (variantId === "normal" && pr.collection && pr.collection[fishId] && pr.collection[fishId].count > 0) return true;
    return false;
  }
  function variantCollectedCount() {
    if (!progress) return 0;
    let n = 0;
    FISH_DEX.forEach(function (f) {
      FISH_VARIANTS.forEach(function (v) { if (isVariantCollected(f.id, v.id)) n += 1; });
    });
    return n;
  }

  // ---- v6.5: 4개 낚시 포인트 (낚시 모달 안 [포인트 이동] 탭) ----
  //   pond(연못·민물) = 표준 기준(가중치 1.0) · valley(계곡·급류) / deep(심해·바다) / secret(비밀 웅덩이) 특화
  const FISH_POINTS = [
    { id: "pond", name: "연못(민물)", short: "연못", icon: "🏞️", desc: "기본 민물 포인트 · 모든 어종이 고르게 출현해요." },
    { id: "valley", name: "계곡(급류)", short: "계곡", icon: "🏔️", desc: "무지개송어·반딧불이 쏘가리·장어↑ · 빠른 물살의 어류가 많이 나와요." },
    { id: "deep", name: "심해(바다)", short: "심해", icon: "🌊", desc: "해파리·왕새우·거북이·전설↑ · 깊은 바다의 희귀 생물이 쏟아져요." },
    { id: "secret", name: "비밀 웅덩이", short: "비밀", icon: "🗝️", desc: "황당 쓰레기·보물·전설·희귀 변종↑ · 아무도 모르는 숨은 포인트!" }
  ];
  const POINT_WEIGHT_MUL = {
    pond: {},
    valley: { trout: 3.0, fireflybass: 3.0, eel: 2.6, glowloach: 1.6, catfish: 1.6, gamulchi: 1.6, pirami: 1.6, bingeo: 1.6, songsari: 1.4, mooncatfish: 1.3, mooncarp: 0.9, ingeo: 0.8, bungeo: 0.6, mikkuraji: 0.6, goldcarp: 0.7, kingbungeo: 0.7, kinggoldcarp: 0.7, shrimp: 0.5, moonjelly: 0.35, babyturtle: 0.35, starshrimp: 0.35, pearlclam: 0.4, rivcrab: 0.4, goldboot: 0.6, goldwool: 0.5, wet50000: 0.6, compass: 0.7, leaf: 0.7, can: 0.7, soju: 0.7, dentedpot: 0.7, oddsock: 0.7, sock: 0.7, shoe: 0.6, slipper: 0.8, rustlantern: 0.8, wetphone: 0.8 },
    deep: { moonjelly: 3.2, shrimp: 3.0, babyturtle: 3.0, starshrimp: 2.8, pearlclam: 1.8, kinggoldcarp: 2.2, legendcat: 2.4, mooncarp: 2.0, goldcarp: 1.4, kingbungeo: 1.4, mooncatfish: 1.3, goldboot: 1.5, goldwool: 1.5, wet50000: 1.3, compass: 1.3, pirami: 0.35, bungeo: 0.4, mikkuraji: 0.4, songsari: 0.4, ingeo: 0.4, bingeo: 0.4, rivcrab: 0.5, trout: 0.5, catfish: 0.6, gamulchi: 0.6, fireflybass: 0.6, eel: 0.8, glowloach: 0.7 }
  };
  function pointById(id) { return FISH_POINTS.find(function (p) { return p.id === id; }) || FISH_POINTS[0]; }
  function pointMulFor(fish, pointId, pointVariant) {
    if (!fish) return 1;
    if (!pointId || pointId === "pond") return 1;
    if (pointId === "valley") return (POINT_WEIGHT_MUL.valley[fish.id] !== undefined) ? POINT_WEIGHT_MUL.valley[fish.id] : 1;
    if (pointId === "deep") return (POINT_WEIGHT_MUL.deep[fish.id] !== undefined) ? POINT_WEIGHT_MUL.deep[fish.id] : 1;
    if (pointId === "secret") {
      // 비밀 웅덩이: 황당 쓰레기·보물 ×2, 전설 등급 ↑, 희귀 등급 ↑, 일반 어류 ↓
      const special = { goldboot: 2.6, goldwool: 2.6, wet50000: 2.0, compass: 2.0, rustlantern: 1.8, slipper: 1.6, leaf: 1.2, can: 1.2, soju: 1.2, dentedpot: 1.2, oddsock: 1.2, sock: 1.2, shoe: 1.2, wetphone: 1.4 };
      if (special[fish.id] !== undefined) return special[fish.id];
      if (fish.grade === "legend") return 2.0;
      if (fish.grade === "rare") return 1.6;
      if (fish.cat === "trash") return 2.0;
      if (fish.cat === "rare") return 1.4;
      return 0.7;
    }
    return 1;
  }
  function pointRareVariantMul(pointId) { return pointId === "secret" ? 1.5 : 1; }

  // ---- v6.5: 미끼(떡밥) 상성 4종 ----
  const BAITS = [
    { id: "basic", icon: "🎣", name: "기본 미끼", short: "기본", cost: 0, unlimited: true, desc: "무료 · 무제한 · 기본 확률 그대로" },
    { id: "worm", icon: "🪱", name: "지렁이 미끼", short: "지렁이", biteMul: 1.3, desc: "어류(일반~고급) 입질 속도 +30% (입질 대기 시간 ÷1.3)" },
    { id: "shrimp", icon: "🦐", name: "새우 미끼", short: "새우", rareMul: 2, desc: "희귀·전설 어종 확률 2배" },
    { id: "golden", icon: "✨", name: "황금 떡밥", short: "황금 떡밥", legendMul: 3, rareVariantMul: 3, desc: "전설 확률 3배 & 희귀 변종 확률 3배 (황금 잉어 출몰 피버와 중첩!)" }
  ];
  function baitById(id) { return BAITS.find(function (b) { return b.id === id; }) || BAITS[0]; }
  function baitBiteMul(baitId) { const b = baitById(baitId); return b.biteMul || 1; }

  // ---- v6.5: 변종 도감 마일스톤 (10% / 25% / 50% / 100% = 38 / 95 / 190 / 380종) ----
  const VARIANT_MILESTONES = [
    { pct: 10, count: 38, title: "variant_collector", coins: 100, text: "칭호 [변종 콜렉터] 해금" },
    { pct: 25, count: 95, title: "variant_encyclopedia", coins: 200, text: "칭호 [낚시 백과사전] 해금" },
    { pct: 50, count: 190, title: "variant_explorer", coins: 400, text: "칭호 [심해의 탐험가] 해금" },
    { pct: 100, count: 380, title: "variant_god", coins: 1000, text: "칭호 [도감의 신] 해금" }
  ];
  function variantPct() { return Math.round(variantCollectedCount() / FISH_DEX_TOTAL * 1000) / 10; }

  // ---- v6.0: 낚싯대 3단계 (코인 소비처) ----
  const RODS = [
    { lv: 0, id: "bamboo", icon: "🎋", name: "대나무 낚싯대", cost: 0, biteMul: 1, desc: "기본 · 입질 속도 100% · 희귀 확률 기본" },
    { lv: 1, id: "carbon", icon: "🎣", name: "카본 낚싯대", cost: 120, biteMul: 1.25, desc: "입질 속도 +25% · 고급/희귀 확률 ↑" },
    { lv: 2, id: "gold", icon: "🏆", name: "황금 낚싯대", cost: 350, biteMul: 1.5, desc: "입질 속도 +50% · 희귀/전설 확률 대폭 ↑" }
  ];
  function rodInfo(lv) {
    const n = Math.max(0, Math.min(RODS.length - 1, Math.floor(Number(lv) || 0)));
    return RODS[n];
  }
  function fishWaitRange(rodLv, baitId) {
    const mul = rodInfo(rodLv).biteMul;
    const bMul = baitBiteMul(baitId);
    return { min: 1300 / (mul * bMul), max: 3700 / (mul * bMul), mul: mul, baitMul: bMul };
  }
  // 낚싯대 등급별 가중치 배수 [대나무, 카본, 황금] — 낮은 등급은 줄어 상대적으로 고급/희귀 확률 ↑
  const ROD_GRADE_MUL = {
    common: [1, 0.85, 0.6],
    uncommon: [1, 1.35, 1.6],
    rare: [1, 2.2, 4.5],
    legend: [1, 2.2, 6.0]
  };
  function fishGradeWeightMul(grade, rodLv, feverOn) {
    const r = Math.max(0, Math.min(2, Math.floor(Number(rodLv) || 0)));
    let m = (ROD_GRADE_MUL[grade] || ROD_GRADE_MUL.common)[r];
    if (feverOn && (grade === "rare" || grade === "legend")) m *= 5; // 황금 잉어 출몰: 전설/희귀 5배
    return m;
  }
  // v6.5: point(4개 포인트 가중치) · bait(미끼 상성)를 추가로 반영
  //   - point 미지정/"pond" = 기존 v6.0 기준 가중치 그대로(호환)
  //   - shrimp: 희귀·전설 등급 가중치 ×2
  //   - golden: 전설 등급 가중치 ×3 (피버 타임 5배와 곱연산 중첩 → 최대 ×15)
  //   - worm: 가중치 변화 없음(입질 속도 +30%만)
  function computeFishWeights(period, rodLv, feverOn, point, bait) {
    const out = {};
    const baitId = bait || "basic";
    fishPoolFor(period).forEach(function (f) {
      let w = f.prob * fishGradeWeightMul(f.grade, rodLv, feverOn);
      w *= pointMulFor(f, point || "pond");
      if (baitId === "shrimp" && (f.grade === "rare" || f.grade === "legend")) w *= 2;
      if (baitId === "golden" && f.grade === "legend") w *= 3;
      out[f.id] = w;
    });
    return out;
  }
  function rollFishDex(opts) {
    opts = opts || {};
    const period = opts.period || (typeof fishPeriodNow === "function" ? fishPeriodNow() : "day");
    const rodLv = (opts.rodLv !== undefined) ? opts.rodLv : (progress.rodLv || 0);
    const feverOn = (opts.fever !== undefined) ? !!opts.fever : (typeof fever !== "undefined" && fever && fever.type === "goldfish");
    const rnd = (opts.rnd !== undefined) ? opts.rnd : Math.random();
    const weights = computeFishWeights(period, rodLv, feverOn, opts.point, opts.bait);
    let total = 0;
    FISH_DEX.forEach(function (f) { if (weights[f.id] !== undefined) total += weights[f.id]; });
    let r = rnd * total;
    for (let i = 0; i < FISH_DEX.length; i++) {
      const f = FISH_DEX[i];
      const w = weights[f.id];
      if (w === undefined) continue;
      if (r < w) return f;
      r -= w;
    }
    for (let i = FISH_DEX.length - 1; i >= 0; i--) { if (weights[FISH_DEX[i].id] !== undefined) return FISH_DEX[i]; }
    return FISH_DEX[0];
  }
  // v6.5: 변종 접두사 롤 — 황금 떡밥(×3)·피버 타임(×2)·비밀 웅덩이(×1.5)가 희귀 변종 가중치에 곱연산으로 중첩
  function computeVariantWeights(opts) {
    opts = opts || {};
    const baitId = opts.bait || "basic";
    const feverOn = (opts.fever !== undefined) ? !!opts.fever : (typeof fever !== "undefined" && fever && fever.type === "goldfish");
    let mul = 1;
    if (baitId === "golden") mul *= 3;
    if (feverOn) mul *= 2;
    mul *= pointRareVariantMul(opts.point);
    const out = {};
    FISH_VARIANTS.forEach(function (v) { out[v.id] = v.weight * (v.rare ? mul : 1); });
    return out;
  }
  const VARIANT_RARE_MUL_GOLDEN = 3;
  const VARIANT_RARE_MUL_FEVER = 2;
  function rollFishVariant(opts) {
    opts = opts || {};
    const rnd = (opts.rnd !== undefined) ? opts.rnd : Math.random();
    const weights = computeVariantWeights(opts);
    let total = 0;
    FISH_VARIANTS.forEach(function (v) { total += weights[v.id]; });
    let r = rnd * total;
    for (let i = 0; i < FISH_VARIANTS.length; i++) {
      const v = FISH_VARIANTS[i];
      if (r < weights[v.id]) return v;
      r -= weights[v.id];
    }
    return FISH_VARIANTS[FISH_VARIANTS.length - 1];
  }

  // ---- v6.0: 도감 마일스톤 보상 (10 / 20 / 30 / 38종) ----
  const DEX_MILESTONES = [
    { count: 10, title: "angler1", coins: 40, item: null, text: "칭호 [초보 강태공] 해금" },
    { count: 20, title: "angler2", coins: 80, item: "aquarium", text: "칭호 [밤낚시 헌터] 해금 + 전용 텐트 소품 '대형 어항'" },
    { count: 30, title: "angler3", coins: 150, item: null, text: "칭호 [전설의 강태공] 해금" },
    { count: 38, title: "angler4", coins: 300, item: "goldrodstand", text: "칭호 [연못의 지배자] 해금 + 전용 텐트 소품 '황금 낚싯대 거치대'" }
  ];

  // ---- v6.0: 칭호 시스템 (조건 달성 시 자동 해금 · 원클릭 장착/해제) ----
  const TITLES = [
    { id: "newbie", name: "뉴비 양", desc: "기본 칭호", cond: function () { return true; } },
    { id: "scorer", name: "득점왕", desc: "축구 총 득점 5골 이상", cond: function () { return (progress.goals || 0) >= 5; } },
    { id: "woodchop", name: "장작 머신", desc: "장작 10초 최고 15개 이상", cond: function () { return (progress.chopBest || 0) >= 15; } },
    { id: "firemaster", name: "불멍 장인", desc: "불멍 앉기 또는 내기 3회 이상", cond: function () { return ((progress.sitCount || 0) + (progress.betCount || 0)) >= 3; } },
    { id: "angler1", name: "초보 강태공", desc: "도감 10종 달성", cond: function () { return dexCollectedCount() >= 10; } },
    { id: "angler2", name: "밤낚시 헌터", desc: "도감 20종 달성", cond: function () { return dexCollectedCount() >= 20; } },
    { id: "angler3", name: "전설의 강태공", desc: "도감 30종 달성", cond: function () { return dexCollectedCount() >= 30; } },
    { id: "angler4", name: "연못의 지배자", desc: "도감 38종 올클리어", cond: function () { return dexCollectedCount() >= 38; } },
    { id: "quizgenius", name: "퀴즈 천재", desc: "초성 퀴즈 3승 이상", cond: function () { return (progress.quizWins || 0) >= 3; } },
    // v6.5: 변종 도감 마일스톤 칭호 (38 / 95 / 190 / 380종 = 10% / 25% / 50% / 100%)
    { id: "variant_collector", name: "변종 콜렉터", desc: "변종 도감 38종(10%) 달성", cond: function () { return variantCollectedCount() >= 38; } },
    { id: "variant_encyclopedia", name: "낚시 백과사전", desc: "변종 도감 95종(25%) 달성", cond: function () { return variantCollectedCount() >= 95; } },
    { id: "variant_explorer", name: "심해의 탐험가", desc: "변종 도감 190종(50%) 달성", cond: function () { return variantCollectedCount() >= 190; } },
    { id: "variant_god", name: "도감의 신", desc: "변종 도감 380종(100%) 달성", cond: function () { return variantCollectedCount() >= 380; } },
    // v7.0: 미니게임 허브 종합 1위 (3개 게임 순위 포인트 합산: 1위 3점 · 2위 2점 · 3위 1점)
    { id: "arcadeKing", name: "👑 미니게임 왕", desc: "미니게임 허브 종합 1위 (3개 게임 순위 포인트 합산)", cond: function () { return arcadeIsKing(); } },
    // v8.0: 승부예측 · 미니로또 칭호
    { id: "footballGuru", name: "🔮 축구 도사", desc: "승부예측 5회 이상 적중 또는 3연승", cond: function () { return !!(window.Predictions && typeof window.Predictions.titleQualified === "function" && window.Predictions.titleQualified()); } },
    { id: "lottoJackpot", name: "💸 인생역전", desc: "미니로또 1등(숫자 4개 일치) 당첨", cond: function () { return !!(window.Lotto && typeof window.Lotto.titleQualified === "function" && window.Lotto.titleQualified()); } }
  ];
  function titleById(id) {
    return TITLES.find(function (t) { return t.id === id; }) || null;
  }
  // v8.7: 기간제(한정) 칭호 — 영구 TITLES 목록과 분리해 [👑 주간 대장] · [보물 사냥꾼]을 닉네임 앞에 표시 (만료 시 자동 해제)
  const PERIOD_TITLES = {
    weekly_boss: { id: "weekly_boss", name: "👑 주간 대장", desc: "지난주 미니게임 허브 주간 종합 1위 — 다음 주 월요일 00:00 KST까지 유효" },
    treasure_hunter: { id: "treasure_hunter", name: "보물 사냥꾼", desc: "황금 보물상자 대박 보상 — 10분간 유효" }
  };
  function periodTitleById(id) {
    return id && PERIOD_TITLES[id] ? PERIOD_TITLES[id] : null;
  }
  function isWeeklyBossActive(nowMs) {
    try {
      const wt = progress && progress.arcade && progress.arcade.weeklyTitle;
      if (!wt || typeof wt.until !== "number" || !(wt.until > 0)) return false;
      const now = (typeof nowMs === "number") ? nowMs : arcadeNowMs();
      return wt.until > now;
    } catch (e) { return false; }
  }
  function isTreasureHunterActive() {
    try { return !!(progress && progress.buffs && (progress.buffs.hunter || 0) > buffNow()); } catch (e) { return false; }
  }
  function effectiveTitleId() {
    if (isWeeklyBossActive()) return "weekly_boss";
    if (isTreasureHunterActive()) return "treasure_hunter";
    return (progress && progress.selectedTitle) || "";
  }
  function formatDisplayName(name, titleId) {
    const t = titleId ? (titleById(titleId) || periodTitleById(titleId)) : null;
    const nm = String(name == null ? "" : name) || "캠퍼";
    return t ? ("[" + t.name + "] " + nm) : nm;
  }

  // ---- v6.0: 간편 이모티콘 리액션 (숫자키 1~4 / 슬림 버튼 4개) ----
  const EMOTES = [
    { id: "laugh", key: "1", emoji: "😂", label: "웃김" },
    { id: "fire", key: "2", emoji: "🔥", label: "불" },
    { id: "clap", key: "3", emoji: "👏", label: "박수" },
    { id: "sleep", key: "4", emoji: "💤", label: "잠" }
  ];

  // =========================================================
  // v7.4: 초성 퀴즈 문제 풀 대폭 확장 (487문제 · 17개 카테고리 태그 · 중복 정답 0 · 중복 초성 0 · 초성 100% 자동 추출 검증)
  //   cat = 퀴즈 모달 · 실시간 상단 배너 · 참여 팝업 · 채팅 시스템 공지에 [음식] 같은 태그로 표시
  // =========================================================
  const QUIZ_CATS = {"캠핑":{"label":"캠핑","emoji":"🏕️","color":"#7dd3fc"},"스포츠":{"label":"스포츠","emoji":"⚽","color":"#fca5a5"},"자연":{"label":"자연","emoji":"🌿","color":"#6ee7b7"},"음식":{"label":"음식","emoji":"🍽️","color":"#fbbf24"},"취미":{"label":"취미","emoji":"🎨","color":"#fdba74"},"동물":{"label":"동물","emoji":"🐾","color":"#86efac"},"일상":{"label":"일상","emoji":"🏠","color":"#cbd5e1"},"여행":{"label":"여행","emoji":"✈️","color":"#67e8f9"},"카페":{"label":"카페","emoji":"☕","color":"#f9a8d4"},"영화":{"label":"영화","emoji":"🎬","color":"#f0abfc"},"드라마":{"label":"드라마","emoji":"📺","color":"#c4b5fd"},"애니":{"label":"애니","emoji":"✨","color":"#fda4af"},"장소":{"label":"장소","emoji":"📍","color":"#93c5fd"},"게임":{"label":"게임","emoji":"🎮","color":"#a3e635"},"학교":{"label":"학교","emoji":"🎒","color":"#fcd34d"},"직장":{"label":"직장","emoji":"💼","color":"#a5b4fc"},"IT":{"label":"IT","emoji":"💻","color":"#38bdf8"}};
  const QUIZ_POOL = [
    { cho: "ㅁㄷㅂ", answer: "모닥불", hint: "캠핑장에서 활활 타는 불", cat: "캠핑" },
    { cho: "ㅌㅌ", answer: "텐트", hint: "캠핑장에서 잠자는 곳", cat: "캠핑" },
    { cho: "ㅋㅍ", answer: "캠핑", hint: "야외에서 즐기는 outdoor 활동", cat: "캠핑" },
    { cho: "ㅈㅈ", answer: "장작", hint: "도끼로 쪼개는 통나무", cat: "캠핑" },
    { cho: "ㅂㅁ", answer: "불멍", hint: "불을 바라보며 그냥 멍때리기", cat: "캠핑" },
    { cho: "ㄹㅌ", answer: "랜턴", hint: "밤에 길을 밝혀 주는 램프", cat: "캠핑" },
    { cho: "ㅊㄴ", answer: "침낭", hint: "텐트 안에서 몸을 감싸 자는 침구", cat: "캠핑" },
    { cho: "ㄷㅅ", answer: "등산", hint: "산에 오르는 것", cat: "스포츠" },
    { cho: "ㅇㅁ", answer: "연못", hint: "낚시하는 작은 물웅덩이", cat: "자연" },
    { cho: "ㄴㅅ", answer: "낚시", hint: "물고기를 잡는 것", cat: "스포츠" },
    { cho: "ㄴㅅㄷ", answer: "낚시대", hint: "낚싯줄과 바늘이 달린 막대", cat: "스포츠" },
    { cho: "ㄷㅈㄱㄱ", answer: "돼지고기", hint: "불판에 굽는 삼겹살의 정체", cat: "음식" },
    { cho: "ㅅㅅㅈ", answer: "소시지", hint: "꼬치에 꿰어 굽는 것", cat: "음식" },
    { cho: "ㅁㅅㅁㄹ", answer: "마시멜로", hint: "불에 구워 먹는 달콤한 간식", cat: "음식" },
    { cho: "ㅅㄴㅁ", answer: "소나무", hint: "캠핑장 울타리를 감싸는 늘푸른 나무", cat: "자연" },
    { cho: "ㅂㅈㄹ", answer: "별자리", hint: "밤하늘의 별을 이은 모양", cat: "자연" },
    { cho: "ㄴㅊㅂ", answer: "나침반", hint: "방향을 알려 주는 도구", cat: "캠핑" },
    { cho: "ㅂㄴ", answer: "배낭", hint: "등에 지고 다니는 가방", cat: "캠핑" },
    { cho: "ㅇㅇ", answer: "야영", hint: "텐트를 치고 하룻밤 머무는 것", cat: "캠핑" },
    { cho: "ㅋㅍㅍㅇㅇ", answer: "캠프파이어", hint: "모두가 모닥불을 둘러싸고 즐기는 시간", cat: "캠핑" },
    { cho: "ㅂㅂㅋ", answer: "바비큐", hint: "숯불에 고기를 굽는 파티", cat: "음식" },
    { cho: "ㅎㅁ", answer: "해먹", hint: "두 나무 사이에 매달아 누워 자는 침대", cat: "캠핑" },
    { cho: "ㅁㄱㅎ", answer: "모기향", hint: "모기를 쫓는 연기", cat: "캠핑" },
    { cho: "ㅅㄱㄷ", answer: "삼각대", hint: "사진 찍을 때 카메라를 받쳐 주는 것", cat: "취미" },
    { cho: "ㅇㅈㅌ", answer: "아지트", hint: "우리만의 비밀스러운 공간", cat: "캠핑" },
    { cho: "ㅅㅂㅎㅊ", answer: "수박화채", hint: "여름 캠핑 간식으로 최고!", cat: "음식" },
    { cho: "ㄹㅁ", answer: "라면", hint: "캠핑에서 끓여 먹는 국물 음식", cat: "음식" },
    { cho: "ㄷㅅㄹ", answer: "도시락", hint: "반찬과 밥을 담아 가는 통", cat: "음식" },
    { cho: "ㄱㅂ", answer: "김밥", hint: "썬 김에 밥과 재료를 말아 넣은 것", cat: "음식" },
    { cho: "ㅂㄷㅂ", answer: "반딧불", hint: "여름밤에 반짝이는 벌레", cat: "동물" },
    { cho: "ㅇㅎㅅ", answer: "은하수", hint: "밤하늘에 수놓은 우유빛 강", cat: "자연" },
    { cho: "ㅂㄹㄷ", answer: "보름달", hint: "음력 15일에 동그랗게 뜨는 달", cat: "자연" },
    { cho: "ㅂㄸㅂ", answer: "별똥별", hint: "소원을 빌어야 하는 별", cat: "자연" },
    { cho: "ㅈㅎ", answer: "장화", hint: "비 올 때 신는 신발", cat: "일상" },
    { cho: "ㅂㅂㅇ", answer: "빗방울", hint: "하늘에서 떨어지는 물방울", cat: "자연" },
    { cho: "ㅇㅅ", answer: "우산", hint: "비를 막아 주는 것", cat: "일상" },
    { cho: "ㅈㄹㅇ", answer: "지렁이", hint: "낚시 미끼로 쓰는 꼬물이", cat: "동물" },
    { cho: "ㄸㅂㅇ", answer: "떡볶이", hint: "매콤한 국물의 분식 최애", cat: "음식" },
    { cho: "ㅂㅌㄱㅅ", answer: "부탄가스", hint: "버너에 끼우는 연료 통", cat: "캠핑" },
    { cho: "ㅁㄱㄱ", answer: "물고기", hint: "연못에서 낚는 친구들", cat: "동물" },
    { cho: "ㄱㄱ", answer: "계곡", hint: "산 사이로 물이 흐르는 곳", cat: "자연" },
    { cho: "ㅅㅊ", answer: "산책", hint: "천천히 걷는 것", cat: "일상" },
    { cho: "ㅇㅊ", answer: "아침", hint: "해가 떠오르는 시간", cat: "일상" },
    { cho: "ㅈㄴ", answer: "저녁", hint: "해가 지는 시간", cat: "일상" },
    { cho: "ㅊㄱ", answer: "친구", hint: "함께 캠핑하는 소중한 사람", cat: "일상" },
    { cho: "ㅊㅇ", answer: "추억", hint: "나중에 떠올리는 소중한 기억", cat: "일상" },
    { cho: "ㅁㅎ", answer: "모험", hint: "새로운 곳으로 떠나는 것", cat: "여행" },
    { cho: "ㄱㅈ", answer: "감자", hint: "숯불에 구워 먹으면 꿀맛", cat: "음식" },
    { cho: "ㅇㅅㅅ", answer: "옥수수", hint: "불에 구워 먹는 노란 알갱이", cat: "음식" },
    { cho: "ㄷㅇ", answer: "담요", hint: "밤에 몸을 덮는 포근한 것", cat: "일상" },
    { cho: "ㅂㄱ", answer: "베개", hint: "머리 밑에 베는 것", cat: "일상" },
    { cho: "ㄹㄷㅇ", answer: "라디오", hint: "소리가 나오는 상자", cat: "일상" },
    { cho: "ㄴㅇ", answer: "노을", hint: "해 질 녘 빨간 하늘", cat: "자연" },
    { cho: "ㄱㄹ", answer: "그릴", hint: "불판", cat: "캠핑" },
    { cho: "ㅅㅂ", answer: "숯불", hint: "고기를 구울 때 피우는 불", cat: "캠핑" },
    { cho: "ㅅㄱㅅ", answer: "삼겹살", hint: "불판에 굽는 대표적인 돼지고기", cat: "음식" },
    { cho: "ㅂㅂㅂ", answer: "비빔밥", hint: "여러 나물을 섞어 먹는 밥", cat: "음식" },
    { cho: "ㄱㅊㅉㄱ", answer: "김치찌개", hint: "잘 익은 김치로 끓인 찌개", cat: "음식" },
    { cho: "ㄸㄱ", answer: "떡국", hint: "새해에 먹는 떡이 든 국물", cat: "음식" },
    { cho: "ㅊㅋ", answer: "치킨", hint: "배달의 대명사인 튀김 닭", cat: "음식" },
    { cho: "ㅍㅈ", answer: "피자", hint: "치즈가 늘어나는 둥근 빵", cat: "음식" },
    { cho: "ㅋㄹ", answer: "카레", hint: "노란 향신료로 만든 국물 요리", cat: "음식" },
    { cho: "ㄱㄱㅁ", answer: "고구마", hint: "달콤한 뿌리 채소", cat: "음식" },
    { cho: "ㅇㅁㄹㅋㄴ", answer: "아메리카노", hint: "물과 에스프레소만 담은 커피", cat: "카페" },
    { cho: "ㅋㅍㄹㄸ", answer: "카페라떼", hint: "우유를 넣은 커피", cat: "카페" },
    { cho: "ㅊㅈㅋㅇㅋ", answer: "치즈케이크", hint: "크림치즈로 만든 케이크", cat: "카페" },
    { cho: "ㄷㄴ", answer: "도넛", hint: "가운데 구멍이 뚫린 튀긴 빵", cat: "카페" },
    { cho: "ㅇㅍ", answer: "와플", hint: "격자무늬에 벌꿀을 얹은 빵", cat: "카페" },
    { cho: "ㄷㄹㅈ", answer: "다람쥐", hint: "도토리를 모으는 작은 동물", cat: "동물" },
    { cho: "ㅌㄲ", answer: "토끼", hint: "긴 귀가 달린 깡충이", cat: "동물" },
    { cho: "ㅅㅅ", answer: "사슴", hint: "뿔이 멋진 숲속 동물", cat: "동물" },
    { cho: "ㄱㄹㄴ", answer: "고라니", hint: "우리나라 숲에 사는 작은 사슴과 동물", cat: "동물" },
    { cho: "ㄴㄱㄹ", answer: "너구리", hint: "검은 눈가면을 쓴 야행성 동물", cat: "동물" },
    { cho: "ㄴㄷ", answer: "늑대", hint: "무리 생활을 하는 야생 개과 동물", cat: "동물" },
    { cho: "ㅎㄹㅇ", answer: "호랑이", hint: "산군이라 불리는 줄무늬 맹수", cat: "동물" },
    { cho: "ㅅㅈ", answer: "사자", hint: "갈기가 멋진 초원의 왕", cat: "동물" },
    { cho: "ㅋㄲㄹ", answer: "코끼리", hint: "긴 코를 가진 가장 큰 육상 동물", cat: "동물" },
    { cho: "ㅍㄱ", answer: "펭귄", hint: "남극의 뒤뚱뒤뚱 걷는 새", cat: "동물" },
    { cho: "ㅂㅇㅇ", answer: "부엉이", hint: "밤을 지키는 둥근 눈의 새", cat: "동물" },
    { cho: "ㅊㅅ", answer: "참새", hint: "도시에서 흔한 작은 새", cat: "동물" },
    { cho: "ㄲㅊ", answer: "까치", hint: "검은 등에 흰 배가 있는 새", cat: "동물" },
    { cho: "ㅂㄷㄱ", answer: "비둘기", hint: "구구 소리를 내는 도시 새", cat: "동물" },
    { cho: "ㄱㅁㄱ", answer: "갈매기", hint: "바닷가에서 날아다니는 흰 새", cat: "동물" },
    { cho: "ㄱㄱㄹ", answer: "개구리", hint: "연못의 폴짝폴짝 뛰는 양서류", cat: "동물" },
    { cho: "ㅁㅈㄱ", answer: "무지개", hint: "비 온 뒤 하늘에 뜨는 일곱 빛", cat: "자연" },
    { cho: "ㅍㅍ", answer: "폭포", hint: "절벽에서 쏟아지는 물", cat: "자연" },
    { cho: "ㅂㄷ", answer: "바다", hint: "짠물이 가득한 넓은 곳", cat: "자연" },
    { cho: "ㅁㄹㅅㅈ", answer: "모래사장", hint: "바닷가에 모래가 펼쳐진 곳", cat: "자연" },
    { cho: "ㅁㅇㄷ", answer: "무인도", hint: "사람이 살지 않는 물에 둘러싸인 땅", cat: "자연" },
    { cho: "ㅈㄷㄹ", answer: "진달래", hint: "봄 산을 물들이는 분홍 꽃", cat: "자연" },
    { cho: "ㅋㅅㅁㅅ", answer: "코스모스", hint: "가을 길가에 피는 연분홍 꽃", cat: "자연" },
    { cho: "ㅎㅂㄹㄱ", answer: "해바라기", hint: "해를 닮은 커다란 노란 꽃", cat: "자연" },
    { cho: "ㅈㅁ", answer: "장미", hint: "가시가 달린 향기로운 꽃", cat: "자연" },
    { cho: "ㅂㄲ", answer: "벚꽃", hint: "봄에 피는 분홍 꽃", cat: "자연" },
    { cho: "ㅂㄱㅅ", answer: "북극성", hint: "북쪽 하늘의 길잡이 별", cat: "자연" },
    { cho: "ㅎㅎ", answer: "황혼", hint: "해 질 무렵의 붉은 하늘", cat: "자연" },
    { cho: "ㅅㄴㄱ", answer: "소나기", hint: "갑자기 쏟아지는 비", cat: "자연" },
    { cho: "ㄱㅅㅊ", answer: "기생충", hint: "계급 갈등을 그린 봉준호 감독 영화", cat: "영화" },
    { cho: "ㅇㅂㅈㅅ", answer: "어벤져스", hint: "마블 영웅들이 힘을 합친 영화", cat: "영화" },
    { cho: "ㅇㅂㅌ", answer: "아바타", hint: "판도라 행성을 배경으로 한 SF 영화", cat: "영화" },
    { cho: "ㅌㅇㅌㄴ", answer: "타이타닉", hint: "침몰하는 대형 여객선을 그린 영화", cat: "영화" },
    { cho: "ㅇㅌㅅㅌㄹ", answer: "인터스텔라", hint: "블랙홀과 우주를 다룬 SF 영화", cat: "영화" },
    { cho: "ㅁㅌㄹㅅ", answer: "매트릭스", hint: "가상현실을 다룬 SF 영화", cat: "영화" },
    { cho: "ㅎㄹㅍㅌ", answer: "해리포터", hint: "마법사 학교를 다룬 판타지 영화", cat: "영화" },
    { cho: "ㅈㄹㄱㄱㅇ", answer: "쥬라기공원", hint: "공룡 테마파크를 그린 영화", cat: "영화" },
    { cho: "ㅅㅌㅇㅈ", answer: "스타워즈", hint: "우주 전쟁을 그린 SF 시리즈", cat: "영화" },
    { cho: "ㅂㅈㄷㅅ", answer: "범죄도시", hint: "마석도 형사의 액션 영화", cat: "영화" },
    { cho: "ㄱㅎㅈㅇ", answer: "극한직업", hint: "닭튀김 형사들의 코미디 영화", cat: "영화" },
    { cho: "ㅁㄹ", answer: "명량", hint: "이순신 장군의 해전을 그린 영화", cat: "영화" },
    { cho: "ㄱㅈㅅㅈ", answer: "국제시장", hint: "부산의 한 가장을 그린 영화", cat: "영화" },
    { cho: "ㄹㄹㄹㄷ", answer: "라라랜드", hint: "재즈와 사랑을 그린 뮤지컬 영화", cat: "영화" },
    { cho: "ㅂㅅㅎ", answer: "부산행", hint: "좀비가 된 열차를 그린 영화", cat: "영화" },
    { cho: "ㅇㅈㅇㄱㅇ", answer: "오징어게임", hint: "초록 트레이닝복의 서바이벌 드라마", cat: "드라마" },
    { cho: "ㅇㅇㅇ", answer: "우영우", hint: "돌고래를 좋아하는 변호사 드라마", cat: "드라마" },
    { cho: "ㅈㄱㅇ", answer: "장금이", hint: "궁중 요리사로 유명한 드라마 주인공", cat: "드라마" },
    { cho: "ㅇㄷㅎㄹ", answer: "응답하라", hint: "복고 청춘을 그린 시리즈", cat: "드라마" },
    { cho: "ㄷㄲㅂ", answer: "도깨비", hint: "저승사자와 신부의 판타지 드라마", cat: "드라마" },
    { cho: "ㅈㅇㅇㅈ", answer: "종이의집", hint: "빨간 작업복을 입은 강도들 드라마", cat: "드라마" },
    { cho: "ㅈㅇㅇㄱ", answer: "전원일기", hint: "농촌 가족의 장수 드라마", cat: "드라마" },
    { cho: "ㅅㅌㅋ", answer: "시트콤", hint: "웃음을 중심으로 한 짧은 드라마", cat: "드라마" },
    { cho: "ㄷㄹㅁ", answer: "드라마", hint: "연속으로 이어지는 텔레비전극", cat: "드라마" },
    { cho: "ㅅㅋㅇㅋㅅ", answer: "스카이캐슬", hint: "입시 경쟁을 다룬 드라마", cat: "드라마" },
    { cho: "ㅁㅂ", answer: "무빙", hint: "초능력을 가진 학생들 드라마", cat: "드라마" },
    { cho: "ㄷㄱㄹㄹ", answer: "더글로리", hint: "복수를 다룬 드라마", cat: "드라마" },
    { cho: "ㄴㅇㅇㅈㅆ", answer: "나의아저씨", hint: "동네 사람들의 이야기를 그린 드라마", cat: "드라마" },
    { cho: "ㄱㅇㅇㄱ", answer: "겨울왕국", hint: "엘사와 안나가 나오는 디즈니 애니", cat: "애니" },
    { cho: "ㅌㅇㅅㅌㄹ", answer: "토이스토리", hint: "장난감이 살아 움직이는 애니", cat: "애니" },
    { cho: "ㅋㅍㅍㄷ", answer: "쿵푸팬더", hint: "무술을 배우는 판다 애니", cat: "애니" },
    { cho: "ㅁㄴㅇㅈ", answer: "미니언즈", hint: "노란 캐릭터들의 애니", cat: "애니" },
    { cho: "ㅇㅍㅅ", answer: "원피스", hint: "해적 루피의 모험 만화", cat: "애니" },
    { cho: "ㄴㄹㅌ", answer: "나루토", hint: "닌자 소년의 만화", cat: "애니" },
    { cho: "ㅅㄹㄷㅋ", answer: "슬램덩크", hint: "농구부의 청춘 만화", cat: "애니" },
    { cho: "ㅁㅌㅈㅋㄴ", answer: "명탐정코난", hint: "어려진 탐정의 만화", cat: "애니" },
    { cho: "ㄷㄹㅇㅁ", answer: "도라에몽", hint: "미래에서 온 로봇 고양이 만화", cat: "애니" },
    { cho: "ㅉㄱ", answer: "짱구", hint: "장난꾸러기 다섯 살 아이", cat: "애니" },
    { cho: "ㅍㅋㅁ", answer: "포켓몬", hint: "몬스터볼로 잡는 애니", cat: "애니" },
    { cho: "ㅅㅍㅈㅂ", answer: "스폰지밥", hint: "바다 속 노란 스펀지 캐릭터", cat: "애니" },
    { cho: "ㄹㅇㅇㅋ", answer: "라이온킹", hint: "사자 왕의 이야기를 그린 애니", cat: "애니" },
    { cho: "ㅇㅇㄱㅈ", answer: "인어공주", hint: "바다 공주와 왕자의 애니", cat: "애니" },
    { cho: "ㅂㅅㄱㅈ", answer: "백설공주", hint: "일곱 난쟁이와 사과의 애니", cat: "애니" },
    { cho: "ㅅㄷㄹㄹ", answer: "신데렐라", hint: "유리구두의 공주 애니", cat: "애니" },
    { cho: "ㅍㄴㅋㅇ", answer: "피노키오", hint: "코가 길어지는 나무 인형", cat: "애니" },
    { cho: "ㅈㅌㅍㅇ", answer: "주토피아", hint: "동물들이 사는 도시 애니", cat: "애니" },
    { cho: "ㅁㅇㄴ", answer: "모아나", hint: "바다를 항해하는 공주 애니", cat: "애니" },
    { cho: "ㅇㄱㅅㅇ", answer: "아기상어", hint: "상어 가족 노래로 유명한 캐릭터", cat: "애니" },
    { cho: "ㅃㄹㄹ", answer: "뽀로로", hint: "펭귄 주인공의 유아 애니", cat: "애니" },
    { cho: "ㅇㄹㅅㄱ", answer: "알람시계", hint: "아침에 울려 주는 시계", cat: "일상" },
    { cho: "ㅅㅁㅌㅍ", answer: "스마트폰", hint: "손안에 쏙 들어오는 휴대전화", cat: "일상" },
    { cho: "ㅇㅇㅍ", answer: "이어폰", hint: "귀에 끼고 듣는 소리 기기", cat: "일상" },
    { cho: "ㅊㅈㄱ", answer: "충전기", hint: "배터리를 채워 주는 기기", cat: "일상" },
    { cho: "ㅈㄱ", answer: "지갑", hint: "돈과 카드를 넣는 것", cat: "일상" },
    { cho: "ㅊㅅㄱ", answer: "청소기", hint: "먼지를 빨아들이는 기기", cat: "일상" },
    { cho: "ㄴㅈㄱ", answer: "냉장고", hint: "음식을 차갑게 보관하는 가전", cat: "일상" },
    { cho: "ㅈㅈㄹㅇㅈ", answer: "전자레인지", hint: "음식을 데워 주는 가전", cat: "일상" },
    { cho: "ㅅㅌㄱ", answer: "세탁기", hint: "빨래를 돌려 주는 가전", cat: "일상" },
    { cho: "ㅇㅇㅋ", answer: "에어컨", hint: "여름을 시원하게 해 주는 가전", cat: "일상" },
    { cho: "ㅅㅍㄱ", answer: "선풍기", hint: "돌아가는 날개로 바람을 내는 가전", cat: "일상" },
    { cho: "ㅅㄱㄹ", answer: "숟가락", hint: "국물을 뜨는 식기", cat: "일상" },
    { cho: "ㅈㄱㄹ", answer: "젓가락", hint: "반찬을 집는 식기", cat: "일상" },
    { cho: "ㅇㅍㄲㅇ", answer: "연필깎이", hint: "필기구를 뾰족하게 깎는 도구", cat: "일상" },
    { cho: "ㅂㅍ", answer: "볼펜", hint: "잉크로 쓰는 필기구", cat: "일상" },
    { cho: "ㅇㅎ", answer: "여행", hint: "새로운 곳으로 떠나는 일", cat: "여행" },
    { cho: "ㅂㅎㄱ", answer: "비행기", hint: "하늘을 나는 탈것", cat: "여행" },
    { cho: "ㄱㅊㅍ", answer: "기차표", hint: "철길을 달리는 탈것을 타는 표", cat: "여행" },
    { cho: "ㅅㅇㅂㅅ", answer: "시외버스", hint: "큰 길을 달리는 대중교통", cat: "여행" },
    { cho: "ㅈㅈㄱ", answer: "자전거", hint: "페달을 밟아 달리는 두 바퀴", cat: "여행" },
    { cho: "ㄱㅎ", answer: "공항", hint: "비행기를 타는 곳", cat: "여행" },
    { cho: "ㅎㅌ", answer: "호텔", hint: "여행자가 묵는 숙소", cat: "여행" },
    { cho: "ㅈㄷ", answer: "지도", hint: "길과 장소를 그린 종이", cat: "여행" },
    { cho: "ㅅㅎㅇㅎ", answer: "수학여행", hint: "학교에서 떠나는 단체 여행", cat: "여행" },
    { cho: "ㅅㅍ", answer: "소풍", hint: "간식 들고 가는 봄가을 나들이", cat: "여행" },
    { cho: "ㅂㅁㄱ", answer: "박물관", hint: "유물을 전시하는 곳", cat: "장소" },
    { cho: "ㅁㅅㄱ", answer: "미술관", hint: "그림을 전시하는 곳", cat: "장소" },
    { cho: "ㄷㅅㄱ", answer: "도서관", hint: "책을 빌리는 조용한 곳", cat: "장소" },
    { cho: "ㅇㅎㄱ", answer: "영화관", hint: "큰 화면으로 영화를 보는 곳", cat: "장소" },
    { cho: "ㄴㅇㄱㅇ", answer: "놀이공원", hint: "놀이기구가 모인 곳", cat: "장소" },
    { cho: "ㄷㅁㅇ", answer: "동물원", hint: "동물을 구경하는 곳", cat: "장소" },
    { cho: "ㅅㅈㄱ", answer: "수족관", hint: "물고기를 구경하는 곳", cat: "장소" },
    { cho: "ㅍㅇㅈ", answer: "편의점", hint: "밤낮으로 열린 작은 가게", cat: "장소" },
    { cho: "ㅂㅎㅈ", answer: "백화점", hint: "여러 매장이 모인 큰 점", cat: "장소" },
    { cho: "ㅊㅂ", answer: "책방", hint: "책을 파는 가게", cat: "장소" },
    { cho: "ㅂㅇ", answer: "병원", hint: "아플 때 가는 곳", cat: "장소" },
    { cho: "ㅈㅁㅅㅌ", answer: "주민센터", hint: "동 행정 업무를 보는 곳", cat: "장소" },
    { cho: "ㅈㄹㅅㅈ", answer: "재래시장", hint: "좌판이 늘어선 곳", cat: "장소" },
    { cho: "ㅊㄱㅈ", answer: "축구장", hint: "발로 공을 차는 운동을 하는 잔디밭", cat: "스포츠" },
    { cho: "ㅇㄱㅈ", answer: "야구장", hint: "방망이로 공을 치는 경기를 하는 곳", cat: "스포츠" },
    { cho: "ㄴㄱ", answer: "농구", hint: "손으로 공을 튕겨 골대에 넣는 운동", cat: "스포츠" },
    { cho: "ㅂㄱㅈ", answer: "배구장", hint: "네트를 사이에 두고 공을 넘기는 경기장", cat: "스포츠" },
    { cho: "ㅌㄱ", answer: "탁구", hint: "작은 공을 라켓으로 주고받는 경기", cat: "스포츠" },
    { cho: "ㅌㄴㅅ", answer: "테니스", hint: "라켓으로 공을 주고받는 경기", cat: "스포츠" },
    { cho: "ㄱㅍ", answer: "골프", hint: "작은 공을 홀에 넣는 경기", cat: "스포츠" },
    { cho: "ㅎㅆㄱ", answer: "활쏘기", hint: "과녁을 향해 화살을 날리는 경기", cat: "스포츠" },
    { cho: "ㅅㅇㅈ", answer: "수영장", hint: "물에서 헤엄치는 운동을 하는 곳", cat: "스포츠" },
    { cho: "ㅁㄹㅌ", answer: "마라톤", hint: "42.195킬로미터를 달리는 경기", cat: "스포츠" },
    { cho: "ㅌㄱㄷ", answer: "태권도", hint: "발차기 중심의 한국 무술", cat: "스포츠" },
    { cho: "ㅇㄷㅂ", answer: "유도복", hint: "상대를 메치는 무술에서 입는 옷", cat: "스포츠" },
    { cho: "ㅆㄹ", answer: "씨름", hint: "모래판에서 힘을 겨루는 전통 경기", cat: "스포츠" },
    { cho: "ㅅㅋㅇㅌ", answer: "스케이트", hint: "얼음판 위를 미끄러지듯 타는 것", cat: "스포츠" },
    { cho: "ㅅㅋㅈ", answer: "스키장", hint: "눈 위를 활강하는 운동을 하는 곳", cat: "스포츠" },
    { cho: "ㅂㄹ", answer: "볼링", hint: "핀을 공으로 넘어뜨리는 경기", cat: "스포츠" },
    { cho: "ㅂㄷㅁㅌ", answer: "배드민턴", hint: "셔틀콕을 라켓으로 치는 경기", cat: "스포츠" },
    { cho: "ㅈㄴㄱ", answer: "줄넘기", hint: "줄을 넘으며 뛰는 운동", cat: "스포츠" },
    { cho: "ㅍㄱㅎ", answer: "풍경화", hint: "자연 풍경을 담은 그림", cat: "취미" },
    { cho: "ㄷㅈㄱ", answer: "도자기", hint: "흙을 빚어 구운 그릇", cat: "취미" },
    { cho: "ㄸㄱㅈ", answer: "뜨개질", hint: "털실로 옷을 짜는 것", cat: "취미" },
    { cho: "ㅈㅇㅈㄱ", answer: "종이접기", hint: "종이를 접어 모양을 만드는 것", cat: "취미" },
    { cho: "ㅂㄱㅆ", answer: "붓글씨", hint: "붓으로 쓰는 예술", cat: "취미" },
    { cho: "ㅍㅇㄴ", answer: "피아노", hint: "건반을 누르는 악기", cat: "취미" },
    { cho: "ㅂㅇㅇㄹ", answer: "바이올린", hint: "활로 켜는 현악기", cat: "취미" },
    { cho: "ㅌㄱㅌ", answer: "통기타", hint: "줄을 뜯어 소리 내는 나무 악기", cat: "취미" },
    { cho: "ㄴㄹ", answer: "노래", hint: "목소리로 부르는 음악", cat: "취미" },
    { cho: "ㄱㄹㅇㄱ", answer: "그림일기", hint: "하루를 그림과 함께 적는 글", cat: "취미" },
    { cho: "ㅈㅅㅇ", answer: "주사위", hint: "눈이 새겨진 육면체", cat: "게임" },
    { cho: "ㅅㄷㄹ", answer: "사다리", hint: "내기에서 타는 계단 그림", cat: "게임" },
    { cho: "ㅇㄴㅇ", answer: "윷놀이", hint: "윷가락을 던지는 명절 놀이", cat: "게임" },
    { cho: "ㅎㄹㄱㄹ", answer: "할리갈리", hint: "종을 치며 즐기는 카드 게임", cat: "게임" },
    { cho: "ㄸㅈ", answer: "딱지", hint: "접어서 바닥에 치는 종이 장난감", cat: "게임" },
    { cho: "ㄱㅅㅊㄱ", answer: "구슬치기", hint: "알록달록 구슬을 튕기는 놀이", cat: "게임" },
    { cho: "ㅅㅂㄲㅈ", answer: "숨바꼭질", hint: "숨어서 찾는 놀이", cat: "게임" },
    { cho: "ㅍㅇ", answer: "팽이", hint: "돌리며 노는 도는 장난감", cat: "게임" },
    { cho: "ㅇㄴㄹㄱ", answer: "연날리기", hint: "바람을 타고 띄우는 놀이", cat: "게임" },
    { cho: "ㅈㄱㅊㄱ", answer: "제기차기", hint: "발로 제기를 차는 전통 놀이", cat: "게임" },
    { cho: "ㅅㄹㅈㄱ", answer: "술래잡기", hint: "쫓고 쫓기는 놀이", cat: "게임" },
    { cho: "ㅈㄷㄹㄱ", answer: "줄다리기", hint: "두 편이 밧줄을 당기는 놀이", cat: "게임" },
    { cho: "ㅊㅅㅍ", answer: "체스판", hint: "왕을 지키는 보드게임을 두는 판", cat: "게임" },
    { cho: "ㅇㅁㅍ", answer: "오목판", hint: "다섯 개를 나란히 잇는 놀이를 두는 판", cat: "게임" },
    { cho: "ㅂㄷㅍ", answer: "바둑판", hint: "흑백 돌을 두는 동양 게임을 두는 판", cat: "게임" },
    { cho: "ㅈㄱㅍ", answer: "장기판", hint: "한자 말을 움직이는 전통 게임을 두는 판", cat: "게임" },
    { cho: "ㄲㅁㅇㄱ", answer: "끝말잇기", hint: "앞 단어의 끝 글자로 이어가는 놀이", cat: "게임" },
    { cho: "ㅅㅁㄱㄱ", answer: "스무고개", hint: "질문으로 답을 맞히는 놀이", cat: "게임" },
    { cho: "ㄱㅇㅂㅇㅂ", answer: "가위바위보", hint: "손 모양으로 승부하는 놀이", cat: "게임" },
    { cho: "ㅂㄷㄱㅇ", answer: "보드게임", hint: "판 위에서 하는 게임", cat: "게임" },
    { cho: "ㅎㄱ", answer: "학교", hint: "배우고 자라는 곳", cat: "학교" },
    { cho: "ㄱㅅ", answer: "교실", hint: "수업을 듣는 방", cat: "학교" },
    { cho: "ㅅㅅㄴ", answer: "선생님", hint: "학생을 가르치는 사람", cat: "학교" },
    { cho: "ㅎㅅ", answer: "학생", hint: "배우는 사람", cat: "학교" },
    { cho: "ㄱㄱㅅ", answer: "교과서", hint: "배울 내용이 담긴 책", cat: "학교" },
    { cho: "ㅊㅍ", answer: "칠판", hint: "분필로 글을 쓰는 판", cat: "학교" },
    { cho: "ㅅㅎ", answer: "시험", hint: "실력을 평가하는 것", cat: "학교" },
    { cho: "ㅂㅎ", answer: "방학", hint: "쉬는 기간", cat: "학교" },
    { cho: "ㅈㅇ", answer: "졸업", hint: "과정을 마치는 일", cat: "학교" },
    { cho: "ㅇㄷㅈ", answer: "운동장", hint: "달리기를 하는 학교 공간", cat: "학교" },
    { cho: "ㅅㅁㅎ", answer: "사물함", hint: "물건을 넣어 두는 칸", cat: "학교" },
    { cho: "ㅇㄹㅈ", answer: "알림장", hint: "할 일을 적어 오는 노트", cat: "학교" },
    { cho: "ㅎㅇ", answer: "학원", hint: "방과 후 다니는 공부방", cat: "학교" },
    { cho: "ㄷㅇㄹ", answer: "동아리", hint: "관심사가 같은 모임", cat: "학교" },
    { cho: "ㅂㅈ", answer: "반장", hint: "반을 대표하는 학생", cat: "학교" },
    { cho: "ㅅㅎㅈ", answer: "시험지", hint: "문제가 적힌 종이", cat: "학교" },
    { cho: "ㅎㅅㅇ", answer: "회사원", hint: "다니며 일하는 곳에서 일하는 사람", cat: "직장" },
    { cho: "ㅋㅌㄱ", answer: "칼퇴근", hint: "정시에 바로 집으로 가는 일", cat: "직장" },
    { cho: "ㅇㄱ", answer: "야근", hint: "늦은 밤까지 하는 일", cat: "직장" },
    { cho: "ㅇㅁㅇ", answer: "이메일", hint: "컴퓨터로 주고받는 편지", cat: "직장" },
    { cho: "ㅂㄴㅅ", answer: "보너스", hint: "성과에 따라 더 받는 돈", cat: "직장" },
    { cho: "ㅅㅁㅅ", answer: "사무실", hint: "일하는 방", cat: "직장" },
    { cho: "ㅅㄹ", answer: "서류", hint: "업무와 관련된 문서", cat: "직장" },
    { cho: "ㄱㅇㅅ", answer: "계약서", hint: "약속 내용을 적은 문서", cat: "직장" },
    { cho: "ㅅㅈㅅ", answer: "사직서", hint: "그만둘 때 내는 문서", cat: "직장" },
    { cho: "ㅇㄹㅅ", answer: "이력서", hint: "경력을 적은 문서", cat: "직장" },
    { cho: "ㅁㅈ", answer: "면접", hint: "채용을 위해 만나는 자리", cat: "직장" },
    { cho: "ㅋㅍㅌ", answer: "컴퓨터", hint: "계산하고 작업하는 기기", cat: "IT" },
    { cho: "ㄴㅌㅂ", answer: "노트북", hint: "들고 다니는 접히는 기기", cat: "IT" },
    { cho: "ㅁㄴㅌ", answer: "모니터", hint: "화면을 보여 주는 장치", cat: "IT" },
    { cho: "ㅋㅂㄷ", answer: "키보드", hint: "타자를 치는 장치", cat: "IT" },
    { cho: "ㅁㅇㅅ", answer: "마우스", hint: "화면의 포인터를 움직이는 장치", cat: "IT" },
    { cho: "ㅇㅌㄴ", answer: "인터넷", hint: "세계를 이어 주는 망", cat: "IT" },
    { cho: "ㅇㅇㅍㅇ", answer: "와이파이", hint: "전파로 이어 주는 무선 망", cat: "IT" },
    { cho: "ㅂㅁㅂㅎ", answer: "비밀번호", hint: "계정을 지키는 잠금 열쇠", cat: "IT" },
    { cho: "ㄹㄱㅇ", answer: "로그인", hint: "계정에 들어가는 일", cat: "IT" },
    { cho: "ㄹㄱㅇㅇ", answer: "로그아웃", hint: "계정에서 나오는 일", cat: "IT" },
    { cho: "ㄷㅇㅌ", answer: "데이터", hint: "정보의 원료", cat: "IT" },
    { cho: "ㅍㄷ", answer: "폴더", hint: "파일을 담아 두는 칸", cat: "IT" },
    { cho: "ㅋㄹㅇㄷ", answer: "클라우드", hint: "인터넷에 저장하는 공간", cat: "IT" },
    { cho: "ㅇㄷㅇㅌ", answer: "업데이트", hint: "새 버전으로 바꾸는 일", cat: "IT" },
    { cho: "ㄷㅇㄹㄷ", answer: "다운로드", hint: "내려받기", cat: "IT" },
    { cho: "ㅇㄹㄷ", answer: "업로드", hint: "올리기", cat: "IT" },
    { cho: "ㅂㄹㅇㅈ", answer: "브라우저", hint: "인터넷을 여는 프로그램", cat: "IT" },
    { cho: "ㅇㅅㅇㅌ", answer: "웹사이트", hint: "인터넷의 페이지 묶음", cat: "IT" },
    { cho: "ㄹㅋ", answer: "링크", hint: "누르면 다른 곳으로 이동하는 연결", cat: "IT" },
    { cho: "ㅅㅋㄹ", answer: "스크롤", hint: "화면을 밀어 내리는 일", cat: "IT" },
    { cho: "ㅌㅊ", answer: "터치", hint: "손가락으로 누르는 일", cat: "IT" },
    { cho: "ㅂㅌㄹ", answer: "배터리", hint: "전기를 담아 두는 저장고", cat: "IT" },
    { cho: "ㅇㄹ", answer: "알림", hint: "새 소식을 알려 주는 것", cat: "IT" },
    { cho: "ㅇㅁㅌㅋ", answer: "이모티콘", hint: "표정을 그림으로 나타낸 문자", cat: "IT" },
    { cho: "ㅎㄹㄷ", answer: "화롯대", hint: "숯과 장작을 올려 불을 피우는 받침대", cat: "캠핑" },
    { cho: "ㄱㅅㅂㄴ", answer: "가스버너", hint: "가스로 불을 켜는 조리 기구", cat: "캠핑" },
    { cho: "ㅋㅍㅅㅌ", answer: "코펠세트", hint: "캠핑에서 쓰는 냄비 세트", cat: "캠핑" },
    { cho: "ㅌㅍ", answer: "타프", hint: "햇빛과 비를 막아 주는 천막", cat: "캠핑" },
    { cho: "ㅈㅈㅂ", answer: "장작불", hint: "통나무를 쪼개 태워 피운 불", cat: "캠핑" },
    { cho: "ㅎㅂ", answer: "횃불", hint: "길을 밝히려고 막대 끝에 붙인 불", cat: "캠핑" },
    { cho: "ㅋㅍㅋ", answer: "캠핑카", hint: "바퀴 달린 이동식 숙소", cat: "캠핑" },
    { cho: "ㅋㄹㅂ", answer: "카라반", hint: "견인해서 다니는 캠핑 트레일러", cat: "캠핑" },
    { cho: "ㅇㅌㅋㅍ", answer: "오토캠핑", hint: "차로 편하게 즐기는 야영", cat: "캠핑" },
    { cho: "ㅂㅍㅋ", answer: "백패킹", hint: "배낭 하나 메고 떠나는 야영", cat: "캠핑" },
    { cho: "ㄱㄹㅍ", answer: "글램핑", hint: "화려하고 편리한 호화 야영", cat: "캠핑" },
    { cho: "ㅋㅍㅈ", answer: "캠핑장", hint: "텐트를 치는 야외 공간", cat: "캠핑" },
    { cho: "ㅊㅅㅈ", answer: "취사장", hint: "요리하는 공용 공간", cat: "캠핑" },
    { cho: "ㄷㅈㄹ", answer: "돗자리", hint: "야외에 펼쳐 앉는 자리", cat: "캠핑" },
    { cho: "ㅍㅋㄴ", answer: "피크닉", hint: "야외에서 즐기는 소풍", cat: "캠핑" },
    { cho: "ㅂㄹㅁㅇ", answer: "바람막이", hint: "바람을 막아 주는 겉옷", cat: "캠핑" },
    { cho: "ㄷㅅㅋㅅ", answer: "등산코스", hint: "산을 오르는 길", cat: "캠핑" },
    { cho: "ㅇㅇㅈ", answer: "야영지", hint: "텐트를 치는 장소", cat: "캠핑" },
    { cho: "ㅁㄸ", answer: "말뚝", hint: "천막을 땅에 고정하는 못", cat: "캠핑" },
    { cho: "ㄷㅌㅌ", answer: "돔텐트", hint: "반구형으로 생긴 천막", cat: "캠핑" },
    { cho: "ㅇㅇㅁㅌ", answer: "에어매트", hint: "바람을 넣어 쓰는 침대 매트", cat: "캠핑" },
    { cho: "ㅁㅅ", answer: "목살", hint: "삼겹살 옆 부위의 돼지고기", cat: "음식" },
    { cho: "ㄱㅂㅉ", answer: "갈비찜", hint: "달콤짭짤하게 조린 소갈비 요리", cat: "음식" },
    { cho: "ㅂㄱㄱ", answer: "불고기", hint: "단짠 양념에 재운 고기", cat: "음식" },
    { cho: "ㄷㅈㅉㄱ", answer: "된장찌개", hint: "구수한 된장으로 끓인 찌개", cat: "음식" },
    { cho: "ㅂㄷㅉㄱ", answer: "부대찌개", hint: "햄과 라면을 넣어 끓인 찌개", cat: "음식" },
    { cho: "ㅅㄷㅂ", answer: "순두부", hint: "몽글몽글 부드러운 두부", cat: "음식" },
    { cho: "ㅅㄱㅌ", answer: "삼계탕", hint: "여름 보양식으로 먹는 닭백숙", cat: "음식" },
    { cho: "ㄷㄱㅂ", answer: "닭갈비", hint: "매콤한 닭고기 볶음", cat: "음식" },
    { cho: "ㅈㅇㅂㅇ", answer: "제육볶음", hint: "매콤하게 볶은 돼지고기 요리", cat: "음식" },
    { cho: "ㅌㅅㅇ", answer: "탕수육", hint: "새콤달콤한 중국식 튀김 요리", cat: "음식" },
    { cho: "ㅉㅈㅁ", answer: "짜장면", hint: "검은 춘장 소스에 비벼 먹는 면", cat: "음식" },
    { cho: "ㅉㅃ", answer: "짬뽕", hint: "얼큰한 해물 국물 국수", cat: "음식" },
    { cho: "ㅋㄱㅅ", answer: "칼국수", hint: "손칼로 썬 면을 넣은 국수", cat: "음식" },
    { cho: "ㄴㅁ", answer: "냉면", hint: "차가운 국물에 말아 먹는 면", cat: "음식" },
    { cho: "ㅁㄷ", answer: "만두", hint: "피 안에 소를 넣어 빚은 음식", cat: "음식" },
    { cho: "ㄹㅂㅇ", answer: "라볶이", hint: "라면과 떡볶이를 합친 분식", cat: "음식" },
    { cho: "ㅅㄷ", answer: "순대", hint: "돼지 창자에 찹쌀을 채운 음식", cat: "음식" },
    { cho: "ㅁㄷㅌㄱ", answer: "모둠튀김", hint: "여러 가지를 기름에 바삭하게 튀긴 분식", cat: "음식" },
    { cho: "ㅇㅁㄲㅊ", answer: "어묵꼬치", hint: "꼬치에 꿰어 국물에 담가 먹는 것", cat: "음식" },
    { cho: "ㅂㅇㅃ", answer: "붕어빵", hint: "겨울 길거리에서 파는 팥 든 빵", cat: "음식" },
    { cho: "ㅎㄸ", answer: "호떡", hint: "달콤한 흑당 시럽이 든 겨울 간식", cat: "음식" },
    { cho: "ㄱㄹㅁㅇ", answer: "계란말이", hint: "돌돌 말아 만든 달걀 요리", cat: "음식" },
    { cho: "ㅈㅁㅂ", answer: "주먹밥", hint: "손으로 뭉쳐 먹는 밥", cat: "음식" },
    { cho: "ㄱㅂㅌ", answer: "갈비탕", hint: "진한 소갈비 국물", cat: "음식" },
    { cho: "ㅅㄹㅌ", answer: "설렁탕", hint: "뽀얀 사골 국물", cat: "음식" },
    { cho: "ㄱㅌ", answer: "곰탕", hint: "오래 끓인 소고기 국물", cat: "음식" },
    { cho: "ㅁㅇㄱ", answer: "미역국", hint: "생일에 먹는 미역 국물", cat: "음식" },
    { cho: "ㅈㅊ", answer: "잡채", hint: "당면과 채소를 볶은 요리", cat: "음식" },
    { cho: "ㄱㅊㅈ", answer: "김치전", hint: "김치를 넣어 부친 전", cat: "음식" },
    { cho: "ㅎㅁㅍㅈ", answer: "해물파전", hint: "해물과 파를 넣어 부친 전", cat: "음식" },
    { cho: "ㅂㄷㄸ", answer: "빈대떡", hint: "녹두를 갈아 부친 전", cat: "음식" },
    { cho: "ㄷㅂ", answer: "두부", hint: "콩을 갈아 굳힌 음식", cat: "음식" },
    { cho: "ㄱㄹㅉ", answer: "계란찜", hint: "봉긋하게 쪄 낸 달걀 요리", cat: "음식" },
    { cho: "ㅋㅊㅈ", answer: "콘치즈", hint: "옥수수와 치즈를 구운 간식", cat: "음식" },
    { cho: "ㄷㄱㅈ", answer: "닭강정", hint: "바삭달콤한 닭 튀김", cat: "음식" },
    { cho: "ㅎㅂㄱ", answer: "햄버거", hint: "패티를 넣은 둥근 빵", cat: "음식" },
    { cho: "ㅎㄷㄱ", answer: "핫도그", hint: "소시지를 빵에 끼운 간식", cat: "음식" },
    { cho: "ㄷㄲㅅ", answer: "돈까스", hint: "바삭하게 튀긴 돼지고기", cat: "음식" },
    { cho: "ㅇㅁㄹㅇㅅ", answer: "오므라이스", hint: "달걀로 감싼 볶음밥", cat: "음식" },
    { cho: "ㅂㅇㅂ", answer: "볶음밥", hint: "팬에 볶아 만든 밥", cat: "음식" },
    { cho: "ㄴㄹㅈ", answer: "누룽지", hint: "솥 바닥에 눌은 밥", cat: "음식" },
    { cho: "ㄱㄱㄱㅁ", answer: "군고구마", hint: "숯불에 구워 단맛이 살아난 겨울 간식", cat: "음식" },
    { cho: "ㅋㅍㅊㄴ", answer: "카푸치노", hint: "우유 거품이 풍성한 커피", cat: "카페" },
    { cho: "ㅂㄴㄹㄹㄸ", answer: "바닐라라떼", hint: "달콤한 향이 나는 우유 커피", cat: "카페" },
    { cho: "ㅋㄷㅂㄹ", answer: "콜드브루", hint: "찬물로 오래 추출한 커피", cat: "카페" },
    { cho: "ㅇㅅㅍㄹㅅ", answer: "에스프레소", hint: "진하고 작은 한 잔의 커피", cat: "카페" },
    { cho: "ㅁㅋ", answer: "모카", hint: "초콜릿이 들어간 커피", cat: "카페" },
    { cho: "ㄴㅊㄹㄸ", answer: "녹차라떼", hint: "초록빛 우유 음료", cat: "카페" },
    { cho: "ㄸㄱㄹㄸ", answer: "딸기라떼", hint: "빨간 과일이 들어간 우유 음료", cat: "카페" },
    { cho: "ㅁㅋㅌ", answer: "밀크티", hint: "홍차에 우유를 탄 음료", cat: "카페" },
    { cho: "ㄹㅁㅇㅇㄷ", answer: "레몬에이드", hint: "상큼한 탄산 음료", cat: "카페" },
    { cho: "ㅅㅁㄷ", answer: "스무디", hint: "얼음을 갈아 만든 음료", cat: "카페" },
    { cho: "ㅇㅇㄷ", answer: "에이드", hint: "탄산에 과일청을 탄 음료", cat: "카페" },
    { cho: "ㅇㅇㅅㅌ", answer: "아이스티", hint: "차갑게 마시는 달콤한 차", cat: "카페" },
    { cho: "ㅇㅍㄱㅌ", answer: "아포가토", hint: "커피를 부은 아이스크림 디저트", cat: "카페" },
    { cho: "ㅌㄹㅁㅅ", answer: "티라미수", hint: "커피 향 가득한 이탈리아 케이크", cat: "카페" },
    { cho: "ㅁㅋㄹ", answer: "마카롱", hint: "알록달록한 프랑스 과자", cat: "카페" },
    { cho: "ㅋㄹㅇㅅ", answer: "크루아상", hint: "겹겹이 부풀린 버터 빵", cat: "카페" },
    { cho: "ㅂㅇㄱ", answer: "베이글", hint: "쫄깃한 링 모양 빵", cat: "카페" },
    { cho: "ㅍㅋㅇㅋ", answer: "팬케이크", hint: "둥글게 구워 시럽을 뿌린 것", cat: "카페" },
    { cho: "ㅂㄹㅇㄴ", answer: "브라우니", hint: "진한 초콜릿으로 구운 과자", cat: "카페" },
    { cho: "ㅋㅋ", answer: "쿠키", hint: "동그랗게 구운 달콤한 과자", cat: "카페" },
    { cho: "ㅈㄹㄸ", answer: "젤라또", hint: "이탈리아식 아이스크림", cat: "카페" },
    { cho: "ㅂㅅ", answer: "빙수", hint: "얼음에 팥과 시럽을 얹은 간식", cat: "카페" },
    { cho: "ㅅㅋ", answer: "스콘", hint: "영국식 버터 빵", cat: "카페" },
    { cho: "ㄱㅅㄷㅊ", answer: "고슴도치", hint: "등에 가시가 난 작은 동물", cat: "동물" },
    { cho: "ㅇㄹㅁ", answer: "얼룩말", hint: "검고 하얀 줄무늬가 있는 말", cat: "동물" },
    { cho: "ㅇㅅㅇ", answer: "원숭이", hint: "나무 타기를 잘하는 영장류", cat: "동물" },
    { cho: "ㅋㄱㄹ", answer: "캥거루", hint: "배 주머니에 새끼를 넣는 호주 동물", cat: "동물" },
    { cho: "ㄱㄹㅇ", answer: "구렁이", hint: "논밭에서 볼 수 있는 큰 뱀", cat: "동물" },
    { cho: "ㄱㅂㅇ", answer: "거북이", hint: "등딱지가 단단한 느림보", cat: "동물" },
    { cho: "ㄷㅁㅂ", answer: "도마뱀", hint: "꼬리를 자르는 작은 파충류", cat: "동물" },
    { cho: "ㅈㅈㄹ", answer: "잠자리", hint: "여름 하늘을 나는 날씬한 곤충", cat: "동물" },
    { cho: "ㅁㅁ", answer: "매미", hint: "여름에 쉴 새 없이 우는 곤충", cat: "동물" },
    { cho: "ㄴㅂ", answer: "나비", hint: "꽃밭을 나는 곤충", cat: "동물" },
    { cho: "ㄲㅂ", answer: "꿀벌", hint: "꽃가루를 옮기는 벌", cat: "동물" },
    { cho: "ㅁㄷㅂㄹ", answer: "무당벌레", hint: "빨간 날개에 점박이가 있는 곤충", cat: "동물" },
    { cho: "ㅇㄱㅁ", answer: "일개미", hint: "떼 지어 부지런히 일하는 곤충", cat: "동물" },
    { cho: "ㅁㄸㄱ", answer: "메뚜기", hint: "논밭에서 뛰어다니는 곤충", cat: "동물" },
    { cho: "ㄱㄸㄹㅁ", answer: "귀뚜라미", hint: "가을밤에 우는 곤충", cat: "동물" },
    { cho: "ㅅㅁㄱ", answer: "사마귀", hint: "앞발이 낫처럼 생긴 곤충", cat: "동물" },
    { cho: "ㄷㅍㅇ", answer: "달팽이", hint: "등에 집을 진 느린 동물", cat: "동물" },
    { cho: "ㅁㅇ", answer: "문어", hint: "다리가 여덟 개인 바다 동물", cat: "동물" },
    { cho: "ㅇㅈㅇ", answer: "오징어", hint: "다리가 열 개인 바다 동물", cat: "동물" },
    { cho: "ㄷㄱㄹ", answer: "돌고래", hint: "영리한 바다 포유류", cat: "동물" },
    { cho: "ㅅㅇ", answer: "상어", hint: "뾰족한 이빨의 바다 포식자", cat: "동물" },
    { cho: "ㅎㅍㄹ", answer: "해파리", hint: "우산 모양의 바다 생물", cat: "동물" },
    { cho: "ㄲㄱ", answer: "꽃게", hint: "가을에 많이 잡히는 집게발 갑각류", cat: "동물" },
    { cho: "ㅂㄱㅅㄹ", answer: "불가사리", hint: "별 모양의 바다 생물", cat: "동물" },
    { cho: "ㅂㅂ", answer: "비버", hint: "댐을 짓는 동물", cat: "동물" },
    { cho: "ㄱㄹㄹ", answer: "고릴라", hint: "덩치가 큰 영장류", cat: "동물" },
    { cho: "ㅋㅃㅅ", answer: "코뿔소", hint: "코에 뿔이 난 동물", cat: "동물" },
    { cho: "ㄴㅌ", answer: "낙타", hint: "사막에서 등이 솟은 동물", cat: "동물" },
    { cho: "ㄷㄷㅈ", answer: "두더지", hint: "땅을 파고 사는 동물", cat: "동물" },
    { cho: "ㅎㅅㄱ", answer: "호숫가", hint: "육지에 둘러싸인 넓은 물가", cat: "자연" },
    { cho: "ㅎㅅㅇㅈ", answer: "해수욕장", hint: "여름에 물놀이하러 가는 모래사장", cat: "자연" },
    { cho: "ㅅㅂㅇㄹ", answer: "산봉우리", hint: "산의 가장 높이 솟은 꼭대기", cat: "자연" },
    { cho: "ㅇㄷ", answer: "언덕", hint: "낮게 솟은 비탈", cat: "자연" },
    { cho: "ㅇㄲ", answer: "이끼", hint: "바위에 낀 초록색 식물", cat: "자연" },
    { cho: "ㄷㅍ", answer: "단풍", hint: "가을에 물든 붉은 잎", cat: "자연" },
    { cho: "ㅅㅆ", answer: "새싹", hint: "봄에 돋아나는 어린 순", cat: "자연" },
    { cho: "ㅁㄷㄹ", answer: "민들레", hint: "노란 꽃이 피는 봄 들꽃", cat: "자연" },
    { cho: "ㅌㄹ", answer: "튤립", hint: "컵 모양의 봄 꽃", cat: "자연" },
    { cho: "ㅇㅊㅇㄱ", answer: "아침안개", hint: "하늘과 땅 사이에 하얗게 낀 물방울", cat: "자연" },
    { cho: "ㅇㅂ", answer: "우박", hint: "콩알처럼 떨어지는 얼음", cat: "자연" },
    { cho: "ㅊㄷ", answer: "천둥", hint: "하늘에서 쾅쾅 울리는 소리", cat: "자연" },
    { cho: "ㅇㅈㄹㅇ", answer: "아지랑이", hint: "봄날 먼 곳에 아른거리는 기운", cat: "자연" },
    { cho: "ㄱㅁ", answer: "괴물", hint: "한강에 나타난 괴생물체 영화", cat: "영화" },
    { cho: "ㅅㄱㅎㄲ", answer: "신과함께", hint: "저승 차사를 그린 판타지 영화", cat: "영화" },
    { cho: "ㅇㅍㄹㅅ", answer: "위플래시", hint: "드럼과 스승을 그린 음악 영화", cat: "영화" },
    { cho: "ㅇㄷㅂㅇ", answer: "올드보이", hint: "복수를 그린 박찬욱 감독 영화", cat: "영화" },
    { cho: "ㅇㅇㅇㅁ", answer: "아이언맨", hint: "강철 슈트를 입은 히어로 영화", cat: "영화" },
    { cho: "ㅅㅍㅇㄷㅁ", answer: "스파이더맨", hint: "거미줄을 쏘는 히어로 영화", cat: "영화" },
    { cho: "ㅂㅌㅁ", answer: "배트맨", hint: "고담시의 박쥐 영웅", cat: "영화" },
    { cho: "ㅅㅍㅁ", answer: "슈퍼맨", hint: "빨간 망토를 두른 영웅", cat: "영화" },
    { cho: "ㅇㅇㅅㄷ", answer: "야인시대", hint: "시대극으로 그려진 드라마", cat: "드라마" },
    { cho: "ㅌㅇ", answer: "타요", hint: "버스 친구들의 유아 애니", cat: "애니" },
    { cho: "ㅇㅊㅌ", answer: "우체통", hint: "편지를 넣는 상자", cat: "일상" },
    { cho: "ㅂㄴㅂㅇ", answer: "비누방울", hint: "동글동글 날아다니는 거품 놀이", cat: "일상" },
    { cho: "ㅅㄱㅇ", answer: "손거울", hint: "내 얼굴을 비추는 것", cat: "일상" },
    { cho: "ㄱㅅㄱ", answer: "가습기", hint: "물을 내뿜어 습도를 높이는 가전", cat: "일상" },
    { cho: "ㄷㄹㅇㅇ", answer: "드라이어", hint: "머리를 말려 주는 기기", cat: "일상" },
    { cho: "ㅍㄹㅇㅍ", answer: "프라이팬", hint: "기름을 두르고 굽는 조리 도구", cat: "일상" },
    { cho: "ㅈㅈㅈ", answer: "주전자", hint: "물을 끓이는 조리 도구", cat: "일상" },
    { cho: "ㅍㅋ", answer: "포크", hint: "음식을 찌르는 서양 식기", cat: "일상" },
    { cho: "ㅂㅇㅋ", answer: "부엌칼", hint: "요리할 때 쓰는 칼", cat: "일상" },
    { cho: "ㄷㅁ", answer: "도마", hint: "채소를 써는 판", cat: "일상" },
    { cho: "ㅎㅈ", answer: "행주", hint: "설거지할 때 쓰는 천", cat: "일상" },
    { cho: "ㅆㄹㄱㅌ", answer: "쓰레기통", hint: "버리는 것을 담는 통", cat: "일상" },
    { cho: "ㅅㅈㄷ", answer: "손전등", hint: "어둠을 밝히는 휴대용 불빛", cat: "일상" },
    { cho: "ㄷㅂㄱ", answer: "돋보기", hint: "글씨를 크게 보이게 하는 도구", cat: "일상" },
    { cho: "ㅌㅇㅍ", answer: "테이프", hint: "붙일 때 쓰는 투명한 끈", cat: "일상" },
    { cho: "ㅈㅇㄱ", answer: "지우개", hint: "연필 자국을 지우는 것", cat: "일상" },
    { cho: "ㄱㅊ", answer: "공책", hint: "글을 쓰는 노트", cat: "일상" },
    { cho: "ㄷㄹ", answer: "달력", hint: "날짜를 확인하는 종이", cat: "일상" },
    { cho: "ㅈㅂ", answer: "주방", hint: "요리하는 집 안 공간", cat: "일상" },
    { cho: "ㅅㅇㅅ", answer: "샤워실", hint: "씻을 수 있는 집 안 공간", cat: "일상" },
    { cho: "ㅎㄱㅁ", answer: "현관문", hint: "집에 들어가는 첫 문", cat: "일상" },
    { cho: "ㅊㅇㅈ", answer: "초인종", hint: "문 앞 손님을 알리는 버튼", cat: "일상" },
    { cho: "ㅌㅂ", answer: "택배", hint: "문 앞에 도착하는 소포", cat: "일상" },
    { cho: "ㅍㅈㅁ", answer: "파자마", hint: "잠잘 때 입는 옷", cat: "일상" },
    { cho: "ㅅㄹㅍ", answer: "슬리퍼", hint: "집에서 신는 신발", cat: "일상" },
    { cho: "ㅇㄷㅎ", answer: "운동화", hint: "달리기 좋은 신발", cat: "일상" },
    { cho: "ㄱㄷ", answer: "구두", hint: "정장에 신는 신발", cat: "일상" },
    { cho: "ㄱㅇ", answer: "가위", hint: "종이를 자르는 도구", cat: "일상" },
    { cho: "ㅇㅈㄱ", answer: "입장권", hint: "안으로 들어가는 표", cat: "여행" },
    { cho: "ㅇㅌ", answer: "요트", hint: "바람을 타고 나아가는 배", cat: "여행" },
    { cho: "ㄱㅊㅇ", answer: "기차역", hint: "기차를 타는 장소", cat: "여행" },
    { cho: "ㅍㅅ", answer: "펜션", hint: "여행객이 빌려 쓰는 별장형 숙소", cat: "여행" },
    { cho: "ㄹㅈㅌ", answer: "리조트", hint: "휴양 시설이 모인 곳", cat: "여행" },
    { cho: "ㄱㄱㅈ", answer: "관광지", hint: "구경할 만한 곳", cat: "여행" },
    { cho: "ㅂㄴㅇㅎ", answer: "배낭여행", hint: "큰 가방 하나 메고 떠나는 먼 길", cat: "여행" },
    { cho: "ㅎㄴㅁ", answer: "허니문", hint: "결혼 직후 떠나는 달콤한 여행", cat: "여행" },
    { cho: "ㄴㄷㅇ", answer: "나들이", hint: "바깥으로 잠깐 떠나는 것", cat: "여행" },
    { cho: "ㅃㅈ", answer: "빵집", hint: "빵을 파는 가게", cat: "장소" },
    { cho: "ㅁㅌ", answer: "마트", hint: "장을 보는 큰 가게", cat: "장소" },
    { cho: "ㅇㅊㄱ", answer: "우체국", hint: "편지를 부치는 곳", cat: "장소" },
    { cho: "ㅅㅂㅅ", answer: "소방서", hint: "불을 끄는 일을 하는 곳", cat: "장소" },
    { cho: "ㄱㅊㅅ", answer: "경찰서", hint: "치안을 지키는 곳", cat: "장소" },
    { cho: "ㅅㅍㅂㄷ", answer: "서핑보드", hint: "파도 위에서 타는 판", cat: "스포츠" },
    { cho: "ㅍㄱㅎㅍㄱ", answer: "팔굽혀펴기", hint: "바닥을 짚고 몸을 올렸다 내리는 운동", cat: "스포츠" },
    { cho: "ㅇㅁㅇㅇㅋㄱ", answer: "윗몸일으키기", hint: "누워서 상체를 일으키는 운동", cat: "스포츠" },
    { cho: "ㄷㄹㄱ", answer: "달리기", hint: "빠르게 뛰는 운동", cat: "스포츠" },
    { cho: "ㅅㅊㅎ", answer: "수채화", hint: "물에 푸는 물감으로 그린 그림", cat: "취미" },
    { cho: "ㅈㅅ", answer: "자수", hint: "천에 실로 무늬를 놓는 것", cat: "취미" },
    { cho: "ㅍㄹㅌ", answer: "플루트", hint: "옆으로 부는 관악기", cat: "취미" },
    { cho: "ㅈㄱㄱ", answer: "작곡가", hint: "곡을 새로 만드는 일을 하는 사람", cat: "취미" },
    { cho: "ㅍㅈㅈㄱ", answer: "퍼즐조각", hint: "맞춰서 완성하는 놀이의 한 조각", cat: "취미" },
    { cho: "ㅂㄹㅆㄱ", answer: "블록쌓기", hint: "조각을 쌓아 모양을 만드는 놀이", cat: "취미" },
    { cho: "ㄱㅇㅍ", answer: "공예품", hint: "손으로 만든 쓸모 있는 물건", cat: "취미" },
    { cho: "ㄷㅇㅇㄹ", answer: "다이어리", hint: "하루하루를 적는 공책", cat: "취미" },
    { cho: "ㅅㅋㅊ", answer: "스케치", hint: "연필로 그리는 밑그림", cat: "취미" },
    { cho: "ㄱㅇㄱ", answer: "게임기", hint: "즐기며 겨루는 놀이를 하는 기계", cat: "게임" },
    { cho: "ㄹㅁㅋㅂ", answer: "루미큐브", hint: "숫자 타일을 내려놓는 보드게임", cat: "게임" },
    { cho: "ㅌㅎ", answer: "투호", hint: "화살을 항아리에 던지는 놀이", cat: "게임" },
    { cho: "ㅊㄱㅂㄱ", answer: "청기백기", hint: "깃발 색을 보고 움직이는 놀이", cat: "게임" },
    { cho: "ㄷㅁㄴ", answer: "도미노", hint: "블록을 차례로 넘어뜨리는 놀이", cat: "게임" },
    { cho: "ㅎㄱㄱㅅ", answer: "학교급식", hint: "점심으로 나오는 식사", cat: "학교" },
    { cho: "ㄱㅇㅊ", answer: "국어책", hint: "우리말을 배우는 과목의 책", cat: "학교" },
    { cho: "ㅇㅇㅊ", answer: "영어책", hint: "외국어를 배우는 과목의 책", cat: "학교" },
    { cho: "ㅇㅅㅊ", answer: "역사책", hint: "과거를 배우는 과목의 책", cat: "학교" },
    { cho: "ㅂㅍㅎ", answer: "발표회", hint: "여럿 앞에서 의견을 말하는 모임", cat: "직장" },
    { cho: "ㅁㅅㅈ", answer: "메시지", hint: "실시간으로 주고받는 짧은 글", cat: "IT" }
  ];
  // 개인 마당 소품 상점 (8종 + v6.0 도감 마일스톤 전용 보상 2종)
  // slot = 마당 로컬 좌표 [x, z, rotY]
  const SHOP_ITEMS = [
    { id: "chair", name: "캠핑 의자", emoji: "🪑", cost: 40, desc: "텐트 옆 아늑한 접이식 의자", slot: [-3.1, 0.9, 1.0] },
    { id: "flower", name: "화분 꽃밭", emoji: "🌷", cost: 50, desc: "알록달록 꽃이 핀 작은 화단", slot: [2.4, 3.2, 0] },
    { id: "flag", name: "전용 깃발", emoji: "🚩", cost: 60, desc: "내 포인트 색의 마당 깃발", slot: [-3.0, 3.4, 0.4] },
    { id: "bbq", name: "바베큐 그릴", emoji: "🍖", cost: 70, desc: "불씨가 은은한 캠핑 그릴", slot: [3.2, 0.6, -0.6] },
    { id: "brazier", name: "미니 화로", emoji: "🔥", cost: 80, desc: "작지만 따뜻한 불빛 화로", slot: [3.4, -2.3, 0] },
    { id: "hammock", name: "해먹", emoji: "🛖", cost: 90, desc: "두 기둥 사이에 매달린 해먹", slot: [-3.3, -1.7, 0.35] },
    { id: "table", name: "피크닉 테이블", emoji: "🧺", cost: 110, desc: "간식 올려 두기 좋은 나무 테이블", slot: [0.9, 3.5, 0] },
    { id: "lamp", name: "캠핑 조명 스탠드", emoji: "🏮", cost: 120, desc: "밤에 마당을 밝혀 주는 랜턴 스탠드", slot: [-1.9, 4.0, 0] },
    // v6.0: 도감 마일스톤 전용 소품 (상점 구매 불가 · 도감 달성 시 자동 해금/배치)
    { id: "aquarium", name: "대형 어항", emoji: "🐠", cost: null, dexReward: 20, desc: "도감 20종 달성 보상! 반짝이는 전용 대형 어항", slot: [2.85, 2.0, -0.4] },
    { id: "goldrodstand", name: "황금 낚싯대 거치대", emoji: "🎣", cost: null, dexReward: 38, desc: "도감 38종 올클리어 보상! 전시용 황금 낚싯대 거치대", slot: [-2.6, 2.2, 0.3] }
  ];

  // v6.5: 상점 [🎒 소모품·미끼] 탭 5종 (가격·효과 정확히 반영)
  //   - bait: 구매 시 progress.bait[bait] += qty / items: 구매 시 progress.items[id] += 1
  const CONSUMABLES = [
    { id: "firework", name: "캠핑 폭죽", emoji: "🎆", cost: 15, kind: "item", desc: "사용 시 3초간 캠핑장 하늘에 3D 폭죽 + 팡! (모든 친구 화면에 실시간 동기화)", useLabel: "🎇 바로 쏘기" },
    { id: "worm_bait", name: "지렁이 미끼 (5개)", emoji: "🪱", cost: 10, kind: "bait", bait: "worm", qty: 5, desc: "낚시 창에서 바로 선택·차감 · 어류 입질 속도 +30%" },
    { id: "shrimp_bait", name: "새우 미끼 (5개)", emoji: "🦐", cost: 25, kind: "bait", bait: "shrimp", qty: 5, desc: "낚시 창에서 바로 선택·차감 · 희귀 어종 확률 2배" },
    { id: "golden_bait", name: "황금 떡밥 (3개)", emoji: "✨", cost: 60, kind: "bait", bait: "golden", qty: 3, desc: "낚시 창에서 바로 선택·차감 · 전설 & 희귀 변종 확률 3배 (피버 타임 중첩!)" },
    { id: "superwood", name: "특제 장작", emoji: "🔥", cost: 30, kind: "item", desc: "모닥불 근처/불멍 패널에서 사용 · 불꽃 2배 + 2분간 캠핑장 전원 XP 2배 (실시간 동기화)", useLabel: "🔥 바로 사용" }
  ];
  function consumableById(id) { return CONSUMABLES.find(function (c) { return c.id === id; }) || null; }

  // v6.5: 낚시 → 모닥불 → 축구/장작 연결 버프 3종 (3분 지속)
  const BUFF_DURATION_MS = 3 * 60 * 1000;
  const HUNTER_BUFF_MS = 10 * 60 * 1000; // v8.7: 보물 사냥꾼 한정 효과 10분
  const BUFF_DEFS = {
    speed: { id: "speed", icon: "💨", name: "빠른 발놀림", desc: "3분간 이동 속도 +15%", durationMs: BUFF_DURATION_MS, mul: 1.15 },
    wood: { id: "wood", icon: "🔥", name: "장작의 손맛", desc: "3분간 장작 패기 코인 1.5배", durationMs: BUFF_DURATION_MS, mul: 1.5 },
    kick: { id: "kick", icon: "⚡", name: "불꽃 슛", desc: "3분간 축구 파워킥 강도 +20%", durationMs: BUFF_DURATION_MS, mul: 1.2 },
    // v8.7: 황금 보물상자 대박 보상 [보물 사냥꾼] — 10분간 이동 속도 +10% + 칭호 [보물 사냥꾼]
    hunter: { id: "hunter", icon: "🏆", name: "보물 사냥꾼", desc: "10분간 이동 속도 +10% + 칭호 [보물 사냥꾼]", durationMs: HUNTER_BUFF_MS, mul: 1.1 }
  };
  function eatBuffForGrade(grade) {
    if (grade === "uncommon") return "wood";
    if (grade === "rare" || grade === "legend") return "kick";
    return "speed";
  }
  function eatBuffDesc(grade) {
    const b = BUFF_DEFS[eatBuffForGrade(grade)];
    return b.icon + " " + b.desc;
  }

  // =========================================================
  // 1-B. v7.0: 🕹️ 미니게임 허브(아케이드) 게임 정의 · 보상 상수
  //   - 3개 2D Canvas 미니게임: 갈매기똥 피하기 / 고라니 잡기 / 양 Run
  //   - 판당 코인 상한선(Cap): 45 / 35 / 60 (보너스는 상한선과 별도로 추가 지급)
  // =========================================================
  const ARCADE_GAME_IDS = ["poop", "elk", "run"];
  const ARCADE_GAME_DEFS = {
    poop: { id: "poop", title: "갈매기똥 피하기", icon: "💩", maxCoins: 45, recordKey: "poopBest" },
    elk: { id: "elk", title: "고라니 잡기", icon: "🦌", maxCoins: 35, recordKey: "elkBest" },
    run: { id: "run", title: "양 Run", icon: "🐑", maxCoins: 60, recordKey: "runRankScore" }
  };
  const ARCADE_BONUS = { pbCoins: 10, pbXp: 25, takeoverCoins: 30, takeoverXp: 50, dailyCoins: 20 };
  const ARCADE_RANK_POINTS = [3, 2, 1]; // 1위 3점 · 2위 2점 · 3위 1점

  // =========================================================
  // 2. Persistence state
  // =========================================================
  const defaultProfile = {
    name: "",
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
    // v6.0: 최초 접속자는 닉네임 빈 칸으로 시작 (기본 예시 닉네임 제거 · 빈 이름 허용)
    if (typeof profile.name !== "string") profile.name = "";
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
    comboBest: 0,
    trainingHits: 0,
    chopBest: 0,
    chopPlays: 0,
    quizCorrect: 0,
    quizBestStreak: 0,
    quizWins: 0,
    matchTarget: 5,
    collection: {},
    teamScores: { A: 0, B: 0 },
    yardItems: [],
    // ---- v6.0: 낚싯대 · 도감 마일스톤 · 칭호 · 불멍/내기 횟수 ----
    rodLv: 0,
    rodMax: 0,
    dexMilestones: [],
    titles: [],
    selectedTitle: "",
    sitCount: 0,
    betCount: 0,
    // ---- v6.5: 변종 도감 · 미끼 · 소모품 · 버프(만료 시각 ms) ----
    variantDex: {},
    variantMilestones: [],
    bait: { worm: 0, shrimp: 0, golden: 0 },
    items: { firework: 0, superwood: 0 },
    buffs: { speed: 0, wood: 0, kick: 0, hunter: 0 },
    bestCatch: null,
    firstDiscovery: null,
    // ---- v7.0: 미니게임 허브 최고 기록 · 일일 3판 미션 (profile.__v4.arcade로 동기화) ----
    arcade: null,
    // ---- v8.3: 🪙 오늘의 동전치기 기록 (profile.__v4.coinFlick으로 동기화 · DB 추가 SQL 없음) ----
    coinFlick: null,
    // ---- v8.4: 🎯 30초 과녁 프리킥 최고 기록 (profile.__v4.freeKick으로 동기화 · DB 추가 SQL 없음) ----
    freeKick: null,
    freeKickBest: 0,
    // ---- v8.2: 오늘의 미션 · 캠핑 지원금 · 정산 알림 중복 방지 키 ----
    dailyMission: null,
    supportFund: { date: "" },
    v82Notified: [],
    // ---- v8.7: 🔥 불멍 체류 누적 보상 일일 한도 (KST 자정 초기화 · profile.__v4.sitReward로 동기화) ----
    sitReward: { date: "", coins: 0, xp: 0, minutes: 0 }
  };
  const progress = Object.assign({}, defaultProgress, loadJSON("camp_v2_progress", {}));
  if (!Array.isArray(progress.yardItems)) progress.yardItems = [];
  progress.yardItems = progress.yardItems.filter(function (id) {
    return SHOP_ITEMS.some(function (it) { return it.id === id; });
  });
  progress.tentLv = Math.max(1, Math.floor(progress.tentLv || 1));
  ["coins", "xp", "logs", "fireLevelLogs", "goals", "fishCount", "fishBest", "streak", "comboBest", "trainingHits", "chopBest", "chopPlays", "quizCorrect", "quizBestStreak", "quizWins", "rodLv", "rodMax", "sitCount", "betCount", "freeKickBest"].forEach(function (k) {
    if (typeof progress[k] !== "number" || !isFinite(progress[k])) progress[k] = defaultProgress[k];
  });
  // v6.0: 낚싯대 레벨/마일스톤/칭호 정규화
  progress.rodLv = Math.max(0, Math.min(RODS.length - 1, Math.floor(progress.rodLv)));
  progress.rodMax = Math.max(progress.rodLv, Math.min(RODS.length - 1, Math.floor(progress.rodMax)));
  if (!Array.isArray(progress.dexMilestones)) progress.dexMilestones = [];
  progress.dexMilestones = progress.dexMilestones.map(Number).filter(function (n) { return isFinite(n); });
  if (!Array.isArray(progress.titles)) progress.titles = [];
  if (progress.titles.indexOf("newbie") < 0) progress.titles.unshift("newbie");
  progress.titles = progress.titles.filter(function (id, i, arr) { return !!titleById(id) && arr.indexOf(id) === i; });
  if (typeof progress.selectedTitle !== "string" || (progress.selectedTitle && progress.titles.indexOf(progress.selectedTitle) < 0)) progress.selectedTitle = "";
  // v5.2: 경기 목표 골 수 (0 = 자유 모드 / 3 / 5)
  if ([0, 3, 5].indexOf(progress.matchTarget) < 0) progress.matchTarget = 5;
  if (!progress.collection || typeof progress.collection !== "object") progress.collection = {};
  // v6.5: 변종 도감 · 미끼 · 소모품 · 버프 정규화 + 기존 collection → variantDex '일반' 자동 호환
  if (!progress.variantDex || typeof progress.variantDex !== "object") progress.variantDex = {};
  (function () {
    const clean = {};
    Object.keys(progress.variantDex).forEach(function (fid) {
      if (!fishById(fid)) return;
      const src = progress.variantDex[fid];
      if (!src || typeof src !== "object") return;
      const dst = {};
      FISH_VARIANTS.forEach(function (v) { if (src[v.id]) dst[v.id] = true; });
      if (Object.keys(dst).length > 0) clean[fid] = dst;
    });
    // 기존 38종 collection 수집 내역은 '일반' 변종으로 자동 인정/보존
    Object.keys(progress.collection).forEach(function (fid) {
      if (!fishById(fid)) return;
      const c = progress.collection[fid];
      if (c && c.count > 0) { if (!clean[fid]) clean[fid] = {}; clean[fid].normal = true; }
    });
    progress.variantDex = clean;
  })();
  if (!progress.variantMilestones || typeof progress.variantMilestones !== "object") progress.variantMilestones = [];
  if (!Array.isArray(progress.variantMilestones)) progress.variantMilestones = [];
  progress.variantMilestones = progress.variantMilestones.map(Number).filter(function (n) { return isFinite(n); });
  if (!progress.bait || typeof progress.bait !== "object") progress.bait = {};
  ["worm", "shrimp", "golden"].forEach(function (k) {
    const v = Math.floor(Number(progress.bait[k]) || 0);
    progress.bait[k] = Math.max(0, isFinite(v) ? v : 0);
  });
  if (!progress.items || typeof progress.items !== "object") progress.items = {};
  ["firework", "superwood"].forEach(function (k) {
    const v = Math.floor(Number(progress.items[k]) || 0);
    progress.items[k] = Math.max(0, isFinite(v) ? v : 0);
  });
  if (!progress.buffs || typeof progress.buffs !== "object") progress.buffs = {};
  ["speed", "wood", "kick", "hunter"].forEach(function (k) {
    const v = Number(progress.buffs[k]) || 0;
    // v6.5: 예전/미래 시각 오류 방지 — 지금보다 훨씬 먼 만료 시각(7일 이상)은 버림
    progress.buffs[k] = (isFinite(v) && v > 0 && v < Date.now() + 7 * 86400000) ? v : 0;
  });
  if (progress.bestCatch && (typeof progress.bestCatch !== "object" || !fishById(progress.bestCatch.fishId))) progress.bestCatch = null;
  if (progress.firstDiscovery && (typeof progress.firstDiscovery !== "object" || !fishById(progress.firstDiscovery.fishId))) progress.firstDiscovery = null;
  if (!progress.teamScores || typeof progress.teamScores !== "object") progress.teamScores = { A: 0, B: 0 };
  if (typeof progress.teamScores.A !== "number" || !isFinite(progress.teamScores.A)) progress.teamScores.A = 0;
  if (typeof progress.teamScores.B !== "number" || !isFinite(progress.teamScores.B)) progress.teamScores.B = 0;
  // v8.3: 🪙 오늘의 동전치기 기록 정규화·병합 헬퍼 (coinflick.js의 순수 함수 사용 · DB 추가 SQL 없음)
  function normalizeCoinFlickRecords(src) {
    if (window.CoinFlick && typeof window.CoinFlick.normalize === "function") {
      try { return window.CoinFlick.normalize(src); } catch (e) {}
    }
    return (src && typeof src === "object") ? src : { roundKey: "", attempts: 0, bestCm: 0, history: [], lastResult: null, rounds: {}, settledRounds: [] };
  }
  function mergeCoinFlickRecords(a, b) {
    if (window.CoinFlick && typeof window.CoinFlick.merge === "function") {
      try { return window.CoinFlick.merge(a, b); } catch (e) {}
    }
    return normalizeCoinFlickRecords(a);
  }
  // v8.7: 주간 명예의 전당 상수 (normalizeArcadeRecords 호출 전에 초기화 필요)
  const KST_OFFSET_MS = 9 * 3600 * 1000;
  const ARCADE_WEEK_MS = 7 * 24 * 3600 * 1000;
  const ARCADE_WEEK_POINTS = [5, 3, 2, 1]; // 주간 종합 점수: 게임별 1위 5점 · 2위 3점 · 3위 2점 · 4위 1점
  const WEEKLY_CHAMPION_COINS = 300;
  const WEEKLY_CHAMPION_XP = 100;
  const ARCADE_HOF_MAX = 12;
  let arcadeClockOverride = null; // v8.7: 주간 명예의 전당 계산용 시계 (테스트에서 고정 가능)
  function arcadeNowMs() { return arcadeClockOverride !== null ? arcadeClockOverride : Date.now(); }
  // v7.0: 미니게임 허브 기록 정규화
  progress.arcade = normalizeArcadeRecords(progress.arcade);
  // v8.3: 오늘의 동전치기 기록 정규화 (기존 데이터 호환 · 기본값 안전 처리)
  if (progress.coinFlick && typeof progress.coinFlick !== "object") progress.coinFlick = null;
  progress.coinFlick = normalizeCoinFlickRecords(progress.coinFlick);
  // v8.4: 🎯 30초 프리킥 기록 정규화 (함수 선언은 스코프 내 호이스팅)
  if (progress.freeKick && typeof progress.freeKick !== "object") progress.freeKick = null;
  progress.freeKick = normalizeFreeKickRecords(progress.freeKick);
  progress.freeKickBest = Math.max(Math.floor(Number(progress.freeKickBest) || 0), progress.freeKick.bestScore || 0);
  // v8.2: 오늘의 미션 · 캠핑 지원금 · 정산 알림 키 정규화 (기존 데이터 호환 · 기본값 안전 처리)
  if (!progress.supportFund || typeof progress.supportFund !== "object") progress.supportFund = { date: "" };
  if (typeof progress.supportFund.date !== "string") progress.supportFund.date = "";
  if (!Array.isArray(progress.v82Notified)) progress.v82Notified = [];
  progress.v82Notified = progress.v82Notified.filter(function (k) { return typeof k === "string" && k.length > 0 && k.length <= 120; }).slice(-300);
  if (progress.dailyMission && typeof progress.dailyMission !== "object") progress.dailyMission = null;
  // v8.7: 🔥 불멍 체류 누적 보상 일일 한도 정규화 (KST 날짜 키 · 150코인/60분 분량)
  if (!progress.sitReward || typeof progress.sitReward !== "object") progress.sitReward = { date: "", coins: 0, xp: 0, minutes: 0 };
  if (typeof progress.sitReward.date !== "string") progress.sitReward.date = "";
  progress.sitReward.coins = Math.max(0, Math.min(150, Math.floor(Number(progress.sitReward.coins) || 0)));
  progress.sitReward.xp = Math.max(0, Math.min(300, Math.floor(Number(progress.sitReward.xp) || 0)));
  progress.sitReward.minutes = Math.max(0, Math.min(60, Math.floor(Number(progress.sitReward.minutes) || 0)));
  // v4 → v5 마이그레이션: 예전 archery 기록 제거
  delete progress.archeryBest;
  delete progress.archeryPlays;

  const defaultNotes = [
    { id: 1, author: "친구 2", text: "연못에서 52cm 송어 잡았다! 이겨 봐라 🎣", time: "방금 전", likes: 2, liked: false },
    { id: 2, author: "친구 3", text: "장작 10콤보 성공~ 모닥불 활활 🔥", time: "10분 전", likes: 1, liked: false }
  ];
  let notes = loadJSON("camp_v2_notes", defaultNotes);
  if (!Array.isArray(notes)) notes = defaultNotes.slice();

  // v6.0: profile.__v4 경량 미러 (칭호·낚싯대 등 — DB 동기화는 multiplayer.js profileExtras가 전체 __v4를 만듦)
  // v6.5: variantDex · variantMilestones · bait · items · bestCatch · firstDiscovery 추가 (기존 JSONB 그대로)
  function syncProfileV4() {
    profile.__v4 = {
      titles: progress.titles.slice(),
      selectedTitle: progress.selectedTitle || null,
      rodLv: progress.rodLv || 0,
      rodMax: progress.rodMax || 0,
      dexMilestones: progress.dexMilestones.slice(),
      sitCount: progress.sitCount || 0,
      betCount: progress.betCount || 0,
      quizWins: progress.quizWins || 0,
      variantDex: JSON.parse(JSON.stringify(progress.variantDex || {})),
      variantMilestones: progress.variantMilestones.slice(),
      bait: { worm: progress.bait.worm || 0, shrimp: progress.bait.shrimp || 0, golden: progress.bait.golden || 0 },
      items: { firework: progress.items.firework || 0, superwood: progress.items.superwood || 0 },
      bestCatch: progress.bestCatch ? Object.assign({}, progress.bestCatch) : null,
      firstDiscovery: progress.firstDiscovery ? Object.assign({}, progress.firstDiscovery) : null,
      // v7.0: 미니게임 허브 기록 (profile.__v4.arcade — DB 추가 SQL 없음)
      arcade: normalizeArcadeRecords(progress.arcade),
      // v8.3: 🪙 오늘의 동전치기 기록 (profile.__v4.coinFlick — DB 추가 SQL 없음)
      coinFlick: normalizeCoinFlickRecords(progress.coinFlick),
      // v8.4: 🎯 30초 프리킥 최고 기록 (profile.__v4.freeKick — DB 추가 SQL 없음)
      freeKick: normalizeFreeKickRecords(progress.freeKick),
      freeKickBest: progress.freeKickBest || 0,
      // v8.2: 오늘의 미션 · 캠핑 지원금 · 정산 알림 키 (기존 JSONB · 추가 SQL 없음)
      dailyMission: progress.dailyMission ? Object.assign({}, progress.dailyMission) : null,
      supportFund: { date: (progress.supportFund && progress.supportFund.date) || "" },
      v82Notified: progress.v82Notified.slice(-300),
      // v8.7: 🔥 불멍 체류 누적 보상 일일 한도 (기존 JSONB · 추가 SQL 없음)
      sitReward: { date: progress.sitReward.date || "", coins: progress.sitReward.coins || 0, xp: progress.sitReward.xp || 0, minutes: progress.sitReward.minutes || 0 }
    };
  }

  // =========================================================
  // v6.5: 버프(3분) · 특제 장작(xp2x 2분) · 폭죽 쇼 상태 · XP 지급 헬퍼
  //   - buffNow(): 테스트에서 시각을 고정할 수 있는 오버라이드 가능 시계
  // =========================================================
  let buffClockOverride = null;
  function buffNow() { return buffClockOverride !== null ? buffClockOverride : Date.now(); }
  let superFireUntil = 0;
  let xp2xUntil = 0;
  const fireworkShows = [];
  let fireworkShots = 0;
  function fmtMMSS(ms) {
    const totalSec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    const mm = Math.floor(totalSec / 60), ss = totalSec % 60;
    return (mm < 10 ? "0" : "") + mm + ":" + (ss < 10 ? "0" : "") + ss;
  }
  function expireBuffs() {
    const now = buffNow();
    let changed = false;
    ["speed", "wood", "kick", "hunter"].forEach(function (k) {
      if (progress.buffs[k] && progress.buffs[k] <= now) { progress.buffs[k] = 0; changed = true; }
    });
    if (superFireUntil && superFireUntil <= now) superFireUntil = 0;
    if (xp2xUntil && xp2xUntil <= now) xp2xUntil = 0;
    return changed;
  }
  function isBuffActive(type) { const t = progress.buffs[type] || 0; return t > buffNow(); }
  function isSuperFireActive() { return superFireUntil > buffNow(); }
  function isXp2xActive() { return xp2xUntil > buffNow(); }
  function activeBuffs() {
    const now = buffNow();
    const out = [];
    ["speed", "wood", "kick", "hunter"].forEach(function (k) {
      const t = progress.buffs[k] || 0;
      if (t > now) { const d = BUFF_DEFS[k]; out.push({ type: k, icon: d.icon, name: d.name, endsAt: t, remainingMs: t - now }); }
    });
    return out;
  }
  function applyBuff(type, silent) {
    const def = BUFF_DEFS[type];
    if (!def) return false;
    const now = buffNow();
    const prev = progress.buffs[type] || 0;
    progress.buffs[type] = Math.max(prev > now ? prev : now, now) + def.durationMs;
    saveAll();
    updateOwnBuffLabel();
    if (!silent) {
      showToast(def.icon + " " + def.name + " 버프! " + def.desc);
    }
    return true;
  }
  function buffMul(type) {
    let m = isBuffActive(type) ? (BUFF_DEFS[type].mul || 1) : 1;
    // v8.7: [보물 사냥꾼] 버프는 이동 속도에만 추가 +10%로 곱해 적용
    if (type === "speed" && isBuffActive("hunter")) m *= BUFF_DEFS.hunter.mul;
    return m;
  }
  function grantXP(n) {
    const base = Number(n) || 0;
    const gain = Math.round(base * (isXp2xActive() ? 2 : 1));
    progress.xp += gain;
    return gain;
  }
  function renderBuffTag(el, buffsArr, nowMs) {
    if (!el) return;
    el.innerHTML = "";
    const now = (typeof nowMs === "number") ? nowMs : buffNow();
    (buffsArr || []).forEach(function (b) {
      if (!b) return;
      const endsAt = Number(b.endsAt) || 0;
      const rem = endsAt - now;
      if (rem <= 0) return;
      const def = BUFF_DEFS[b.type] || null;
      const chip = document.createElement("span");
      chip.className = "buff-chip buff-" + (b.type || "");
      chip.setAttribute("data-buff", b.type || "");
      chip.setAttribute("data-ends", String(Math.round(endsAt)));
      chip.textContent = (def ? def.icon : (b.icon || "")) + " " + fmtMMSS(rem);
      el.appendChild(chip);
    });
  }
  function updateOwnBuffLabel() {
    if (typeof playerLbl === "undefined" || !playerLbl || !playerLbl.buffs) return;
    renderBuffTag(playerLbl.buffs, activeBuffs(), buffNow());
    updateHudBuff(); // v8.2: 상단 미니 HUD 버프 아이콘/남은 시간도 함께 갱신
  }
  function updateXp2xBanner() {
    const el = document.getElementById("xp2x-banner");
    if (!el) return;
    const on = isXp2xActive();
    el.classList.toggle("hidden", !on);
    if (!on) return;
    const t = document.getElementById("xp2x-time");
    if (t) t.textContent = fmtMMSS(xp2xUntil - buffNow());
  }
  function spawnSkyFirework() {
    const x = (Math.random() - 0.5) * 18;
    const z = -3 + (Math.random() - 0.5) * 16;
    const y = 9 + Math.random() * 5;
    spawnFirework(x, y, z);
    fireworkShots += 1;
  }
  function startFireworkShow(endsAt, opts) {
    opts = opts || {};
    fireworkShows.push({ endsAt: endsAt, nextAt: buffNow(), count: 0 });
    sfx("firework");
    if (opts.broadcast && typeof window.__CAMP_SEND_FIREWORK__ === "function") {
      try { window.__CAMP_SEND_FIREWORK__({ endsAt: endsAt, by: profile.name || "캠퍼" }); } catch (e) {}
    }
  }
  function tickFireworks() {
    const now = buffNow();
    for (let i = fireworkShows.length - 1; i >= 0; i--) {
      const s = fireworkShows[i];
      if (now >= s.endsAt) { fireworkShows.splice(i, 1); continue; }
      if (now >= s.nextAt && s.count < 30) {
        s.count += 1;
        s.nextAt = now + 300;
        spawnSkyFirework();
      }
    }
  }
  function launchFirework() {
    if ((progress.items.firework || 0) <= 0) { showToast("캠핑 폭죽이 없어요! 상점 [🎒 소모품·미끼]에서 구매해 보세요 🎆"); return false; }
    progress.items.firework -= 1;
    const endsAt = buffNow() + 3000;
    startFireworkShow(endsAt, { broadcast: true });
    showToast("🎆 캠핑 폭죽 발사! 3초간 하늘에 불꽃이 터져요!");
    saveAll(); updateHUD(); renderShop(); return true;
  }
  function applyRemoteFirework(p) {
    if (!p || typeof p !== "object") return false;
    const now = buffNow();
    const endsAt = (typeof p.endsAt === "number" && isFinite(p.endsAt)) ? p.endsAt : now + 3000;
    if (endsAt <= now) return false;
    startFireworkShow(endsAt, { broadcast: false });
    showToast("🎆 " + String(p.by || "친구").slice(0, 10) + "가 캠핑 폭죽을 쐈어요!");
    return true;
  }
  function useSuperwood() {
    if ((progress.items.superwood || 0) <= 0) { showToast("특제 장작이 없어요! 상점 [🎒 소모품·미끼]에서 구매해 보세요 🔥"); return false; }
    if (typeof playerObj === "undefined") return false;
    const p = playerObj.root.position;
    const nearFire = sitting || Math.hypot(p.x, p.z) <= 6.2;
    if (!nearFire) { showToast("🔥 모닥불 근처(또는 불멍 패널)에서 특제 장작을 사용할 수 있어요!"); return false; }
    progress.items.superwood -= 1;
    const endsAt = buffNow() + 120000;
    superFireUntil = endsAt;
    xp2xUntil = endsAt;
    sfx("firework");
    spawnFirework(0, 2.0, 0);
    spawnRing(0, 0.15, 0, 0xffb347, 0.8, 6.0, 0.9, 0.12);
    showToast("🔥 특제 장작 투입! 모닥불 불꽃 2배 · 2분간 캠핑장 전원 XP 2배!");
    addChatMessage({ kind: "system", name: "시스템", text: "🔥 특제 장작! 2분간 캠핑장 전원 XP 2배!", ts: Date.now() });
    if (typeof window.__CAMP_SEND_SUPERFIRE__ === "function") {
      try { window.__CAMP_SEND_SUPERFIRE__({ endsAt: endsAt, by: profile.name || "캠퍼" }); } catch (e) {}
    }
    saveAll(); updateHUD(); updateXp2xBanner(); renderShop(); return true;
  }
  function applyRemoteSuperfire(p) {
    if (!p || typeof p !== "object") return false;
    const now = buffNow();
    const endsAt = (typeof p.endsAt === "number" && isFinite(p.endsAt)) ? p.endsAt : now + 120000;
    if (endsAt <= now) return false;
    if (endsAt > xp2xUntil) xp2xUntil = endsAt;
    if (endsAt > superFireUntil) superFireUntil = endsAt;
    showToast("🔥 " + String(p.by || "친구").slice(0, 10) + "가 특제 장작을 넣었어요! 2분간 캠핑장 전원 XP 2배!");
    updateXp2xBanner();
    return true;
  }
  function checkVariantMilestones(silent) {
    if (!Array.isArray(progress.variantMilestones)) progress.variantMilestones = [];
    const got = variantCollectedCount();
    let changed = false;
    let lastMsg = "";
    VARIANT_MILESTONES.forEach(function (m) {
      if (got < m.count || progress.variantMilestones.indexOf(m.pct) >= 0) return;
      progress.variantMilestones.push(m.pct);
      progress.coins += m.coins;
      if (progress.titles.indexOf(m.title) < 0) progress.titles.push(m.title);
      changed = true;
      const t = titleById(m.title);
      const tname = t ? t.name : m.title;
      const msg = "🎉 변종 도감 " + m.pct + "%(" + m.count + "종) 달성! 칭호 [" + tname + "] 해금 + 🪙" + m.coins;
      lastMsg = msg;
      if (!silent) {
        showToast(msg);
        addChatMessage({ kind: "system", name: "시스템", text: msg, ts: Date.now() });
        showVariantCelebrate(m, tname);
      }
    });
    if (changed) {
      saveAll();
      updateHUD();
      if (typeof renderTitleList === "function") { try { renderTitleList(); } catch (e) {} }
      if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
    }
    return changed;
  }
  function showVariantCelebrate(m, tname) {
    const card = document.getElementById("variant-celebrate-modal");
    if (!card) return;
    const tt = document.getElementById("variant-celebrate-title");
    const dd = document.getElementById("variant-celebrate-desc");
    if (tt) tt.textContent = "🎉 변종 도감 " + m.pct + "% 달성! (" + m.count + "/380)";
    if (dd) dd.textContent = "칭호 [" + tname + "] 해금 + 🪙" + m.coins + " 보상!";
    card.classList.remove("hidden");
  }
  function saveAll() {
    syncProfileV4();
    saveJSON("camp_v4_profile", profile);
    saveJSON("camp_v2_progress", progress);
    saveJSON("camp_v2_notes", notes);
  }

  function getLevel() {
    return 1 + Math.floor(progress.xp / 100);
  }
  // v5.2: 캠핑·놀이 중심 랭킹 점수 공식 (공격 콤보는 1점으로 축소)
  // xp + goals*60 + chopBest*12 + fishDex*35 + quizWins*40 + (tentLv-1)*120 + props*35 + fishBest*2 + comboBest*1
  const SCORE_WEIGHTS = { goals: 60, chopBest: 12, fishDex: 35, quizWins: 40, tentLvStep: 120, props: 35, fishBest: 2, comboBest: 1 };
  function getScore() {
    return Math.round(
      (progress.xp || 0) +
      (progress.goals || 0) * SCORE_WEIGHTS.goals +
      (progress.chopBest || 0) * SCORE_WEIGHTS.chopBest +
      dexCollectedCount() * SCORE_WEIGHTS.fishDex +
      (progress.quizWins || 0) * SCORE_WEIGHTS.quizWins +
      ((progress.tentLv || 1) - 1) * SCORE_WEIGHTS.tentLvStep +
      progress.yardItems.length * SCORE_WEIGHTS.props +
      (progress.fishBest || 0) * SCORE_WEIGHTS.fishBest +
      (progress.comboBest || 0) * SCORE_WEIGHTS.comboBest
    );
  }

  // ---- v6.0: 칭호 해금/장착 · 도감 마일스톤 · 표시 이름 헬퍼 ----
  function myChatName() {
    return formatDisplayName(profile.name || "나", effectiveTitleId());
  }
  function checkTitles(silent) {
    if (!Array.isArray(progress.titles)) progress.titles = [];
    if (progress.titles.indexOf("newbie") < 0) progress.titles.push("newbie");
    const newly = [];
    TITLES.forEach(function (t) {
      if (progress.titles.indexOf(t.id) >= 0) return;
      let ok = false;
      try { ok = !!t.cond(); } catch (e) { ok = false; }
      if (ok) { progress.titles.push(t.id); newly.push(t); }
    });
    if (newly.length > 0) {
      saveAll();
      if (!silent) {
        newly.forEach(function (t) {
          showToast("🏅 새 칭호 해금: [" + t.name + "] (" + t.desc + ")");
        });
      }
      if (typeof renderTitleList === "function") { try { renderTitleList(); } catch (e) {} }
      if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
    }
    return newly;
  }
  function setSelectedTitle(id) {
    let next = id ? String(id) : "";
    if (next && progress.titles.indexOf(next) < 0) {
      showToast("아직 해금되지 않은 칭호예요!");
      return false;
    }
    // 같은 칭호를 한 번 더 누르면 해제(원클릭 장착/해제)
    if (next && progress.selectedTitle === next) next = "";
    progress.selectedTitle = next;
    saveAll();
    refreshOwnLabelText();
    updateOwnChatName();
    updateHUD();
    const rmEl = document.getElementById("rank-modal");
    if (rmEl && !rmEl.classList.contains("hidden")) renderRankModal();
    else if (typeof renderTitleList === "function") { try { renderTitleList(); } catch (e) {} }
    const t = next ? titleById(next) : null;
    showToast(t ? "🏅 칭호 장착: [" + t.name + "]" : "🏅 칭호 해제");
    if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
    return true;
  }
  function renderTitleList() {
    const el = document.getElementById("title-list");
    if (!el) return;
    el.innerHTML = "";
    TITLES.forEach(function (t) {
      const unlocked = progress.titles.indexOf(t.id) >= 0;
      const equipped = progress.selectedTitle === t.id;
      const row = document.createElement("div");
      row.className = "title-row" + (unlocked ? "" : " locked") + (equipped ? " equipped" : "");
      row.setAttribute("data-title", t.id);
      const lbl = document.createElement("span");
      lbl.className = "title-label";
      lbl.textContent = "[" + t.name + "]";
      const ds = document.createElement("span");
      ds.className = "title-desc";
      ds.textContent = unlocked ? t.desc : ("🔒 " + t.desc);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "title-btn" + (equipped ? " equipped" : "");
      btn.id = "title-btn-" + t.id;
      btn.setAttribute("data-title-btn", t.id);
      if (!unlocked) {
        btn.textContent = "🔒";
        btn.disabled = true;
      } else if (equipped) {
        btn.textContent = "장착 중 ✓";
        btn.addEventListener("click", function () { setSelectedTitle(t.id); }); // 다시 누르면 해제
      } else {
        btn.textContent = "장착";
        btn.addEventListener("click", function () { setSelectedTitle(t.id); });
      }
      row.appendChild(lbl); row.appendChild(ds); row.appendChild(btn);
      el.appendChild(row);
    });
  }
  function shopItemName(id) {
    const it = SHOP_ITEMS.find(function (x) { return x.id === id; });
    return it ? it.name : id;
  }
  function checkDexMilestones(silent) {
    if (!Array.isArray(progress.dexMilestones)) progress.dexMilestones = [];
    const got = dexCollectedCount();
    let changed = false;
    DEX_MILESTONES.forEach(function (m) {
      if (got < m.count || progress.dexMilestones.indexOf(m.count) >= 0) return;
      progress.dexMilestones.push(m.count);
      progress.coins += m.coins;
      if (progress.titles.indexOf(m.title) < 0) progress.titles.push(m.title);
      if (m.item) {
        if (progress.yardItems.indexOf(m.item) < 0) progress.yardItems.push(m.item);
        if (typeof tentOwner !== "undefined" && tentOwner[2]) tentOwner[2].yard = progress.yardItems.slice();
        if (typeof rebuildYardItems === "function" && typeof yards !== "undefined" && yards[2]) {
          try { rebuildYardItems(2); } catch (e) {}
        }
      }
      changed = true;
      const t = titleById(m.title);
      const msg = "🎁 도감 " + m.count + "종 달성! 칭호 [" + (t ? t.name : m.title) + "] 해금" + (m.item ? " + 🎁 " + shopItemName(m.item) : "") + " + 🪙" + m.coins;
      if (!silent) {
        showToast(msg);
        addChatMessage({ kind: "system", name: "시스템", text: msg, ts: Date.now() });
      }
    });
    if (changed) {
      saveAll();
      updateHUD();
      if (typeof renderTitleList === "function") { try { renderTitleList(); } catch (e) {} }
    }
    return changed;
  }
  let lastPeriodTitleUI = "__init__";
  function refreshOwnLabelText() {
    if (!playerLbl || !playerLbl.name) return;
    lastPeriodTitleUI = effectiveTitleId(); // v8.7: 직접 갱신 시에도 기간제 칭호 추적값 동기화
    playerLbl.name.textContent = formatDisplayName(profile.name || "나", effectiveTitleId());
  }
  // v8.7: 기간제 칭호([👑 주간 대장] · [보물 사냥꾼]) 시작·만료 시 라벨/HUD/채팅 이름 자동 갱신
  function syncPeriodTitleUI() {
    const cur = effectiveTitleId();
    if (cur === lastPeriodTitleUI) return false;
    lastPeriodTitleUI = cur;
    refreshOwnLabelText();
    const hn = document.getElementById("hud-name");
    if (hn) hn.textContent = formatDisplayName(profile.name || "캠퍼", cur);
    updateOwnChatName();
    return true;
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
    grantXP(20);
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
  // v8.2: 상단 미니 HUD — ⚔️ 콤보 표시 제거 · 활성 버프 아이콘(없으면 📖 도감 0/38) 표시
  const hudBuffEl = document.getElementById("hud-buff");
  // v5.1: ☰ 메뉴 · 💬 채팅창 · 대기 배너 · 스코어보드
  const chatPanelEl = document.getElementById("chat-panel");
  const chatBackdropEl = document.getElementById("chat-backdrop");
  const chatMessagesEl = document.getElementById("chat-messages");
  const chatBadgeEl = document.getElementById("chat-badge");
  const chatToggleBtn = document.getElementById("chat-toggle-btn");
  const chatCloseBtn = document.getElementById("chat-close-btn");
  // v8.6: [💬 채팅 | 📢 알림] 탭 · 알림 미읽음 점 · [F] 키캡 배지
  const chatTabChatBtn = document.getElementById("chat-tab-chat");
  const chatTabAlertsBtn = document.getElementById("chat-tab-alerts");
  const chatAlertDotEl = document.getElementById("chat-alert-dot");
  const contextWrapEl = document.getElementById("context-wrap");
  const contextKeycapEl = document.getElementById("context-keycap");
  const tentWrapEl = document.getElementById("tent-wrap");
  const tentKeycapEl = document.getElementById("tent-keycap");
  const freekickKeycapEl = document.getElementById("freekick-keycap");
  const logKeycapEl = document.getElementById("log-keycap");
  const hudMenuEl = document.getElementById("hud-menu");
  const hudMenuBackdrop = document.getElementById("hud-menu-backdrop");
  const menuBtn = document.getElementById("menu-btn");
  const menuCloseBtn = document.getElementById("menu-close-btn");
  const teamScoreboardEl = document.getElementById("team-scoreboard");

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2400);
  }

  // =========================================================
  // 3-B. v8.7: 비방해(Non-blocking) 이벤트 토스트 스택
  //   - 상단 구석 얇은 배너 · pointer-events: none (모달·미니게임·낚시·채팅 조작을 절대 방해하지 않음) · 3~5초 자동 페이드
  //   - 피버 시작/보물상자 등장/개봉/종료 카운트다운 경고가 모두 이 스택으로만 노출
  // =========================================================
  const eventToastStackEl = document.getElementById("event-toast-stack");
  const EVENT_TOAST_DEFAULT_MS = 4000;
  const EVENT_TOAST_MAX = 3;
  const eventToasts = [];
  let eventToastSeq = 0;
  function removeEventToast(id) {
    const i = eventToasts.findIndex(function (t) { return t.id === id; });
    if (i < 0) return false;
    const rec = eventToasts[i];
    if (rec && rec.el) {
      rec.el.classList.add("hide");
      if (rec.el.parentNode) rec.el.parentNode.removeChild(rec.el);
    }
    eventToasts.splice(i, 1);
    return true;
  }
  function showEventToast(title, sub, opts) {
    opts = opts || {};
    if (!eventToastStackEl) return null;
    const duration = Math.max(1200, Math.min(8000, Number(opts.duration) || EVENT_TOAST_DEFAULT_MS));
    const rec = {
      id: ++eventToastSeq,
      title: String(title == null ? "" : title),
      sub: sub ? String(sub) : "",
      kind: String(opts.kind || "info"),
      duration: duration,
      createdAt: (typeof performance !== "undefined" && performance && typeof performance.now === "function") ? performance.now() : Date.now()
    };
    const el = document.createElement("div");
    el.className = "event-toast event-toast-" + rec.kind;
    el.setAttribute("data-toast-id", String(rec.id));
    el.setAttribute("data-kind", rec.kind);
    const tEl = document.createElement("div");
    tEl.className = "event-toast-title";
    tEl.textContent = rec.title;
    el.appendChild(tEl);
    if (rec.sub) {
      const sEl = document.createElement("div");
      sEl.className = "event-toast-sub";
      sEl.textContent = rec.sub;
      el.appendChild(sEl);
    }
    eventToastStackEl.appendChild(el);
    rec.el = el;
    eventToasts.push(rec);
    while (eventToasts.length > EVENT_TOAST_MAX) {
      const old = eventToasts.shift();
      if (old && old.el) { old.el.classList.add("hide"); if (old.el.parentNode) old.el.parentNode.removeChild(old.el); }
    }
    setTimeout(function () { removeEventToast(rec.id); }, duration);
    return rec;
  }
  function clearEventToasts() {
    while (eventToasts.length) {
      const rec = eventToasts.pop();
      if (rec && rec.el && rec.el.parentNode) rec.el.parentNode.removeChild(rec.el);
    }
    return true;
  }

  function updateHUD() {
    document.getElementById("hud-name").textContent = formatDisplayName(profile.name || "캠퍼", effectiveTitleId());
    document.getElementById("hud-lv").textContent = "Lv." + getLevel();
    document.getElementById("hud-coins").textContent = "🪙 " + progress.coins;
    document.getElementById("hud-goals").textContent = "⚽ " + progress.goals;
    updateHudBuff(); // v8.2: 활성 버프 아이콘 또는 📖 도감 수 (콤보 표시 제거)
    refreshDailyUI(); // v8.2: 오늘의 미션 미니 패널 · 캠핑 지원금 버튼 갱신
    updateTentNotifyDots(); // v7.0: 다음 텐트 레벨업 가능 시 ☰ 메뉴 · ⛺ 내 텐트·상점 알림 점
    updateV8NotifyDots();   // v8.0: 승부예측(미정산 당첨금) · 미니로또(추첨 완료/미수령) 알림 점
  }

  function openModal(id) {
    // v8.2: 통합 허브 경유 호환 (승부예측/미니로또 모달 id는 내부 패널)
    if (id === "predictions-modal") { openGamesTab("predictions"); return; }
    if (id === "lotto-modal") { openGamesTab("lotto"); return; }
    document.getElementById(id).classList.remove("hidden");
  }
  function closeModal(id) {
    if (id === "predictions-modal" || id === "lotto-modal") id = "games-modal";
    document.getElementById(id).classList.add("hidden");
  }
  document.querySelectorAll("[data-close]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const id = btn.getAttribute("data-close");
      if (id === "fish-modal") { closeFishPanel(); return; } // v8.5.1: 낚시 패널 닫기 = 미정산 어획 자동 판매
      closeModal(id);
      if (id === "chop-modal") stopChopGame();
      if (id === "arcade-modal" && window.Arcade && typeof window.Arcade.closeHub === "function") { try { window.Arcade.closeHub(true); } catch (e) {} }
      if (id === "settle-notice-modal") { try { clearSettleNotices(); } catch (e) {} }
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
    const lbl = document.createElement("span");
    lbl.className = "lc-label";
    lbl.textContent = "💬 마지막 대화";
    lastChatBar.appendChild(lbl);
    if (lastChats.length === 0) {
      // v8.6: 유저 채팅이 아직 없으면 기본 대기 문구 표시 (시스템 로그는 배너를 채우지 않음)
      const hint = document.createElement("span");
      hint.className = "lc-empty";
      hint.textContent = "아직 대화가 없어요";
      lastChatBar.appendChild(hint);
      return;
    }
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
      mine.name = myChatName();
      renderLastChatBar();
    }
  }

  const savedChat = loadJSON("camp_v4_lastchat", null);
  let chatText = (savedChat && typeof savedChat.text === "string") ? savedChat.text.slice(0, 36) : "";
  let chatTs = 0;
  let chatKind = "me";

  // =========================================================
  // 4-B. v5.1: 별도 채팅창 · v8.6: [💬 채팅 | 📢 알림] 탭 분리
  //   · 유저 채팅(kind me/friend) ↔ 시스템·자동 알림(kind system/boast) 분리 표시
  //   · 종류별 보관 한도 분리 — 메모리 각 80개 · localStorage 각 50개 (도배 시 대화 유실 방지)
  //   · 기존 localStorage 키·배열 포맷(camp_v51_chat_history)과 broadcast 포맷 그대로 유지
  // =========================================================
  const CHAT_HISTORY_MAX = 80;      // 종류별 메모리 최대 보관
  const CHAT_HISTORY_STORE = 50;    // 종류별 localStorage 최대 보관
  const CHAT_HISTORY_KEY = "camp_v51_chat_history";
  let chatTab = "chat";             // "chat" | "alerts"
  let chatAlertUnread = 0;          // [📢 알림] 탭 미읽음 수
  function isUserChatKind(kind) { return kind === "me" || kind === "friend"; }
  function isUserChatMessage(m) { return !!m && isUserChatKind(m.kind); }
  function isAlertMessage(m) { return !!m && !isUserChatKind(m.kind); }
  function limitChatHistory(list, perKindMax) {
    const users = [], alerts = [];
    list.forEach(function (m) { if (isUserChatMessage(m)) users.push(m); else alerts.push(m); });
    return users.slice(-perKindMax).concat(alerts.slice(-perKindMax)).sort(function (a, b) { return a.ts - b.ts; });
  }
  let chatHistory = loadJSON(CHAT_HISTORY_KEY, []);
  if (!Array.isArray(chatHistory)) chatHistory = [];
  chatHistory = limitChatHistory(chatHistory.filter(function (m) {
    return m && typeof m.text === "string" && typeof m.ts === "number" && isFinite(m.ts);
  }).map(function (m) {
    return {
      ts: m.ts,
      time: (typeof m.time === "string" && m.time) ? m.time : formatChatTime(m.ts),
      name: String(m.name || "친구").slice(0, 24), // v8.7: 기간제 칭호 포함 이름이 잘리지 않게 24자
      text: String(m.text).slice(0, 80),
      kind: (m.kind === "me" || m.kind === "system" || m.kind === "boast") ? m.kind : "friend"
    };
  }), CHAT_HISTORY_MAX);
  let chatOpen = false;
  let chatUnread = 0;               // 유저 채팅(친구 글) 미읽음 수 → 상단 💬 배지

  function formatChatTime(ts) {
    const d = new Date(ts || Date.now());
    const h = d.getHours(), m = d.getMinutes();
    return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
  }
  function updateChatBadge() {
    if (chatBadgeEl) {
      if (chatUnread > 0) {
        chatBadgeEl.textContent = chatUnread > 99 ? "99+" : String(chatUnread);
        chatBadgeEl.classList.remove("hidden");
      } else {
        chatBadgeEl.textContent = "";
        chatBadgeEl.classList.add("hidden");
      }
    }
    if (chatTabChatBtn) chatTabChatBtn.classList.toggle("has-unread", chatUnread > 0);
    if (chatToggleBtn) chatToggleBtn.classList.toggle("has-alert-dot", chatAlertUnread > 0);
  }
  function updateAlertDot() {
    if (chatAlertDotEl) chatAlertDotEl.classList.toggle("hidden", !(chatAlertUnread > 0));
    if (chatTabAlertsBtn) chatTabAlertsBtn.classList.toggle("has-unread", chatAlertUnread > 0);
    if (chatToggleBtn) chatToggleBtn.classList.toggle("has-alert-dot", chatAlertUnread > 0);
  }
  function updateChatTabUI() {
    if (chatTabChatBtn) {
      chatTabChatBtn.classList.toggle("active", chatTab === "chat");
      chatTabChatBtn.setAttribute("aria-selected", chatTab === "chat" ? "true" : "false");
    }
    if (chatTabAlertsBtn) {
      chatTabAlertsBtn.classList.toggle("active", chatTab === "alerts");
      chatTabAlertsBtn.setAttribute("aria-selected", chatTab === "alerts" ? "true" : "false");
    }
  }
  function visibleChatMessages() {
    return chatHistory.filter(chatTab === "alerts" ? isAlertMessage : isUserChatMessage);
  }
  function setChatTab(tab) {
    chatTab = (tab === "alerts") ? "alerts" : "chat";
    if (chatTab === "alerts") {
      chatAlertUnread = 0; // 알림 탭을 열어 확인하면 미읽음 점 숨김
      updateAlertDot();
    } else {
      chatUnread = 0;
      updateChatBadge();
    }
    updateChatTabUI();
    renderChatHistory();
    scrollChatToBottom();
    return chatTab;
  }
  function persistChatHistory() {
    try {
      // v8.6: 유저 채팅 50개 · 알림 50개를 각각 보관해 합쳐 저장 (기존 키·배열 포맷 유지)
      const users = chatHistory.filter(isUserChatMessage).slice(-CHAT_HISTORY_STORE);
      const alerts = chatHistory.filter(isAlertMessage).slice(-CHAT_HISTORY_STORE);
      const merged = users.concat(alerts).sort(function (a, b) { return a.ts - b.ts; });
      saveJSON(CHAT_HISTORY_KEY, merged.map(function (m) {
        return { ts: m.ts, time: m.time, name: m.name, text: m.text, kind: m.kind };
      }));
    } catch (e) {}
  }
  function renderChatHistory() {
    if (!chatMessagesEl) return;
    chatMessagesEl.innerHTML = "";
    const list = visibleChatMessages();
    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "chat-empty";
      empty.textContent = chatTab === "alerts" ? "아직 알림이 없어요." : "아직 대화가 없어요. 첫 마디를 건네 보세요!";
      chatMessagesEl.appendChild(empty);
      return;
    }
    list.forEach(function (m) {
      const row = document.createElement("div");
      row.className = "chat-msg " + (m.kind || "friend");
      const tm = document.createElement("span");
      tm.className = "chat-time";
      tm.textContent = "[" + m.time + "]";
      const nm = document.createElement("span");
      nm.className = "chat-author";
      nm.textContent = (m.name || "친구") + ":";
      const tx = document.createElement("span");
      tx.className = "chat-text";
      tx.textContent = " " + m.text;
      row.appendChild(tm);
      row.appendChild(nm);
      row.appendChild(tx);
      chatMessagesEl.appendChild(row);
    });
  }
  function scrollChatToBottom() {
    if (!chatMessagesEl) return;
    try { chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight || 0; } catch (e) {}
  }
  function addChatMessage(entry) {
    if (!entry) return null;
    const text = String(entry.text || "").trim().slice(0, 80);
    if (!text) return null;
    let ts = (typeof entry.ts === "number" && isFinite(entry.ts)) ? entry.ts : Date.now();
    const kind = (entry.kind === "me" || entry.kind === "system" || entry.kind === "boast") ? entry.kind : "friend";
    const name = String(entry.name || "친구").slice(0, 24); // v8.7: 기간제 칭호 포함 이름이 잘리지 않게 24자
    const last = chatHistory[chatHistory.length - 1];
    // ts 단조 증가 보장 (같은 ms에 여러 메시지가 와도 순서·구분 보존)
    if (last && ts <= last.ts) ts = last.ts + 1;
    const msg = { ts: ts, time: formatChatTime(ts), name: name, text: text, kind: kind };
    chatHistory.push(msg);
    chatHistory = limitChatHistory(chatHistory, CHAT_HISTORY_MAX);
    persistChatHistory();
    const userMsg = isUserChatKind(kind);
    // 내가 보낸 채팅은 [💬 채팅] 탭에 바로 보이도록 — 알림 탭을 보던 중이어도 채팅 탭으로 전환
    if (kind === "me" && chatOpen && chatTab !== "chat") {
      chatTab = "chat";
      chatUnread = 0; // 채팅 탭으로 전환해 내 글을 보므로 유저 채팅 미읽음도 해제
      updateChatTabUI();
      updateChatBadge();
    }
    if (chatOpen) {
      if ((userMsg && chatTab === "chat") || (!userMsg && chatTab === "alerts")) {
        renderChatHistory();
        scrollChatToBottom();
      }
    }
    if (userMsg) {
      if (kind === "friend" && !(chatOpen && chatTab === "chat")) {
        chatUnread = Math.min(99, chatUnread + 1);
        updateChatBadge();
      }
    } else {
      if (!(chatOpen && chatTab === "alerts")) {
        chatAlertUnread = Math.min(99, chatAlertUnread + 1);
        updateAlertDot();
      }
    }
    return msg;
  }
  function openChat() {
    closeMenu();
    chatOpen = true;
    chatUnread = 0;
    chatTab = "chat"; // v8.6: 채팅창을 열면 기본 [💬 채팅] 탭
    updateChatBadge();
    updateChatTabUI();
    if (chatPanelEl) chatPanelEl.classList.remove("hidden");
    if (chatBackdropEl) chatBackdropEl.classList.remove("hidden");
    renderChatHistory();
    scrollChatToBottom();
  }
  function closeChat() {
    chatOpen = false;
    if (chatPanelEl) chatPanelEl.classList.add("hidden");
    if (chatBackdropEl) chatBackdropEl.classList.add("hidden");
  }
  function toggleChat() {
    if (chatOpen) closeChat(); else openChat();
  }
  function openMenu() {
    if (chatOpen) closeChat();
    if (hudMenuEl) hudMenuEl.classList.remove("hidden");
    if (hudMenuBackdrop) hudMenuBackdrop.classList.remove("hidden");
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "true");
  }
  function closeMenu() {
    if (hudMenuEl) hudMenuEl.classList.add("hidden");
    if (hudMenuBackdrop) hudMenuBackdrop.classList.add("hidden");
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
  }
  function isMenuOpen() {
    return !!(hudMenuEl && !hudMenuEl.classList.contains("hidden"));
  }
  function sendChatMessage() {
    if (!chatInput) return;
    const text = chatInput.value.trim();
    if (!text) return;
    // v8.6: [📢 알림] 탭을 보던 중 입력해도 전송 시 [💬 채팅] 탭으로 전환해 내 말풍선이 바로 보이게
    if (chatOpen && chatTab !== "chat") {
      chatTab = "chat";
      chatUnread = 0;
      updateChatTabUI();
      updateChatBadge();
    }
    setSpeech(text);
    chatInput.value = "";
    if (chatOpen) { renderChatHistory(); scrollChatToBottom(); }
    // v5.2: 실시간 초성 대결 중이면 일반 채팅 입력을 정답으로 판정 (선착순)
    checkLiveQuizAnswer(text);
  }

  if (menuBtn) menuBtn.addEventListener("click", function () { if (isMenuOpen()) closeMenu(); else openMenu(); });
  if (menuCloseBtn) menuCloseBtn.addEventListener("click", closeMenu);
  if (hudMenuBackdrop) hudMenuBackdrop.addEventListener("click", closeMenu);
  if (chatToggleBtn) chatToggleBtn.addEventListener("click", toggleChat);
  if (chatCloseBtn) chatCloseBtn.addEventListener("click", closeChat);
  if (chatBackdropEl) chatBackdropEl.addEventListener("click", closeChat);
  if (lastChatBar) lastChatBar.addEventListener("click", openChat);
  if (chatTabChatBtn) chatTabChatBtn.addEventListener("click", function () { setChatTab("chat"); });
  if (chatTabAlertsBtn) chatTabAlertsBtn.addEventListener("click", function () { setChatTab("alerts"); });
  if (chatInput) {
    chatInput.addEventListener("keydown", function (e) {
      if (e && e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendChatMessage();
      }
    });
  }
  // 메뉴 항목: 누르면 메뉴가 자동으로 닫힘 (v6.0: 3개 섹션 · v8.2: 🍀 예측 · 로또 1버튼 통합 · v8.4: ⚽ 축구장 바로가기 추가)
  const MENU_ITEM_IDS = ["profile-btn", "menu-home-btn", "open-shop-btn", "open-chop-btn", "open-fish-btn", "open-bet-btn", "open-board-btn", "open-rank-btn", "photo-btn", "open-arcade-btn", "open-games-btn", "open-pitch-btn", "time-btn", "menu-match-target-btn"];
  MENU_ITEM_IDS.forEach(function (id) {
    const b = document.getElementById(id);
    if (b) b.addEventListener("click", function () { closeMenu(); });
  });
  // v8.2: 🎯 오늘의 미션 미니 패널 → 상세 모달
  (function () {
    const mp = document.getElementById("daily-mission-panel");
    if (mp) {
      const openMission = function () { closeMenu(); renderDailyMissionUI(); updateSupportFundUI(); openModal("daily-mission-modal"); };
      mp.addEventListener("click", openMission);
      mp.addEventListener("keydown", function (e) { if (e && (e.key === "Enter" || e.key === " ")) { if (e.preventDefault) e.preventDefault(); openMission(); } });
    }
    ["shop-support-fund-btn", "mission-support-fund-btn", "games-support-fund-btn"].forEach(function (id) {
      const b = document.getElementById(id);
      if (b) b.addEventListener("click", function () { claimSupportFund(); });
    });
  })();

  // ---- v6.5: 효과음 [🔊/🔇] 토글 · 첫 클릭 시 AudioContext 활성화 ----
  (function () {
    const sb = document.getElementById("sound-toggle-btn");
    if (sb) sb.addEventListener("click", function () { toggleSound(); });
    renderSoundToggle();
  })();
  document.addEventListener("click", function () { ensureAudioContext(); sfx("click"); }, true);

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
  function renderPresetRow() {
    const el = document.getElementById("preset-row");
    if (!el) return;
    el.innerHTML = "";
    SHEEP_PRESETS.forEach(function (p) {
      const active = p.cfg.woolIdx === profile.woolIdx && p.cfg.hornHat === profile.hornHat && p.cfg.glasses === profile.glasses && p.cfg.neck === profile.neck;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "preset-btn" + (active ? " active" : "");
      b.setAttribute("data-preset", p.id);
      b.textContent = p.emoji + " " + p.name;
      b.onclick = function () { applyPreset(p); };
      el.appendChild(b);
    });
    const rnd = document.createElement("button");
    rnd.type = "button";
    rnd.id = "preset-random-btn";
    rnd.className = "preset-btn random";
    rnd.textContent = "🎲 랜덤";
    rnd.onclick = randomPreset;
    el.appendChild(rnd);
  }
  function applyPreset(p) {
    if (!p || !p.cfg) return;
    Object.assign(profile, p.cfg);
    sanitizeProfile();
    saveAll();
    renderCustomizerUI();
    refreshPlayerModel();
    showToast("✨ " + p.name + " 스타일 바로 적용!");
  }
  function randomPreset() {
    profile.woolIdx = Math.floor(Math.random() * WOOL_COLORS.length);
    profile.faceToneIdx = Math.floor(Math.random() * FACE_TONES.length);
    profile.hornHat = HORN_HATS[Math.floor(Math.random() * HORN_HATS.length)].id;
    profile.glasses = GLASSES[Math.floor(Math.random() * GLASSES.length)].id;
    profile.neck = NECKS[Math.floor(Math.random() * NECKS.length)].id;
    profile.face = FACES[Math.floor(Math.random() * FACES.length)].id;
    profile.accentIdx = Math.floor(Math.random() * ACCENTS.length);
    sanitizeProfile();
    saveAll();
    renderCustomizerUI();
    refreshPlayerModel();
    showToast("🎲 랜덤 양 스타일 완성!");
  }
  function renderCustomizerUI() {
    nickInput.value = profile.name || "";
    renderPresetRow();
    makeSwatches("wool-row", WOOL_COLORS, profile.woolIdx, function (i) { profile.woolIdx = i; });
    makeSwatches("facetone-row", FACE_TONES, profile.faceToneIdx, function (i) { profile.faceToneIdx = i; });
    makeChips("hornhat-row", HORN_HATS, profile.hornHat, function (id) { profile.hornHat = id; });
    makeChips("glasses-row", GLASSES, profile.glasses, function (id) { profile.glasses = id; });
    makeChips("neck-row", NECKS, profile.neck, function (id) { profile.neck = id; });
    makeChips("face-row", FACES, profile.face, function (id) { profile.face = id; });
    makeSwatches("accent-row", ACCENTS, profile.accentIdx, function (i) { profile.accentIdx = i; });
  }
  const detailToggleBtn = document.getElementById("detail-toggle-btn");
  const detailPanelEl = document.getElementById("detail-panel");
  if (detailToggleBtn && detailPanelEl) {
    detailToggleBtn.setAttribute("aria-expanded", detailPanelEl.classList.contains("hidden") ? "false" : "true");
    detailToggleBtn.addEventListener("click", function () {
      const nowHidden = detailPanelEl.classList.toggle("hidden");
      detailToggleBtn.textContent = nowHidden ? "⚙️ 세부 꾸미기" : "🎨 세부 꾸미기 접기";
      detailToggleBtn.setAttribute("aria-expanded", nowHidden ? "false" : "true");
    });
  }
  nickInput.addEventListener("input", function () {
    profile.name = nickInput.value.trim().slice(0, 10);
    refreshOwnLabelText();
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
  // v8.2: 게시판 글 추가 — 사용자가 직접 작성한 글([쪽지 붙이기]) 전용.
  //   낚시 자랑·사다리·미니게임 탈환·승부예측/미니로또 축하 등 자동/이벤트 글은 채팅에만 남기고 이 함수를 호출하지 않는다.
  function addBoardNote(text, author, skipRemote) {
    const t = String(text || "").trim();
    if (!t) return;
    notes.unshift({ id: Date.now(), author: author || profile.name || "캠퍼", text: t, time: "방금 전", likes: 0, liked: false });
    if (notes.length > 25) notes.pop();
    saveAll();
    renderNotes();
    if (!skipRemote && typeof window.__CAMP_POST_NOTE__ === "function") {
      try { window.__CAMP_POST_NOTE__(author || profile.name || "캠퍼", t); } catch (e) {}
    }
  }
  document.getElementById("post-note-btn").addEventListener("click", function () {
    const inp = document.getElementById("note-input");
    const text = inp.value.trim();
    if (!text) return showToast("내용을 입력해 주세요!");
    addBoardNote(text, profile.name || "캠퍼", true);
    inp.value = "";
    grantXP(10);
    progress.coins += 5;
    saveAll();
    updateHUD();
    showToast("게시판에 쪽지를 남겼어요! (+5 코인)");
  });

  // =========================================================
  // 7. Woodchopping 10s Rhythm Game (v5 · ← / → 번갈아)
  // =========================================================
  const CHOP_TIME_LIMIT = 10.0;
  let chopPlaying = false, chopTimeLeft = 0, chopSplits = 0, chopCombo = 0, chopComboTimer = 0;
  let chopNextDir = null, chopBestCombo = 0, chopAnimT = 0, chopEndHandled = true;
  function updateChopUI() {
    const timeEl = document.getElementById("chop-time");
    if (timeEl) timeEl.textContent = Math.max(0, chopTimeLeft).toFixed(1);
    document.getElementById("chop-splits").textContent = chopSplits;
    document.getElementById("chop-combo").textContent = chopCombo;
    document.getElementById("chop-best").textContent = progress.chopBest || 0;
    const cLogs = document.getElementById("chop-coins-logs");
    if (cLogs) cLogs.textContent = progress.logs;
    document.getElementById("chop-coins").textContent = progress.coins;
    const fill = document.getElementById("chop-combo-fill");
    if (fill) fill.style.width = Math.min(100, chopCombo * 5) + "%";
    const bL = document.getElementById("chop-btn-left");
    const bR = document.getElementById("chop-btn-right");
    if (bL && bR) {
      bL.classList.toggle("next", chopPlaying && chopNextDir === "left");
      bR.classList.toggle("next", chopPlaying && chopNextDir === "right");
      bL.classList.toggle("dim", chopPlaying && chopNextDir === "right");
      bR.classList.toggle("dim", chopPlaying && chopNextDir === "left");
    }
    const hint = document.getElementById("chop-hint");
    if (hint) {
      if (!chopPlaying) hint.textContent = "시작 버튼을 누르면 10초 도전이 시작돼요!";
      else if (!chopNextDir) hint.textContent = "◀ 또는 ▶ 아무 쪽이나! 그다음부터 번갈아 누르세요!";
      else hint.textContent = (chopNextDir === "left" ? "◀ 왼쪽!" : "오른쪽! ▶") + " 번갈아 누르세요!";
    }
  }
  function resetChopState() {
    chopPlaying = false; chopTimeLeft = CHOP_TIME_LIMIT; chopSplits = 0; chopCombo = 0; chopComboTimer = 0;
    chopNextDir = null; chopBestCombo = 0; chopAnimT = 0; chopEndHandled = true;
    const res = document.getElementById("chop-result");
    if (res) { res.textContent = "준비되면 시작 버튼을 눌러 주세요!"; res.style.color = "#ffd699"; }
    const st = document.getElementById("chop-start-btn");
    if (st) { st.disabled = false; st.textContent = "🪓 장작 패기 시작!"; }
    updateChopUI();
  }
  function startChopGame() {
    chopPlaying = true; chopTimeLeft = CHOP_TIME_LIMIT; chopSplits = 0; chopCombo = 0; chopComboTimer = 0;
    chopNextDir = null; chopBestCombo = 0; chopEndHandled = false;
    const res = document.getElementById("chop-result");
    res.textContent = "🔥 10초 시작! ← / → 번갈아 눌러 통나무를 쪼개자!";
    res.style.color = "#ffe066";
    const st = document.getElementById("chop-start-btn");
    st.disabled = true; st.textContent = "⏱ 진행 중...";
    updateChopUI();
  }
  function swingChopAxe() {
    chopAnimT = 0.22;
    spawnBurst(chopSpot.x + 0.2, 1.1, chopSpot.z, [0xd9a066, 0xb07a45, 0xf3d9b1, 0x8a5a32], 7, 0.1);
    spawnRing(chopSpot.x, 0.12, chopSpot.z, 0xffd166, 0.35, 1.7, 0.3, 0.06);
  }
  function pressChop(dir) {
    if (!chopPlaying) return;
    const res = document.getElementById("chop-result");
    if (chopNextDir && dir !== chopNextDir) {
      chopCombo = 0; chopComboTimer = 0;
      res.textContent = "❌ 방향이 반대! ← / → 번갈아 눌러야 해요";
      res.style.color = "#fda4af";
      updateChopUI();
      return;
    }
    chopSplits += 1;
    chopCombo += 1;
    chopComboTimer = 0.95;
    if (chopCombo > chopBestCombo) chopBestCombo = chopCombo;
    chopNextDir = dir === "left" ? "right" : "left";
    swingChopAxe();
    sfx("chop", { combo: chopCombo }); // v6.5: 탁! (콤보 ↑ → 음높이 미세 상승)
    const logVis = document.getElementById("chop-log-visual");
    if (logVis) {
      logVis.textContent = chopSplits >= 30 ? "🪵🪵🪵🪵" : chopSplits >= 20 ? "🪵🪵🪵" : chopSplits >= 10 ? "🪵🪵" : "🪵";
      logVis.classList.add("swing");
      setTimeout(function () { logVis.classList.remove("swing"); }, 90);
    }
    if (chopCombo % 5 === 0) {
      spawnPopup(chopSpot.x, 2.0, chopSpot.z, chopCombo + " 콤보!", "combo");
    }
    res.textContent = "🪓 쾅! 통나무 " + chopSplits + "개 쪼갬" + (chopCombo >= 3 ? " · " + chopCombo + "콤보!" : "");
    res.style.color = "#86efac";
    updateChopUI();
  }
  function finishChopGame() {
    if (chopEndHandled) return;
    chopEndHandled = true; chopPlaying = false; chopTimeLeft = 0;
    const splits = chopSplits;
    const logs = splits;
    // v8.7 (사용자 확정): 장작 패기 보상 정확히 25% 하향 · 판당 상한(cap) 없음
    //   - 기존: bonus 12 / baseCoins = splits*3 + bonus / xp = splits*4 + bonus
    //   - 변경: rawBonus 12 → bonus 9 · baseCoins = round((splits*3 + rawBonus) * 0.75) · xp = splits*3 + 9
    //   - 100타 + 10콤보: baseCoins = round(312*0.75) = 234 (버프 ×1.5 = 351) · xp = 309
    const rawBonus = chopBestCombo >= 10 ? 12 : 0;
    const bonus = chopBestCombo >= 10 ? 9 : 0;
    const baseCoins = Math.round((splits * 3 + rawBonus) * 0.75);
    // v6.5: 고급 어류 구이 버프(🔥 장작의 손맛) → 장작 패기 코인 1.5배 (그대로 유지)
    const woodBuff = isBuffActive("wood");
    const coins = woodBuff ? Math.round(baseCoins * BUFF_DEFS.wood.mul) : baseCoins;
    const xp = splits * 3 + bonus;
    const isRecord = splits > (progress.chopBest || 0);
    if (isRecord) progress.chopBest = splits;
    progress.chopPlays = (progress.chopPlays || 0) + 1;
    progress.logs += logs;
    progress.coins += coins;
    const gainedXp = grantXP(xp);
    saveAll();
    updateHUD();
    const res = document.getElementById("chop-result");
    res.textContent = "🏁 10초 종료! 통나무 " + splits + "개 쪼갬 · 공용 장작 +" + logs + " · 🪙 +" + coins + (woodBuff ? " (🔥×1.5 버프)" : "") + " · XP +" + gainedXp + (isRecord ? " 🏆 신기록!" : "");
    res.style.color = "#ffe066";
    const st = document.getElementById("chop-start-btn");
    st.disabled = false; st.textContent = "🔄 다시 도전!";
    spawnFirework(chopSpot.x, 1.4, chopSpot.z);
    spawnRing(chopSpot.x, 0.12, chopSpot.z, 0xffe066, 0.6, 3.4, 0.6, 0.09);
    showToast("🪓 장작 " + splits + "개 완료! 공용 장작 +" + logs + " · 🪙 +" + coins);
    checkTitles();
    if (typeof window.__CAMP_SYNC__ === "function") window.__CAMP_SYNC__();
    updateChopUI();
  }
  function stopChopGame() {
    chopPlaying = false;
    updateChopUI();
  }
  function openChopModal() {
    resetChopState();
    openModal("chop-modal");
  }
  document.getElementById("chop-start-btn").addEventListener("click", function () {
    startChopGame();
  });
  function bindDirBtn(id, dir) {
    const el = document.getElementById(id);
    if (!el) return;
    let lastPtr = 0;
    el.addEventListener("pointerdown", function (e) {
      if (e && e.preventDefault) e.preventDefault();
      lastPtr = Date.now();
      pressChop(dir);
    });
    el.addEventListener("click", function () {
      if (Date.now() - lastPtr < 500) return;
      pressChop(dir);
    });
  }
  bindDirBtn("chop-btn-left", "left");
  bindDirBtn("chop-btn-right", "right");
  function updateChopTimers(dt) {
    if (chopPlaying) {
      chopTimeLeft -= dt;
      if (chopComboTimer > 0) {
        chopComboTimer -= dt;
        if (chopComboTimer <= 0 && chopCombo > 0) chopCombo = 0;
      }
      if (chopTimeLeft <= 0) finishChopGame();
      updateChopUI();
    }
  }

  // =========================================================
  // 8. Pond Fishing → 38종 도감 · 낚싯대 3단계 · 마일스톤 (v6.0)
  // =========================================================
  let fishPhase = "idle"; // idle | waiting | bite
  let fishTimer = null;
  let lastFishCatch = null;
  // v6.5: 4개 낚시 포인트 + 미끼 선택 상태
  let fishPoint = "pond";
  try { const fp = loadJSON("camp_v65_fish_point", null); if (fp && FISH_POINTS.some(function (p) { return p.id === fp; })) fishPoint = fp; } catch (e) {}
  let selectedBait = "basic";
  let activeCastBait = "basic";
  function fishPeriodNow() {
    // 밤(19~05시 KST 또는 수동 밤)만 night 풀, 낮·노을은 day 풀
    try {
      const st = currentTimeState();
      return st.period === "night" ? "night" : "day";
    } catch (e) { return "day"; }
  }
  function updateFishTimeBadge() {
    const el = document.getElementById("fish-time-badge");
    if (!el) return;
    const p = fishPeriodNow();
    const pool = fishPoolFor(p);
    const nightPool = fishPoolFor("night").length;
    const dayPool = fishPoolFor("day").length;
    if (p === "night") el.textContent = "🌙 밤 시간대 · " + nightPool + "종 출현 (낮엔 다른 " + dayPool + "종!)";
    else el.textContent = "☀️ 낮 시간대 · " + dayPool + "종 출현 (밤엔 다른 " + nightPool + "종!)";
    el.classList.toggle("night", p === "night");
  }
  // ---- v6.5: 포인트 이동 탭 UI ----
  function renderFishPointUI() {
    FISH_POINTS.forEach(function (p) {
      const b = document.getElementById("fish-point-" + p.id);
      if (!b) return;
      b.classList.toggle("active", fishPoint === p.id);
      b.setAttribute("aria-pressed", fishPoint === p.id ? "true" : "false");
    });
    const cur = pointById(fishPoint);
    const dd = document.getElementById("fish-point-desc");
    if (dd) dd.textContent = cur.icon + " " + cur.name + " · " + cur.desc;
  }
  function setFishPoint(id) {
    if (!FISH_POINTS.some(function (p) { return p.id === id; })) return false;
    fishPoint = id;
    try { saveJSON("camp_v65_fish_point", fishPoint); } catch (e) {}
    renderFishPointUI();
    return true;
  }
  // ---- v6.5: 미끼 선택·차감 UI ----
  function renderFishBaitUI() {
    BAITS.forEach(function (b) {
      const el = document.getElementById("fish-bait-" + b.id);
      if (!el) return;
      const n = b.unlimited ? null : (progress.bait[b.id] || 0);
      el.classList.toggle("active", selectedBait === b.id);
      el.classList.toggle("empty", !b.unlimited && n <= 0);
      el.setAttribute("aria-pressed", selectedBait === b.id ? "true" : "false");
      el.textContent = b.icon + " " + b.short + (b.unlimited ? " ∞" : " ×" + n);
    });
    const sel = baitById(selectedBait);
    const dd = document.getElementById("fish-bait-desc");
    if (dd) dd.textContent = sel.icon + " " + sel.name + " — " + sel.desc;
  }
  function selectBait(id) {
    const b = baitById(id);
    if (b.id !== "basic" && (progress.bait[b.id] || 0) <= 0) {
      showToast(b.icon + " " + b.name + "이 없어요! 상점 [🎒 소모품·미끼]에서 구매해 보세요");
      return false;
    }
    selectedBait = b.id;
    renderFishBaitUI();
    return true;
  }
  function renderFishRodUI() {
    const cur = rodInfo(progress.rodLv);
    const nm = document.getElementById("fish-rod-name");
    const ds = document.getElementById("fish-rod-desc");
    if (nm) nm.textContent = cur.icon + " " + cur.name;
    if (ds) ds.textContent = cur.desc + " · 보유 코인 🪙 " + progress.coins;
    [0, 1, 2].forEach(function (lv) {
      const r = RODS[lv];
      const b = document.getElementById(["rod-equip-bamboo", "rod-equip-carbon", "rod-equip-gold"][lv]);
      if (!b) return;
      const owned = lv <= (progress.rodMax || 0);
      const equipped = progress.rodLv === lv;
      const prevOwned = lv === 0 || (lv - 1) <= (progress.rodMax || 0);
      b.classList.toggle("equipped", equipped);
      b.classList.toggle("owned", owned);
      b.classList.toggle("locked", !owned);
      if (equipped) {
        b.textContent = r.icon + " " + r.name + " · 장착 중";
        b.disabled = true;
      } else if (owned) {
        b.textContent = r.icon + " " + r.name + " · 장착";
        b.disabled = false;
      } else if (!prevOwned) {
        b.textContent = "🔒 " + r.icon + " " + r.name + " (이전 단계 먼저)";
        b.disabled = true;
      } else {
        b.textContent = r.icon + " " + r.name + " · 🪙 " + r.cost + " 업그레이드";
        b.disabled = progress.coins < r.cost;
      }
    });
  }
  function buyOrEquipRod(lv) {
    const r = RODS[lv];
    if (!r) return false;
    const maxOwned = progress.rodMax || 0;
    if (lv <= maxOwned) {
      if (progress.rodLv === lv) return true;
      progress.rodLv = lv;
      saveAll();
      renderFishRodUI();
      updateFishUI();
      showToast("🎣 " + r.name + "으로 장착했어요!");
      if (typeof window.__CAMP_SYNC__ === "function") window.__CAMP_SYNC__();
      return true;
    }
    if (lv !== maxOwned + 1) {
      showToast("이전 단계 낚싯대부터 업그레이드해 주세요!");
      return false;
    }
    if (progress.coins < r.cost) {
      showToast("코인이 부족해요! (필요 🪙 " + r.cost + ")");
      return false;
    }
    progress.coins -= r.cost;
    progress.rodMax = lv;
    progress.rodLv = lv;
    grantXP(20);
    saveAll();
    updateHUD();
    renderFishRodUI();
    updateFishUI();
    spawnFirework(pondSpot.x, 1.8, pondSpot.z);
    spawnRing(pondSpot.x, 0.12, pondSpot.z, 0xffd166, 0.8, 4.0, 0.7, 0.1);
    showToast("🎉 " + r.name + " 업그레이드 완료! (" + r.desc + ")");
    if (typeof window.__CAMP_SYNC__ === "function") window.__CAMP_SYNC__();
    return true;
  }
  function updateFishUI() {
    document.getElementById("fish-count").textContent = progress.fishCount;
    document.getElementById("fish-best").textContent = progress.fishBest + "cm";
    const dc = document.getElementById("fish-dex-count");
    if (dc) dc.textContent = dexSummaryText(); // v8.2: 기본 {basic}/38 · 변종 {variant}/380 통일
    updateFishTimeBadge();
    renderFishRodUI();
    renderFishPointUI();
    renderFishBaitUI();
  }
  function resetFishState() {
    clearTimeout(fishTimer);
    fishPhase = "idle";
    document.getElementById("fish-icon").textContent = "🌊";
    document.getElementById("fish-msg").textContent = "찌를 던져 볼까요?";
    document.getElementById("fish-action-btn").textContent = "🎣 찌 던지기";
    updateFishTimeBadge();
    renderFishRodUI();
    renderFishPointUI();
    renderFishBaitUI();
  }
  // ---- v6.5: 어획 정산 — [💰 코인 판매] vs [🔥 구워 먹기(어류 한정 · 3분 버프)] ----
  function refreshCatchButtons() {
    const c = lastFishCatch;
    if (!c) return;
    const sellBtn = document.getElementById("fish-sell-btn");
    const eatBtn = document.getElementById("fish-eat-btn");
    if (sellBtn) {
      if (c.settled === "sold") { sellBtn.textContent = "✅ 판매 완료 (+🪙" + (c.coins || 0) + ")"; sellBtn.disabled = true; }
      else { sellBtn.textContent = "💰 코인 판매 (+🪙" + (c.coins || 0) + ")"; sellBtn.disabled = (c.settled === "eaten"); }
    }
    if (eatBtn) {
      if (c.settled === "eaten") { eatBtn.textContent = "✅ 구워 먹음 (" + BUFF_DEFS[eatBuffForGrade(c.item.grade)].icon + " 적용 중)"; eatBtn.disabled = true; }
      else { eatBtn.textContent = "🔥 구워 먹기 (" + eatBuffDesc(c.item.grade) + ")"; eatBtn.disabled = (c.settled === "sold"); }
    }
  }
  function settleLastCatch(mode, silent) {
    const c = lastFishCatch;
    if (!c || c.settled) return false;
    if (mode === "eat") {
      if (!c.item || c.item.cat !== "fish") return false;
      const bt = eatBuffForGrade(c.item.grade);
      const def = BUFF_DEFS[bt];
      applyBuff(bt, true);
      c.settled = "eaten";
      c.eatBuff = bt;
      if (!silent) {
        showToast("🔥 " + fishDisplayName(c.item, c.variant) + " 구워 먹기! " + def.icon + " " + def.desc);
        sfx("click");
        const pp = playerObj.root.position;
        spawnPopup(pp.x, 2.1, pp.z, def.icon + " " + def.name + "!", "gold");
        addChatMessage({ kind: "system", name: "시스템", text: "🔥 " + (profile.name || "캠퍼") + "님이 " + fishDisplayName(c.item, c.variant) + "을(를) 구워 먹어 " + def.icon + " " + def.desc + "!", ts: Date.now() });
      }
      expireBuffs();
      saveAll(); updateFishUI();
      if (!silent) refreshCatchButtons();
      if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
      return "eaten";
    }
    progress.coins += c.coins || 0;
    const gainedXp = grantXP(c.xp || 0);
    c.settled = "sold";
    c.gainedXp = gainedXp;
    if (!silent) {
      showToast("💰 " + fishDisplayName(c.item, c.variant) + " 판매 완료! 🪙+" + (c.coins || 0) + " · +" + gainedXp + "XP");
      sfx("coin");
    }
    saveAll(); updateHUD();
    if (!silent) { refreshCatchButtons(); updateFishUI(); }
    if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
    return "sold";
  }
  // ---- v8.5.1: 미정산 어획 자동 판매 안전장치 ----
  //   낚시 패널을 닫거나(✕) 페이지를 이탈(pagehide/beforeunload)해도 마지막 1마리의 코인/XP가 날아가지 않음
  //   · settleLastCatch의 c.settled 중복 방지 체크를 그대로 사용해 정확히 한 번만 정산
  function autoSellUnsettledCatch(silent) {
    if (!lastFishCatch || lastFishCatch.settled) return false;
    const c = lastFishCatch;
    const res = settleLastCatch("sell", true);
    if (res === "sold" && !silent) {
      showToast("🪙 자동 판매 완료! " + fishDisplayName(c.item, c.variant) + " 🪙+" + (c.coins || 0) + " · +" + (c.gainedXp || 0) + "XP");
      sfx("coin");
    }
    return res === "sold";
  }
  function closeFishPanel(opts) {
    const silent = !!(opts && opts.silent);
    closeModal("fish-modal");
    resetFishState();
    autoSellUnsettledCatch(silent);
  }
  window.addEventListener("pagehide", function () { autoSellUnsettledCatch(true); });
  window.addEventListener("beforeunload", function () { autoSellUnsettledCatch(true); });
  function showFishResultCard(caught, size, isNew, isRecord, variant) {
    const card = document.getElementById("fish-result-card");
    const g = FISH_GRADES[caught.grade] || FISH_GRADES.common;
    const v = variant || variantById("normal");
    const gradeEl = document.getElementById("fish-card-grade");
    gradeEl.textContent = g.name;
    gradeEl.style.background = g.css;
    gradeEl.style.color = g.textColor;
    document.getElementById("fish-card-icon").textContent = caught.icon;
    document.getElementById("fish-card-name").textContent = fishDisplayName(caught, v);
    document.getElementById("fish-card-size").textContent = size + "cm";
    document.getElementById("fish-card-desc").textContent = caught.desc;
    const newEl = document.getElementById("fish-card-new");
    newEl.classList.toggle("hidden", !isNew);
    const recEl = document.getElementById("fish-card-record");
    if (recEl) recEl.classList.toggle("hidden", !isRecord);
    const vEl = document.getElementById("fish-card-variant");
    if (vEl) {
      const showV = v.id !== "normal";
      vEl.classList.toggle("hidden", !showV);
      vEl.textContent = showV ? ("✨ " + v.name + " 변종!" + (v.rare ? " 희귀!" : "")) : "";
      vEl.setAttribute("data-variant", v.id);
      vEl.style.color = v.color || "#fff";
    }
    card.classList.remove("hidden");
    card.setAttribute("data-grade", caught.grade);
    card.setAttribute("data-variant", v.id);
    const boastBtn = document.getElementById("fish-boast-btn");
    const canBoast = caught.grade === "rare" || caught.grade === "legend" || v.rare;
    boastBtn.classList.toggle("hidden", !canBoast);
    // v6.5: [💰 코인 판매] / [🔥 구워 먹기] — 어류(cat=fish)만 구워 먹기 가능
    const eatRow = document.getElementById("fish-eat-row");
    const canEat = caught.cat === "fish";
    if (eatRow) eatRow.classList.toggle("hidden", !canEat);
    const eatBtn = document.getElementById("fish-eat-btn");
    if (eatBtn) {
      eatBtn.disabled = false;
      eatBtn.textContent = canEat ? ("🔥 구워 먹기 (" + eatBuffDesc(caught.grade) + ")") : "🔥 구워 먹기";
    }
    const eatHint = document.getElementById("fish-eat-hint");
    if (eatHint) eatHint.textContent = canEat ? ("구우면 " + eatBuffDesc(caught.grade)) : "어류만 구워 먹을 수 있어요 (쓰레기·희귀 생물은 판매만 가능)";
    const sellBtn = document.getElementById("fish-sell-btn");
    if (sellBtn) sellBtn.disabled = false;
    refreshCatchButtons();
  }
  document.getElementById("fish-action-btn").addEventListener("click", function () {
    const icon = document.getElementById("fish-icon");
    const msg = document.getElementById("fish-msg");
    const btn = document.getElementById("fish-action-btn");
    if (fishPhase === "idle") {
      // v6.5: 판매/구워먹기를 정하지 않은 이전 어획이 있으면 자동 판매(손해 없음)
      if (lastFishCatch && !lastFishCatch.settled) settleLastCatch("sell", true);
      // v6.5: 선택 미끼를 던질 때 1개 차감
      let usedBait = selectedBait;
      if (usedBait !== "basic") {
        if ((progress.bait[usedBait] || 0) > 0) {
          progress.bait[usedBait] -= 1;
          if (progress.bait[usedBait] <= 0) {
            showToast(baitById(usedBait).icon + " " + baitById(usedBait).name + " 마지막 1개 사용! (다음부터 기본 미끼)");
            selectedBait = "basic";
          }
        } else {
          usedBait = "basic"; selectedBait = "basic";
        }
      }
      activeCastBait = usedBait;
      fishPhase = "waiting";
      icon.textContent = "🎣";
      msg.textContent = "입질을 기다리는 중... 조용~" + (usedBait !== "basic" ? " (" + baitById(usedBait).icon + " " + baitById(usedBait).short + " 사용!)" : "");
      btn.textContent = "기다리는 중...";
      renderFishBaitUI();
      saveAll();
      // v6.0: 낚싯대 등급에 따라 입질 대기 속도 +25% / +50% · v6.5: 지렁이 미끼 +30% (÷1.3)
      const waitMul = rodInfo(progress.rodLv).biteMul * baitBiteMul(usedBait);
      const waitMs = (1300 + Math.random() * 2400) / waitMul;
      fishTimer = setTimeout(function () {
        fishPhase = "bite";
        icon.textContent = "❗🐟❗";
        msg.textContent = "입질 왔다!! 지금 챔질하세요!";
        btn.textContent = "⚡ 지금 낚아채기!";
        sfx("bite"); // v6.5: 띠링! 2연타 알림음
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
      // v6.5: 포인트 가중치 + 미끼 상성 반영 → 기본 어종 롤 → 크기 롤 → 변종(접두사) 롤
      const caught = rollFishDex({ point: fishPoint, bait: activeCastBait });
      const rawSize = Math.floor(caught.min + Math.random() * (caught.max - caught.min + 1));
      const variant = rollFishVariant({ bait: activeCastBait, fever: (typeof fever !== "undefined" && fever && fever.type === "goldfish"), point: fishPoint, rnd: Math.random() });
      const size = Math.max(1, Math.round(rawSize * (variant.sizeMul || 1)));
      const prev = progress.collection[caught.id];
      const isNewSpecies = !prev || !prev.count;
      const isNewVariant = !isVariantCollected(caught.id, variant.id);
      const isNew = isNewSpecies || isNewVariant;
      if (!prev) progress.collection[caught.id] = { count: 0, best: 0 };
      progress.collection[caught.id].count += 1;
      if (size > progress.collection[caught.id].best) progress.collection[caught.id].best = size;
      if (!progress.variantDex[caught.id]) progress.variantDex[caught.id] = {};
      progress.variantDex[caught.id][variant.id] = true;
      const coins = Math.round(caught.coins * (variant.coinMul || 1));
      const xp = Math.round(caught.xp * (variant.xpMul || 1));
      progress.fishCount += 1;
      trackDailyMission("fish", 1); // v8.2: 오늘의 미션 '낚시 3회' 진행
      // v6.0: 대어 신기록 (기존 최고 크기 경신 시 배지 + 시스템 알림)
      const prevBest = progress.fishBest || 0;
      const isBigRecord = (prevBest > 0) && (size > prevBest);
      let bestText = "";
      if (size > progress.fishBest) progress.fishBest = size;
      if (isBigRecord) bestText = " 🎉 대어 신기록!";
      else if (prevBest === 0 && size > 0) bestText = " (첫 기록!)";
      // v6.5: 도감 최상단 하이라이트(최고 대어 · 최초 발견 희귀·변종) 기록
      if (!progress.bestCatch || size > (progress.bestCatch.size || 0)) {
        progress.bestCatch = { fishId: caught.id, prefixId: variant.id, name: fishDisplayName(caught, variant), size: size };
      }
      if ((caught.grade === "rare" || caught.grade === "legend" || variant.id !== "normal") && !progress.firstDiscovery) {
        progress.firstDiscovery = { fishId: caught.id, prefixId: variant.id, name: fishDisplayName(caught, variant), grade: caught.grade, rareVariant: !!variant.rare };
      }
      const g = FISH_GRADES[caught.grade] || FISH_GRADES.common;
      const disp = fishDisplayName(caught, variant);
      icon.textContent = caught.icon;
      msg.textContent = "[" + g.name + "] " + disp + " " + size + "cm" + bestText + (variant.id !== "normal" ? " ✨" + variant.name + " 변종!" : "") + " · 판매 🪙+" + coins + " · +" + xp + "XP";
      lastFishCatch = { item: caught, variant: variant, size: size, isNew: isNew, isNewSpecies: isNewSpecies, isNewVariant: isNewVariant, isRecord: isBigRecord, coins: coins, xp: xp, point: fishPoint, bait: activeCastBait, settled: false };
      showFishResultCard(caught, size, isNew, isBigRecord, variant);
      if (caught.grade === "legend") {
        spawnFirework(pondSpot.x, 1.8, pondSpot.z);
        spawnFirework(pondSpot.x + 0.8, 2.4, pondSpot.z + 0.5);
        spawnRing(pondSpot.x, 0.2, pondSpot.z, 0xffd166, 0.8, 4.6, 0.9, 0.12);
        showToast("🌟 전설 [" + disp + "] 획득!! " + size + "cm");
      } else if (caught.grade === "rare") {
        spawnFirework(pondSpot.x, 1.5, pondSpot.z);
        showToast("✨ 희귀 [" + disp + "] 획득!" + (isNew ? " 도감 NEW!" : ""));
      } else if (variant.id !== "normal") {
        spawnFirework(pondSpot.x, 1.5, pondSpot.z);
        showToast("✨ " + variant.name + " 변종 [" + disp + "] 획득!" + (isNew ? " 도감 NEW!" : ""));
      } else {
        spawnBurst(pondSpot.x, 1.2, pondSpot.z, [0xffffff, 0x93c5fd], 6, 0.08);
      }
      // v6.5: 희귀 이상 또는 희귀 변종 → 3~4음 팡파레 / 일반은 가벼운 소리
      if (caught.grade === "legend" || caught.grade === "rare" || variant.rare) sfx("fanfare");
      else sfx("click");
      if (isBigRecord) {
        const recMsg = "🎣 대어 신기록! " + disp + " " + size + "cm (이전 최고 " + prevBest + "cm)";
        addChatMessage({ kind: "system", name: "시스템", text: recMsg, ts: Date.now() });
        if (typeof window.__CAMP_SEND_SYSTEM__ === "function") { try { window.__CAMP_SEND_SYSTEM__(recMsg); } catch (e) {} }
        showToast("🎉 대어 신기록! " + disp + " " + size + "cm");
      }
      checkDexMilestones();
      checkVariantMilestones();
      checkTitles();
      saveAll();
      updateHUD();
      updateFishUI();
      fishPhase = "idle";
      btn.textContent = "🎣 한 번 더 던지기";
      if (typeof window.__CAMP_SYNC__ === "function") window.__CAMP_SYNC__();
    }
  });
  document.getElementById("fish-sell-btn").addEventListener("click", function () { settleLastCatch("sell"); });
  document.getElementById("fish-eat-btn").addEventListener("click", function () { settleLastCatch("eat"); });
  document.getElementById("rod-equip-bamboo").addEventListener("click", function () { buyOrEquipRod(0); });
  document.getElementById("rod-equip-carbon").addEventListener("click", function () { buyOrEquipRod(1); });
  document.getElementById("rod-equip-gold").addEventListener("click", function () { buyOrEquipRod(2); });
  ["pond", "valley", "deep", "secret"].forEach(function (pid) {
    const b = document.getElementById("fish-point-" + pid);
    if (b) b.addEventListener("click", function () { setFishPoint(pid); });
  });
  ["basic", "worm", "shrimp", "golden"].forEach(function (bid) {
    const b = document.getElementById("fish-bait-" + bid);
    if (b) b.addEventListener("click", function () { selectBait(bid); });
  });
  function boastCatch() {
    if (!lastFishCatch) return;
    const caught = lastFishCatch.item;
    const v = lastFishCatch.variant || variantById("normal");
    const g = FISH_GRADES[caught.grade] || FISH_GRADES.common;
    const disp = fishDisplayName(caught, v);
    const msg = "🎣 [" + g.name + "] " + disp + " " + lastFishCatch.size + "cm " + caught.icon + " 획득!" + (v.id !== "normal" ? " ✨" + v.name + " 변종!" : "") + (lastFishCatch.isNew ? " NEW!" : "") + (lastFishCatch.isRecord ? " 🎉 대어 신기록!" : "");
    setSpeech(msg, "boast");
    // v8.2: 게시판에는 사용자가 직접 쓴 글만 올라감 — 자랑하기는 채팅(말풍선 + 채팅창)에만 공유
    showToast("📣 자랑 완료! 채팅으로 공유했어요");
  }
  document.getElementById("fish-boast-btn").addEventListener("click", boastCatch);

  // ---- 도감 (Codex) UI · v6.5: 380종 변종 도감 (38종 카드 × 변종 배지 10개) ----
  let codexFilter = "all"; // all | fish | rare | trash
  let codexUnownedOnly = false; // [미수집만 보기] 토글
  let codexVariantTipText = "";
  function fishTimeBadgeText(time) {
    if (time === "night") return "🌙 밤";
    if (time === "both") return "☀️🌙";
    return "☀️ 낮";
  }
  function codexBestHighlightText() {
    const b = progress.bestCatch;
    if (b && b.name) return "🏆 최고 대어: " + b.name + " " + (b.size || 0) + "cm";
    let bestF = null, bestSz = 0;
    FISH_DEX.forEach(function (f) { const r = progress.collection[f.id]; if (r && r.best > bestSz) { bestSz = r.best; bestF = f; } });
    if (bestF && bestSz > 0) return "🏆 최고 대어: " + bestF.name + " " + bestSz + "cm";
    return "🏆 최고 대어: 아직 없음";
  }
  function codexFirstHighlightText() {
    const d = progress.firstDiscovery;
    if (d && d.name) return "✨ 최초 발견 희귀·변종: " + d.name;
    return "✨ 최초 발견 희귀·변종: 아직 없음";
  }
  function showCodexVariantTip(f, v, owned) {
    codexVariantTipText = "[" + f.name + "] " + v.name + " 변종 · " + (owned ? "수집 완료 ✓" : "미수집");
    const tip = document.getElementById("codex-variant-tip");
    if (tip) tip.textContent = codexVariantTipText;
    return codexVariantTipText;
  }
  function isCardFullyCollected(f) {
    for (let i = 0; i < FISH_VARIANTS.length; i++) { if (!isVariantCollected(f.id, FISH_VARIANTS[i].id)) return false; }
    return true;
  }
  function renderCodex() {
    const grid = document.getElementById("codex-grid");
    if (!grid) return;
    const got = variantCollectedCount();
    const pct = Math.round(got / FISH_DEX_TOTAL * 1000) / 10;
    const countEl = document.getElementById("codex-count");
    if (countEl) countEl.textContent = got + " / " + FISH_DEX_TOTAL + " (" + pct + "%)";
    const fCount = document.getElementById("fish-dex-count");
    if (fCount) fCount.textContent = dexSummaryText(); // v8.2: 낚시 창·랭킹 창과 같은 표기
    const fill = document.getElementById("codex-progress-fill");
    if (fill) fill.style.width = pct.toFixed(1) + "%";
    const hb = document.getElementById("codex-highlight-best");
    if (hb) hb.textContent = codexBestHighlightText();
    const hf = document.getElementById("codex-highlight-first");
    if (hf) hf.textContent = codexFirstHighlightText();
    const msEl = document.getElementById("codex-milestone");
    if (msEl) {
      const nextV = VARIANT_MILESTONES.find(function (m) { return progress.variantMilestones.indexOf(m.pct) < 0; });
      const nextB = DEX_MILESTONES.find(function (m) { return progress.dexMilestones.indexOf(m.count) < 0; });
      let txt = "";
      if (nextV) {
        const t = titleById(nextV.title);
        txt += "🎁 다음 변종 보상: " + nextV.pct + "%(" + nextV.count + "종) → 칭호 [" + (t ? t.name : nextV.title) + "] + 🪙" + nextV.coins;
      } else {
        txt += "🏆 변종 도감 380종 올클리어! 모든 변종 마일스톤 보상 획득 완료 🎉";
      }
      if (nextB) {
        const tb = titleById(nextB.title);
        txt += " · 🎁 기본 도감: " + nextB.count + "종 → [" + (tb ? tb.name : nextB.title) + "]" + (nextB.item ? " + " + shopItemName(nextB.item) : "") + " + 🪙" + nextB.coins;
      }
      msEl.textContent = txt;
    }
    ["all", "fish", "rare", "trash"].forEach(function (f) {
      const b = document.getElementById("codex-filter-" + f);
      if (b) b.classList.toggle("active", codexFilter === f);
    });
    const tgl = document.getElementById("codex-unowned-toggle");
    if (tgl) {
      tgl.classList.toggle("active", codexUnownedOnly);
      tgl.setAttribute("aria-pressed", codexUnownedOnly ? "true" : "false");
    }
    grid.innerHTML = "";
    FISH_DEX.forEach(function (f) {
      if (codexFilter !== "all" && f.cat !== codexFilter) return;
      if (codexUnownedOnly && isCardFullyCollected(f)) return;
      const rec = progress.collection[f.id] || { count: 0, best: 0 };
      const ownedCount = FISH_VARIANTS.filter(function (v) { return isVariantCollected(f.id, v.id); }).length;
      const owned = ownedCount > 0;
      const g = FISH_GRADES[f.grade];
      const cat = FISH_CATEGORIES[f.cat] || FISH_CATEGORIES.fish;
      const card = document.createElement("div");
      card.className = "codex-card " + f.grade + " cat-" + f.cat + (owned ? "" : " locked");
      card.setAttribute("data-fish", f.id);
      card.setAttribute("data-cat", f.cat);
      card.setAttribute("data-time", f.time);
      card.setAttribute("data-variant-count", String(ownedCount));
      const ic = document.createElement("div");
      ic.className = "codex-icon";
      ic.textContent = owned ? f.icon : "❓";
      const nm = document.createElement("div");
      nm.className = "codex-name";
      nm.textContent = owned ? f.name : "???";
      const sub = document.createElement("div");
      sub.className = "codex-sub";
      sub.textContent = owned ? (g.name + " · " + rec.count + "회 · 최대 " + rec.best + "cm · 변종 " + ownedCount + "/10") : (g.name + " · 미획득 " + ownedCount + "/10");
      const badge = document.createElement("div");
      badge.className = "codex-time-badge time-" + f.time;
      badge.textContent = fishTimeBadgeText(f.time);
      badge.setAttribute("data-time-badge", f.time);
      const catTag = document.createElement("div");
      catTag.className = "codex-cat-tag";
      catTag.textContent = cat.name;
      card.appendChild(ic); card.appendChild(nm); card.appendChild(sub); card.appendChild(badge); card.appendChild(catTag);
      // v6.5: 변종 배지 10개 (수집한 변종만 불 들어옴 · 탭/호버 시 접두사 이름)
      const vRow = document.createElement("div");
      vRow.className = "codex-variant-row";
      vRow.setAttribute("data-variant-row", f.id);
      FISH_VARIANTS.forEach(function (v) {
        const vo = isVariantCollected(f.id, v.id);
        const b = document.createElement("span");
        b.className = "codex-variant-badge" + (vo ? " owned" : "") + (v.rare ? " rare" : "");
        b.setAttribute("data-prefix", v.id);
        b.setAttribute("data-owned", vo ? "1" : "0");
        b.setAttribute("data-prefix-name", v.name);
        b.setAttribute("title", v.name);
        b.setAttribute("aria-label", f.name + " " + v.name + (vo ? " 수집" : " 미수집"));
        if (vo) b.style.color = v.color;
        b.textContent = vo ? v.glyph : "·";
        b.onclick = function () { showCodexVariantTip(f, v, vo); };
        vRow.appendChild(b);
      });
      card.appendChild(vRow);
      grid.appendChild(card);
    });
  }
  function setCodexFilter(f) { codexFilter = f; renderCodex(); }
  function toggleCodexUnowned() { codexUnownedOnly = !codexUnownedOnly; renderCodex(); return codexUnownedOnly; }
  document.getElementById("codex-filter-all").addEventListener("click", function () { setCodexFilter("all"); });
  document.getElementById("codex-filter-fish").addEventListener("click", function () { setCodexFilter("fish"); });
  document.getElementById("codex-filter-rare").addEventListener("click", function () { setCodexFilter("rare"); });
  document.getElementById("codex-filter-trash").addEventListener("click", function () { setCodexFilter("trash"); });
  document.getElementById("codex-unowned-toggle").addEventListener("click", function () { toggleCodexUnowned(); });
  function openCodex() { renderCodex(); openModal("codex-modal"); }
  document.getElementById("fish-open-dex-btn").addEventListener("click", openCodex);

  // =========================================================
  // 10. Yard Shop (🛒 개인 마당 소품 상점)
  // =========================================================
  let shopTab = "props"; // props | consume
  function setShopTab(tab) {
    shopTab = (tab === "consume") ? "consume" : "props";
    renderShop();
    return shopTab;
  }
  function renderShop() {
    const list = document.getElementById("shop-list");
    const clist = document.getElementById("shop-consume-list");
    if (!list) return;
    document.getElementById("shop-coins").textContent = progress.coins;
    renderTentUpgradeUI(); // v7.0: 상점 모달 최상단 텐트 레벨업 카드 갱신
    const tabProps = document.getElementById("shop-tab-props");
    const tabConsume = document.getElementById("shop-tab-consume");
    if (tabProps) { tabProps.classList.toggle("active", shopTab === "props"); tabProps.setAttribute("aria-selected", shopTab === "props" ? "true" : "false"); }
    if (tabConsume) { tabConsume.classList.toggle("active", shopTab === "consume"); tabConsume.setAttribute("aria-selected", shopTab === "consume" ? "true" : "false"); }
    // [⛺ 소품] 탭
    list.classList.toggle("hidden", shopTab !== "props");
    list.innerHTML = "";
    SHOP_ITEMS.forEach(function (it) {
      const owned = progress.yardItems.indexOf(it.id) >= 0;
      const row = document.createElement("div");
      row.className = "shop-item" + (owned ? " owned" : "");
      row.setAttribute("data-item", it.id);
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
      btn.className = "shop-buy" + (owned ? " owned" : "") + (it.cost == null ? " reward" : "");
      if (owned) {
        btn.textContent = "배치됨 ✓";
        btn.disabled = true;
      } else if (it.cost == null) {
        btn.textContent = "🔒 도감 " + it.dexReward + "종 보상";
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
    // [🎒 소모품·미끼] 탭
    if (clist) {
      clist.classList.toggle("hidden", shopTab !== "consume");
      clist.innerHTML = "";
      CONSUMABLES.forEach(function (it) {
        const ownedCount = (it.kind === "bait") ? (progress.bait[it.bait] || 0) : (progress.items[it.id] || 0);
        const row = document.createElement("div");
        row.className = "shop-item consume" + (ownedCount > 0 ? " owned" : "");
        row.setAttribute("data-consumable", it.id);
        const em = document.createElement("div");
        em.className = "shop-emoji";
        em.textContent = it.emoji;
        const info = document.createElement("div");
        info.className = "shop-info";
        const nm = document.createElement("div");
        nm.className = "shop-name";
        nm.textContent = it.emoji + " " + it.name;
        const ds = document.createElement("div");
        ds.className = "shop-desc";
        ds.textContent = it.desc;
        const cnt = document.createElement("div");
        cnt.className = "shop-own-count";
        cnt.setAttribute("data-count", String(ownedCount));
        cnt.textContent = "보유 " + ownedCount + (it.kind === "bait" ? "개" : "개");
        info.appendChild(nm); info.appendChild(ds); info.appendChild(cnt);
        const btnWrap = document.createElement("div");
        btnWrap.className = "shop-btn-col";
        const buyBtn = document.createElement("button");
        buyBtn.type = "button";
        buyBtn.id = "shop-buy-" + it.id;
        buyBtn.className = "shop-buy";
        buyBtn.textContent = "🪙 " + it.cost + " 구매";
        buyBtn.disabled = progress.coins < it.cost;
        buyBtn.addEventListener("click", function () { buyConsumable(it.id); });
        btnWrap.appendChild(buyBtn);
        if (it.kind === "item") {
          const useBtn = document.createElement("button");
          useBtn.type = "button";
          useBtn.id = "shop-use-" + it.id;
          useBtn.className = "shop-use";
          useBtn.textContent = it.useLabel + " (" + ownedCount + ")";
          useBtn.disabled = ownedCount <= 0;
          useBtn.addEventListener("click", function () { useConsumable(it.id); });
          btnWrap.appendChild(useBtn);
        }
        row.appendChild(em); row.appendChild(info); row.appendChild(btnWrap);
        clist.appendChild(row);
      });
    }
    refreshFirePanelSuperwoodBtn();
  }
  function buyShopItem(id) {
    const it = SHOP_ITEMS.find(function (x) { return x.id === id; });
    if (!it) return;
    if (progress.yardItems.indexOf(id) >= 0) return;
    if (it.cost == null) return showToast("이 소품은 도감 " + it.dexReward + "종 달성 보상으로 자동 해금돼요!");
    if (progress.coins < it.cost) return showToast("코인이 부족해요! (필요 🪙 " + it.cost + ")");
    progress.coins -= it.cost;
    progress.yardItems.push(id);
    grantXP(15);
    sfx("coin");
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
  // v6.5: 소모품·미끼 구매 (즉시 보관) / 사용 (폭죽·특제 장작)
  function buyConsumable(id) {
    const it = consumableById(id);
    if (!it) return false;
    if (progress.coins < it.cost) { showToast("코인이 부족해요! (필요 🪙 " + it.cost + ")"); return false; }
    progress.coins -= it.cost;
    if (it.kind === "bait") progress.bait[it.bait] = (progress.bait[it.bait] || 0) + it.qty;
    else progress.items[it.id] = (progress.items[it.id] || 0) + 1;
    sfx("coin");
    saveAll();
    updateHUD();
    renderShop();
    if (it.kind === "bait") showToast(it.emoji + " " + it.name + " 구매 완료! 낚시 창에서 바로 선택하세요");
    else showToast(it.emoji + " " + it.name + " 구매 완료! 보유 " + (progress.items[it.id] || 0) + "개");
    if (typeof window.__CAMP_SYNC__ === "function") window.__CAMP_SYNC__();
    return true;
  }
  function useConsumable(id) {
    if (id === "firework") return launchFirework();
    if (id === "superwood") return useSuperwood();
    return false;
  }

  // =========================================================
  // 11. Ranking & Tent Upgrade UI (Lv.6+ 무한 레벨업)
  // =========================================================
  function renderRankModal() {
    document.getElementById("stat-lv").textContent = "Lv." + getLevel();
    document.getElementById("stat-streak").textContent = progress.streak + "일";
    document.getElementById("stat-coins").textContent = progress.coins;
    document.getElementById("stat-chop").textContent = (progress.chopBest || 0) + "개";
    document.getElementById("stat-combo").textContent = "x" + progress.comboBest;
    document.getElementById("stat-tent").textContent = "Lv." + progress.tentLv;
    document.getElementById("stat-fish").textContent = progress.fishBest + "cm";
    // v5.2 → v6.0 → v6.5 → v8.2: 도감 수집률 —— '기본 {basic}/38 · 변종 {variant}/380' 형식 통일
    document.getElementById("stat-dex").textContent = dexSummaryText();
    document.getElementById("stat-goals").textContent = (progress.goals || 0) + "골";
    document.getElementById("stat-quizwins").textContent = (progress.quizWins || 0) + "승";
    document.getElementById("stat-quiz").textContent = (progress.quizCorrect || 0) + "문제";

    renderTentUpgradeUI(); // v7.0: 랭킹 모달 + 상점 모달 최상단 텐트 레벨업 카드 · 알림 점 동기화

    const remote = window.__REMOTE_RANKINGS__;
    const myNorm = normNickKey(profile.name || "");
    const ranking = (remote && remote.length > 0)
      ? dedupeRankings(remote).map(function (r) {
          const rv4 = (r.profile && r.profile.__v4 && typeof r.profile.__v4 === "object") ? r.profile.__v4 : {};
          const rwt = (rv4.arcade && rv4.arcade.weeklyTitle && typeof rv4.arcade.weeklyTitle.until === "number") ? rv4.arcade.weeklyTitle : null;
          const rTitle = (rwt && rwt.until > arcadeNowMs()) ? "weekly_boss" : ((typeof rv4.selectedTitle === "string") ? rv4.selectedTitle : "");
          return {
            name: r.name, score: r.score, tent: r.tent_lv,
            title: rTitle,
            me: r.player_id === window.__CAMP_PID__ || (!!myNorm && normNickKey(r.name) === myNorm)
          };
        }).sort(function (a, b) { return b.score - a.score; }).slice(0, 10)
      : [
          { name: profile.name || "나", title: effectiveTitleId(), score: getScore(), tent: progress.tentLv, me: true },
          { name: "친구 2 (예시)", title: "", score: 290, tent: 2, me: false },
          { name: "친구 3 (예시)", title: "", score: 215, tent: 2, me: false },
          { name: "친구 4 (예시)", title: "", score: 130, tent: 1, me: false },
          { name: "친구 5 (예시)", title: "", score: 85, tent: 1, me: false }
        ].sort(function (a, b) { return b.score - a.score; });

    const list = document.getElementById("rank-list");
    list.innerHTML = "";
    ranking.forEach(function (r, idx) {
      const row = document.createElement("div");
      row.className = "rank-row" + (r.me ? " me" : "");
      const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : (idx + 1) + "위";
      const disp = formatDisplayName(r.name, r.title || "");
      row.innerHTML = "<span><strong>" + medal + "</strong> " + escapeHtml(disp) + " · 텐트 Lv." + r.tent + "</span><strong>" + r.score + "점</strong>";
      list.appendChild(row);
    });
    renderTitleList();
    if (window.Arcade && typeof window.Arcade.renderSummary === "function") { try { window.Arcade.renderSummary(); } catch (e) {} }
  }

  // ---- v7.0: 텐트 레벨업 UI/UX 발견성 개선 ----
  //   - 랭킹 모달 카드 + 상점 모달 최상단 큰 레벨업 카드 + 내 텐트 근처 플로팅 버튼 + ☰ 메뉴/상점 알림 점
  function upgradeTent() {
    const nextLv = progress.tentLv + 1;
    const cost = upgradeCostTo(nextLv);
    if (progress.coins < cost) { showToast("코인이 부족해요! (필요 🪙 " + cost + " · 보유 🪙 " + progress.coins + ")"); return false; }
    progress.coins -= cost;
    progress.tentLv = nextLv;
    grantXP(50 + nextLv * 10);
    syncMyTentOwner();
    saveAll();
    updateHUD();
    sfx("fanfare");
    const rmEl = document.getElementById("rank-modal");
    if (rmEl && !rmEl.classList.contains("hidden")) renderRankModal();
    const smEl = document.getElementById("shop-modal");
    if (smEl && !smEl.classList.contains("hidden")) renderShop();
    spawnFirework(tentCoords[2].x, 2.8, tentCoords[2].z);
    spawnRing(tentCoords[2].x, 0.12, tentCoords[2].z, 0xffe066, 1.0, 5.5, 0.8, 0.12);
    const t = tierInfo(nextLv);
    showToast("🎉 " + t.name + " 업그레이드 완료! (" + t.title + ")");
    if (nextLv === 6) setTimeout(function () { showToast("✨ Lv.6부터는 무한 레벨업! 오라와 별빛 파티클이 계속 강화돼요"); }, 2500);
    if (window.__CAMP_SYNC__) window.__CAMP_SYNC__();
    return true;
  }
  function tentUpgradeInfo() {
    const lv = progress.tentLv || 1;
    const nextLv = lv + 1;
    return { lv: lv, tier: tierInfo(lv), nextLv: nextLv, nextTier: tierInfo(nextLv), nextCost: upgradeCostTo(nextLv), canAfford: progress.coins >= upgradeCostTo(nextLv) };
  }
  function renderTentUpgradeUI() {
    const info = tentUpgradeInfo();
    // 랭킹 모달 카드 (v8.2: 중복 업그레이드 버튼 제거 — 현재 등급만 표시)
    const tierLbl = document.getElementById("tent-tier-label");
    if (tierLbl) {
      tierLbl.textContent = info.tier.name + " · " + info.tier.title;
      tierLbl.style.color = info.tier.color;
      const td = document.getElementById("tent-upgrade-desc");
      if (td) td.textContent = info.tier.desc + " · 업그레이드는 [⛺ 내 텐트 · 상점]에서 진행할 수 있어요.";
    }
    // 상점 모달 최상단 큰 레벨업 카드 (업그레이드 단일 진행처)
    const shopLbl = document.getElementById("shop-tent-tier-label");
    if (shopLbl) {
      shopLbl.textContent = info.tier.name + " · " + info.tier.title;
      shopLbl.style.color = info.tier.color;
      const sd = document.getElementById("shop-tent-upgrade-desc");
      if (sd) sd.textContent = info.tier.desc + " 다음: " + info.nextTier.name + " (" + info.nextTier.title + ") · 비용 🪙 " + info.nextCost + (info.canAfford ? "" : " (코인 " + Math.max(0, info.nextCost - progress.coins) + "개 부족)");
      const sb = document.getElementById("shop-tent-upgrade-btn");
      if (sb) {
        sb.textContent = "⬆ 텐트 Lv." + info.nextLv + " 업그레이드 (🪙 " + info.nextCost + ")";
        sb.disabled = !info.canAfford;
        sb.classList.toggle("affordable", info.canAfford);
      }
    }
    updateTentNotifyDots();
  }
  function updateTentNotifyDots() {
    const info = tentUpgradeInfo();
    const on = !!info.canAfford;
    const mb = document.getElementById("menu-btn");
    const sb = document.getElementById("open-shop-btn");
    if (mb) mb.classList.toggle("has-upgrade-dot", on);
    if (sb) sb.classList.toggle("has-upgrade-dot", on);
    return on;
  }
  function updateTentUpgradeFloat(npx, npz) {
    const btn = document.getElementById("tent-upgrade-float-btn");
    if (!btn) return false;
    const yd = (typeof yards !== "undefined" && yards && yards[2]) ? yards[2] : null;
    const nearYard = yd && (Math.hypot(npx - yd.cx, npz - yd.cz) < 4.9 || Math.hypot(npx - tentCoords[2].x, npz - tentCoords[2].z) < 3.6);
    if (entered && !photoMode && nearYard) {
      const info = tentUpgradeInfo();
      const label = "⬆️ 텐트 Lv." + info.nextLv + " (" + info.nextCost + "🪙)";
      if (btn.textContent !== label) btn.textContent = label;
      btn.classList.remove("hidden");
      if (tentWrapEl) tentWrapEl.classList.remove("hidden");
      if (tentKeycapEl) tentKeycapEl.classList.remove("hidden");
      btn.classList.toggle("short", !info.canAfford);
      btn.setAttribute("data-cost", String(info.nextCost));
      btn.setAttribute("data-next-lv", String(info.nextLv));
      return true;
    }
    btn.classList.add("hidden");
    if (tentWrapEl) tentWrapEl.classList.add("hidden");
    if (tentKeycapEl) tentKeycapEl.classList.add("hidden");
    return false;
  }
  // v8.2: 랭킹 창의 중복 [텐트 업그레이드] 버튼 제거 — 업그레이드는 [⛺ 내 텐트 · 상점] 창(및 내 텐트 근처 플로팅 버튼)에서만 진행
  (function () {
    const sb = document.getElementById("shop-tent-upgrade-btn");
    if (sb) sb.addEventListener("click", function () { upgradeTent(); });
    const fb = document.getElementById("tent-upgrade-float-btn");
    if (fb) fb.addEventListener("click", function () { upgradeTent(); });
  })();

  // ---- Top Quick Menu Buttons ----
  document.getElementById("open-chop-btn").addEventListener("click", function () { openChopModal(); });
  document.getElementById("open-fish-btn").addEventListener("click", function () { updateFishUI(); resetFishState(); openModal("fish-modal"); });
  document.getElementById("open-shop-btn").addEventListener("click", function () { renderShop(); openModal("shop-modal"); });
  // v6.5: 상점 2탭 [⛺ 소품] / [🎒 소모품·미끼]
  document.getElementById("shop-tab-props").addEventListener("click", function () { setShopTab("props"); });
  document.getElementById("shop-tab-consume").addEventListener("click", function () { setShopTab("consume"); });
  document.getElementById("open-board-btn").addEventListener("click", function () { renderNotes(); openModal("board-modal"); });
  document.getElementById("open-rank-btn").addEventListener("click", function () { renderRankModal(); openModal("rank-modal"); });
  // v7.0: 🕹️ 미니게임 허브 열기 (☰ 메뉴 → 🎮 놀이 / 활동)
  document.getElementById("open-arcade-btn").addEventListener("click", function () { if (window.Arcade && typeof window.Arcade.openHub === "function") window.Arcade.openHub(); });
  // v8.3: 🍀 럭키 캠프 통합 허브 (메뉴 1버튼 + 내부 탭 ⚽ 승부예측 | 🎟️ 미니로또 | 🪙 동전치기)
  document.getElementById("open-games-btn").addEventListener("click", function () {
    if (window.Predictions && typeof window.Predictions.open === "function") window.Predictions.open();
    else openGamesTab("predictions");
  });
  document.getElementById("games-tab-predictions").addEventListener("click", function () {
    if (window.Predictions && typeof window.Predictions.open === "function") window.Predictions.open();
    else openGamesTab("predictions");
  });
  document.getElementById("games-tab-lotto").addEventListener("click", function () {
    if (window.Lotto && typeof window.Lotto.open === "function") window.Lotto.open();
    else openGamesTab("lotto");
  });
  // v8.3: 🪙 오늘의 동전치기 탭
  document.getElementById("games-tab-coinflick").addEventListener("click", function () {
    if (window.CoinFlick && typeof window.CoinFlick.open === "function") window.CoinFlick.open();
    else openGamesTab("coinflick");
  });
  // v8.4: ⚽ 축구장 바로가기 — 클릭 시 축구장 입구 앞으로 즉시 텔레포트 + 카메라가 골대/필드 방향
  document.getElementById("open-pitch-btn").addEventListener("click", function () { jumpToPitchEntrance(); });

  // =========================================================
  // 12. Three.js Scene (확장된 캠핑장 · WORLD_RADIUS 30)
  // =========================================================
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default", preserveDrawingBuffer: true });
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
  // v8.5.1: 장작 패기 — 서쪽(예랑이) 텐트 마당 경계에 너무 붙어 있던 자리를 앞쪽 열린 공터 쪽으로 살짝 이동
  //   (-21.5, -1.5) → (-23.6, -1.4): 텐트 마당 중심(-16.93, -5.81 · R5.0)에서 6.28m → 8.00m (마당 경계까지 1.28m → 3.00m · 텐트 몸체와 5.57m → 6.74m)
  //   커진 방방이(-20.5, 3.0 · 외곽 R3.15)와는 5.38m (콜라이더 여유 1.28m) · 다른 나무/바위와 겹침 0
  const chopSpot = { x: -23.6, z: -1.4 };
  // v8.5.1: 🛝 방방이(트램펄린) — 불멍(모닥불) 조금 옆 · 게시판 뒤편 열린 잔디 (기존 시설·콜라이더·텐트 마당과 겹침 0 · 이름표/간판 없음)
  //   v8.5의 (-25.6, -4.8)은 장작 패기·텐트 뒤에 숨어 안 보이던 문제 → 접근성을 위해 불멍·게시판 바로 뒤편으로 이동
  //   게시판 (-7.6, 7.4) 뒤쪽(보드의 뒷면 방향)으로 6.2m — 보드 안내 프롬프트(반경 2.9m)가 방방이 위에서 뜨지 않게 놓고, 모닥불 광장(0,0)에서 11.3m
  //   크기: "방방이가 너무 작다" → 외곽 반경 2.25 → 3.15m(약 1.4배) · 매트 반경 1.78 → 2.50m(같은 1.4배)
  const TRAMP_SPOT = { x: -11.1, z: 2.3 };
  const TRAMP_RADIUS = 3.15;        // 외곽 안전 패드까지 전체 반경 (v8.5.1: 2.25 → 3.15 · 약 1.4배)
  const TRAMP_MAT_RADIUS = 2.50;    // 탄성 매트 반경 (자동 바운스 발동 영역 · v8.5.1: 1.78 → 2.50 · 같은 1.4배)
  const TRAMP_SURFACE_Y = 0.30;     // 매트 윗면 높이 (낮은 금속 다리)
  const TRAMP_JUMP_BASE_V = 13.5;    // v8.5.1: 자동 바운스 기본 상승 속도 (m/s) — 중력 18.5에서 매트 위 약 4.93m → 지면 기준 약 5.23m (v8.5 9.8 → 2.90m의 약 1.8배 · 일반 점프 6.6 → 1.18m의 약 4.4배)
  const TRAMP_JUMP_MAX_BONUS = 0.4; // 연속 바운스 리듬 보너스 상한 (최고 약 5.52m = 일반 점프의 약 4.7배)
  const pondSpot = { x: 23.0, z: 2.2 };
  const dockPos = { x: pondSpot.x - 2.8 * 0.995, z: pondSpot.z - 2.8 * 0.095 };
  const boardSpot = { x: -7.6, z: 7.4 };
  const shopSpot = { x: 7.2, z: 7.2 };
  // v5.2: 축구장 1.5배 확장 — 14×8 → 20×12 (기존보다 가로 1.43배 · 세로 1.5배 · 면적 2.14배)
  const PITCH_Z = 19.0;
  const PITCH_HALF_W = 10.0;
  const PITCH_HALF_D = 6.0;
  const PITCH_BASE_HALF_W = 7.0; // v5.1 기준값 (확장 배율 검증용)
  const PITCH_BASE_HALF_D = 4.0;
  // v5.2: 골대 약간 확장 (기존 폭 3.0 → 3.8m, 높이 2.0 유지)
  const GOAL_HALF_W = 1.9;
  const GOAL_HEIGHT = 2.0;
  const GOAL_NET_DEPTH = 1.15;
  // v5.2: 축구장 외곽 낮은 나무 울타리 (바운스 + 중앙 입구)
  // v8.4: 입구를 모닥불·스폰(북쪽) 방향으로 이전 — 기존 남쪽 입구는 닫고 북쪽 중앙에 아치 입구 설치
  const FENCE_HALF_X = PITCH_HALF_W + 1.0; // 11.0
  const FENCE_HALF_Z = PITCH_HALF_D + 1.0; // 7.0
  const FENCE_NORTH_GAP = 2.2;             // v8.4: 북쪽 중앙 입구 반폭 (모닥불/스폰 쪽)
  const FENCE_SOUTH_GAP = 0;               // v8.4: 남쪽 입구 닫힘 (연속 울타리)
  const FENCE_Z_N = PITCH_Z - FENCE_HALF_Z; // 12
  const FENCE_Z_S = PITCH_Z + FENCE_HALF_Z; // 26
  const FENCE_HEIGHT = 0.85;
  // v8.4: 스코어보드 자동 노출 구역 = 축구장 울타리 + 여유 마진 1.5m
  const FIELD_MARGIN = 1.5;
  const FIELD_BOUNDS = {
    minX: -FENCE_HALF_X - FIELD_MARGIN, maxX: FENCE_HALF_X + FIELD_MARGIN,
    minZ: FENCE_Z_N - FIELD_MARGIN, maxZ: FENCE_Z_S + FIELD_MARGIN
  };
  // v8.4: 축구장 입구 앞 텔레포트 지점 (북쪽 아치 앞 0.8m · 구역 안) + 입구 아치 치수
  const PITCH_ENTRANCE = { x: 0, z: FENCE_Z_N - 0.8 };
  const PITCH_GATE_POST_X = FENCE_NORTH_GAP + 0.25; // 아치 기둥 x (입구 바깥)
  const PITCH_GATE_HEIGHT = 2.65;
  // v5.2: A팀(빨강) / B팀(파랑) 발판 — 확장된 울타리 바깥 골대 옆 (겹침 없음)
  const teamPads = {
    A: { team: "A", x: -(FENCE_HALF_X + 2.2), z: PITCH_Z - 1.2, r: 1.25 },
    B: { team: "B", x: (FENCE_HALF_X + 2.2), z: PITCH_Z - 1.2, r: 1.25 }
  };
  const trainCenter = { x: 19.5, z: 12.0 };
  // v7.1: 🕹️ 미니게임 허브 3D 부스 — 중앙 모닥불 북쪽 · 텐트 1/2/3동 마당 사이의 빈 잔디광장
  //   기존 시설(모닥불·텐트 5동·축구장·연못·장작더미·게시판·훈련장·서쪽 정원·소나무)과 겹침 0
  const arcadeHubSpot = { x: -4.0, z: -9.0 };
  const ARCADE_HUB_INTERACT_RADIUS = 4.5;
  const ARCADE_HUB_DECK_HALF_W = 2.2;
  const ARCADE_HUB_DECK_HALF_D = 1.75;
  // v8.3: 🍀 럭키 캠프 통합 3D 부스 — 모닥불 광장 반대편(미니게임 허브 (-4.0, -9.0) 의 대칭 쪽 · 모든 시설/트리거와 겹침 0)
  //   승부예측 · 미니로또 · 동전치기 세 게임이 하나의 부스로 통합 (v8.1 승부예측 전광판 부스 (-14.6, 13.2)는 제거)
  const lottoBoothSpot = { x: 5.4, z: -8.6 };
  const LOTTO_BOOTH_INTERACT_RADIUS = 4.5;
  const LOTTO_BOOTH_DECK_HALF_W = 2.2;
  const LOTTO_BOOTH_DECK_HALF_D = 1.75;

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
    // v5.1: 주인 없는 빈 슬롯은 '빈 텐트 자리' (Lv 표시 생략)
    if (ow.isEmpty) {
      drawTentLabel(sp, "빈 텐트 자리", "#9fb3c8");
      const es = scaleForLv(1);
      sp.position.set(tentCoords[idx].x, 2.3 * es + 1.4, tentCoords[idx].z);
      return;
    }
    const t = tierInfo(ow.lv);
    drawTentLabel(sp, tentLabelText(ow.name, ow.lv), t.color);
    const s = scaleForLv(ow.lv);
    // v7.4: Lv.10+ 신화 구간부터 왕관·빛기둥·후광과 겹치지 않게 라벨을 살짝 위로 올림
    const fxLift = ow.lv >= 10 ? (1.4 + Math.min(1.6, (ow.lv - 10) * 0.08)) : 0;
    sp.position.set(tentCoords[idx].x, 2.3 * s + 1.6 + fxLift, tentCoords[idx].z);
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
    // v7.4: Lv.8+ 전설 구간부터 규모감 소폭 확대 (상한 grow 1.40 → 마당 반경 5.0 안전)
    const grow = 1 + Math.min(7, lv - 5) * 0.05 + (lv >= 8 ? 0.05 : 0);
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

    // ---- v7.4: Lv.6+ 성장 연출 (오라 각성 → 캠핑장 전설 → 신화 → 초월 → 최상위 무한) ----
    if (lv >= 5) {
      const apex = new THREE.Mesh(new THREE.OctahedronGeometry(lv >= 6 ? 0.36 : 0.24, 0), new THREE.MeshBasicMaterial({ color: tierHex }));
      apex.position.set(0, 3.1 * grow, -0.55);
      g.add(apex);
    }
    if (lv >= 6) {
      // Lv.6~7 오라 각성: 선명한 발광 오라 링 + 회전 별빛 파티클 + 은은한 바닥 글로우 원판
      const auraMat1 = new THREE.MeshBasicMaterial({ color: tierHex, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.9 * grow, 0.085, 8, 56), auraMat1);
      ring1.rotation.x = Math.PI / 2; ring1.position.y = 0.22;
      g.add(ring1);
      const auraMat2 = new THREE.MeshBasicMaterial({ color: tierHex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.35 * grow, 0.05, 6, 56), auraMat2);
      ring2.rotation.x = Math.PI / 2; ring2.position.y = 1.4;
      g.add(ring2);
      const glowMat = new THREE.MeshBasicMaterial({ color: tierHex, transparent: true, opacity: 0.16, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
      const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(3.4 * grow, 36), glowMat); // v7.4: 최대 3.4×1.40=4.76 ≤ 마당 반경 5.0
      glowDisc.rotation.x = -Math.PI / 2; glowDisc.position.y = 0.1;
      g.add(glowDisc);
      const stars = [];
      const starCount = Math.min(16, 8 + Math.max(0, lv - 6));
      const starGeo2 = new THREE.OctahedronGeometry(0.17, 0);
      for (let i = 0; i < starCount; i++) {
        const st = new THREE.Mesh(starGeo2, new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? tierHex : 0xffffff }));
        g.add(st);
        stars.push(st);
      }
      const fx = {
        lv: lv, tierHex: tierHex, grow: grow,
        glowDisc: glowDisc, runeRing: null,
        lanternMat: null, lanterns: [], flags: [],
        lightPillar: null, lightPillarInner: null,
        crown: null, crownStar: null, crownBaseY: 0,
        goldenHalo: null,
        haloRings: [], constellationStars: [], pulseRings: [],
        pointLight: null, aurora: false, baseHue: 0
      };
      g.userData.fx = fx;

      // Lv.8~9 캠핑장 전설: 역회전 룬 링 + 텐트 앞 황금 등불·깃발 장식 + 규모감 소폭 확대
      if (lv >= 8) {
        const runeMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
        const runeRing = new THREE.Mesh(new THREE.TorusGeometry(3.12 * grow, 0.07, 4, 12), runeMat);
        runeRing.rotation.x = Math.PI / 2; runeRing.position.y = 0.55;
        g.add(runeRing);
        fx.runeRing = runeRing;
        const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.92 });
        fx.lanternMat = lanternMat;
        const poleGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.55, 6);
        const lampGeo = new THREE.BoxGeometry(0.24, 0.28, 0.24);
        const capGeo = new THREE.ConeGeometry(0.2, 0.15, 4);
        const flagGeo = new THREE.PlaneGeometry(0.62, 0.4);
        const flagMatA = new THREE.MeshBasicMaterial({ color: 0xffc857, side: THREE.DoubleSide });
        const flagMatB = new THREE.MeshBasicMaterial({ color: 0xff9f43, side: THREE.DoubleSide });
        [-1.72, 1.72].forEach(function (sx, si) {
          const pole = new THREE.Mesh(poleGeo, darkWoodMat);
          pole.position.set(sx * grow, 0.78, 2.55 * grow);
          g.add(pole);
          const lamp = new THREE.Mesh(lampGeo, lanternMat);
          lamp.position.set(sx * grow, 1.62, 2.55 * grow);
          g.add(lamp);
          const cap = new THREE.Mesh(capGeo, darkWoodMat);
          cap.position.set(sx * grow, 1.86, 2.55 * grow); cap.rotation.y = Math.PI / 4;
          g.add(cap);
          const flag = new THREE.Mesh(flagGeo, si === 0 ? flagMatA : flagMatB);
          flag.position.set(sx * 0.72 * grow, 1.95, 2.55 * grow);
          g.add(flag);
          fx.lanterns.push(lamp);
          fx.flags.push(flag);
        });
      }

      // Lv.10~14 신화 구간: 반투명 빛기둥(AdditiveBlending) + 떠서 회전하는 황금 왕관 + 부드러운 포인트 라이트
      if (lv >= 10) {
        const pillarH = 11 + Math.min(4, (lv - 10) * 0.25);
        const pillarMat = new THREE.MeshBasicMaterial({ color: tierHex, transparent: true, opacity: lv >= 20 ? 0.16 : 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        const lightPillar = new THREE.Mesh(new THREE.CylinderGeometry(2.0 * grow, 1.35 * grow, pillarH, 16, 1, true), pillarMat);
        lightPillar.position.y = 0.2 + pillarH / 2;
        g.add(lightPillar);
        fx.lightPillar = lightPillar;

        const crown = new THREE.Group();
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.7, roughness: 0.25, emissive: 0x6b4a00, emissiveIntensity: 0.45 });
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.5, 0.34, 10, 1, true), goldMat);
        crown.add(band);
        const spikeGeo = new THREE.ConeGeometry(0.1, 0.3, 4);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const spike = new THREE.Mesh(spikeGeo, goldMat);
          spike.position.set(Math.cos(a) * 0.52, 0.28, Math.sin(a) * 0.52);
          crown.add(spike);
        }
        const crownStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));
        crownStar.position.y = 0.46;
        crown.add(crownStar);
        const crownBaseY = 4.35 * grow;
        const crownScale = lv >= 20 ? 1 + Math.min(0.3, (lv - 20) * 0.02) : 1;
        crown.scale.setScalar(crownScale);
        crown.position.set(0, crownBaseY, -0.55);
        g.add(crown);
        fx.crown = crown; fx.crownStar = crownStar; fx.crownBaseY = crownBaseY;

        const pointLight = new THREE.PointLight(tierHex, lv >= 20 ? 0.62 : 0.5, 9, 2);
        pointLight.position.set(0, 2.4 * grow, 0.4);
        g.add(pointLight);
        fx.pointLight = pointLight;
      }

      // Lv.15~19 초월 구간: 다중 헤일로·별자리 링 + 바닥에 퍼졌다 사라지는 파동 링 + 오로라 빛기둥
      if (lv >= 15) {
        fx.aurora = true;
        const hsl = { h: 0, s: 0, l: 0 };
        new THREE.Color(tierHex).getHSL(hsl);
        fx.baseHue = hsl.h;
        const haloDefs = [
          { r: 2.1 * grow, y: 3.7 * grow, tilt: 1.15, tube: 0.055, color: 0xa5f3fc, speed: 0.55 },
          { r: 2.55 * grow, y: 4.4 * grow, tilt: -1.05, tube: 0.045, color: 0xc4b5fd, speed: -0.42 }
        ];
        if (lv >= 18) haloDefs.push({ r: 2.85 * grow, y: 5.0 * grow, tilt: 0.72, tube: 0.04, color: 0xf9a8d4, speed: 0.33 });
        const haloStarGeo = new THREE.OctahedronGeometry(0.09, 0);
        haloDefs.forEach(function (hd, hi) {
          const hm = new THREE.MeshBasicMaterial({ color: hd.color, transparent: true, opacity: 0.55, depthWrite: false });
          const ring = new THREE.Mesh(new THREE.TorusGeometry(hd.r, hd.tube, 6, 40), hm);
          ring.rotation.x = hd.tilt;
          ring.position.y = hd.y;
          const nStars = 6;
          for (let k = 0; k < nStars; k++) {
            const a = (k / nStars) * Math.PI * 2 + hi;
            const cs = new THREE.Mesh(haloStarGeo, new THREE.MeshBasicMaterial({ color: hi % 2 === 0 ? 0xffffff : hd.color }));
            cs.position.set(Math.cos(a) * hd.r, Math.sin(a) * hd.r, 0);
            ring.add(cs);
            fx.constellationStars.push(cs);
          }
          g.add(ring);
          fx.haloRings.push({ mesh: ring, speed: hd.speed });
        });
        const pulseCount = lv >= 20 ? 3 : 2;
        const pulseGeo = new THREE.RingGeometry(0.88, 1.0, 40);
        for (let pi = 0; pi < pulseCount; pi++) {
          const pm = new THREE.MeshBasicMaterial({ color: lv >= 20 ? 0xffe066 : tierHex, transparent: true, opacity: 0.5, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
          const ring = new THREE.Mesh(pulseGeo, pm);
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.085;
          g.add(ring);
          fx.pulseRings.push({ mesh: ring, phase: pi / pulseCount, maxScale: 4.1 + (lv >= 20 ? 0.3 : 0) });
        }
      }

      // Lv.20+ 최상위 무한 구간: 이중 빛기둥 + 황금 후광 (레벨이 올라도 메시 수 고정 · 완만한 강조만)
      if (lv >= 20) {
        const innerH = 15;
        const innerMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        const inner = new THREE.Mesh(new THREE.CylinderGeometry(1.85 * grow, 1.25 * grow, innerH, 12, 1, true), innerMat);
        inner.position.y = 0.2 + innerH / 2;
        g.add(inner);
        fx.lightPillarInner = inner;
        const haloMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.78, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        const goldenHalo = new THREE.Mesh(new THREE.TorusGeometry(2.35 * grow, 0.075, 8, 48), haloMat);
        goldenHalo.position.set(0, 4.9 * grow, -0.55);
        goldenHalo.rotation.x = 1.2;
        g.add(goldenHalo);
        fx.goldenHalo = goldenHalo;
      }

      g.userData.aura = { ring1: ring1, ring2: ring2, stars: stars, colorHex: tierHex, radius: 2.95 * grow, grow: grow, glowDisc: glowDisc, runeRing: fx.runeRing, fx: fx };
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
    } else if (id === "aquarium") {
      // v6.0: 도감 20종 보상 — 대형 어항 (반짝이는 물 + 작은 물고기들)
      const stand = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 0.9), darkWoodMat);
      stand.position.y = 0.28; g.add(stand);
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x9adbf5, transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.1 });
      const tank = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.95, 0.72), glassMat);
      tank.position.y = 1.03; g.add(tank);
      const water = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.62, 0.62), new THREE.MeshBasicMaterial({ color: 0x3b9fd8, transparent: true, opacity: 0.65 }));
      water.position.y = 0.94; g.add(water);
      const fishCols = [0xff8a65, 0xffd166, 0x81c784, 0xba68c8];
      for (let i = 0; i < 4; i++) {
        const fp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: fishCols[i] }));
        fp.position.set(-0.48 + i * 0.32, 0.88 + (i % 2) * 0.2, (i % 2 ? 0.12 : -0.1));
        fp.scale.set(1.5, 0.8, 0.7);
        g.add(fp);
      }
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, 0.8), darkWoodMat);
      lid.position.y = 1.53; g.add(lid);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));
      glow.position.set(0.55, 1.4, 0.2); g.add(glow);
    } else if (id === "goldrodstand") {
      // v6.0: 도감 38종 보상 — 황금 낚싯대 거치대
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.18, 10), stoneMat);
      base.position.y = 0.09; g.add(base);
      const goldMatY = new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.65, roughness: 0.25 });
      [-0.28, 0.28].forEach(function (sx) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.55, 7), goldMatY);
        post.position.set(sx, 0.85, 0); g.add(post);
      });
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.7, 7), goldMatY);
      bar.rotation.z = Math.PI / 2; bar.position.y = 1.6; g.add(bar);
      // 기대어 세워 둔 황금 낚싯대
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.04, 2.35, 7), goldMatY);
      rod.position.set(0.05, 1.35, 0.18); rod.rotation.x = -0.2; rod.rotation.z = 0.08; g.add(rod);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));
      tip.position.set(0.19, 2.5, 0.42); g.add(tip);
      const reel = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.035, 6, 14), goldMatY);
      reel.position.set(0.02, 1.05, 0.28); reel.rotation.y = Math.PI / 2; g.add(reel);
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.05), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
      plaque.position.set(0, 0.2, 0.4); g.add(plaque);
    } else {
      return null;
    }
    g.name = "yard-" + id;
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
  const chopLogOnStump = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.95, 12),
    new THREE.MeshStandardMaterial({ color: 0xb98555, roughness: 0.9 })
  );
  chopLogOnStump.rotation.z = Math.PI / 2;
  chopLogOnStump.position.set(chopSpot.x, 0.78, chopSpot.z);
  chopLogOnStump.castShadow = true;
  scene.add(chopLogOnStump);
  // v5: 도끼는 피벗 그룹이라 장작 쪼갤 때마다 스윙 모션이 보여요
  const axeGroup = new THREE.Group();
  axeGroup.position.set(chopSpot.x + 0.25, 0.78, chopSpot.z);
  const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 8), new THREE.MeshStandardMaterial({ color: 0xa67c52 }));
  axeHandle.position.set(0, 0.5, 0);
  axeGroup.add(axeHandle);
  const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.09), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.3 }));
  axeBlade.position.set(0.14, 1.0, 0);
  axeGroup.add(axeBlade);
  axeGroup.rotation.z = -0.55;
  scene.add(axeGroup);
  colliders.push({ x: chopSpot.x, z: chopSpot.z, r: 0.95 });
  // log pile decoration
  for (let i = 0; i < 3; i++) {
    const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 7), logMat);
    lp.rotation.x = Math.PI / 2; lp.position.set(chopSpot.x - 1.4, 0.17 + (i === 2 ? 0.3 : 0), chopSpot.z - 0.35 + (i === 1 ? 0.35 : 0) + (i === 2 ? 0.17 : 0));
    if (i === 2) lp.position.x += 0.02;
    scene.add(lp);
  }

  // 1-B) v8.5: 🛝 장작 패기 옆 공터의 방방이(트램펄린) — 놀이터처럼 맵에 자연스럽게 녹아드는 로우폴리 팔각 원형
  //   · 건물 이름·간판·스프라이트·표지판 없음 (mkLabel/CanvasTexture 미사용) · 매트는 콜라이더 없이 바로 올라가 점프
  //   · 낮은 금속 다리 6 + 스프링 림 + 스프링 14 + 민트/노랑 안전 패드 + 짙은 남색 탄성 매트(은은한 별·원형 무늬)
  const trampolineGroup = new THREE.Group();
  trampolineGroup.name = "trampoline";
  trampolineGroup.position.set(TRAMP_SPOT.x, 0, TRAMP_SPOT.z);
  // v8.5.1: 방방이 소품(다리·발밑·스프링·림 두께·별/원형 무늬·발디딤판) 비율 — 외곽 반경 기준 약 1.4배(v8.5 대비)
  const trampScale = TRAMP_RADIUS / 2.25;
  const trampRimR = TRAMP_RADIUS - 0.17;
  const trampMetalMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.45, metalness: 0.6 });
  const trampSpringMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.7 });
  const trampPadMat = new THREE.MeshStandardMaterial({ color: 0x7ee0c3, roughness: 0.82 });
  sharedMats.push(trampMetalMat, trampSpringMat, trampPadMat);
  // 낮은 금속 다리 6개 + 발판
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const lx = Math.cos(a) * (TRAMP_RADIUS - 0.3 * trampScale), lz = Math.sin(a) * (TRAMP_RADIUS - 0.3 * trampScale);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * trampScale, 0.09 * trampScale, 0.4, 8), trampMetalMat);
    leg.position.set(lx, 0.2, lz); leg.castShadow = true; leg.name = "trampoline-leg";
    trampolineGroup.add(leg);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * trampScale, 0.17 * trampScale, 0.05, 10), trampMetalMat);
    foot.position.set(lx, 0.025, lz); foot.name = "trampoline-foot";
    trampolineGroup.add(foot);
  }
  // 스프링 림 (금속 링)
  const trampRim = new THREE.Mesh(new THREE.TorusGeometry(trampRimR, 0.075 * trampScale, 8, 36), trampMetalMat);
  trampRim.rotation.x = Math.PI / 2; trampRim.position.y = TRAMP_SURFACE_Y + 0.11; trampRim.name = "trampoline-rim";
  trampolineGroup.add(trampRim);
  // 스프링 14개 (림 안쪽 방사형) — 매트 가장자리와 림 사이 간격을 정확히 연결
  const trampSpringMidR = (TRAMP_MAT_RADIUS + trampRimR) / 2;
  const trampSpringLen = (trampRimR - TRAMP_MAT_RADIUS) + 0.07;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.026 * trampScale, 0.026 * trampScale, trampSpringLen, 6), trampSpringMat);
    spring.position.set(Math.cos(a) * trampSpringMidR, TRAMP_SURFACE_Y + 0.06, Math.sin(a) * trampSpringMidR);
    spring.rotation.z = Math.PI / 2; spring.rotation.y = -a; spring.name = "trampoline-spring";
    trampolineGroup.add(spring);
  }
  // 안전 패드 (민트 링 + 노란 포인트 8조각)
  const trampPad = new THREE.Mesh(new THREE.RingGeometry(TRAMP_MAT_RADIUS, TRAMP_RADIUS - 0.04, 36), trampPadMat);
  trampPad.rotation.x = -Math.PI / 2; trampPad.position.y = TRAMP_SURFACE_Y + 0.015; trampPad.receiveShadow = true; trampPad.name = "trampoline-pad";
  trampolineGroup.add(trampPad);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2 + 0.07;
    const seg = new THREE.Mesh(new THREE.RingGeometry(TRAMP_MAT_RADIUS + 0.05, TRAMP_RADIUS - 0.1, 6, 1, a0, Math.PI / 4 - 0.14), new THREE.MeshBasicMaterial({ color: 0xffe066, side: THREE.DoubleSide }));
    seg.rotation.x = -Math.PI / 2; seg.position.y = TRAMP_SURFACE_Y + 0.026; seg.name = "trampoline-pad-stripe";
    trampolineGroup.add(seg);
  }
  // 탄성 매트 리그 (출렁임 애니메이션 — 매트 + 무늬를 함께 눌렀다 늘임)
  const trampMatRig = new THREE.Group();
  trampMatRig.name = "trampoline-mat-rig";
  trampMatRig.position.y = TRAMP_SURFACE_Y;
  trampolineGroup.add(trampMatRig);
  const trampMat = new THREE.Mesh(
    new THREE.CircleGeometry(TRAMP_MAT_RADIUS, 36),
    new THREE.MeshStandardMaterial({ color: 0x1a2238, roughness: 0.72, metalness: 0.12 })
  );
  trampMat.rotation.x = -Math.PI / 2; trampMat.position.y = 0.0; trampMat.receiveShadow = true; trampMat.name = "trampoline-mat";
  trampMatRig.add(trampMat);
  // 매트 중앙 은은한 원형 링 무늬 + 5각 별 무늬 (ShapeGeometry)
  const trampMatRing = new THREE.Mesh(new THREE.RingGeometry(0.46 * trampScale, 0.53 * trampScale, 28), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.42, side: THREE.DoubleSide }));
  trampMatRing.rotation.x = -Math.PI / 2; trampMatRing.position.y = 0.012; trampMatRing.name = "trampoline-mat-ring";
  trampMatRig.add(trampMatRing);
  const trampStarShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rr = (i % 2 === 0 ? 0.34 : 0.15) * trampScale;
    const aa = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const sx = Math.cos(aa) * rr, sy = Math.sin(aa) * rr;
    if (i === 0) trampStarShape.moveTo(sx, sy); else trampStarShape.lineTo(sx, sy);
  }
  trampStarShape.closePath();
  const trampStar = new THREE.Mesh(new THREE.ShapeGeometry(trampStarShape), new THREE.MeshBasicMaterial({ color: 0xb9d4ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  trampStar.rotation.x = -Math.PI / 2; trampStar.position.y = 0.016; trampStar.name = "trampoline-mat-star";
  trampMatRig.add(trampStar);
  // 살짝 들어오기 편한 낮은 나무 발디딤판 (동쪽 — 장작 패기 쪽)
  const trampStep = new THREE.Mesh(new THREE.BoxGeometry(0.55 * trampScale, 0.14, 0.9 * trampScale), woodMat);
  trampStep.position.set(TRAMP_RADIUS - 0.06, 0.07, 0.35 * trampScale); trampStep.rotation.y = 0.25; trampStep.name = "trampoline-step";
  trampolineGroup.add(trampStep);
  scene.add(trampolineGroup);

  // 방방이 상태 (로컬 물리 · 바운스 리듬 · 매트 출렁임)
  const trampoline = {
    bounces: 0, squash: 0, cooldown: 0, lastV: 0, peakY: 0, onMat: false, wasOnMat: false
  };
  function trampolineOnMatAt(x, z) {
    return Math.hypot(x - TRAMP_SPOT.x, z - TRAMP_SPOT.z) <= TRAMP_MAT_RADIUS;
  }
  // v8.5.1: 연속 바운스 리듬 — 기본 13.5 m/s → 지면 기준 약 5.23m (v8.5 대비 약 1.8배 · 일반 점프 1.18m의 약 4.4배), 이어 칠수록 바운스당 +0.08, 최대 +0.4(약 5.52m · 약 4.7배)까지 상승
  function trampolineBounceV(n) {
    const k = Math.max(0, Math.min(6, (Number(n) || 0) - 1));
    return TRAMP_JUMP_BASE_V + Math.min(TRAMP_JUMP_MAX_BONUS, k * 0.08);
  }
  function trampolineLaunch() {
    trampoline.bounces += 1;
    trampoline.cooldown = 0.12;
    const V = trampolineBounceV(trampoline.bounces);
    playerObj.root.position.y = TRAMP_SURFACE_Y;
    pVy = V; grounded = false; jumpsUsed = 0; squashTimer = 0.16;
    trampoline.squash = 1;
    trampoline.lastV = V;
    trampoline.peakY = TRAMP_SURFACE_Y;
    const px = playerObj.root.position.x, pz = playerObj.root.position.z;
    spawnRing(px, TRAMP_SURFACE_Y + 0.06, pz, 0x7ee0c3, 0.28, 1.9, 0.28, 0.06);
    spawnRing(px, TRAMP_SURFACE_Y + 0.07, pz, 0xffe066, 0.2, 1.2, 0.24, 0.05);
    spawnBurst(px, TRAMP_SURFACE_Y + 0.2, pz, [0x7ee0c3, 0xffe066, 0xffffff, 0xb9d4ff], 8, 0.08);
    sfx("boing", { bounce: trampoline.bounces });
    return V;
  }
  function updateTrampoline(dt, elapsed) {
    if (trampoline.squash > 0) trampoline.squash = Math.max(0, trampoline.squash - dt * 4.2);
    const dip = Math.sin(Math.min(1, trampoline.squash) * Math.PI) * 0.095; // 매트가 살짝 아래로 눌렸다가 올라옴
    if (trampMatRig) {
      trampMatRig.position.y = TRAMP_SURFACE_Y - dip;
      const bulge = 1 + dip * 0.8;
      trampMatRig.scale.set(bulge, 1, bulge);
    }
    if (trampStar) trampStar.rotation.z = elapsed * 0.22;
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
  const centerCircle = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.92, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  centerCircle.rotation.x = -Math.PI / 2; centerCircle.position.set(0, 0.034, PITCH_Z); centerCircle.name = "pitch-center-circle";
  scene.add(centerCircle);
  // v5.2: 확장된 축구장 페널티 박스 라인 (양쪽 골대 앞)
  const penaltyDepth = 2.6, penaltyHalfZ = 4.0;
  [-1, 1].forEach(function (sx) {
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.1, penaltyHalfZ * 2), lineMat);
    front.rotation.x = -Math.PI / 2; front.position.set(sx * (PITCH_HALF_W - penaltyDepth), 0.033, PITCH_Z);
    front.name = "pitch-penalty-line"; scene.add(front);
    [PITCH_Z - penaltyHalfZ, PITCH_Z + penaltyHalfZ].forEach(function (pz) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(penaltyDepth, 0.1), lineMat);
      side.rotation.x = -Math.PI / 2; side.position.set(sx * (PITCH_HALF_W - penaltyDepth / 2), 0.033, pz);
      side.name = "pitch-penalty-line"; scene.add(side);
    });
  });
  const centerSpot = new THREE.Mesh(new THREE.CircleGeometry(0.26, 16), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85 }));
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
    const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, GOAL_HEIGHT, 8), postMat);
    lPost.position.set(0, GOAL_HEIGHT / 2, -GOAL_HALF_W);
    const rPost = lPost.clone(); rPost.position.z = GOAL_HALF_W;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, GOAL_HALF_W * 2 + 0.16, 8), postMat);
    bar.rotation.x = Math.PI / 2; bar.position.set(0, GOAL_HEIGHT, 0);
    const net = new THREE.Mesh(
      new THREE.BoxGeometry(GOAL_NET_DEPTH, GOAL_HEIGHT - 0.05, GOAL_HALF_W * 2 - 0.05),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.35 })
    );
    net.position.set(gx < 0 ? -GOAL_NET_DEPTH / 2 - 0.02 : GOAL_NET_DEPTH / 2 + 0.02, GOAL_HEIGHT / 2 - 0.02, 0);
    g.add(lPost, rPost, bar, net);
    g.name = "pitch-goal";
    scene.add(g);
    return g;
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
  let ballResetCooldown = 0;

  // ---- v5: 축구장 외곽 낮은 나무 울타리 (시각 + 충돌 바운더리) ----
  // v8.4: 북쪽 중앙에 입구 개구부(모닥불/스폰 방향) · 남쪽은 닫힌 연속 울타리
  const fenceSegments = [
    { x1: -FENCE_HALF_X, z1: FENCE_Z_N, x2: -PITCH_GATE_POST_X, z2: FENCE_Z_N }, // 북(서쪽)
    { x1: PITCH_GATE_POST_X, z1: FENCE_Z_N, x2: FENCE_HALF_X, z2: FENCE_Z_N }, // 북(동쪽)
    { x1: -FENCE_HALF_X, z1: FENCE_Z_S, x2: FENCE_HALF_X, z2: FENCE_Z_S }, // 남(닫힘)
    { x1: -FENCE_HALF_X, z1: FENCE_Z_N, x2: -FENCE_HALF_X, z2: FENCE_Z_S }, // 서
    { x1: FENCE_HALF_X, z1: FENCE_Z_N, x2: FENCE_HALF_X, z2: FENCE_Z_S } // 동
  ];
  fenceSegments.forEach(function (seg) {
    const len = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1);
    const midX = (seg.x1 + seg.x2) / 2, midZ = (seg.z1 + seg.z2) / 2;
    const isXAxis = Math.abs(seg.x2 - seg.x1) > Math.abs(seg.z2 - seg.z1);
    const nPosts = Math.max(2, Math.round(len / 1.4) + 1);
    for (let i = 0; i < nPosts; i++) {
      const t = i / (nPosts - 1);
      const px2 = seg.x1 + (seg.x2 - seg.x1) * t, pz2 = seg.z1 + (seg.z2 - seg.z1) * t;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, FENCE_HEIGHT, 7), darkWoodMat);
      post.position.set(px2, FENCE_HEIGHT / 2, pz2);
      post.castShadow = true;
      scene.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), woodMat);
      cap.position.set(px2, FENCE_HEIGHT + 0.02, pz2);
      scene.add(cap);
    }
    [0.35, 0.68].forEach(function (ry) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(isXAxis ? len : 0.06, 0.07, isXAxis ? 0.06 : len), woodMat);
      rail.position.set(midX, ry, midZ);
      scene.add(rail);
    });
  });

  // ---- v8.4: ⚽ 축구장 입구 아치 · 표지판 · 안내 디딤돌 (북쪽 중앙 · 모닥불/스폰 직선 방향) ----
  //   모닥불에서 돌아가지 않고 직선으로 보이는 위치 · 기둥은 기존 울타리 벽 구간(PITCH_GATE_POST_X)이라 별도 콜라이더 없음
  const pitchGateGroup = new THREE.Group();
  pitchGateGroup.name = "pitch-gate";
  pitchGateGroup.position.set(0, 0, FENCE_Z_N);
  const gateWoodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.85 });
  const gateGoldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.45, emissive: 0x6b4a00, emissiveIntensity: 0.35 });
  const gateBallMat = new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: 0.4, flatShading: true });
  sharedMats.push(gateWoodMat, gateGoldMat, gateBallMat);
  const pitchGatePillars = [];
  [-1, 1].forEach(function (sx) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, PITCH_GATE_HEIGHT, 10), gateWoodMat);
    pillar.position.set(sx * PITCH_GATE_POST_X, PITCH_GATE_HEIGHT / 2, 0);
    pillar.castShadow = true;
    pillar.name = "pitch-gate-pillar";
    pitchGateGroup.add(pillar);
    pitchGatePillars.push(pillar);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 9), gateGoldMat);
    cap.position.set(sx * PITCH_GATE_POST_X, PITCH_GATE_HEIGHT + 0.08, 0);
    cap.name = "pitch-gate-finial";
    pitchGateGroup.add(cap);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.245, 0.16, 10), gateGoldMat);
    band.position.set(sx * PITCH_GATE_POST_X, 0.34, 0);
    pitchGateGroup.add(band);
    const miniBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), gateBallMat);
    miniBall.position.set(sx * PITCH_GATE_POST_X, PITCH_GATE_HEIGHT - 0.34, 0.22);
    miniBall.name = "pitch-gate-ball";
    pitchGateGroup.add(miniBall);
  });
  const gateBar = new THREE.Mesh(new THREE.BoxGeometry(PITCH_GATE_POST_X * 2 + 0.55, 0.24, 0.24), gateWoodMat);
  gateBar.position.set(0, PITCH_GATE_HEIGHT + 0.02, 0);
  gateBar.name = "pitch-gate-crossbar";
  pitchGateGroup.add(gateBar);
  const gateBarTrim = new THREE.Mesh(new THREE.BoxGeometry(PITCH_GATE_POST_X * 2 + 0.2, 0.06, 0.3), gateGoldMat);
  gateBarTrim.position.set(0, PITCH_GATE_HEIGHT + 0.16, 0);
  pitchGateGroup.add(gateBarTrim);
  function drawPitchGateSign(sp) {
    const canvas = sp.userData.canvas;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(20, 34, 22, 0.92)";
    roundRect(ctx, 8, 8, W - 16, H - 16, 46); ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = "#ffd166";
    roundRect(ctx, 8, 8, W - 16, H - 16, 46); ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = "#4ade80";
    roundRect(ctx, 24, 24, W - 48, H - 48, 34); ctx.stroke();
    [52, W - 52].forEach(function (cx) {
      ctx.fillStyle = "#ffd166";
      ctx.beginPath(); ctx.arc(cx, H / 2, 10, 0, Math.PI * 2); ctx.fill();
    });
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let fs = 86;
    do {
      ctx.font = "900 " + fs + "px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Color Emoji', sans-serif";
      fs -= 2;
    } while (ctx.measureText(sp.userData.text).width > W - 150 && fs > 30);
    ctx.fillStyle = "#fff8ee";
    ctx.fillText(sp.userData.text, W / 2, H / 2 - 14);
    ctx.font = "800 34px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
    ctx.fillStyle = "#b9f6ca";
    ctx.fillText(sp.userData.subText, W / 2, H / 2 + 56);
    sp.userData.tex.needsUpdate = true;
  }
  function makePitchGateSign() {
    const canvas = document.createElement("canvas");
    canvas.width = 768; canvas.height = 224;
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.name = "pitch-gate-sign";
    sp.userData.text = "⚽ 축구장";
    sp.userData.subText = "입구 · 30초 프리킥";
    sp.userData.canvas = canvas; sp.userData.tex = tex;
    drawPitchGateSign(sp);
    sp.scale.set(4.8, 1.4, 1);
    sp.position.set(0, PITCH_GATE_HEIGHT + 1.05, 0);
    sp.renderOrder = 31;
    return sp;
  }
  const pitchGateSign = makePitchGateSign();
  pitchGateGroup.add(pitchGateSign);
  scene.add(pitchGateGroup);
  // 안내 디딤돌: 모닥불 광장(z≈8.8) → 북쪽 입구(z≈11.3)까지 직선으로 시선 유도 (충돌 없음)
  const pitchSteppingStones = [];
  const stoneMatA = new THREE.MeshStandardMaterial({ color: 0xc9bfa8, roughness: 0.95 });
  const stoneMatB = new THREE.MeshStandardMaterial({ color: 0xb8ad95, roughness: 0.95 });
  sharedMats.push(stoneMatA, stoneMatB);
  for (let i = 0; i < 5; i++) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.06, 14), i % 2 === 0 ? stoneMatA : stoneMatB);
    st.position.set(i % 2 === 0 ? -0.14 : 0.14, 0.035, 8.8 + i * 0.62);
    st.name = "pitch-stepping-stone";
    st.receiveShadow = true;
    scene.add(st);
    pitchSteppingStones.push(st);
  }

  // ---- v5: A팀(빨강) / B팀(파랑) 3D 발판 (골대 옆) ----
  const teamPadMeshes = {};
  ["A", "B"].forEach(function (tid) {
    const p = teamPads[tid];
    const tm = TEAMS[tid];
    const padGrp = new THREE.Group();
    padGrp.position.set(p.x, 0, p.z);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(p.r, p.r + 0.12, 0.1, 32),
      new THREE.MeshStandardMaterial({ color: tm.colorHex, emissive: tm.colorHex, emissiveIntensity: 0.45, roughness: 0.5 })
    );
    base.position.y = 0.05;
    padGrp.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(p.r - 0.12, 0.06, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.11;
    padGrp.add(ring);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 7), darkWoodMat);
    pole.position.set(0, 0.8, -p.r + 0.15);
    padGrp.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), new THREE.MeshBasicMaterial({ color: tm.colorHex, side: THREE.DoubleSide }));
    flag.position.set(0.42, 1.45, -p.r + 0.15);
    padGrp.add(flag);
    scene.add(padGrp);
    teamPadMeshes[tid] = padGrp;
  });
  // 골대 앞 A/B 팀 컬러 링 (확장된 골대 폭에 맞춤)
  const goalTeamRingA = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.08, 8, 40), new THREE.MeshBasicMaterial({ color: TEAMS.A.colorHex }));
  goalTeamRingA.rotation.x = Math.PI / 2; goalTeamRingA.position.set(-PITCH_HALF_W + 0.3, 0.05, PITCH_Z);
  scene.add(goalTeamRingA);
  const goalTeamRingB = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.08, 8, 40), new THREE.MeshBasicMaterial({ color: TEAMS.B.colorHex }));
  goalTeamRingB.rotation.x = Math.PI / 2; goalTeamRingB.position.set(PITCH_HALF_W - 0.3, 0.05, PITCH_Z);
  scene.add(goalTeamRingB);

  // 6) v5: (양궁장 삭제) 서쪽 남쪽 구역 → 잔디 · 소나무 · 바위 · 들꽃으로 자연스럽게 정리
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x2f633e, roughness: 0.9, flatShading: true });
  sharedMats.push(pineLeafMat);
  function addPineTree(x, z, s) {
    const r = Math.hypot(x, z);
    const t = new THREE.Group();
    t.position.set(x, r > 31 ? -0.6 : 0, z);
    t.scale.setScalar(s);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 6), logMat);
    tr.position.y = 0.6;
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 6), pineLeafMat);
    c1.position.y = 1.9; c1.castShadow = true;
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.8, 6), pineLeafMat);
    c2.position.y = 3.1; c2.castShadow = true;
    t.add(tr, c1, c2);
    scene.add(t);
    if (r < 29.8) colliders.push({ x: x, z: z, r: 0.75 * s });
  }
  // v8.5.1: 방방이가 불멍·게시판 뒤편으로 이동했으므로 서쪽 정원 소나무·돌멩이는 v8.5 원래 자리 그대로 유지
  addPineTree(-25.0, 5.2, 1.15);
  addPineTree(-21.8, 9.4, 1.05);
  addPineTree(-25.8, 11.6, 1.2);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7c8490, roughness: 0.95, flatShading: true });
  sharedMats.push(rockMat);
  // v8.5.1: 서쪽 정원 돌멩이 5개는 v8.5 원래 자리 그대로 (방방이가 불멍·게시판 뒤편으로 이동해 정원 정리가 불필요해짐)
  [[-19.6, 6.2, 0.85, 0.6], [-23.2, 4.0, 0.55, 0.5], [-24.2, 8.4, 0.7, 0.55], [-20.4, 11.8, 0.6, 0.45], [-27.0, 7.6, 0.5, 0.4]].forEach(function (rk, i) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rk[2], 0), rockMat);
    rock.position.set(rk[0], rk[3] * 0.55, rk[1]);
    rock.scale.set(1.15, rk[3], 1.0);
    rock.rotation.y = i * 1.3;
    rock.castShadow = true;
    scene.add(rock);
    colliders.push({ x: rk[0], z: rk[1], r: rk[2] * 0.75 });
  });
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x4f8a4a, roughness: 0.95 });
  sharedMats.push(bushMat);
  [[-22.6, 6.6, 0.5], [-26.2, 9.4, 0.58], [-20.8, 8.2, 0.42], [-23.8, 12.2, 0.48], [-27.6, 4.4, 0.5]].forEach(function (b) {
    const bush = new THREE.Mesh(new THREE.SphereGeometry(b[2], 14, 10), bushMat);
    bush.position.set(b[0], b[2] * 0.6, b[1]);
    bush.scale.set(1.2, 0.8, 1.1);
    scene.add(bush);
  });
  const flowerCols = [0xff7aa2, 0xffd166, 0xffffff, 0xb18cff, 0x7fd1f0];
  for (let i = 0; i < 22; i++) {
    const fx = -19.5 - Math.random() * 8.0;
    const fz = 3.0 + Math.random() * 10.5;
    if (Math.hypot(fx, fz) > 28.5) continue;
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshStandardMaterial({ color: flowerCols[i % flowerCols.length], roughness: 0.7 }));
    fl.position.set(fx, 0.16, fz);
    scene.add(fl);
  }
  const westLawn = new THREE.Mesh(new THREE.CircleGeometry(6.2, 36), new THREE.MeshStandardMaterial({ color: 0x4a7346, roughness: 0.98 }));
  westLawn.rotation.x = -Math.PI / 2; westLawn.position.set(-23.0, 0.012, 8.2); westLawn.receiveShadow = true;
  scene.add(westLawn);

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

  // =========================================================
  // 7-B. v7.1: 🕹️ 미니게임 허브 3D 부스 (북쪽 중앙 잔디광장)
  //   - 작은 나무 데크 + 네 기둥 레트로 캐노피 + 3D 간판 스프라이트 `🕹️ 미니게임 허브`
  //   - 로우폴리 레트로 오락기 3대(각기 다른 스크린·버튼·네온 포인트) + 페넌트/전구 장식
  //   - 낮에는 아기자기, 밤·정전에는 네온 라이트/발광 스크린/바닥 글로우 강조
  // =========================================================
  const arcadeHubGroup = new THREE.Group();
  arcadeHubGroup.name = "arcade-hub";
  arcadeHubGroup.position.set(arcadeHubSpot.x, 0, arcadeHubSpot.z);
  arcadeHubGroup.rotation.y = Math.atan2(-arcadeHubSpot.x, -arcadeHubSpot.z); // 정면(+z)이 모닥불/중앙을 바라봄
  arcadeHubGroup.userData.arcadeHubClick = true;
  scene.add(arcadeHubGroup);

  // (1) 작은 나무 데크 바닥
  const arcadeHubDeck = new THREE.Group();
  arcadeHubDeck.name = "arcade-hub-deck";
  arcadeHubDeck.userData.arcadeHubClick = true;
  const deckBase = new THREE.Mesh(new THREE.BoxGeometry(ARCADE_HUB_DECK_HALF_W * 2, 0.16, ARCADE_HUB_DECK_HALF_D * 2), darkWoodMat);
  deckBase.position.y = 0.08; deckBase.receiveShadow = true; deckBase.castShadow = true;
  deckBase.name = "arcade-hub-deck-base"; deckBase.userData.arcadeHubClick = true;
  arcadeHubDeck.add(deckBase);
  const arcadePlankMat = new THREE.MeshStandardMaterial({ color: 0xb8895a, roughness: 0.86 });
  sharedMats.push(arcadePlankMat);
  for (let i = 0; i < 8; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(ARCADE_HUB_DECK_HALF_W * 2 - 0.24, 0.05, 0.36), i % 2 === 0 ? woodMat : arcadePlankMat);
    plank.position.set(0, 0.185, -ARCADE_HUB_DECK_HALF_D + 0.32 + i * ((ARCADE_HUB_DECK_HALF_D * 2 - 0.64) / 7));
    plank.receiveShadow = true;
    plank.name = "arcade-hub-plank"; plank.userData.arcadeHubClick = true;
    arcadeHubDeck.add(plank);
  }
  arcadeHubGroup.add(arcadeHubDeck);

  // 데크 위 은은한 네온 바닥 글로우 (밤·정전에 opacity 상승)
  const arcadeGlowMat = new THREE.MeshBasicMaterial({ color: 0x9b7bff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const arcadeGlow = new THREE.Mesh(new THREE.RingGeometry(0.55, 2.02, 32), arcadeGlowMat);
  arcadeGlow.rotation.x = -Math.PI / 2; arcadeGlow.position.y = 0.222;
  arcadeGlow.name = "arcade-hub-floor-glow"; arcadeGlow.userData.arcadeHubClick = true;
  arcadeHubGroup.add(arcadeGlow);

  // (2) 네 기둥 + 레트로 아케이드 캐노피 지붕
  const arcadeHubRoof = new THREE.Group();
  arcadeHubRoof.name = "arcade-hub-roof";
  arcadeHubRoof.userData.arcadeHubClick = true;
  [[-1.95, -1.5], [1.95, -1.5], [-1.95, 1.5], [1.95, 1.5]].forEach(function (p) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.7, 7), darkWoodMat);
    post.position.set(p[0], 1.35, p[1]); post.castShadow = true;
    post.name = "arcade-hub-post"; post.userData.arcadeHubClick = true;
    arcadeHubRoof.add(post);
  });
  const roofBase = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 3.7), new THREE.MeshStandardMaterial({ color: 0x5b3f8c, roughness: 0.75 }));
  roofBase.position.y = 2.82; roofBase.castShadow = true;
  roofBase.name = "arcade-hub-canopy"; roofBase.userData.arcadeHubClick = true;
  arcadeHubRoof.add(roofBase);
  // 앞쪽 스트라이프 어닝 (핑크/크림)
  for (let i = 0; i < 8; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.95), new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xff5fd2 : 0xfff1d6, roughness: 0.8 }));
    stripe.position.set(-1.925 + i * 0.55, 2.8, 2.05);
    stripe.rotation.x = 0.26;
    stripe.name = "arcade-hub-stripe"; stripe.userData.arcadeHubClick = true;
    arcadeHubRoof.add(stripe);
  }
  arcadeHubGroup.add(arcadeHubRoof);

  // (3) 낮 아기자기한 페넌트 깃발 + 가랜드 전구
  const arcadeHubPennants = [];
  const arcadePennantCols = [0xff6b8a, 0xffd166, 0x4de3ff, 0xa3ff5a, 0xc084fc, 0xff9f43];
  for (let i = 0; i < 9; i++) {
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 3), new THREE.MeshBasicMaterial({ color: arcadePennantCols[i % arcadePennantCols.length], side: THREE.DoubleSide }));
    fl.rotation.z = Math.PI; // 뾰족한 끝 아래로
    fl.rotation.y = Math.PI / 2;
    fl.position.set(-1.6 + i * 0.4, 2.42 - Math.abs(i - 4) * 0.035, 1.66);
    fl.name = "arcade-hub-pennant"; fl.userData.arcadeHubClick = true;
    arcadeHubGroup.add(fl);
    arcadeHubPennants.push(fl);
  }
  const arcadeHubBulbs = [];
  const arcadeBulbCols = [0xffe066, 0xff7ad9, 0x4de3ff, 0xa3ff5a];
  for (let i = 0; i < 7; i++) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: arcadeBulbCols[i % arcadeBulbCols.length] }));
    bulb.position.set(-1.8 + i * 0.6, 2.6, 1.74);
    bulb.name = "arcade-hub-bulb"; bulb.userData.arcadeHubClick = true;
    arcadeHubGroup.add(bulb);
    arcadeHubBulbs.push(bulb);
  }

  // (4) 귀여운 로우폴리 레트로 오락기 3대 (각기 다른 컬러 스크린·버튼·발광 포인트)
  const arcadeHubMachines = [];
  const arcadeHubScreens = [];
  const arcadeHubNeonMats = [];
  const arcadeHubColliders = [];
  const ARCADE_MACHINE_DEFS = [
    { body: 0x7c4dff, screen: 0x4de3ff, accent: 0xff5fd2, x: -1.2, rot: 0.10 },
    { body: 0xff7a6b, screen: 0xff5fd2, accent: 0xffe066, x: 0.0, rot: 0 },
    { body: 0x2bb6a3, screen: 0xa3ff5a, accent: 0x4de3ff, x: 1.2, rot: -0.10 }
  ];
  function makeArcadeMachine(def, idx) {
    const g = new THREE.Group();
    const n = idx + 1;
    g.name = "arcade-hub-machine-" + n;
    g.userData.arcadeHubClick = true;
    g.userData.machineIndex = n;
    g.userData.screenHex = def.screen;
    g.userData.accentHex = def.accent;
    const bodyMat = new THREE.MeshStandardMaterial({ color: def.body, roughness: 0.55, metalness: 0.15 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.0, 0.6), bodyMat);
    body.position.set(0, 0.5, 0); body.castShadow = true; body.name = "arcade-hub-body"; body.userData.arcadeHubClick = true;
    g.add(body);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.68, 0.46), bodyMat);
    upper.position.set(0, 1.33, -0.02); upper.castShadow = true; upper.name = "arcade-hub-body"; upper.userData.arcadeHubClick = true;
    g.add(upper);
    // 스크린 베젤 + 발광 스크린
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.46, 0.06), new THREE.MeshStandardMaterial({ color: 0x14121f, roughness: 0.5 }));
    bezel.position.set(0, 1.36, 0.22); bezel.name = "arcade-hub-bezel"; bezel.userData.arcadeHubClick = true;
    g.add(bezel);
    const screenMat = new THREE.MeshBasicMaterial({ color: def.screen });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.36), screenMat);
    screen.position.set(0, 1.36, 0.255); screen.name = "arcade-hub-screen-" + n; screen.userData.arcadeHubClick = true;
    g.add(screen);
    arcadeHubScreens.push(screen);
    for (let k = 0; k < 3; k++) {
      const px = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.07), new THREE.MeshBasicMaterial({ color: k === 1 ? 0xffffff : def.accent }));
      px.position.set(-0.14 + k * 0.14, 1.38 + (k === 1 ? 0.06 : 0), 0.259);
      px.name = "arcade-hub-screen-pixel"; px.userData.arcadeHubClick = true;
      g.add(px);
    }
    // 상단 마퀴 간판 (발광)
    const marqueeMat = new THREE.MeshBasicMaterial({ color: def.accent });
    const marquee = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.18, 0.1), marqueeMat);
    marquee.position.set(0, 1.76, 0.2); marquee.name = "arcade-hub-marquee-" + n; marquee.userData.arcadeHubClick = true;
    g.add(marquee);
    arcadeHubNeonMats.push(marqueeMat);
    // 컨트롤 패널 + 버튼 3개 + 조이스틱
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.09, 0.34), new THREE.MeshStandardMaterial({ color: 0x24213a, roughness: 0.6 }));
    panel.position.set(0, 0.99, 0.38); panel.name = "arcade-hub-panel"; panel.userData.arcadeHubClick = true;
    g.add(panel);
    [0xff4d5a, 0xffd166, 0x4de3ff].forEach(function (c, k) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: c }));
      btn.position.set(-0.08 + k * 0.14, 1.055, 0.42); btn.name = "arcade-hub-button"; btn.userData.arcadeHubClick = true;
      g.add(btn);
    });
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.16, 6), new THREE.MeshStandardMaterial({ color: 0x111018 }));
    stick.position.set(-0.27, 1.09, 0.42); stick.name = "arcade-hub-joystick"; stick.userData.arcadeHubClick = true;
    g.add(stick);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4d5a }));
    knob.position.set(-0.27, 1.18, 0.42); knob.name = "arcade-hub-joystick"; knob.userData.arcadeHubClick = true;
    g.add(knob);
    // 사이드 네온 스트립 2개
    [-0.405, 0.405].forEach(function (sx) {
      const stripMat = new THREE.MeshBasicMaterial({ color: def.accent });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.05, 0.05), stripMat);
      strip.position.set(sx, 0.72, 0.26); strip.name = "arcade-hub-neon-strip"; strip.userData.arcadeHubClick = true;
      g.add(strip);
      arcadeHubNeonMats.push(stripMat);
    });
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 20), new THREE.MeshStandardMaterial({ color: 0x1a1730, roughness: 0.7 }));
    foot.position.y = 0.025; foot.name = "arcade-hub-machine-foot"; foot.userData.arcadeHubClick = true;
    g.add(foot);
    return g;
  }
  ARCADE_MACHINE_DEFS.forEach(function (def, idx) {
    const m = makeArcadeMachine(def, idx);
    m.position.set(def.x, 0.21, 0.35);
    m.rotation.y = def.rot;
    arcadeHubGroup.add(m);
    arcadeHubMachines.push(m);
  });
  // 오락기 본체만 가볍게 막는 작은 콜라이더 (데크 가장자리·기둥은 막지 않아 끼임 없음)
  arcadeHubGroup.updateMatrixWorld(true);
  const arcadeHubTmpV = new THREE.Vector3();
  arcadeHubMachines.forEach(function (m) {
    m.getWorldPosition(arcadeHubTmpV);
    const col = { x: arcadeHubTmpV.x, z: arcadeHubTmpV.z, r: 0.42, arcadeHub: true };
    arcadeHubColliders.push(col);
    colliders.push(col);
  });

  // (5) 상단 3D 간판 스프라이트 `🕹️ 미니게임 허브` (멀리서도 잘 보이게)
  function drawArcadeHubSign(sp) {
    const canvas = sp.userData.canvas;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(16, 14, 34, 0.93)";
    roundRect(ctx, 8, 8, W - 16, H - 16, 44); ctx.fill();
    ctx.lineWidth = 10; ctx.strokeStyle = "#4de3ff";
    roundRect(ctx, 8, 8, W - 16, H - 16, 44); ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = "#ff5fd2";
    roundRect(ctx, 22, 22, W - 44, H - 44, 34); ctx.stroke();
    [54, W - 54].forEach(function (cx) {
      ctx.fillStyle = "#ffd166";
      ctx.beginPath(); ctx.arc(cx, H / 2, 11, 0, Math.PI * 2); ctx.fill();
    });
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let fs = 78;
    do {
      ctx.font = "900 " + fs + "px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Color Emoji', sans-serif";
      fs -= 2;
    } while (ctx.measureText(sp.userData.text).width > W - 140 && fs > 30);
    ctx.fillStyle = "#fff8ee";
    ctx.fillText(sp.userData.text, W / 2, H / 2 + 4);
    sp.userData.tex.needsUpdate = true;
  }
  function makeArcadeHubSign() {
    const canvas = document.createElement("canvas");
    canvas.width = 768; canvas.height = 192;
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.name = "arcade-hub-sign";
    sp.userData.arcadeHubClick = true;
    sp.userData.text = "🕹️ 미니게임 허브";
    sp.userData.canvas = canvas;
    sp.userData.tex = tex;
    drawArcadeHubSign(sp);
    sp.scale.set(6.4, 1.6, 1);
    sp.position.set(0, 4.05, 0);
    sp.renderOrder = 32;
    return sp;
  }
  const arcadeHubSign = makeArcadeHubSign();
  arcadeHubGroup.add(arcadeHubSign);

  // (6) 은은한 네온 포인트 라이트 (낮 0.5 → 밤 2.1 → 정전 2.7)
  const arcadeNeonLight = new THREE.PointLight(0xa78bfa, 0.6, 13, 1.6);
  arcadeNeonLight.position.set(arcadeHubSpot.x, 2.7, arcadeHubSpot.z);
  arcadeNeonLight.name = "arcade-hub-neon-light";
  scene.add(arcadeNeonLight);
  let arcadeHubNightK = 0;
  let arcadeHubNeonK = 0;
  function updateArcadeHubNeon(elapsed) {
    const t = TIMES[timeIdx] || TIMES[0];
    const nightK = clamp((t.lamp - 0.18) / 0.82, 0, 1); // 낮 0 · 노을 0.76 · 밤 1
    const k = Math.max(nightK, blackoutMix); // 정전 중에는 밤이 아니어도 네온 발광 유지
    const pulse = 0.9 + 0.1 * Math.sin(elapsed * 2.8);
    arcadeNeonLight.intensity = (0.5 + 1.6 * k + 0.6 * blackoutMix) * pulse;
    arcadeNeonLight.color.setHex(k > 0.5 ? 0xc084fc : 0xa78bfa);
    arcadeGlowMat.opacity = Math.min(0.85, 0.16 + 0.44 * k);
    for (let i = 0; i < arcadeHubBulbs.length; i++) {
      arcadeHubBulbs[i].scale.setScalar(1 + k * (0.16 + 0.12 * Math.sin(elapsed * 3.4 + i * 0.9)));
    }
    arcadeHubNightK = nightK;
    arcadeHubNeonK = k;
  }

  // (7) 허브 열기 — 근접 컨텍스트 버튼 · 3D 부스 클릭/터치 공용
  function openArcadeHubFromWorld() {
    if (!entered || photoMode) return false;
    if (window.Arcade && typeof window.Arcade.openHub === "function") {
      try { window.Arcade.openHub(); return true; } catch (err) {}
    }
    return false;
  }
  const arcadeHubRaycaster = new THREE.Raycaster();
  const arcadeHubNdc = new THREE.Vector2();
  // v8.7: ✨ 황금 보물상자 직접 탭 → 근접(3.6m) 시 즉시 개봉 (짧은 탭만 · 드래그/핀치 제외)
  const chestRaycaster = new THREE.Raycaster();
  const chestNdc = new THREE.Vector2();
  function tryClaimChestFromPointer(clientX, clientY) {
    if (!entered || photoMode) return false;
    if (!chestState.active || chestState.claimed) return false;
    const p = playerObj.root.position;
    if (Math.hypot(p.x - chestState.x, p.z - chestState.z) > CHEST_INTERACT_RADIUS) return false;
    const w = window.innerWidth || 1, h = window.innerHeight || 1;
    chestNdc.set((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
    chestRaycaster.setFromCamera(chestNdc, camera);
    const hits = chestRaycaster.intersectObject(chestGroup, true);
    if (hits && hits.length > 0) {
      const res = claimTreasureChest("tap");
      return !!(res && res.ok);
    }
    return false;
  }
  function tryOpenArcadeHubFromPointer(clientX, clientY) {
    if (!entered || photoMode) return false;
    const am = document.getElementById("arcade-modal");
    if (am && !am.classList.contains("hidden")) return false;
    const w = window.innerWidth || 1, h = window.innerHeight || 1;
    arcadeHubNdc.set((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
    arcadeHubRaycaster.setFromCamera(arcadeHubNdc, camera);
    const hits = arcadeHubRaycaster.intersectObject(arcadeHubGroup, true);
    for (let i = 0; i < hits.length; i++) {
      let cur = hits[i].object, clickable = false;
      while (cur) { if (cur.userData && cur.userData.arcadeHubClick) { clickable = true; break; } cur = cur.parent; }
      if (clickable) return openArcadeHubFromWorld();
    }
    return false;
  }

  // =========================================================
  // 7-C. v8.3: 🍀 럭키 캠프 통합 3D 부스 (모닥불 광장 반대편 · 미니게임 허브 대칭 쪽)
  //   - 승부예측 · 미니로또 · 동전치기 세 게임이 한눈에 보이는 통합 부스 — 간판/마퀴 `🍀 럭키 캠프`
  //   - 나무 데크 + 골드/마젠타 스트라이프 어닝 키오스크 + 상단 발광 마퀴/간판
  //   - 회전하는 컬러 로또 볼 4개 + 골드 양 동전 미니 장식 2개 + 미니 축구공 1개 + 가랜드 전구 + 밤/정전 포인트 라이트
  //   - 근접 버튼 `[🍀 럭키 캠프]` · 부스/간판/마퀴 직접 탭 → #games-modal 통합 허브 (기본 탭: 동전치기 미참여 시 동전치기, 그 외 승부예측)
  // =========================================================
  const lottoBoothGroup = new THREE.Group();
  lottoBoothGroup.name = "lucky-camp-booth";
  lottoBoothGroup.position.set(lottoBoothSpot.x, 0, lottoBoothSpot.z);
  lottoBoothGroup.rotation.y = Math.atan2(-lottoBoothSpot.x, -lottoBoothSpot.z); // 정면(+z)이 모닥불/중앙을 바라봄
  lottoBoothGroup.userData.lottoBoothClick = true;
  scene.add(lottoBoothGroup);

  // (1) 작은 나무 데크 바닥
  const lottoBoothDeck = new THREE.Group();
  lottoBoothDeck.name = "lotto-booth-deck";
  const lottoDeckBase = new THREE.Mesh(new THREE.BoxGeometry(LOTTO_BOOTH_DECK_HALF_W * 2, 0.16, LOTTO_BOOTH_DECK_HALF_D * 2), darkWoodMat);
  lottoDeckBase.position.y = 0.08; lottoDeckBase.receiveShadow = true; lottoDeckBase.castShadow = true;
  lottoDeckBase.name = "lotto-booth-deck-base";
  lottoBoothDeck.add(lottoDeckBase);
  const lottoPlankMat = new THREE.MeshStandardMaterial({ color: 0xb8895a, roughness: 0.86 });
  sharedMats.push(lottoPlankMat);
  for (let i = 0; i < 8; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(LOTTO_BOOTH_DECK_HALF_W * 2 - 0.24, 0.05, 0.36), i % 2 === 0 ? woodMat : lottoPlankMat);
    plank.position.set(0, 0.185, -LOTTO_BOOTH_DECK_HALF_D + 0.32 + i * ((LOTTO_BOOTH_DECK_HALF_D * 2 - 0.64) / 7));
    plank.receiveShadow = true;
    plank.name = "lotto-booth-plank";
    lottoBoothDeck.add(plank);
  }
  lottoBoothGroup.add(lottoBoothDeck);

  // 바닥 발광 링 (마젠타)
  const lottoGlowMat = new THREE.MeshBasicMaterial({ color: 0xff5fd2, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const lottoGlow = new THREE.Mesh(new THREE.RingGeometry(0.55, 2.02, 32), lottoGlowMat);
  lottoGlow.rotation.x = -Math.PI / 2; lottoGlow.position.y = 0.222;
  lottoGlow.name = "lotto-booth-floor-glow";
  lottoBoothGroup.add(lottoGlow);

  // (2) 네 기둥 + 골드/마젠타 스트라이프 어닝 지붕
  const lottoBoothRoof = new THREE.Group();
  lottoBoothRoof.name = "lotto-booth-roof";
  [[-1.95, -1.5], [1.95, -1.5], [-1.95, 1.5], [1.95, 1.5]].forEach(function (p) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.7, 7), darkWoodMat);
    post.position.set(p[0], 1.35, p[1]); post.castShadow = true;
    post.name = "lotto-booth-post";
    lottoBoothRoof.add(post);
  });
  const lottoRoofBase = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 3.7), new THREE.MeshStandardMaterial({ color: 0x6b1d5c, roughness: 0.75 }));
  lottoRoofBase.position.y = 2.82; lottoRoofBase.castShadow = true;
  lottoRoofBase.name = "lotto-booth-canopy";
  lottoBoothRoof.add(lottoRoofBase);
  for (let i = 0; i < 8; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.95), new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xffd166 : 0xff3fc8, roughness: 0.8 }));
    stripe.position.set(-1.925 + i * 0.55, 2.8, 2.05);
    stripe.rotation.x = 0.26;
    stripe.name = "lotto-booth-stripe";
    lottoBoothRoof.add(stripe);
  }
  lottoBoothGroup.add(lottoBoothRoof);

  // (3) 복권방 키오스크 카운터 + 행운 티켓 3장
  const lottoCounterMat = new THREE.MeshStandardMaterial({ color: 0x7a1d63, roughness: 0.6 });
  sharedMats.push(lottoCounterMat);
  const lottoCounter = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.95, 0.68), lottoCounterMat);
  lottoCounter.position.set(0, 0.56, -0.72); lottoCounter.castShadow = true;
  lottoCounter.name = "lotto-booth-counter";
  lottoBoothGroup.add(lottoCounter);
  const lottoGoldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.45, metalness: 0.3 });
  sharedMats.push(lottoGoldMat);
  const lottoCounterTop = new THREE.Mesh(new THREE.BoxGeometry(3.46, 0.1, 0.78), lottoGoldMat);
  lottoCounterTop.position.set(0, 1.08, -0.72);
  lottoCounterTop.name = "lotto-booth-counter-top";
  lottoBoothGroup.add(lottoCounterTop);
  [0xffd166, 0xff5fd2, 0x4de3ff].forEach(function (c, i) {
    const ticket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.04), new THREE.MeshBasicMaterial({ color: c }));
    ticket.position.set(-0.9 + i * 0.9, 1.24, -0.42);
    ticket.rotation.y = -0.2 + i * 0.2;
    ticket.name = "lotto-booth-ticket";
    lottoBoothGroup.add(ticket);
  });

  // (4) 상단 발광 간판 `🍀 럭키 캠프` (캔버스 텍스처 마퀴 보드 + 스프라이트 간판 + 안내 '승부예측 · 미니로또 · 동전치기')
  function drawLottoBoothMarquee(mesh) {
    const canvas = mesh.userData.canvas;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = "#2b0a24"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#3d0f33"; ctx.fillRect(8, 8, W - 16, H - 16);
    ctx.lineWidth = 10; ctx.strokeStyle = "#ffd166";
    roundRect(ctx, 8, 8, W - 16, H - 16, 26); ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = "#ff5fd2";
    roundRect(ctx, 20, 20, W - 40, H - 40, 18); ctx.stroke();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let fs = 68;
    do {
      ctx.font = "900 " + fs + "px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Color Emoji', sans-serif";
      fs -= 2;
    } while (ctx.measureText(mesh.userData.text).width > W - 80 && fs > 26);
    ctx.shadowColor = "#ff5fd2"; ctx.shadowBlur = 16;
    ctx.fillStyle = "#fff3c4";
    ctx.fillText(mesh.userData.text, W / 2, H / 2 - 18);
    ctx.shadowBlur = 0;
    if (mesh.userData.subText) {
      ctx.font = "800 26px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
      ctx.fillStyle = "#ffe066";
      ctx.fillText(mesh.userData.subText, W / 2, H - 26);
    }
    mesh.userData.tex.needsUpdate = true;
  }
  function makeLottoBoothMarquee() {
    const canvas = document.createElement("canvas");
    canvas.width = 768; canvas.height = 160;
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.72, 0.14), mat);
    mesh.name = "lotto-booth-marquee";
    mesh.userData.text = "🍀 럭키 캠프";
    mesh.userData.subText = "승부예측 · 미니로또 · 동전치기";
    mesh.userData.canvas = canvas; mesh.userData.tex = tex;
    drawLottoBoothMarquee(mesh);
    mesh.position.set(0, 3.42, -0.4);
    return mesh;
  }
  const lottoBoothMarquee = makeLottoBoothMarquee();
  lottoBoothGroup.add(lottoBoothMarquee);

  function drawLottoBoothSign(sp) {
    const canvas = sp.userData.canvas;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(34, 8, 28, 0.93)";
    roundRect(ctx, 8, 8, W - 16, H - 16, 44); ctx.fill();
    ctx.lineWidth = 10; ctx.strokeStyle = "#ffd166";
    roundRect(ctx, 8, 8, W - 16, H - 16, 44); ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = "#ff5fd2";
    roundRect(ctx, 22, 22, W - 44, H - 44, 34); ctx.stroke();
    [54, W - 54].forEach(function (cx) {
      ctx.fillStyle = "#ff5fd2";
      ctx.beginPath(); ctx.arc(cx, H / 2, 11, 0, Math.PI * 2); ctx.fill();
    });
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let fs = 76;
    do {
      ctx.font = "900 " + fs + "px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Color Emoji', sans-serif";
      fs -= 2;
    } while (ctx.measureText(sp.userData.text).width > W - 140 && fs > 26);
    ctx.fillStyle = "#fff8ee";
    ctx.fillText(sp.userData.text, W / 2, H / 2 + 4);
    sp.userData.tex.needsUpdate = true;
  }
  function makeLottoBoothSign() {
    const canvas = document.createElement("canvas");
    canvas.width = 768; canvas.height = 192;
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.name = "lucky-booth-sign";
    sp.userData.text = "🍀 럭키 캠프";
    sp.userData.canvas = canvas; sp.userData.tex = tex;
    drawLottoBoothSign(sp);
    sp.scale.set(6.4, 1.6, 1);
    sp.position.set(0, 4.7, 0);
    sp.renderOrder = 32;
    return sp;
  }
  const lottoBoothSign = makeLottoBoothSign();
  lottoBoothGroup.add(lottoBoothSign);

  // (5) 공중에 둥둥 뜨며 회전하는 컬러 로또 볼 4개 (번호 7 · 18 · 26 · 37)
  const lottoBoothBalls = [];
  const LOTTO_BOOTH_BALL_DEFS = [
    { number: 7, colorHex: 0xffd166, baseY: 3.35 },
    { number: 18, colorHex: 0x4da3ff, baseY: 3.95 },
    { number: 26, colorHex: 0xff5a5a, baseY: 3.55 },
    { number: 37, colorHex: 0x4ade80, baseY: 4.15 }
  ];
  function makeLottoBoothBall(def, idx) {
    const canvas = document.createElement("canvas");
    canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#" + ("000000" + def.colorHex.toString(16)).slice(-6);
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(64, 64, 46, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#1a1024";
      ctx.font = "900 54px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(def.number), 64, 68);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 12), mat);
    mesh.name = "lotto-booth-ball-" + (idx + 1);
    mesh.userData.number = def.number;
    mesh.userData.colorHex = def.colorHex;
    mesh.userData.baseY = def.baseY;
    mesh.userData.canvas = canvas; mesh.userData.tex = tex;
    return mesh;
  }
  LOTTO_BOOTH_BALL_DEFS.forEach(function (def, i) {
    const b = makeLottoBoothBall(def, i);
    lottoBoothGroup.add(b);
    lottoBoothBalls.push(b);
  });
  function updateLottoBoothBalls(elapsed) {
    for (let i = 0; i < lottoBoothBalls.length; i++) {
      const b = lottoBoothBalls[i];
      const ang = elapsed * 0.75 + i * (Math.PI / 2) + 0.4;
      b.position.set(Math.cos(ang) * 1.65, b.userData.baseY + Math.sin(elapsed * 1.9 + i * 1.1) * 0.16, Math.sin(ang) * 1.65);
      b.rotation.y = elapsed * 1.4 + i * 1.3;
      b.rotation.z = Math.sin(elapsed * 1.1 + i) * 0.25;
    }
  }
  updateLottoBoothBalls(0);

  // (5-B) v8.3: 🍀 럭키 캠프 소형 상징 소품 — 골드 양 동전 2개 + 미니 축구공 1개
  function makeLuckyCoinDecor(r) {
    const g = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.35, metalness: 0.5, emissive: 0x7a5a00, emissiveIntensity: 0.35 });
    sharedMats.push(goldMat);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 0.26, 20), goldMat);
    disc.rotation.x = Math.PI / 2; disc.castShadow = true;
    g.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.86, r * 0.1, 8, 22), new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
    g.add(rim);
    // 양 얼굴 (양털 + 얼굴)
    const wool = new THREE.Mesh(new THREE.SphereGeometry(r * 0.46, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf7f4ee, roughness: 0.8 }));
    wool.position.z = r * 0.2; wool.scale.set(1, 0.82, 0.55);
    g.add(wool);
    const face = new THREE.Mesh(new THREE.SphereGeometry(r * 0.28, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf4d9bd, roughness: 0.7 }));
    face.position.z = r * 0.36; face.scale.set(1, 0.9, 0.5);
    g.add(face);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x3b2a20 });
    [-1, 1].forEach(function (sx) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(r * 0.06, 6, 5), eyeMat);
      eye.position.set(sx * r * 0.11, r * 0.05, r * 0.52);
      g.add(eye);
    });
    return g;
  }
  const luckyBoothCoins = [];
  [[-1.15, 1.42, -0.62, 0.19], [1.1, 1.42, -0.62, 0.16]].forEach(function (p, i) {
    const c = makeLuckyCoinDecor(p[3]);
    c.position.set(p[0], p[1], p[2]);
    c.name = "lucky-booth-coin-" + (i + 1);
    lottoBoothGroup.add(c);
    luckyBoothCoins.push(c);
  });
  function makeLuckyFootballDecor(r) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }));
    g.add(base);
    const patchMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const patch = new THREE.Mesh(new THREE.SphereGeometry(r * 0.3, 8, 6), patchMat);
      patch.position.set(Math.cos(a) * r * 0.82, (k % 2 === 0 ? 1 : -1) * r * 0.42, Math.sin(a) * r * 0.82);
      g.add(patch);
    }
    return g;
  }
  const luckyBoothFootball = makeLuckyFootballDecor(0.17);
  luckyBoothFootball.position.set(0, 1.92, -0.62);
  luckyBoothFootball.name = "lucky-booth-football";
  lottoBoothGroup.add(luckyBoothFootball);

  // (6) 가랜드 전구
  const lottoBoothBulbs = [];
  const lottoBulbCols = [0xffd166, 0xff5fd2, 0x4de3ff, 0xa3ff5a];
  for (let i = 0; i < 7; i++) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: lottoBulbCols[i % lottoBulbCols.length] }));
    bulb.position.set(-1.8 + i * 0.6, 2.6, 1.74);
    bulb.name = "lotto-booth-bulb";
    lottoBoothGroup.add(bulb);
    lottoBoothBulbs.push(bulb);
  }

  // (7) 작은 콜라이더 3개 (카운터 + 뒤쪽 기둥 2개 — 데크/앞쪽은 자유 통행, 끼임 없음)
  lottoBoothGroup.updateMatrixWorld(true);
  const lottoBoothColliders = [];
  const LOTTO_BOOTH_COL_DEFS = [[0, -0.72, 0.72], [-1.95, -1.5, 0.28], [1.95, -1.5, 0.28]];
  LOTTO_BOOTH_COL_DEFS.forEach(function (cd) {
    const tmp = new THREE.Vector3(cd[0], 0, cd[1]);
    lottoBoothGroup.localToWorld(tmp);
    const col = { x: tmp.x, z: tmp.z, r: cd[2], lottoBooth: true };
    lottoBoothColliders.push(col);
    colliders.push(col);
  });
  lottoBoothGroup.traverse(function (o) { if (o && o.userData) o.userData.lottoBoothClick = true; });

  // (8) 밤/정전 포인트 라이트 + 전구 발광 (낮 0.5 → 밤 2.1 → 정전 2.7)
  const lottoBoothLight = new THREE.PointLight(0xffd166, 0.6, 13, 1.6);
  lottoBoothLight.position.set(lottoBoothSpot.x, 2.7, lottoBoothSpot.z);
  lottoBoothLight.name = "lotto-booth-light";
  scene.add(lottoBoothLight);
  let lottoBoothNightK = 0;
  let lottoBoothNeonK = 0;
  function updateLottoBoothNeon(elapsed) {
    updateLottoBoothBalls(elapsed);
    for (let i = 0; i < luckyBoothCoins.length; i++) {
      luckyBoothCoins[i].rotation.y = Math.sin(elapsed * 0.9 + i * 1.6) * 0.35;
      luckyBoothCoins[i].position.y = 1.42 + Math.sin(elapsed * 1.6 + i * 1.3) * 0.05;
    }
    if (luckyBoothFootball) { luckyBoothFootball.rotation.y = elapsed * 0.6; luckyBoothFootball.position.y = 1.92 + Math.sin(elapsed * 1.8 + 0.7) * 0.05; }
    const t = TIMES[timeIdx] || TIMES[0];
    const nightK = clamp((t.lamp - 0.18) / 0.82, 0, 1);
    const k = Math.max(nightK, blackoutMix);
    const pulse = 0.9 + 0.1 * Math.sin(elapsed * 2.7 + 0.6);
    lottoBoothLight.intensity = (0.5 + 1.6 * k + 0.6 * blackoutMix) * pulse;
    lottoBoothLight.color.setHex(k > 0.5 ? 0xff5fd2 : 0xffd166);
    lottoGlowMat.opacity = Math.min(0.85, 0.16 + 0.44 * k);
    for (let i = 0; i < lottoBoothBulbs.length; i++) {
      lottoBoothBulbs[i].scale.setScalar(1 + k * (0.16 + 0.12 * Math.sin(elapsed * 3.4 + i * 0.9)));
    }
    lottoBoothNightK = nightK;
    lottoBoothNeonK = k;
  }

  // (9) 🍀 럭키 캠프 통합 부스 열기 — 근접 컨텍스트 버튼 · 3D 부스/간판/마퀴 탭 공용
  //   - #games-modal 통합 허브(⚽ 승부예측 | 🎟️ 미니로또 | 🪙 동전치기)를 연다
  //   - 기본 탭: 오늘 동전치기 무료 도전을 아직 안 했으면 동전치기(hasNotify), 그 외에는 승부예측
  function luckyCampDefaultTab() {
    try {
      if (window.CoinFlick && typeof window.CoinFlick.hasNotify === "function" && window.CoinFlick.hasNotify()) return "coinflick";
    } catch (e) {}
    return "predictions";
  }
  function openLuckyCampBoothFromWorld() {
    if (!entered || photoMode) return false;
    const tab = luckyCampDefaultTab();
    try {
      if (tab === "coinflick" && window.CoinFlick && typeof window.CoinFlick.open === "function") { window.CoinFlick.open(); return true; }
      if (window.Predictions && typeof window.Predictions.open === "function") { window.Predictions.open(); return true; }
      if (window.CoinFlick && typeof window.CoinFlick.open === "function") { window.CoinFlick.open(); return true; }
      openGamesTab(tab);
      return true;
    } catch (err) {}
    return false;
  }
  const luckyBoothRaycaster = new THREE.Raycaster();
  const luckyBoothNdc = new THREE.Vector2();
  function tryOpenLuckyCampBoothFromPointer(clientX, clientY) {
    if (!entered || photoMode) return false;
    const hubOpen = !!(document.getElementById("games-modal") && !document.getElementById("games-modal").classList.contains("hidden"));
    if (hubOpen) return false; // 이미 통합 허브가 열려 있음
    const w = window.innerWidth || 1, h = window.innerHeight || 1;
    luckyBoothNdc.set((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
    luckyBoothRaycaster.setFromCamera(luckyBoothNdc, camera);
    const hits = luckyBoothRaycaster.intersectObject(lottoBoothGroup, true);
    for (let i = 0; i < hits.length; i++) {
      let cur = hits[i].object, clickable = false;
      while (cur) { if (cur.userData && cur.userData.lottoBoothClick) { clickable = true; break; } cur = cur.parent; }
      if (clickable) return openLuckyCampBoothFromWorld();
    }
    return false;
  }

  // 8) Pine Trees (perimeter, avoids game zones)
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f633e, roughness: 0.9, flatShading: true });
  sharedMats.push(leafMat);
  // v5.2: 확장된 축구장(울타리 x±11, z 12~26)과 겹치지 않도록 남쪽 소나무 2그루를 살짝 바깥으로 이동
  const treeSpots = [
    [27.0, -6.0, 1.25], [28.4, 4.6, 1.1], [23.5, 17.5, 1.2], [17.0, 24.5, 1.05], [10.0, 28.2, 1.2], [-3.5, 28.6, 1.1],
    [-14.4, 25.5, 1.25], [-21.5, 20.0, 1.15], [-24.5, 14.8, 1.0], [-29.0, -1.5, 1.2], [-27.5, -10.5, 1.1], [-21.5, -24.0, 1.15],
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
  // 16. 🐑 Cute Squishy Sheep Builder (v5 · 매끈 동글동글 아기자기 양)
  //     - 작은 구체 여러 개를 덕지덕지 붙이던 플리스 구성 완전 폐기
  //     - 매끈한 단일 SphereGeometry(r, 24, 18) 타원형 몸통 + 둥근 머리 + 앞머리 1뭉치 + 꼬리 1개 + 짧은 다리 4개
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
    // v5: 팀 컬러가 있으면 포인트 색(모자·스카프·넥타이·깃발)을 팀 컬러로 덮어씀
    const accHex = (typeof cfg.teamColor === "number") ? cfg.teamColor : ACCENTS[accIdx].hex;

    const woolMat = new THREE.MeshStandardMaterial({ color: woolHex, roughness: 0.95 });
    const faceMat = new THREE.MeshStandardMaterial({ color: toneHex, roughness: 0.8 });
    const accMat = new THREE.MeshStandardMaterial({ color: accHex, roughness: 0.72 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1f1b24, roughness: 0.26, metalness: 0.12 });
    const hoofMat = new THREE.MeshStandardMaterial({ color: 0x4a3b35, roughness: 0.85 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xffa3b5, roughness: 0.85 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.3, metalness: 0.55 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
    const muzzleMat = new THREE.MeshStandardMaterial({ color: 0xfbe3d3, roughness: 0.82 });

    // ---- 짧고 앙증맞은 다리 4개 ----
    const legs = [];
    [[-0.27, 0.30], [0.27, 0.30], [-0.27, -0.30], [0.27, -0.30]].forEach(function (d) {
      const legG = new THREE.Group();
      legG.position.set(d[0], 0.37, d[1]);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.095, 0.30, 12), faceMat);
      l.position.y = -0.16; l.castShadow = true;
      legG.add(l);
      const hoof = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 8), hoofMat);
      hoof.position.y = -0.30; hoof.scale.set(1, 0.62, 1.08);
      legG.add(hoof);
      const cuff = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10), woolMat);
      cuff.position.y = 0.0; cuff.scale.set(1, 0.72, 1);
      legG.add(cuff);
      root.add(legG);
      legs.push(legG);
    });

    // ---- 매끈하고 동글동글한 몸통 (단일 SphereGeometry 24x18 타원형 · 약간 통통) ----
    const bodyG = new THREE.Group();
    bodyG.position.y = 0.86;
    bg.add(bodyG);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 18), woolMat);
    core.scale.set(1.04, 0.9, 1.14);
    core.castShadow = true;
    core.name = "sheep-body";
    core.userData.part = "body";
    bodyG.add(core);
    // 동글한 꼬리 1개
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), woolMat);
    tail.position.set(0, 0.10, -0.70);
    tail.name = "sheep-tail";
    tail.userData.part = "tail";
    bodyG.add(tail);

    // ---- 둥근 머리 ----
    const headG = new THREE.Group();
    headG.position.set(0, 1.26, 0.50);
    bg.add(headG);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), faceMat);
    head.scale.set(1.0, 0.94, 0.96);
    head.castShadow = true;
    head.name = "sheep-head";
    head.userData.part = "head";
    headG.add(head);
    // 몽실한 앞머리 1뭉치
    const forelock = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 14), woolMat);
    forelock.position.set(0, 0.30, 0.18);
    forelock.scale.set(1.25, 0.8, 1.05);
    forelock.name = "sheep-forelock";
    forelock.userData.part = "forelock";
    headG.add(forelock);
    // 작고 납작한 귀여운 귀 2개
    [-1, 1].forEach(function (s) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), faceMat);
      ear.position.set(s * 0.40, 0.12, 0.0);
      ear.scale.set(1.45, 0.42, 0.72);
      ear.rotation.z = -s * 0.5;
      headG.add(ear);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 8), pinkMat);
      inner.position.set(s * 0.42, 0.105, 0.035);
      inner.scale.set(1.15, 0.28, 0.55);
      inner.rotation.z = -s * 0.5;
      headG.add(inner);
    });
    // 분홍 볼터치
    [-1, 1].forEach(function (s) {
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), pinkMat);
      ch.position.set(s * 0.255, -0.075, 0.31);
      ch.scale.set(1.25, 0.62, 0.3);
      headG.add(ch);
    });
    // 말랑 주둥이 + 코
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.165, 18, 12), muzzleMat);
    muzzle.position.set(0, -0.10, 0.345);
    muzzle.scale.set(1.05, 0.72, 0.55);
    headG.add(muzzle);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), pinkMat);
    nose.position.set(0, -0.065, 0.43);
    nose.scale.set(1.3, 0.8, 0.55);
    headG.add(nose);

    // ---- 표정: 크고 반짝이는 까만 눈 ----
    const faceId = FACES.some(function (f) { return f.id === cfg.face; }) ? cfg.face : "smile";
    const eyeGeo = new THREE.SphereGeometry(0.075, 16, 12);
    const eL = new THREE.Mesh(eyeGeo, darkMat); eL.position.set(-0.165, 0.035, 0.372);
    const eR = new THREE.Mesh(eyeGeo, darkMat); eR.position.set(0.165, 0.035, 0.372);
    if (faceId === "wink") { eR.scale.set(1.2, 0.22, 0.8); }
    else if (faceId === "sleepy") { eL.scale.set(1.2, 0.38, 0.8); eR.scale.set(1.2, 0.38, 0.8); }
    else if (faceId === "wow") { eL.scale.set(1.22, 1.22, 1); eR.scale.set(1.22, 1.22, 1); }
    headG.add(eL, eR);
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    [-1, 1].forEach(function (s) {
      if ((faceId === "wink" && s === 1) || faceId === "sleepy") return;
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), shineMat);
      shine.position.set(s * 0.165 + 0.024, 0.035 + 0.028, 0.428);
      headG.add(shine);
      const shine2 = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), shineMat);
      shine2.position.set(s * 0.165 - 0.022, 0.035 - 0.024, 0.436);
      headG.add(shine2);
    });
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0x3a2c2c, roughness: 0.8 });
    if (faceId === "smile" || faceId === "wink") {
      const smile = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 6, 14, Math.PI), mouthMat);
      smile.position.set(0, -0.14, 0.40); smile.rotation.z = Math.PI;
      headG.add(smile);
    } else if (faceId === "wow") {
      const om = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mouthMat);
      om.position.set(0, -0.15, 0.395); om.scale.set(1, 1.25, 0.5);
      headG.add(om);
    } else {
      const flat = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.016, 0.02), mouthMat);
      flat.position.set(0, -0.15, 0.405);
      headG.add(flat);
    }

    // ---- 안경 (매끈한 비율에 맞게 핏 정리: 눈 위치 ±0.165, 0.035, z 0.37) ----
    const gId = GLASSES.some(function (g) { return g.id === cfg.glasses; }) ? cfg.glasses : "none";
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.35, metalness: 0.35 });
    if (gId === "round") {
      [-1, 1].forEach(function (s) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.02, 8, 20), frameMat);
        ring.position.set(s * 0.165, 0.035, 0.415);
        headG.add(ring);
        const temple = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.34), frameMat);
        temple.position.set(s * 0.32, 0.06, 0.24);
        headG.add(temple);
      });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.02), frameMat);
      bridge.position.set(0, 0.04, 0.415); headG.add(bridge);
    } else if (gId === "brow") {
      const lensMat = new THREE.MeshStandardMaterial({ color: 0x4a3428, transparent: true, opacity: 0.45, roughness: 0.3 });
      [-1, 1].forEach(function (s) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.165, 0.028), lensMat);
        lens.position.set(s * 0.165, 0.035, 0.425); headG.add(lens);
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.04, 0.045), frameMat);
        top.position.set(s * 0.165, 0.125, 0.42); headG.add(top);
        const outer = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.04), frameMat);
        outer.position.set(s * 0.29, 0.035, 0.41); headG.add(outer);
      });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.04), frameMat);
      bridge.position.set(0, 0.07, 0.42); headG.add(bridge);
    } else if (gId === "sun") {
      [-1, 1].forEach(function (s) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.035), darkMat);
        lens.position.set(s * 0.165, 0.035, 0.425); headG.add(lens);
      });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.04), darkMat);
      bar.position.set(0, 0.115, 0.42); headG.add(bar);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.04), darkMat);
      bridge.position.set(0, 0.06, 0.42); headG.add(bridge);
    } else if (gId === "heart") {
      const heartMat = new THREE.MeshStandardMaterial({ color: 0xff4d6d, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 });
      [-1, 1].forEach(function (s) {
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), heartMat);
        lens.position.set(s * 0.165, 0.03, 0.40); lens.scale.set(1.0, 0.92, 0.32); headG.add(lens);
        [-0.05, 0.05].forEach(function (ox) {
          const bump = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), heartMat);
          bump.position.set(s * 0.165 + ox, 0.095, 0.40); bump.scale.set(1, 1, 0.32); headG.add(bump);
        });
      });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 0.03), heartMat);
      bridge.position.set(0, 0.08, 0.415); headG.add(bridge);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.03), new THREE.MeshStandardMaterial({ color: 0x8a1f35 }));
      bar.position.set(0, 0.15, 0.41); headG.add(bar);
    }

    // ---- 뿔 / 모자 (둥근 머리 반지름 0.42, 윗부분 y≈0.40 기준으로 핏 정리) ----
    const hh = HORN_HATS.some(function (h) { return h.id === cfg.hornHat; }) ? cfg.hornHat : "none";
    if (hh === "baby_horn") {
      const hornMat = new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.6 });
      [-1, 1].forEach(function (s) {
        const h = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 10), hornMat);
        h.position.set(s * 0.19, 0.45, 0.02); h.rotation.z = -s * 0.28;
        headG.add(h);
      });
    } else if (hh === "gold_horn") {
      [-1, 1].forEach(function (s) {
        const h = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.052, 8, 14, Math.PI * 0.9), goldMat);
        h.position.set(s * 0.34, 0.29, 0.02);
        h.rotation.y = Math.PI / 2 * s;
        h.rotation.z = 0.3 * s;
        headG.add(h);
      });
    } else if (hh === "beanie") {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.455, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), accMat);
      dome.position.set(0, 0.10, -0.01); dome.scale.set(1.02, 0.95, 0.98);
      headG.add(dome);
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 10, 24), whiteMat);
      brim.position.set(0, 0.12, -0.01); brim.rotation.x = Math.PI / 2;
      headG.add(brim);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), whiteMat);
      pom.position.set(0, 0.60, -0.01);
      headG.add(pom);
    } else if (hh === "camp_hat") {
      const hatMat = new THREE.MeshStandardMaterial({ color: 0xcaa472, roughness: 0.85 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.70, 0.74, 0.06, 24), hatMat);
      brim.position.set(0, 0.34, -0.01); headG.add(brim);
      const cr = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.43, 0.30, 18), hatMat);
      cr.position.set(0, 0.51, -0.01); headG.add(cr);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.425, 0.44, 0.075, 18), accMat);
      band.position.set(0, 0.40, -0.01); headG.add(band);
    } else if (hh === "crown") {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.34, 0.16, 18), goldMat);
      base.position.set(0, 0.42, -0.01); headG.add(base);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.17, 6), goldMat);
        spike.position.set(Math.cos(a) * 0.30, 0.58, Math.sin(a) * 0.30 - 0.01);
        headG.add(spike);
      }
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff4d6d, roughness: 0.3 }));
      gem.position.set(0, 0.42, 0.335); headG.add(gem);
    } else if (hh === "ribbon") {
      [-1, 1].forEach(function (s) {
        const loop = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.30, 6), accMat);
        loop.rotation.z = s * Math.PI / 2;
        loop.position.set(s * 0.20, 0.46, 0.0);
        headG.add(loop);
      });
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), accMat);
      knot.position.set(0, 0.46, 0.02); headG.add(knot);
    } else if (hh === "flower_hat") {
      const cols = [0xff7aa2, 0xffffff, 0xffd166, 0xb18cff, 0xff9c54, 0x7fd1f0];
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const fx = Math.cos(a) * 0.32, fz = Math.sin(a) * 0.30 - 0.02, fy = 0.34 + Math.sin(a * 2) * 0.02;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.10, 10, 8), new THREE.MeshStandardMaterial({ color: cols[k % cols.length], roughness: 0.7 }));
        petal.position.set(fx, fy, fz); petal.scale.set(1, 0.75, 1); headG.add(petal);
        const cen = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffd166 }));
        cen.position.set(fx, fy + 0.05, fz); headG.add(cen);
      }
    }

    // ---- 목 장식 (머리 아래 턱 밑 둘레에 핏 정리) ----
    const neckG = new THREE.Group();
    neckG.position.set(0, 1.03, 0.44);
    bg.add(neckG);
    const nk = NECKS.some(function (n) { return n.id === cfg.neck; }) ? cfg.neck : "none";
    if (nk === "bell") {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.05, 8, 22), new THREE.MeshStandardMaterial({ color: 0xd94b4b, roughness: 0.8 }));
      collar.rotation.x = Math.PI / 2; collar.position.set(0, 0.0, -0.02); collar.scale.set(1, 1, 0.82);
      neckG.add(collar);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), goldMat);
      bell.position.set(0, -0.15, 0.28); neckG.add(bell);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.02), darkMat);
      slit.position.set(0, -0.17, 0.37); neckG.add(slit);
    } else if (nk === "scarf_red" || nk === "scarf_mint") {
      const scMat = new THREE.MeshStandardMaterial({ color: nk === "scarf_red" ? 0xe8484f : 0x6fe0b8, roughness: 0.85 });
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.375, 0.095, 10, 24), scMat);
      wrap.rotation.x = Math.PI / 2; wrap.position.set(0, 0.0, -0.02); wrap.scale.set(1, 1, 0.85);
      neckG.add(wrap);
      const tailSc = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.36, 0.07), scMat);
      tailSc.position.set(0.19, -0.22, 0.25); tailSc.rotation.z = 0.14; tailSc.rotation.x = -0.22;
      neckG.add(tailSc);
    } else if (nk === "necktie") {
      [-1, 1].forEach(function (s) {
        const loop = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 6), accMat);
        loop.rotation.z = s * Math.PI / 2; loop.position.set(s * 0.14, -0.02, 0.29);
        neckG.add(loop);
      });
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), accMat);
      knot.position.set(0, -0.02, 0.33); neckG.add(knot);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.04), accMat);
      tie.position.set(0, -0.22, 0.27); tie.rotation.x = -0.2; neckG.add(tie);
    } else if (nk === "bandana") {
      const bMat = new THREE.MeshStandardMaterial({ color: 0xe85d5d, roughness: 0.85 });
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.33, 0.17, 16), bMat);
      wrap.position.set(0, -0.03, -0.02); wrap.rotation.x = 0.35; neckG.add(wrap);
      const flap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.26, 3), bMat);
      flap.position.set(0, -0.18, 0.31); flap.rotation.x = 2.55; neckG.add(flap);
    } else if (nk === "flower_lei") {
      const cols = [0xff7aa2, 0xffffff, 0xffd166, 0xb18cff, 0xff9c54, 0x7fd1f0, 0xff6b6b];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), new THREE.MeshStandardMaterial({ color: cols[k % cols.length], roughness: 0.7 }));
        f.position.set(Math.cos(a) * 0.37, -0.06 - Math.sin(a) * 0.08, Math.sin(a) * 0.33 - 0.02);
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
    // v6.5: 닉네임 라벨 옆에 활성 버프 아이콘 + MM:SS 남은 시간 표시
    const buffs = document.createElement("div");
    buffs.className = "buff-tag";
    anchor.appendChild(bubble); anchor.appendChild(name); anchor.appendChild(buffs);
    labelsLayer.appendChild(anchor);
    return { anchor: anchor, bubble: bubble, name: name, buffs: buffs };
  }

  let myTeam = null; // "A" | "B" | null (축구장 팀 발판)
  function ownProfileCfg() {
    const c = Object.assign({}, profile);
    if (myTeam && TEAMS[myTeam]) c.teamColor = TEAMS[myTeam].colorHex;
    return c;
  }
  let playerObj = buildCharacter(ownProfileCfg());
  playerObj.root.position.set(0, 0, 7.2);
  playerObj.root.rotation.y = Math.PI;
  scene.add(playerObj.root);
  const playerLbl = mkLabel(profile.name || "나", "me");

  function applyOwnLabelTeam() {
    if (!playerLbl || !playerLbl.name) return;
    playerLbl.name.classList.remove("nick-team-a", "nick-team-b");
    if (myTeam === "A") playerLbl.name.classList.add("nick-team-a");
    else if (myTeam === "B") playerLbl.name.classList.add("nick-team-b");
    playerLbl.name.style.background = myTeam && TEAMS[myTeam] ? TEAMS[myTeam].css : "";
    playerLbl.name.style.color = myTeam ? "#ffffff" : "";
  }
  function setMyTeam(team) {
    if (team !== null && !TEAMS[team]) return;
    if (myTeam === team) return;
    myTeam = team;
    refreshPlayerModel();
    applyOwnLabelTeam();
    updateTeamHUD();
    if (myTeam) {
      showToast(TEAMS[myTeam].chipClass === "team-a" ? "🟥 A팀 합류! 포인트 색과 닉네임이 빨간색으로 바뀌었어요" : "🟦 B팀 합류! 포인트 색과 닉네임이 파란색으로 바뀌었어요");
    } else {
      showToast("⚽ 팀에서 나왔어요");
    }
    if (typeof window.__CAMP_SYNC__ === "function") window.__CAMP_SYNC__();
  }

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
    playerObj = buildCharacter(ownProfileCfg());
    playerObj.root.position.set(px, py, pz);
    playerObj.root.rotation.y = ry;
    scene.add(playerObj.root);
    playerLbl.name.textContent = formatDisplayName(profile.name || "나", effectiveTitleId());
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
    return { d: d, m: m, lbl: mkLabel(d.name, d.zzz ? "zzz" : ""), col: col, knockT: 0, knockVx: 0, knockVz: 0, knockCd: 0, homeX: d.x, homeZ: d.z };
  });

  const spotLabels = [
    { x: chopSpot.x, y: 2.0, z: chopSpot.z, lbl: mkLabel("🪓 장작 패기", "spot") },
    { x: dockPos.x, y: 1.9, z: dockPos.z, lbl: mkLabel("🎣 연못 낚시", "spot") },
    { x: boardSpot.x, y: 2.75, z: boardSpot.z, lbl: mkLabel("📋 게시판", "spot") },
    { x: shopSpot.x, y: 3.15, z: shopSpot.z, lbl: mkLabel("🛒 소품 상점", "spot") },
    { x: 0, y: 2.75, z: PITCH_Z, lbl: mkLabel("⚽ 미니 축구", "spot") },
    { x: teamPads.A.x, y: 2.2, z: teamPads.A.z, lbl: mkLabel("🟥 A팀 발판", "spot") },
    { x: teamPads.B.x, y: 2.2, z: teamPads.B.z, lbl: mkLabel("🟦 B팀 발판", "spot") },
    { x: 0, y: 2.2, z: 0, lbl: mkLabel("🔥 불멍 앉기", "spot") },
    { x: trainCenter.x, y: 3.1, z: trainCenter.z, lbl: mkLabel("🥊 훈련장", "spot") }
  ];

  // =========================================================
  // 18. Controls & Player Actions
  // =========================================================
  let entered = false;
  let camYaw = 0, camPitch = 0.46, camDist = 17.0, previewAngle = 0, preSitCamDist = 17.0;
  let pVy = 0, grounded = true, walkPhase = 0, waveTimer = 0, fireBoost = 0;
  let jumpsUsed = 0, flipTimer = 0, squashTimer = 0;
  let isMoving = false, isSprinting = false;
  let attackCooldown = 0, attackTimer = 0;
  const ATTACK_ANIM = 0.26;
  const ATTACK_COOLDOWN = 0.36;
  const FLIP_TIME = 0.48;
  let comboCount = 0, comboTimer = 0, lastHitAt = 0;
  // v5: 히트스톱 · 카메라 쉐이크 · 불멍 · 포토존 · 공 넉백 · 골 연출
  let hitstopTimer = 0, shakeTimer = 0, shakePower = 0;
  let sitting = false, emberAcc = 0;
  let photoMode = false, photoView = "campfire", photoYaw = 0.35, photoPitch = 0.32, photoDist = 10.0, lastPhotoName = "";
  let goalPending = false, goalTimer = 0, goalBannerTimer = null;
  let ballOutTimer = 0, ballOutWarned = false;
  let ballPower = 0, ballDribbleGrace = 0, ballLastKicker = { name: "", team: null };
  let knockSelfT = 0, knockSelfVx = 0, knockSelfVz = 0, selfKnockCd = 0;

  const keys = {};
  const EMOTE_KEY_TO_INDEX = { Digit1: 0, Numpad1: 0, Digit2: 1, Numpad2: 1, Digit3: 2, Numpad3: 2, Digit4: 3, Numpad4: 3 };
  window.addEventListener("keydown", function (e) {
    if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA")) return;
    const chopModal = document.getElementById("chop-modal");
    if (chopModal && !chopModal.classList.contains("hidden")) {
      if (chopPlaying) {
        if (e.code === "ArrowLeft" || e.code === "KeyA") { e.preventDefault(); pressChop("left"); }
        else if (e.code === "ArrowRight" || e.code === "KeyD") { e.preventDefault(); pressChop("right"); }
      }
      return;
    }
    // v7.0: 미니게임 허브 스테이지가 열려 있으면 키 입력을 arcade.js가 전담
    if (window.Arcade && typeof window.Arcade.isStageOpen === "function" && window.Arcade.isStageOpen() && typeof window.Arcade.handleKeyDown === "function") {
      window.Arcade.handleKeyDown(e);
      return;
    }
    if (photoMode) return;
    // v6.0: 숫자키 1~4 → 간편 이모티콘 리액션 (😂 🔥 👏 💤)
    const emoteIdx = EMOTE_KEY_TO_INDEX[e.code];
    if (emoteIdx !== undefined && entered && !e.repeat) {
      e.preventDefault();
      sendEmote(emoteIdx);
      return;
    }
    keys[e.code] = true;
    if (e.code === "Space" && entered) { e.preventDefault(); doJump(); }
    // v8.7: E 키 — 활성 황금 보물상자 근처면 개봉, 그 외에는 기존 공격
    if ((e.code === "KeyE" || e.code === "KeyJ") && entered) {
      e.preventDefault();
      if (e.code === "KeyE" && chestState.active && !chestState.claimed && entered && Math.hypot(playerObj.root.position.x - chestState.x, playerObj.root.position.z - chestState.z) < CHEST_INTERACT_RADIUS) {
        claimTreasureChest("keyE");
      } else doAttack();
    }
    // v8.6: F 키 스마트 통합 상호작용 (근접 시설 우선 · 없으면 모닥불 불넣기)
    if (e.code === "KeyF" && entered) pressSmartInteract();
  });
  window.addEventListener("keyup", function (e) {
    keys[e.code] = false;
    if (window.Arcade && typeof window.Arcade.handleKeyUp === "function") { try { window.Arcade.handleKeyUp(e); } catch (err) {} }
  });

  // Pinch zoom + drag orbit via active pointers Map
  const pointers = new Map();
  let lastPinchDist = null;
  // v7.1: 짧은 탭(드래그 아님)과 카메라 회전 드래그를 구분해 3D 미니게임 허브 부스 클릭 열기
  let tapCandidate = null;
  renderer.domElement.addEventListener("pointerdown", function (e) {
    if (!entered) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      tapCandidate = null; // 두 손가락 핀치는 탭 아님
    } else if (pointers.size === 1) {
      tapCandidate = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    } else {
      tapCandidate = null;
    }
  });
  renderer.domElement.addEventListener("pointermove", function (e) {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tapCandidate && tapCandidate.id === e.pointerId && !tapCandidate.moved) {
      if (Math.hypot(e.clientX - tapCandidate.x, e.clientY - tapCandidate.y) > 7) tapCandidate.moved = true;
    }
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist !== null) {
        const diff = lastPinchDist - dist;
        camDist = clamp(camDist + diff * 0.06, CAM_MIN, CAM_MAX);
      }
      lastPinchDist = dist;
    } else if (pointers.size === 1) {
      if (photoMode) {
        if (photoView === "free") {
          photoYaw -= dx * 0.007;
          photoPitch = Math.max(0.06, Math.min(1.2, photoPitch + dy * 0.005));
        }
      } else {
        if (freeKick.active) {
          // v8.4: 프리킥 조준 — 화면 드래그로 과녁 좌우·상하 이동
          if (typeof setFreeKickAim === "function") setFreeKickAim(freeKick.aimZ + dx * 0.011, freeKick.aimY - dy * 0.007);
        } else {
          camYaw -= dx * 0.007;
          camPitch = Math.max(0.18, Math.min(1.22, camPitch + dy * 0.005));
        }
      }
    }
  });
  function dropPtr(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = null;
  }
  renderer.domElement.addEventListener("pointerup", function (e) {
    const tap = tapCandidate;
    if (tap && tap.id === e.pointerId) tapCandidate = null;
    const wasTap = !!tap && tap.id === e.pointerId && !tap.moved && pointers.size === 1;
    dropPtr(e);
    if (wasTap) {
      // v8.7: ✨ 황금 보물상자 직접 탭 → 즉시 개봉 (근접 시) · 그 다음 기존 부스 탭 판정
      if (tryClaimChestFromPointer(e.clientX, e.clientY)) return;
      // v8.3: 미니게임 허브 · 🍀 럭키 캠프 통합 부스 순으로 탭 대상 판정 (짧은 탭만 · 드래그/핀치 제외)
      if (tryOpenArcadeHubFromPointer(e.clientX, e.clientY)) return;
      tryOpenLuckyCampBoothFromPointer(e.clientX, e.clientY);
    }
  });
  renderer.domElement.addEventListener("pointercancel", function (e) {
    if (tapCandidate && tapCandidate.id === e.pointerId) tapCandidate = null;
    dropPtr(e);
  });
  renderer.domElement.addEventListener("wheel", function (e) {
    if (photoMode) {
      if (photoView === "free") photoDist = clamp(photoDist + e.deltaY * 0.012, 4, 24);
      return;
    }
    camDist = clamp(camDist + e.deltaY * 0.012, CAM_MIN, CAM_MAX);
  }, { passive: true });
  // v6.0: 메뉴의 줌 버튼 제거 — 핀치/마우스 휠로만 조절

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
    if (!entered || photoMode) return;
    if (freeKick.active) return; // v8.4: 프리킥 중에는 점프 잠금 (조준·슈팅에 집중)
    if (sitting) standUp();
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
    grantXP(8);
    fireBoost = 1.6;
    saveAll();
    updateHUD();
    showToast("장작을 넣었어요! 불이 더 커졌어요 🔥 (+8 XP)");
  }
  function setSpeech(t, kind, skipHistory) {
    const msg = String(t || "").trim().slice(0, 36);
    if (!msg) return;
    chatText = msg;
    chatKind = (kind === "boast") ? "boast" : "me";
    chatTs = Date.now();
    playerLbl.bubble.textContent = chatText;
    playerLbl.bubble.style.display = "block";
    if (chatKind !== "boast") {
      // v8.6: 마지막 대화 배너·저장은 유저가 직접 쓴 채팅 전용 — 자동 자랑(boast)은 [📢 알림] 탭으로만
      pushLastChat("me", myChatName(), chatText, true);
      saveJSON("camp_v4_lastchat", { text: chatText });
    }
    if (!skipHistory) addChatMessage({ kind: chatKind, name: myChatName(), text: chatText, ts: chatTs });
  }
  function updateComboHud() {
    // v8.2: 상단 HUD의 콤보 표시 제거 — 활성 버프 아이콘 / 📖 도감 수로 교체
    updateHudBuff();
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
    // v7.4: 사용자 요청으로 훈련장 보상 너프 (타격 이펙트·데미지 숫자·폭죽·콤보 기록은 그대로 유지)
    //   타격당 코인: 3타마다 +1코인 · 타격당 XP: 1XP (10콤보 이상부터 2XP)
    const coins = comboCount % 3 === 0 ? 1 : 0;
    const xp = comboCount >= 10 ? 2 : 1;
    progress.coins += coins;
    grantXP(xp);
    progress.trainingHits = (progress.trainingHits || 0) + 1;
    if (comboCount > (progress.comboBest || 0)) progress.comboBest = comboCount;
    if (comboCount === 5 || comboCount === 10 || comboCount === 20 || comboCount === 35) {
      const bonus = comboCount === 5 ? 2 : comboCount === 10 ? 5 : comboCount === 20 ? 12 : 20;
      progress.coins += bonus;
      grantXP(bonus);
      spawnFirework(t.x, cy + 0.6, t.z);
      showToast("🔥 " + comboCount + "콤보 달성! 보너스 🪙 +" + bonus);
    }
    saveAll();
    updateHUD();
    updateComboHud();
  }
  function doAttack() {
    if (!entered || photoMode || attackCooldown > 0) return;
    // v8.4: 🎯 프리킥 챌린지 중 E / 공격·슛 버튼 = 슈팅
    if (freeKick.active) { shootFreeKick(); return; }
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
    // ---- v5 공놀이: E 키(공격) = 파워 킥 / 공중에서 E = 발리슛·헤딩 ----
    const bdx = ball.position.x - pxp, bdz = ball.position.z - pzp;
    const bd = Math.hypot(bdx, bdz);
    const airborne = !grounded;
    const reach = airborne ? 3.2 : 2.9;
    if (bd < reach) {
      const dot = bd > 0.001 ? (bdx * fx + bdz * fz) / bd : 1;
      if (dot > -0.15 || bd < 1.5) {
        const nbx = bd > 0.001 ? bdx / bd : fx;
        const nbz = bd > 0.001 ? bdz / bd : fz;
        let dx = fx * 0.88 + nbx * 0.12, dz = fz * 0.88 + nbz * 0.12;
        const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        if (airborne) {
          const isHeader = ball.position.y > 1.35;
          const fmulV = feverBallMul(); // v6.0: 거대 축구공 이벤트 중 파워 대폭 상승
          const spd = (isHeader ? 24 : 28) * fmulV * buffMul("kick"); // v6.5: ⚡ 파워킥 +20% 버프
          ballState.vx = dx * spd; ballState.vz = dz * spd;
          ballState.vy = (isHeader ? 1.4 : 5.4) * (fmulV > 1 ? 1.35 : 1);
          hitstopTimer = 0.05;
          shakeTimer = 0.30; shakePower = 0.55;
          spawnRing(ball.position.x, ball.position.y, ball.position.z, 0x60a5fa, 0.35, 2.8, 0.45, 0.09);
          spawnRing(ball.position.x, ball.position.y, ball.position.z, 0xffffff, 0.2, 1.6, 0.32, 0.06);
          spawnBurst(ball.position.x, ball.position.y, ball.position.z, [0xffffff, 0x93c5fd, 0xffe066], 14, 0.1);
          spawnPopup(ball.position.x, ball.position.y + 1.1, ball.position.z, isHeader ? "헤딩!" : "발리슛!", "gold");
          showToast(isHeader ? "🐑 헤딩슛!!" : "🐑 발리슛!!");
          sfx("kick"); // v6.5: 묵직한 퍽!
          ballPower = 1.0; ballDribbleGrace = 0.28;
          ballLastKicker = { name: profile.name || "캠퍼", team: myTeam };
        } else {
          const fmulG = feverBallMul(); // v6.0: 거대 축구공 이벤트 중 킥 파워 대폭 상승
          const kickMul = buffMul("kick"); // v6.5: ⚡ 파워킥 +20% 버프
          ballState.vx = dx * 20 * fmulG * kickMul; ballState.vz = dz * 20 * fmulG * kickMul;
          ballState.vy = 4.5 * (fmulG > 1 ? 1.35 : 1);
          hitstopTimer = 0.05;
          shakeTimer = 0.26; shakePower = 0.45;
          spawnBurst(ball.position.x - dx * 0.2, 0.18, ball.position.z - dz * 0.2, [0xd9c9a8, 0xefe6d0, 0xffffff], 12, 0.12);
          spawnRing(ball.position.x, 0.1, ball.position.z, 0xffffff, 0.3, 1.7, 0.30, 0.07);
          spawnPopup(ball.position.x, ball.position.y + 1.0, ball.position.z, "파워 킥!", "combo");
          showToast("⚽ 파워 킥! 슈웃~");
          sfx("kick"); // v6.5: 묵직한 퍽!
          ballPower = 0.9; ballDribbleGrace = 0.28;
          ballLastKicker = { name: profile.name || "캠퍼", team: myTeam };
        }
        ball.position.x += dx * 0.25; ball.position.z += dz * 0.25;
      }
    }
  }

  document.getElementById("jump-btn").addEventListener("pointerdown", function (e) { e.preventDefault(); doJump(); });
  document.getElementById("attack-btn").addEventListener("pointerdown", function (e) { e.preventDefault(); doAttack(); });
  document.getElementById("log-btn").addEventListener("click", doAddLog);
  document.getElementById("wave-btn").addEventListener("click", function () {
    waveTimer = 1.5;
    const g = ["안녕! 🐑👋", "장작 패기 한 판? 🪓", "오늘 희귀 어종 나왔어! 🎣", "불멍 앉을 사람~ 🔥", "내 텐트 구경 와~", "축구 골 넣을 사람! ⚽"];
    setSpeech(g[Math.floor(Math.random() * g.length)]);
  });
  chatForm.addEventListener("submit", function (e) {
    e.preventDefault();
    sendChatMessage();
  });
  // =========================================================
  // 17-B. v5.2: 한국시간(KST, Asia/Seoul) 자동 낮·노을·밤 배경
  //   07~16시 낮 / 17~18시·05~06시 노을 / 19~04시 밤 · 1분마다 재확인
  //   수동 순환: 자동(KST) → 낮 → 노을 → 밤 → 자동(KST)
  // =========================================================
  const TIME_MODE_ORDER = ["auto", "day", "sunset", "night"];
  const TIME_MODE_ICON = { auto: "🕒", day: "☀️", sunset: "🌅", night: "🌙" };
  const TIME_PERIOD_NAME = { day: "낮", sunset: "노을", night: "밤" };
  let timeMode = "auto";
  let kstOverrideMs = null;
  let kstCheckAcc = 0;
  function currentKstDate() { return kstOverrideMs !== null ? new Date(kstOverrideMs) : new Date(); }
  function getKstHour(date) {
    const d = date || currentKstDate();
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", hour: "numeric", hour12: false }).formatToParts(d);
      for (let i = 0; i < parts.length; i++) {
        if (parts[i].type === "hour") {
          const h = parseInt(parts[i].value, 10);
          if (isFinite(h)) return h % 24;
        }
      }
    } catch (e) {}
    // 폴백: 기기 시간대와 무관하게 UTC+9 계산
    const shifted = new Date(d.getTime() + 9 * 3600 * 1000);
    return shifted.getUTCHours();
  }
  function kstPeriodFromHour(h) {
    if (h >= 7 && h <= 16) return "day";
    if ((h >= 17 && h <= 18) || (h >= 5 && h <= 6)) return "sunset";
    return "night";
  }
  function timeIndexForPeriod(period) {
    for (let i = 0; i < TIMES.length; i++) if (TIMES[i].id === period) return i;
    return 0;
  }
  function applyTimeVisual(period) {
    timeIdx = timeIndexForPeriod(period);
    applySceneLighting();
    updateFishTimeBadge();
  }
  function currentTimeState() {
    const hour = getKstHour();
    const autoPeriod = kstPeriodFromHour(hour);
    const period = timeMode === "auto" ? autoPeriod : timeMode;
    return { mode: timeMode, hour: hour, autoPeriod: autoPeriod, period: period, idx: timeIndexForPeriod(period) };
  }
  function refreshTimeButtonUI() {
    const st = currentTimeState();
    const iconEl = document.getElementById("time-btn-icon");
    const labelEl = document.getElementById("time-btn-label");
    if (iconEl) iconEl.textContent = TIME_MODE_ICON[st.mode] || "🕒";
    if (labelEl) {
      const pName = TIME_PERIOD_NAME[st.period] || "낮";
      if (st.mode === "auto") labelEl.textContent = "자동 · " + st.hour + "시 " + pName;
      else labelEl.textContent = pName + " (" + st.hour + "시)";
    }
  }
  function applyTimeMode() {
    const st = currentTimeState();
    applyTimeVisual(st.period);
    refreshTimeButtonUI();
    return st;
  }
  function setTimeMode(mode) {
    if (TIME_MODE_ORDER.indexOf(mode) < 0) return;
    timeMode = mode;
    return applyTimeMode();
  }
  function cycleTimeMode() {
    const i = TIME_MODE_ORDER.indexOf(timeMode);
    return setTimeMode(TIME_MODE_ORDER[(i + 1) % TIME_MODE_ORDER.length]);
  }
  function tickKstAuto(force) {
    if (timeMode !== "auto") return;
    const st = currentTimeState();
    if (force || st.idx !== timeIdx) applyTimeMode();
    else refreshTimeButtonUI();
  }
  document.getElementById("time-btn").addEventListener("click", function () { cycleTimeMode(); });

  // =========================================================
  // 17-C. v6.0: 깜짝 이벤트(피버 타임) · 손전등 · 이모티콘 리액션
  //   10분 주기 · 1분(정전은 30초) 랜덤 이벤트 · 결정론적 시드 + broadcast 동기화
  // =========================================================
  const FEVER_PERIOD_MS = 10 * 60 * 1000;
  const FEVER_ORDER = ["goldfish", "giantball", "blackout"];
  const FEVER_TYPES = {
    goldfish: { id: "goldfish", icon: "✨", name: "황금 잉어 출몰!", shortName: "황금 잉어", desc: "전설/희귀 낚시 확률 5배!", durationMs: 60000 },
    giantball: { id: "giantball", icon: "⚽", name: "거대 축구공 등장!", shortName: "거대 축구공", desc: "축구공 2배 · 킥 파워 대폭 상승!", durationMs: 60000 },
    blackout: { id: "blackout", icon: "🔦", name: "캠핑장 정전!", shortName: "캠핑장 정전", desc: "어두운 조명 · 모닥불과 손전등으로 버텨요!", durationMs: 30000 }
  };
  let fever = { type: null, bucket: -1, startsAt: 0, endsAt: 0, manual: false, auto: false, scheduled: false };
  let feverClockOverride = null;
  let lastAutoBucket = -1;
  let blackoutMix = 0;
  let feverSparkAcc = 0;
  let flashlightOn = 0;

  const flashlight = new THREE.PointLight(0xfff2c4, 0, 11, 1.6);
  flashlight.position.set(0, 1.2, 0);
  flashlight.name = "blackout-flashlight";
  scene.add(flashlight);

  // 연못 황금빛 반짝 파티클 링 (황금 잉어 출몰 이벤트 중에만 표시)
  const goldPondGroup = new THREE.Group();
  goldPondGroup.position.set(pondSpot.x, 0.12, pondSpot.z);
  const goldPondRingMat = new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
  const goldPondRing = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.09, 8, 48), goldPondRingMat);
  goldPondRing.rotation.x = Math.PI / 2;
  goldPondRing.name = "gold-pond-ring";
  goldPondGroup.add(goldPondRing);
  const goldPondRing2 = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.045, 6, 40), new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
  goldPondRing2.rotation.x = Math.PI / 2; goldPondRing2.position.y = 0.05;
  goldPondRing2.name = "gold-pond-ring2";
  goldPondGroup.add(goldPondRing2);
  goldPondGroup.visible = false;
  goldPondGroup.name = "gold-pond-fx";
  scene.add(goldPondGroup);

  function feverNowMs() { return feverClockOverride !== null ? feverClockOverride : Date.now(); }
  function feverBucketOf(ms) { return Math.floor(ms / FEVER_PERIOD_MS); }
  function feverTypeForBucket(bucket) {
    // 결정론적 32-bit 해시 → 모든 기기가 같은 10분 버킷에서 같은 이벤트를 봄
    const b = Math.floor(Number(bucket) || 0);
    let h = Math.imul((b | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    return FEVER_ORDER[h % FEVER_ORDER.length];
  }
  function feverRemainingMs() { return fever.type ? Math.max(0, fever.endsAt - feverNowMs()) : 0; }
  function feverBallMul() { return fever.type === "giantball" ? 1.6 : 1; }
  function updateFeverBanner() {
    const el = document.getElementById("fever-banner");
    if (!el) return;
    const show = !!(fever.type && entered && !photoMode);
    if (!show) { el.classList.add("hidden"); return; }
    const def = FEVER_TYPES[fever.type];
    el.className = "fever-banner fever-" + fever.type;
    el.setAttribute("data-fever", fever.type);
    const ic = document.getElementById("fever-banner-icon");
    const nm = document.getElementById("fever-banner-name");
    const ds = document.getElementById("fever-banner-desc");
    const tm = document.getElementById("fever-banner-time");
    const fill = document.getElementById("fever-bar-fill");
    const rem = feverRemainingMs();
    const pct = Math.max(0, Math.min(100, rem / def.durationMs * 100));
    if (ic) ic.textContent = def.icon;
    if (nm) nm.textContent = def.name;
    if (ds) ds.textContent = def.desc;
    if (tm) tm.textContent = "남은 시간 " + Math.ceil(rem / 1000) + "초";
    if (fill) fill.style.width = pct.toFixed(1) + "%";
  }
  // =========================================================
  // 17-C-2. v8.7: 전역 이벤트 조율기 (단일 globalEvent 게이트 · 메인 피버 12~15분 / 황금 보물상자 4~6분 별도 쿨타임)
  //   - 메인 피버타임(황금 잉어 · 거대 축구공 · 캠핑장 정전): 전역 쿨타임 720~900초(12~15분) 랜덤 간격
  //   - 황금 보물상자: 별도 쿨타임 240~360초(4~6분) 랜덤 간격 · 첫 접속 후 초기 대기 120~180초
  //   - 상호 배제: 한 번에 최대 1개의 메인 이벤트만 활성화 (globalEvent.active: null | "fever" | "chest")
  //       · 메인 피버 활성 중 보물상자 도래 → 피버 종료 후 +15초(10~20초 여유)로 연기
  //       · 보물상자 활성 중 메인 피버 도래 → 상자 종료 후 +15초로 연기
  //   - 사용자가 직접 쓰는 🔥 특제 장작(XP 2배)도 메인 이벤트로 간주해 자연 이벤트는 끝난 뒤 +15초로 연기
  //   - 종료 30/20/10/3/2/1초 전 임계값은 firedWarnings 세트로 각각 정확히 1회만 발화
  // =========================================================
  const GLOBAL_EVENT_COOLDOWN_MIN_MS = 12 * 60 * 1000; // 720초
  const GLOBAL_EVENT_COOLDOWN_MAX_MS = 15 * 60 * 1000; // 900초
  const GLOBAL_EVENT_AUTO_KINDS = ["goldfish", "giantball", "blackout"];
  const CHEST_COOLDOWN_MIN_MS = 4 * 60 * 1000;   // 240초 (황금 보물상자 별도 쿨타임)
  const CHEST_COOLDOWN_MAX_MS = 6 * 60 * 1000;   // 360초
  const CHEST_INITIAL_DELAY_MIN_MS = 120 * 1000; // 첫 접속 후 초기 대기 120~180초
  const CHEST_INITIAL_DELAY_MAX_MS = 180 * 1000;
  const GLOBAL_EVENT_GAP_AFTER_MS = 15 * 1000;    // 상호 배제 시 종료 후 여유 15초 (10~20초)
  const GLOBAL_EVENT_WARN_MS = [30000, 20000, 10000, 3000, 2000, 1000];
  let globalEvent = {
    active: null, nextAt: 0, lastAt: 0, lastKind: null, seq: 0, armed: false,
    chestNextAt: 0, chestArmed: false, lastChestAt: 0, chestSeq: 0, lastChestSpot: -1
  };
  let globalEventRand = null;        // 테스트용 난수 오버라이드 (0~1)
  let globalEventKindOverride = null; // 테스트용 다음 이벤트 종류 강제
  let firedWarnings = new Set();
  let warnEventKey = "";
  function gearNowMs() { return feverNowMs(); }
  function randUnit() {
    const r = (typeof globalEventRand === "function") ? globalEventRand() : Math.random();
    return Math.max(0, Math.min(0.999999, Number(r) || 0));
  }
  function globalEventInterval() {
    return GLOBAL_EVENT_COOLDOWN_MIN_MS + Math.floor(randUnit() * (GLOBAL_EVENT_COOLDOWN_MAX_MS - GLOBAL_EVENT_COOLDOWN_MIN_MS + 1));
  }
  function chestInterval() {
    return CHEST_COOLDOWN_MIN_MS + Math.floor(randUnit() * (CHEST_COOLDOWN_MAX_MS - CHEST_COOLDOWN_MIN_MS + 1));
  }
  function chestInitialDelay() {
    return CHEST_INITIAL_DELAY_MIN_MS + Math.floor(randUnit() * (CHEST_INITIAL_DELAY_MAX_MS - CHEST_INITIAL_DELAY_MIN_MS + 1));
  }
  function armGlobalEventScheduler(nowMs) {
    const now = (typeof nowMs === "number") ? nowMs : gearNowMs();
    globalEvent.nextAt = now + globalEventInterval();
    globalEvent.armed = true;
    return globalEvent.nextAt;
  }
  function armChestScheduler(nowMs) {
    const now = (typeof nowMs === "number") ? nowMs : gearNowMs();
    globalEvent.chestNextAt = now + chestInitialDelay();
    globalEvent.chestArmed = true;
    return globalEvent.chestNextAt;
  }
  function globalEventPickKind() {
    if (globalEventKindOverride) {
      const k = globalEventKindOverride;
      globalEventKindOverride = null;
      if (GLOBAL_EVENT_AUTO_KINDS.indexOf(k) >= 0) return k;
    }
    const rr = randUnit();
    let idx = Math.floor(rr * GLOBAL_EVENT_AUTO_KINDS.length) % GLOBAL_EVENT_AUTO_KINDS.length;
    // 같은 종류가 연속 두 번 나오지 않게 (마지막과 같으면 다음 종류로)
    if (GLOBAL_EVENT_AUTO_KINDS[idx] === globalEvent.lastKind) idx = (idx + 1) % GLOBAL_EVENT_AUTO_KINDS.length;
    return GLOBAL_EVENT_AUTO_KINDS[idx];
  }
  function globalEventNowInfo() {
    if (fever.type && FEVER_TYPES[fever.type]) {
      const def = FEVER_TYPES[fever.type];
      return { key: "fever:" + fever.type + ":" + fever.startsAt, kind: fever.type, icon: def.icon, name: def.name, short: def.shortName || String(def.name).replace(/!$/, ""), endsAt: fever.endsAt };
    }
    if (chestState.active && !chestState.claimed && chestState.endsAt > 0) {
      return { key: "chest:" + chestState.id, kind: "chest", icon: "✨", name: "황금 보물상자", short: "황금 보물상자", endsAt: chestState.endsAt };
    }
    return null;
  }
  function tickGlobalWarnings(nowMs) {
    const info = globalEventNowInfo();
    if (!info) {
      if (warnEventKey) { warnEventKey = ""; firedWarnings = new Set(); }
      return null;
    }
    if (warnEventKey !== info.key) { warnEventKey = info.key; firedWarnings = new Set(); }
    const rem = info.endsAt - nowMs;
    if (rem <= 0) return null;
    // 아직 발화하지 않은 임계값 중 가장 급한(가장 작은) 임계값 1개만 발화 → 임계값당 정확히 1회
    let pick = null;
    for (let i = GLOBAL_EVENT_WARN_MS.length - 1; i >= 0; i--) {
      const t = GLOBAL_EVENT_WARN_MS[i];
      if (rem <= t && !firedWarnings.has(t)) { pick = t; break; }
    }
    if (pick === null) return null;
    firedWarnings.add(pick);
    const sec = Math.round(pick / 1000);
    const baseName = info.short || String(info.name).replace(/!$/, "");
    const isFinal = pick <= 3000;
    const title = info.icon + " " + baseName + " 종료 " + sec + "초 전!";
    showEventToast(title, isFinal ? ("곧 끝나요! " + sec) : "잠시 후 종료돼요", { kind: isFinal ? "countdown" : "warn", duration: isFinal ? 1700 : 3200 });
    sfx("countdown");
    return { threshold: pick, title: title, eventKey: info.key };
  }
  function tickGlobalEvents() {
    const now = gearNowMs();
    if (!entered) return null;
    if (!globalEvent.armed) armGlobalEventScheduler(now);
    if (!globalEvent.chestArmed) armChestScheduler(now);
    if (globalEvent.active) { tickGlobalWarnings(now); return null; }
    const feverDue = now >= globalEvent.nextAt;
    const chestDue = now >= globalEvent.chestNextAt;
    if (!feverDue && !chestDue) return null;
    // 사용자가 직접 쓴 🔥 특제 장작(XP 2배)이 진행 중이면 자연 이벤트는 양보 → 끝난 뒤 +15초로 연기 안내
    if (isXp2xActive()) {
      const waitTo = Math.max(now + GLOBAL_EVENT_GAP_AFTER_MS, xp2xUntil + GLOBAL_EVENT_GAP_AFTER_MS);
      if (feverDue) globalEvent.nextAt = waitTo;
      if (chestDue) globalEvent.chestNextAt = waitTo;
      showEventToast("⏳ 깜짝 이벤트 대기 중", "특제 장작 XP 2배가 끝나면 시작됩니다!", { kind: "info", duration: 3500 });
      return null;
    }
    // 상호 배제 우선순위: 도래 시각이 이른 쪽 먼저 (동시면 메인 피버 우선)
    const doFever = feverDue && (!chestDue || globalEvent.nextAt <= globalEvent.chestNextAt);
    if (doFever) {
      const kind = globalEventPickKind();
      globalEvent.seq += 1;
      globalEvent.lastAt = now;
      globalEvent.lastKind = kind;
      globalEvent.nextAt = now + globalEventInterval();
      const ok = startGlobalEvent(kind, { broadcast: true, announce: true });
      tickGlobalWarnings(now);
      return ok ? kind : null;
    }
    // 황금 보물상자 출몰 — 별도 4~6분 쿨타임 (다음 상자는 이번 상자 출몰 시각 + 4~6분)
    globalEvent.chestSeq += 1;
    globalEvent.lastChestAt = now;
    globalEvent.chestNextAt = now + chestInterval();
    let spotIndex = (globalEvent.lastChestSpot >= 0) ? ((globalEvent.lastChestSpot + 1 + Math.floor(randUnit() * (CHEST_SPOTS.length - 1))) % CHEST_SPOTS.length) : -1;
    globalEvent.lastChestSpot = spotIndex;
    const c = spawnTreasureChest({ broadcast: true, spotIndex: spotIndex });
    tickGlobalWarnings(now);
    return c ? "chest" : null;
  }
  function startGlobalEvent(kind, opts) {
    opts = opts || {};
    if (globalEvent.active) return false;
    if (kind === "chest") {
      const c = spawnTreasureChest({ broadcast: opts.broadcast !== false, silent: opts.silent === true, spotIndex: opts.spotIndex });
      return !!c;
    }
    if (!FEVER_TYPES[kind]) return false;
    const now = gearNowMs();
    const def = FEVER_TYPES[kind];
    return startFever(kind, {
      manual: false, broadcast: opts.broadcast !== false, announce: opts.announce !== false,
      bucket: feverBucketOf(now), startsAt: now, endsAt: now + def.durationMs, auto: true, scheduled: true
    });
  }

  function startFever(type, opts) {
    if (!FEVER_TYPES[type]) return false;
    opts = opts || {};
    const nowMs = feverNowMs();
    const def = FEVER_TYPES[type];
    const prevType = fever.type;
    fever = {
      type: type,
      bucket: (typeof opts.bucket === "number") ? opts.bucket : feverBucketOf(nowMs),
      startsAt: (typeof opts.startsAt === "number") ? opts.startsAt : nowMs,
      endsAt: (typeof opts.endsAt === "number") ? opts.endsAt : (nowMs + def.durationMs),
      manual: !!opts.manual,
      auto: !!opts.auto,
      scheduled: !!opts.scheduled
    };
    globalEvent.active = "fever";
    warnEventKey = ""; firedWarnings = new Set();
    if (type === "giantball") ball.scale.setScalar(2.0);
    else ball.scale.setScalar(1.0);
    goldPondGroup.visible = (type === "goldfish");
    const durSec = Math.max(1, Math.round((fever.endsAt - fever.startsAt) / 1000));
    if (opts.announce !== false && (entered || opts.manual) && (prevType !== type || opts.manual)) {
      // v8.7: 모달/중앙 토스트 대신 화면 구석 얇은 비방해 토스트로만 3~5초 노출
      showEventToast(def.icon + " 깜짝 이벤트: " + def.name, def.desc + " (" + durSec + "초)", { kind: type, duration: 4500 });
      addChatMessage({ kind: "system", name: "시스템", text: def.icon + " [깜짝 이벤트] " + def.name + " — " + def.desc, ts: Date.now() });
    }
    updateFeverBanner();
    if (opts.broadcast !== false && typeof window.__CAMP_SEND_FEVER__ === "function") {
      try {
        window.__CAMP_SEND_FEVER__({ type: type, bucket: fever.bucket, startsAt: fever.startsAt, endsAt: fever.endsAt, manual: fever.manual });
      } catch (e) {}
    }
    return true;
  }
  function triggerFever(type, opts) {
    let t = type;
    if (!t || !FEVER_TYPES[t]) t = FEVER_ORDER[Math.floor(Math.random() * FEVER_ORDER.length)];
    const merged = Object.assign({ manual: true, broadcast: true }, opts || {});
    const nowMs = feverNowMs();
    const def = FEVER_TYPES[t];
    if (merged.bucket === undefined) merged.bucket = feverBucketOf(nowMs);
    if (merged.startsAt === undefined) merged.startsAt = nowMs;
    if (merged.endsAt === undefined) merged.endsAt = nowMs + def.durationMs;
    return startFever(t, merged);
  }
  function endFever() {
    if (!fever.type) return false;
    fever = { type: null, bucket: fever.bucket, startsAt: 0, endsAt: 0, manual: false, auto: false, scheduled: false };
    if (globalEvent.active === "fever") globalEvent.active = null;
    // 상호 배제: 메인 피버가 끝났을 때 보물상자가 이미 도래해 있으면 10~20초 여유(15초) 뒤로 살짝 미룸
    if (globalEvent.chestArmed && globalEvent.chestNextAt && globalEvent.chestNextAt <= feverNowMs()) {
      globalEvent.chestNextAt = feverNowMs() + GLOBAL_EVENT_GAP_AFTER_MS;
    }
    warnEventKey = ""; firedWarnings = new Set();
    ball.scale.setScalar(1.0);
    goldPondGroup.visible = false;
    updateFeverBanner();
    return true;
  }
  function applyRemoteFever(p) {
    if (!p || typeof p !== "object" || !FEVER_TYPES[p.type]) return false;
    const def = FEVER_TYPES[p.type];
    const nowMs = feverNowMs();
    const endsAt = (typeof p.endsAt === "number" && isFinite(p.endsAt)) ? p.endsAt : (nowMs + def.durationMs);
    if (endsAt <= nowMs) return false;
    if (fever.type === p.type && Math.abs(fever.endsAt - endsAt) < 120) return false;
    const startsAt = (typeof p.startsAt === "number") ? p.startsAt : nowMs;
    if (fever.type && startsAt < fever.startsAt && !p.manual) return false;
    startFever(p.type, { bucket: p.bucket, startsAt: startsAt, endsAt: endsAt, manual: !!p.manual, broadcast: false, announce: true });
    return true;
  }
  function tickFever(dt) {
    const nowMs = feverNowMs();
    if (fever.type && nowMs >= fever.endsAt) endFever();
    // blackoutMix 부드러운 전환 (정전 종료 시 원래 KST 조명으로 매끄럽게 복구)
    const targetMix = (fever.type === "blackout") ? 1 : 0;
    if (blackoutMix !== targetMix) {
      const step = dt * 3.2;
      if (blackoutMix < targetMix) blackoutMix = Math.min(targetMix, blackoutMix + step);
      else blackoutMix = Math.max(targetMix, blackoutMix - step);
      applySceneLighting();
    }
    // 손전등 (캐릭터 앞 작은 포인트 라이트)
    flashlightOn = blackoutMix;
    if (flashlightOn > 0) {
      const p = playerObj.root.position, ry = playerObj.root.rotation.y;
      flashlight.position.set(p.x + Math.sin(ry) * 0.9, p.y + 1.15, p.z + Math.cos(ry) * 0.9);
      flashlight.intensity = 2.8 * flashlightOn;
    } else {
      flashlight.intensity = 0;
    }
    // 황금 잉어 출몰: 연못 주변 황금빛 반짝 파티클
    if (fever.type === "goldfish") {
      goldPondRing.rotation.z += dt * 1.2;
      goldPondRing2.rotation.z -= dt * 1.6;
      goldPondRingMat.opacity = 0.6 + 0.3 * Math.sin(performance.now() * 0.006);
      feverSparkAcc += dt;
      if (feverSparkAcc >= 0.09) {
        feverSparkAcc = 0;
        const a = Math.random() * Math.PI * 2;
        const rr = Math.random() * 2.7;
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xffd54a : 0xfff2a8 }));
        sp.position.set(pondSpot.x + Math.cos(a) * rr, 0.3 + Math.random() * 0.7, pondSpot.z + Math.sin(a) * rr);
        sp.name = "gold-sparkle";
        scene.add(sp);
        particles.push({ mesh: sp, vx: (Math.random() - 0.5) * 0.5, vy: 1.0 + Math.random() * 0.9, vz: (Math.random() - 0.5) * 0.5, gravity: -0.5, life: 0.85, max: 0.85, spin: 5 });
      }
    }
    if (fever.type === "giantball" && ball.scale.x !== 2) ball.scale.setScalar(2.0);
    if (fever.type !== "giantball" && ball.scale.x !== 1) ball.scale.setScalar(1.0);
    updateFeverBanner();
    // v8.7: 전역 이벤트 조율기 (쿨타임 12~15분 · 단일 게이트 · 종료 카운트다운 경고)
    tickGlobalEvents();
  }

  // =========================================================
  // 17-C-3. v8.7: ✨ 황금 보물상자 게릴라 이벤트 (시크릿 랜덤 보상 · 선착순 1명)
  //   - CHEST_SPOTS: 기존 콜라이더·텐트 마당·시설 트리거·방방이·월드 반경과 겹침 0 인 검증된 좌표 풀 12곳
  //   - 근접 3.6m 안에서 컨텍스트 버튼 / E 키 / F 스마트 통합 / 상자 직접 탭 → 즉시 개봉
  //   - timestamp+playerId 토큰 선착순 락 · broadcast(chest) 로 spawn/claim/expire 동기화
  //   - 결과는 [📢 알림] 탭(system) 전용 로그 + 개봉 모달/토스트 · 게시판에는 절대 올리지 않음
  // =========================================================
  const CHEST_INTERACT_RADIUS = 3.6;  // 상자 근처 상호작용 반경 (3.0~4.0m 범위)
  const CHEST_RADIUS = 0.55;          // 시각/겹침 검증용 상자 반경
  const CHEST_DURATION_MS = 150000;   // 150초 (120~180초 범위) 지나면 자연 소멸
  const CHEST_OPEN_SHOW_MS = 4000;    // 개봉 후 열린 상자 연출 유지 시간
  const CHEST_SPOTS = [
    { id: "pond_ne", x: 26.6, z: -3.4, area: "연못 북동쪽", hint: "연못 북동쪽 기슭에서 빛이 납니다" },
    { id: "pond_north", x: 25.4, z: 6.6, area: "연못 북쪽", hint: "연못 북쪽 기슭에서 반짝입니다" },
    { id: "pond_south", x: 26.4, z: 8.8, area: "연못 남쪽", hint: "연못 남쪽 풀숲에서 빛이 납니다" },
    { id: "pitch_corner", x: 9.6, z: 24.6, area: "축구장 구석", hint: "축구장 구석에서 반짝입니다" },
    { id: "center_tent_back", x: 0, z: -26.4, area: "중앙 텐트 뒤편", hint: "중앙 텐트 뒤편 숲에서 기운이 느껴집니다" },
    { id: "west_tent_back", x: -25.2, z: -10.4, area: "서쪽 텐트 뒤편", hint: "서쪽 텐트 뒤편 숲에서 반짝입니다" },
    { id: "east_tent_back", x: 24.5, z: -10.5, area: "동쪽 텐트 뒤편", hint: "동쪽 텐트 뒤편 숲 근처에 기운이 느껴집니다" },
    { id: "sw_lawn", x: -18.5, z: 16.5, area: "남서쪽 잔디", hint: "남서쪽 잔디 언덕에서 빛이 납니다" },
    { id: "east_pitch", x: 15.5, z: 20.5, area: "축구장 동쪽", hint: "축구장 동쪽 울타리 밖 잔디에 빛이 납니다" },
    { id: "se_bush", x: 14.8, z: 24.4, area: "축구장 남동쪽", hint: "축구장 남동쪽 풀숲에서 반짝입니다" },
    { id: "nw_forest", x: -9.0, z: -24.5, area: "북서쪽 숲", hint: "북서쪽 텐트 뒤 숲에서 기운이 느껴집니다" },
    { id: "ne_forest", x: 9.5, z: -24.5, area: "북동쪽 숲", hint: "북동쪽 텐트 뒤 숲에서 빛이 납니다" }
  ];
  // 시크릿 랜덤 보상 테이블 (확률 합 100 · 개봉 전까지 비공개)
  //   일반/소박 50% · 고급/행운 30% · 대박(희귀) 10% · 위트/꽝 10%
  const TREASURE_TABLE = [
    { id: "coins_small", tier: "common", weight: 30, coinsMin: 50, coinsMax: 100, label: "+50~100코인" },
    { id: "worm3", tier: "common", weight: 10, bait: { worm: 3 }, label: "지렁이 미끼 3개" },
    { id: "shrimp3", tier: "common", weight: 10, bait: { shrimp: 3 }, label: "새우 미끼 3개" },
    { id: "coins_mid", tier: "uncommon", weight: 12, coinsMin: 150, coinsMax: 250, label: "+150~250코인" },
    { id: "golden_bait", tier: "uncommon", weight: 9, bait: { golden: 1 }, label: "황금 떡밥 1개" },
    { id: "superwood", tier: "uncommon", weight: 9, item: { superwood: 1 }, label: "특제 장작 1개" },
    { id: "coins_jackpot", tier: "jackpot", weight: 5, coins: 400, label: "+400코인" },
    { id: "hunter", tier: "jackpot", weight: 5, xp: 150, hunterMs: HUNTER_BUFF_MS, label: "XP +150 + [보물 사냥꾼] 한정 효과 (10분)" },
    { id: "dud", tier: "dud", weight: 10, coins: 15, label: "빈 상자였지만 먼지가 묻었다... 위로금 +15코인" }
  ];
  const TREASURE_TIER_NAMES = { common: "일반", uncommon: "고급", jackpot: "대박", dud: "꽝(?)" };
  let chestRand = null; // 테스트용 난수 오버라이드
  let chestSpotOverride = null; // 테스트용 좌표 인덱스 강제
  let chestState = {
    active: false, id: "", spotIndex: -1, x: 0, z: 0, hint: "", area: "",
    spawnedAt: 0, endsAt: 0, claimed: false, claimedBy: null, claimedByMe: false,
    claimToken: null, claimedAt: 0, claimedReward: null, claimedResultText: "",
    hideAt: 0, startedBy: "", openT: 0, preClaimSnapshot: null, sparkAcc: 0, spawnCount: 0
  };
  const chestGroup = new THREE.Group();
  chestGroup.name = "golden-treasure-chest";
  chestGroup.visible = false;
  chestGroup.userData.chestClick = true;
  scene.add(chestGroup);
  let chestLid = null;
  let chestAura = null, chestAura2 = null, chestGlow = null, chestLight = null;
  let chestSparkAcc = 0;
  (function buildGoldenChest() {
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.32, metalness: 0.72, emissive: 0x6b4a00, emissiveIntensity: 0.35 });
    const goldDarkMat = new THREE.MeshStandardMaterial({ color: 0xd99a1e, roughness: 0.4, metalness: 0.68, emissive: 0x4a3200, emissiveIntensity: 0.25 });
    const woodGoldMat = new THREE.MeshStandardMaterial({ color: 0xb9781d, roughness: 0.55, metalness: 0.35 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.56, 0.72), goldMat);
    base.position.y = 0.34; base.castShadow = true; base.name = "chest-body";
    chestGroup.add(base);
    const trimMat = goldDarkMat;
    [-0.5, 0.5].forEach(function (zx) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.76), trimMat);
      band.position.set(zx, 0.34, 0); band.name = "chest-band"; chestGroup.add(band);
    });
    const lid = new THREE.Group();
    lid.position.set(0, 0.62, -0.36); // 뒷면 경첩 축
    lid.name = "chest-lid";
    const lidTop = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 12, 1, false, 0, Math.PI), goldMat);
    lidTop.rotation.z = Math.PI / 2; lidTop.rotation.y = Math.PI / 2; lidTop.position.set(0, 0.0, 0.36); lidTop.scale.set(1, 1, 1);
    lidTop.name = "chest-lid-top";
    lid.add(lidTop);
    const lidCap = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.1, 0.72), woodGoldMat);
    lidCap.position.set(0, 0.02, 0.36); lidCap.name = "chest-lid-cap"; lid.add(lidCap);
    [-0.5, 0.5].forEach(function (zx) {
      const lb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.78), trimMat);
      lb.position.set(zx, 0.04, 0.36); lb.name = "chest-lid-band"; lid.add(lb);
    });
    chestGroup.add(lid);
    chestLid = lid;
    // 자물쇠 (몸체 앞면 중앙 · 금색 잠금판 + 열쇠 구멍)
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.1), new THREE.MeshStandardMaterial({ color: 0xfff0a6, roughness: 0.25, metalness: 0.85, emissive: 0x8a6a00, emissiveIntensity: 0.45 }));
    lock.position.set(0, 0.5, 0.4); lock.name = "chest-lock"; chestGroup.add(lock);
    const keyhole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10), new THREE.MeshBasicMaterial({ color: 0x3a2300 }));
    keyhole.rotation.x = Math.PI / 2; keyhole.position.set(0, 0.5, 0.455); keyhole.name = "chest-keyhole"; chestGroup.add(keyhole);
    // 모서리 장식 4개
    [[-0.49, 0.12, -0.33], [0.49, 0.12, -0.33], [-0.49, 0.12, 0.33], [0.49, 0.12, 0.33]].forEach(function (p) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), trimMat);
      foot.position.set(p[0], p[1], p[2]); foot.name = "chest-foot"; chestGroup.add(foot);
    });
    // 회전 광채(오라) 링 2겹 + 바닥 글로우 + 골드 포인트 라이트
    const auraMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
    chestAura = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.05, 6, 32), auraMat);
    chestAura.rotation.x = Math.PI / 2; chestAura.position.y = 0.1; chestAura.name = "chest-aura"; chestGroup.add(chestAura);
    const auraMat2 = new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    chestAura2 = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.035, 6, 26), auraMat2);
    chestAura2.rotation.x = Math.PI / 2; chestAura2.rotation.z = 0.4; chestAura2.position.y = 0.85; chestAura2.name = "chest-aura2"; chestGroup.add(chestAura2);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    chestGlow = new THREE.Mesh(new THREE.CircleGeometry(1.5, 28), glowMat);
    chestGlow.rotation.x = -Math.PI / 2; chestGlow.position.y = 0.04; chestGlow.name = "chest-glow"; chestGroup.add(chestGlow);
    chestLight = new THREE.PointLight(0xffd166, 1.4, 6.5, 1.6);
    chestLight.position.set(0, 1.2, 0); chestLight.name = "chest-light"; chestGroup.add(chestLight);
    chestGroup.traverse(function (o) { if (o.isMesh) o.userData.chestClick = true; });
  })();
  function chestTokenOf(claimedAt, pid) {
    const t = Math.max(0, Math.round(Number(claimedAt) || 0));
    return String(t).padStart(15, "0") + "|" + String(pid || "");
  }
  function chestSpotIndexFromSeed(r) {
    const rr = Math.max(0, Math.min(0.999999, Number(r) || 0));
    return Math.floor(rr * CHEST_SPOTS.length) % CHEST_SPOTS.length;
  }
  function rollTreasureReward(rndFn) {
    const r = (typeof rndFn === "function") ? rndFn : (typeof chestRand === "function" ? chestRand : Math.random);
    const roll = Math.max(0, Math.min(0.999999, Number(r()) || 0)) * 100;
    let acc = 0, entry = TREASURE_TABLE[TREASURE_TABLE.length - 1];
    for (let i = 0; i < TREASURE_TABLE.length; i++) {
      acc += TREASURE_TABLE[i].weight;
      if (roll < acc) { entry = TREASURE_TABLE[i]; break; }
    }
    const out = Object.assign({}, entry, { tierName: TREASURE_TIER_NAMES[entry.tier] || entry.tier, rollPct: Math.round(roll * 100) / 100 });
    if (entry.coinsMin !== undefined) {
      const r2 = Math.max(0, Math.min(0.999999, Number(r()) || 0));
      out.coins = Math.floor(entry.coinsMin + r2 * (entry.coinsMax - entry.coinsMin + 1));
      if (out.coins > entry.coinsMax) out.coins = entry.coinsMax;
    }
    return out;
  }
  function snapshotChestRewardState() {
    return {
      coins: progress.coins, xp: progress.xp,
      worm: progress.bait.worm || 0, shrimp: progress.bait.shrimp || 0, golden: progress.bait.golden || 0,
      superwood: progress.items.superwood || 0, hunterBuff: progress.buffs.hunter || 0
    };
  }
  function applyTreasureReward(reward) {
    const out = { coinsDelta: 0, xpDelta: 0, text: "", rewardId: reward.id, tier: reward.tier };
    if (reward.id === "coins_small" || reward.id === "coins_mid" || reward.id === "coins_jackpot") {
      const c = Math.max(0, Math.floor(Number(reward.coins) || 0));
      progress.coins += c; out.coinsDelta = c;
      out.text = "🪙 +" + c + "코인!";
    } else if (reward.id === "worm3") {
      progress.bait.worm = (progress.bait.worm || 0) + 3; out.text = "🪱 지렁이 미끼 3개 획득!";
    } else if (reward.id === "shrimp3") {
      progress.bait.shrimp = (progress.bait.shrimp || 0) + 3; out.text = "🦐 새우 미끼 3개 획득!";
    } else if (reward.id === "golden_bait") {
      progress.bait.golden = (progress.bait.golden || 0) + 1; out.text = "🟡 황금 떡밥 1개 획득!";
    } else if (reward.id === "superwood") {
      progress.items.superwood = (progress.items.superwood || 0) + 1; out.text = "🔥 특제 장작 1개 획득!";
    } else if (reward.id === "hunter") {
      progress.buffs.hunter = buffNow() + HUNTER_BUFF_MS;
      const before = progress.xp; grantXP(150); out.xpDelta = progress.xp - before;
      out.text = "⭐ XP +" + out.xpDelta + " · [보물 사냥꾼] 10분 버프 (이동 속도 +10% + 한정 칭호)!";
    } else {
      progress.coins += 15; out.coinsDelta = 15;
      out.text = "🕸️ 빈 상자였지만 먼지가 묻었다... 위로금 +15코인";
    }
    return out;
  }
  function showTreasureResultModal(reward, applied) {
    const modal = document.getElementById("treasure-result-modal");
    if (!modal) return;
    const tierEl = document.getElementById("treasure-result-tier");
    const titleEl = document.getElementById("treasure-result-title");
    const descEl = document.getElementById("treasure-result-desc");
    if (tierEl) { tierEl.className = "treasure-tier " + (reward.tier || "common"); tierEl.textContent = "✨ " + (reward.tierName || "") + " · " + (reward.label || ""); }
    if (titleEl) titleEl.textContent = reward.id === "dud" ? "🕸️ 황금 보물상자 개봉... 꽝(?)" : reward.tier === "jackpot" ? "💎 대박! 황금 보물상자 개봉!!" : "✨ 황금 보물상자 개봉!";
    if (descEl) descEl.textContent = applied.text;
    modal.classList.remove("hidden");
  }
  function openChestFx() {
    chestState.openT = 0.0001;
    if (chestLid) chestLid.rotation.x = 0;
    const x = chestState.x, z = chestState.z;
    spawnBurst(x, 0.9, z, [0xffe066, 0xffd54a, 0xfff2a8, 0xffffff], 22, 0.12);
    spawnRing(x, 0.1, z, 0xffd54a, 0.5, 3.2, 0.7, 0.1);
    spawnFirework(x, 2.2, z);
    sfx("fanfare");
  }
  function spawnTreasureChest(opts) {
    opts = opts || {};
    const nowMs = feverNowMs();
    let idx = (typeof opts.spotIndex === "number") ? opts.spotIndex : ((typeof chestSpotOverride === "number") ? chestSpotOverride : -1);
    if (idx < 0 || idx >= CHEST_SPOTS.length) {
      const r = (typeof chestRand === "function") ? chestRand() : Math.random();
      idx = chestSpotIndexFromSeed(r);
      if (idx === chestState.spotIndex) idx = (idx + 1) % CHEST_SPOTS.length;
    }
    const spot = CHEST_SPOTS[idx];
    const duration = Math.max(120000, Math.min(180000, Number(opts.durationMs) || CHEST_DURATION_MS));
    const spawnedAt = (typeof opts.spawnedAt === "number") ? opts.spawnedAt : nowMs;
    const endsAt = (typeof opts.endsAt === "number") ? opts.endsAt : (spawnedAt + duration);
    if (endsAt <= nowMs) return null;
    const id = opts.id || ("chest_" + Math.round(spawnedAt) + "_" + idx);
    chestState = {
      active: true, id: id, spotIndex: idx, x: spot.x, z: spot.z, hint: spot.hint, area: spot.area,
      spawnedAt: spawnedAt, endsAt: endsAt, claimed: false, claimedBy: null, claimedByMe: false,
      claimToken: null, claimedAt: 0, claimedReward: null, claimedResultText: "", hideAt: 0,
      startedBy: opts.by || "", openT: 0, preClaimSnapshot: null, sparkAcc: 0, spawnCount: (chestState.spawnCount || 0) + 1
    };
    globalEvent.active = "chest";
    warnEventKey = ""; firedWarnings = new Set();
    chestGroup.visible = true;
    chestGroup.position.set(spot.x, 0, spot.z);
    chestGroup.rotation.y = Math.atan2(-spot.x, -spot.z); // 상자 앞면이 모닥불/중앙을 향함
    if (chestLid) chestLid.rotation.x = 0;
    if (chestAura) chestAura.material.opacity = 0.7;
    if (chestGlow) chestGlow.material.opacity = 0.2;
    if (chestLight) chestLight.intensity = 1.4;
    if (opts.silent !== true) {
      const chatText = "✨ 캠핑장 어딘가에 황금 보물상자가 나타났습니다! (선착순 1명) · " + spot.hint;
      showEventToast("✨ 황금 보물상자가 나타났습니다!", spot.hint + " (선착순 1명)", { kind: "chest", duration: 5000 });
      addChatMessage({ kind: "system", name: "시스템", text: chatText, ts: Date.now() });
      sfx("fanfare");
    }
    if (opts.broadcast === true && typeof window.__CAMP_SEND_CHEST__ === "function") {
      try {
        window.__CAMP_SEND_CHEST__({ action: "spawn", id: id, spotIndex: idx, x: spot.x, z: spot.z, hint: spot.hint, area: spot.area, spawnedAt: spawnedAt, endsAt: endsAt, by: profile.name || "캠퍼" });
      } catch (e) {}
    }
    return chestState;
  }
  function expireTreasureChest(opts) {
    opts = opts || {};
    if (!chestState.active || chestState.claimed) return false;
    chestState.active = false;
    chestGroup.visible = false;
    if (globalEvent.active === "chest") globalEvent.active = null;
    // 상호 배제: 상자가 끝났을 때 메인 피버가 이미 도래해 있으면 15초 여유 뒤로 살짝 미룸
    if (globalEvent.armed && globalEvent.nextAt && globalEvent.nextAt <= feverNowMs()) {
      globalEvent.nextAt = feverNowMs() + GLOBAL_EVENT_GAP_AFTER_MS;
    }
    if (warnEventKey.indexOf("chest:") === 0) { warnEventKey = ""; firedWarnings = new Set(); } // v8.7: 상자 경고 추적만 초기화 (메인 피버 진행 중 경고 중복 발화 방지)
    if (opts.silent !== true) {
      const text = "⌛ 아무도 열지 않아 황금 보물상자가 사라졌습니다.";
      addChatMessage({ kind: "system", name: "시스템", text: text, ts: Date.now() });
      showEventToast("⌛ 황금 보물상자 소멸", "아무도 열지 않아 사라졌어요", { kind: "info", duration: 3500 });
    }
    if (opts.broadcast === true && typeof window.__CAMP_SEND_CHEST__ === "function") {
      try { window.__CAMP_SEND_CHEST__({ action: "expire", id: chestState.id }); } catch (e) {}
    }
    return true;
  }
  function hideClaimedChest() {
    if (!chestState.active) return false;
    chestState.active = false;
    chestGroup.visible = false;
    if (globalEvent.active === "chest") globalEvent.active = null;
    if (globalEvent.armed && globalEvent.nextAt && globalEvent.nextAt <= feverNowMs()) {
      globalEvent.nextAt = feverNowMs() + GLOBAL_EVENT_GAP_AFTER_MS;
    }
    if (warnEventKey.indexOf("chest:") === 0) { warnEventKey = ""; firedWarnings = new Set(); } // v8.7: 상자 경고 추적만 초기화 (피버 경고 중복 발화 방지)
    return true;
  }
  function rollbackLocalChestClaim() {
    const s = chestState.preClaimSnapshot;
    if (!s) return false;
    progress.coins = s.coins; progress.xp = s.xp;
    progress.bait.worm = s.worm; progress.bait.shrimp = s.shrimp; progress.bait.golden = s.golden;
    progress.items.superwood = s.superwood; progress.buffs.hunter = s.hunterBuff;
    chestState.preClaimSnapshot = null;
    chestState.claimedByMe = false;
    chestState.claimedReward = null;
    saveAll(); updateHUD(); refreshOwnLabelText();
    const modal = document.getElementById("treasure-result-modal");
    if (modal) modal.classList.add("hidden");
    return true;
  }
  function claimTreasureChest(source, opts) {
    opts = opts || {};
    if (!chestState.active) return { ok: false, reason: "inactive" };
    if (chestState.claimed) {
      showToast("⌛ 이미 누군가 열어버린 상자예요!");
      return { ok: false, reason: "already", claimedBy: chestState.claimedBy };
    }
    const nowMs = (typeof opts.nowMs === "number") ? opts.nowMs : feverNowMs();
    if (chestState.endsAt && nowMs >= chestState.endsAt) { expireTreasureChest(); return { ok: false, reason: "expired" }; }
    if (!opts.force) {
      const p = playerObj.root.position;
      const d = Math.hypot(p.x - chestState.x, p.z - chestState.z);
      if (d > CHEST_INTERACT_RADIUS) {
        showToast("✨ 보물상자에 더 가까이 가서 열어 보세요! (약 " + CHEST_INTERACT_RADIUS.toFixed(1) + "m)");
        return { ok: false, reason: "too_far", dist: Math.round(d * 100) / 100 };
      }
    }
    const myPid = window.__CAMP_PID__ || "local";
    const myName = profile.name || "캠퍼";
    // 선착순 락 — 로컬 상태 즉시 닫음 (중복 개봉 방지)
    chestState.claimed = true;
    chestState.claimedBy = { pid: myPid, name: myName, at: nowMs };
    chestState.claimedByMe = true;
    chestState.claimedAt = nowMs;
    chestState.claimToken = chestTokenOf(nowMs, myPid);
    chestState.hideAt = nowMs + CHEST_OPEN_SHOW_MS;
    // 시크릿 랜덤 보상 롤 & 적용
    const reward = rollTreasureReward(opts.rnd);
    chestState.preClaimSnapshot = snapshotChestRewardState();
    const applied = applyTreasureReward(reward);
    chestState.claimedReward = { id: reward.id, tier: reward.tier, tierName: reward.tierName, label: reward.label, text: applied.text };
    chestState.claimedResultText = applied.text;
    openChestFx();
    // [📢 알림] 탭 전용 로그 (게시판 X)
    addChatMessage({ kind: "system", name: "시스템", text: "✨ " + myName + "님이 황금 보물상자를 열었습니다! → " + applied.text, ts: Date.now() });
    showTreasureResultModal(reward, applied);
    showEventToast("🎁 보물 획득! " + myName, applied.text, { kind: reward.tier === "dud" ? "dud" : "chest", duration: 4500 });
    if (opts.broadcast !== false && typeof window.__CAMP_SEND_CHEST__ === "function") {
      try {
        window.__CAMP_SEND_CHEST__({ action: "claim", id: chestState.id, pid: myPid, name: myName, claimedAt: nowMs, token: chestState.claimToken, resultText: applied.text, tier: reward.tier, rewardId: reward.id });
      } catch (e) {}
    }
    saveAll(); updateHUD();
    refreshOwnLabelText();
    return { ok: true, reward: reward, applied: applied, text: applied.text, token: chestState.claimToken, source: source || "api" };
  }
  function applyRemoteChest(p) {
    if (!p || typeof p !== "object") return false;
    if (p.action === "spawn") {
      if (chestState.active && chestState.id === p.id) return false;
      const idx = (typeof p.spotIndex === "number" && CHEST_SPOTS[p.spotIndex]) ? p.spotIndex : -1;
      if (idx < 0) return false;
      const c = spawnTreasureChest({ id: p.id, spotIndex: idx, spawnedAt: p.spawnedAt, endsAt: p.endsAt, broadcast: false, by: p.by });
      return !!c;
    }
    if (p.action === "expire") {
      if (!chestState.active) return false;
      if (p.id && chestState.id && p.id !== chestState.id) return false;
      return expireTreasureChest({ silent: false, broadcast: false });
    }
    if (p.action === "claim") {
      if (!chestState.active) return false;
      if (p.id && chestState.id && p.id !== chestState.id) return false;
      const rAt = (typeof p.claimedAt === "number") ? p.claimedAt : feverNowMs();
      const rToken = String(p.token || chestTokenOf(rAt, p.pid || ""));
      const rName = String(p.name || "친구").slice(0, 10);
      const rText = String(p.resultText || "").slice(0, 80);
      const logText = "✨ " + rName + "님이 황금 보물상자를 열었습니다! → " + rText;
      if (!chestState.claimed) {
        chestState.claimed = true;
        chestState.claimedBy = { pid: p.pid || "", name: rName, at: rAt };
        chestState.claimedByMe = false;
        chestState.claimToken = rToken;
        chestState.claimedAt = rAt;
        chestState.claimedResultText = rText;
        chestState.hideAt = feverNowMs() + CHEST_OPEN_SHOW_MS;
        openChestFx();
        addChatMessage({ kind: "system", name: "시스템", text: logText, ts: Date.now() });
        showEventToast("🎁 " + rName + "님이 보물상자를 열었어요!", rText, { kind: "chest", duration: 4000 });
        showToast("🎁 " + rName + "님이 황금 보물상자를 먼저 열었어요!");
        return true;
      }
      // 동시 클레임 충돌: timestamp+playerId 토큰이 더 먼저인 클레임이 승리 → 로컬 클레임 롤백
      if (chestState.claimedByMe && rToken < chestState.claimToken) {
        rollbackLocalChestClaim();
        chestState.claimedBy = { pid: p.pid || "", name: rName, at: rAt };
        chestState.claimToken = rToken;
        chestState.claimedAt = rAt;
        chestState.claimedResultText = rText;
        chestState.hideAt = feverNowMs() + CHEST_OPEN_SHOW_MS;
        addChatMessage({ kind: "system", name: "시스템", text: logText + " (동시 클레임 — 먼저 도착한 클레임 우선)", ts: Date.now() });
        showToast("🎁 " + rName + "님이 먼저 열었어요! (동시 클레임)");
        saveAll(); updateHUD();
        return true;
      }
      return false;
    }
    return false;
  }
  function tickTreasureChest(dt) {
    if (!chestState.active) return;
    const nowMs = feverNowMs();
    // 시각 연출: 회전 광채/오라 · 상하 둥실 · 반짝이 파티클
    if (chestAura) chestAura.rotation.z += dt * 1.4;
    if (chestAura2) chestAura2.rotation.z -= dt * 1.9;
    if (chestLid && chestState.claimed) {
      chestState.openT = Math.min(1, chestState.openT + dt * 3.2);
      chestLid.rotation.x = -1.15 * chestState.openT; // 뚜껑 열림
    } else if (chestLid) {
      chestLid.rotation.x = 0;
      chestGroup.position.y = Math.sin(performance.now() * 0.003) * 0.06 + 0.04;
    }
    if (chestLight) chestLight.intensity = (chestState.claimed ? 2.2 : 1.2) + Math.sin(performance.now() * 0.007) * 0.35;
    if (chestGlow) chestGlow.material.opacity = (chestState.claimed ? 0.4 : 0.18) + Math.sin(performance.now() * 0.005) * 0.07;
    if (!chestState.claimed) {
      chestSparkAcc += dt;
      if (chestSparkAcc >= 0.24) {
        chestSparkAcc = 0;
        const a = Math.random() * Math.PI * 2;
        const rr = 0.5 + Math.random() * 0.75;
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xffd54a : 0xfff2a8 }));
        sp.position.set(chestState.x + Math.cos(a) * rr, 0.5 + Math.random() * 0.7, chestState.z + Math.sin(a) * rr);
        sp.name = "chest-sparkle";
        scene.add(sp);
        particles.push({ mesh: sp, vx: (Math.random() - 0.5) * 0.35, vy: 0.8 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.35, gravity: -0.4, life: 0.9, max: 0.9, spin: 4 });
      }
      if (chestState.endsAt && nowMs >= chestState.endsAt) expireTreasureChest({ broadcast: true });
      return;
    }
    // 개봉된 상자: 잠시 열린 연출 후 정리
    if (chestState.hideAt && nowMs >= chestState.hideAt) hideClaimedChest();
  }

  function applySceneLighting() {
    const t = TIMES[timeIdx] || TIMES[0];
    const m = blackoutMix;
    function lerpHex(a, b, k) {
      const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
      const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
      const r = Math.round(ar + (br - ar) * k), g = Math.round(ag + (bg - ag) * k), bl = Math.round(ab + (bb - ab) * k);
      return (r << 16) | (g << 8) | bl;
    }
    scene.background.setHex(lerpHex(t.sky, 0x05070f, m));
    scene.fog.color.setHex(lerpHex(t.fog, 0x05070f, m));
    scene.fog.far = t.fogFar * (1 - 0.35 * m);
    hemiLight.intensity = t.amb * (1 - 0.78 * m);
    hemiLight.color.setHex(t.ambColor);
    sunLight.intensity = t.sun * (1 - 0.9 * m);
    sunLight.color.setHex(t.sunColor);
    starMat.opacity = Math.max(t.star, m);
  }

  // ---- v6.0: 간편 이모티콘 리액션 (3D Sprite — 머리 위 2초 둥실) ----
  const EMOTE_DURATION_MS = 2000;
  const activeEmotes = [];
  function makeEmoteSprite(emoji) {
    const canvas = document.createElement("canvas");
    canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      ctx.font = "96px 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      try { ctx.fillText(emoji, 64, 70); } catch (e) {}
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(0.55, 0.55, 1); // 시작은 작게 → 둥실 커지며 사라짐
    sp.renderOrder = 45;
    sp.name = "emote-sprite";
    sp.userData.emoji = emoji;
    sp.userData.tex = tex;
    return sp;
  }
  function spawnEmoteSprite(emoji, getPos, ownerKey) {
    if (!emoji) return null;
    const p0 = getPos();
    if (!p0) return null;
    const sp = makeEmoteSprite(emoji);
    sp.position.set(p0.x, p0.y + 2.55, p0.z);
    scene.add(sp);
    const rec = { sprite: sp, emoji: emoji, owner: ownerKey || "me", startMs: performance.now(), durationMs: EMOTE_DURATION_MS, getPos: getPos, last: { x: p0.x, y: p0.y, z: p0.z } };
    activeEmotes.push(rec);
    return rec;
  }
  function updateEmotes(nowMs) {
    for (let i = activeEmotes.length - 1; i >= 0; i--) {
      const e = activeEmotes[i];
      const age = (nowMs - e.startMs) / e.durationMs;
      if (age >= 1) {
        scene.remove(e.sprite);
        try { if (e.sprite.material && e.sprite.material.dispose) e.sprite.material.dispose(); } catch (err) {}
        try { if (e.sprite.userData.tex && e.sprite.userData.tex.dispose) e.sprite.userData.tex.dispose(); } catch (err) {}
        activeEmotes.splice(i, 1);
        continue;
      }
      const cur = e.getPos();
      if (cur) e.last = cur;
      const ease = 1 - Math.pow(1 - age, 2);
      e.sprite.position.set(e.last.x, e.last.y + 2.55 + ease * 1.15, e.last.z);
      const sc = 0.55 + ease * 0.75;
      e.sprite.scale.set(sc, sc, 1);
      e.sprite.material.opacity = age < 0.68 ? 1 : Math.max(0, 1 - (age - 0.68) / 0.32);
    }
  }
  function sendEmote(idx) {
    if (!entered || photoMode) return false;
    const e = EMOTES[idx];
    if (!e) return false;
    spawnEmoteSprite(e.emoji, function () { const p = playerObj.root.position; return { x: p.x, y: p.y, z: p.z }; }, "me");
    if (typeof window.__CAMP_SEND_EMOTE__ === "function") {
      try { window.__CAMP_SEND_EMOTE__({ emoji: e.emoji, key: e.key, emoteId: e.id, name: profile.name || "캠퍼" }); } catch (err) {}
    }
    return true;
  }
  function spawnRemoteEmote(pid, emoji) {
    if (!emoji) return null;
    return spawnEmoteSprite(String(emoji).slice(0, 4), function () {
      if (typeof window.__CAMP_REMOTE_POS__ === "function") {
        try { return window.__CAMP_REMOTE_POS__(pid); } catch (err) { return null; }
      }
      return null;
    }, "p:" + pid);
  }
  function applyRemoteEmote(p) {
    if (!p || typeof p !== "object" || !p.emoji) return false;
    return !!spawnRemoteEmote(p.id || "friend", p.emoji);
  }
  for (let ei = 0; ei < 4; ei++) {
    (function (idx) {
      const eb = document.getElementById("emote-btn-" + idx);
      if (eb) eb.addEventListener("click", function () { sendEmote(idx); });
    })(ei);
  }
  document.getElementById("enter-btn").addEventListener("click", function () {
    const nm = nickInput.value.trim().slice(0, 10);
    if (!nm) {
      showToast("닉네임을 입력해 주세요! (처음 정한 닉네임을 계속 사용해요)");
      return;
    }
    profile.name = nm;
    checkDailyStreak();
    saveAll();
    refreshPlayerModel();
    updateHUD();
    updateOwnChatName();
    checkDexMilestones(true);
    checkTitles(true);
    if (chatText) pushLastChat("me", myChatName(), chatText, true);
    entered = true;
    entryOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    showToast(profile.name + "님 환영해요! 연속 " + progress.streak + "일 출석 ✨");
    flushSettleNotices(); // v8.2: 입장 시 대기 중이던 정산 결과 알림 팝업 표시
    // v8.7: 접속 시 주간 명예의 전당 롤오버 확인 + 지난주 보상 대기 시 안내 팝업
    try { ensureArcadeWeeklyRollover(); } catch (e) {}
    try {
      if (typeof syncPeriodTitleUI === "function") syncPeriodTitleUI();
      if (typeof updateSitRewardUI === "function") updateSitRewardUI();
      maybeShowWeeklyRewardNotice(false);
    } catch (e) {}
  });
  function openEntryScreen() {
    closeChat();
    closeMenu();
    if (freeKick.active) endFreeKick("exit"); // v8.4: 프리킥 진행 중 입장 화면으로 나가면 정리(보상 정산 · 결과 모달 생략)
    entered = false;
    renderCustomizerUI();
    hud.classList.add("hidden");
    entryOverlay.classList.remove("hidden");
  }
  document.getElementById("profile-btn").addEventListener("click", openEntryScreen);
  const menuHomeBtn = document.getElementById("menu-home-btn");
  if (menuHomeBtn) menuHomeBtn.addEventListener("click", openEntryScreen);

  // =========================================================
  // 18-B. v5: 불멍 앉기 · 가벼운 내기(주사위/사다리/초성 퀴즈) · 포토존 · 팀 스코어보드 · GOAL! 배너
  // =========================================================
  function firePanelEl() { return document.getElementById("fire-panel"); }

  // =========================================================
  // 18-B-1. v8.7: 🔥 불멍 체류 누적 보상 (방치형 리워드)
  //   - 1분(60초)마다 +5 XP · 5분(300초)마다 +15코인
  //   - 일일 한도: 최대 150코인 / 60분 분량(XP 300) — KST 자정 초기화 · profile.__v4.sitReward 저장
  //   - 일어나면 진행 중인 1분/5분 경과 초기화(일일 누적은 유지) · 한도 도달 시 "오늘의 불멍 보상을 모두 받았어요!"
  //   - 배경 탭 dt 폭주 방어: 한 틱에 최대 SIT_TICK_MAX_MS(1초)만 인정
  // =========================================================
  const SIT_REWARD_XP_PER_MIN = 5;
  const SIT_REWARD_COIN_PER_5MIN = 15;
  const SIT_DAILY_COIN_CAP = 150;
  const SIT_DAILY_XP_CAP = 300;
  const SIT_DAILY_MINUTE_CAP = 60;
  const SIT_MINUTE_MS = 60 * 1000;
  const SIT_COIN_MS = 5 * 60 * 1000;
  const SIT_TICK_MAX_MS = 1000; // 백그라운드 탭 과도한 틱 점프 방어 (1틱 최대 1초 인정)
  let sitClockOverride = null;
  function sitNowMs() { return sitClockOverride !== null ? sitClockOverride : performance.now(); }
  let sitSessionMs = 0;       // 현재 앉아 있는 세션 경과(일어나면 초기화)
  let sitNextXpAt = SIT_MINUTE_MS;
  let sitNextCoinAt = SIT_COIN_MS;
  let sitLastTickAt = 0;
  let sitExhaustedShown = false;

  function ensureSitRewardDay() {
    const today = getKstDateKey();
    if (!progress.sitReward || typeof progress.sitReward !== "object") progress.sitReward = { date: today, coins: 0, xp: 0, minutes: 0 };
    if (progress.sitReward.date !== today) progress.sitReward = { date: today, coins: 0, xp: 0, minutes: 0 };
    return progress.sitReward;
  }
  function isSitRewardExhausted(sr) {
    const r = sr || ensureSitRewardDay();
    return (r.minutes >= SIT_DAILY_MINUTE_CAP) || (r.xp >= SIT_DAILY_XP_CAP && r.coins >= SIT_DAILY_COIN_CAP);
  }
  function resetSitSession() {
    sitSessionMs = 0;
    sitNextXpAt = SIT_MINUTE_MS;
    sitNextCoinAt = SIT_COIN_MS;
    sitLastTickAt = sitNowMs();
    sitExhaustedShown = false;
  }
  // 다음 보상까지 남은 시간 텍스트 (예: "00:42 후 +5XP · 03:42 후 +15코인")
  function sitRewardNextText(nowPerfMs) {
    const sr = ensureSitRewardDay();
    if (isSitRewardExhausted(sr)) return "오늘의 불멍 보상을 모두 받았어요!";
    const parts = [];
    const xpLeft = sr.minutes >= SIT_DAILY_MINUTE_CAP ? 0 : Math.max(0, sitNextXpAt - sitSessionMs);
    const coinLeft = sr.coins >= SIT_DAILY_COIN_CAP ? 0 : Math.max(0, sitNextCoinAt - sitSessionMs);
    if (xpLeft > 0) parts.push(fmtMMSS(xpLeft) + " 후 +" + SIT_REWARD_XP_PER_MIN + "XP");
    if (coinLeft > 0) parts.push(fmtMMSS(coinLeft) + " 후 +" + SIT_REWARD_COIN_PER_5MIN + "코인");
    if (parts.length === 0) return "오늘의 불멍 보상을 모두 받았어요!";
    return parts.join(" · ");
  }
  function updateSitRewardUI() {
    const el = document.getElementById("fire-reward-next");
    if (!el) return;
    if (!sitting) { el.textContent = ""; el.classList.remove("done"); return; }
    const sr = ensureSitRewardDay();
    const done = isSitRewardExhausted(sr);
    el.textContent = done ? "오늘의 불멍 보상을 모두 받았어요!" : ("🔥 " + sitRewardNextText());
    el.classList.toggle("done", done);
  }
  function tickSitRewards() {
    if (!sitting) return;
    const now = sitNowMs();
    let delta = now - sitLastTickAt;
    sitLastTickAt = now;
    if (!(delta > 0)) return;
    // 배경 탭 폭주 방어: 한 틱 인정 상한
    if (delta > SIT_TICK_MAX_MS) delta = SIT_TICK_MAX_MS;
    const beforeDate = progress.sitReward && progress.sitReward.date;
    const sr = ensureSitRewardDay();
    if (beforeDate && beforeDate !== sr.date) resetSitSession(); // KST 자정 경과 → 오늘 세션 새로 시작
    sitSessionMs += delta;
    let changed = false;
    let gotXp = 0, gotCoins = 0;
    // 1분마다 +5 XP (하루 60분 = 300 XP 캡)
    while (sitSessionMs >= sitNextXpAt) {
      if (sr.minutes >= SIT_DAILY_MINUTE_CAP || sr.xp >= SIT_DAILY_XP_CAP) { sitNextXpAt = Infinity; break; }
      sr.minutes += 1;
      sr.xp = Math.min(SIT_DAILY_XP_CAP, sr.xp + SIT_REWARD_XP_PER_MIN);
      progress.xp += SIT_REWARD_XP_PER_MIN;
      gotXp += SIT_REWARD_XP_PER_MIN;
      sitNextXpAt += SIT_MINUTE_MS;
      changed = true;
    }
    // 5분마다 +15 코인 (하루 150코인 캡)
    while (sitSessionMs >= sitNextCoinAt) {
      if (sr.coins >= SIT_DAILY_COIN_CAP) { sitNextCoinAt = Infinity; break; }
      sr.coins = Math.min(SIT_DAILY_COIN_CAP, sr.coins + SIT_REWARD_COIN_PER_5MIN);
      progress.coins += SIT_REWARD_COIN_PER_5MIN;
      gotCoins += SIT_REWARD_COIN_PER_5MIN;
      sitNextCoinAt += SIT_COIN_MS;
      changed = true;
    }
    if (changed) {
      saveAll(); updateHUD();
      if (gotXp > 0 && gotCoins > 0) showToast("🔥 불멍 보상: +" + gotXp + "XP · +" + gotCoins + "코인!");
      else if (gotXp > 0) showToast("🔥 불멍 보상: +" + gotXp + "XP!");
      else if (gotCoins > 0) showToast("🔥 불멍 보상: +" + gotCoins + "코인!");
      if (isSitRewardExhausted(sr) && !sitExhaustedShown) {
        sitExhaustedShown = true;
        showToast("🔥 오늘의 불멍 보상을 모두 받았어요!");
        addChatMessage({ kind: "system", name: "시스템", text: "🔥 오늘의 불멍 보상을 모두 받았어요! (일일 한도 150코인 / 60분)", ts: Date.now() });
      }
    }
    updateSitRewardUI();
  }

  function toggleSit() {
    if (!entered || photoMode) return;
    if (sitting) { standUp(); return; }
    const p = playerObj.root.position;
    if (Math.hypot(p.x, p.z) > 6.2) { showToast("🔥 모닥불 근처에서 앉을 수 있어요!"); return; }
    sitting = true;
    progress.sitCount = (progress.sitCount || 0) + 1;
    ensureSitRewardDay();
    resetSitSession(); // v8.7: 앉을 때마다 1분/5분 경과 새로 시작 (일일 누적은 유지)
    preSitCamDist = camDist;
    const ang = Math.atan2(p.x, p.z);
    const benchAng = Math.round((ang - Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2) + Math.PI / 4;
    const sx = Math.sin(benchAng) * 3.05, sz = Math.cos(benchAng) * 3.05;
    p.x = sx; p.z = sz; p.y = 0.16;
    playerObj.root.rotation.y = Math.atan2(-sx, -sz);
    pVy = 0; grounded = true; jumpsUsed = 0; flipTimer = 0; knockSelfT = 0;
    camPitch = 0.27;
    const fp = firePanelEl(); if (fp) fp.classList.remove("hidden");
    refreshFirePanelSuperwoodBtn();
    updateSitRewardUI();
    checkTitles();
    saveAll();
    showToast("🔥 불멍 모드! 모닥불을 바라보며 쉬어 가요~");
  }
  function standUp() {
    if (!sitting) return;
    sitting = false;
    playerObj.root.position.y = 0;
    camDist = preSitCamDist;
    resetSitSession(); // v8.7: 일어나면 진행 중인 1분/5분 경과 초기화 (일일 누적은 유지)
    const fp = firePanelEl(); if (fp) fp.classList.add("hidden");
    updateSitRewardUI();
    showToast("🚶 일어났어요. 다시 모험하자!");
  }

  // ---- 주사위 ----
  let diceMode = 6, diceRolling = false, diceRollEndAt = 0, diceFinal = 0, diceTickAcc = 0;
  function setDiceMode(m) {
    diceMode = m;
    document.getElementById("dice-mode-6").classList.toggle("active", m === 6);
    document.getElementById("dice-mode-100").classList.toggle("active", m === 100);
    const r = document.getElementById("dice-result");
    if (r) r.textContent = m === 6 ? "1~6 주사위! 굴려 보세요!" : "1~100 주사위! 굴려 보세요!";
    const f = document.getElementById("dice-face"); if (f) { f.textContent = "🎲"; f.classList.remove("rolling"); }
    const sh = document.getElementById("dice-share-btn"); if (sh) sh.classList.add("hidden");
  }
  function openDiceModal() { diceRolling = false; diceFinal = 0; setDiceMode(diceMode); openModal("dice-modal"); }
  function rollDice() {
    if (diceRolling) return;
    diceRolling = true;
    diceTickAcc = 0;
    const face = document.getElementById("dice-face");
    face.classList.add("rolling");
    document.getElementById("dice-result").textContent = "🎲 굴리는 중...";
    document.getElementById("dice-share-btn").classList.add("hidden");
    diceRollEndAt = performance.now() + 800;
  }
  function updateDiceRoll(now, dt) {
    if (!diceRolling) return;
    diceTickAcc += dt;
    if (diceTickAcc > 0.06) {
      diceTickAcc = 0;
      document.getElementById("dice-face").textContent = String(1 + Math.floor(Math.random() * diceMode));
    }
    if (now >= diceRollEndAt) {
      diceRolling = false;
      diceFinal = 1 + Math.floor(Math.random() * diceMode);
      const face = document.getElementById("dice-face");
      face.classList.remove("rolling");
      face.textContent = diceMode === 6 ? ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"][diceFinal - 1] : String(diceFinal);
      document.getElementById("dice-result").textContent = "🎉 결과: " + diceFinal + " (1~" + diceMode + ")";
      document.getElementById("dice-share-btn").classList.remove("hidden");
      progress.betCount = (progress.betCount || 0) + 1;
      checkTitles();
      saveAll();
    }
  }

  // ---- 사다리 타기 ----
  let ladderData = null;
  let ladderShared = false;
  let ladderRevealTimer = null;
  let ladderRevealSeq = 0;
  function openLadderModal() {
    const namesEl = document.getElementById("ladder-names");
    const outEl = document.getElementById("ladder-outcomes");
    if (!namesEl.value.trim()) namesEl.value = (profile.name || "나") + ", 친구 2, 친구 3";
    if (!outEl.value.trim()) outEl.value = "커피 사기, 설거지, 면제";
    openModal("ladder-modal");
  }
  function shuffleArr(a) {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = r[i]; r[i] = r[j]; r[j] = t;
    }
    return r;
  }
  function buildLadder() {
    const namesEl = document.getElementById("ladder-names");
    const outEl = document.getElementById("ladder-outcomes");
    let names = (namesEl.value || "").split(/[,\n]/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 5);
    let outs = (outEl.value || "").split(/[,\n]/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 5);
    if (names.length < 2) { names = [profile.name || "나", "친구 2"]; namesEl.value = names.join(", "); }
    const def = ["커피 사기", "설거지", "면제", "장작 담당", "마사지"];
    while (outs.length < names.length) outs.push(def[outs.length % def.length]);
    outs = outs.slice(0, names.length);
    outEl.value = outs.join(", ");
    const n = names.length;
    const rows = 7;
    const rungs = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < n - 1; c++) {
        if (Math.random() < 0.34 && (c === 0 || !rungs.some(function (x) { return x.row === r && x.col === c - 1; }))) {
          rungs.push({ row: r, col: c });
        }
      }
    }
    const resOut = shuffleArr(outs);
    const results = [];
    for (let s = 0; s < n; s++) {
      let col = s;
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < rungs.length; k++) {
          const rg = rungs[k];
          if (rg.row === r && rg.col === col) { col += 1; break; }
          if (rg.row === r && rg.col === col - 1) { col -= 1; break; }
        }
      }
      results.push({ name: names[s], outcome: resOut[col], col: col });
    }
    ladderData = { names: names, outs: resOut, rungs: rungs, rows: rows, results: results };
    ladderShared = false;
    progress.betCount = (progress.betCount || 0) + 1;
    checkTitles();
    saveAll();
    ladderRevealSeq += 1;
    const shareBtn = document.getElementById("ladder-share-btn");
    if (shareBtn) { shareBtn.classList.add("hidden"); shareBtn.disabled = false; shareBtn.textContent = "📣 채팅에 공유"; }
    const stage = document.getElementById("ladder-stage");
    stage.innerHTML = "";
    for (let c = 0; c < n; c++) {
      const colEl = document.createElement("div");
      colEl.className = "ladder-col";
      colEl.setAttribute("data-col", String(c));
      const nm = document.createElement("div");
      nm.className = "ladder-name";
      nm.textContent = names[c];
      const line = document.createElement("div");
      line.className = "ladder-line";
      const oc = document.createElement("div");
      oc.className = "ladder-outcome";
      oc.textContent = resOut[c];
      colEl.appendChild(nm); colEl.appendChild(line); colEl.appendChild(oc);
      stage.appendChild(colEl);
    }
    rungs.forEach(function (rg) {
      const rung = document.createElement("div");
      rung.className = "ladder-rung";
      rung.setAttribute("data-row", String(rg.row));
      rung.setAttribute("data-col", String(rg.col));
      rung.style.left = ((rg.col + 0.5) * (100 / n)) + "%";
      rung.style.width = (100 / n) + "%";
      rung.style.top = (24 + rg.row * (54 / (rows - 1))) + "%";
      stage.appendChild(rung);
    });
    const resultEl = document.getElementById("ladder-result");
    resultEl.innerHTML = "";
    const pending = document.createElement("div");
    pending.className = "ladder-result-row";
    pending.textContent = "🪜 사다리를 타는 중... 두구두구!";
    resultEl.appendChild(pending);
    results.forEach(function (r, idx) {
      setTimeout(function () {
        if (idx === 0) resultEl.innerHTML = "";
        const row = document.createElement("div");
        row.className = "ladder-result-row";
        row.setAttribute("data-result", r.name);
        const left = document.createElement("span");
        left.textContent = r.name;
        const right = document.createElement("strong");
        right.textContent = r.outcome;
        row.appendChild(left); row.appendChild(right);
        resultEl.appendChild(row);
        // 결과 열 강조
        const cols = stage.children || [];
        for (let ci = 0; ci < cols.length; ci++) {
          if (cols[ci].getAttribute && cols[ci].getAttribute("data-col") === String(r.col)) cols[ci].classList.add("winner");
        }
        if (idx === results.length - 1) {
          const sb = document.getElementById("ladder-share-btn");
          if (sb) sb.classList.remove("hidden");
        }
      }, 700 + idx * 220);
    });
  }
  // v5.2: 사다리 결과 → 채팅 원클릭 공유 (v8.2: 게시판에는 사용자 작성 글만 — 채팅에만 남김)
  function ladderSummaryText(data) {
    if (!data || !data.results) return "";
    const parts = data.results.map(function (r) { return r.name + "→" + r.outcome; });
    return ("🪜 사다리 결과: " + parts.join(", ")).slice(0, 78);
  }
  function shareLadderResult() {
    if (!ladderData) return false;
    if (ladderShared) { showToast("이미 공유했어요! ✅"); return false; }
    const summary = ladderSummaryText(ladderData);
    if (!summary) return false;
    ladderShared = true;
    // 1) 채팅: 말풍선·마지막 대화 바(짧게) + 채팅창 전체 요약(boast) + 실시간 broadcast
    setSpeech(summary.slice(0, 36), "boast", true);
    addChatMessage({ kind: "boast", name: myChatName(), text: summary, ts: Date.now() });
    if (typeof window.__CAMP_SEND_CHAT__ === "function") {
      try { window.__CAMP_SEND_CHAT__(myChatName(), summary, "boast"); } catch (e) {}
    }
    const btn = document.getElementById("ladder-share-btn");
    if (btn) { btn.disabled = true; btn.textContent = "✅ 공유 완료!"; btn.classList.remove("hidden"); }
    showToast("📣 사다리 결과를 채팅에 공유했어요!");
    return true;
  }
  document.getElementById("ladder-share-btn").addEventListener("click", shareLadderResult);

  // ---- 초성 퀴즈 (v7.4: 487문제 · 카테고리 태그 · 최근 출제 중복 방지) ----
  let quizCurrent = null, quizScore = 0, quizStreak = 0, quizAnswered = false, quizLastIndex = -1;
  // v7.4: 최근 출제한 문제 인덱스 기억 — 최대 40개(풀이 40개 미만이면 절반)는 바로 다시 나오지 않게 함
  const QUIZ_RECENT_MAX = 40;
  let quizRecentIdx = [];
  function quizRecentWindow() {
    return Math.max(1, Math.min(QUIZ_RECENT_MAX, Math.floor(QUIZ_POOL.length / 2)));
  }
  function quizCatTag(q) {
    const cat = q && q.cat ? String(q.cat) : "";
    return cat ? "[" + cat + "]" : "";
  }
  function updateQuizUI() {
    document.getElementById("quiz-score").textContent = quizScore;
    document.getElementById("quiz-total").textContent = progress.quizCorrect || 0;
    document.getElementById("quiz-streak").textContent = quizStreak;
  }
  function pickQuiz() {
    const win = quizRecentWindow();
    const recent = quizRecentIdx.slice(-win);
    const isRecent = function (idx) { return recent.indexOf(idx) >= 0; };
    let idx = Math.floor(Math.random() * QUIZ_POOL.length);
    if (recent.length > 0 && isRecent(idx)) {
      const candidates = [];
      for (let i = 0; i < QUIZ_POOL.length; i++) { if (!isRecent(i)) candidates.push(i); }
      if (candidates.length > 0) idx = candidates[Math.floor(Math.random() * candidates.length)];
    }
    quizRecentIdx.push(idx);
    if (quizRecentIdx.length > win) quizRecentIdx = quizRecentIdx.slice(-win);
    quizLastIndex = idx;
    quizCurrent = QUIZ_POOL[idx];
    quizAnswered = false;
    document.getElementById("quiz-cho").textContent = quizCurrent.cho;
    const catEl = document.getElementById("quiz-cat");
    if (catEl) {
      const cat = quizCurrent.cat || "";
      catEl.textContent = cat ? "[" + cat + "]" : "";
      catEl.classList.toggle("hidden", !cat);
      const meta = cat && typeof QUIZ_CATS !== "undefined" ? QUIZ_CATS[cat] : null;
      if (meta && meta.color) catEl.style.color = meta.color;
    }
    document.getElementById("quiz-hint-text").textContent = "힌트가 필요하면 💡 힌트 버튼을 눌러요!";
    document.getElementById("quiz-input").value = "";
    const msg = document.getElementById("quiz-msg");
    msg.textContent = "정답을 입력하고 [정답 확인]을 눌러 보세요!";
    msg.style.color = "#ffd699";
    document.getElementById("quiz-check-btn").textContent = "정답 확인";
    updateQuizUI();
  }
  function openQuiz() {
    quizScore = 0; quizStreak = 0;
    pickQuiz();
    openModal("quiz-modal");
  }
  document.getElementById("quiz-hint-btn").addEventListener("click", function () {
    if (!quizCurrent) return;
    document.getElementById("quiz-hint-text").textContent = "💡 힌트: " + quizCurrent.hint + " (" + quizCurrent.cho.length + "글자)";
  });
  document.getElementById("quiz-check-btn").addEventListener("click", function () {
    if (!quizCurrent) return;
    const msg = document.getElementById("quiz-msg");
    if (quizAnswered) { pickQuiz(); return; }
    const raw = document.getElementById("quiz-input").value.replace(/\s+/g, "");
    if (!raw) { msg.textContent = "정답을 입력해 주세요!"; msg.style.color = "#fda4af"; return; }
    if (raw === quizCurrent.answer) {
      quizAnswered = true;
      quizScore += 1; quizStreak += 1;
      progress.quizCorrect = (progress.quizCorrect || 0) + 1;
      if (quizStreak > (progress.quizBestStreak || 0)) progress.quizBestStreak = quizStreak;
      progress.coins += 6; grantXP(10);
      progress.betCount = (progress.betCount || 0) + 1;
      saveAll(); updateHUD(); updateQuizUI();
      checkTitles();
      msg.textContent = "🎉 정답! '" + quizCurrent.answer + "' · 🪙+6 · +10XP (" + quizStreak + "연속 정답!)";
      msg.style.color = "#86efac";
      document.getElementById("quiz-check-btn").textContent = "다음 문제 ▶";
      if (typeof window.__CAMP_SYNC__ === "function") window.__CAMP_SYNC__();
    } else {
      quizStreak = 0;
      updateQuizUI();
      msg.textContent = "❌ 아쉬워요! 다시 생각해 보세요. (" + quizCurrent.cho.length + "글자)";
      msg.style.color = "#fda4af";
    }
  });
  document.getElementById("quiz-input").addEventListener("keydown", function (e) {
    if (e && e.key === "Enter") { e.preventDefault && e.preventDefault(); document.getElementById("quiz-check-btn").click && document.getElementById("quiz-check-btn").click(); }
  });

  // ---- v5.2: 초성 퀴즈 실시간 채팅 선착순 대결 ----
  //   출제(broadcast quiz_start) → 상단 배너 + 채팅 system 공지
  //   → 일반 채팅창에 정답 입력 → 가장 먼저 맞힌 1명 즉시 판정 (+15코인, +20XP, quizWins++)
  //   → quiz_win broadcast로 다른 친구 화면에서도 중복 수상 차단
  //   v7.4: 출제자 본인을 제외한 모든 접속자(불멍 중이 아니어도!)에게 #quiz-invite-modal 참여 초대 카드 표시
  //         · 미니게임 허브에서 게임 플레이 중이면 compact 배너로 방해 최소화
  //         · [🎯 참여하기]/[🎯 참여] → 채팅창 열고 #chat-input 자동 포커스 · [패스] → 카드만 닫음(배너로 재참여 가능)
  //         · quiz_start/quiz_win 기존 필드는 그대로 두고 cat(선택)만 추가 (v7.3 하위 호환)
  let liveQuiz = null; // { id, chosung, answer, answerNorm, hint, hostName, cat, ts, active, solved, winnerId, winnerName, hintShown }
  let quizBannerSeq = 0;
  let quizInviteOpen = false;
  let quizInviteRoundId = null;
  let quizInviteCompact = false;
  function myPlayerId() { return window.__CAMP_PID__ || "local"; }
  function normQuizAnswer(s) { return String(s == null ? "" : s).replace(/\s+/g, "").toLowerCase(); }
  function liveQuizActive() { return !!(liveQuiz && liveQuiz.active && !liveQuiz.solved); }
  function quizInviteVisible() { return !!(quizInviteOpen && liveQuizActive()); }
  function isArcadeGameInProgress() {
    const A = window.Arcade;
    if (!A || typeof A.isStageOpen !== "function") return false;
    if (!A.isStageOpen()) return false;
    if (typeof A.getActiveGame === "function" && !A.getActiveGame()) return false;
    return true;
  }
  function renderQuizLiveBanner() {
    const el = document.getElementById("quiz-live-banner");
    if (!el || !liveQuiz) return;
    const main = document.getElementById("quiz-live-main");
    const sub = document.getElementById("quiz-live-sub");
    const hintBtn = document.getElementById("quiz-live-hint-btn");
    const joinBtn = document.getElementById("quiz-live-join-btn");
    const catEl = document.getElementById("quiz-live-cat");
    el.classList.remove("hidden");
    if (liveQuiz.solved) {
      el.classList.add("solved");
      if (main) main.textContent = "🎉 " + liveQuiz.winnerName + "님이 가장 먼저 정답! \"" + liveQuiz.answer + "\"";
      if (sub) sub.textContent = "(+15코인, +20XP)" + (liveQuiz.winnerId === myPlayerId() ? " · 🐑 내가 정답!" : " · " + liveQuiz.answer);
      if (hintBtn) hintBtn.classList.add("hidden");
      if (joinBtn) joinBtn.classList.add("hidden");
      if (catEl) catEl.classList.add("hidden");
      return;
    }
    el.classList.remove("solved");
    if (main) main.textContent = "🔤 [초성 대결] " + liveQuiz.chosung + "!";
    if (sub) {
      sub.textContent = liveQuiz.hintShown
        ? "💡 힌트: " + liveQuiz.hint + " (" + liveQuiz.answer.length + "글자)"
        : "채팅창에 먼저 정답을 입력해 보세요!" + (liveQuiz.hostName ? " (출제: " + liveQuiz.hostName + ")" : "");
    }
    if (catEl) {
      if (liveQuiz.cat) { catEl.textContent = "[" + liveQuiz.cat + "]"; catEl.classList.remove("hidden"); }
      else { catEl.textContent = ""; catEl.classList.add("hidden"); }
    }
    if (hintBtn) hintBtn.classList.remove("hidden");
    if (joinBtn) joinBtn.classList.remove("hidden");
  }
  function renderQuizInvite() {
    const modal = document.getElementById("quiz-invite-modal");
    if (!modal) return;
    if (!quizInviteVisible()) {
      modal.classList.add("hidden");
      modal.classList.remove("compact");
      return;
    }
    const compact = !!quizInviteCompact;
    modal.classList.remove("hidden");
    modal.classList.toggle("compact", compact);
    const badge = document.getElementById("quiz-invite-badge");
    if (badge) badge.textContent = compact ? "🔤 초성 대결 진행 중!" : "🔤 초성 대결 초대!";
    const catEl = document.getElementById("quiz-invite-cat");
    if (catEl) {
      if (liveQuiz.cat) { catEl.textContent = "[" + liveQuiz.cat + "]"; catEl.classList.remove("hidden"); }
      else { catEl.textContent = ""; catEl.classList.add("hidden"); }
    }
    const hostEl = document.getElementById("quiz-invite-host");
    if (hostEl) hostEl.textContent = "출제자: " + (liveQuiz.hostName || "친구");
    const choEl = document.getElementById("quiz-invite-cho");
    if (choEl) choEl.textContent = liveQuiz.chosung;
    const hintEl = document.getElementById("quiz-invite-hint");
    if (hintEl) hintEl.textContent = compact ? "🎯 참여 눌러 바로 정답 입력!" : "채팅에 정답을 먼저 입력하면 우승! (+15코인, +20XP)";
  }
  function showQuizInvite(quiz) {
    if (!quiz || quiz.solved) return false;
    quizInviteOpen = true;
    quizInviteRoundId = quiz.id;
    quizInviteCompact = isArcadeGameInProgress();
    renderQuizInvite();
    return true;
  }
  function hideQuizInvite() {
    const wasOpen = quizInviteOpen;
    quizInviteOpen = false;
    quizInviteRoundId = null;
    quizInviteCompact = false;
    const modal = document.getElementById("quiz-invite-modal");
    if (modal) { modal.classList.add("hidden"); modal.classList.remove("compact"); }
    return wasOpen;
  }
  function closeArcadeForQuizChat() {
    if (window.Arcade && typeof window.Arcade.isHubOpen === "function" && window.Arcade.isHubOpen() && typeof window.Arcade.closeHub === "function") {
      try { window.Arcade.closeHub(); } catch (e) {}
    }
  }
  function joinLiveQuizFromInvite() {
    if (!liveQuizActive()) { hideQuizInvite(); return false; }
    hideQuizInvite();
    closeArcadeForQuizChat();
    openChat();
    if (chatInput && typeof chatInput.focus === "function") { try { chatInput.focus(); } catch (e) {} }
    showToast("💬 채팅창에 정답을 입력해 보세요!");
    return true;
  }
  function scheduleQuizBannerHide(ms) {
    const seq = ++quizBannerSeq;
    setTimeout(function () {
      if (seq !== quizBannerSeq) return;
      const el = document.getElementById("quiz-live-banner");
      if (el) el.classList.add("hidden");
    }, ms || 6000);
  }
  function applyRemoteQuizStart(p, opts) {
    if (!p || typeof p !== "object") return false;
    const roundId = p.roundId || p.id2 || p.round;
    const chosung = String(p.chosung || "");
    const answer = String(p.answer || "");
    if (!roundId || !chosung || !answer) return false;
    if (liveQuiz && liveQuiz.id === roundId) return false;
    const isSelf = !!(opts && opts.self);
    liveQuiz = {
      id: String(roundId), chosung: chosung, answer: answer, answerNorm: normQuizAnswer(answer),
      hint: String(p.hint || ""), hostName: String(p.hostName || "친구").slice(0, 12),
      cat: String(p.cat || "").slice(0, 10),
      ts: p.ts || Date.now(), active: true, solved: false, winnerId: null, winnerName: null, hintShown: false
    };
    quizBannerSeq += 1;
    renderQuizLiveBanner();
    const tag = quizCatTag(liveQuiz);
    const notice = "🔤 [초성 대결] " + (tag ? tag + " " : "") + chosung + "! (채팅창에 먼저 정답을 입력해 보세요!)";
    addChatMessage({ kind: "system", name: "시스템", text: notice, ts: Date.now() });
    showToast("🔤 [초성 대결] " + (tag ? tag + " " : "") + chosung + "! 채팅창에 먼저 정답을 입력해 보세요!");
    if (isSelf) { hideQuizInvite(); }
    else { showQuizInvite(liveQuiz); }
    return true;
  }
  function declareQuizWinner(winnerId, winnerName, isMe, broadcast) {
    if (!liveQuiz || liveQuiz.solved) return false;
    liveQuiz.solved = true; liveQuiz.active = false;
    liveQuiz.winnerId = winnerId; liveQuiz.winnerName = winnerName;
    const answer = liveQuiz.answer;
    hideQuizInvite(); // v7.4: 정답자 확정(quiz_win) → 열려 있던 초대 팝업/컴팩트 배너 자동 닫힘
    if (isMe) {
      progress.coins += 15; grantXP(20);
      progress.quizWins = (progress.quizWins || 0) + 1;
      saveAll(); updateHUD();
      checkTitles();
      if (typeof window.__CAMP_SYNC__ === "function") window.__CAMP_SYNC__();
    }
    addChatMessage({ kind: "system", name: "시스템", text: "🎉 " + winnerName + "님이 가장 먼저 정답! \"" + answer + "\" (+15코인, +20XP)", ts: Date.now() });
    renderQuizLiveBanner();
    showToast("🎉 " + winnerName + "님이 가장 먼저 정답! (+15코인, +20XP)");
    if (broadcast !== false && typeof window.__CAMP_SEND_QUIZ_WIN__ === "function") {
      try {
        window.__CAMP_SEND_QUIZ_WIN__({ roundId: liveQuiz.id, winnerId: winnerId, winnerName: winnerName, answer: answer, ts: Date.now() });
      } catch (e) {}
    }
    scheduleQuizBannerHide(6500);
    return true;
  }
  function applyRemoteQuizWin(p) {
    if (!p || typeof p !== "object") return false;
    const roundId = String(p.roundId || p.round || "");
    if (!liveQuiz || liveQuiz.id !== roundId || liveQuiz.solved) return false;
    const wid = p.winnerId || "friend";
    const wname = String(p.winnerName || "친구").slice(0, 12);
    return declareQuizWinner(wid, wname, wid === myPlayerId(), false);
  }
  function checkLiveQuizAnswer(text) {
    if (!liveQuizActive()) return false;
    if (normQuizAnswer(text) !== liveQuiz.answerNorm) return false;
    return declareQuizWinner(myPlayerId(), profile.name || "캠퍼", true, true);
  }
  function startLiveQuiz() {
    if (!quizCurrent) pickQuiz();
    if (!quizCurrent) return null;
    const roundId = "q_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 1e6).toString(36);
    const hostName = profile.name || "캠퍼";
    const payload = { roundId: roundId, chosung: quizCurrent.cho, answer: quizCurrent.answer, hint: quizCurrent.hint, hostName: hostName, cat: quizCurrent.cat || "", ts: Date.now() };
    applyRemoteQuizStart(payload, { self: true });
    if (typeof window.__CAMP_SEND_QUIZ_START__ === "function") {
      try { window.__CAMP_SEND_QUIZ_START__(payload); } catch (e) {}
    }
    return roundId;
  }
  document.getElementById("quiz-live-btn").addEventListener("click", function () { startLiveQuiz(); });
  document.getElementById("quiz-live-hint-btn").addEventListener("click", function () {
    if (!liveQuiz || liveQuiz.solved) return;
    liveQuiz.hintShown = true;
    renderQuizLiveBanner();
  });
  document.getElementById("quiz-live-join-btn").addEventListener("click", function () { joinLiveQuizFromInvite(); });
  document.getElementById("quiz-live-close-btn").addEventListener("click", function () {
    quizBannerSeq += 1;
    const el = document.getElementById("quiz-live-banner");
    if (el) el.classList.add("hidden");
  });
  document.getElementById("quiz-invite-join-btn").addEventListener("click", function () { joinLiveQuizFromInvite(); });
  document.getElementById("quiz-invite-pass-btn").addEventListener("click", function () {
    hideQuizInvite();
    showToast("🙈 초성 대결을 패스했어요! 상단 배너 [🎯 참여]로 언제든 다시 참여할 수 있어요.");
  });

  // ---- 포토존 (단체 사진 촬영 모드) ----
  const PHOTO_VIEW_IDS = ["campfire", "tent", "pitch", "free"];
  function setPhotoView(v) {
    if (PHOTO_VIEW_IDS.indexOf(v) < 0) return;
    photoView = v;
    PHOTO_VIEW_IDS.forEach(function (id) {
      const b = document.getElementById("photo-view-" + id);
      if (b) b.classList.toggle("active", id === v);
    });
    if (v === "free") { photoYaw = 0.35; photoPitch = 0.32; photoDist = 10.0; }
    else if (v === "campfire") { photoYaw = 0.35; }
    else if (v === "pitch") { photoYaw = 0.0; }
    const st = document.getElementById("photo-status");
    if (st) st.textContent = {
      campfire: "🔥 모닥불 앞 구도",
      tent: "⛺ 내 텐트 앞 구도",
      pitch: "⚽ 축구장 전경 구도",
      free: "🎥 자유 각도 — 드래그로 회전, 스크롤로 줌!"
    }[v];
  }
  function enterPhotoMode() {
    if (!entered) return;
    closeChat();
    closeMenu();
    photoMode = true;
    document.body.classList.add("photo-mode");
    hud.classList.add("hidden");
    labelsLayer.style.display = "none";
    contextBtn.classList.add("hidden");
    if (contextWrapEl) contextWrapEl.classList.add("hidden");
    if (contextKeycapEl) contextKeycapEl.classList.add("hidden");
    const ui = document.getElementById("photo-ui");
    if (ui) ui.classList.remove("hidden");
    setPhotoView("campfire");
    showToast("📷 포토존 모드! 구도를 고르고 찰칵 해 보세요");
  }
  function exitPhotoMode() {
    photoMode = false;
    document.body.classList.remove("photo-mode");
    if (entered) hud.classList.remove("hidden");
    labelsLayer.style.display = "";
    const ui = document.getElementById("photo-ui");
    if (ui) ui.classList.add("hidden");
    const st = document.getElementById("photo-status");
    if (st) st.textContent = "카메라 구도를 고르고 찰칵!";
  }
  function takePhoto() {
    const flash = document.getElementById("photo-flash");
    if (flash) {
      flash.classList.add("flash");
      setTimeout(function () { flash.classList.remove("flash"); }, 240);
    }
    // 셔터 직전 강제 렌더 → preserveDrawingBuffer:true 캔버스에서 PNG 캡처
    try { renderer.render(scene, camera); } catch (e) {}
    const cv = renderer.domElement;
    let dataUrl = "";
    if (cv && typeof cv.toDataURL === "function") {
      try { dataUrl = cv.toDataURL("image/png"); } catch (e) { dataUrl = ""; }
    }
    const d = new Date();
    function p2(n) { return (n < 10 ? "0" : "") + n; }
    const fname = "camp-photo-" + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + "-" + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()) + ".png";
    lastPhotoName = fname;
    if (dataUrl) {
      const a = document.createElement("a");
      a.href = dataUrl;
      a.setAttribute("href", dataUrl);
      a.setAttribute("download", fname);
      document.body.appendChild(a);
      if (typeof a.click === "function") a.click();
      if (a.parentNode) a.parentNode.removeChild(a);
    }
    const st = document.getElementById("photo-status");
    if (st) st.textContent = "📸 저장 완료: " + fname;
    showToast("📸 사진 저장 완료! " + fname);
    return fname;
  }
  document.getElementById("photo-btn").addEventListener("click", enterPhotoMode);
  document.getElementById("photo-close-btn").addEventListener("click", exitPhotoMode);
  document.getElementById("photo-shoot-btn").addEventListener("click", takePhoto);
  PHOTO_VIEW_IDS.forEach(function (id) {
    const b = document.getElementById("photo-view-" + id);
    if (b) b.addEventListener("click", function () { setPhotoView(id); });
  });
  document.getElementById("open-bet-btn").addEventListener("click", function () { openModal("bet-modal"); });
  document.getElementById("bet-dice-btn").addEventListener("click", function () { closeModal("bet-modal"); openDiceModal(); });
  document.getElementById("bet-ladder-btn").addEventListener("click", function () { closeModal("bet-modal"); openLadderModal(); });
  document.getElementById("bet-quiz-btn").addEventListener("click", function () { closeModal("bet-modal"); openQuiz(); });
  document.getElementById("fire-dice-btn").addEventListener("click", openDiceModal);
  document.getElementById("fire-ladder-btn").addEventListener("click", openLadderModal);
  document.getElementById("fire-quiz-btn").addEventListener("click", openQuiz);
  document.getElementById("fire-stand-btn").addEventListener("click", standUp);
  // v6.5: 불멍 패널에서 특제 장작 바로 사용 (불꽃 2배 + 2분 전원 XP 2배)
  function refreshFirePanelSuperwoodBtn() {
    const b = document.getElementById("fire-superwood-btn");
    if (!b) return;
    b.textContent = "🔥 특제 장작 (" + (progress.items.superwood || 0) + ")";
    b.disabled = (progress.items.superwood || 0) <= 0;
  }
  (function () {
    const sb = document.getElementById("fire-superwood-btn");
    if (sb) sb.addEventListener("click", function () { useSuperwood(); refreshFirePanelSuperwoodBtn(); });
  })();
  document.getElementById("dice-mode-6").addEventListener("click", function () { setDiceMode(6); });
  document.getElementById("dice-mode-100").addEventListener("click", function () { setDiceMode(100); });
  document.getElementById("dice-roll-btn").addEventListener("click", rollDice);
  document.getElementById("dice-share-btn").addEventListener("click", function () {
    if (!diceFinal) return;
    setSpeech("🎲 주사위 결과: " + diceFinal + " (1~" + diceMode + ")!");
    showToast("💬 주사위 결과를 채팅으로 공유했어요!");
  });
  document.getElementById("ladder-build-btn").addEventListener("click", buildLadder);

  // =========================================================
  // 18-C. v8.4: 🎯 30초 과녁 프리킥 챌린지 (+ v8.5: 🔥 프리킥 난이도 업)
  //   - 골대 정면 슈팅 위치 고정 · 골대 안쪽 3D 과녁 (구석 50 / 중앙·상단 100 / 5초 주기로 좌우 이동하는 황금 과녁 150 + 시간 +2초)
  //   - E / 슛! 버튼 슈팅 → 판정 → 0.5초 뒤 공 자동 리스폰 · 연속 명중 콤보 (2연속 x1.5 · 4연속↑ x2.0, 빗나가면 초기화)
  //   - 보상: 기본 Math.min(150, floor(score/10))코인 · Math.min(120, floor(score/12))XP
  //           + 일일 첫 판 +50코인 · PB +50코인/+40XP · 1위 탈환 +100코인/+80XP(채팅 로그만 · 게시판 X)
  //   - 기록: progress.freeKick ↔ profile.__v4.freeKick ↔ broadcast("freekick") ↔ localStorage (추가 SQL 없음)
  //   - v8.5 난이도 업: ① 슛마다 조준점 자동 리셋 + 살아있는 조준 흔들림(Sway) ② 움직이는 3D 양 골키퍼(선방!)
  //                    ③ 콤보별 가속(과녁 1.0→0.90→0.78× · 골키퍼 1.0→1.25→1.55× · 스웨이 1.0→1.3→1.6×)
  // =========================================================
  const FK_GOAL_SIDE = 1;                              // 오른쪽(B) 골대 (x = +PITCH_HALF_W) 정면
  const FK_GOAL_X = FK_GOAL_SIDE * PITCH_HALF_W;       // 10
  const FK_GOAL_PLANE_X = FK_GOAL_X - 0.2 * FK_GOAL_SIDE; // 9.8 (골대 안쪽 과녁 평면)
  const FK_SHOT_X = FK_GOAL_X - 5.2;                   // 4.8
  const FK_SHOT_Z = PITCH_Z;
  const FK_DURATION = 30;
  const FK_GOLDEN_EXT_SEC = 2;
  const FK_GOLDEN_EXT_CAP = 10;
  const FK_RESPAWN_DELAY = 0.5;
  const FK_GOLDEN_PERIOD = 5;                          // 5초 주기로 좌우 왕복
  const FK_GOLDEN_AMP = 1.0;                           // 골대 폭(±1.9) 안쪽 좌우 이동 반폭
  const FK_FLIGHT_TIME = 0.22;
  const FK_AIM_MIN_Z = PITCH_Z - GOAL_HALF_W + 0.28;   // 17.38
  const FK_AIM_MAX_Z = PITCH_Z + GOAL_HALF_W - 0.28;   // 20.62
  const FK_AIM_MIN_Y = 0.35;
  const FK_AIM_MAX_Y = GOAL_HEIGHT - 0.22;             // 1.78
  const FK_AIM_SPEED_Z = 2.8;                          // m/s (좌우)
  const FK_AIM_SPEED_Y = 1.7;                          // m/s (상하)
  const FK_TARGETS = {
    cornerL: { id: "cornerL", label: "50", score: 50, z: PITCH_Z - 1.45, y: 0.45, r: 0.44, color: 0x60a5fa },
    cornerR: { id: "cornerR", label: "50", score: 50, z: PITCH_Z + 1.45, y: 0.45, r: 0.44, color: 0x60a5fa },
    center: { id: "center", label: "100", score: 100, z: PITCH_Z, y: 0.82, r: 0.42, color: 0xffb347 },
    top: { id: "top", label: "100", score: 100, z: PITCH_Z, y: 1.68, r: 0.32, color: 0xffb347 }
  };
  const FK_GOLDEN = { id: "golden", label: "150", score: 150, y: 1.28, r: 0.28, color: 0xffd166, golden: true };
  const FK_FIXED_ORDER = ["center", "top", "cornerL", "cornerR"];
  const FK_REWARDS = { coinDiv: 10, coinCap: 150, xpDiv: 12, xpCap: 120, dailyCoins: 50, pbCoins: 50, pbXp: 40, takeoverCoins: 100, takeoverXp: 80 };
  const FK_COMBO = { m1At: 2, m1: 1.5, m2At: 4, m2: 2.0 };
  // ---- v8.5: 🔥 프리킥 난이도 업 상수 ----
  // 콤보 배율(x1.0 / x1.5 / x2.0)에 맞춰 과녁 크기 · 골키퍼 속도 · 조준 흔들림을 단계적으로 가속 (콤보가 끊기면 1.0×로 복귀)
  const FK_DIFF_TIERS = [
    { id: "x1.0", mul: 1.0, label: "x1.0", icon: "", targetScale: 1.0, keeperSpeed: 1.0, sway: 1.0 },
    { id: "x1.5", mul: 1.5, label: "x1.5", icon: "🔥", targetScale: 0.90, keeperSpeed: 1.25, sway: 1.3 },
    { id: "x2.0", mul: 2.0, label: "x2.0", icon: "⚡", targetScale: 0.78, keeperSpeed: 1.55, sway: 1.6 }
  ];
  const FK_SWAY_Z1 = 0.14, FK_SWAY_Z2 = 0.05, FK_SWAY_ZP = 1.1;   // 좌우 흔들림(m) — 정현파 2겹 + 위상차
  const FK_SWAY_Y1 = 0.07, FK_SWAY_Y2 = 0.025, FK_SWAY_YP = 0.7;  // 상하 흔들림(m)
  const FK_RESET_CENTER_Y = 0.82;                                 // 조준 기본 높이 (중앙 과녁)
  const FK_RESET_RANGE_Z = 0.85;                                  // 슛 후 조준 자동 리셋 — 골대 중앙 ±0.85m (안전 범위)
  const FK_RESET_RANGE_Y = 0.24;                                  // 슛 후 조준 자동 리셋 — 높이 ±0.24m
  const FK_KEEPER_X = FK_GOAL_PLANE_X - 0.55;                     // 9.25 (골대 앞 · 슈터 쪽)
  const FK_KEEPER_HALF_W = 0.38;                                  // 히트박스 반폭 — 골대 전체 폭(3.8m)의 20% (0.76m)
  const FK_KEEPER_REACH_Y = 1.5;                                  // 몸통+장갑 히트박스 상단 (상단 100점 1.68은 닿지 않음)
  const FK_KEEPER_AMP = 1.15;                                     // 골대(±1.9) 안쪽 좌우 왕복 반폭
  const FK_KEEPER_PERIOD = 4.0;                                   // 1.0× 기준 한 왕복 주기(초) — 콤보 배율로 가속
  const FK_KEEPER_DIVE_TIME = 0.45;                               // 선방 다이빙 모션 길이
  const FK_BALL_FEET = { x: FK_SHOT_X + 0.78, y: 0.44, z: FK_SHOT_Z };
  // 프리킥 사선 슈팅 카메라 (유저·공은 화면 왼쪽, 골대 과녁은 중앙 — 세로 모바일에서도 아바타가 과녁을 가리지 않음)
  const FK_CAM = { x: FK_SHOT_X - 5.4, y: 3.25, z: FK_SHOT_Z + 2.6, lookX: FK_GOAL_PLANE_X - 0.2, lookY: 1.0, lookZ: PITCH_Z - 0.25 };
  // v8.5.1: 🔭 와이드 화면(태블릿 가로·PC) 카메라 보정 — 세로 FOV가 남아 골대가 작아 보이므로 같은 시선 축에서 카메라를 살짝 당김(최대 20%)
  //   골대·과녁·골키퍼가 상/하단 슬림 UI 사이의 맑은 중앙 영역을 크게 채움 (세로 모바일 aspect 0.46은 폭이 이미 꽉 차서 그대로 k=1.0)
  function freeKickCamPose() {
    const asp = (camera && camera.aspect) || 1;
    const k = asp >= 1.15 ? Math.max(0.80, 1.0 - (Math.min(asp, 2.0) - 1.0) * 0.25) : 1.0;
    return {
      x: FK_CAM.lookX + (FK_CAM.x - FK_CAM.lookX) * k,
      y: FK_CAM.lookY + (FK_CAM.y - FK_CAM.lookY) * k,
      z: FK_CAM.lookZ + (FK_CAM.z - FK_CAM.lookZ) * k
    };
  }

  function freeKickGoldenZAt(clock) {
    const c = (typeof clock === "number" && isFinite(clock)) ? clock : 0;
    return PITCH_Z + Math.cos((c / FK_GOLDEN_PERIOD) * Math.PI * 2) * FK_GOLDEN_AMP;
  }
  function freeKickMultiplierFor(streak) {
    const s = Math.max(0, Math.floor(Number(streak) || 0));
    return s >= FK_COMBO.m2At ? FK_COMBO.m2 : (s >= FK_COMBO.m1At ? FK_COMBO.m1 : 1);
  }
  // 순수 판정 함수: 과녁 좌표(z, y) + 시각(clock) → 맞은 과녁 정의 or null (황금 과녁 우선)
  // v8.5: 연속 콤보(streak) 난이도에 따라 과녁 판정 반경도 시각 크기와 같은 배율(1.0 / 0.90 / 0.78×)로 축소
  function freeKickTargetAt(z, y, clock, streak) {
    const c = (typeof clock === "number" && isFinite(clock)) ? clock : freeKick.clock;
    const s = (typeof streak === "number" && isFinite(streak)) ? streak : freeKick.streak;
    const scale = freeKickDifficultyFor(s).targetScale;
    const gz = freeKickGoldenZAt(c);
    if (Math.hypot(z - gz, y - FK_GOLDEN.y) <= (FK_GOLDEN.r + 0.05) * scale) return Object.assign({ z: gz }, FK_GOLDEN);
    for (let i = 0; i < FK_FIXED_ORDER.length; i++) {
      const t = FK_TARGETS[FK_FIXED_ORDER[i]];
      if (Math.hypot(z - t.z, y - t.y) <= (t.r + 0.05) * scale) return t;
    }
    return null;
  }
  // ---- v8.5: 🔥 난이도 업 순수 함수 (콤보 배율별 단계 · 조준 스웨이 · 골키퍼) ----
  function freeKickDifficultyFor(streak) {
    const s = Math.max(0, Math.floor(Number(streak) || 0));
    return s >= FK_COMBO.m2At ? FK_DIFF_TIERS[2] : (s >= FK_COMBO.m1At ? FK_DIFF_TIERS[1] : FK_DIFF_TIERS[0]);
  }
  // 조준 흔들림(Sway): 시각(clock) + 난이도 배율 → (z, y) 오프셋 m (순수 함수 · 정현파 2겹 + 약한 위상차)
  function freeKickSwayAt(clock, swayMul) {
    const c = (typeof clock === "number" && isFinite(clock)) ? clock : 0;
    const k = (typeof swayMul === "number" && isFinite(swayMul) && swayMul > 0) ? swayMul : 1;
    return {
      z: (Math.sin(c * 1.9) * FK_SWAY_Z1 + Math.sin(c * 4.3 + FK_SWAY_ZP) * FK_SWAY_Z2) * k,
      y: (Math.sin(c * 2.4 + FK_SWAY_YP) * FK_SWAY_Y1 + Math.sin(c * 5.1) * FK_SWAY_Y2) * k
    };
  }
  // 기본 조준점(aimZ/aimY) + 현재 흔들림 → 실제 레티클(화면) 위치. 슛은 이 레티클 위치 그대로 날아간다(정직 판정)
  function freeKickReticleAt(clock, streak, aimZ, aimY) {
    const diff = freeKickDifficultyFor(streak);
    const sw = freeKickSwayAt(clock, diff.sway);
    return {
      z: clamp(aimZ + sw.z, FK_AIM_MIN_Z, FK_AIM_MAX_Z),
      y: clamp(aimY + sw.y, FK_AIM_MIN_Y, FK_AIM_MAX_Y),
      swayZ: sw.z, swayY: sw.y, diff: diff
    };
  }
  // 골키퍼 좌우 왕복 위치: 위상(rad) 기준 (phase 0 → +1.15 · π/2 → 중앙 · π → -1.15)
  function freeKickKeeperZAt(phase) {
    const p = (typeof phase === "number" && isFinite(phase)) ? phase : 0;
    return PITCH_Z + Math.cos(p) * FK_KEEPER_AMP;
  }
  // 골키퍼 히트박스(몸통+장갑) 판정 — 골대 평면에 도달한 공 (z, y)가 장갑 범위 안이면 선방
  function freeKickKeeperSaves(z, y, keeperZ) {
    const kz = (typeof keeperZ === "number" && isFinite(keeperZ)) ? keeperZ : freeKick.keeperZ;
    return Math.abs(z - kz) <= FK_KEEPER_HALF_W && y >= 0.05 && y <= FK_KEEPER_REACH_Y;
  }
  // 순수 보상 계산 함수
  function computeFreeKickRewards(score, flags) {
    flags = flags || {};
    const sc = Math.max(0, Math.floor(Number(score) || 0));
    const baseCoins = Math.min(FK_REWARDS.coinCap, Math.floor(sc / FK_REWARDS.coinDiv));
    const baseXp = Math.min(FK_REWARDS.xpCap, Math.floor(sc / FK_REWARDS.xpDiv));
    const dailyCoins = flags.dailyFirst ? FK_REWARDS.dailyCoins : 0;
    const pbCoins = flags.isPB ? FK_REWARDS.pbCoins : 0, pbXp = flags.isPB ? FK_REWARDS.pbXp : 0;
    const tkCoins = flags.isTakeover ? FK_REWARDS.takeoverCoins : 0, tkXp = flags.isTakeover ? FK_REWARDS.takeoverXp : 0;
    return {
      baseCoins: baseCoins, baseXp: baseXp,
      dailyCoins: dailyCoins,
      pbCoins: pbCoins, pbXp: pbXp,
      tkCoins: tkCoins, tkXp: tkXp,
      coinCapReached: sc / FK_REWARDS.coinDiv >= FK_REWARDS.coinCap,
      xpCapReached: sc / FK_REWARDS.xpDiv >= FK_REWARDS.xpCap,
      totalCoins: baseCoins + dailyCoins + pbCoins + tkCoins,
      totalXpBase: baseXp + pbXp + tkXp
    };
  }

  // ---- 3D 과녁 · 조준선 · 황금 과녁 ----
  const fkGroup = new THREE.Group();
  fkGroup.name = "freekick-group";
  fkGroup.visible = false;
  scene.add(fkGroup);
  function makeFkTargetMesh(def, isGolden) {
    const g = new THREE.Group();
    g.name = isGolden ? "fk-target-golden" : ("fk-target-" + def.id);
    g.position.set(FK_GOAL_PLANE_X, def.y, def.z || PITCH_Z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(def.r - 0.07, def.r, 36),
      new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.95, side: THREE.DoubleSide })
    );
    ring.rotation.y = -Math.PI / 2;
    ring.name = g.name + "-ring";
    g.add(ring);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(def.r - 0.07, 32),
      new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: isGolden ? 0.34 : 0.18, side: THREE.DoubleSide, depthWrite: false })
    );
    disc.rotation.y = -Math.PI / 2;
    disc.position.x = 0.005;
    disc.name = g.name + "-disc";
    g.add(disc);
    const canvas = document.createElement("canvas");
    canvas.width = 200; canvas.height = 110;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 200, 110);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "900 54px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
      ctx.lineWidth = 9; ctx.strokeStyle = "rgba(10, 14, 24, 0.88)";
      ctx.strokeText(def.label, 100, isGolden ? 42 : 56);
      ctx.fillStyle = isGolden ? "#ffe066" : "#ffffff";
      ctx.fillText(def.label, 100, isGolden ? 42 : 56);
      if (isGolden) {
        ctx.font = "900 30px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
        ctx.lineWidth = 7;
        ctx.strokeText("+2초", 100, 88);
        ctx.fillStyle = "#fff3c4";
        ctx.fillText("+2초", 100, 88);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    sp.scale.set(isGolden ? 0.74 : 0.62, isGolden ? 0.41 : 0.34, 1);
    sp.position.set(0.04, 0, 0);
    sp.renderOrder = 33;
    sp.name = g.name + "-label";
    g.add(sp);
    g.userData.targetDef = def;
    g.userData.isGolden = !!isGolden;
    g.userData.labelText = def.label;
    return g;
  }
  const fkTargetMeshes = {};
  FK_FIXED_ORDER.forEach(function (id) {
    const m = makeFkTargetMesh(FK_TARGETS[id], false);
    fkTargetMeshes[id] = m;
    fkGroup.add(m);
  });
  fkTargetMeshes.golden = makeFkTargetMesh(FK_GOLDEN, true);
  fkTargetMeshes.golden.position.z = freeKickGoldenZAt(0);
  fkGroup.add(fkTargetMeshes.golden);
  const fkReticle = new THREE.Group();
  fkReticle.name = "fk-reticle";
  const fkRetRing = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide }));
  fkRetRing.rotation.y = -Math.PI / 2;
  fkReticle.add(fkRetRing);
  const fkRetDot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), new THREE.MeshBasicMaterial({ color: 0xff4d5a, side: THREE.DoubleSide }));
  fkRetDot.rotation.y = -Math.PI / 2; fkRetDot.position.x = 0.012;
  fkReticle.add(fkRetDot);
  fkReticle.position.set(FK_GOAL_PLANE_X - 0.38, 0.82, PITCH_Z);
  fkGroup.add(fkReticle);

  // ---- v8.5: 🐑 3D 양 골키퍼 (골대 앞 x=9.25 · 좌우 왕복 · 선방 다이빙 · 프리킥 중에만 표시) ----
  const fkKeeper = new THREE.Group();
  fkKeeper.name = "fk-keeper";
  fkKeeper.position.set(FK_KEEPER_X, 0, freeKickKeeperZAt(Math.PI / 2));
  (function buildFkKeeper() {
    const woolMat = new THREE.MeshStandardMaterial({ color: 0xfdfbf4, roughness: 0.9 });
    const faceMat = new THREE.MeshStandardMaterial({ color: 0x3b3b46, roughness: 0.8 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55, emissive: 0x0b3b1f });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 });
    const jerseyMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7, side: THREE.DoubleSide });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), woolMat);
    body.scale.set(0.9, 1.12, 0.95); body.position.y = 0.56; body.name = "fk-keeper-body";
    fkKeeper.add(body);
    const jersey = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.3, 18, 1, true), jerseyMat);
    jersey.position.y = 0.5; jersey.name = "fk-keeper-jersey";
    fkKeeper.add(jersey);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 14), faceMat);
    head.position.set(-0.08, 1.02, 0); head.name = "fk-keeper-head";
    fkKeeper.add(head);
    const earL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), woolMat);
    earL.position.set(-0.02, 1.14, 0.22); earL.scale.set(0.7, 0.5, 1.1); earL.name = "fk-keeper-ear";
    fkKeeper.add(earL);
    const earR = earL.clone(); earR.position.z = -0.22; fkKeeper.add(earR);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), eyeMat);
    eyeL.position.set(-0.27, 1.06, 0.085); eyeL.name = "fk-keeper-eye"; fkKeeper.add(eyeL);
    const eyeR = eyeL.clone(); eyeR.position.z = -0.085; fkKeeper.add(eyeR);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.14, 16), capMat);
    cap.position.set(-0.06, 1.21, 0); cap.name = "fk-keeper-cap"; fkKeeper.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.24), capMat);
    brim.position.set(-0.22, 1.15, 0); brim.name = "fk-keeper-brim"; fkKeeper.add(brim);
    const gloveL = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), gloveMat);
    gloveL.position.set(-0.2, 0.78, 0.4); gloveL.scale.set(0.9, 1.15, 0.95); gloveL.name = "fk-keeper-glove-l";
    fkKeeper.add(gloveL);
    const gloveR = gloveL.clone(); gloveR.position.z = -0.4; gloveR.name = "fk-keeper-glove-r";
    fkKeeper.add(gloveR);
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.36, 8), woolMat);
    armL.position.set(-0.18, 0.72, 0.26); armL.rotation.x = 0.75; armL.name = "fk-keeper-arm-l";
    fkKeeper.add(armL);
    const armR = armL.clone(); armR.position.z = -0.26; armR.rotation.x = -0.75; fkKeeper.add(armR);
    fkKeeper.userData.isKeeper = true;
    fkKeeper.userData.halfW = FK_KEEPER_HALF_W;
    fkKeeper.userData.reachY = FK_KEEPER_REACH_Y;
    fkGroup.add(fkKeeper);
  })();

  const fkHold = { left: false, right: false, up: false, down: false };
  const freeKick = {
    active: false, phase: "idle", // idle | ready | flying | respawn | ended
    time: 0, extSec: 0, clock: 0, score: 0, shots: 0, hits: 0, saves: 0, misses: 0, streak: 0, maxCombo: 0,
    aimZ: PITCH_Z, aimY: FK_RESET_CENTER_Y,
    reticleZ: PITCH_Z, reticleY: FK_RESET_CENTER_Y, swayZ: 0, swayY: 0,
    aimResets: 0, lastAimReset: null, aimTouched: false,
    keeperPhase: Math.PI / 2, keeperZ: PITCH_Z, keeperSpeedMul: 1, keeperFrozen: false, keeperDiveT: 0, keeperDiveDir: 0,
    saveFrom: null,
    flightT: 0, flightDur: FK_FLIGHT_TIME, flightFrom: { x: 0, y: 0, z: 0 }, flightTo: { z: PITCH_Z, y: 0.98 },
    respawnT: 0, prev: null, lastResult: null, result: null
  };
  let fkRand = Math.random;   // v8.5: 슛 후 조준 자동 리셋용 난수 (테스트 훅에서 주입 가능)

  function setFreeKickAim(z, y) {
    if (typeof z === "number" && isFinite(z)) freeKick.aimZ = Math.max(FK_AIM_MIN_Z, Math.min(FK_AIM_MAX_Z, z));
    if (typeof y === "number" && isFinite(y)) freeKick.aimY = Math.max(FK_AIM_MIN_Y, Math.min(FK_AIM_MAX_Y, y));
    if (freeKick.active && freeKick.phase === "respawn") freeKick.aimTouched = true; // 리스폰 직전 선조준은 유지
    refreshFreeKickReticle();
    return { z: freeKick.aimZ, y: freeKick.aimY };
  }
  // v8.5: 기본 조준점 + 현재 스웨이 → 실제 레티클(화면) 위치 계산·반영
  function refreshFreeKickReticle() {
    const r = freeKickReticleAt(freeKick.clock, freeKick.streak, freeKick.aimZ, freeKick.aimY);
    freeKick.reticleZ = r.z; freeKick.reticleY = r.y;
    freeKick.swayZ = r.swayZ; freeKick.swayY = r.swayY;
    if (fkReticle) { fkReticle.position.z = r.z; fkReticle.position.y = r.y; }
    return r;
  }
  // v8.5: 슛 후 공 리스폰 때마다 기본 조준점을 골대 안쪽 안전 범위(중앙 ±0.85m · 높이 ±0.24m) 랜덤 오프셋으로 리셋 → 같은 자리 연타 방지
  function resetFreeKickAimForNextShot() {
    const z0 = PITCH_Z + (fkRand() * 2 - 1) * FK_RESET_RANGE_Z;
    const y0 = FK_RESET_CENTER_Y + (fkRand() * 2 - 1) * FK_RESET_RANGE_Y;
    freeKick.aimZ = Math.max(FK_AIM_MIN_Z, Math.min(FK_AIM_MAX_Z, z0));
    freeKick.aimY = Math.max(FK_AIM_MIN_Y, Math.min(FK_AIM_MAX_Y, y0));
    freeKick.aimResets += 1;
    freeKick.aimTouched = false;
    freeKick.lastAimReset = { z: Math.round(freeKick.aimZ * 1000) / 1000, y: Math.round(freeKick.aimY * 1000) / 1000 };
    refreshFreeKickReticle();
    return freeKick.lastAimReset;
  }
  // v8.5: 골키퍼 좌우 왕복 + 다이빙 타이머 (콤보 난이도 배율로 가속 · 콤보가 끊기면 1.0× 복귀)
  function updateFreeKickKeeper(dt) {
    const diff = freeKickDifficultyFor(freeKick.streak);
    freeKick.keeperSpeedMul = diff.keeperSpeed;
    if (!freeKick.keeperFrozen) {
      freeKick.keeperPhase += dt * diff.keeperSpeed * ((Math.PI * 2) / FK_KEEPER_PERIOD);
      freeKick.keeperZ = freeKickKeeperZAt(freeKick.keeperPhase);
    }
    if (freeKick.keeperDiveT > 0) freeKick.keeperDiveT = Math.max(0, freeKick.keeperDiveT - dt);
  }
  function updateFreeKickKeeperMesh() {
    if (!fkKeeper) return;
    let diveK = 0;
    if (freeKick.keeperDiveT > 0) {
      const p = 1 - Math.max(0, freeKick.keeperDiveT) / FK_KEEPER_DIVE_TIME;
      diveK = Math.sin(Math.min(1, p) * Math.PI);
    }
    const bob = Math.sin(freeKick.clock * 6.2) * 0.025;
    fkKeeper.position.set(FK_KEEPER_X, 0.02 + bob + diveK * 0.22, freeKick.keeperZ + freeKick.keeperDiveDir * diveK * 0.28);
    fkKeeper.rotation.x = freeKick.keeperDiveDir * diveK * 0.85;
    fkKeeper.scale.setScalar(1 + diveK * 0.06);
  }
  function updateFreeKickMeshes() {
    const gz = freeKickGoldenZAt(freeKick.clock);
    const diff = freeKickDifficultyFor(freeKick.streak);
    const ts = diff.targetScale;
    FK_FIXED_ORDER.forEach(function (id) {
      const m = fkTargetMeshes[id];
      if (m) m.scale.set(1, ts, ts);
    });
    if (fkTargetMeshes.golden) {
      fkTargetMeshes.golden.position.z = gz;
      const pulse = 1 + Math.sin(freeKick.clock * 7.5) * 0.07;
      fkTargetMeshes.golden.scale.set(1, pulse * ts, pulse * ts);
      fkTargetMeshes.golden.rotation.x = freeKick.clock * 1.6;
    }
    if (fkReticle) {
      const r = refreshFreeKickReticle();
      fkReticle.position.z = r.z;
      fkReticle.position.y = r.y;
      fkReticle.visible = freeKick.phase !== "flying" && freeKick.phase !== "ended";
    }
    updateFreeKickKeeperMesh();
  }
  function updateFreeKickHUD() {
    const tm = document.getElementById("fk-time");
    if (tm) tm.textContent = Math.max(0, freeKick.time).toFixed(1);
    const sc = document.getElementById("fk-score");
    if (sc) sc.textContent = String(freeKick.score);
    const cb = document.getElementById("fk-combo");
    if (cb) cb.textContent = "x" + freeKickMultiplierFor(freeKick.streak).toFixed(1);
    const st = document.getElementById("fk-streak");
    if (st) st.textContent = freeKick.streak + "연속";
    const ex = document.getElementById("fk-ext");
    if (ex) ex.textContent = "+" + freeKick.extSec + "초";
    // v8.5: 난이도 배지(x1.0 / x1.5 🔥 / x2.0 ⚡) + 선방 카운트
    const diff = freeKickDifficultyFor(freeKick.streak);
    const df = document.getElementById("fk-diff");
    if (df) df.textContent = diff.label + (diff.icon ? " " + diff.icon : "");
    const db = document.getElementById("fk-diff-badge");
    if (db) db.setAttribute("data-diff", diff.id);
    const sv = document.getElementById("fk-saves");
    if (sv) sv.textContent = String(freeKick.saves);
  }

  function startFreeKick() {
    if (!entered || photoMode) return false;
    if (freeKick.active) return false;
    if (sitting) standUp();
    closeModal("freekick-result-modal");
    closeMenu();
    freeKick.prev = {
      x: playerObj.root.position.x, y: playerObj.root.position.y, z: playerObj.root.position.z,
      rot: playerObj.root.rotation.y, camYaw: camYaw, camPitch: camPitch
    };
    freeKick.active = true;
    freeKick.phase = "ready";
    freeKick.time = FK_DURATION;
    freeKick.extSec = 0;
    freeKick.clock = 0;
    freeKick.score = 0; freeKick.shots = 0; freeKick.hits = 0; freeKick.saves = 0; freeKick.misses = 0; freeKick.streak = 0; freeKick.maxCombo = 0;
    freeKick.aimZ = PITCH_Z; freeKick.aimY = FK_RESET_CENTER_Y;
    freeKick.aimResets = 0; freeKick.lastAimReset = null; freeKick.aimTouched = false;
    freeKick.reticleZ = PITCH_Z; freeKick.reticleY = FK_RESET_CENTER_Y; freeKick.swayZ = 0; freeKick.swayY = 0;
    freeKick.keeperPhase = Math.PI / 2; freeKick.keeperZ = freeKickKeeperZAt(freeKick.keeperPhase);
    freeKick.keeperSpeedMul = 1; freeKick.keeperFrozen = false; freeKick.keeperDiveT = 0; freeKick.keeperDiveDir = 0;
    freeKick.saveFrom = null;
    freeKick.flightT = 0; freeKick.respawnT = 0;
    freeKick.lastResult = null; freeKick.result = null;
    // 유저·공을 골대 정면 슈팅 위치에 고정
    playerObj.root.position.set(FK_SHOT_X, 0, FK_SHOT_Z);
    pVy = 0; grounded = true; jumpsUsed = 0; flipTimer = 0; knockSelfT = 0; attackCooldown = 0;
    playerObj.root.rotation.y = Math.PI / 2; // +x (골대 방향)
    camYaw = -Math.PI / 2; camPitch = 0.36;
    const fkCam0 = freeKickCamPose();
    camera.position.set(fkCam0.x, fkCam0.y, fkCam0.z); // 즉시 프리킥 뷰로 전환 (v8.5.1: 와이드 화면은 살짝 당긴 카메라)
    document.getElementById("hud").classList.add("fk-playing"); // v8.5.1: 프리킥 중 일반 HUD 숨김(상단 스탯 바 + 하단 조작 필만 남겨 골대 가림 0)
    ballState.vx = 0; ballState.vz = 0; ballState.vy = 0;
    ball.position.set(FK_BALL_FEET.x, FK_BALL_FEET.y, FK_BALL_FEET.z);
    ball.rotation.set(0, 0, 0);
    ball.visible = true; ball.scale.setScalar(1);
    goalPending = false; goalTimer = 0; ballOutTimer = 0; ballOutWarned = false; ballPower = 0;
    fkGroup.visible = true;
    updateFreeKickMeshes();
    updateFreeKickHUD();
    const hud = document.getElementById("freekick-hud");
    if (hud) hud.classList.remove("hidden");
    const lb = document.getElementById("freekick-launch-btn");
    if (lb) { lb.textContent = "⏹ 프리킥 종료"; lb.classList.add("active"); }
    spawnRing(FK_BALL_FEET.x, 0.08, FK_BALL_FEET.z, 0xffe066, 0.5, 2.6, 0.5, 0.08);
    sfx("click");
    showToast("🎯 30초 프리킥 시작!");
    updateScoreboardVisibility();
    return true;
  }

  function shootFreeKick() {
    if (!freeKick.active || freeKick.phase !== "ready") return false;
    freeKick.phase = "flying";
    freeKick.flightT = 0;
    freeKick.flightDur = FK_FLIGHT_TIME;
    const b = ball.position;
    freeKick.flightFrom = { x: b.x, y: b.y, z: b.z };
    // v8.5: 슈팅 순간의 화면상 레티클 위치(기본 조준 + 스웨이) 그대로 날아간다 — 정직 판정
    const ret = refreshFreeKickReticle();
    freeKick.flightTo = { z: ret.z, y: ret.y };
    freeKick.shots += 1;
    attackTimer = ATTACK_ANIM;
    shakeTimer = 0.22; shakePower = 0.32;
    spawnRing(b.x + 0.2, 0.1, b.z, 0xffffff, 0.3, 1.7, 0.3, 0.07);
    spawnBurst(b.x + 0.2, 0.3, b.z, [0xffffff, 0xffe066, 0x93c5fd], 10, 0.1);
    spawnPopup(b.x, 1.15, b.z, "슛!", "combo");
    sfx("kick");
    updateFreeKickMeshes();
    updateFreeKickHUD();
    return true;
  }

  function judgeFreeKickShot() {
    const to = freeKick.flightTo;
    const impact = { x: FK_GOAL_PLANE_X, y: to.y, z: to.z };
    // v8.5: 골대 평면에 도달한 공이 골키퍼 히트박스(몸통+장갑) 안이면 선방! (과녁 판정보다 우선)
    const saved = freeKickKeeperSaves(to.z, to.y);
    const hit = saved ? null : freeKickTargetAt(to.z, to.y, freeKick.clock);
    let points = 0, mul = 1, golden = false, extended = 0;
    if (saved) {
      const kz = freeKick.keeperZ;
      freeKick.streak = 0; // 선방 → 연속 콤보 초기화 (난이도 1.0× 복귀)
      freeKick.saves += 1;
      freeKick.keeperDiveDir = (to.z - kz) >= -0.02 ? 1 : -1; // 동점(±0.02m)은 오른쪽(+1)으로
      freeKick.keeperDiveT = FK_KEEPER_DIVE_TIME;
      freeKick.saveFrom = { x: FK_KEEPER_X + 0.2, y: to.y, z: to.z };
      spawnBurst(FK_KEEPER_X + 0.15, to.y, to.z, [0xfef3c7, 0xffffff, 0x22c55e], 16, 0.11);
      spawnRing(FK_KEEPER_X + 0.2, to.y, to.z, 0x86efac, 0.3, 2.4, 0.42, 0.08);
      spawnPopup(impact.x - 0.2, impact.y + 0.55, impact.z, "🧤 선방!", "combo");
      sfx("save");
      freeKick.lastResult = {
        hit: false, saved: true, id: null, baseScore: 0, points: 0, mul: 1, golden: false, extended: 0, streak: 0,
        keeperZ: Math.round(kz * 1000) / 1000, saveZ: Math.round(to.z * 1000) / 1000
      };
    } else if (hit) {
      freeKick.streak += 1;
      freeKick.hits += 1;
      mul = freeKickMultiplierFor(freeKick.streak);
      points = Math.round(hit.score * mul);
      freeKick.score += points;
      golden = !!hit.golden;
      if (golden) {
        extended = Math.min(FK_GOLDEN_EXT_SEC, Math.max(0, FK_GOLDEN_EXT_CAP - freeKick.extSec));
        freeKick.extSec += extended;
        freeKick.time += extended;
      }
      freeKick.maxCombo = Math.max(freeKick.maxCombo, freeKick.streak);
      spawnBurst(impact.x, impact.y, impact.z, [hit.color || 0xffe066, 0xffffff, 0xffe066], golden ? 20 : 12, golden ? 0.13 : 0.1);
      spawnRing(impact.x, impact.y, impact.z, hit.color || 0xffe066, 0.25, golden ? 3.0 : 2.0, 0.45, 0.07);
      spawnPopup(impact.x - 0.2, impact.y + 0.35, impact.z, "+" + points + (mul > 1 ? " (x" + mul.toFixed(1) + ")" : ""), "gold");
      if (golden) spawnPopup(impact.x - 0.2, impact.y + 0.9, impact.z, "✨ 황금 과녁! " + (extended > 0 ? "+" + extended + "초" : "연장 한도"), "gold");
      else if (freeKick.streak >= FK_COMBO.m1At) spawnPopup(impact.x - 0.2, impact.y + 0.85, impact.z, "🔥 " + freeKick.streak + "연속 x" + mul.toFixed(1) + "!", "combo");
      sfx(golden ? "fanfare" : "goal");
      freeKick.lastResult = { hit: true, saved: false, id: hit.id, baseScore: hit.score, points: points, mul: mul, golden: golden, extended: extended, streak: freeKick.streak };
    } else {
      freeKick.streak = 0;
      freeKick.misses += 1;
      spawnBurst(impact.x, impact.y, impact.z, [0x94a3b8, 0xffffff], 6, 0.08);
      spawnPopup(impact.x - 0.2, impact.y + 0.35, impact.z, "빗나감…", "combo");
      sfx("click");
      freeKick.lastResult = { hit: false, saved: false, id: null, baseScore: 0, points: 0, mul: 1, golden: false, extended: 0, streak: 0 };
    }
    // 공은 과녁/장갑에 닿은 위치에 멈춰 있다가 0.5초 뒤 발 앞으로 자동 리스폰
    ball.position.set(impact.x, impact.y, impact.z);
    ball.visible = true;
    freeKick.phase = "respawn";
    freeKick.respawnT = 0;
    freeKick.aimTouched = false; // v8.5: 리스폰 때 조준 자동 리셋 대상
    updateFreeKickMeshes();
    updateFreeKickHUD();
    return freeKick.lastResult;
  }
  function respawnFreeKickBall() {
    ball.position.set(FK_BALL_FEET.x, FK_BALL_FEET.y, FK_BALL_FEET.z);
    ball.rotation.set(0, 0, 0);
    ballState.vx = 0; ballState.vz = 0; ballState.vy = 0;
    ball.visible = true;
    freeKick.phase = "ready";
    freeKick.saveFrom = null;
    // v8.5: 슛마다 조준점 자동 리셋 — 단, 리스폰 대기 중 유저가 직접 조준을 움직였으면 그 조준을 유지
    if (freeKick.aimTouched) freeKick.aimTouched = false;
    else resetFreeKickAimForNextShot();
    spawnRing(FK_BALL_FEET.x, 0.08, FK_BALL_FEET.z, 0x86efac, 0.25, 1.2, 0.3, 0.05);
    updateFreeKickMeshes();
    updateFreeKickHUD();
  }

  function tickFreeKick(dt) {
    if (!freeKick.active) return;
    freeKick.clock += dt;
    updateFreeKickKeeper(dt); // v8.5: 골키퍼 좌우 왕복(콤보 난이도 배율로 가속) · 다이빙 타이머
    // 조준 입력 (키 · 조이스틱 · HUD 버튼 홀드)
    let az = 0, ay = 0;
    if (keys["ArrowLeft"] || keys["KeyA"]) az -= 1;
    if (keys["ArrowRight"] || keys["KeyD"]) az += 1;
    if (keys["ArrowUp"] || keys["KeyW"]) ay += 1;
    if (keys["ArrowDown"] || keys["KeyS"]) ay -= 1;
    if (joyX) az += joyX;
    if (joyY) ay -= joyY;
    if (fkHold.left) az -= 1;
    if (fkHold.right) az += 1;
    if (fkHold.up) ay += 1;
    if (fkHold.down) ay -= 1;
    if (az || ay) {
      const m = Math.hypot(az, ay);
      const k = m > 1 ? 1 / m : 1;
      setFreeKickAim(freeKick.aimZ + az * k * FK_AIM_SPEED_Z * dt, freeKick.aimY + ay * k * FK_AIM_SPEED_Y * dt);
    }
    if (freeKick.phase === "flying") {
      freeKick.flightT += dt;
      const t = Math.min(1, freeKick.flightT / freeKick.flightDur);
      const f = freeKick.flightFrom, to = freeKick.flightTo;
      ball.position.x = f.x + (FK_GOAL_PLANE_X - f.x) * t;
      ball.position.z = f.z + (to.z - f.z) * t;
      ball.position.y = f.y + (to.y - f.y) * t + Math.sin(t * Math.PI) * 0.55;
      ball.rotation.x += dt * 16; ball.rotation.z -= dt * 9;
      if (t >= 1) judgeFreeKickShot();
    } else if (freeKick.phase === "respawn") {
      freeKick.respawnT += dt;
      // v8.5: 선방이면 공이 골키퍼 장갑에 튕겨 슈터 쪽으로 되돌아 나가는 연출 (0.5초 뒤 리스폰)
      if (freeKick.lastResult && freeKick.lastResult.saved && freeKick.saveFrom) {
        const k = Math.min(1, freeKick.respawnT / FK_RESPAWN_DELAY);
        const sf = freeKick.saveFrom;
        ball.position.x = sf.x - 2.4 * k;
        ball.position.y = Math.max(0.3, sf.y + Math.sin(k * Math.PI) * 0.55 - k * (sf.y - 0.44) * 0.6);
        ball.position.z = sf.z + freeKick.keeperDiveDir * 0.65 * k;
        ball.rotation.x -= dt * 20; ball.rotation.z += dt * 14;
      }
      if (freeKick.respawnT >= FK_RESPAWN_DELAY) respawnFreeKickBall();
    }
    // 타이머 (30초 + 황금 과녁 연장 최대 +10초)
    freeKick.time -= dt;
    if (freeKick.time <= 0) {
      freeKick.time = 0;
      endFreeKick("timeout");
      return;
    }
    updateFreeKickMeshes();
    updateFreeKickHUD();
  }

  function freeKickState() {
    const diff = freeKickDifficultyFor(freeKick.streak);
    return {
      active: freeKick.active, phase: freeKick.phase,
      time: Math.round(freeKick.time * 100) / 100, extSec: freeKick.extSec, clock: Math.round(freeKick.clock * 100) / 100,
      score: freeKick.score, shots: freeKick.shots, hits: freeKick.hits, saves: freeKick.saves, misses: freeKick.misses, streak: freeKick.streak, maxCombo: freeKick.maxCombo,
      comboMul: freeKickMultiplierFor(freeKick.streak),
      difficulty: { id: diff.id, label: diff.label, icon: diff.icon, mul: diff.mul, targetScale: diff.targetScale, keeperSpeed: diff.keeperSpeed, sway: diff.sway },
      targetScale: diff.targetScale,
      aimZ: Math.round(freeKick.aimZ * 1000) / 1000, aimY: Math.round(freeKick.aimY * 1000) / 1000,
      reticleZ: Math.round(freeKick.reticleZ * 1000) / 1000, reticleY: Math.round(freeKick.reticleY * 1000) / 1000,
      swayZ: Math.round(freeKick.swayZ * 1000) / 1000, swayY: Math.round(freeKick.swayY * 1000) / 1000,
      aimResets: freeKick.aimResets, lastAimReset: freeKick.lastAimReset ? Object.assign({}, freeKick.lastAimReset) : null,
      keeperZ: Math.round(freeKick.keeperZ * 1000) / 1000, keeperPhase: Math.round(freeKick.keeperPhase * 1000) / 1000,
      keeperSpeedMul: diff.keeperSpeed, keeperFrozen: !!freeKick.keeperFrozen, keeperDiveT: Math.round(freeKick.keeperDiveT * 1000) / 1000, keeperDiveDir: freeKick.keeperDiveDir,
      flightTo: { z: Math.round(freeKick.flightTo.z * 1000) / 1000, y: Math.round(freeKick.flightTo.y * 1000) / 1000 },
      goldenZ: Math.round(freeKickGoldenZAt(freeKick.clock) * 1000) / 1000,
      goldenY: FK_GOLDEN.y, goldenR: FK_GOLDEN.r,
      respawnT: Math.round(freeKick.respawnT * 100) / 100, lastResult: freeKick.lastResult ? Object.assign({}, freeKick.lastResult) : null,
      result: freeKick.result ? JSON.parse(JSON.stringify(freeKick.result)) : null
    };
  }

  // ---- 기록 · 랭킹 · 실시간 동기화 (profile.__v4.freeKick · broadcast "freekick" · 추가 SQL 없음) ----
  window.__REMOTE_FREEKICK__ = window.__REMOTE_FREEKICK__ || {};
  function normalizeFreeKickRecords(src) {
    src = (src && typeof src === "object") ? src : {};
    const num = function (v) { return (typeof v === "number" && isFinite(v) && v > 0) ? v : 0; };
    const d = (src.daily && typeof src.daily === "object") ? src.daily : {};
    return {
      bestScore: Math.floor(num(src.bestScore)),
      bestAt: Math.floor(num(src.bestAt)),
      plays: Math.floor(num(src.plays)),
      lastScore: Math.floor(num(src.lastScore)),
      lastPlayedAt: Math.floor(num(src.lastPlayedAt)),
      daily: { date: (typeof d.date === "string") ? d.date : "" }
    };
  }
  function mergeFreeKickRecords(a, b) {
    const x = normalizeFreeKickRecords(a), y = normalizeFreeKickRecords(b);
    const out = normalizeFreeKickRecords(null);
    if (y.bestScore > x.bestScore) { out.bestScore = y.bestScore; out.bestAt = y.bestAt; }
    else { out.bestScore = x.bestScore; out.bestAt = x.bestAt; }
    out.plays = Math.max(x.plays, y.plays);
    if (y.lastPlayedAt > x.lastPlayedAt) { out.lastScore = y.lastScore; out.lastPlayedAt = y.lastPlayedAt; }
    else { out.lastScore = x.lastScore; out.lastPlayedAt = x.lastPlayedAt; }
    out.daily.date = x.daily.date >= y.daily.date ? x.daily.date : y.daily.date;
    return out;
  }
  function freeKickCollectPlayers() {
    const map = new Map();
    const meKey = normNickKey(profile.name || "") || "me";
    function put(name, fkrec, isMe, pid) {
      const nm = String(name || "").trim().slice(0, 10);
      if (!nm) return;
      const key = isMe ? meKey : (normNickKey(nm) || pid || nm);
      const clean = normalizeFreeKickRecords(fkrec);
      const prev = map.get(key);
      if (prev) {
        prev.freeKick = mergeFreeKickRecords(prev.freeKick, clean);
        if (isMe) { prev.me = true; prev.name = profile.name || prev.name; }
      } else {
        map.set(key, { name: isMe ? (profile.name || "나") : nm, freeKick: clean, me: !!isMe, pid: pid || key });
      }
    }
    put(profile.name || "나", progress.freeKick, true, window.__CAMP_PID__ || "me");
    (window.__REMOTE_RANKINGS__ || []).forEach(function (row) {
      if (!row || typeof row !== "object") return;
      const prof = (row.profile && typeof row.profile === "object") ? row.profile : {};
      const v4 = (prof.__v4 && typeof prof.__v4 === "object") ? prof.__v4 : {};
      if (!v4.freeKick || typeof v4.freeKick !== "object") return;
      const nm = String(row.name || prof.name || "").trim();
      const sameMe = (row.player_id && row.player_id === window.__CAMP_PID__) || (meKey && normNickKey(nm) === normNickKey(profile.name || ""));
      put(nm, v4.freeKick, sameMe, row.player_id);
    });
    Object.keys(window.__REMOTE_FREEKICK__ || {}).forEach(function (pid) {
      const rec = window.__REMOTE_FREEKICK__[pid];
      if (!rec || !rec.freeKick) return;
      if (pid === window.__CAMP_PID__) return;
      const sameMe = normNickKey(rec.name || "") === normNickKey(profile.name || "");
      put(rec.name, rec.freeKick, sameMe, pid);
    });
    return map;
  }
  function freeKickLeaderboard() {
    const list = [];
    freeKickCollectPlayers().forEach(function (p) {
      const v = p.freeKick.bestScore;
      if (!(v > 0)) return;
      list.push({ name: p.name, value: v, display: v + "점", me: p.me, pid: p.pid, bestScore: v, plays: p.freeKick.plays });
    });
    list.sort(function (a, b) { return (b.value - a.value) || String(a.name).localeCompare(String(b.name)); });
    list.forEach(function (e, i) { e.rank = i + 1; });
    return list;
  }
  function freeKickMaxOther() {
    let max = 0;
    freeKickCollectPlayers().forEach(function (p) { if (p.me) return; const v = p.freeKick.bestScore; if (v > max) max = v; });
    return max;
  }
  function applyRemoteFreeKick(p) {
    if (!p || typeof p !== "object") return false;
    const pid = p.id || p.pid;
    if (!pid) return false;
    const fkIn = p.freeKick;
    if (!fkIn || typeof fkIn !== "object") return false;
    if (pid === window.__CAMP_PID__) return false;
    const nm = String(p.name || "").slice(0, 10) || "친구";
    const myNorm = normNickKey(profile.name || "");
    if (myNorm && normNickKey(nm) === myNorm) {
      progress.freeKick = mergeFreeKickRecords(progress.freeKick, fkIn);
      progress.freeKickBest = Math.max(progress.freeKickBest || 0, progress.freeKick.bestScore || 0);
      saveAll();
      return false;
    }
    const prev = window.__REMOTE_FREEKICK__[pid] || { name: nm, freeKick: normalizeFreeKickRecords(null) };
    window.__REMOTE_FREEKICK__[pid] = { name: nm, freeKick: mergeFreeKickRecords(prev.freeKick, fkIn), ts: Date.now() };
    return true;
  }
  // v8.4: 1위 탈환 자동 축하 로그는 채팅에만 (게시판 업로드 절대 없음)
  function announceFreeKickTakeover(msg) {
    addChatMessage({ kind: "boast", name: "시스템", text: msg, ts: Date.now() });
    if (typeof window.__CAMP_SEND_CHAT__ === "function") { try { window.__CAMP_SEND_CHAT__("시스템", msg, "boast"); } catch (e) {} }
    if (typeof window.__CAMP_SEND_SYSTEM__ === "function") { try { window.__CAMP_SEND_SYSTEM__(msg); } catch (e) {} }
    showToast(msg);
  }

  function renderFreeKickResult(result) {
    const scoreEl = document.getElementById("fk-result-score");
    if (scoreEl) scoreEl.textContent = result.score + "점";
    const st = document.getElementById("fk-result-stats");
    if (st) st.textContent = "명중 " + result.hits + " / 선방 " + result.saves + " / 빗나감 " + result.misses + " · 최대 콤보 " + result.maxCombo + "연속 · 최고 기록 " + result.newBest + "점";
    const rows = document.getElementById("fk-result-rows");
    if (rows) {
      const rew = result.reward;
      const mk = function (label, coins, xp, dim) {
        const parts = [];
        if (coins) parts.push("🪙 +" + coins);
        if (xp) parts.push("⭐ +" + xp + " XP");
        return '<div class="fk-result-row' + (dim ? " dim" : "") + '"><span>' + label + '</span><span class="fk-row-reward">' + (parts.length ? parts.join(" · ") : "—") + '</span></div>';
      };
      rows.innerHTML = [
        mk("기본 점수 보상 (" + result.score + "점)", rew.baseCoins, rew.baseXp, false),
        mk("일일 첫 판 보너스", rew.dailyCoins, 0, !result.dailyFirst),
        mk("개인 최고 기록(PB) 갱신", rew.pbCoins, rew.pbXp, !result.isPB),
        mk("1위 탈환", rew.tkCoins, rew.tkXp, !result.isTakeover)
      ].join("");
    }
    const total = document.getElementById("fk-result-total");
    if (total) total.textContent = "🪙 +" + result.reward.totalCoins + "코인 · ⭐ +" + result.gainedXp + " XP" + (result.xp2x ? " (XP 2배 적용)" : "");
    const m = document.getElementById("freekick-result-modal");
    if (m) m.classList.remove("hidden");
  }

  function endFreeKick(reason) {
    if (!freeKick.active) return null;
    freeKick.active = false;
    freeKick.phase = "ended";
    freeKick.keeperDiveT = 0; freeKick.keeperDiveDir = 0; freeKick.saveFrom = null;
    fkGroup.visible = false;
    fkHold.left = fkHold.right = fkHold.up = fkHold.down = false;
    const hud = document.getElementById("freekick-hud");
    if (hud) hud.classList.add("hidden");
    document.getElementById("hud").classList.remove("fk-playing"); // v8.5.1: 프리킥 종료 → 일반 HUD 복귀
    const lb = document.getElementById("freekick-launch-btn");
    if (lb) { lb.textContent = "🎯 30초 프리킥"; lb.classList.remove("active"); }
    // 유저·공 고정 해제 → 일반 축구 모드 복귀
    const prev = freeKick.prev;
    if (prev) {
      playerObj.root.position.set(prev.x, prev.y || 0, prev.z);
      playerObj.root.rotation.y = prev.rot;
      camYaw = prev.camYaw; camPitch = prev.camPitch;
    }
    pVy = 0; grounded = true; jumpsUsed = 0; knockSelfT = 0;
    ball.position.set(0, 0.44, PITCH_Z);
    ball.rotation.set(0, 0, 0);
    ballState.vx = 0; ballState.vz = 0; ballState.vy = 0;
    ball.visible = true;
    ballResetCooldown = 0.4; ballOutTimer = 0; ballOutWarned = false; ballPower = 0;
    freeKick.prev = null;
    // ---- 보상 계산 ----
    const fkrec = progress.freeKick;
    const todayK = getKstDateKey();
    const dailyFirst = fkrec.daily.date !== todayK;
    const prevBest = fkrec.bestScore || 0;
    const isPB = freeKick.score > 0 && freeKick.score > prevBest;
    const maxOther = isPB ? freeKickMaxOther() : 0;
    const isTakeover = isPB && freeKick.score > maxOther;
    const rew = computeFreeKickRewards(freeKick.score, { dailyFirst: dailyFirst, isPB: isPB, isTakeover: isTakeover });
    const xp2x = isXp2xActive();
    const coinsBefore = progress.coins;
    progress.coins += rew.totalCoins;
    const gainedXp = grantXP(rew.totalXpBase);
    fkrec.plays += 1;
    fkrec.lastScore = freeKick.score;
    fkrec.lastPlayedAt = Date.now();
    if (dailyFirst) fkrec.daily.date = todayK;
    if (isPB) { fkrec.bestScore = freeKick.score; fkrec.bestAt = Date.now(); }
    progress.freeKickBest = Math.max(progress.freeKickBest || 0, fkrec.bestScore || 0);
    saveAll();
    updateHUD();
    const nick = (profile.name || "캠퍼").slice(0, 10);
    let takeoverMsg = "";
    if (isTakeover) {
      takeoverMsg = "🚨 [" + nick + "]님이 30초 프리킥 1위를 탈환했습니다! (" + freeKick.score + "점)";
      announceFreeKickTakeover(takeoverMsg);
    }
    if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
    if (typeof window.__CAMP_SEND_FREEKICK__ === "function") { try { window.__CAMP_SEND_FREEKICK__(); } catch (e) {} }
    const result = {
      reason: reason || "timeout",
      score: freeKick.score, hits: freeKick.hits, saves: freeKick.saves, misses: freeKick.misses, shots: freeKick.shots, maxCombo: freeKick.maxCombo, extSec: freeKick.extSec,
      dailyFirst: dailyFirst, isPB: isPB, isTakeover: isTakeover, prevBest: prevBest, newBest: fkrec.bestScore, maxOther: maxOther,
      reward: rew, gainedXp: gainedXp, xp2x: xp2x, coinsBefore: coinsBefore, coinsAfter: progress.coins, takeoverMsg: takeoverMsg
    };
    freeKick.result = result;
    if (reason !== "exit" && reason !== "move") renderFreeKickResult(result);
    else if (reason === "move") showToast("🎯 프리킥 종료 · " + freeKick.score + "점");
    updateFreeKickHUD();
    updateScoreboardVisibility();
    return result;
  }

  // ---- 프리킥 UI 버튼/입력 ----
  document.getElementById("freekick-launch-btn").addEventListener("click", function () {
    if (freeKick.active) endFreeKick("manual"); else startFreeKick();
  });
  document.getElementById("fk-shoot-btn").addEventListener("click", function () { shootFreeKick(); });
  document.getElementById("fk-stop-btn").addEventListener("click", function () { endFreeKick("manual"); });
  document.getElementById("freekick-retry-btn").addEventListener("click", function () { closeModal("freekick-result-modal"); startFreeKick(); });
  document.getElementById("freekick-close-btn").addEventListener("click", function () { closeModal("freekick-result-modal"); });
  function bindFkAimBtn(id, dir) {
    const b = document.getElementById(id);
    if (!b) return;
    b.addEventListener("click", function () {
      if (!freeKick.active) return;
      if (dir === "left") setFreeKickAim(freeKick.aimZ - 0.4, freeKick.aimY);
      else if (dir === "right") setFreeKickAim(freeKick.aimZ + 0.4, freeKick.aimY);
      else if (dir === "up") setFreeKickAim(freeKick.aimZ, freeKick.aimY + 0.22);
      else if (dir === "down") setFreeKickAim(freeKick.aimZ, freeKick.aimY - 0.22);
    });
    b.addEventListener("pointerdown", function (e) { if (e && e.preventDefault) e.preventDefault(); fkHold[dir] = true; b.classList.add("held"); });
    const up = function () { fkHold[dir] = false; b.classList.remove("held"); };
    b.addEventListener("pointerup", up);
    b.addEventListener("pointerleave", up);
    b.addEventListener("pointercancel", up);
  }
  bindFkAimBtn("fk-aim-left", "left");
  bindFkAimBtn("fk-aim-right", "right");
  bindFkAimBtn("fk-aim-up", "up");
  bindFkAimBtn("fk-aim-down", "down");
  function pitchGateState() {
    return {
      x: 0, z: FENCE_Z_N, gapHalf: FENCE_NORTH_GAP, postX: PITCH_GATE_POST_X, height: PITCH_GATE_HEIGHT,
      pillarCount: pitchGatePillars.length,
      signText: pitchGateSign.userData.text, signSubText: pitchGateSign.userData.subText, signVisible: pitchGateSign.visible,
      stoneCount: pitchSteppingStones.length,
      stoneMinZ: pitchSteppingStones.length ? pitchSteppingStones[0].position.z : null,
      stoneMaxZ: pitchSteppingStones.length ? pitchSteppingStones[pitchSteppingStones.length - 1].position.z : null,
      groupVisible: pitchGateGroup.visible,
      collidersAdded: 0
    };
  }

  // ---- 팀 스코어보드 · 경기 목표 · 승리 연출 & GOAL! 배너 ----
  let matchWinner = null;
  function matchTargetName(t) { return t === 3 ? "선착순 3골" : t === 0 ? "자유 모드" : "선착순 5골"; }
  function updateMatchTargetUI() {
    const t = [0, 3, 5].indexOf(progress.matchTarget) >= 0 ? progress.matchTarget : 5;
    [0, 3, 5].forEach(function (v) {
      const b = document.getElementById("match-target-" + v);
      if (b) b.classList.toggle("active", v === t);
    });
    const lbl = document.getElementById("menu-match-target-label");
    if (lbl) lbl.textContent = "경기 목표: " + matchTargetName(t);
  }
  function updateTeamHUD() {
    const a = document.getElementById("team-a-score"), b = document.getElementById("team-b-score");
    if (a) a.textContent = progress.teamScores.A;
    if (b) b.textContent = progress.teamScores.B;
    updateMatchTargetUI();
  }
  function broadcastTeamScores() {
    if (typeof window.__CAMP_SEND_TEAM__ === "function") {
      try { window.__CAMP_SEND_TEAM__(); } catch (e) {}
    }
  }
  function addTeamScore(team, n) {
    if (!TEAMS[team]) return;
    progress.teamScores[team] += (n || 1);
    saveAll();
    updateTeamHUD();
    broadcastTeamScores();
  }
  function setMatchTarget(t, skipBroadcast) {
    if ([0, 3, 5].indexOf(t) < 0) return;
    progress.matchTarget = t;
    saveAll();
    updateMatchTargetUI();
    if (!skipBroadcast) broadcastTeamScores();
    showToast("🎯 경기 목표: " + matchTargetName(t));
    // 이미 목표를 넘긴 점수가 있고 아직 승리 선언 전이면 즉시 판정
    if (t > 0 && !matchWinner) {
      if (progress.teamScores.A >= t) declareMatchWinner("A", false);
      else if (progress.teamScores.B >= t) declareMatchWinner("B", false);
    }
  }
  function cycleMatchTarget() {
    const order = [5, 3, 0];
    const i = order.indexOf(progress.matchTarget);
    setMatchTarget(order[(i + 1) % order.length]);
  }
  function showVictoryBanner(team) {
    const el = document.getElementById("victory-banner");
    if (!el) return;
    const tm = TEAMS[team] || TEAMS.A;
    const main = document.getElementById("victory-banner-main");
    const sub = document.getElementById("victory-banner-sub");
    if (main) main.textContent = "🏆 " + tm.name + " 승리! (" + progress.teamScores.A + " : " + progress.teamScores.B + ")";
    if (sub) sub.textContent = "— " + matchTargetName(progress.matchTarget);
    el.classList.remove("hidden");
    el.classList.add("show");
  }
  function hideVictoryBanner() {
    const el = document.getElementById("victory-banner");
    if (!el) return;
    el.classList.remove("show");
    el.classList.add("hidden");
  }
  function spawnVictoryFireworks() {
    // 양쪽 골대 + 경기장 중앙·코너 대형 폭죽
    const spots = [
      [-PITCH_HALF_W, 2.6, PITCH_Z], [PITCH_HALF_W, 2.6, PITCH_Z],
      [-PITCH_HALF_W * 0.5, 3.4, PITCH_Z - 2], [PITCH_HALF_W * 0.5, 3.4, PITCH_Z + 2],
      [0, 4.2, PITCH_Z], [0, 3.0, PITCH_Z - 4], [0, 3.0, PITCH_Z + 4]
    ];
    spots.forEach(function (s) {
      spawnFirework(s[0], s[1], s[2]);
      spawnBurst(s[0], s[1] - 0.3, s[2], [0xffe066, 0xffffff, 0xff7a6b, 0x5ab2ff, 0x52d1a0], 22, 0.14);
    });
    spawnRing(0, 0.12, PITCH_Z, 0xffe066, 1.0, 14.0, 1.1, 0.16);
    spawnRing(-PITCH_HALF_W, 0.12, PITCH_Z, TEAMS.A.colorHex, 0.8, 5.0, 0.9, 0.12);
    spawnRing(PITCH_HALF_W, 0.12, PITCH_Z, TEAMS.B.colorHex, 0.8, 5.0, 0.9, 0.12);
  }
  function declareMatchWinner(team, broadcast) {
    if (!TEAMS[team]) return false;
    if (matchWinner) return false;
    const target = progress.matchTarget;
    if (!(target > 0)) return false;
    if (progress.teamScores[team] < target) return false;
    matchWinner = team;
    const gb = document.getElementById("goal-banner");
    if (gb) { gb.classList.remove("show"); gb.classList.add("hidden"); }
    showVictoryBanner(team);
    spawnVictoryFireworks();
    const text = "🏆 " + TEAMS[team].name + " 승리! (" + progress.teamScores.A + " : " + progress.teamScores.B + ") — " + matchTargetName(target) + " 🎉";
    addChatMessage({ kind: "system", name: "시스템", text: text, ts: Date.now() });
    showToast(text);
    if (broadcast !== false && typeof window.__CAMP_SEND_MATCH_WIN__ === "function") {
      try { window.__CAMP_SEND_MATCH_WIN__({ team: team, A: progress.teamScores.A, B: progress.teamScores.B, target: target }); } catch (e) {}
    }
    return true;
  }
  function applyRemoteMatchWin(p) {
    if (!p || typeof p !== "object") return false;
    const team = p.team === "B" ? "B" : p.team === "A" ? "A" : null;
    if (!team) return false;
    if (typeof p.A === "number" && isFinite(p.A)) progress.teamScores.A = Math.max(0, Math.floor(p.A));
    if (typeof p.B === "number" && isFinite(p.B)) progress.teamScores.B = Math.max(0, Math.floor(p.B));
    if ([0, 3, 5].indexOf(p.target) >= 0 && p.target !== progress.matchTarget) {
      progress.matchTarget = p.target;
      updateMatchTargetUI();
    }
    saveAll();
    updateTeamHUD();
    if (matchWinner) return false;
    return declareMatchWinner(team, false);
  }
  function startNextMatch() {
    progress.teamScores.A = 0; progress.teamScores.B = 0;
    matchWinner = null;
    hideVictoryBanner();
    saveAll();
    updateTeamHUD();
    if (goalPending) { goalPending = false; goalTimer = 0; ball.visible = true; }
    resetBallAfterGoal();
    addChatMessage({ kind: "system", name: "시스템", text: "🔁 새 판 시작! A팀 0 : 0 B팀 · 목표: " + matchTargetName(progress.matchTarget), ts: Date.now() });
    broadcastTeamScores();
    showToast("🔁 새 판 시작! 0 : 0 · 목표: " + matchTargetName(progress.matchTarget));
  }
  document.getElementById("victory-next-btn").addEventListener("click", startNextMatch);

  // v5.2: Reset 버튼 → 자체 HTML 확인 모달 (네이티브 confirm/prompt 미사용)
  function openResetConfirm() {
    const sc = document.getElementById("reset-confirm-score");
    if (sc) sc.textContent = progress.teamScores.A + " : " + progress.teamScores.B;
    const m = document.getElementById("reset-confirm-modal");
    if (m) m.classList.remove("hidden");
  }
  function closeResetConfirm() {
    const m = document.getElementById("reset-confirm-modal");
    if (m) m.classList.add("hidden");
  }
  function confirmResetScores() {
    closeResetConfirm();
    resetTeamScores();
  }
  function resetTeamScores() {
    progress.teamScores.A = 0; progress.teamScores.B = 0;
    matchWinner = null;
    hideVictoryBanner();
    saveAll();
    updateTeamHUD();
    broadcastTeamScores();
    showToast("🧹 A팀 vs B팀 스코어를 초기화했어요!");
  }
  document.getElementById("team-reset-btn").addEventListener("click", openResetConfirm);
  // v6.0: 메뉴의 '팀 스코어 초기화' 항목 제거 — 스코어보드 옆 Reset 버튼으로만 진입
  document.getElementById("reset-confirm-cancel").addEventListener("click", closeResetConfirm);
  document.getElementById("reset-confirm-ok").addEventListener("click", confirmResetScores);
  document.getElementById("match-target-3").addEventListener("click", function () { setMatchTarget(3); });
  document.getElementById("match-target-5").addEventListener("click", function () { setMatchTarget(5); });
  document.getElementById("match-target-0").addEventListener("click", function () { setMatchTarget(0); });
  const menuMatchTargetBtn = document.getElementById("menu-match-target-btn");
  if (menuMatchTargetBtn) menuMatchTargetBtn.addEventListener("click", cycleMatchTarget);
  if (teamScoreboardEl) {
    teamScoreboardEl.addEventListener("click", function (e) {
      if (e && e.target && (e.target.id === "team-reset-btn" || String(e.target.id || "").indexOf("match-target") === 0)) return;
      teamScoreboardEl.classList.toggle("show-reset");
    });
  }
  // v8.4: 스코어보드는 축구장 구역(울타리 + 여유 마진 1.5m) 안으로 진입했을 때만 부드럽게 페이드인 / 밖이면 페이드아웃
  function inPitchZone(px, pz) {
    return px >= FIELD_BOUNDS.minX && px <= FIELD_BOUNDS.maxX && pz >= FIELD_BOUNDS.minZ && pz <= FIELD_BOUNDS.maxZ;
  }
  let lastScoreboardVisible = null;
  function updateScoreboardVisibility() {
    if (!teamScoreboardEl) return;
    let show = false;
    if (entered && !photoMode) {
      const px = playerObj.root.position.x, pz = playerObj.root.position.z;
      show = inPitchZone(px, pz);
    }
    if (show !== lastScoreboardVisible) {
      lastScoreboardVisible = show;
      teamScoreboardEl.classList.toggle("visible", show);
      teamScoreboardEl.setAttribute("aria-hidden", show ? "false" : "true");
      const flb = document.getElementById("freekick-launch-btn");
      if (flb) flb.classList.toggle("visible", show);
      if (freekickKeycapEl) freekickKeycapEl.classList.toggle("visible", show);
      if (!show) teamScoreboardEl.classList.remove("show-reset");
    }
  }
  // v8.4: ⚽ 축구장 바로가기 — 입구 앞으로 즉시 텔레포트 + 카메라가 골대/필드(+x) 방향을 향하도록
  function jumpToPitchEntrance() {
    if (!entered) return false;
    if (typeof freeKick !== "undefined" && freeKick && freeKick.active) endFreeKick("move");
    if (sitting) standUp();
    closeMenu();
    playerObj.root.position.set(PITCH_ENTRANCE.x, 0, PITCH_ENTRANCE.z);
    pVy = 0; grounded = true; jumpsUsed = 0; flipTimer = 0; knockSelfT = 0;
    playerObj.root.rotation.y = Math.PI / 2; // +x (골대·필드 방향)
    camYaw = -Math.PI / 2; camPitch = 0.42;
    spawnRing(PITCH_ENTRANCE.x, 0.08, PITCH_ENTRANCE.z, 0x86efac, 0.5, 2.4, 0.55, 0.09);
    spawnBurst(PITCH_ENTRANCE.x, 0.9, PITCH_ENTRANCE.z, [0x86efac, 0xffe066, 0xffffff], 12, 0.1);
    sfx("click");
    showToast("⚽ 축구장 입구로 이동했어요!");
    updateScoreboardVisibility();
    return true;
  }
  function showGoalBanner(mainText, subText) {
    const el = document.getElementById("goal-banner");
    const m = document.getElementById("goal-banner-main");
    const s = document.getElementById("goal-banner-sub");
    if (!el) return;
    if (m) m.textContent = mainText || "GOAL!";
    if (s) s.textContent = subText || "";
    el.classList.remove("hidden");
    el.classList.add("show");
    if (goalBannerTimer) clearTimeout(goalBannerTimer);
    goalBannerTimer = setTimeout(function () {
      el.classList.remove("show");
      el.classList.add("hidden");
      goalBannerTimer = null;
    }, 2200);
  }

  // Contextual interaction near spots
  let activeContextAction = null;
  let activeContextId = null;
  let activeContextDist = 0;
  // v8.6: 근접 시설 판정(우선순위 체인) — 화면 컨텍스트 버튼과 F 키 스마트 통합 상호작용이 공유
  // v8.7: 활성 중인 ✨ 황금 보물상자가 3.6m 안에 있으면 최우선으로 개봉 컨텍스트를 반환
  function computeContextAt(npx, npz) {
    if (chestState.active && !chestState.claimed) {
      const dChest = Math.hypot(npx - chestState.x, npz - chestState.z);
      if (dChest < CHEST_INTERACT_RADIUS) return { id: "chest", text: "✨ 황금 보물상자 열기!", action: function () { claimTreasureChest("context"); }, dist: dChest };
    }
    const dFire = Math.hypot(npx, npz);
    if (dFire < 4.9) {
      if (sitting) return { id: "campfire", text: "🚶 일어나기", action: function () { standUp(); }, dist: dFire };
      return { id: "campfire", text: "🔥 불멍 앉기", action: function () { toggleSit(); }, dist: dFire };
    }
    const dChop = Math.hypot(npx - chopSpot.x, npz - chopSpot.z);
    if (dChop < 2.8) return { id: "chop", text: "🪓 장작 패기 시작", action: function () { openChopModal(); }, dist: dChop };
    const dFish = Math.hypot(npx - dockPos.x, npz - dockPos.z);
    if (dFish < 3.0) return { id: "fish", text: "🎣 연못 낚시하기", action: function () { updateFishUI(); resetFishState(); openModal("fish-modal"); }, dist: dFish };
    const dBoard = Math.hypot(npx - boardSpot.x, npz - boardSpot.z);
    if (dBoard < 2.9) return { id: "board", text: "📋 게시판 열기", action: function () { renderNotes(); openModal("board-modal"); }, dist: dBoard };
    const dShop = Math.hypot(npx - shopSpot.x, npz - shopSpot.z);
    if (dShop < 2.9) return { id: "shop", text: "🛒 소품 상점 열기", action: function () { renderShop(); openModal("shop-modal"); }, dist: dShop };
    const dTrain = Math.hypot(npx - trainCenter.x, npz - trainCenter.z);
    if (dTrain < 4.2) return { id: "train", text: "🥊 허수아비·샌드백 공격!", action: function () { doAttack(); }, dist: dTrain };
    const dArcade = Math.hypot(npx - arcadeHubSpot.x, npz - arcadeHubSpot.z);
    if (dArcade < ARCADE_HUB_INTERACT_RADIUS) return { id: "arcade", text: "🕹️ 미니게임 허브", action: function () { openArcadeHubFromWorld(); }, dist: dArcade };
    const dLucky = Math.hypot(npx - lottoBoothSpot.x, npz - lottoBoothSpot.z);
    if (dLucky < LOTTO_BOOTH_INTERACT_RADIUS) return { id: "lucky", text: "🍀 럭키 캠프", action: function () { openLuckyCampBoothFromWorld(); }, dist: dLucky };
    return null;
  }
  contextBtn.addEventListener("click", function () {
    if (activeContextAction) activeContextAction();
  });

  // =========================================================
  // 18-D. v8.6: F 키 스마트 통합 상호작용
  //   · 근접 시설 컨텍스트 버튼(모닥불 제외) > 내 텐트 레벨업 플로팅 > 축구장 프리킥 > 불넣기(doAddLog)
  //   · 입력창 포커스 · 모달/채팅/메뉴 열림 · 프리킥 진행 중에는 동작하지 않음
  // =========================================================
  const SMART_MODAL_IDS = ["board-modal", "chop-modal", "fish-modal", "codex-modal", "shop-modal", "rank-modal", "variant-celebrate-modal", "reset-confirm-modal", "freekick-result-modal", "bet-modal", "dice-modal", "ladder-modal", "quiz-modal", "daily-mission-modal", "arcade-modal", "games-modal", "settle-notice-modal", "quiz-invite-modal"];
  function isAnyBlockingModalOpen() {
    for (let i = 0; i < SMART_MODAL_IDS.length; i++) {
      const el = document.getElementById(SMART_MODAL_IDS[i]);
      if (el && !el.classList.contains("hidden")) return true;
    }
    return false;
  }
  function isTypingElement(el) {
    if (!el) return false;
    const tag = String(el.tagName || "").toUpperCase();
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable === true;
  }
  function isNearMyTentAt(npx, npz) {
    const yd = (typeof yards !== "undefined" && yards && yards[2]) ? yards[2] : null;
    if (!yd) return false;
    return Math.hypot(npx - yd.cx, npz - yd.cz) < 4.9 || Math.hypot(npx - tentCoords[2].x, npz - tentCoords[2].z) < 3.6;
  }
  function canSmartInteract() {
    if (!entered || photoMode) return false;
    if (isTypingElement(document.activeElement)) return false;
    if (isAnyBlockingModalOpen()) return false;
    if (typeof freeKick !== "undefined" && freeKick && freeKick.active) return false;
    if (chatOpen || isMenuOpen()) return false;
    return true;
  }
  function currentInteractTarget() {
    if (!entered || photoMode) return null;
    const npx = playerObj.root.position.x, npz = playerObj.root.position.z;
    const ctx = computeContextAt(npx, npz);
    if (ctx && ctx.id !== "campfire") {
      return { id: ctx.id, source: "context", label: ctx.text, dist: Math.round(ctx.dist * 1000) / 1000, action: ctx.action };
    }
    const tentBtn = document.getElementById("tent-upgrade-float-btn");
    if (isNearMyTentAt(npx, npz)) {
      const yd = yards[2], tc = tentCoords[2];
      const d = Math.min(Math.hypot(npx - yd.cx, npz - yd.cz), Math.hypot(npx - tc.x, npz - tc.z));
      return { id: "tent", source: "tent", label: (tentBtn && tentBtn.textContent) || "⬆️ 텐트 업그레이드", dist: Math.round(d * 1000) / 1000, action: function () { upgradeTent(); } };
    }
    if (inPitchZone(npx, npz) && !(typeof freeKick !== "undefined" && freeKick && freeKick.active)) {
      const flb = document.getElementById("freekick-launch-btn");
      return { id: "freekick", source: "pitch", label: (flb && flb.textContent) || "🎯 30초 프리킥", dist: 0, action: function () { startFreeKick(); } };
    }
    return { id: "campfire", source: "default", label: "🔥 불넣기", dist: Math.round(Math.hypot(npx, npz) * 1000) / 1000, action: function () { doAddLog(); } };
  }
  function pressSmartInteract() {
    if (!canSmartInteract()) return { ok: false, blocked: true, id: null, source: null };
    const target = currentInteractTarget();
    if (!target) return { ok: false, blocked: false, id: null, source: null };
    try { target.action(); } catch (e) {}
    return { ok: true, blocked: false, id: target.id, source: target.source, label: target.label };
  }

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

  function resetBallToCenter() {
    ball.position.set(0, 0.6, PITCH_Z);
    ballState.vx = 0; ballState.vz = 0; ballState.vy = 0;
    ballResetCooldown = 0.6;
    ballOutTimer = 0; ballOutWarned = false; ballPower = 0;
    ball.visible = true;
    spawnRing(0, 0.08, PITCH_Z, 0xffe066, 0.6, 3.6, 0.75, 0.1);
    spawnRing(0, 0.08, PITCH_Z, 0xffffff, 0.5, 2.1, 0.5, 0.07);
    spawnBurst(0, 0.7, PITCH_Z, [0xffe066, 0xffffff, 0x5ab2ff], 14, 0.1);
    spawnPopup(0, 1.9, PITCH_Z, "센터로 복귀!", "gold");
    showToast("⚽ 축구공이 축구장 밖으로 나가서 센터로 자동 복귀!");
  }
  function resetBallAfterGoal() {
    ball.position.set(0, 1.2, PITCH_Z);
    ballState.vx = 0; ballState.vz = 0; ballState.vy = 2.0;
    ballResetCooldown = 0.6;
    ballOutTimer = 0; ballOutWarned = false; ballPower = 0;
    ball.visible = true;
    spawnRing(0, 0.08, PITCH_Z, 0x86efac, 0.6, 3.0, 0.6, 0.09);
    spawnPopup(0, 1.9, PITCH_Z, "센터 리스폰!", "gold");
    showToast("⚽ 공이 축구장 중앙으로 리스폰됐어요!");
  }
  function onGoal(side) {
    // side: -1 = 왼쪽 골대(A팀 골대 · 빨강) / +1 = 오른쪽 골대(B팀 골대 · 파랑)
    const team = side < 0 ? "A" : "B";
    progress.goals += 1;
    progress.coins += 15;
    const goalXp = grantXP(20);
    progress.teamScores[team] += 1;
    saveAll(); updateHUD(); updateTeamHUD();
    checkTitles();
    const scorer = (ballLastKicker && ballLastKicker.name) ? ballLastKicker.name : (profile.name || "캠퍼");
    showGoalBanner("GOAL! " + scorer, TEAMS[team].name + " +1  ·  " + progress.teamScores.A + " : " + progress.teamScores.B);
    const gx = side * PITCH_HALF_W;
    spawnFirework(gx + side * 0.4, 2.2, PITCH_Z);
    spawnBurst(gx + side * 0.4, 2.0, PITCH_Z, [TEAMS[team].colorHex, 0xffe066, 0xffffff, 0x5ab2ff], 18, 0.12);
    spawnRing(gx, 0.1, PITCH_Z, TEAMS[team].colorHex, 0.6, 4.2, 0.8, 0.12);
    showToast("⚽ GOAL!! " + scorer + " · " + TEAMS[team].name + " +1 · 🪙+15 · +" + goalXp + "XP 🎉");
    sfx("goal");
    addChatMessage({ kind: "system", name: "시스템", text: "⚽ GOAL! " + scorer + " · " + TEAMS[team].name + " +1 (" + progress.teamScores.A + " : " + progress.teamScores.B + ")", ts: Date.now() });
    broadcastTeamScores();
    if (typeof window.__CAMP_SEND_GOAL__ === "function") {
      try { window.__CAMP_SEND_GOAL__(scorer, team); } catch (e) {}
    }
    // v5.2: 선착순 3골 / 5골 목표 도달 시 승리 배너 + 대형 폭죽 + 시스템 로그 + broadcast
    declareMatchWinner(team, true);
    goalPending = true; goalTimer = 2.0;
    ballState.vx *= 0.25; ballState.vz *= 0.25;
    ball.visible = false;
    ballPower = 0;
  }
  function knockPlayerFromBall() {
    const sp = Math.hypot(ballState.vx, ballState.vz) || 1;
    knockSelfT = 1.0;
    knockSelfVx = (ballState.vx / sp) * 7.5;
    knockSelfVz = (ballState.vz / sp) * 7.5;
    selfKnockCd = 1.2;
    const p = playerObj.root.position;
    spawnBurst(p.x, 1.2, p.z, [0xffe066, 0xffffff, 0xffd166], 12, 0.1);
    spawnRing(p.x, 0.1, p.z, 0xffe066, 0.4, 2.2, 0.45, 0.08);
    spawnPopup(p.x, 2.0, p.z, "💫 띵~!", "combo");
    ballState.vx *= -0.3; ballState.vz *= -0.3; ballState.vy = 2.4;
    ballPower = 0;
    showToast("⚽ 앙! 공에 맞아서 빙글빙글 💫");
  }
  function knockNpc(o) {
    const sp = Math.hypot(ballState.vx, ballState.vz) || 1;
    o.knockT = 1.0; o.knockCd = 1.1;
    o.knockVx = (ballState.vx / sp) * 6.5; o.knockVz = (ballState.vz / sp) * 6.5;
    o.knockSpinBase = o.m.root.rotation.y;
    spawnBurst(o.d.x, 1.3, o.d.z, [0xffe066, 0xffffff, 0xffd166], 12, 0.1);
    spawnRing(o.d.x, 0.1, o.d.z, 0xffe066, 0.4, 2.0, 0.45, 0.08);
    spawnPopup(o.d.x, 2.0, o.d.z, "💫 빙글!", "combo");
    ballState.vx *= -0.35; ballState.vz *= -0.35; ballState.vy = 2.0;
    ballPower = 0;
    showToast("💫 " + o.d.name + "가 공에 맞아서 빙글빙글!");
  }

  function applyPhotoCamera() {
    if (photoView === "tent") {
      const tc = tentCoords[2], yd = yards[2];
      let ddx = yd.cx - tc.x, ddz = yd.cz - tc.z;
      const dl = Math.hypot(ddx, ddz) || 1; ddx /= dl; ddz /= dl;
      camera.position.set(tc.x + ddx * 9.2, 3.6, tc.z + ddz * 9.2);
      camera.lookAt(tc.x, 1.7, tc.z);
      return;
    }
    let lx = 0, ly = 1.0, lz = 0, yaw = photoYaw, pitch = photoPitch, dist = photoDist;
    if (photoView === "campfire") { lx = 0; ly = 1.0; lz = 0; yaw = photoYaw; pitch = 0.30; dist = 9.6; }
    else if (photoView === "pitch") { lx = 0; ly = 0.7; lz = PITCH_Z; yaw = photoYaw; pitch = 0.44; dist = 24.0; }
    camera.position.set(
      lx + Math.sin(yaw) * Math.cos(pitch) * dist,
      ly + Math.sin(pitch) * dist,
      lz + Math.cos(yaw) * Math.cos(pitch) * dist
    );
    camera.lookAt(lx, ly, lz);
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
    // v5: 히트스톱(0.05s) — 렌더·연출은 유지, 물리 업데이트(pdt)만 0.05초 정지
    let pdt = dt;
    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - dt);
      pdt = 0;
    }

    // v6.5: 버프/특제 장작(xp2x) 만료 · 폭죽 쇼 틱 · 머리 위 버프 라벨 갱신
    expireBuffs();
    tickFireworks();
    updateOwnBuffLabel();
    updateXp2xBanner();

    // Campfire flicker
    if (fireBoost > 0) fireBoost = Math.max(0, fireBoost - dt * 1.1);
    const superFireK = isSuperFireActive() ? 2 : 1; // v6.5: 특제 장작 → 불꽃 2배
    const bs = (1 + Math.min(0.5, progress.fireLevelLogs * 0.015) + fireBoost * 0.45) * superFireK;
    flames.forEach(function (f) {
      const s = 0.88 + Math.sin(elapsed * f.sp + f.ph) * 0.14;
      f.mesh.scale.set(bs, bs * s, bs);
      f.mesh.position.y = 0.32 + f.h * bs * s * 0.48;
    });
    fireLight.intensity = ((2.3 + Math.sin(elapsed * 9) * 0.32) * (1 + fireBoost * 0.55) * TIMES[timeIdx].lamp + 0.4 + (sitting ? 0.6 : 0) + blackoutMix * 3.2) * (superFireK > 1 ? 1.6 : 1);
    // v7.1: 🕹️ 미니게임 허브 네온 발광 (낮 은은함 → 밤·정전 강조 → 정전 종료 시 자연 복구)
    updateArcadeHubNeon(elapsed);
    // v8.3: 🍀 럭키 캠프 통합 부스 발광/로또 볼·골드 양 동전 회전
    updateLottoBoothNeon(elapsed);
    // v8.5: 🛝 방방이 매트 출렁임 + 별 무늬 회전
    updateTrampoline(dt, elapsed);

    // 불멍 중 모닥불 불똥 파티클
    if (sitting) {
      emberAcc += dt;
      if (emberAcc > 0.15) {
        emberAcc = 0;
        const em = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
        em.position.set((Math.random() - 0.5) * 0.7, 0.8 + Math.random() * 0.5, (Math.random() - 0.5) * 0.7);
        scene.add(em);
        particles.push({ mesh: em, vx: (Math.random() - 0.5) * 0.6, vy: 1.4 + Math.random() * 1.2, vz: (Math.random() - 0.5) * 0.6, gravity: -0.8, life: 1.3, max: 1.3, spin: 3 });
      }
    }

    // Timers
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0 && comboCount > 0) { comboCount = 0; updateComboHud(); }
    }
    if (attackCooldown > 0) attackCooldown = Math.max(0, attackCooldown - dt);
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
    if (selfKnockCd > 0) selfKnockCd = Math.max(0, selfKnockCd - pdt);
    if (ballDribbleGrace > 0) ballDribbleGrace = Math.max(0, ballDribbleGrace - pdt);
    if (ballPower > 0) ballPower = Math.max(0, ballPower - pdt);
    if (goalPending) {
      goalTimer -= dt;
      if (goalTimer <= 0) { goalPending = false; resetBallAfterGoal(); }
    }
    updateChopTimers(dt);
    updateDiceRoll(now, dt);
    tickFreeKick(dt); // v8.4: 🎯 30초 프리킥 타이머 · 비행 · 리스폰 · 조준
    if (window.Arcade && typeof window.Arcade.tick === "function") { try { window.Arcade.tick(dt); } catch (err) {} } // v7.0: 미니게임 허브 틱
    // v6.0: 깜짝 이벤트(피버) 틱 + 이모티콘 Sprite 업데이트
    tickFever(dt);
    // v8.7: ✨ 황금 보물상자 틱(자연 소멸·개봉 연출) · 🔥 불멍 체류 누적 보상 틱 · 기간제 칭호 갱신
    tickTreasureChest(dt);
    tickSitRewards();
    syncPeriodTitleUI();
    updateEmotes(performance.now());
    // v5.2: 1분마다 한국시간(KST) 재확인 → 자동 모드 시간대 전환
    kstCheckAcc += dt;
    if (kstCheckAcc >= 60) {
      kstCheckAcc = 0; tickKstAuto(false); refreshDailyUI(); // v8.2: KST 자정 지나면 오늘의 미션 · 지원금 초기화 반영
      try { ensureArcadeWeeklyRollover(); } catch (e) {} // v8.7: 월요일 00:00 KST 주간 명예의 전당 자동 초기화/정산
      try { maybeShowWeeklyRewardNotice(false); } catch (e) {}
      try { updateSitRewardUI(); } catch (e) {}
    }
    // 도끼 스윙 모션
    if (chopAnimT > 0) {
      chopAnimT = Math.max(0, chopAnimT - dt);
      const pr = 1 - chopAnimT / 0.22;
      axeGroup.rotation.z = -0.55 - Math.sin(pr * Math.PI) * 1.15;
    } else {
      axeGroup.rotation.z = -0.55;
    }

    // ---- Movement ----
    let ix = joyX, iy = joyY;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;
    const mag = Math.hypot(ix, iy);
    if (mag > 1) { ix /= mag; iy /= mag; }
    if (sitting && mag > 0.08) standUp();

    const sprintKey = !!(keys["ShiftLeft"] || keys["ShiftRight"]);
    isMoving = false; isSprinting = false;
    if (entered && !photoMode && !sitting && !freeKick.active && knockSelfT <= 0 && mag > 0.08) {
      isMoving = true;
      isSprinting = sprintKey || mag > 0.985;
      const sp = (isSprinting ? 8.2 : 5.8) * buffMul("speed"); // v6.5: 💨 속도 +15% 버프
      const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
      const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
      const mx = (rx * ix - fx * iy) * sp;
      const mz = (rz * ix - fz * iy) * sp;
      playerObj.root.position.x += mx * pdt;
      playerObj.root.position.z += mz * pdt;
      const targetRot = Math.atan2(mx, mz);
      let diff = targetRot - playerObj.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerObj.root.rotation.y += diff * Math.min(1, pdt * 12);
      walkPhase += pdt * (isSprinting ? 16 : 11.2) * Math.max(0.55, mag);
    }
    // v5: 공에 맞고 튕겨나가는 넉백 (약 1초 빙글빙글 + 뒤로 밀림)
    if (knockSelfT > 0) {
      knockSelfT = Math.max(0, knockSelfT - pdt);
      playerObj.root.position.x += knockSelfVx * pdt;
      playerObj.root.position.z += knockSelfVz * pdt;
      knockSelfVx *= Math.pow(0.12, pdt);
      knockSelfVz *= Math.pow(0.12, pdt);
    }

    // ---- Sheep animation (walk / run / jump / double jump / wave / attack / sit / knock) ----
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
    if (sitting) {
      L[0].rotation.x = -1.25; L[1].rotation.x = -1.25; L[2].rotation.x = -1.2; L[3].rotation.x = -1.2;
      playerObj.bg.position.y = -0.04 + Math.sin(elapsed * 1.6) * 0.012;
      playerObj.bg.rotation.x = -0.08;
      playerObj.bg.rotation.y = 0;
      playerObj.headG.rotation.z = Math.sin(elapsed * 1.1) * 0.07;
      playerObj.headG.rotation.x = Math.sin(elapsed * 0.8) * 0.05;
    }
    if (knockSelfT > 0) {
      const kp = 1 - knockSelfT; // 0 → 1
      playerObj.bg.rotation.y = kp * Math.PI * 4;
      playerObj.bg.rotation.x = Math.sin(kp * Math.PI) * 0.4;
    }

    // ---- Gravity & landing (v8.5: 방방이 매트 위 착지면 = 매트 윗면 높이) ----
    const onTrampMat = !!(entered && !photoMode && !sitting && !freeKick.active && knockSelfT <= 0 && trampolineOnMatAt(playerObj.root.position.x, playerObj.root.position.z));
    const trampFloorY = onTrampMat ? TRAMP_SURFACE_Y : 0;
    if (!grounded || pVy !== 0) {
      playerObj.root.position.y += pVy * pdt;
      pVy -= 18.5 * pdt;
      if (playerObj.root.position.y <= trampFloorY) {
        playerObj.root.position.y = trampFloorY; pVy = 0;
        if (!grounded) {
          grounded = true; jumpsUsed = 0; flipTimer = 0; squashTimer = 0.18;
          spawnRing(playerObj.root.position.x, trampFloorY + 0.07, playerObj.root.position.z, 0xffffff, 0.35, 1.3, 0.32, 0.05);
        }
      }
    }
    // ---- v8.5: 방방이 자동 바운스 — 매트 위에서 땅(매트)에 닿은 순간 높게 튀어오름 · 계속 서 있으면 리듬 반복 ----
    if (trampoline.cooldown > 0) trampoline.cooldown = Math.max(0, trampoline.cooldown - pdt);
    trampoline.onMat = onTrampMat;
    if (onTrampMat && grounded && trampoline.cooldown <= 0) {
      trampolineLaunch();
    } else if (!onTrampMat && grounded && trampoline.bounces > 0) {
      trampoline.bounces = 0; // 매트 밖 땅에 내리면 바운스 리듬 초기화
      trampoline.peakY = 0;
    }
    if (onTrampMat && playerObj.root.position.y > trampoline.peakY) trampoline.peakY = playerObj.root.position.y;
    trampoline.wasOnMat = onTrampMat;

    // ---- Collisions ----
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
    // v5: 축구장 울타리 플레이어 충돌 (v8.4: 북쪽 중앙 입구 제외 · 남쪽은 닫힘)
    if (entered && !sitting) {
      const PR = 0.45;
      const ppx = playerObj.root.position.x, ppz = playerObj.root.position.z;
      if (Math.abs(ppz - FENCE_Z_N) < PR && Math.abs(ppx) <= FENCE_HALF_X + 0.1 && Math.abs(ppx) > FENCE_NORTH_GAP + 0.05) {
        playerObj.root.position.z = FENCE_Z_N + (ppz < FENCE_Z_N ? -PR : PR);
      }
      if (Math.abs(ppz - FENCE_Z_S) < PR && Math.abs(ppx) <= FENCE_HALF_X + 0.1 && (FENCE_SOUTH_GAP <= 0 || Math.abs(ppx) > FENCE_SOUTH_GAP + 0.1)) {
        playerObj.root.position.z = FENCE_Z_S + (ppz < FENCE_Z_S ? -PR : PR);
      }
      if (Math.abs(ppx - (-FENCE_HALF_X)) < PR && ppz > FENCE_Z_N - 0.1 && ppz < FENCE_Z_S + 0.1) {
        playerObj.root.position.x = -FENCE_HALF_X + (ppx < -FENCE_HALF_X ? -PR : PR);
      }
      if (Math.abs(ppx - FENCE_HALF_X) < PR && ppz > FENCE_Z_N - 0.1 && ppz < FENCE_Z_S + 0.1) {
        playerObj.root.position.x = FENCE_HALF_X + (ppx < FENCE_HALF_X ? -PR : PR);
      }
    }
    const dc = Math.hypot(playerObj.root.position.x, playerObj.root.position.z);
    if (dc > WORLD_RADIUS - 0.7) {
      const s = (WORLD_RADIUS - 0.7) / dc;
      playerObj.root.position.x *= s; playerObj.root.position.z *= s;
    }

    // ---- Context prompt near spots (v8.6: computeContextAt 로 계산 · F 키 스마트 통합 상호작용과 공유) ----
    if (entered && !photoMode) {
      const npx = playerObj.root.position.x, npz = playerObj.root.position.z;
      const ctx = computeContextAt(npx, npz);
      if (ctx) {
        if (contextBtn.textContent !== ctx.text) contextBtn.textContent = ctx.text;
        contextBtn.classList.remove("hidden");
        if (contextWrapEl) contextWrapEl.classList.remove("hidden");
        // v8.6: [F] 키캡은 F가 실제로 실행하는 시설(모닥불 제외)에만 표시 — 모닥불에서 F = 불넣기
        if (contextKeycapEl) contextKeycapEl.classList.toggle("hidden", ctx.id === "campfire");
        activeContextAction = ctx.action;
        activeContextId = ctx.id;
        activeContextDist = ctx.dist;
      } else {
        contextBtn.classList.add("hidden");
        if (contextWrapEl) contextWrapEl.classList.add("hidden");
        if (contextKeycapEl) contextKeycapEl.classList.add("hidden");
        activeContextAction = null;
        activeContextId = null;
        activeContextDist = 0;
      }
      updateTentUpgradeFloat(npx, npz); // v7.0: 내 텐트 근처 플로팅 [⬆️ 텐트 Lv.N+1 (가격🪙)] 버튼
    } else if (photoMode) {
      contextBtn.classList.add("hidden");
      if (contextWrapEl) contextWrapEl.classList.add("hidden");
      if (contextKeycapEl) contextKeycapEl.classList.add("hidden");
      activeContextAction = null;
      activeContextId = null;
      activeContextDist = 0;
      updateTentUpgradeFloat(9999, 9999);
    }

    // v5.1: 팀 스코어보드 조건부 표시
    updateScoreboardVisibility();
    // v8.6: 🔥 불넣기 [F] 키캡은 다른 근접 시설이 F를 가져가지 않을 때만 표시
    if (logKeycapEl) {
      const facilityByF = !!(activeContextId && activeContextId !== "campfire") || !!(tentWrapEl && !tentWrapEl.classList.contains("hidden")) || !!(freekickKeycapEl && freekickKeycapEl.classList.contains("visible"));
      logKeycapEl.classList.toggle("hidden", facilityByF);
    }

    // ---- Soccer ball physics (v5: 파워킥 히트스톱 · 울타리 바운드 · 5초 이탈 복귀 · 골 연출 · 넉백) ----
    // v8.4: 🎯 프리킥 챌린지 중에는 전용 비행/판정 로직(tickFreeKick)이 공을 담당 — 일반 축구 물리 생략
    if (ballResetCooldown > 0) ballResetCooldown -= pdt;
    if (!goalPending && !freeKick.active) {
      const bdx = ball.position.x - playerObj.root.position.x;
      const bdz = ball.position.z - playerObj.root.position.z;
      const bdist = Math.hypot(bdx, bdz);
      const ballSpdNow = Math.hypot(ballState.vx, ballState.vz);
      // 드리블은 느린 공에만 (빠르게 날아오는 파워킥·발리슛 공은 맞고 튕겨나가는 넉백 대상)
      if (entered && !photoMode && ballResetCooldown <= 0 && bdist < 1.05 && playerObj.root.position.y < 1.2 && bdist > 0.001 && ballSpdNow < 9 && ballPower <= 0) {
        const nx = bdx / bdist, nz = bdz / bdist;
        const kickPow = (isSprinting ? 9.2 : 7.8) * feverBallMul();
        ballState.vx = nx * kickPow; ballState.vz = nz * kickPow; ballState.vy = 2.6;
        ball.position.x += nx * 0.16; ball.position.z += nz * 0.16;
        ballLastKicker = { name: profile.name || "캠퍼", team: myTeam };
      }
      if (pdt > 0) {
        ball.position.x += ballState.vx * pdt;
        ball.position.z += ballState.vz * pdt;
        ball.position.y += ballState.vy * pdt;
        ball.rotation.x += ballState.vz * pdt * 1.4;
        ball.rotation.z -= ballState.vx * pdt * 1.4;
        ballState.vx *= Math.pow(0.42, pdt);
        ballState.vz *= Math.pow(0.42, pdt);
        ballState.vy -= 12 * pdt;
        if (ball.position.y < 0.44) {
          ball.position.y = 0.44;
          ballState.vy = Math.abs(ballState.vy) > 0.6 ? -ballState.vy * 0.5 : 0;
        }
        // 1) 골 판정 먼저 (왼쪽 골대 = A팀, 오른쪽 골대 = B팀) — v5.2 확장 골대 폭/깊이
        const inGoalZ = Math.abs(ball.position.z - PITCH_Z) < GOAL_HALF_W && ball.position.y < GOAL_HEIGHT + 0.05;
        if (inGoalZ && Math.abs(ball.position.x) > PITCH_HALF_W - 0.12 && Math.abs(ball.position.x) < PITCH_HALF_W + GOAL_NET_DEPTH + 0.5) {
          onGoal(ball.position.x < 0 ? -1 : 1);
        } else if (ball.position.y < FENCE_HEIGHT + 0.35) {
          // 2) 울타리 바운드 (낮은 공만; 공중으로 넘긴 공은 넘어감)
          const BR = 0.44;
          if (ball.position.z < FENCE_Z_N + BR && ball.position.z > FENCE_Z_N - 0.8 && Math.abs(ball.position.x) < FENCE_HALF_X + 0.2 && Math.abs(ball.position.x) > FENCE_NORTH_GAP) {
            if (ballState.vz < 0) { ballState.vz = -ballState.vz * 0.72; ballState.vx *= 0.86; spawnBurst(ball.position.x, 0.4, FENCE_Z_N, [0xd9c9a8, 0xffffff], 5, 0.08); }
            ball.position.z = FENCE_Z_N + BR;
          }
          if (ball.position.z > FENCE_Z_S - BR && ball.position.z < FENCE_Z_S + 0.8 && Math.abs(ball.position.x) < FENCE_HALF_X + 0.2 && (FENCE_SOUTH_GAP <= 0 || Math.abs(ball.position.x) > FENCE_SOUTH_GAP)) {
            if (ballState.vz > 0) { ballState.vz = -ballState.vz * 0.72; ballState.vx *= 0.86; spawnBurst(ball.position.x, 0.4, FENCE_Z_S, [0xd9c9a8, 0xffffff], 5, 0.08); }
            ball.position.z = FENCE_Z_S - BR;
          }
          if (ball.position.x < -FENCE_HALF_X + BR && ball.position.x > -FENCE_HALF_X - 0.8 && ball.position.z > FENCE_Z_N - 0.2 && ball.position.z < FENCE_Z_S + 0.2) {
            if (ballState.vx < 0) { ballState.vx = -ballState.vx * 0.72; ballState.vz *= 0.86; spawnBurst(-FENCE_HALF_X, 0.4, ball.position.z, [0xd9c9a8, 0xffffff], 5, 0.08); }
            ball.position.x = -FENCE_HALF_X + BR;
          }
          if (ball.position.x > FENCE_HALF_X - BR && ball.position.x < FENCE_HALF_X + 0.8 && ball.position.z > FENCE_Z_N - 0.2 && ball.position.z < FENCE_Z_S + 0.2) {
            if (ballState.vx > 0) { ballState.vx = -ballState.vx * 0.72; ballState.vz *= 0.86; spawnBurst(FENCE_HALF_X, 0.4, ball.position.z, [0xd9c9a8, 0xffffff], 5, 0.08); }
            ball.position.x = FENCE_HALF_X - BR;
          }
        }
      }
      // 3) 경기장 밖 5초 이상 → 중앙 복귀
      const bx2 = ball.position.x, bz2 = ball.position.z;
      const insidePitch = Math.abs(bx2) <= FENCE_HALF_X + 0.6 && Math.abs(bz2 - PITCH_Z) <= FENCE_HALF_Z + 0.6 && Math.hypot(bx2, bz2) < WORLD_RADIUS - 0.5;
      if (!insidePitch && !goalPending) {
        ballOutTimer += pdt;
        if (!ballOutWarned && ballOutTimer > 0.15) {
          ballOutWarned = true;
          spawnPopup(bx2, 1.6, bz2, "⚠️ 공이 밖으로! 5초 뒤 복귀", "combo");
          showToast("⚠️ 축구공이 경기장 밖으로 나갔어요! 5초 뒤 중앙으로 복귀해요");
        }
        if (ballOutTimer >= 5.0) resetBallToCenter();
      } else if (insidePitch) {
        ballOutTimer = 0; ballOutWarned = false;
      }
      // 4) 빠른 공에 맞은 캐릭터 리액션 (자신 · 로컬 NPC · 원격 친구)
      const ballSpeed = Math.hypot(ballState.vx, ballState.vz);
      const fastBall = (ballPower > 0 || ballSpeed > 11);
      if (fastBall && pdt > 0) {
        if (ballDribbleGrace <= 0 && selfKnockCd <= 0 && knockSelfT <= 0) {
          const sd = Math.hypot(ball.position.x - playerObj.root.position.x, ball.position.z - playerObj.root.position.z);
          if (sd < 0.95 && ball.position.y < 1.9) knockPlayerFromBall();
        }
        for (let ni = 0; ni < npcObjs.length; ni++) {
          const o = npcObjs[ni];
          if (!o.m.root.visible || o.knockCd > 0) continue;
          const nd = Math.hypot(ball.position.x - o.d.x, ball.position.z - o.d.z);
          if (nd < 0.85 && ball.position.y < 1.9) knockNpc(o);
        }
        if (typeof window.__CAMP_REMOTE_TARGETS__ === "function") {
          const rts = window.__CAMP_REMOTE_TARGETS__() || [];
          for (let ri = 0; ri < rts.length; ri++) {
            const rt = rts[ri];
            if (rt.cd > 0) continue;
            const rd = Math.hypot(ball.position.x - rt.x, ball.position.z - rt.z);
            if (rd < 0.85 && ball.position.y < 1.9) {
              const sp = ballSpeed || 1;
              if (typeof window.__CAMP_KNOCK_REMOTE__ === "function" && window.__CAMP_KNOCK_REMOTE__(rt.id, ballState.vx / sp, ballState.vz / sp)) {
                spawnBurst(rt.x, 1.3, rt.z, [0xffe066, 0xffffff, 0xffd166], 12, 0.1);
                spawnRing(rt.x, 0.1, rt.z, 0xffe066, 0.4, 2.0, 0.45, 0.08);
                spawnPopup(rt.x, 2.0, rt.z, "💫 빙글!", "combo");
                ballState.vx *= -0.35; ballState.vz *= -0.35; ballState.vy = 2.0;
                ballPower = 0;
                showToast("💫 " + (rt.name || "친구") + "가 공에 맞아서 빙글빙글!");
              }
            }
          }
        }
      }
    }
    // v5: A/B 팀 발판 밟으면 팀 컬러 변경
    if (entered && !photoMode && !sitting) {
      const tpx = playerObj.root.position.x, tpz = playerObj.root.position.z;
      if (Math.hypot(tpx - teamPads.A.x, tpz - teamPads.A.z) < teamPads.A.r) setMyTeam("A");
      else if (Math.hypot(tpx - teamPads.B.x, tpz - teamPads.B.z) < teamPads.B.r) setMyTeam("B");
    }
    // NPC 넉백 애니메이션 + 쿨다운
    for (let ni = 0; ni < npcObjs.length; ni++) {
      const o = npcObjs[ni];
      if (o.knockCd > 0) o.knockCd = Math.max(0, o.knockCd - pdt);
      if (o.knockT > 0) {
        o.knockT = Math.max(0, o.knockT - pdt);
        o.d.x += o.knockVx * pdt; o.d.z += o.knockVz * pdt;
        o.knockVx *= Math.pow(0.15, pdt); o.knockVz *= Math.pow(0.15, pdt);
        o.m.root.position.x = o.d.x; o.m.root.position.z = o.d.z;
        o.col.x = o.d.x; o.col.z = o.d.z;
        o.m.root.rotation.y = o.knockSpinBase + (1 - o.knockT) * Math.PI * 4;
      }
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

    // ---- Tent auras & high-level FX (v7.4: Lv.6 오라 → Lv.8 전설 → Lv.10 신화 → Lv.15 초월 → Lv.20+ 무한) ----
    for (let i = 0; i < 5; i++) {
      const tn = yards[i].tent;
      const aura = tn && tn.userData ? tn.userData.aura : null;
      const fx = tn && tn.userData ? tn.userData.fx : null;
      if (!aura && !fx) continue;
      if (aura) {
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
          st.scale.setScalar(0.85 + 0.3 * Math.sin(elapsed * 4 + k * 1.3 + i));
        }
        if (aura.ring1.material.color && aura.ring1.material.color.getHex() !== aura.colorHex) {
          aura.ring1.material.color.setHex(aura.colorHex);
          aura.ring2.material.color.setHex(aura.colorHex);
        }
      }
      if (!fx) continue;
      if (fx.glowDisc) {
        fx.glowDisc.material.opacity = 0.11 + 0.07 * Math.sin(elapsed * 1.8 + i * 0.7);
        fx.glowDisc.rotation.z += dt * 0.25;
      }
      if (fx.runeRing) {
        fx.runeRing.rotation.z -= dt * 1.7;
        fx.runeRing.material.opacity = 0.55 + 0.3 * Math.sin(elapsed * 2.6 + i * 1.1);
      }
      if (fx.lanternMat) fx.lanternMat.opacity = 0.76 + 0.22 * Math.sin(elapsed * 5 + i);
      if (fx.lightPillar) {
        fx.lightPillar.rotation.y += dt * 0.35;
        fx.lightPillar.material.opacity = (fx.lv >= 20 ? 0.16 : 0.11) + 0.04 * Math.sin(elapsed * 1.5 + i);
        if (fx.aurora && fx.lightPillar.material.color && fx.lightPillar.material.color.setHSL) {
          fx.lightPillar.material.color.setHSL((fx.baseHue + elapsed * 0.045) % 1, 0.85, 0.62);
        }
      }
      if (fx.lightPillarInner) {
        fx.lightPillarInner.rotation.y -= dt * 0.5;
        fx.lightPillarInner.material.opacity = 0.16 + 0.05 * Math.sin(elapsed * 2.1 + i);
      }
      if (fx.crown) {
        fx.crown.rotation.y += dt * 0.65;
        fx.crown.position.y = fx.crownBaseY + Math.sin(elapsed * 1.8 + i) * 0.14;
        if (fx.crownStar) { fx.crownStar.scale.setScalar(0.9 + 0.2 * Math.sin(elapsed * 4 + i)); fx.crownStar.rotation.y += dt * 1.5; }
      }
      if (fx.goldenHalo) {
        fx.goldenHalo.rotation.z += dt * 0.5;
        fx.goldenHalo.material.opacity = 0.65 + 0.25 * Math.sin(elapsed * 2.4 + i);
      }
      for (let hIdx = 0; hIdx < fx.haloRings.length; hIdx++) {
        const hr = fx.haloRings[hIdx];
        hr.mesh.rotation.z += dt * hr.speed;
        hr.mesh.material.opacity = 0.42 + 0.2 * Math.sin(elapsed * 2 + hIdx * 1.7 + i);
      }
      for (let sIdx = 0; sIdx < fx.constellationStars.length; sIdx++) {
        const cs = fx.constellationStars[sIdx];
        cs.scale.setScalar(0.75 + 0.35 * Math.sin(elapsed * 3.2 + sIdx * 1.3 + i));
      }
      for (let pIdx = 0; pIdx < fx.pulseRings.length; pIdx++) {
        const pr = fx.pulseRings[pIdx];
        const t = ((elapsed * 0.42 + pr.phase) % 1 + 1) % 1;
        const sc = 1 + t * (pr.maxScale - 1);
        pr.mesh.scale.set(sc, sc, sc);
        pr.mesh.material.opacity = 0.5 * (1 - t) * (t < 0.08 ? t / 0.08 : 1);
      }
      if (fx.pointLight) {
        fx.pointLight.intensity = (fx.lv >= 20 ? 0.62 : 0.5) + 0.1 * Math.sin(elapsed * 2.3 + i);
      }
    }

    // ---- Camera ----
    if (photoMode) {
      applyPhotoCamera();
    } else if (!entered) {
      previewAngle += dt * 0.42;
      const px0 = playerObj.root.position.x, pz0 = playerObj.root.position.z;
      const camX = px0 + Math.sin(previewAngle) * 4.4;
      const camZ = pz0 + Math.cos(previewAngle) * 4.4;
      camera.position.set(camX, 2.15, camZ);
      camera.lookAt(px0, 0.1, pz0);
    } else if (sitting) {
      // 불멍 클로즈업: 모닥불을 바라보는 가까운 시점
      const distS = 7.4, pitS = 0.27;
      const tx = Math.sin(camYaw) * Math.cos(pitS) * distS;
      const ty = 1.0 + Math.sin(pitS) * distS;
      const tz = Math.cos(camYaw) * Math.cos(pitS) * distS;
      camera.position.x += (tx - camera.position.x) * Math.min(1, dt * 4);
      camera.position.y += (ty - camera.position.y) * Math.min(1, dt * 4);
      camera.position.z += (tz - camera.position.z) * Math.min(1, dt * 4);
      camera.lookAt(0, 0.95, 0);
    } else if (freeKick.active) {
      // v8.4: 🎯 30초 프리킥 — 사선 슈팅 뷰 (유저·공은 왼쪽, 골대 과녁은 화면 중앙 — 세로 모바일에서도 아바타가 과녁을 가리지 않음)
      // v8.5.1: 화면 비율에 맞춰 카메라 거리 보정 (와이드 화면은 골대가 크게 보이도록 살짝 당김)
      const fkCam = freeKickCamPose();
      camera.position.x += (fkCam.x - camera.position.x) * Math.min(1, dt * 5);
      camera.position.y += (fkCam.y - camera.position.y) * Math.min(1, dt * 5);
      camera.position.z += (fkCam.z - camera.position.z) * Math.min(1, dt * 5);
      camera.lookAt(FK_CAM.lookX, FK_CAM.lookY, FK_CAM.lookZ);
    } else {
      const tx = playerObj.root.position.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
      const ty = playerObj.root.position.y + 1.5 + Math.sin(camPitch) * camDist;
      const tz = playerObj.root.position.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist;
      camera.position.x += (tx - camera.position.x) * Math.min(1, dt * 8);
      camera.position.y += (ty - camera.position.y) * Math.min(1, dt * 8);
      camera.position.z += (tz - camera.position.z) * Math.min(1, dt * 8);
      camera.lookAt(playerObj.root.position.x, playerObj.root.position.y + 1.3, playerObj.root.position.z);
    }
    // 카메라 쉐이크 (파워킥·발리슛 타격감)
    if (!photoMode && shakeTimer > 0) {
      const m = shakePower * Math.min(1, shakeTimer / 0.12);
      camera.position.x += (Math.random() - 0.5) * m;
      camera.position.y += (Math.random() - 0.5) * m;
      camera.position.z += (Math.random() - 0.5) * m;
    }

    renderer.render(scene, camera);

    // Remote players smooth lerp & labels (multiplayer.js hook)
    if (window.__CAMP_TICK__) window.__CAMP_TICK__(dt, elapsed);

    // Floating labels
    if (entered && !photoMode) {
      playerLbl.anchor.style.display = "flex";
      placeLabel(playerObj.root.position.x, playerObj.root.position.y + 2.35, playerObj.root.position.z, playerLbl);
    } else {
      playerLbl.anchor.style.display = "none";
    }
    npcObjs.forEach(function (o) {
      if (o.m.root.visible && !photoMode) placeLabel(o.d.x, 2.3, o.d.z, o.lbl);
      else { o.lbl.anchor.style.opacity = "0"; o.lbl.anchor.style.display = "none"; }
    });
    if (!photoMode) spotLabels.forEach(function (s) { placeLabel(s.x, s.y, s.z, s.lbl); });
    // v6.0: 깜짝 이벤트 배너(남은 시간) 업데이트
    updateFeverBanner();
  }

  // =========================================================
  // 19-B. v5.1: 서버(camp_players) 진행도 복원·병합 & 텐트 오너 설정
  // =========================================================
  function applyServerProfile(row) {
    if (!row || typeof row !== "object") return false;
    const prof = (row.profile && typeof row.profile === "object") ? row.profile : {};
    const v4 = (prof.__v4 && typeof prof.__v4 === "object") ? prof.__v4 : {};
    const num = function (x) { return (typeof x === "number" && isFinite(x)) ? x : null; };
    const maxInto = function (key, val) {
      if (val === null) return;
      const cur = num(progress[key]);
      if (cur === null || val > cur) progress[key] = val;
    };
    maxInto("coins", num(v4.coins));
    maxInto("xp", num(v4.xp));
    maxInto("logs", num(v4.logs));
    maxInto("fireLevelLogs", num(v4.fireLevelLogs));
    maxInto("fishCount", num(v4.fishCount));
    maxInto("fishBest", num(v4.fishBest));
    maxInto("fishBest", num(row.fish_best));
    maxInto("goals", num(v4.goals));
    maxInto("goals", num(row.goals));
    maxInto("chopBest", num(v4.chopBest));
    maxInto("chopPlays", num(v4.chopPlays));
    maxInto("quizCorrect", num(v4.quizCorrect));
    maxInto("quizBestStreak", num(v4.quizBestStreak));
    maxInto("quizWins", num(v4.quizWins));
    if ([0, 3, 5].indexOf(v4.matchTarget) >= 0) progress.matchTarget = v4.matchTarget;
    maxInto("comboBest", num(v4.comboBest));
    maxInto("trainingHits", num(v4.trainingHits));
    maxInto("streak", num(row.streak));
    maxInto("streak", num(v4.streak));
    const lv = Math.max(1, Math.floor(num(v4.tentLv) || 0), Math.floor(num(row.tent_lv) || 0));
    if (lv > progress.tentLv) progress.tentLv = lv;
    if (typeof v4.lastCheckIn === "string" && v4.lastCheckIn > String(progress.lastCheckIn || "")) progress.lastCheckIn = v4.lastCheckIn;
    // 도감: 합집합 (더 높은 count/best 유지)
    if (v4.collection && typeof v4.collection === "object") {
      Object.keys(v4.collection).forEach(function (id) {
        if (!fishById(id)) return;
        const s = v4.collection[id];
        if (!s || typeof s !== "object") return;
        const cur = progress.collection[id] || { count: 0, best: 0 };
        progress.collection[id] = {
          count: Math.max(Number(cur.count) || 0, Number(s.count) || 0),
          best: Math.max(Number(cur.best) || 0, Number(s.best) || 0)
        };
      });
    }
    // 소품: 합집합 (__v4.props 우선, 예전 __v4.yard도 호환)
    const srvYard = Array.isArray(v4.props) ? v4.props : (Array.isArray(v4.yard) ? v4.yard : []);
    srvYard.forEach(function (id) {
      if (typeof id !== "string") return;
      if (!SHOP_ITEMS.some(function (x) { return x.id === id; })) return;
      if (progress.yardItems.indexOf(id) < 0) progress.yardItems.push(id);
    });
    // v6.0: 낚싯대 · 칭호 · 도감 마일스톤 · 불멍/내기 횟수 복원·병합
    const srvRodMaxRaw = num(v4.rodMax) !== null ? v4.rodMax : (num(v4.rodLv) !== null ? v4.rodLv : null);
    if (srvRodMaxRaw !== null) {
      const srvRodMax = Math.max(0, Math.min(RODS.length - 1, Math.floor(srvRodMaxRaw)));
      if (srvRodMax > (progress.rodMax || 0)) progress.rodMax = srvRodMax;
    }
    if (num(v4.rodLv) !== null) {
      const srvRod = Math.max(0, Math.min(RODS.length - 1, Math.floor(v4.rodLv)));
      if (srvRod > progress.rodMax) progress.rodMax = srvRod;
      if (srvRod > (progress.rodLv || 0)) progress.rodLv = srvRod;
    }
    if (Array.isArray(v4.titles)) {
      v4.titles.forEach(function (t) {
        if (typeof t === "string" && titleById(t) && progress.titles.indexOf(t) < 0) progress.titles.push(t);
      });
    }
    if (progress.titles.indexOf("newbie") < 0) progress.titles.unshift("newbie");
    if (typeof v4.selectedTitle === "string" && v4.selectedTitle && !progress.selectedTitle && progress.titles.indexOf(v4.selectedTitle) >= 0) {
      progress.selectedTitle = v4.selectedTitle;
    }
    if (Array.isArray(v4.dexMilestones)) {
      v4.dexMilestones.forEach(function (n) {
        const c = Math.floor(Number(n) || 0);
        if (c > 0 && progress.dexMilestones.indexOf(c) < 0) progress.dexMilestones.push(c);
      });
    }
    maxInto("sitCount", num(v4.sitCount));
    maxInto("betCount", num(v4.betCount));
    // v6.5: 변종 도감(합집합) · 변종 마일스톤 · 미끼/소모품(최대값) · 하이라이트 복원
    if (v4.variantDex && typeof v4.variantDex === "object") {
      Object.keys(v4.variantDex).forEach(function (fid) {
        if (!fishById(fid)) return;
        const src = v4.variantDex[fid];
        if (!src || typeof src !== "object") return;
        if (!progress.variantDex[fid]) progress.variantDex[fid] = {};
        FISH_VARIANTS.forEach(function (v) { if (src[v.id]) progress.variantDex[fid][v.id] = true; });
      });
    }
    if (Array.isArray(v4.variantMilestones)) {
      v4.variantMilestones.forEach(function (n) {
        const p2 = Math.floor(Number(n) || 0);
        if (p2 > 0 && progress.variantMilestones.indexOf(p2) < 0) progress.variantMilestones.push(p2);
      });
    }
    if (v4.bait && typeof v4.bait === "object") {
      ["worm", "shrimp", "golden"].forEach(function (k) { const n2 = num(v4.bait[k]); if (n2 !== null && n2 > (progress.bait[k] || 0)) progress.bait[k] = Math.floor(n2); });
    }
    if (v4.items && typeof v4.items === "object") {
      ["firework", "superwood"].forEach(function (k) { const n2 = num(v4.items[k]); if (n2 !== null && n2 > (progress.items[k] || 0)) progress.items[k] = Math.floor(n2); });
    }
    if (v4.bestCatch && typeof v4.bestCatch === "object" && fishById(v4.bestCatch.fishId)) {
      const bs = Number(v4.bestCatch.size) || 0;
      if (!progress.bestCatch || bs > (progress.bestCatch.size || 0)) progress.bestCatch = Object.assign({}, v4.bestCatch);
    }
    if (v4.firstDiscovery && typeof v4.firstDiscovery === "object" && fishById(v4.firstDiscovery.fishId) && !progress.firstDiscovery) {
      progress.firstDiscovery = Object.assign({}, v4.firstDiscovery);
    }
    // v7.0 → v8.7: 미니게임 허브 기록 복원·병합 (전체 필드 병합 — 주간/명예의 전당/기간제 칭호 포함)
    if (v4.arcade && typeof v4.arcade === "object") {
      progress.arcade = mergeArcadeRecords(progress.arcade, v4.arcade);
      ensureArcadeWeeklyRollover();
    }
    // v8.3: 🪙 오늘의 동전치기 기록 복원·병합 (최신 라운드 + 지난 라운드 보관 + settledRounds 합집합)
    if (v4.coinFlick && typeof v4.coinFlick === "object") {
      progress.coinFlick = mergeCoinFlickRecords(progress.coinFlick, v4.coinFlick);
    }
    // v8.4: 🎯 30초 프리킥 기록 복원·병합 (최고 기록 최댓값 · 일일 첫 판 날짜 최신)
    if (v4.freeKick && typeof v4.freeKick === "object") {
      progress.freeKick = mergeFreeKickRecords(progress.freeKick, v4.freeKick);
    }
    if (v4.freeKickBest !== undefined) maxInto("freeKickBest", num(v4.freeKickBest));
    progress.freeKickBest = Math.max(progress.freeKickBest || 0, progress.freeKick.bestScore || 0);
    // v8.2: 오늘의 미션(같은 날짜면 진행도 합집합·수령 OR) · 지원금(최신 날짜) · 정산 알림 키(합집합)
    if (v4.dailyMission && typeof v4.dailyMission === "object" && typeof v4.dailyMission.date === "string") {
      const cur = ensureDailyMission();
      if (v4.dailyMission.date === cur.date) {
        cur.fish = Math.max(cur.fish, Math.min(DAILY_MISSION_FISH_GOAL, Math.floor(Number(v4.dailyMission.fish) || 0)));
        cur.arcade = Math.max(cur.arcade, Math.min(1, Math.floor(Number(v4.dailyMission.arcade) || 0)));
        cur.predict = Math.max(cur.predict, Math.min(1, Math.floor(Number(v4.dailyMission.predict) || 0)));
        cur.claimed = cur.claimed || !!v4.dailyMission.claimed;
      } else if (v4.dailyMission.date < cur.date) {
        // 로컬이 더 최신 날이면 유지
      }
    }
    if (v4.supportFund && typeof v4.supportFund === "object" && typeof v4.supportFund.date === "string") {
      if (!progress.supportFund) progress.supportFund = { date: "" };
      if (v4.supportFund.date > String(progress.supportFund.date || "")) progress.supportFund.date = v4.supportFund.date;
    }
    if (Array.isArray(v4.v82Notified)) {
      v4.v82Notified.forEach(function (k) {
        if (typeof k === "string" && k && progress.v82Notified.indexOf(k) < 0) progress.v82Notified.push(k);
      });
      if (progress.v82Notified.length > 300) progress.v82Notified = progress.v82Notified.slice(-300);
    }
    // v8.7: 🔥 불멍 체류 누적 보상 일일 한도 — 같은 KST 날짜면 최댓값 병합
    if (v4.sitReward && typeof v4.sitReward === "object" && typeof v4.sitReward.date === "string") {
      const curSR = ensureSitRewardDay();
      if (v4.sitReward.date === curSR.date) {
        curSR.coins = Math.min(SIT_DAILY_COIN_CAP, Math.max(curSR.coins, Math.floor(Number(v4.sitReward.coins) || 0)));
        curSR.xp = Math.min(SIT_DAILY_XP_CAP, Math.max(curSR.xp, Math.floor(Number(v4.sitReward.xp) || 0)));
        curSR.minutes = Math.min(SIT_DAILY_MINUTE_CAP, Math.max(curSR.minutes, Math.floor(Number(v4.sitReward.minutes) || 0)));
      }
    }
    // 양 프로필(외형) 복원 — 닉네임은 내 입장 닉네임 유지
    const profKeys = ["woolIdx", "faceToneIdx", "hornHat", "glasses", "neck", "face", "accentIdx"];
    const hasLook = profKeys.some(function (k) { return prof[k] !== undefined; });
    let profChanged = false;
    if (hasLook) {
      const before = JSON.stringify(profKeys.map(function (k) { return profile[k]; }));
      profKeys.forEach(function (k) { if (prof[k] !== undefined) profile[k] = prof[k]; });
      sanitizeProfile();
      profChanged = JSON.stringify(profKeys.map(function (k) { return profile[k]; })) !== before;
    }
    // 팀 복원 (서버에 팀 기록이 있을 때)
    let teamChanged = false;
    if ((prof.team === "A" || prof.team === "B") && myTeam !== prof.team) {
      myTeam = prof.team;
      applyOwnLabelTeam();
      teamChanged = true;
    }
    saveAll();
    updateHUD();
    updateTeamHUD();
    if (profChanged) renderCustomizerUI();
    checkDexMilestones(true);
    checkVariantMilestones(true);
    checkTitles(true);
    refreshPlayerModel();
    refreshOwnLabelText();
    if (teamChanged) updateTeamHUD();
    return true;
  }

  function setTentOwner(slot, data) {
    if (slot === 2 || !tentOwner[slot] || !data) return;
    const ow = tentOwner[slot];
    if (data.empty) {
      ow.isEmpty = true;
      ow.isOffline = false;
      ow.isOnline = false;
      ow.name = "";
      ow.lv = 1;
      ow.accentIdx = (typeof data.accentIdx === "number" && ACCENTS[data.accentIdx]) ? data.accentIdx : (slot % ACCENTS.length);
      ow.yard = [];
    } else {
      ow.isEmpty = false;
      ow.isOffline = !!data.offline;
      ow.isOnline = !data.offline;
      ow.name = String(data.name || "친구").slice(0, 10);
      ow.lv = Math.max(1, Math.floor(data.lv || 1));
      ow.accentIdx = (typeof data.accentIdx === "number" && ACCENTS[data.accentIdx]) ? data.accentIdx : 0;
      ow.yard = Array.isArray(data.yard) ? data.yard.filter(function (id) {
        return SHOP_ITEMS.some(function (x) { return x.id === id; });
      }) : [];
    }
    rebuildTent(slot);
  }

  // =========================================================
  // 19-C. v7.0: 🕹️ 미니게임 허브 기록 · 랭킹 · 보상 · 1위 탈환 박제
  //   - 기록: progress.arcade ↔ profile.__v4.arcade (기존 JSONB, 추가 SQL 없음) ↔ broadcast("arcade") ↔ localStorage
  //   - 리더보드: 나 + camp_players(__v4.arcade) + 실시간 broadcast("arcade")를 닉네임 정규화 기준 1인 1행으로 합산
  //   - 종합 1위: 3개 게임 순위 포인트(1위 3 · 2위 2 · 3위 1) 합산 → 칭호 [👑 미니게임 왕]
  // =========================================================
  window.__REMOTE_ARCADE__ = window.__REMOTE_ARCADE__ || {};
  // v8.3: 🪙 동전치기 실시간 broadcast 기록 스태시 + 원격 적용
  window.__REMOTE_COINFILICK__ = window.__REMOTE_COINFILICK__ || {};
  function applyRemoteCoinFlick(p) {
    if (!p || typeof p !== "object") return false;
    const pid = p.id || p.pid;
    if (!pid) return false;
    const cfIn = p.coinFlick;
    if (!cfIn || typeof cfIn !== "object") return false;
    if (pid === window.__CAMP_PID__) return false;
    const nm = String(p.name || "").slice(0, 10) || "친구";
    const myNorm = normNickKey(profile.name || "");
    if (myNorm && normNickKey(nm) === myNorm) {
      progress.coinFlick = mergeCoinFlickRecords(progress.coinFlick, cfIn);
      saveAll();
      if (window.CoinFlick && typeof window.CoinFlick.onRemoteUpdate === "function") { try { window.CoinFlick.onRemoteUpdate(); } catch (e) {} }
      return false;
    }
    const prev = window.__REMOTE_COINFILICK__[pid] || { name: nm, coinFlick: normalizeCoinFlickRecords(null) };
    window.__REMOTE_COINFILICK__[pid] = { name: nm, coinFlick: mergeCoinFlickRecords(prev.coinFlick, cfIn), ts: Date.now() };
    if (window.CoinFlick && typeof window.CoinFlick.onRemoteUpdate === "function") { try { window.CoinFlick.onRemoteUpdate(); } catch (e) {} }
    return true;
  }

  // KST(Asia/Seoul, UTC+9) 자정 00:00 기준 날짜 키 — 일일 3판 미션 초기화
  function getKstDateKey(ms) {
    const base = (typeof ms === "number" && isFinite(ms)) ? ms : (kstOverrideMs !== null ? kstOverrideMs : Date.now());
    const shifted = new Date(base + 9 * 3600 * 1000);
    const p2 = function (n) { return (n < 10 ? "0" : "") + n; };
    return shifted.getUTCFullYear() + "-" + p2(shifted.getUTCMonth() + 1) + "-" + p2(shifted.getUTCDate());
  }
  // =========================================================
  // 19-C-1. v8.7: 🏛️ 주간 명예의 전당 — KST 월요일 00:00 초기화 (weekKey = 월요일 날짜 "YYYY-MM-DD")
  //   - progress.arcade.week (이번 주 기록) / lastWeek (지난주 스냅샷) / hallOfFame (주간 아카이브)
  //   - weekChampion (내가 지난주 종합 1위일 때 보상 대상) · claimedWeekKeys (중복 수령 방지)
  //   - weeklyTitle (기간제 [👑 주간 대장] 칭호 만료 시각) — 기존 JSONB(profile.__v4.arcade) 그대로, 추가 SQL 없음
  // =========================================================
  function kstWeekStartMs(ms) {
    const base = (typeof ms === "number" && isFinite(ms)) ? ms : arcadeNowMs();
    const shifted = new Date(base + KST_OFFSET_MS);
    const day = shifted.getUTCDay(); // 0=일 .. 6=토
    const daysSinceMon = (day + 6) % 7;
    const midnightShifted = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
    return midnightShifted - daysSinceMon * 86400000 - KST_OFFSET_MS;
  }
  function getKstWeekKey(ms) {
    const start = kstWeekStartMs(ms);
    const d = new Date(start + KST_OFFSET_MS);
    const p2 = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate());
  }
  function kstWeekKeyToMs(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    if (!m) return null;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]) - KST_OFFSET_MS;
  }
  function getKstWeekRangeLabel(weekKey) {
    const start = kstWeekKeyToMs(weekKey);
    if (start === null) return String(weekKey || "");
    const sd = new Date(start + KST_OFFSET_MS);
    const ed = new Date(start + 6 * 86400000 + KST_OFFSET_MS);
    return (sd.getUTCMonth() + 1) + "/" + sd.getUTCDate() + "~" + (ed.getUTCMonth() + 1) + "/" + ed.getUTCDate();
  }
  function formatWeekCountdown(remMs) {
    const rem = Math.max(0, Number(remMs) || 0);
    const totalMin = Math.floor(rem / 60000);
    const days = Math.floor(totalMin / 1440), hours = Math.floor((totalMin % 1440) / 60), mins = totalMin % 60;
    if (days > 0) return "초기화까지 " + days + "일 " + hours + "시간";
    if (hours > 0) return "초기화까지 " + hours + "시간 " + mins + "분";
    if (mins > 0) return "초기화까지 " + mins + "분";
    return "초기화까지 " + Math.max(0, Math.ceil(rem / 1000)) + "초";
  }
  function weeklyResetInfo(nowMs) {
    const now = (typeof nowMs === "number" && isFinite(nowMs)) ? nowMs : arcadeNowMs();
    const start = kstWeekStartMs(now);
    const next = start + ARCADE_WEEK_MS;
    return { weekKey: getKstWeekKey(now), weekStartMs: start, nextResetMs: next, remainingMs: Math.max(0, next - now), text: formatWeekCountdown(Math.max(0, next - now)) };
  }
  function emptyArcadeWeek() {
    return { poopBest: 0, elkBest: 0, runDistBest: 0, runScoreBest: 0, runRankScore: 0, plays: { poop: 0, elk: 0, run: 0 } };
  }
  function normalizeArcadeWeek(src) {
    src = (src && typeof src === "object") ? src : {};
    const num = function (v) { return (typeof v === "number" && isFinite(v) && v > 0) ? v : 0; };
    const out = {
      poopBest: Math.round(num(src.poopBest) * 10) / 10,
      elkBest: Math.floor(num(src.elkBest)),
      runDistBest: Math.round(num(src.runDistBest) * 10) / 10,
      runScoreBest: Math.floor(num(src.runScoreBest)),
      runRankScore: Math.floor(num(src.runRankScore)),
      plays: { poop: 0, elk: 0, run: 0 }
    };
    if (src.plays && typeof src.plays === "object") {
      ARCADE_GAME_IDS.forEach(function (g) { out.plays[g] = Math.max(0, Math.floor(Number(src.plays[g]) || 0)); });
    }
    return out;
  }
  function normalizeHallEntry(h) {
    if (!h || typeof h !== "object" || typeof h.weekKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(h.weekKey)) return null;
    const games = {};
    ARCADE_GAME_IDS.forEach(function (g) {
      const src = (h.games && typeof h.games === "object") ? h.games[g] : null;
      if (src && typeof src === "object" && typeof src.name === "string" && src.name) {
        games[g] = { name: String(src.name).slice(0, 10), value: Math.max(0, Number(src.value) || 0), display: String(src.display || "").slice(0, 24), me: !!src.me };
      } else games[g] = null;
    });
    const ranking = [];
    if (Array.isArray(h.ranking)) {
      h.ranking.slice(0, 5).forEach(function (t) {
        if (!t || typeof t.name !== "string" || !t.name) return;
        ranking.push({ name: String(t.name).slice(0, 10), points: Math.max(0, Math.floor(Number(t.points) || 0)), firsts: Math.max(0, Math.floor(Number(t.firsts) || 0)), me: !!t.me });
      });
    }
    const ch = (h.champion && typeof h.champion === "object" && h.champion.name) ? { name: String(h.champion.name).slice(0, 10), points: Math.max(0, Math.floor(Number(h.champion.points) || 0)), firsts: Math.max(0, Math.floor(Number(h.champion.firsts) || 0)), me: !!h.champion.me } : null;
    return { weekKey: h.weekKey, range: String(h.range || getKstWeekRangeLabel(h.weekKey)).slice(0, 16), settledAt: Number(h.settledAt) || 0, games: games, ranking: ranking, champion: ch };
  }
  function normalizeArcadeRecords(src) {
    src = (src && typeof src === "object") ? src : {};
    const num = function (v) { return (typeof v === "number" && isFinite(v) && v > 0) ? v : 0; };
    const out = {
      poopBest: Math.round(num(src.poopBest) * 10) / 10,
      elkBest: Math.floor(num(src.elkBest)),
      runDistBest: Math.round(num(src.runDistBest) * 10) / 10,
      runScoreBest: Math.floor(num(src.runScoreBest)),
      runRankScore: Math.floor(num(src.runRankScore)),
      plays: { poop: 0, elk: 0, run: 0 },
      lastPlayedAt: 0,
      daily: { date: "", played: { poop: false, elk: false, run: false }, missionDone: false },
      // v8.7: 주간 명예의 전당
      weekKey: (typeof src.weekKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(src.weekKey)) ? src.weekKey : "",
      week: normalizeArcadeWeek(src.week),
      lastWeek: null,
      hallOfFame: [],
      weekChampion: null,
      claimedWeekKeys: [],
      settledWeekKeys: [],
      weeklyTitle: { weekKey: "", until: 0 }
    };
    if (src.lastWeek && typeof src.lastWeek === "object" && typeof src.lastWeek.weekKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(src.lastWeek.weekKey)) {
      out.lastWeek = Object.assign({ weekKey: src.lastWeek.weekKey }, normalizeArcadeWeek(src.lastWeek));
    }
    if (Array.isArray(src.hallOfFame)) {
      const seen = {};
      const list = [];
      src.hallOfFame.forEach(function (h) {
        const e = normalizeHallEntry(h);
        if (!e || seen[e.weekKey]) return;
        seen[e.weekKey] = true; list.push(e);
      });
      list.sort(function (a, b) { return String(b.weekKey).localeCompare(String(a.weekKey)); });
      out.hallOfFame = list.slice(0, ARCADE_HOF_MAX);
    }
    if (src.weekChampion && typeof src.weekChampion === "object" && typeof src.weekChampion.weekKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(src.weekChampion.weekKey)) {
      out.weekChampion = {
        weekKey: src.weekChampion.weekKey,
        name: String(src.weekChampion.name || "").slice(0, 10),
        points: Math.max(0, Math.floor(Number(src.weekChampion.points) || 0)),
        coins: Math.max(0, Math.floor(Number(src.weekChampion.coins) || WEEKLY_CHAMPION_COINS)),
        xp: Math.max(0, Math.floor(Number(src.weekChampion.xp) || WEEKLY_CHAMPION_XP)),
        claimed: !!src.weekChampion.claimed,
        titleUntil: Math.max(0, Number(src.weekChampion.titleUntil) || 0)
      };
    }
    const uniqKeys = function (arr) {
      const seen = {}; const outArr = [];
      (Array.isArray(arr) ? arr : []).forEach(function (k) {
        if (typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k) && !seen[k]) { seen[k] = true; outArr.push(k); }
      });
      outArr.sort(); return outArr.slice(-30);
    };
    out.claimedWeekKeys = uniqKeys(src.claimedWeekKeys);
    out.settledWeekKeys = uniqKeys(src.settledWeekKeys);
    if (src.weeklyTitle && typeof src.weeklyTitle === "object") {
      out.weeklyTitle = {
        weekKey: (typeof src.weeklyTitle.weekKey === "string") ? src.weeklyTitle.weekKey : "",
        until: Math.max(0, Number(src.weeklyTitle.until) || 0)
      };
    }
    if (src.plays && typeof src.plays === "object") {
      ARCADE_GAME_IDS.forEach(function (g) { out.plays[g] = Math.max(0, Math.floor(Number(src.plays[g]) || 0)); });
    }
    if (typeof src.lastPlayedAt === "number" && isFinite(src.lastPlayedAt)) out.lastPlayedAt = src.lastPlayedAt;
    if (src.daily && typeof src.daily === "object") {
      out.daily.date = typeof src.daily.date === "string" ? src.daily.date : "";
      if (src.daily.played && typeof src.daily.played === "object") {
        ARCADE_GAME_IDS.forEach(function (g) { out.daily.played[g] = !!src.daily.played[g]; });
      }
      out.daily.missionDone = !!src.daily.missionDone;
    }
    return out;
  }
  function mergeArcadeWeek(a, b) {
    const x = normalizeArcadeWeek(a), y = normalizeArcadeWeek(b);
    const out = emptyArcadeWeek();
    out.poopBest = Math.max(x.poopBest, y.poopBest);
    out.elkBest = Math.max(x.elkBest, y.elkBest);
    if (y.runRankScore > x.runRankScore) { out.runRankScore = y.runRankScore; out.runDistBest = y.runDistBest; out.runScoreBest = y.runScoreBest; }
    else { out.runRankScore = x.runRankScore; out.runDistBest = x.runDistBest; out.runScoreBest = x.runScoreBest; }
    ARCADE_GAME_IDS.forEach(function (g) { out.plays[g] = Math.max(x.plays[g], y.plays[g]); });
    return out;
  }
  function mergeHallOfFame(a, b) {
    const map = new Map();
    (Array.isArray(a) ? a : []).concat(Array.isArray(b) ? b : []).forEach(function (raw) {
      const e = normalizeHallEntry(raw);
      if (!e) return;
      const prev = map.get(e.weekKey);
      // 같은 주차 아카이브가 양쪽에 있으면 더 많은 랭킹/최신 settledAt 쪽을 채택
      if (!prev || (e.ranking.length > prev.ranking.length) || (e.ranking.length === prev.ranking.length && e.settledAt > prev.settledAt)) map.set(e.weekKey, e);
    });
    return Array.from(map.values()).sort(function (x, y) { return String(y.weekKey).localeCompare(String(x.weekKey)); }).slice(0, ARCADE_HOF_MAX);
  }
  function mergeArcadeRecords(a, b) {
    const x = normalizeArcadeRecords(a), y = normalizeArcadeRecords(b);
    const out = normalizeArcadeRecords(null);
    out.poopBest = Math.max(x.poopBest, y.poopBest);
    out.elkBest = Math.max(x.elkBest, y.elkBest);
    if (y.runRankScore > x.runRankScore) { out.runRankScore = y.runRankScore; out.runDistBest = y.runDistBest; out.runScoreBest = y.runScoreBest; }
    else { out.runRankScore = x.runRankScore; out.runDistBest = x.runDistBest; out.runScoreBest = x.runScoreBest; }
    ARCADE_GAME_IDS.forEach(function (g) { out.plays[g] = Math.max(x.plays[g], y.plays[g]); });
    out.lastPlayedAt = Math.max(x.lastPlayedAt, y.lastPlayedAt);
    if (x.daily.date === y.daily.date && x.daily.date) {
      out.daily.date = x.daily.date;
      ARCADE_GAME_IDS.forEach(function (g) { out.daily.played[g] = x.daily.played[g] || y.daily.played[g]; });
      out.daily.missionDone = x.daily.missionDone || y.daily.missionDone;
    } else if (x.daily.date >= y.daily.date) {
      out.daily = JSON.parse(JSON.stringify(x.daily));
    } else {
      out.daily = JSON.parse(JSON.stringify(y.daily));
    }
    // ---- v8.7: 주간 명예의 전당 병합 ----
    if (x.weekKey === y.weekKey) {
      out.weekKey = x.weekKey || y.weekKey;
      out.week = mergeArcadeWeek(x.week, y.week);
    } else if ((x.weekKey || "") > (y.weekKey || "")) {
      out.weekKey = x.weekKey;
      out.week = x.week;
    } else {
      out.weekKey = y.weekKey;
      out.week = y.week;
    }
    // lastWeek: 더 최신 주차 채택 (같은 주차면 기록 최댓값 병합)
    if (x.lastWeek && y.lastWeek) {
      if (x.lastWeek.weekKey === y.lastWeek.weekKey) {
        out.lastWeek = Object.assign({ weekKey: x.lastWeek.weekKey }, mergeArcadeWeek(x.lastWeek, y.lastWeek));
      } else if (x.lastWeek.weekKey > y.lastWeek.weekKey) out.lastWeek = x.lastWeek;
      else out.lastWeek = y.lastWeek;
    } else out.lastWeek = x.lastWeek || y.lastWeek;
    out.hallOfFame = mergeHallOfFame(x.hallOfFame, y.hallOfFame);
    if (x.weekChampion && y.weekChampion) {
      if (x.weekChampion.weekKey === y.weekChampion.weekKey) {
        out.weekChampion = Object.assign({}, (y.weekChampion.claimed && !x.weekChampion.claimed) ? y.weekChampion : x.weekChampion);
        out.weekChampion.claimed = !!(x.weekChampion.claimed || y.weekChampion.claimed);
      } else out.weekChampion = (x.weekChampion.weekKey > y.weekChampion.weekKey) ? x.weekChampion : y.weekChampion;
    } else out.weekChampion = x.weekChampion || y.weekChampion;
    const uniq = function (arr) { const m = {}; arr.forEach(function (k) { m[k] = true; }); return Object.keys(m).sort().slice(-30); };
    out.claimedWeekKeys = uniq(x.claimedWeekKeys.concat(y.claimedWeekKeys));
    out.settledWeekKeys = uniq(x.settledWeekKeys.concat(y.settledWeekKeys));
    out.weeklyTitle = (x.weeklyTitle.until >= y.weeklyTitle.until) ? x.weeklyTitle : y.weeklyTitle;
    return out;
  }
  function arcadeValueOf(gameId, arcade) {
    const a = arcade || {};
    if (gameId === "poop") return Math.max(0, Number(a.poopBest) || 0);
    if (gameId === "elk") return Math.max(0, Number(a.elkBest) || 0);
    return Math.max(0, Number(a.runRankScore) || 0);
  }
  function arcadeFmtTime(sec) { return (Math.round((Number(sec) || 0) * 10) / 10).toFixed(1); }
  function arcadeFmtNum(n) { return String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function arcadeFmtDist(m) { return String(Math.round(Number(m) || 0)); } // 표시는 정수 m (예: 642m · 1,280점)
  function arcadeRecordText(gameId, arcade) {
    const a = arcade || {};
    if (gameId === "poop") return arcadeFmtTime(a.poopBest) + "초";
    if (gameId === "elk") return arcadeFmtNum(a.elkBest) + "점";
    return arcadeFmtDist(a.runDistBest) + "m · " + arcadeFmtNum(a.runScoreBest) + "점";
  }
  function arcadeCollectPlayers() {
    const map = new Map();
    const meKey = normNickKey(profile.name || "") || "me";
    function put(name, arcade, isMe, pid) {
      const nm = String(name || "").trim().slice(0, 10);
      if (!nm) return;
      const key = isMe ? meKey : (normNickKey(nm) || pid || nm);
      const clean = normalizeArcadeRecords(arcade);
      const prev = map.get(key);
      if (prev) {
        prev.arcade = mergeArcadeRecords(prev.arcade, clean);
        if (isMe) { prev.me = true; prev.name = profile.name || prev.name; prev.pid = pid || prev.pid; }
      } else {
        map.set(key, { name: isMe ? (profile.name || "나") : nm, arcade: clean, me: !!isMe, pid: pid || key });
      }
    }
    put(profile.name || "나", progress.arcade, true, window.__CAMP_PID__ || "me");
    // 1) camp_players 서버 행 (profile.__v4.arcade)
    (window.__REMOTE_RANKINGS__ || []).forEach(function (row) {
      if (!row || typeof row !== "object") return;
      const prof = (row.profile && typeof row.profile === "object") ? row.profile : {};
      const v4 = (prof.__v4 && typeof prof.__v4 === "object") ? prof.__v4 : {};
      if (!v4.arcade || typeof v4.arcade !== "object") return;
      const nm = String(row.name || prof.name || "").trim();
      const sameMe = (row.player_id && row.player_id === window.__CAMP_PID__) || (meKey && normNickKey(nm) === normNickKey(profile.name || ""));
      put(nm, v4.arcade, sameMe, row.player_id);
    });
    // 2) 실시간 broadcast("arcade")로 받은 친구 기록
    Object.keys(window.__REMOTE_ARCADE__ || {}).forEach(function (pid) {
      const rec = window.__REMOTE_ARCADE__[pid];
      if (!rec || !rec.arcade) return;
      if (pid === window.__CAMP_PID__) return;
      const sameMe = normNickKey(rec.name || "") === normNickKey(profile.name || "");
      put(rec.name, rec.arcade, sameMe, pid);
    });
    return map;
  }
  function arcadeLeaderboard(gameId) {
    const list = [];
    arcadeCollectPlayers().forEach(function (p) {
      const v = arcadeValueOf(gameId, p.arcade);
      if (!(v > 0)) return;
      list.push({ name: p.name, value: v, display: arcadeRecordText(gameId, p.arcade), me: p.me, pid: p.pid, arcade: p.arcade });
    });
    list.sort(function (a, b) { return (b.value - a.value) || String(a.name).localeCompare(String(b.name)); });
    list.forEach(function (e, i) { e.rank = i + 1; });
    return list;
  }
  function arcadeMyBest(gameId) {
    const v = arcadeValueOf(gameId, progress.arcade);
    if (!(v > 0)) return null;
    return { value: v, display: arcadeRecordText(gameId, progress.arcade) };
  }
  function arcadeMaxOther(gameId) {
    let max = 0;
    arcadeCollectPlayers().forEach(function (p) { if (p.me) return; const v = arcadeValueOf(gameId, p.arcade); if (v > max) max = v; });
    return max;
  }
  function arcadeOverall() {
    const perGame = {};
    const totals = new Map();
    function bump(name, me, pid) {
      const key = me ? "me" : (normNickKey(name) || pid || name);
      if (!totals.has(key)) totals.set(key, { name: name, me: !!me, pid: pid, points: 0, firsts: 0, podiums: 0, games: {} });
      return totals.get(key);
    }
    arcadeCollectPlayers().forEach(function (p) { bump(p.name, p.me, p.pid); });
    ARCADE_GAME_IDS.forEach(function (g) {
      const lb = arcadeLeaderboard(g);
      perGame[g] = lb;
      lb.slice(0, 3).forEach(function (e, i) {
        const t = bump(e.name, e.me, e.pid);
        const pts = ARCADE_RANK_POINTS[i] || 0;
        t.points += pts; t.games[g] = { rank: i + 1, points: pts };
        if (i === 0) t.firsts += 1;
        t.podiums += 1;
      });
    });
    const ranking = Array.from(totals.values()).filter(function (t) { return t.points > 0; });
    ranking.sort(function (a, b) { return (b.points - a.points) || (b.firsts - a.firsts) || String(a.name).localeCompare(String(b.name)); });
    ranking.forEach(function (t, i) { t.rank = i + 1; });
    return { perGame: perGame, ranking: ranking, champion: ranking[0] || null };
  }
  function arcadeIsKing() {
    const og = arcadeOverall();
    const mine = og.ranking.filter(function (t) { return t.me; })[0];
    if (!mine || mine.points <= 0) return false;
    const maxPts = og.ranking.length ? og.ranking[0].points : 0;
    return mine.points >= maxPts; // 공동 1위까지 인정
  }

  // ---- v8.7: 주간 랭킹 · 정산 · [👑 주간 대장] 기간제 칭호 ----
  function arcadeWeekSnapshotFor(arcade, weekKey) {
    const a = arcade || {};
    if (a.lastWeek && a.lastWeek.weekKey === weekKey) return a.lastWeek;
    if (a.weekKey === weekKey && a.week) return a.week; // 아직 롤오버 전인 클라이언트의 이번 주 기록도 지난주로 인정
    return null;
  }
  function arcadeWeekValueOf(gameId, w) {
    const s = w || {};
    if (gameId === "poop") return Math.max(0, Number(s.poopBest) || 0);
    if (gameId === "elk") return Math.max(0, Number(s.elkBest) || 0);
    return Math.max(0, Number(s.runRankScore) || 0);
  }
  function arcadeWeekText(gameId, w) {
    const s = w || {};
    if (gameId === "poop") return arcadeFmtTime(s.poopBest) + "초";
    if (gameId === "elk") return arcadeFmtNum(s.elkBest) + "점";
    return arcadeFmtDist(s.runDistBest) + "m · " + arcadeFmtNum(s.runScoreBest) + "점";
  }
  function arcadeWeeklyLeaderboard(gameId, weekKey) {
    const wk = weekKey || progress.arcade.weekKey || getKstWeekKey(arcadeNowMs());
    const list = [];
    arcadeCollectPlayers().forEach(function (p) {
      const snap = arcadeWeekSnapshotFor(p.arcade, wk);
      if (!snap) return;
      const v = arcadeWeekValueOf(gameId, snap);
      if (!(v > 0)) return;
      list.push({ name: p.name, value: v, display: arcadeWeekText(gameId, snap), me: p.me, pid: p.pid });
    });
    list.sort(function (a, b) { return (b.value - a.value) || String(a.name).localeCompare(String(b.name)); });
    list.forEach(function (e, i) { e.rank = i + 1; });
    return list;
  }
  function arcadeWeeklyOverall(weekKey) {
    const wk = weekKey || progress.arcade.weekKey || getKstWeekKey(arcadeNowMs());
    const perGame = {};
    const totals = new Map();
    function bump(name, me, pid) {
      const key = me ? "me" : (normNickKey(name) || pid || name);
      if (!totals.has(key)) totals.set(key, { name: name, me: !!me, pid: pid, points: 0, firsts: 0, podiums: 0, games: {} });
      return totals.get(key);
    }
    arcadeCollectPlayers().forEach(function (p) { bump(p.name, p.me, p.pid); });
    ARCADE_GAME_IDS.forEach(function (g) {
      const lb = arcadeWeeklyLeaderboard(g, wk);
      perGame[g] = lb;
      lb.slice(0, 4).forEach(function (e, i) {
        const t = bump(e.name, e.me, e.pid);
        const pts = ARCADE_WEEK_POINTS[i] || 0;
        t.points += pts; t.games[g] = { rank: i + 1, points: pts };
        if (i === 0) t.firsts += 1;
        t.podiums += 1;
      });
    });
    const ranking = Array.from(totals.values()).filter(function (t) { return t.points > 0; });
    ranking.sort(function (a, b) { return (b.points - a.points) || (b.firsts - a.firsts) || String(a.name).localeCompare(String(b.name)); });
    ranking.forEach(function (t, i) { t.rank = i + 1; });
    return { weekKey: wk, perGame: perGame, ranking: ranking, champion: ranking[0] || null };
  }
  function arcadeWeeklyMyBest(gameId) {
    ensureArcadeWeeklyRollover();
    const snap = progress.arcade.week;
    const v = arcadeWeekValueOf(gameId, snap);
    if (!(v > 0)) return null;
    return { value: v, display: arcadeWeekText(gameId, snap) };
  }
  function settleArcadeWeek(weekKey, nowMs) {
    if (!weekKey) return false;
    const now = (typeof nowMs === "number" && isFinite(nowMs)) ? nowMs : arcadeNowMs();
    if (weekKey >= getKstWeekKey(now)) return false; // 진행 중인 이번 주는 정산하지 않음
    const arc = progress.arcade;
    const og = arcadeWeeklyOverall(weekKey);
    const entry = {
      weekKey: weekKey,
      range: getKstWeekRangeLabel(weekKey),
      settledAt: now,
      games: {},
      ranking: og.ranking.slice(0, 5).map(function (t) { return { name: t.name, points: t.points, firsts: t.firsts, me: !!t.me }; }),
      champion: og.champion ? { name: og.champion.name, points: og.champion.points, firsts: og.champion.firsts, me: !!og.champion.me } : null
    };
    ARCADE_GAME_IDS.forEach(function (g) {
      const top = og.perGame[g] && og.perGame[g][0];
      entry.games[g] = top ? { name: top.name, value: top.value, display: top.display, me: !!top.me } : null;
    });
    if (og.champion || og.ranking.length > 0) {
      if (!Array.isArray(arc.hallOfFame)) arc.hallOfFame = [];
      const i = arc.hallOfFame.findIndex(function (h) { return h && h.weekKey === weekKey; });
      if (i >= 0) arc.hallOfFame[i] = entry; else arc.hallOfFame.unshift(entry);
      arc.hallOfFame.sort(function (a, b) { return String(b.weekKey).localeCompare(String(a.weekKey)); });
      if (arc.hallOfFame.length > ARCADE_HOF_MAX) arc.hallOfFame.length = ARCADE_HOF_MAX;
    }
    if (arc.settledWeekKeys.indexOf(weekKey) < 0) {
      arc.settledWeekKeys.push(weekKey);
      if (arc.settledWeekKeys.length > 30) arc.settledWeekKeys = arc.settledWeekKeys.slice(-30);
    }
    // 내가 지난주 주간 종합 1위면 보상 대상 등록 (중복 수령 방지: claimedWeekKeys)
    const champ = og.champion;
    const myNorm = normNickKey(profile.name || "");
    const iAmChampion = !!(champ && (champ.me || (myNorm && normNickKey(champ.name) === myNorm)));
    if (iAmChampion && arc.claimedWeekKeys.indexOf(weekKey) < 0) {
      const titleUntil = kstWeekStartMs(now) + ARCADE_WEEK_MS; // 이번 주 월요일 00:00 ~ 다음 주 월요일 00:00 KST (1주)
      arc.weekChampion = { weekKey: weekKey, name: profile.name || champ.name, points: champ.points, coins: WEEKLY_CHAMPION_COINS, xp: WEEKLY_CHAMPION_XP, claimed: false, titleUntil: titleUntil };
    }
    saveAll();
    refreshArcadeViews();
    return true;
  }
  function ensureArcadeWeeklyRollover(nowMs) {
    const now = (typeof nowMs === "number" && isFinite(nowMs)) ? nowMs : arcadeNowMs();
    const arc = progress.arcade;
    const curKey = getKstWeekKey(now);
    let changed = false;
    // 만료된 기간제 칭호 정리
    if (arc.weeklyTitle && arc.weeklyTitle.until && !(arc.weeklyTitle.until > now)) {
      arc.weeklyTitle = { weekKey: "", until: 0 }; changed = true;
    }
    if (!arc.weekKey) {
      arc.weekKey = curKey;
      arc.week = normalizeArcadeWeek(arc.week);
      changed = true;
    } else if (arc.weekKey !== curKey) {
      const prev = normalizeArcadeWeek(arc.week);
      const hasAny = prev.poopBest > 0 || prev.elkBest > 0 || prev.runRankScore > 0 || prev.plays.poop > 0 || prev.plays.elk > 0 || prev.plays.run > 0;
      if (hasAny) {
        arc.lastWeek = Object.assign({ weekKey: arc.weekKey }, prev);
      }
      arc.weekKey = curKey;
      arc.week = emptyArcadeWeek();
      changed = true;
      if (arc.lastWeek && arc.lastWeek.weekKey) settleArcadeWeek(arc.lastWeek.weekKey, now);
    }
    if (arc.lastWeek && arc.lastWeek.weekKey && arc.settledWeekKeys.indexOf(arc.lastWeek.weekKey) < 0) {
      settleArcadeWeek(arc.lastWeek.weekKey, now);
    }
    if (changed) { saveAll(); refreshArcadeViews(); }
    return { weekKey: arc.weekKey, changed: changed };
  }
  function hasPendingWeeklyReward() {
    const arc = progress.arcade;
    const wc = arc && arc.weekChampion;
    if (!wc || !wc.weekKey || wc.claimed) return false;
    if (arc.claimedWeekKeys.indexOf(wc.weekKey) >= 0) return false;
    return wc.weekKey < getKstWeekKey(arcadeNowMs());
  }
  function claimWeeklyReward() {
    ensureArcadeWeeklyRollover();
    const arc = progress.arcade;
    const wc = arc.weekChampion;
    if (!wc || !wc.weekKey) return { ok: false, reason: "none" };
    if (wc.claimed || arc.claimedWeekKeys.indexOf(wc.weekKey) >= 0) {
      wc.claimed = true;
      return { ok: false, reason: "already", weekKey: wc.weekKey };
    }
    const now = arcadeNowMs();
    if (wc.weekKey >= getKstWeekKey(now)) return { ok: false, reason: "not_finished" };
    const coins = wc.coins || WEEKLY_CHAMPION_COINS, xp = wc.xp || WEEKLY_CHAMPION_XP;
    progress.coins += coins;
    progress.xp += xp; // XP 2배 버프와 무관하게 정확히 +100
    arc.claimedWeekKeys.push(wc.weekKey);
    arc.claimedWeekKeys.sort();
    if (arc.claimedWeekKeys.length > 30) arc.claimedWeekKeys = arc.claimedWeekKeys.slice(-30);
    wc.claimed = true;
    const until = wc.titleUntil || (kstWeekStartMs(now) + ARCADE_WEEK_MS);
    arc.weeklyTitle = { weekKey: wc.weekKey, until: until };
    saveAll(); updateHUD(); refreshOwnLabelText(); updateOwnChatName();
    try { if (typeof window.__CAMP_SYNC__ === "function") window.__CAMP_SYNC__(); } catch (e) {}
    try { if (typeof window.__CAMP_SEND_ARCADE__ === "function") window.__CAMP_SEND_ARCADE__(); } catch (e) {}
    try { checkTitles(true); } catch (e) {}
    refreshArcadeViews();
    const modal = document.getElementById("weekly-reward-modal");
    if (modal) modal.classList.add("hidden");
    const msg = "👑 주간 명예의 전당 종합 1위! (" + wc.weekKey + " 주차) 🪙+" + coins + " · ⭐+" + xp + " XP · [👑 주간 대장] 칭호 지급!";
    showToast(msg);
    addChatMessage({ kind: "system", name: "시스템", text: msg, ts: Date.now() });
    return { ok: true, weekKey: wc.weekKey, coins: coins, xp: xp, titleUntil: until };
  }
  function maybeShowWeeklyRewardNotice(force) {
    ensureArcadeWeeklyRollover();
    if (!hasPendingWeeklyReward()) return false;
    const wc = progress.arcade.weekChampion;
    const modal = document.getElementById("weekly-reward-modal");
    if (!modal) return false;
    if (!force && !modal.classList.contains("hidden")) return false;
    const desc = document.getElementById("weekly-reward-desc");
    if (desc) desc.textContent = "🏛️ " + wc.weekKey + " 주간 명예의 전당 종합 1위 (" + wc.points + "점)! 🪙+" + wc.coins + " · ⭐+" + wc.xp + " XP · [👑 주간 대장] 칭호(1주) 보상이 도착했어요!";
    modal.classList.remove("hidden");
    return true;
  }

  // v8.7: 주간 보상 모달 버튼 바인딩 (수령 / 나중에)
  (function bindWeeklyRewardButtonsV87() {
    try {
      const claimBtn = document.getElementById("weekly-reward-claim-btn");
      if (claimBtn) claimBtn.addEventListener("click", function () { claimWeeklyReward(); });
      const laterBtn = document.getElementById("weekly-reward-later-btn");
      if (laterBtn) laterBtn.addEventListener("click", function () { const m = document.getElementById("weekly-reward-modal"); if (m) m.classList.add("hidden"); });
    } catch (e) {}
  })();

  // 게임별 1판 보상 계산식 (v7.0 지침 정확히 반영 · 순수 함수)
  //  - 갈매기똥: 10초 미만 = 기본 3코인/5XP · 10초 이상 = floor(초/5)×(+2코인,+5XP) + 아이템 · Cap 45
  //  - 고라니: 기본 5코인/10XP · floor(점수/20)×(+1코인,+2XP) (음수는 0 처리) · Cap 35
  //  - 양 Run: 기본 5코인/10XP · floor(거리/100)×(+3코인,+8XP) + 마시멜로/황금사과 · Cap 60
  //  - 보너스(상한선과 별도): PB +10/+25 · 1위 탈환 +30/+50 · 일일 3판 미션 +20코인
  function computeArcadeRewards(gameId, outcome, flags) {
    flags = flags || {};
    outcome = outcome || {};
    let base = { coins: 5, xp: 10 };
    let perf = { coins: 0, xp: 0, steps: 0 };
    let items = { coins: 0 };
    let cap = 35;
    if (gameId === "poop") {
      cap = 45; base = { coins: 3, xp: 5 };
      const t = Math.max(0, Number(outcome.time) || 0);
      if (t >= 10) { const steps = Math.floor(t / 5); perf = { coins: steps * 2, xp: steps * 5, steps: steps }; }
      items = { coins: Math.max(0, Math.floor(Number(outcome.pickupCoins) || 0)) };
    } else if (gameId === "elk") {
      cap = 35; base = { coins: 5, xp: 10 };
      const sc = Math.max(0, Math.floor(Number(outcome.score) || 0));
      const steps = Math.floor(sc / 20);
      perf = { coins: steps, xp: steps * 2, steps: steps };
      items = { coins: 0 };
    } else if (gameId === "run") {
      cap = 60; base = { coins: 5, xp: 10 };
      const d = Math.max(0, Number(outcome.dist) || 0);
      const steps = Math.floor(d / 100);
      perf = { coins: steps * 3, xp: steps * 8, steps: steps };
      items = { coins: Math.max(0, Math.floor(Number(outcome.itemCoins) || 0)) };
    }
    const rawCoins = base.coins + perf.coins + items.coins;
    const cappedCoins = Math.min(cap, rawCoins);
    const capReached = rawCoins >= cap;
    const bonus = {
      pb: { hit: !!flags.isPB, coins: flags.isPB ? ARCADE_BONUS.pbCoins : 0, xp: flags.isPB ? ARCADE_BONUS.pbXp : 0 },
      takeover: { hit: !!flags.isTakeover, coins: flags.isTakeover ? ARCADE_BONUS.takeoverCoins : 0, xp: flags.isTakeover ? ARCADE_BONUS.takeoverXp : 0 },
      daily: { hit: !!flags.missionHit, coins: flags.missionHit ? ARCADE_BONUS.dailyCoins : 0, xp: 0 }
    };
    return {
      gameId: gameId, base: base, perf: perf, items: items, rawCoins: rawCoins, cappedCoins: cappedCoins,
      cap: cap, capReached: capReached, bonus: bonus,
      totalCoins: cappedCoins + bonus.pb.coins + bonus.takeover.coins + bonus.daily.coins,
      totalXpBase: base.xp + perf.xp + bonus.pb.xp + bonus.takeover.xp
    };
  }

  // v8.2: 게시판에는 사용자가 직접 쓴 글만 — 1위 탈환 자동 로그는 채팅(boast chat + 시스템 알림)에만 남김
  function announceArcadeTakeover(msg, nick) {
    addChatMessage({ kind: "boast", name: "시스템", text: msg, ts: Date.now() });
    if (typeof window.__CAMP_SEND_CHAT__ === "function") { try { window.__CAMP_SEND_CHAT__("시스템", msg, "boast"); } catch (e) {} }
    if (typeof window.__CAMP_SEND_SYSTEM__ === "function") { try { window.__CAMP_SEND_SYSTEM__(msg); } catch (e) {} }
    showToast(msg);
  }

  function recordArcadeResult(gameId, outcome) {
    const def = ARCADE_GAME_DEFS[gameId];
    if (!def) return null;
    outcome = outcome || {};
    ensureArcadeWeeklyRollover(); // v8.7: 자정/월요일 00:00 KST 주간 초기화 보장
    const arc = progress.arcade;
    if (!arc.week) arc.week = emptyArcadeWeek();
    const nick = (profile.name || "캠퍼").slice(0, 10);
    const today = getKstDateKey();
    if (!arc.daily || arc.daily.date !== today) arc.daily = { date: today, played: { poop: false, elk: false, run: false }, missionDone: false };
    let isPB = false, isTakeover = false, bestValue = 0, maxOther = 0;
    let weekPB = false;
    if (gameId === "poop") {
      bestValue = Math.max(0, Math.round((Number(outcome.time) || 0) * 10) / 10);
      isPB = bestValue > arc.poopBest;
      if (isPB) { maxOther = arcadeMaxOther("poop"); isTakeover = bestValue > maxOther; arc.poopBest = bestValue; }
      // v8.7: 이번 주 기록도 갱신 (역대 최고 기록은 그대로 보존)
      if (bestValue > (arc.week.poopBest || 0)) { arc.week.poopBest = bestValue; weekPB = true; }
    } else if (gameId === "elk") {
      bestValue = Math.max(0, Math.floor(Number(outcome.score) || 0));
      isPB = bestValue > arc.elkBest;
      if (isPB) { maxOther = arcadeMaxOther("elk"); isTakeover = bestValue > maxOther; arc.elkBest = bestValue; }
      if (bestValue > (arc.week.elkBest || 0)) { arc.week.elkBest = bestValue; weekPB = true; }
    } else if (gameId === "run") {
      const dist = Math.max(0, Math.round((Number(outcome.dist) || 0) * 10) / 10);
      const score = Math.max(0, Math.floor(Number(outcome.score) || 0));
      const rankScore = Math.round(dist * 10 + score);
      bestValue = rankScore;
      isPB = dist > 0 && rankScore > arc.runRankScore;
      if (isPB) { maxOther = arcadeMaxOther("run"); isTakeover = rankScore > maxOther; arc.runDistBest = dist; arc.runScoreBest = score; arc.runRankScore = rankScore; }
      if (dist > 0 && rankScore > (arc.week.runRankScore || 0)) { arc.week.runDistBest = dist; arc.week.runScoreBest = score; arc.week.runRankScore = rankScore; weekPB = true; }
    }
    arc.week.plays[gameId] = (arc.week.plays[gameId] || 0) + 1;
    // 일일 3판 미션: 하루(KST 자정 00:00 기준)에 3종 게임 각 1판 이상 완료 → +20코인 (중복 지급 방지)
    arc.daily.played[gameId] = true;
    const allThree = ARCADE_GAME_IDS.every(function (g) { return !!arc.daily.played[g]; });
    let missionHit = false;
    if (allThree && !arc.daily.missionDone) { arc.daily.missionDone = true; missionHit = true; }
    const rew = computeArcadeRewards(gameId, outcome, { isPB: isPB, isTakeover: isTakeover, missionHit: missionHit });
    const xp2x = isXp2xActive();
    progress.coins += rew.totalCoins;          // 코인은 항상 1배 (XP 2배 버프 영향 없음)
    const gainedXp = grantXP(rew.totalXpBase);  // grantXP 경유 → 특제 장작 XP 2배 버프 시 XP만 2배
    arc.plays[gameId] = (arc.plays[gameId] || 0) + 1;
    arc.lastPlayedAt = Date.now();
    trackDailyMission("arcade", 1); // v8.2: 오늘의 미션 '미니게임 허브 1판' 진행
    saveAll();
    updateHUD();
    let message = "";
    if (isTakeover) {
      message = "🚨 [" + nick + "]님이 " + def.title + " 1위를 탈환했습니다! (" + arcadeRecordText(gameId, arc) + ")";
      announceArcadeTakeover(message, nick);
    }
    if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
    if (typeof window.__CAMP_SEND_ARCADE__ === "function") { try { window.__CAMP_SEND_ARCADE__(); } catch (e) {} }
    try { checkTitles(); } catch (e) {}
    refreshArcadeViews();
    return {
      gameId: gameId, title: def.title, base: rew.base, perf: rew.perf, items: rew.items, rawCoins: rew.rawCoins,
      cappedCoins: rew.cappedCoins, cap: rew.cap, capReached: rew.capReached, bonus: rew.bonus,
      totalCoins: rew.totalCoins, totalXpBase: rew.totalXpBase, gainedXp: gainedXp, xp2x: xp2x,
      isPB: isPB, isTakeover: isTakeover, bestValue: bestValue, maxOther: maxOther, message: message, weekPB: weekPB,
      daily: JSON.parse(JSON.stringify(arc.daily)), missionHit: missionHit,
      record: normalizeArcadeRecords(arc), coinsAfter: progress.coins, xpAfter: progress.xp
    };
  }

  function refreshArcadeViews() {
    if (window.Arcade && typeof window.Arcade.refreshHub === "function") { try { window.Arcade.refreshHub(); } catch (e) {} }
    // v8.7: 주간 명예의 전당 보상 대기 시 안내(중복 팝업 방지: 모달이 이미 열려 있으면 안 띄움)
    const rm = document.getElementById("rank-modal");
    if (rm && !rm.classList.contains("hidden") && window.Arcade && typeof window.Arcade.renderSummary === "function") {
      try { window.Arcade.renderSummary(); } catch (e) {}
    }
  }
  function mergeOwnArcadeBest(arc) {
    const ra = normalizeArcadeRecords(arc);
    const ca = progress.arcade;
    if (ra.poopBest > ca.poopBest) ca.poopBest = ra.poopBest;
    if (ra.elkBest > ca.elkBest) ca.elkBest = ra.elkBest;
    if (ra.runRankScore > ca.runRankScore) { ca.runDistBest = ra.runDistBest; ca.runScoreBest = ra.runScoreBest; ca.runRankScore = ra.runRankScore; }
    ARCADE_GAME_IDS.forEach(function (g) { ca.plays[g] = Math.max(ca.plays[g] || 0, ra.plays[g] || 0); });
  }
  function applyRemoteArcade(p) {
    if (!p || typeof p !== "object") return false;
    const pid = p.id || p.pid;
    if (!pid) return false;
    const arc = p.arcade;
    if (!arc || typeof arc !== "object") return false;
    if (pid === window.__CAMP_PID__) return false;
    const nm = String(p.name || "").slice(0, 10) || "친구";
    const myNorm = normNickKey(profile.name || "");
    if (myNorm && normNickKey(nm) === myNorm) { mergeOwnArcadeBest(arc); saveAll(); refreshArcadeViews(); return false; }
    const prev = window.__REMOTE_ARCADE__[pid] || { name: nm, arcade: normalizeArcadeRecords(null) };
    window.__REMOTE_ARCADE__[pid] = { name: nm, arcade: mergeArcadeRecords(prev.arcade, arc), ts: Date.now() };
    refreshArcadeViews();
    try { checkTitles(true); } catch (e) {}
    return true;
  }
  function pushRemoteNote(p) {
    if (!p || typeof p !== "object") return false;
    const author = String(p.author || "친구").slice(0, 20);
    const text = String(p.text || "").slice(0, 200);
    if (!text) return false;
    if (notes.some(function (n) { return n && n.author === author && n.text === text; })) return false;
    notes.unshift({ id: Date.now(), author: author, text: text, time: "방금 전", likes: 0, liked: false });
    if (notes.length > 25) notes.pop();
    saveAll();
    renderNotes();
    return true;
  }
  function initArcadeV7() {
    if (!window.Arcade || typeof window.Arcade.init !== "function") return false;
    window.Arcade.init({
      palettes: { WOOL_COLORS: WOOL_COLORS, FACE_TONES: FACE_TONES, ACCENTS: ACCENTS, HORN_HATS: HORN_HATS, GLASSES: GLASSES, NECKS: NECKS, FACES: FACES },
      getLook: function () { return profile; },
      getProgress: function () { return progress; },
      getCoins: function () { return progress.coins; },
      grantCoins: function (n) { progress.coins += (Number(n) || 0); },
      grantXP: grantXP,
      isXp2xActive: isXp2xActive,
      sfx: sfx,
      ensureAudio: ensureAudioContext,
      showToast: showToast,
      getKstDateKey: getKstDateKey,
      openModal: openModal,
      closeModal: closeModal,
      submitArcadeResult: recordArcadeResult,
      getMyBest: arcadeMyBest,
      getLeaderboard: arcadeLeaderboard,
      getOverall: arcadeOverall,
      gameDefs: ARCADE_GAME_DEFS,
      // ---- v8.7: 주간 명예의 전당 (이번 주 랭킹 / 역대 최고 기록 분리 · 월요일 00:00 KST 초기화) ----
      getWeekKey: function () { ensureArcadeWeeklyRollover(); return progress.arcade.weekKey; },
      getWeekInfo: function () { return weeklyResetInfo(); },
      getWeeklyMyBest: arcadeWeeklyMyBest,
      getWeeklyLeaderboard: arcadeWeeklyLeaderboard,
      getWeeklyOverall: arcadeWeeklyOverall,
      getHallOfFame: function () { ensureArcadeWeeklyRollover(); return JSON.parse(JSON.stringify(progress.arcade.hallOfFame || [])); },
      getWeeklyResetInfo: weeklyResetInfo,
      claimWeeklyReward: claimWeeklyReward,
      ensureRollover: ensureArcadeWeeklyRollover,
      weekPoints: ARCADE_WEEK_POINTS
    });
    return true;
  }

  // =========================================================
  // 19-D. v8.0: ⚽ 승부예측 · 🎟️ 미니로또 호스트 훅
  //   - 코인 차감/지급 · XP 지급 · 칭호 해금 · 채팅 공유(게시판 X) · 효과음 · 폭죽 · 토스트를 최소한으로 노출
  // =========================================================
  function addCoins(n) {
    const v = Math.floor(Number(n) || 0);
    if (v > 0) progress.coins += v;
    saveAll(); updateHUD();
    return progress.coins;
  }
  function spendCoins(n) {
    const v = Math.floor(Number(n) || 0);
    if (v < 0) return false;
    if (v === 0) return true;
    if ((progress.coins || 0) < v) return false;
    progress.coins -= v;
    saveAll(); updateHUD();
    return true;
  }
  function unlockTitle(id) {
    if (!titleById(id)) return false;
    if (progress.titles.indexOf(id) < 0) {
      progress.titles.push(id);
      saveAll();
      if (typeof renderTitleList === "function") { try { renderTitleList(); } catch (e) {} }
      if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
    }
    return true;
  }
  // v8.2: 승부예측/미니로또 축하 로그는 채팅에만 남김 (게시판에는 사용자 작성 글만 올라감)
  function postBoast(text, authorName) {
    const t = String(text || "").trim().slice(0, 80);
    if (!t) return false;
    const nick = String(authorName || profile.name || "캠퍼").slice(0, 10);
    const chatName = (nick === (profile.name || "캠퍼")) ? myChatName() : nick;
    addChatMessage({ kind: "boast", name: chatName, text: t, ts: Date.now() });
    if (typeof window.__CAMP_SEND_CHAT__ === "function") { try { window.__CAMP_SEND_CHAT__(chatName, t, "boast"); } catch (e) {} }
    return true;
  }
  function fireworkShow(ms) {
    const dur = Math.max(1000, Math.min(8000, Number(ms) || 3000));
    const endsAt = buffNow() + dur;
    startFireworkShow(endsAt, { broadcast: true });
    try { spawnFirework(0, 7.5, 0); } catch (e) {}
    fireworkShots += 1;
    return endsAt;
  }
  function updateV8NotifyDots() {
    try {
      const pNotify = !!(window.Predictions && typeof window.Predictions.hasNotify === "function" && window.Predictions.hasNotify());
      const lNotify = !!(window.Lotto && typeof window.Lotto.hasNotify === "function" && window.Lotto.hasNotify());
      // v8.3: 🪙 동전치기 — 오늘 최초 1회 무료 도전을 아직 하지 않았을 때만 빨간 점
      const cNotify = !!(window.CoinFlick && typeof window.CoinFlick.hasNotify === "function" && window.CoinFlick.hasNotify());
      const gb = document.getElementById("open-games-btn");
      if (gb) gb.classList.toggle("has-upgrade-dot", pNotify || lNotify || cNotify);
      const pt = document.getElementById("games-tab-predictions");
      if (pt) pt.classList.toggle("has-upgrade-dot", pNotify);
      const lt = document.getElementById("games-tab-lotto");
      if (lt) lt.classList.toggle("has-upgrade-dot", lNotify);
      const ct = document.getElementById("games-tab-coinflick");
      if (ct) ct.classList.toggle("has-upgrade-dot", cNotify);
    } catch (e) {}
  }

  // =========================================================
  // 19-E. v8.2: 🍀 예측 · 로또 통합 허브 · 🎯 오늘의 미션 · 🆘 캠핑 지원금
  //   · 🔔 접속 시 정산 결과 자동 알림 (중복 방지 키) · 상단 HUD 버프 표시
  // =========================================================
  let gamesTab = "predictions";
  function setGamesTab(tab) {
    gamesTab = (tab === "lotto") ? "lotto" : (tab === "coinflick") ? "coinflick" : "predictions";
    const pTab = document.getElementById("games-tab-predictions");
    const lTab = document.getElementById("games-tab-lotto");
    const cTab = document.getElementById("games-tab-coinflick");
    const pPane = document.getElementById("predictions-modal");
    const lPane = document.getElementById("lotto-modal");
    const cPane = document.getElementById("coinflick-modal");
    if (pTab) { pTab.classList.toggle("active", gamesTab === "predictions"); pTab.setAttribute("aria-selected", gamesTab === "predictions" ? "true" : "false"); }
    if (lTab) { lTab.classList.toggle("active", gamesTab === "lotto"); lTab.setAttribute("aria-selected", gamesTab === "lotto" ? "true" : "false"); }
    if (cTab) { cTab.classList.toggle("active", gamesTab === "coinflick"); cTab.setAttribute("aria-selected", gamesTab === "coinflick" ? "true" : "false"); }
    if (pPane) pPane.classList.toggle("hidden", gamesTab !== "predictions");
    if (lPane) lPane.classList.toggle("hidden", gamesTab !== "lotto");
    if (cPane) cPane.classList.toggle("hidden", gamesTab !== "coinflick");
    if (window.CoinFlick && typeof window.CoinFlick.onGamesTabChange === "function") { try { window.CoinFlick.onGamesTabChange(gamesTab); } catch (e) {} }
    updateSupportFundUI();
    updateV8NotifyDots();
    return gamesTab;
  }
  function openGamesTab(tab) {
    setGamesTab(tab);
    openModal("games-modal");
    return gamesTab;
  }
  function getGamesTab() { return gamesTab; }

  // ---- 🎯 오늘의 미션 (KST Asia/Seoul 자정 초기화 · 3종 완료 → +500코인 · +300 XP · 🟡 황금 떡밥 1개 자동 지급 · 중복 지급 방지) ----
  const DAILY_MISSION_REWARD = 500;
  const DAILY_MISSION_XP = 300;
  const DAILY_MISSION_GOLDEN_BAIT = 1;
  const DAILY_MISSION_REWARD_SHORT = "+500코인·+300XP·🟡1";
  const DAILY_MISSION_FISH_GOAL = 3;
  function dailyMissionRewardText() { return "🪙 +" + DAILY_MISSION_REWARD + "코인 · ⭐ +" + DAILY_MISSION_XP + " XP · 🟡 황금 떡밥 " + DAILY_MISSION_GOLDEN_BAIT + "개"; }
  function todayKstKey() { return getKstDateKey(); }
  function ensureDailyMission() {
    const today = todayKstKey();
    let dm = progress.dailyMission;
    if (!dm || typeof dm !== "object" || dm.date !== today) {
      dm = { date: today, fish: 0, arcade: 0, predict: 0, claimed: false };
      progress.dailyMission = dm;
    }
    dm.fish = Math.max(0, Math.min(DAILY_MISSION_FISH_GOAL, Math.floor(Number(dm.fish) || 0)));
    dm.arcade = Math.max(0, Math.min(1, Math.floor(Number(dm.arcade) || 0)));
    dm.predict = Math.max(0, Math.min(1, Math.floor(Number(dm.predict) || 0)));
    dm.claimed = !!dm.claimed;
    return dm;
  }
  function dailyMissionState() {
    const dm = ensureDailyMission();
    const done = (dm.fish >= DAILY_MISSION_FISH_GOAL ? 1 : 0) + (dm.arcade >= 1 ? 1 : 0) + (dm.predict >= 1 ? 1 : 0);
    return {
      date: dm.date, fish: dm.fish, arcade: dm.arcade, predict: dm.predict,
      done: done, total: 3, complete: done >= 3, claimed: !!dm.claimed,
      reward: DAILY_MISSION_REWARD, rewardXp: DAILY_MISSION_XP, rewardGoldenBait: DAILY_MISSION_GOLDEN_BAIT,
      rewardText: dailyMissionRewardText()
    };
  }
  function grantDailyMissionIfReady() {
    const st = dailyMissionState();
    if (!st.complete || st.claimed) return false;
    progress.dailyMission.claimed = true;
    progress.coins += DAILY_MISSION_REWARD;
    grantXP(DAILY_MISSION_XP);
    if (!progress.bait || typeof progress.bait !== "object") progress.bait = { worm: 0, shrimp: 0, golden: 0 };
    progress.bait.golden = Math.max(0, Math.floor(Number(progress.bait.golden) || 0)) + DAILY_MISSION_GOLDEN_BAIT;
    saveAll();
    updateHUD();
    try { sfx("fanfare"); } catch (e) {}
    showToast("🎯 오늘의 미션 완료! 보너스 🪙 +" + DAILY_MISSION_REWARD + "코인 · ⭐ +" + DAILY_MISSION_XP + " XP · 🟡 황금 떡밥 " + DAILY_MISSION_GOLDEN_BAIT + "개! 🎉");
    if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
    return true;
  }
  function trackDailyMission(kind, n) {
    const dm = ensureDailyMission();
    const add = Math.max(1, Math.floor(Number(n) || 1));
    if (kind === "fish") dm.fish = Math.min(DAILY_MISSION_FISH_GOAL, dm.fish + add);
    else if (kind === "arcade") dm.arcade = Math.min(1, dm.arcade + 1);
    else if (kind === "predict" || kind === "lotto" || kind === "coinflick") dm.predict = Math.min(1, dm.predict + 1);
    else return dailyMissionState();
    saveAll();
    grantDailyMissionIfReady();
    updateDailyMissionUI();
    return dailyMissionState();
  }
  function dailyMissionRowDefs(st) {
    return [
      { id: "fish", icon: "🎣", label: "낚시 3회", cur: st.fish, goal: DAILY_MISSION_FISH_GOAL, done: st.fish >= DAILY_MISSION_FISH_GOAL },
      { id: "arcade", icon: "🕹️", label: "미니게임 허브 1판", cur: st.arcade, goal: 1, done: st.arcade >= 1 },
      { id: "predict", icon: "🍀", label: "예측·로또·동전치기 1회", cur: st.predict, goal: 1, done: st.predict >= 1 }
    ];
  }
  function renderDailyMissionUI() {
    const st = dailyMissionState();
    const prog = document.getElementById("daily-mission-progress");
    if (prog) prog.textContent = st.claimed ? "완료 ✓" : st.done + "/" + st.total;
    const rew = document.getElementById("daily-mission-reward");
    if (rew) {
      rew.textContent = st.claimed ? "수령됨 ✓" : DAILY_MISSION_REWARD_SHORT;
      rew.setAttribute("title", "완료 보상: " + dailyMissionRewardText());
    }
    const panel = document.getElementById("daily-mission-panel");
    if (panel) {
      panel.classList.toggle("done", st.claimed);
      panel.classList.toggle("ready", st.complete && !st.claimed);
      panel.setAttribute("data-progress", String(st.done));
      panel.setAttribute("title", "오늘의 미션 완료 보상: " + dailyMissionRewardText());
    }
    const list = document.getElementById("daily-mission-list");
    if (list) {
      list.innerHTML = "";
      dailyMissionRowDefs(st).forEach(function (r) {
        const row = document.createElement("div");
        row.className = "dm-row" + (r.done ? " done" : "");
        row.setAttribute("data-mission", r.id);
        const nm = document.createElement("span");
        nm.className = "dm-row-label";
        nm.textContent = r.icon + " " + r.label;
        const val = document.createElement("span");
        val.className = "dm-row-state";
        val.textContent = (r.done ? "✅ " : "") + r.cur + "/" + r.goal;
        row.appendChild(nm); row.appendChild(val);
        list.appendChild(row);
      });
    }
    const status = document.getElementById("daily-mission-status");
    if (status) {
      status.textContent = st.claimed
        ? "🎉 오늘의 미션 완료 · " + dailyMissionRewardText() + " 수령됨"
        : (st.complete ? "🎉 모든 미션 완료! " + dailyMissionRewardText() + "를 받았어요" : "진행도 " + st.done + "/" + st.total + " · 모두 완료하면 " + dailyMissionRewardText() + "!");
    }
  }
  function updateDailyMissionUI() { renderDailyMissionUI(); }

  // ---- 🆘 캠핑 지원금 (보유 코인 < 50 · KST 하루 1회 · +50코인) ----
  const SUPPORT_FUND_THRESHOLD = 50;
  const SUPPORT_FUND_AMOUNT = 50;
  const SUPPORT_FUND_BTN_IDS = ["shop-support-fund-btn", "mission-support-fund-btn", "games-support-fund-btn"];
  function supportFundState() {
    const today = todayKstKey();
    const claimedToday = !!(progress.supportFund && progress.supportFund.date === today);
    const coins = Math.max(0, Math.floor(Number(progress.coins) || 0));
    const low = coins < SUPPORT_FUND_THRESHOLD;
    return { today: today, claimedToday: claimedToday, low: low, eligible: low && !claimedToday, amount: SUPPORT_FUND_AMOUNT };
  }
  function claimSupportFund() {
    const st = supportFundState();
    if (st.claimedToday) {
      showToast("오늘은 이미 받았어요! 내일 또 챙겨 드릴게요 😊");
      updateSupportFundUI();
      return false;
    }
    if (!st.low) {
      showToast("코인이 50개 이상 있어서 지금은 지원금이 필요 없어요!");
      updateSupportFundUI();
      return false;
    }
    progress.supportFund = { date: st.today };
    progress.coins += SUPPORT_FUND_AMOUNT;
    saveAll();
    updateHUD();
    try { sfx("coin"); } catch (e) {}
    showToast("🆘 캠핑 지원금 +" + SUPPORT_FUND_AMOUNT + "코인 지급! 다시 힘내 봐요 💪");
    if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} }
    return true;
  }
  function updateSupportFundUI() {
    const st = supportFundState();
    SUPPORT_FUND_BTN_IDS.forEach(function (id) {
      const b = document.getElementById(id);
      if (!b) return;
      if (st.eligible) {
        b.classList.remove("hidden");
        b.disabled = false;
        b.textContent = "🆘 캠핑 지원금 (+" + SUPPORT_FUND_AMOUNT + "코인)";
      } else if (st.low && st.claimedToday) {
        b.classList.remove("hidden");
        b.disabled = true;
        b.textContent = "오늘은 이미 받았어요 ✅";
      } else {
        b.classList.add("hidden");
        b.disabled = true;
        b.textContent = "🆘 캠핑 지원금 (+" + SUPPORT_FUND_AMOUNT + "코인)";
      }
    });
    const note = document.getElementById("mission-support-fund-note");
    if (note) {
      note.textContent = st.claimedToday
        ? "지원금은 하루 1회 · KST 자정에 다시 열려요"
        : (st.low ? "보유 코인이 50코인 미만이면 하루 1회 +50코인을 받을 수 있어요!" : "보유 코인이 50코인 이상이면 지원금 버튼이 숨겨져요");
    }
  }
  function refreshDailyUI() {
    ensureDailyMission();
    renderDailyMissionUI();
    updateSupportFundUI();
    updateHudBuff();
  }

  // ---- 상단 미니 HUD 버프 표시 (활성 버프 없으면 📖 기본 도감 수) ----
  let hudBuffCache = "";
  function hudBuffText() {
    const parts = [];
    activeBuffs().forEach(function (b) { parts.push(b.icon + " " + fmtMMSS(b.remainingMs)); });
    if (isXp2xActive()) parts.push("⭐ XP2배 " + fmtMMSS(xp2xUntil - buffNow()));
    if (parts.length > 0) return parts.slice(0, 2).join(" · ");
    return "📖 " + dexCollectedCount() + "/38";
  }
  function updateHudBuff() {
    if (!hudBuffEl) return;
    const txt = hudBuffText();
    const on = txt.indexOf("📖 ") !== 0;
    if (txt !== hudBuffCache) {
      hudBuffCache = txt;
      hudBuffEl.textContent = txt;
    }
    hudBuffEl.classList.toggle("buff-on", on);
  }

  // ---- 🔔 정산 결과 자동 알림 (접속/데이터 로드 시 새 정산 건만 1회 · 중복 방지 키) ----
  const settleNotices = [];
  let settleNoticePending = false;
  function hasNotice(key) {
    const k = String(key || "");
    if (!k) return false;
    return progress.v82Notified.indexOf(k) >= 0;
  }
  function markNotice(key) {
    const k = String(key || "");
    if (!k) return false;
    if (progress.v82Notified.indexOf(k) < 0) {
      progress.v82Notified.push(k);
      if (progress.v82Notified.length > 300) progress.v82Notified = progress.v82Notified.slice(-300);
      saveAll();
    }
    return true;
  }
  function renderSettleNotices() {
    const box = document.getElementById("settle-notice-list");
    if (!box) return;
    box.innerHTML = "";
    settleNotices.forEach(function (it) {
      const row = document.createElement("div");
      row.className = "settle-notice-row " + (it.win ? "win" : "lose");
      row.setAttribute("data-game", it.game || "");
      const tt = document.createElement("div");
      tt.className = "sn-title";
      tt.textContent = (it.icon ? it.icon + " " : "") + (it.title || "");
      const dd = document.createElement("div");
      dd.className = "sn-detail";
      dd.textContent = it.detail || "";
      row.appendChild(tt); row.appendChild(dd);
      box.appendChild(row);
    });
  }
  function showSettleNotice(items) {
    if (!Array.isArray(items) || items.length === 0) return false;
    items.forEach(function (it) { if (it) settleNotices.push(it); });
    if (settleNotices.length > 12) settleNotices.splice(0, settleNotices.length - 12);
    renderSettleNotices();
    if (entered) openModal("settle-notice-modal");
    else settleNoticePending = true;
    return true;
  }
  function flushSettleNotices() {
    if (settleNoticePending && settleNotices.length > 0) {
      settleNoticePending = false;
      openModal("settle-notice-modal");
    }
  }
  function clearSettleNotices() {
    settleNotices.length = 0;
    settleNoticePending = false;
    const box = document.getElementById("settle-notice-list");
    if (box) box.innerHTML = "";
  }
  function settleNoticeState() {
    const el = document.getElementById("settle-notice-modal");
    return { hidden: !!(el && el.classList.contains("hidden")), count: settleNotices.length, pending: settleNoticePending, items: settleNotices.slice() };
  }
  function dexSummaryText() {
    return "기본 " + dexCollectedCount() + "/38 · 변종 " + variantCollectedCount() + "/380";
  }
  function getDbBridge() {
    try { return window.__CAMP_DB__ || null; } catch (e) { return null; }
  }
  function initV8Modules() {
    const host = {
      openModal: openModal,
      closeModal: closeModal,
      getCoins: function () { return progress.coins; },
      spendCoins: spendCoins,
      addCoins: addCoins,
      grantXP: grantXP,
      unlockTitle: unlockTitle,
      checkTitles: function () { try { return checkTitles(); } catch (e) { return []; } },
      showToast: showToast,
      sfx: sfx,
      postBoast: postBoast,
      fireworkShow: fireworkShow,
      getNick: function () { return profile.name || "캠퍼"; },
      getPid: function () { return window.__CAMP_PID__ || "local"; },
      sync: function () { if (typeof window.__CAMP_SYNC__ === "function") { try { window.__CAMP_SYNC__(); } catch (e) {} } },
      updateDots: updateV8NotifyDots,
      // ---- v8.2: 통합 허브 탭 · 미션 진행 · 정산 알림 중복 방지 키 ----
      openGamesTab: openGamesTab,
      closeGamesModal: function () { closeModal("games-modal"); },
      trackMission: function (kind) { try { return trackDailyMission(kind, 1); } catch (e) { return null; } },
      hasNotice: hasNotice,
      markNotice: markNotice,
      showSettleNotice: showSettleNotice
    };
    if (window.Predictions && typeof window.Predictions.init === "function") { try { window.Predictions.init(host); } catch (e) {} }
    if (window.Lotto && typeof window.Lotto.init === "function") { try { window.Lotto.init(host); } catch (e) {} }
    // v8.3: 🪙 오늘의 동전치기 초기화 (2D Canvas · 하루 5회 누진 · 20:35 KST 라운드 · profile.__v4.coinFlick 동기화)
    if (window.CoinFlick && typeof window.CoinFlick.init === "function") {
      try {
        window.CoinFlick.init(Object.assign({}, host, {
          getCoinFlick: function () { return progress.coinFlick; },
          saveCoinFlick: function () { saveAll(); updateHUD(); },
          palettes: { WOOL_COLORS: WOOL_COLORS, FACE_TONES: FACE_TONES, ACCENTS: ACCENTS },
          getLook: function () { return profile; },
          sendCoinFlick: function () { if (typeof window.__CAMP_SEND_COINFILICK__ === "function") { try { window.__CAMP_SEND_COINFILICK__(); } catch (e) {} } }
        }));
      } catch (e) {}
    }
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
        sitting: sitting,
        chat: chatText,
        chatTs: chatTs,
        chatKind: chatKind,
        team: myTeam,
        title: effectiveTitleId(),
        teamScores: { A: progress.teamScores.A, B: progress.teamScores.B },
        profile: Object.assign({}, profile),
        progress: Object.assign({}, progress),
        score: getScore(),
        name: profile.name || "캠퍼",
        tentLv: progress.tentLv,
        yardItems: progress.yardItems.slice(),
        collection: JSON.parse(JSON.stringify(progress.collection || {})),
        chopBest: progress.chopBest || 0,
        quizCorrect: progress.quizCorrect || 0,
        // v6.5: 머리 위 버프 표시(친구 화면 동기화) + 특제 장작/XP2배 상태
        buffs: activeBuffs().map(function (b) { return { type: b.type, icon: b.icon, endsAt: b.endsAt }; }),
        superFire: isSuperFireActive(),
        xp2x: isXp2xActive(),
        variantDex: JSON.parse(JSON.stringify(progress.variantDex || {})),
        // v7.0: 미니게임 허브 기록 (profileExtras __v4.arcade · broadcast arcade)
        arcade: normalizeArcadeRecords(progress.arcade),
        // v8.3: 🪙 오늘의 동전치기 기록 (profile.__v4.coinFlick · broadcast coinflick)
        coinFlick: normalizeCoinFlickRecords(progress.coinFlick),
        // v8.4: 🎯 30초 프리킥 기록 (profile.__v4.freeKick · broadcast freekick)
        freeKick: normalizeFreeKickRecords(progress.freeKick),
        freeKickBest: progress.freeKickBest || 0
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
    setRemoteRankings: function (rows) {
      window.__REMOTE_RANKINGS__ = rows;
      window.__CAMP_RANKINGS_READY__ = true; // v8.3: 동전치기 지난 라운드 정산은 친구 목록 도착 후에
      refreshArcadeViews();
      if (window.CoinFlick && typeof window.CoinFlick.onRemoteUpdate === "function") { try { window.CoinFlick.onRemoteUpdate(); } catch (e) {} }
      try { checkTitles(true); } catch (e) {}
    },
    pushRemoteChat: function (id, name, text, kind) {
      const k = (kind === "boast") ? "boast" : "friend";
      const lim = (kind === "boast") ? 80 : 36;
      // v8.6: 마지막 대화 배너는 유저가 직접 쓴 채팅(friend)만 — 친구 자랑(boast)은 [📢 알림] 탭으로만
      if (k === "friend") pushLastChat("p:" + id, name, text, false);
      addChatMessage({ kind: k, name: name || "친구", text: String(text || "").slice(0, lim), ts: Date.now() });
    },
    applyServerProfile: applyServerProfile,
    setTentOwner: setTentOwner,
    dedupeRankings: dedupeRankings,
    setRemoteTent: function (slot, name, lv, yard, accentIdx) {
      setTentOwner(slot, { name: name, lv: lv, yard: yard, accentIdx: accentIdx, offline: false });
    },
    clearRemoteTent: function (slot) {
      setTentOwner(slot, { empty: true, accentIdx: slot % 6 });
    },
    // ---- v5 realtime hooks ----
    applyRemoteTeamScores: function (a, b, target) {
      if (typeof a !== "number" || !isFinite(a)) return;
      if (typeof b !== "number" || !isFinite(b)) return;
      progress.teamScores.A = Math.max(0, Math.floor(a));
      progress.teamScores.B = Math.max(0, Math.floor(b));
      if ([0, 3, 5].indexOf(target) >= 0 && target !== progress.matchTarget) progress.matchTarget = target;
      // 새 판 시작(0:0) 동기화 → 승리 배너 접기
      if (progress.teamScores.A === 0 && progress.teamScores.B === 0) { matchWinner = null; hideVictoryBanner(); }
      saveAll();
      updateTeamHUD();
    },
    applyRemoteMatchWin: applyRemoteMatchWin,
    applyRemoteQuizStart: applyRemoteQuizStart,
    applyRemoteQuizWin: applyRemoteQuizWin,
    applyRemoteGoal: function (scorer, team) {
      const tm = TEAMS[team] || TEAMS.A;
      showGoalBanner("GOAL! " + (scorer || "친구"), tm.name + " +1  ·  " + progress.teamScores.A + " : " + progress.teamScores.B);
      const gx = team === "A" ? -PITCH_HALF_W : PITCH_HALF_W;
      spawnFirework(gx, 2.2, PITCH_Z);
      spawnBurst(gx, 2.0, PITCH_Z, [tm.colorHex, 0xffe066, 0xffffff, 0x5ab2ff], 18, 0.12);
      spawnRing(gx, 0.1, PITCH_Z, tm.colorHex, 0.6, 4.2, 0.8, 0.12);
      showToast("⚽ 친구 골! GOAL!! " + (scorer || "친구") + " · " + tm.name + " +1");
      addChatMessage({ kind: "system", name: "시스템", text: "⚽ GOAL! " + (scorer || "친구") + " · " + tm.name + " +1", ts: Date.now() });
    },
    showGoalBanner: showGoalBanner,
    // ---- v6.0 realtime hooks ----
    formatDisplayName: formatDisplayName,
    applyRemoteFever: applyRemoteFever,
    // v8.7: ✨ 황금 보물상자 실시간 동기화(spawn/claim/expire)
    applyRemoteChest: applyRemoteChest,
    applyRemoteEmote: applyRemoteEmote,
    // ---- v6.5 realtime hooks ----
    applyRemoteFirework: applyRemoteFirework,
    applyRemoteSuperfire: applyRemoteSuperfire,
    renderBuffTag: renderBuffTag,
    // ---- v7.0 realtime hooks: 미니게임 허브 기록 broadcast(arcade) · 게시판 note broadcast ----
    applyRemoteArcade: applyRemoteArcade,
    // ---- v8.3 realtime hook: 🪙 동전치기 기록 broadcast(coinflick) ----
    applyRemoteCoinFlick: applyRemoteCoinFlick,
    // ---- v8.4 realtime hook: 🎯 30초 프리킥 기록 broadcast(freekick) ----
    applyRemoteFreeKick: applyRemoteFreeKick,
    pushRemoteNote: pushRemoteNote,
    pushRemoteSystem: function (text) {
      const t = String(text || "").trim().slice(0, 80);
      if (!t) return;
      // v7.0: 같은 문구가 직전 chat broadcast로 이미 들어왔으면 채팅 중복 등록 방지(토스트만)
      const lastChat = chatHistory[chatHistory.length - 1];
      if (!(lastChat && lastChat.text === t)) addChatMessage({ kind: "system", name: "시스템", text: t, ts: Date.now() });
      showToast(t.slice(0, 60));
    },
    getTeam: function () { return myTeam; },
    getTeamColorHex: function (team) { return team && TEAMS[team] ? TEAMS[team].colorHex : null; },
    getTeamCss: function (team) { return team && TEAMS[team] ? TEAMS[team].css : null; },
    // ---- v8.0 hooks: 승부예측 · 미니로또 (코인 차감/지급 · XP · 칭호 · 채팅 공유 · 효과음 · 폭죽 · 토스트) ----
    getCoins: function () { return progress.coins; },
    spendCoins: spendCoins,
    addCoins: addCoins,
    grantXP: grantXP,
    unlockTitle: unlockTitle,
    postBoast: postBoast,
    fireworkShow: fireworkShow,
    sfx: sfx,
    getDb: getDbBridge,
    getKstDateKey: getKstDateKey,
    updateV8NotifyDots: updateV8NotifyDots,
    // ---- v8.2 hooks: 🍀 예측·로또 통합 허브 · 🎯 오늘의 미션 · 🆘 캠핑 지원금 · 🔔 정산 알림 ----
    openGamesTab: openGamesTab,
    setGamesTab: setGamesTab,
    getGamesTab: getGamesTab,
    trackMission: function (kind) { return trackDailyMission(kind, 1); },
    dailyMissionState: dailyMissionState,
    claimSupportFund: claimSupportFund,
    supportFundState: supportFundState,
    showSettleNotice: showSettleNotice,
    hasNotice: hasNotice,
    markNotice: markNotice,
    dexSummaryText: dexSummaryText
  };

  // =========================================================
  // 20-B. v6.0: 테스트/놀이용 내부 훅 (window.__CAMP_TEST__)
  //   일반 플레이어 화면에는 아무 버튼도 노출하지 않고 콘솔/훅으로만 즉시 트리거
  // =========================================================
  window.__CAMP_TEST__ = {
    triggerFever: triggerFever,
    endFever: endFever,
    applyRemoteFever: applyRemoteFever,
    feverState: function () {
      return {
        type: fever.type, bucket: fever.bucket, startsAt: fever.startsAt, endsAt: fever.endsAt, manual: fever.manual,
        remaining: feverRemainingMs(), blackoutMix: blackoutMix, flashlightOn: flashlightOn,
        flashlightIntensity: flashlight.intensity, goldPondVisible: goldPondGroup.visible, ballScale: ball.scale.x
      };
    },
    setFeverClock: function (ms) { feverClockOverride = (ms === null || ms === undefined) ? null : ms; },
    feverNow: feverNowMs,
    feverBucketOf: feverBucketOf,
    feverTypeForBucket: feverTypeForBucket,
    FEVER_TYPES: FEVER_TYPES,
    FEVER_ORDER: FEVER_ORDER,
    FEVER_PERIOD_MS: FEVER_PERIOD_MS,
    getFeverBanner: function () {
      const el = document.getElementById("fever-banner");
      return {
        hidden: el.classList.contains("hidden"), cls: el.className,
        name: document.getElementById("fever-banner-name").textContent,
        time: document.getElementById("fever-banner-time").textContent,
        fill: document.getElementById("fever-bar-fill").style.width
      };
    },
    sendEmote: sendEmote,
    activeEmotes: activeEmotes,
    computeFishWeights: computeFishWeights,
    fishPeriodNow: fishPeriodNow,
    fishWaitRange: fishWaitRange,
    RODS: RODS,
    rodInfo: rodInfo,
    buyOrEquipRod: buyOrEquipRod,
    FISH_DEX: FISH_DEX,
    FISH_CATEGORIES: FISH_CATEGORIES,
    DEX_MILESTONES: DEX_MILESTONES,
    TITLES: TITLES,
    PERIOD_TITLES: PERIOD_TITLES,
    effectiveTitleId: effectiveTitleId,
    setSelectedTitle: setSelectedTitle,
    checkTitles: checkTitles,
    formatDisplayName: formatDisplayName,
    checkDexMilestones: checkDexMilestones,
    // ---- v6.5 hooks ----
    FISH_VARIANTS: FISH_VARIANTS,
    FISH_POINTS: FISH_POINTS,
    BAITS: BAITS,
    CONSUMABLES: CONSUMABLES,
    VARIANT_MILESTONES: VARIANT_MILESTONES,
    FISH_DEX_TOTAL: FISH_DEX_TOTAL,
    BUFF_DEFS: BUFF_DEFS,
    BUFF_DURATION_MS: BUFF_DURATION_MS,
    variantById: variantById,
    isVariantCollected: isVariantCollected,
    variantCollectedCount: variantCollectedCount,
    variantPct: variantPct,
    rollFishVariant: rollFishVariant,
    computeVariantWeights: computeVariantWeights,
    pointMulFor: pointMulFor,
    computeFishWeights: computeFishWeights,
    fishWaitRange: fishWaitRange,
    setFishPoint: setFishPoint,
    getFishPoint: function () { return fishPoint; },
    selectBait: selectBait,
    getSelectedBait: function () { return selectedBait; },
    buyConsumable: buyConsumable,
    useConsumable: useConsumable,
    launchFirework: launchFirework,
    useSuperwood: useSuperwood,
    applyRemoteFirework: applyRemoteFirework,
    applyRemoteSuperfire: applyRemoteSuperfire,
    settleLastCatch: settleLastCatch,
    closeFishPanel: closeFishPanel,
    autoSellUnsettledCatch: autoSellUnsettledCatch,
    getLastFishCatch: function () { return lastFishCatch; },
    showFishResultCard: showFishResultCard,
    toggleCodexUnowned: toggleCodexUnowned,
    getCodexUnownedOnly: function () { return codexUnownedOnly; },
    showCodexVariantTip: showCodexVariantTip,
    getCodexVariantTip: function () { return codexVariantTipText; },
    checkVariantMilestones: checkVariantMilestones,
    applyBuff: applyBuff,
    isBuffActive: isBuffActive,
    activeBuffs: activeBuffs,
    buffMul: buffMul,
    setBuffClock: function (ms) { buffClockOverride = (ms === null || ms === undefined) ? null : ms; },
    buffNow: buffNow,
    fmtMMSS: fmtMMSS,
    isSuperFireActive: isSuperFireActive,
    isXp2xActive: isXp2xActive,
    grantXP: grantXP,
    getXp2xBanner: function () {
      const el = document.getElementById("xp2x-banner");
      return { hidden: el.classList.contains("hidden"), time: document.getElementById("xp2x-time").textContent };
    },
    getSuperFireState: function () {
      return { superFireActive: isSuperFireActive(), xp2xActive: isXp2xActive(), superFireUntil: superFireUntil, xp2xUntil: xp2xUntil, flameScale: flames[0].mesh.scale.x, flameMul: isSuperFireActive() ? 2 : 1 };
    },
    getFireworkState: function () {
      return { shows: fireworkShows.length, shots: fireworkShots, items: progress.items.firework };
    },
    getSoundState: function () {
      return { enabled: soundEnabled, ctxCreated: soundStats.ctxCreated, tones: soundStats.tones, lastChopFreq: soundStats.lastChopFreq, stats: Object.assign({}, soundStats) };
    },
    sfx: sfx,
    toggleSound: toggleSound,
    setSoundEnabled: function (v) { return toggleSound(!!v); },
    ensureAudioContext: ensureAudioContext,
    renderCustomizerUI: renderCustomizerUI,
    updateHUD: updateHUD,
    renderShop: renderShop,
    renderCodex: renderCodex,
    // ---- v8.2 hooks: 🍀 통합 허브 · 🎯 오늘의 미션 · 🆘 지원금 · 🔔 정산 알림 · 상단 HUD 버프 ----
    openGamesTab: openGamesTab,
    setGamesTab: setGamesTab,
    getGamesTab: getGamesTab,
    getHudBuff: function () { return { text: hudBuffEl ? hudBuffEl.textContent : "", hasBuff: !!(hudBuffEl && hudBuffEl.classList.contains("buff-on")), comboElExists: !!document.getElementById("hud-combo") }; },
    dexSummaryText: dexSummaryText,
    dailyMission: {
      state: dailyMissionState,
      track: trackDailyMission,
      grant: grantDailyMissionIfReady,
      ensure: ensureDailyMission,
      render: renderDailyMissionUI,
      REWARD: DAILY_MISSION_REWARD,
      FISH_GOAL: DAILY_MISSION_FISH_GOAL
    },
    supportFund: {
      state: supportFundState,
      claim: claimSupportFund,
      render: updateSupportFundUI,
      THRESHOLD: SUPPORT_FUND_THRESHOLD,
      AMOUNT: SUPPORT_FUND_AMOUNT
    },
    settleNotice: {
      show: showSettleNotice,
      state: settleNoticeState,
      clear: clearSettleNotices,
      hasNotice: hasNotice,
      markNotice: markNotice
    },
    // ---- v8.3 hooks: 🪙 오늘의 동전치기 ----
    applyRemoteCoinFlick: applyRemoteCoinFlick,
    coinFlickRemote: function () { return JSON.parse(JSON.stringify(window.__REMOTE_COINFILICK__ || {})); },
    coinFlickState: function () { return normalizeCoinFlickRecords(progress.coinFlick); },
    refreshDailyUI: refreshDailyUI,
    openShop: function () { renderShop(); openModal("shop-modal"); },
    openFish: function () { updateFishUI(); resetFishState(); openModal("fish-modal"); },
    openCodex: openCodex,
    // ---- v7.0 hooks: 미니게임 허브 ----
    getKstDateKey: getKstDateKey,
    arcade: {
      GAMES: ARCADE_GAME_DEFS,
      GAME_IDS: ARCADE_GAME_IDS,
      BONUS: ARCADE_BONUS,
      RANK_POINTS: ARCADE_RANK_POINTS,
      computeRewards: computeArcadeRewards,
      recordResult: recordArcadeResult,
      leaderboard: arcadeLeaderboard,
      overall: arcadeOverall,
      isKing: arcadeIsKing,
      myBest: arcadeMyBest,
      maxOther: arcadeMaxOther,
      collectPlayers: function () { const out = []; arcadeCollectPlayers().forEach(function (p) { out.push({ name: p.name, me: p.me, pid: p.pid, arcade: p.arcade }); }); return out; },
      applyRemoteArcade: applyRemoteArcade,
      pushRemoteNote: pushRemoteNote,
      normalize: normalizeArcadeRecords,
      getRemoteArcade: function () { return JSON.parse(JSON.stringify(window.__REMOTE_ARCADE__ || {})); },
      // ---- v8.7: 주간 명예의 전당 ----
      WEEK_POINTS: ARCADE_WEEK_POINTS,
      weeklyLeaderboard: arcadeWeeklyLeaderboard,
      weeklyOverall: arcadeWeeklyOverall,
      weeklyMyBest: arcadeWeeklyMyBest,
      weekKey: getKstWeekKey,
      weekStartMs: kstWeekStartMs,
      weekRangeLabel: getKstWeekRangeLabel,
      weekCountdownText: formatWeekCountdown,
      weekResetInfo: weeklyResetInfo,
      ensureRollover: ensureArcadeWeeklyRollover,
      settleWeek: settleArcadeWeek,
      hallOfFame: function () { return JSON.parse(JSON.stringify(progress.arcade.hallOfFame || [])); },
      weekChampion: function () { return progress.arcade.weekChampion ? JSON.parse(JSON.stringify(progress.arcade.weekChampion)) : null; },
      weeklyTitle: function () { return JSON.parse(JSON.stringify(progress.arcade.weeklyTitle || { weekKey: "", until: 0 })); },
      claimedWeekKeys: function () { return (progress.arcade.claimedWeekKeys || []).slice(); },
      settledWeekKeys: function () { return (progress.arcade.settledWeekKeys || []).slice(); },
      hasPendingWeeklyReward: hasPendingWeeklyReward,
      claimWeeklyReward: claimWeeklyReward,
      showWeeklyRewardNotice: maybeShowWeeklyRewardNotice,
      setClock: function (ms) { arcadeClockOverride = (ms === null || ms === undefined) ? null : ms; },
      now: arcadeNowMs,
      effectiveTitleId: effectiveTitleId,
      isWeeklyBossActive: isWeeklyBossActive,
      getRankScope: function () { return (window.Arcade && typeof window.Arcade.getRankScope === "function") ? window.Arcade.getRankScope() : "week"; },
      setRankScope: function (s) { return (window.Arcade && typeof window.Arcade.setRankScope === "function") ? window.Arcade.setRankScope(s) : "week"; }
    },
    // ---- v7.1 hooks: 🕹️ 미니게임 허브 3D 부스 ----
    arcadeHub: {
      spot: function () { return { x: arcadeHubSpot.x, z: arcadeHubSpot.z, radius: ARCADE_HUB_INTERACT_RADIUS, deckHalfW: ARCADE_HUB_DECK_HALF_W, deckHalfD: ARCADE_HUB_DECK_HALF_D }; },
      state: function () {
        return {
          nightK: arcadeHubNightK, neonK: arcadeHubNeonK,
          neonLightIntensity: arcadeNeonLight.intensity, neonLightColorHex: arcadeNeonLight.color.getHex(),
          glowOpacity: arcadeGlowMat.opacity,
          machineCount: arcadeHubMachines.length, screenCount: arcadeHubScreens.length,
          screenHexes: arcadeHubScreens.map(function (m) { return m.material.color.getHex(); }),
          pennantCount: arcadeHubPennants.length, bulbCount: arcadeHubBulbs.length,
          signText: arcadeHubSign.userData.text, signVisible: arcadeHubSign.visible,
          neonStripCount: arcadeHubNeonMats.length,
          colliders: arcadeHubColliders.map(function (c) { return { x: c.x, z: c.z, r: c.r }; })
        };
      },
      group: function () { return arcadeHubGroup; },
      machines: function () { return arcadeHubMachines; },
      sign: function () { return arcadeHubSign; },
      light: function () { return arcadeNeonLight; },
      glow: function () { return arcadeGlow; },
      openFromWorld: openArcadeHubFromWorld,
      clickAt: tryOpenArcadeHubFromPointer
    },
    // ---- v8.3 hooks: 🍀 럭키 캠프 통합 3D 부스 (승부예측 · 미니로또 · 동전치기) ----
    luckyCampBooth: {
      spot: function () { return { x: lottoBoothSpot.x, z: lottoBoothSpot.z, radius: LOTTO_BOOTH_INTERACT_RADIUS, deckHalfW: LOTTO_BOOTH_DECK_HALF_W, deckHalfD: LOTTO_BOOTH_DECK_HALF_D }; },
      state: function () {
        return {
          nightK: lottoBoothNightK, neonK: lottoBoothNeonK,
          lightIntensity: lottoBoothLight.intensity, lightColorHex: lottoBoothLight.color.getHex(),
          glowOpacity: lottoGlowMat.opacity,
          marqueeText: lottoBoothMarquee.userData.text,
          marqueeSubText: lottoBoothMarquee.userData.subText || "",
          marqueeDrawTexts: (lottoBoothMarquee.userData.canvas && lottoBoothMarquee.userData.canvas._texts) ? lottoBoothMarquee.userData.canvas._texts.map(function (t) { return t.t; }) : [],
          signText: lottoBoothSign.userData.text, signVisible: lottoBoothSign.visible,
          bulbCount: lottoBoothBulbs.length, ballCount: lottoBoothBalls.length,
          coinCount: luckyBoothCoins.length, footballCount: luckyBoothFootball ? 1 : 0,
          ballNumbers: lottoBoothBalls.map(function (b) { return b.userData.number; }),
          ballColors: lottoBoothBalls.map(function (b) { return b.userData.colorHex; }),
          ballPositions: lottoBoothBalls.map(function (b) { return { x: b.position.x, y: b.position.y, z: b.position.z, ry: b.rotation.y }; }),
          colliders: lottoBoothColliders.map(function (c) { return { x: c.x, z: c.z, r: c.r }; })
        };
      },
      group: function () { return lottoBoothGroup; },
      sign: function () { return lottoBoothSign; },
      marquee: function () { return lottoBoothMarquee; },
      light: function () { return lottoBoothLight; },
      glow: function () { return lottoGlow; },
      balls: function () { return lottoBoothBalls; },
      coins: function () { return luckyBoothCoins; },
      football: function () { return luckyBoothFootball; },
      defaultTab: luckyCampDefaultTab,
      openFromWorld: openLuckyCampBoothFromWorld,
      clickAt: tryOpenLuckyCampBoothFromPointer
    },
    luckyCamp: {
      defaultTab: luckyCampDefaultTab,
      openFromWorld: openLuckyCampBoothFromWorld,
      clickAt: tryOpenLuckyCampBoothFromPointer
    },
    // ---- v8.4 hooks: ⚽ 축구장 동선 · 스코어보드 구역 · 🎯 30초 과녁 프리킥 (+ v8.5: 난이도 업) ----
    freeKick: {
      state: freeKickState,
      start: startFreeKick,
      shoot: shootFreeKick,
      stop: endFreeKick,
      setAim: setFreeKickAim,
      targetAt: freeKickTargetAt,
      goldenZAt: freeKickGoldenZAt,
      multiplierFor: freeKickMultiplierFor,
      computeRewards: computeFreeKickRewards,
      leaderboard: freeKickLeaderboard,
      maxOther: freeKickMaxOther,
      applyRemote: applyRemoteFreeKick,
      remote: function () { return JSON.parse(JSON.stringify(window.__REMOTE_FREEKICK__ || {})); },
      record: function () { return normalizeFreeKickRecords(progress.freeKick); },
      normalize: normalizeFreeKickRecords,
      merge: mergeFreeKickRecords,
      // ---- v8.5 확인/제어: 난이도 · 스웨이 · 골키퍼 · 선방 ----
      difficulty: freeKickDifficultyFor,
      DIFF: FK_DIFF_TIERS,
      swayAt: freeKickSwayAt,
      reticleAt: freeKickReticleAt,
      keeperZAt: freeKickKeeperZAt,
      keeperSaves: freeKickKeeperSaves,
      sway: function () {
        return {
          z: freeKick.swayZ, y: freeKick.swayY, reticleZ: freeKick.reticleZ, reticleY: freeKick.reticleY,
          aimZ: freeKick.aimZ, aimY: freeKick.aimY, mul: freeKickDifficultyFor(freeKick.streak).sway
        };
      },
      keeper: {
        state: function () {
          return {
            x: FK_KEEPER_X, z: Math.round(freeKick.keeperZ * 1000) / 1000, phase: Math.round(freeKick.keeperPhase * 1000) / 1000,
            speedMul: freeKickDifficultyFor(freeKick.streak).keeperSpeed, halfW: FK_KEEPER_HALF_W, reachY: FK_KEEPER_REACH_Y,
            amp: FK_KEEPER_AMP, period: FK_KEEPER_PERIOD, frozen: !!freeKick.keeperFrozen,
            diveT: Math.round(freeKick.keeperDiveT * 1000) / 1000, diveDir: freeKick.keeperDiveDir,
            visible: !!(fkKeeper && fkKeeper.visible), meshX: fkKeeper ? fkKeeper.position.x : null,
            meshZ: fkKeeper ? Math.round(fkKeeper.position.z * 1000) / 1000 : null,
            meshY: fkKeeper ? Math.round(fkKeeper.position.y * 1000) / 1000 : null,
            meshRotX: fkKeeper ? fkKeeper.rotation.x : null, childCount: fkKeeper ? fkKeeper.children.length : 0
          };
        },
        freeze: function (on) { freeKick.keeperFrozen = (on === undefined) ? true : !!on; return freeKick.keeperFrozen; },
        setZ: function (z, freeze) {
          const cl = Math.max(PITCH_Z - FK_KEEPER_AMP, Math.min(PITCH_Z + FK_KEEPER_AMP, Number(z) || PITCH_Z));
          freeKick.keeperPhase = Math.acos(Math.max(-1, Math.min(1, (cl - PITCH_Z) / FK_KEEPER_AMP)));
          freeKick.keeperZ = freeKickKeeperZAt(freeKick.keeperPhase);
          if (freeze !== false) freeKick.keeperFrozen = true;
          updateFreeKickMeshes();
          return freeKick.keeperZ;
        }
      },
      saves: function () { return freeKick.saves; },
      setRandom: function (fn) { fkRand = (typeof fn === "function") ? fn : Math.random; },
      resetAim: resetFreeKickAimForNextShot,
      TARGETS: FK_TARGETS, GOLDEN: FK_GOLDEN, REWARDS: FK_REWARDS, COMBO: FK_COMBO,
      CONST: { goalSide: FK_GOAL_SIDE, goalX: FK_GOAL_X, goalPlaneX: FK_GOAL_PLANE_X, shotX: FK_SHOT_X, shotZ: FK_SHOT_Z, duration: FK_DURATION, goldenExtSec: FK_GOLDEN_EXT_SEC, goldenExtCap: FK_GOLDEN_EXT_CAP, respawnDelay: FK_RESPAWN_DELAY, goldenPeriod: FK_GOLDEN_PERIOD, goldenAmp: FK_GOLDEN_AMP, flightTime: FK_FLIGHT_TIME, aimMinZ: FK_AIM_MIN_Z, aimMaxZ: FK_AIM_MAX_Z, aimMinY: FK_AIM_MIN_Y, aimMaxY: FK_AIM_MAX_Y, ballFeet: FK_BALL_FEET,
        keeperX: FK_KEEPER_X, keeperHalfW: FK_KEEPER_HALF_W, keeperReachY: FK_KEEPER_REACH_Y, keeperAmp: FK_KEEPER_AMP, keeperPeriod: FK_KEEPER_PERIOD, keeperDiveTime: FK_KEEPER_DIVE_TIME,
        resetCenterY: FK_RESET_CENTER_Y, resetRangeZ: FK_RESET_RANGE_Z, resetRangeY: FK_RESET_RANGE_Y, swayZ1: FK_SWAY_Z1, swayZ2: FK_SWAY_Z2, swayZP: FK_SWAY_ZP, swayY1: FK_SWAY_Y1, swayY2: FK_SWAY_Y2, swayYP: FK_SWAY_YP },
      meshes: function () {
        const scales = {};
        FK_FIXED_ORDER.forEach(function (id) { if (fkTargetMeshes[id]) scales[id] = Math.round(fkTargetMeshes[id].scale.y * 1000) / 1000; });
        return {
          groupVisible: fkGroup.visible, targetNames: Object.keys(fkTargetMeshes).map(function (k) { return fkTargetMeshes[k].name; }),
          goldenZ: fkTargetMeshes.golden.position.z, goldenScale: Math.round(fkTargetMeshes.golden.scale.y * 1000) / 1000, targetScales: scales,
          reticle: { z: fkReticle.position.z, y: fkReticle.position.y, visible: fkReticle.visible },
          keeper: { visible: !!(fkKeeper && fkKeeper.visible), x: fkKeeper ? fkKeeper.position.x : null, z: fkKeeper ? fkKeeper.position.z : null, name: fkKeeper ? fkKeeper.name : null, childCount: fkKeeper ? fkKeeper.children.length : 0 }
        };
      },
      resultRows: function () { return document.getElementById("fk-result-rows").innerHTML; },
      ball: function () { return { x: ball.position.x, y: ball.position.y, z: ball.position.z, visible: ball.visible }; }
    },
    // ---- v8.5 hooks: 🛝 장작 패기 옆 방방이(트램펄린) ----
    trampoline: {
      spot: function () {
        return {
          x: TRAMP_SPOT.x, z: TRAMP_SPOT.z, radius: TRAMP_RADIUS, matRadius: TRAMP_MAT_RADIUS, surfaceY: TRAMP_SURFACE_Y,
          baseV: TRAMP_JUMP_BASE_V, maxBonus: TRAMP_JUMP_MAX_BONUS, gravity: 18.5, normalJumpV: 6.6,
          chopX: chopSpot.x, chopZ: chopSpot.z
        };
      },
      isOnMat: trampolineOnMatAt,
      bounceV: trampolineBounceV,
      state: function () {
        const names = [];
        let sprites = 0, canvasTex = 0, labels = 0;
        trampolineGroup.traverse(function (o) {
          if (o.name) names.push(o.name);
          if (o.isSprite) sprites += 1;
          if (o.material && o.material.map && o.material.map.isCanvasTexture) canvasTex += 1;
          if (o.name && /label|sign/i.test(o.name)) labels += 1;
        });
        const inGroup = {};
        names.forEach(function (n) { inGroup[n] = (inGroup[n] || 0) + 1; });
        return {
          bounces: trampoline.bounces, squash: Math.round(trampoline.squash * 1000) / 1000, cooldown: Math.round(trampoline.cooldown * 1000) / 1000,
          lastV: Math.round(trampoline.lastV * 1000) / 1000, peakY: Math.round(trampoline.peakY * 1000) / 1000, onMat: !!trampoline.onMat,
          matY: Math.round(trampMatRig.position.y * 1000) / 1000, matScale: Math.round(trampMatRig.scale.x * 1000) / 1000,
          matOpacity: trampMat.material.opacity, matColorHex: trampMat.material.color.getHex(), padColorHex: trampPad.material.color.getHex(),
          children: trampolineGroup.children.length, names: names,
          legCount: inGroup["trampoline-leg"] || 0, footCount: inGroup["trampoline-foot"] || 0, springCount: inGroup["trampoline-spring"] || 0,
          padCount: inGroup["trampoline-pad"] || 0, stripeCount: inGroup["trampoline-pad-stripe"] || 0,
          matCount: inGroup["trampoline-mat"] || 0, ringCount: inGroup["trampoline-mat-ring"] || 0, starCount: inGroup["trampoline-mat-star"] || 0,
          rimCount: inGroup["trampoline-rim"] || 0, stepCount: inGroup["trampoline-step"] || 0,
          spriteCount: sprites, canvasTexCount: canvasTex, labelOrSignCount: labels,
          groupX: trampolineGroup.position.x, groupZ: trampolineGroup.position.z, groupVisible: trampolineGroup.visible
        };
      },
      group: function () { return trampolineGroup; },
      matRig: function () { return trampMatRig; },
      // 기존 콜라이더 · 텐트 마당 · 시설 중심과의 최소 여유(겹침 검증 — 양수면 겹침 0)
      clearance: function () {
        let minCol = Infinity, worstCol = null;
        for (let i = 0; i < colliders.length; i++) {
          const c = colliders[i];
          if (!c || !(c.r > 0)) continue;
          const gap = Math.hypot(c.x - TRAMP_SPOT.x, c.z - TRAMP_SPOT.z) - c.r - TRAMP_RADIUS;
          if (gap < minCol) { minCol = gap; worstCol = { x: c.x, z: c.z, r: c.r }; }
        }
        let minYard = Infinity, worstYard = null;
        for (let i = 0; i < yards.length; i++) {
          const gap = Math.hypot(yards[i].cx - TRAMP_SPOT.x, yards[i].cz - TRAMP_SPOT.z) - YARD_RADIUS - TRAMP_RADIUS;
          if (gap < minYard) { minYard = gap; worstYard = { idx: i, cx: yards[i].cx, cz: yards[i].cz }; }
        }
        const spots = [
          ["campfire", 0, 0, 1.45], ["chop", chopSpot.x, chopSpot.z, 0.95], ["pond", pondSpot.x, pondSpot.z, 2.1],
          ["board", boardSpot.x, boardSpot.z, 1.05], ["shop", shopSpot.x, shopSpot.z, 1.35],
          ["arcadeHub", arcadeHubSpot.x, arcadeHubSpot.z, 2.6], ["luckyCamp", lottoBoothSpot.x, lottoBoothSpot.z, 2.6],
          ["train", trainCenter.x, trainCenter.z, 3.0], ["pitchNorthGate", PITCH_ENTRANCE.x, PITCH_ENTRANCE.z, 2.5]
        ];
        let minSpot = Infinity, worstSpot = null;
        spots.forEach(function (s) {
          const gap = Math.hypot(s[1] - TRAMP_SPOT.x, s[2] - TRAMP_SPOT.z) - s[3] - TRAMP_RADIUS;
          if (gap < minSpot) { minSpot = gap; worstSpot = s[0]; }
        });
        return {
          minColGap: Math.round(minCol * 1000) / 1000, worstCol: worstCol,
          minYardGap: Math.round(minYard * 1000) / 1000, worstYard: worstYard,
          minSpotGap: Math.round(minSpot * 1000) / 1000, worstSpot: worstSpot,
          distToChop: Math.round(Math.hypot(TRAMP_SPOT.x - chopSpot.x, TRAMP_SPOT.z - chopSpot.z) * 1000) / 1000,
          distToOrigin: Math.round(Math.hypot(TRAMP_SPOT.x, TRAMP_SPOT.z) * 1000) / 1000
        };
      },
      reset: function () { trampoline.bounces = 0; trampoline.squash = 0; trampoline.cooldown = 0; trampoline.lastV = 0; trampoline.peakY = 0; },
      collidersCount: function () { return colliders.length; }
    },
    pitchGate: {
      state: pitchGateState,
      group: function () { return pitchGateGroup; },
      sign: function () { return pitchGateSign; },
      stones: function () { return pitchSteppingStones; }
    },
    pitch: {
      bounds: FIELD_BOUNDS, entrance: PITCH_ENTRANCE, northGap: FENCE_NORTH_GAP, southGap: FENCE_SOUTH_GAP,
      inZone: inPitchZone, jumpToEntrance: jumpToPitchEntrance,
      player: function () { return { x: playerObj.root.position.x, y: playerObj.root.position.y, z: playerObj.root.position.z, rot: playerObj.root.rotation.y }; },
      setPos: function (x, z) { playerObj.root.position.set(Number(x) || 0, 0, Number(z) || 0); return { x: playerObj.root.position.x, z: playerObj.root.position.z }; },
      cam: function () { return { yaw: camYaw, pitch: camPitch }; },
      scoreboard: function () { return { visible: !!(teamScoreboardEl && teamScoreboardEl.classList.contains("visible")), hiddenClass: !!(teamScoreboardEl && teamScoreboardEl.classList.contains("hidden")), ariaHidden: teamScoreboardEl ? teamScoreboardEl.getAttribute("aria-hidden") : null, launchVisible: document.getElementById("freekick-launch-btn").classList.contains("visible"), launchText: document.getElementById("freekick-launch-btn").textContent }; }
    },
    // ---- v8.7 hooks: ✨ 황금 보물상자 · 전역 이벤트 조율기 · 🔥 불멍 체류 보상 · 🏛️ 주간 명예의 전당 ----
    treasureChest: {
      state: function () {
        return {
          active: chestState.active, id: chestState.id, spotIndex: chestState.spotIndex, x: chestState.x, z: chestState.z,
          hint: chestState.hint, area: chestState.area, spawnedAt: chestState.spawnedAt, endsAt: chestState.endsAt,
          claimed: chestState.claimed, claimedBy: chestState.claimedBy ? Object.assign({}, chestState.claimedBy) : null,
          claimedByMe: chestState.claimedByMe, claimToken: chestState.claimToken, claimedAt: chestState.claimedAt,
          claimedReward: chestState.claimedReward ? Object.assign({}, chestState.claimedReward) : null,
          claimedResultText: chestState.claimedResultText, hideAt: chestState.hideAt, openT: chestState.openT,
          visible: chestGroup.visible, spawnCount: chestState.spawnCount, groupX: chestGroup.position.x, groupZ: chestGroup.position.z
        };
      },
      spots: function () { return CHEST_SPOTS.map(function (s) { return { id: s.id, x: s.x, z: s.z, area: s.area, hint: s.hint }; }); },
      table: function () { return TREASURE_TABLE.map(function (t) { return Object.assign({}, t); }); },
      CONST: { interactRadius: CHEST_INTERACT_RADIUS, radius: CHEST_RADIUS, durationMs: CHEST_DURATION_MS, openShowMs: CHEST_OPEN_SHOW_MS },
      spawn: spawnTreasureChest,
      claim: claimTreasureChest,
      expire: expireTreasureChest,
      hide: hideClaimedChest,
      applyRemote: applyRemoteChest,
      roll: rollTreasureReward,
      tokenOf: chestTokenOf,
      setRand: function (fn) { chestRand = (typeof fn === "function") ? fn : null; },
      setSpotOverride: function (i) { chestSpotOverride = (typeof i === "number") ? i : null; },
      group: function () { return chestGroup; },
      lid: function () { return chestLid; },
      clickAt: tryClaimChestFromPointer,
      meshes: function () {
        const names = [];
        chestGroup.traverse(function (o) { if (o.name) names.push(o.name); });
        return { children: chestGroup.children.length, names: names, lidRotX: chestLid ? chestLid.rotation.x : null, lightIntensity: chestLight ? chestLight.intensity : null };
      }
    },
    globalEvents: {
      state: function () {
        return {
          active: globalEvent.active, nextAt: globalEvent.nextAt, lastAt: globalEvent.lastAt, lastKind: globalEvent.lastKind,
          seq: globalEvent.seq, armed: globalEvent.armed, chestNextAt: globalEvent.chestNextAt, chestArmed: globalEvent.chestArmed,
          lastChestAt: globalEvent.lastChestAt, chestSeq: globalEvent.chestSeq, lastChestSpot: globalEvent.lastChestSpot,
          firedWarnings: Array.from(firedWarnings), warnEventKey: warnEventKey,
          cooldownMin: GLOBAL_EVENT_COOLDOWN_MIN_MS, cooldownMax: GLOBAL_EVENT_COOLDOWN_MAX_MS,
          chestCooldownMin: CHEST_COOLDOWN_MIN_MS, chestCooldownMax: CHEST_COOLDOWN_MAX_MS,
          chestInitialMin: CHEST_INITIAL_DELAY_MIN_MS, chestInitialMax: CHEST_INITIAL_DELAY_MAX_MS,
          gapAfterMs: GLOBAL_EVENT_GAP_AFTER_MS, warnMs: GLOBAL_EVENT_WARN_MS.slice(), kinds: GLOBAL_EVENT_AUTO_KINDS.slice()
        };
      },
      interval: globalEventInterval,
      chestInterval: chestInterval,
      chestInitialDelay: chestInitialDelay,
      setRand: function (fn) { globalEventRand = (typeof fn === "function") ? fn : null; },
      setNextKind: function (k) { globalEventKindOverride = k; },
      arm: function (nowMs) { return { fever: armGlobalEventScheduler(nowMs), chest: armChestScheduler(nowMs) }; },
      setSchedule: function (o) {
        o = o || {};
        if (typeof o.feverAt === "number") { globalEvent.nextAt = o.feverAt; globalEvent.armed = true; }
        if (typeof o.chestAt === "number") { globalEvent.chestNextAt = o.chestAt; globalEvent.chestArmed = true; }
        return { feverAt: globalEvent.nextAt, chestAt: globalEvent.chestNextAt };
      },
      trigger: function (kind, opts) { return startGlobalEvent(kind, opts || {}); },
      tick: tickGlobalEvents,
      warnings: function () { return tickGlobalWarnings(gearNowMs()); },
      nowInfo: globalEventNowInfo
    },
    sitReward: {
      state: function () {
        return {
          sitting: sitting, sessionMs: sitSessionMs, nextXpAt: sitNextXpAt, nextCoinAt: sitNextCoinAt,
          reward: Object.assign({}, ensureSitRewardDay()), exhausted: isSitRewardExhausted(ensureSitRewardDay()),
          nextText: sitRewardNextText(), panelText: (document.getElementById("fire-reward-next") || {}).textContent || "",
          xpPerMin: SIT_REWARD_XP_PER_MIN, coinPer5Min: SIT_REWARD_COIN_PER_5MIN,
          coinCap: SIT_DAILY_COIN_CAP, xpCap: SIT_DAILY_XP_CAP, minuteCap: SIT_DAILY_MINUTE_CAP, tickMaxMs: SIT_TICK_MAX_MS
        };
      },
      setClock: function (ms) { sitClockOverride = (ms === null || ms === undefined) ? null : ms; },
      now: sitNowMs,
      tick: tickSitRewards,
      reset: resetSitSession,
      text: sitRewardNextText,
      exhausted: function () { return isSitRewardExhausted(ensureSitRewardDay()); }
    },
    // ---- v8.6 hooks: 💬 채팅/알림 탭 분리 ----
    chatTabs: {
      getTab: function () { return chatTab; },
      setTab: setChatTab,
      visibleMessages: function () { return visibleChatMessages().map(function (m) { return { ts: m.ts, time: m.time, name: m.name, text: m.text, kind: m.kind }; }); },
      counts: function () { return { total: chatHistory.length, user: chatHistory.filter(isUserChatMessage).length, alerts: chatHistory.filter(isAlertMessage).length }; },
      unread: function () { return { chat: chatUnread, alerts: chatAlertUnread }; },
      alertDotHidden: function () { return !!(chatAlertDotEl && chatAlertDotEl.classList.contains("hidden")); },
      limits: { max: CHAT_HISTORY_MAX, store: CHAT_HISTORY_STORE },
      isUserKind: isUserChatKind
    },
    // ---- v8.6 hooks: F 키 스마트 통합 상호작용 ----
    interact: {
      currentTarget: function () {
        const t = currentInteractTarget();
        return t ? { id: t.id, source: t.source, label: t.label, dist: t.dist } : null;
      },
      pressF: function () { return pressSmartInteract(); },
      canInteract: canSmartInteract,
      contextId: function () { return activeContextId; },
      keycaps: function () {
        function st(id) { var el = document.getElementById(id); return el ? { exists: true, hidden: el.classList.contains("hidden"), visibleClass: el.classList.contains("visible") } : { exists: false }; }
        return { context: st("context-keycap"), tent: st("tent-keycap"), freekick: st("freekick-keycap"), log: st("log-keycap") };
      }
    }
  };

  // ---- Init ----
  initV8Modules(); // v8.0: ⚽ 승부예측 · 🎟️ 미니로또 초기화
  initArcadeV7(); // v7.0: 🕹️ 미니게임 허브 초기화 (arcade.js)
  try { ensureArcadeWeeklyRollover(); } catch (e) {} // v8.7: 주간 명예의 전당 초기화/정산 보장
  updateSitRewardUI();
  refreshArcadeViews();
  renderCustomizerUI();
  updateHUD();
  updateComboHud();
  updateTeamHUD();
  applyOwnLabelTeam();
  applyTimeMode();
  checkDexMilestones(true);
  checkVariantMilestones(true);
  checkTitles(true);
  refreshOwnLabelText();
  updateFishUI();
  updateXp2xBanner();
  updateOwnBuffLabel();
  refreshFirePanelSuperwoodBtn();
  if (chatText) pushLastChat("me", myChatName(), chatText, true);
  renderLastChatBar();
  updateChatTabUI();
  renderChatHistory();
  updateChatBadge();
  updateAlertDot();
  syncOwnBubble();
  requestAnimationFrame(animate);
})();
