(function () {
  "use strict";

  const cfg = window.CAMP_CONFIG || {};
  const hasConfig = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  const netStatusEl = document.getElementById("net-status");
  const roomWrap = document.getElementById("room-code-wrap");
  const roomInput = document.getElementById("room-code-input");
  const entrySub = document.getElementById("entry-sub");

  // Stable device player ID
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
  if (entrySub) entrySub.textContent = "실시간 5인 캠핑장 연결됨 · 입장 코드 입력";
  if (netStatusEl) netStatusEl.textContent = "🟡 연결 중";

  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  const channelName = "camp-" + (cfg.ROOM_CODE || "default");
  const channel = sb.channel(channelName, { config: { presence: { key: playerId } } });

  const remotePlayers = new Map(); // id -> { mesh, lbl, profileKey, tx, ty, tz, trot, chat, waving }
  let joined = false;

  // Validate room code on enter button (capture phase so it runs first)
  const enterBtn = document.getElementById("enter-btn");
  if (enterBtn && cfg.ROOM_CODE) {
    enterBtn.addEventListener("click", (e) => {
      const code = (roomInput ? roomInput.value : "").trim();
      if (code !== cfg.ROOM_CODE) {
        e.stopImmediatePropagation();
        if (window.__CAMP__) window.__CAMP__.showToast("입장 코드가 맞지 않아요!");
        return;
      }
      if (!joined) startRealtime();
    }, true);
  }

  async function syncPlayerRow() {
    const camp = window.__CAMP__;
    if (!camp) return;
    const st = camp.getState();
    await sb.from("camp_players").upsert({
      player_id: playerId,
      name: st.profile.name || "캠퍼",
      profile: st.profile,
      score: st.score,
      tent_lv: st.progress.tentLv || 1,
      goals: st.progress.goals || 0,
      fish_best: st.progress.fishBest || 0,
      streak: st.progress.streak || 1,
      updated_at: new Date().toISOString()
    });
  }

  async function fetchNotes() {
    const camp = window.__CAMP__;
    if (!camp) return;
    const { data } = await sb.from("camp_notes").select("*").order("created_at", { ascending: false }).limit(25);
    if (data && data.length > 0) {
      camp.setNotes(data.map(n => ({
        id: n.id,
        author: n.author,
        text: n.text,
        time: new Date(n.created_at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }),
        likes: n.likes || 0,
        liked: false
      })));
    }
  }

  async function fetchRankings() {
    const camp = window.__CAMP__;
    if (!camp) return;
    const { data } = await sb.from("camp_players").select("*").order("score", { ascending: false }).limit(10);
    if (data) camp.setRemoteRankings(data);
  }

  async function fetchCampState() {
    const camp = window.__CAMP__;
    if (!camp) return;
    const { data } = await sb.from("camp_state").select("*").eq("id", 1).maybeSingle();
    if (data && data.fire_logs) camp.addFireLogs(data.fire_logs);
  }

  function upsertRemoteAvatar(id, data) {
    const camp = window.__CAMP__;
    if (!camp || id === playerId) return;
    const prof = data.profile || { name: "친구", bodyType: "normal", skinIdx: 0, hairStyle: "short", hairColorIdx: 0, face: "smile", glasses: "none", beard: "none", shirtIdx: 1, pantsIdx: 1, hat: "none", prop: "backpack" };
    const pKey = JSON.stringify(prof);
    let rec = remotePlayers.get(id);
    if (!rec) {
      const m = camp.buildCharacter(prof);
      m.root.position.set(data.x || 0, data.y || 0, data.z || 4);
      camp.scene.add(m.root);
      const lbl = camp.mkLabel(prof.name || "친구", "");
      rec = { mesh: m, lbl, profileKey: pKey, tx: data.x || 0, ty: data.y || 0, tz: data.z || 4, trot: data.rot || 0, chat: data.chat || "", waving: !!data.waving };
      remotePlayers.set(id, rec);
    } else {
      if (rec.profileKey !== pKey) {
        camp.scene.remove(rec.mesh.root);
        rec.mesh = camp.buildCharacter(prof);
        rec.mesh.root.position.set(rec.tx, rec.ty, rec.tz);
        camp.scene.add(rec.mesh.root);
        rec.profileKey = pKey;
        rec.lbl.name.textContent = prof.name || "친구";
      }
      rec.tx = data.x ?? rec.tx;
      rec.ty = data.y ?? rec.ty;
      rec.tz = data.z ?? rec.tz;
      rec.trot = data.rot ?? rec.trot;
      rec.chat = data.chat || "";
      rec.waving = !!data.waving;
    }
    updateOnlineBadge();
  }

  function removeRemoteAvatar(id) {
    const camp = window.__CAMP__;
    const rec = remotePlayers.get(id);
    if (!rec || !camp) return;
    camp.scene.remove(rec.mesh.root);
    rec.lbl.anchor.remove();
    remotePlayers.delete(id);
    updateOnlineBadge();
  }

  function updateOnlineBadge() {
    if (!netStatusEl) return;
    netStatusEl.textContent = `🟢 실시간 ${remotePlayers.size + 1}명`;
    netStatusEl.style.color = "#86efac";
  }

  function startRealtime() {
    joined = true;
    const camp = window.__CAMP__;
    if (camp) camp.hideExampleNPCs();

    channel
      .on("broadcast", { event: "pos" }, ({ payload }) => {
        if (payload && payload.id) upsertRemoteAvatar(payload.id, payload);
      })
      .on("presence", { event: "leave" }, ({ key }) => removeRemoteAvatar(key))
      .on("postgres_changes", { event: "*", schema: "public", table: "camp_notes" }, () => fetchNotes())
      .on("postgres_changes", { event: "*", schema: "public", table: "camp_players" }, () => fetchRankings())
      .on("postgres_changes", { event: "*", schema: "public", table: "camp_state" }, () => fetchCampState())
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          updateOnlineBadge();
          await channel.track({ online_at: new Date().toISOString() });
          await syncPlayerRow();
          await Promise.all([fetchNotes(), fetchRankings(), fetchCampState()]);
        }
      });

    // Save note to Supabase when posted
    const postBtn = document.getElementById("post-note-btn");
    if (postBtn) {
      postBtn.addEventListener("click", async () => {
        const inp = document.getElementById("note-input");
        const txt = (inp ? inp.value : "").trim();
        if (!txt) return;
        const st = camp.getState();
        await sb.from("camp_notes").insert({ author: st.profile.name || "캠퍼", text: txt, likes: 0 });
      }, true);
    }

    // Periodic player row sync (ranking / tent upgrade) every 15s
    setInterval(() => {
      if (joined) syncPlayerRow();
    }, 15000);

    // Broadcast own position ~10Hz
    let sendAcc = 0;
    window.__CAMP_TICK__ = (dt, elapsed) => {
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
              x: +st.x.toFixed(2),
              y: +st.y.toFixed(2),
              z: +st.z.toFixed(2),
              rot: +st.rot.toFixed(2),
              waving: st.waving,
              chat: st.chat,
              profile: st.profile
            }
          });
        }
      }

      // Smoothly move remote friends
      remotePlayers.forEach(rec => {
        const r = rec.mesh.root.position;
        r.x += (rec.tx - r.x) * Math.min(1, dt * 10);
        r.y += (rec.ty - r.y) * Math.min(1, dt * 10);
        r.z += (rec.tz - r.z) * Math.min(1, dt * 10);
        rec.mesh.root.rotation.y += (rec.trot - rec.mesh.root.rotation.y) * Math.min(1, dt * 10);
        rec.mesh.armR.position.y = rec.waving ? 0.96 + Math.sin(elapsed * 18) * 0.08 : 0.66;
        if (rec.chat) {
          rec.lbl.bubble.textContent = rec.chat;
          rec.lbl.bubble.style.display = "block";
        } else {
          rec.lbl.bubble.style.display = "none";
        }
        camp.placeLabel(r.x, r.y + 2.15, r.z, rec.lbl);
      });
    };
  }
})();
