(function () {
  "use strict";

  const cfg = window.CAMP_CONFIG || {};
  const hasConfig = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  const netStatusEl = document.getElementById("net-status");
  const roomWrap = document.getElementById("room-code-wrap");
  const roomInput = document.getElementById("room-code-input");
  const entrySub = document.getElementById("entry-sub");

  // Stable device player ID (v3와 동일한 키 → 기존 camp_players 행과 그대로 연결됨)
  let playerId = localStorage.getItem("camp_v3_pid");
  if (!playerId) {
    playerId = "p_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    try { localStorage.setItem("camp_v3_pid", playerId); } catch (e) {}
  }
  window.__CAMP_PID__ = playerId;

  if (!hasConfig) {
    if (netStatusEl) netStatusEl.textContent = "⚪ 로컬";
    return;
  }

  // Show room code input when Supabase is configured
  if (roomWrap && cfg.ROOM_CODE) roomWrap.style.display = "block";
  if (entrySub) entrySub.textContent = "🐑 양 캐릭터 실시간 미리보기 · 실시간 5인 캠핑장 연결됨 · 입장 코드 입력";
  if (netStatusEl) netStatusEl.textContent = "🟡 연결 중";

  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  const channelName = "camp-" + (cfg.ROOM_CODE || "default");
  const channel = sb.channel(channelName, { config: { presence: { key: playerId } } });

  // remote id -> rec
  const remotePlayers = new Map();
  const TENT_SLOTS = [0, 1, 3, 4]; // 텐트 2번은 내 텐트
  const slotOwner = {};            // slot -> playerId
  let joined = false;

  // Validate room code BEFORE the app's enter handler runs (document capture phase)
  document.addEventListener("click", function (e) {
    const t = e.target;
    if (!t || t.id !== "enter-btn") return;
    if (!cfg.ROOM_CODE) return;
    const code = (roomInput ? roomInput.value : "").trim();
    if (code !== cfg.ROOM_CODE) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (window.__CAMP__) window.__CAMP__.showToast("입장 코드가 맞지 않아요!");
      return;
    }
    if (!joined) startRealtime();
  }, true);

  function profileExtras(prof) {
    const st = window.__CAMP__.getState();
    return Object.assign({}, prof, {
      __v4: {
        tentLv: st.tentLv,
        yard: st.yardItems,
        comboBest: st.progress.comboBest || 0,
        archeryBest: st.progress.archeryBest || 0
      }
    });
  }

  async function syncPlayerRow() {
    const camp = window.__CAMP__;
    if (!camp || !joined) return;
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

  async function fetchRankings() {
    const camp = window.__CAMP__;
    if (!camp) return;
    try {
      const { data } = await sb.from("camp_players").select("*").order("score", { ascending: false }).limit(10);
      if (data) camp.setRemoteRankings(data);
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

  function assignSlot(id) {
    for (let i = 0; i < TENT_SLOTS.length; i++) {
      const s = TENT_SLOTS[i];
      if (!slotOwner[s]) { slotOwner[s] = id; return s; }
    }
    return undefined;
  }

  function upsertRemoteAvatar(id, data) {
    const camp = window.__CAMP__;
    if (!camp || id === playerId) return;
    const prof = cleanProfile(data.profile);
    const pKey = JSON.stringify(prof);
    const name = String(data.name || prof.name || "친구").slice(0, 10);
    const x = typeof data.x === "number" ? data.x : 0;
    const y = typeof data.y === "number" ? data.y : 0;
    const z = typeof data.z === "number" ? data.z : 4;
    const rot = typeof data.rot === "number" ? data.rot : 0;
    const chat = data.chat ? String(data.chat).slice(0, 36) : "";
    const tentLv = Math.max(1, Math.floor(data.tentLv || 1));
    const yard = Array.isArray(data.yard) ? data.yard.filter(function (v) { return typeof v === "string"; }) : [];
    const yardKey = yard.join(",");
    const now = Date.now();

    let rec = remotePlayers.get(id);
    if (!rec) {
      const m = camp.buildCharacter(prof);
      m.root.position.set(x, y, z);
      camp.scene.add(m.root);
      const lbl = camp.mkLabel(name, "");
      rec = {
        mesh: m, lbl: lbl, profileKey: pKey,
        tx: x, ty: y, tz: z, trot: rot,
        chat: "", waving: !!data.waving, attacking: !!data.attacking, sprint: !!data.sprint,
        grounded: y < 0.08, moving: false, walkPhase: 0,
        name: name, accentIdx: prof.accentIdx | 0, tentLv: tentLv, yardKey: yardKey,
        slot: assignSlot(id), tentKey: "", lastSeen: now
      };
      remotePlayers.set(id, rec);
      if (rec.slot !== undefined) {
        const tk = name + "|" + tentLv + "|" + yardKey + "|" + rec.accentIdx;
        rec.tentKey = tk;
        camp.setRemoteTent(rec.slot, name, tentLv, yard, rec.accentIdx);
      }
      if (chat) {
        rec.chat = chat;
        camp.pushRemoteChat(id, name, chat);
      }
    } else {
      if (rec.profileKey !== pKey) {
        camp.scene.remove(rec.mesh.root);
        rec.mesh = camp.buildCharacter(prof);
        rec.mesh.root.position.set(rec.tx, rec.ty, rec.tz);
        camp.scene.add(rec.mesh.root);
        rec.profileKey = pKey;
        rec.lbl.name.textContent = name;
        rec.accentIdx = prof.accentIdx | 0;
      }
      rec.tx = x; rec.ty = y; rec.tz = z; rec.trot = rot;
      rec.waving = !!data.waving;
      rec.attacking = !!data.attacking;
      rec.sprint = !!data.sprint;
      rec.grounded = y < 0.08;
      rec.lastSeen = now;
      if (name !== rec.name) {
        rec.name = name;
        rec.lbl.name.textContent = name;
      }
      if (chat && chat !== rec.chat) {
        rec.chat = chat;
        camp.pushRemoteChat(id, name, chat);
      }
      rec.tentLv = tentLv;
      rec.yardKey = yardKey;
      if (rec.slot !== undefined) {
        const tk = name + "|" + tentLv + "|" + yardKey + "|" + rec.accentIdx;
        if (tk !== rec.tentKey) {
          rec.tentKey = tk;
          camp.setRemoteTent(rec.slot, name, tentLv, yard, rec.accentIdx);
        }
      }
    }
    updateOnlineBadge();
  }

  function removeRemoteAvatar(id) {
    const camp = window.__CAMP__;
    const rec = remotePlayers.get(id);
    if (!rec || !camp) return;
    camp.scene.remove(rec.mesh.root);
    if (rec.lbl && rec.lbl.anchor && rec.lbl.anchor.parentNode) rec.lbl.anchor.parentNode.removeChild(rec.lbl.anchor);
    if (rec.slot !== undefined) {
      if (slotOwner[rec.slot] === id) delete slotOwner[rec.slot];
      camp.clearRemoteTent(rec.slot);
    }
    remotePlayers.delete(id);
    updateOnlineBadge();
  }

  function updateOnlineBadge() {
    if (!netStatusEl) return;
    netStatusEl.textContent = "🟢 실시간 " + (remotePlayers.size + 1) + "명";
    netStatusEl.style.color = "#86efac";
  }

  function startRealtime() {
    joined = true;
    const camp = window.__CAMP__;
    if (camp) camp.hideExampleNPCs();

    channel
      .on("broadcast", { event: "pos" }, function (msg) {
        const payload = msg && msg.payload;
        if (payload && payload.id) upsertRemoteAvatar(payload.id, payload);
      })
      .on("presence", { event: "leave" }, function (ev) {
        if (ev && ev.key) removeRemoteAvatar(ev.key);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "camp_notes" }, function () { fetchNotes(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "camp_players" }, function () { fetchRankings(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "camp_state" }, function () { fetchCampState(); })
      .subscribe(async function (status) {
        if (status === "SUBSCRIBED") {
          updateOnlineBadge();
          try { await channel.track({ online_at: new Date().toISOString() }); } catch (err) {}
          await syncPlayerRow();
          await Promise.all([fetchNotes(), fetchRankings(), fetchCampState()]);
        }
      });

    // Save note to Supabase when posted
    const postBtn = document.getElementById("post-note-btn");
    if (postBtn) {
      postBtn.addEventListener("click", async function () {
        const inp = document.getElementById("note-input");
        const txt = (inp ? inp.value : "").trim();
        if (!txt) return;
        const st = camp.getState();
        try {
          await sb.from("camp_notes").insert({ author: st.name || "캠퍼", text: txt, likes: 0 });
        } catch (err) {}
      }, true);
    }

    // Periodic player row sync (ranking / tent level / yard items) every 15s
    setInterval(function () {
      if (joined) syncPlayerRow();
    }, 15000);

    // Broadcast own state ~10Hz + smooth remote friends
    let sendAcc = 0;
    window.__CAMP_TICK__ = function (dt, elapsed) {
      if (!joined) return;
      sendAcc += dt;
      if (sendAcc >= 0.1) {
        sendAcc = 0;
        const st = camp.getState();
        if (st.entered) {
          channel.send({
            type: "broadcast",
            event: "pos",
            payload: {
              id: playerId,
              name: st.name,
              x: +st.x.toFixed(2),
              y: +st.y.toFixed(2),
              z: +st.z.toFixed(2),
              rot: +st.rot.toFixed(2),
              moving: st.moving,
              sprint: st.sprint,
              waving: st.waving,
              attacking: st.attacking,
              chat: st.chat,
              profile: st.profile,
              tentLv: st.tentLv,
              yard: st.yardItems
            }
          });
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
        const spd = Math.hypot(r.x - ox, r.z - oz) / Math.max(dt, 0.001);
        rec.moving = spd > 0.5;
        camp.animateRemote(rec.mesh, rec, dt, elapsed);
        if (rec.chat) {
          rec.lbl.bubble.textContent = rec.chat;
          rec.lbl.bubble.style.display = "block";
        }
        camp.placeLabel(r.x, r.y + 2.35, r.z, rec.lbl);
      });
    };
  }
})();
