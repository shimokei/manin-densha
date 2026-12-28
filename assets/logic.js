"use strict";
/* 満員電車になんとかして乗る.com v2 ロジック＋物理（純粋モジュール・テスト対象）
   v2: キャラを自分で操作するアクション型。前半ADV＋連打は廃止。
   操作：バーチャルスティックで移動、手段は操作中にボタンで使う。 */
(function (global) {

/* ---------- フィールド形状（論理座標 420x640） ---------- */
var FIELD = {
  W: 420, H: 640,
  TRAIN_TOP: 46,          // 車内エリア上端
  WALL_Y: 302,            // 車体壁（ドア/窓の帯）の中心線
  DOOR_X0: 170, DOOR_X1: 250,   // ドアの隙間（ここだけ壁を抜けられる）
  WIN_X0: 44, WIN_X1: 108,      // 窓の位置（物理的には抜けられない。窓ツールで飛び込む）
  GOAL_Y: 96,             // このラインより奥（上）まで入れば乗車成功
  DOOR_BAND0: 276, DOOR_BAND1: 328, // タイムアップ時にここにいると「挟まれた」
  START_X: 210, START_Y: 585
};
var PLAYER_R = 15, PLAYER_R_THIN = 8;
var PLAYER_MAXV = 205, PLAYER_MAXV_THIN = 285;

/* ---------- ステージ ---------- */
var STAGES = [
  { id: "start", name: "第1駅：地元の始発駅", crowdRate: 210, time: 30,
    inside: 16, heavy: 1, guards: 0, platform: 4, spring: 3.4, drift: 0,
    intro: "朝7時12分。乗車率210%。まだ序の口だ、と言い聞かせる。",
    announce: "まもなくドアが閉まります。駆け込み乗車は、おやめください。" },
  { id: "transfer", name: "第2駅：乗り換え駅ラッシュ", crowdRate: 250, time: 28,
    inside: 26, heavy: 3, guards: 2, upper: 3, doorMin: 11, platform: 6, spring: 4.8, drift: 22,
    intro: "乗り換え駅。人の量が一段上がった。ドア前には狛犬が増えている。車内からも、じわじわ押し返してくる。",
    announce: "大変混雑しております。あと少し、奥へお詰めください。（詰める場所の心当たりはありません）" },
  { id: "last", name: "第3駅：終電前の魔界", crowdRate: 290, time: 26,
    inside: 30, heavy: 4, guards: 3, upper: 4, doorMin: 12, platform: 8, spring: 5.2, drift: 30,
    intro: "終電前。乗車率290%。車内の全員が、少しずつドアへ押し寄せている。地獄絵図。",
    announce: "終電です。これを逃すと、タクシー代が家計を直撃します。……がんばってください。" }
];

/* ---------- 手段（操作中に使う） ---------- */
var TOOLS = {
  punch:  { id: "punch",  label: "👊 パンチ",   cd: 0.9, key: "J" },
  beam:   { id: "beam",   label: "⚡ ビーム",   cd: 7,   key: "K" },
  cursor: { id: "cursor", label: "👆 カーソル", cd: 8,   key: "L", duration: 3 },
  thin:   { id: "thin",   label: "📄 うすく",   cd: 10,  key: "T", duration: 3 },
  dogeza: { id: "dogeza", label: "🙇 土下座",   cd: 6,   key: "G", duration: 1.6 },
  window: { id: "window", label: "🪟 窓から",   cd: 1,   key: "H" }
};

/* ---------- 乱数（シード付き、テスト再現用） ---------- */
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- ワールド生成 ---------- */
var PTYPES = ["salary", "lady", "student", "ojisan", "sporty"];
function createWorld(stageIdx, seed, carryAnnoy) {
  var st = STAGES[stageIdx];
  var rnd = mulberry32(seed == null ? (stageIdx * 7919 + 12345) : seed);
  var ps = [];
  function farFromOthers(x, y, d) {
    for (var i = 0; i < ps.length; i++) {
      var dx = ps[i].x - x, dy = ps[i].y - y;
      if (dx * dx + dy * dy < d * d) return false;
    }
    return true;
  }
  function addP(x, y, heavy, type) {
    var r = heavy ? 21 : 15 + rnd() * 4;
    ps.push({
      x: x, y: y, vx: 0, vy: 0, hx: x, hy: y, r: r, baseR: r,
      mass: heavy ? 6 : 1, heavy: !!heavy,
      type: heavy ? "ojisan" : type, shrinkT: 0, flungId: -1
    });
  }
  // 車内：ドア前に多めに配置
  for (var i = 0; i < st.inside; i++) {
    var x = 210, y = 200, tries = 0;
    do {
      if (rnd() < 0.62) { x = 125 + rnd() * 170; y = 180 + rnd() * 102; }
      else { x = 26 + rnd() * 368; y = 66 + rnd() * 216; }
      tries++;
    } while (!farFromOthers(x, y, 30) && tries < 24);
    addP(x, y, false, PTYPES[Math.floor(rnd() * PTYPES.length)]);
  }
  // ドア前の密度保証：配置の偏りで「たまたま空いているレーン」ができないよう最低人数を補充
  if (st.doorMin) {
    var inZone = 0, zi;
    for (zi = 0; zi < ps.length; zi++) {
      if (ps[zi].x > 125 && ps[zi].x < 295 && ps[zi].y > 185 && ps[zi].y < 292) inZone++;
    }
    var need = st.doorMin - inZone, guard2 = 0;
    while (need > 0 && guard2 < 40) {
      var zx = 135 + rnd() * 150, zy = 195 + rnd() * 88;
      if (farFromOthers(zx, zy, 27)) { addP(zx, zy, false, PTYPES[Math.floor(rnd() * PTYPES.length)]); need--; }
      guard2++;
    }
  }
  // 狛犬（ドア前の門番、重い）
  for (var h = 0; h < st.heavy; h++) {
    addP(210 + (h - (st.heavy - 1) / 2) * 46, 258, true, "ojisan");
  }
  // 第二の門番（ドアを抜けた先の通路を塞ぐ重い乗客。第2駅以降）
  for (var g = 0; g < (st.guards || 0); g++) {
    addP(210 + (g - ((st.guards || 0) - 1) / 2) * 38, 222, true, "ojisan");
  }
  // 奥の番人（乗車ライン手前に居座る乗客。第2駅以降、ゴール前を空にしない）
  for (var u = 0; u < (st.upper || 0); u++) {
    var ux = (st.upper === 1) ? 210 : 70 + u * (280 / ((st.upper || 1) - 1)) + (rnd() * 24 - 12);
    addP(ux, 128 + rnd() * 42, false, PTYPES[Math.floor(rnd() * PTYPES.length)]);
  }
  // ホームの乗客
  for (var j = 0; j < st.platform; j++) {
    var px = 210, py = 450, t2 = 0;
    do { px = 30 + rnd() * 360; py = 350 + rnd() * 250; t2++; }
    while ((!farFromOthers(px, py, 30) || Math.hypot(px - FIELD.START_X, py - FIELD.START_Y) < 46) && t2 < 24);
    addP(px, py, false, PTYPES[Math.floor(rnd() * PTYPES.length)]);
  }
  return {
    stage: stageIdx, cfg: st, time: 0, timeLeft: st.time,
    over: false, result: null, // 'clear' | 'timeout'
    player: { x: FIELD.START_X, y: FIELD.START_Y, vx: 0, vy: 0, pvx: 0, pvy: 0, r: PLAYER_R, faceX: 0, faceY: -1, thinT: 0, contacts: 0 },
    passengers: ps,
    annoy: carryAnnoy || 0,
    cooldowns: { punch: 0, beam: 0, cursor: 0, thin: 0, dogeza: 0, window: 0 },
    cursorT: 0, cursorId: 0, dogezaT: 0,
    fx: { beamT: 0, beamX: 0, beamY: 0, beamDX: 0, beamDY: -1 },
    stats: { punch: 0, beam: 0, cursor: 0, thin: 0, dogeza: 0, window: 0, shoves: 0 },
    events: [], shoveCd: 0, moved: false, warn10: false, warn5: false
  };
}

function addAnnoy(w, n) {
  var before = w.annoy;
  w.annoy = Math.max(0, Math.min(130, w.annoy + n));
  if (before < 70 && w.annoy >= 70) w.events.push({ type: "annoy70" });
  if (before < 90 && w.annoy >= 90) w.events.push({ type: "annoy90" });
  if (w.annoy >= 100 && !w.over) { w.over = true; w.result = "report"; }
}
function toolReady(w, id) { return !w.over && w.cooldowns[id] <= 0; }

/* 窓ツールが使える位置か（ホーム側で窓の前） */
function canUseWindow(w) {
  var p = w.player;
  return p.y > FIELD.WALL_Y + 6 && p.y < FIELD.WALL_Y + 110 &&
         p.x > FIELD.WIN_X0 - 16 && p.x < FIELD.WIN_X1 + 16;
}

/* ---------- 手段の発動 ---------- */
function applyTool(w, id) {
  if (w.over || !TOOLS[id] || !toolReady(w, id)) return false;
  var p = w.player, i, q, dx, dy, d;
  if (id === "punch") {
    w.cooldowns.punch = TOOLS.punch.cd; w.stats.punch++;
    var hits = 0;
    for (i = 0; i < w.passengers.length; i++) {
      q = w.passengers[i]; dx = q.x - p.x; dy = q.y - p.y; d = Math.hypot(dx, dy) || 1;
      if (d < 58 && (dx / d) * p.faceX + (dy / d) * p.faceY > 0.15) {
        var imp = 330 / Math.sqrt(q.mass);
        q.vx += (dx / d) * imp; q.vy += (dy / d) * imp; hits++;
      }
    }
    addAnnoy(w, 7);
    w.events.push({ type: "punch", x: p.x + p.faceX * 30, y: p.y + p.faceY * 30, hits: hits });
    return true;
  }
  if (id === "beam") {
    w.cooldowns.beam = TOOLS.beam.cd; w.stats.beam++;
    var hits2 = 0;
    for (i = 0; i < w.passengers.length; i++) {
      q = w.passengers[i]; dx = q.x - p.x; dy = q.y - p.y;
      var along = dx * p.faceX + dy * p.faceY;
      var perp = Math.abs(dx * (-p.faceY) + dy * p.faceX);
      if (along > 0 && along < 160 && perp < 56) {
        q.shrinkT = 3.0; q.vx += p.faceX * 90; q.vy += p.faceY * 90; hits2++;
      }
    }
    addAnnoy(w, 10 + hits2);
    w.fx.beamT = 0.28; w.fx.beamX = p.x; w.fx.beamY = p.y; w.fx.beamDX = p.faceX; w.fx.beamDY = p.faceY;
    w.events.push({ type: "beam", x: p.x, y: p.y, hits: hits2 });
    return true;
  }
  if (id === "cursor") {
    w.cooldowns.cursor = TOOLS.cursor.cd; w.stats.cursor++;
    w.cursorT = TOOLS.cursor.duration; w.cursorId++;
    w.events.push({ type: "cursorStart", x: p.x, y: p.y });
    return true;
  }
  if (id === "thin") {
    w.cooldowns.thin = TOOLS.thin.cd; w.stats.thin++;
    p.thinT = TOOLS.thin.duration;
    w.events.push({ type: "thin", x: p.x, y: p.y });
    return true;
  }
  if (id === "dogeza") {
    w.cooldowns.dogeza = TOOLS.dogeza.cd; w.stats.dogeza++;
    w.dogezaT = TOOLS.dogeza.duration;
    addAnnoy(w, -8);
    w.events.push({ type: "dogeza", x: p.x, y: p.y });
    return true;
  }
  if (id === "window") {
    if (!canUseWindow(w)) return false;
    w.cooldowns.window = TOOLS.window.cd; w.stats.window++;
    p.x = Math.max(FIELD.WIN_X0 + 14, Math.min(FIELD.WIN_X1 - 14, p.x));
    p.y = FIELD.WALL_Y - p.r - 34; p.vx = 0; p.vy = 0; p.pvx = 0; p.pvy = 0;
    for (i = 0; i < w.passengers.length; i++) {
      q = w.passengers[i]; dx = q.x - p.x; dy = q.y - p.y; d = Math.hypot(dx, dy) || 1;
      if (d < 44) { q.vx += (dx / d) * 190; q.vy += (dy / d) * 190; }
    }
    addAnnoy(w, 30);
    w.events.push({ type: "window", x: p.x, y: p.y });
    return true;
  }
  return false;
}

/* ---------- 物理ステップ（固定 dt=1/60 前提） ---------- */
var DT = 1 / 60;
function stepWorld(w, input) {
  if (w.over) return w;
  input = input || {};
  var mx = input.mx || 0, my = input.my || 0;
  var p = w.player, i, j, q;
  w.time += DT; w.timeLeft -= DT;

  // タイマー警告
  if (!w.warn10 && w.timeLeft <= 10 && w.timeLeft > 5) { w.warn10 = true; w.events.push({ type: "warn10" }); }
  if (!w.warn5 && w.timeLeft <= 5) { w.warn5 = true; w.events.push({ type: "warn5" }); }

  // クールダウン・効果時間
  for (var k in w.cooldowns) if (w.cooldowns[k] > 0) w.cooldowns[k] -= DT;
  if (w.cursorT > 0) w.cursorT -= DT;
  if (w.dogezaT > 0) w.dogezaT -= DT;
  if (w.fx.beamT > 0) w.fx.beamT -= DT;
  if (w.shoveCd > 0) w.shoveCd -= DT;
  if (p.thinT > 0) { p.thinT -= DT; if (p.thinT <= 0) p.r = PLAYER_R; else p.r = PLAYER_R_THIN; }

  // プレイヤー移動（スティック＋押し戻しベロシティの合成）
  var mag = Math.hypot(mx, my);
  if (mag > 1) { mx /= mag; my /= mag; mag = 1; }
  if (mag > 0.12) {
    w.moved = true;
    p.faceX = mx / (Math.hypot(mx, my) || 1); p.faceY = my / (Math.hypot(mx, my) || 1);
  }
  var maxv = p.thinT > 0 ? PLAYER_MAXV_THIN : PLAYER_MAXV;
  // 人混みドラッグ：体に触れている乗客が多いほど進めない（前フレームの接触数で判定）
  if (p.thinT <= 0) {
    if (p.contacts >= 3) maxv *= 0.24; else if (p.contacts === 2) maxv *= 0.42; else if (p.contacts === 1) maxv *= 0.78;
  }
  var immobile = w.dogezaT > 0;
  var cvx = immobile ? 0 : mx * maxv, cvy = immobile ? 0 : my * maxv;
  p.vx += (cvx - p.vx) * Math.min(1, DT * 14);
  p.vy += (cvy - p.vy) * Math.min(1, DT * 14);
  var prevPX = p.x, prevPY = p.y;
  p.x += (p.vx + p.pvx) * DT; p.y += (p.vy + p.pvy) * DT;
  p.pvx *= Math.exp(-4.5 * DT); p.pvy *= Math.exp(-4.5 * DT);
  if (Math.abs(p.pvx) < 1) p.pvx = 0; if (Math.abs(p.pvy) < 1) p.pvy = 0;

  // 乗客：ホームへ戻るバネ＋減衰＋ドリフト（終電ステージ）
  for (i = 0; i < w.passengers.length; i++) {
    q = w.passengers[i];
    if (q.shrinkT > 0) { q.shrinkT -= DT; q.r = q.baseR * 0.55; } else q.r = q.baseR;
    var k = w.cfg.spring * (q.heavy ? 2.1 : 1) * (w.annoy >= 70 ? 1.45 : 1);
    q.vx += (q.hx - q.x) * k * DT * 8;
    q.vy += (q.hy - q.y) * k * DT * 8;
    if (w.cfg.drift && q.hy < FIELD.WALL_Y) q.vy += w.cfg.drift * DT * 3;
    // 土下座オーラ：近くの人が横へ避ける
    if (w.dogezaT > 0) {
      var ddx = q.x - p.x, ddy = q.y - p.y, dd = Math.hypot(ddx, ddy);
      if (dd < 90 && dd > 1) {
        var f = 300 / Math.sqrt(q.mass);
        q.vx += (ddx / dd) * f * DT * 3; q.vy += (ddy / dd) * f * DT * 0.9;
      }
    }
    // カーソル：触れた人を弾く
    if (w.cursorT > 0 && input.cx != null) {
      var cx = input.cx - q.x, cy = input.cy - q.y, cd = Math.hypot(cx, cy);
      if (cd < 62 && cd > 1) {
        var cf = 1500 / Math.sqrt(q.mass);
        q.vx -= (cx / cd) * cf * DT * 4; q.vy -= (cy / cd) * cf * DT * 4;
        if (q.flungId !== w.cursorId) {
          q.flungId = w.cursorId; addAnnoy(w, 2);
          w.events.push({ type: "flung", x: q.x, y: q.y });
        }
      }
    }
    q.vx *= Math.exp(-2.4 * DT); q.vy *= Math.exp(-2.4 * DT);
    q.px = q.x; q.py = q.y;
    q.x += q.vx * DT; q.y += q.vy * DT;
  }

  // 衝突解決（プレイヤー＋乗客の全ペア）
  var bodies = [p].concat(w.passengers);
  p.contacts = 0;
  for (i = 0; i < bodies.length; i++) {
    for (j = i + 1; j < bodies.length; j++) {
      var a = bodies[i], b = bodies[j];
      var dx = b.x - a.x, dy = b.y - a.y;
      var rr = a.r + b.r, d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 === 0) continue;
      if (a === p || b === p) p.contacts++;
      var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = rr - d;
      var am = a === p ? 0.65 : a.mass, bm = b === p ? 0.65 : b.mass;
      if (b.shrinkT > 0) bm *= 0.4; if (a.shrinkT > 0) am *= 0.4;
      var tot = am + bm;
      a.x -= nx * ov * (bm / tot); a.y -= ny * ov * (bm / tot);
      b.x += nx * ov * (am / tot); b.y += ny * ov * (am / tot);
      // プレイヤーが強くぶつかったら「押し」として数える
      if ((a === p || b === p) && w.shoveCd <= 0) {
        var other = a === p ? b : a;
        var rel = Math.abs((other.vx - p.vx) * nx + (other.vy - p.vy) * ny);
        if (rel > 185) {
          w.shoveCd = 0.9; w.stats.shoves++;
          addAnnoy(w, 1);
          w.events.push({ type: "shove", x: other.x, y: other.y });
        }
      }
    }
  }

  // 壁（車体）：ドアの隙間以外は抜けられない
  for (i = 0; i < bodies.length; i++) {
    var e = bodies[i];
    var inDoor = e.x > FIELD.DOOR_X0 + 4 && e.x < FIELD.DOOR_X1 - 4;
    if (!inDoor) {
      var prevY = e === p ? prevPY : e.py;
      if (prevY != null) {
        var crossed = (prevY - FIELD.WALL_Y) * (e.y - FIELD.WALL_Y) < 0;
        var near = Math.abs(e.y - FIELD.WALL_Y) < e.r * 0.5 && Math.abs(prevY - FIELD.WALL_Y) < e.r * 1.6;
        if (crossed || near) {
          var side = prevY < FIELD.WALL_Y ? -1 : 1;
          e.y = FIELD.WALL_Y + side * e.r * 0.5;
          if (e === p) { p.pvy = 0; } else e.vy = 0;
        }
      }
    }
    // フィールド境界
    e.x = Math.max(e.r, Math.min(FIELD.W - e.r, e.x));
    e.y = Math.max(26 + e.r * 0.4, Math.min(FIELD.H - e.r, e.y));
  }

  // 判定
  if (p.y <= FIELD.GOAL_Y) { w.over = true; w.result = "clear"; return w; }
  if (w.timeLeft <= 0) { w.over = true; w.result = "timeout"; return w; }
  return w;
}

/* タイムアップ時のプレイヤー位置ゾーン */
function playerZone(w) {
  var y = w.player.y;
  if (y < FIELD.DOOR_BAND0) return "inside";
  if (y <= FIELD.DOOR_BAND1) return "door";
  return "outside";
}

/* ---------- エンディング ---------- */
var ENDINGS = [
  { id: "report", cat: "pain", title: "通報エンド", shout: "確保されました",
    text: "駅員室は、静かで、暖かかった。事情聴取のコーヒーは、意外と美味しかった。",
    last: "明日からは、一本早い電車に乗ろう。たぶん、無理だけど。" },
  { id: "wait", cat: "wait", title: "待つという選択", shout: "一歩も動かなかった",
    text: "ホームのベンチから、3本の満員電車を見送った。悟りの境地である。",
    last: "次の電車も混んでいた。だが、座って待つ時間は、悪くなかった。" },
  { id: "window", cat: "gag", title: "窓からこんにちは", shout: "窓から乗り込んだ",
    text: "窓から入った男と、車内の全員が目を合わせた。誰も何も言わなかった。それが一番怖い。",
    last: "降りるときは、ドアから降りた。それがせめてもの礼儀だった。" },
  { id: "beam-win", cat: "gag", title: "ビーム乗車", shout: "ビームで道を開けた",
    text: "縮んだ乗客たちは、次の駅で少しずつ元に戻った。たぶん。",
    last: "ビームの出所は、誰も追及しなかった。朝は、みんな忙しい。" },
  { id: "punch-win", cat: "gag", title: "拳で開けた扉", shout: "拳で乗り込んだ",
    text: "拳が開けたのは、スペースと、周囲との距離だった。",
    last: "降りる駅まで、誰一人、目を合わせてくれなかった。" },
  { id: "cursor-win", cat: "gag", title: "ドラッグ＆ドロップ乗車", shout: "カーソルで整理して乗った",
    text: "つままれて整理された乗客は、文句も言わず整列していた。訓練されたカーソル捌きだった。",
    last: "あの指の持ち主は、今日もどこかの画面を整理している。" },
  { id: "thin-win", cat: "gag", title: "薄さ1ミリの男", shout: "薄くなって滑り込んだ",
    text: "紙のように薄くなった男は、吊り革の広告と並んで揺れていた。",
    last: "降りるとき、うっかりドアに挟まれた。薄さは、諸刃の剣である。" },
  { id: "dogeza-win", cat: "gag", title: "土下座は効く", shout: "土下座で道が開けた",
    text: "スーツの膝は汚れた。だが、電車には乗れた。勝ちだ。",
    last: "クリーニング代は、遅刻の罰金より安かった。" },
  { id: "perfect-win", cat: "win", title: "余裕の乗車", shout: "余裕で乗り込んだ",
    text: "時間を余らせて乗り込んだ男は、ドアにもたれてホームの人波を眺めた。",
    last: "明日の朝も、同じ戦いが待っている。だが今日の勝ちは消えない。" },
  { id: "white-win", cat: "win", title: "白い目乗車", shout: "白い目で見られながら乗った",
    text: "車内の視線は冷たかった。だが、冷房も効いていた。差し引き、快適だった。",
    last: "白い目は、次の駅で降りていった。男は小さく息を吐いた。" },
  { id: "model-win", cat: "win", title: "模範乗車", shout: "素手で清く正しく乗った",
    text: "道具に頼らず、何も悪いことをしていない男の背中は、満員電車の中でも真っ直ぐだった。",
    last: "明日も、同じように乗れるだろうか。それは明日の混み具合次第である。" },
  { id: "normal-win", cat: "win", title: "なんとか乗車", shout: "なんとか乗った",
    text: "押し合い、へし合い、なんとか体が収まった。日本の朝は、こうして始まる。",
    last: "吊り革は、はるか彼方だった。だが、乗れた。それで十分だ。" },
  { id: "pushback-fail", cat: "fail", title: "押し返された人", shout: "押し返された",
    text: "車内からの圧力は、結束していた。個の力では、どうにもならなかった。",
    last: "団結した乗客たちに、男は小さく敬意を払った。" },
  { id: "sandwich-fail", cat: "fail", title: "ドアに挟まれた", shout: "挟まれた",
    text: "カバンの紐だけが車内に入り、体はホームに残った。惜しい、実に惜しい。",
    last: "駅員さんの「離れてください」で、正気に戻った。" },
  { id: "shallow-fail", cat: "fail", title: "あと一歩が入らない", shout: "車内には入ったが、奥まで行けなかった",
    text: "体は車内、だが規定の奥行きには届かなかった。ドアは、容赦なく閉まった。",
    last: "あと一歩。その一歩が、世界で一番遠かった。" },
  { id: "door-fail", cat: "fail", title: "ドアは閉まる", shout: "乗れなかった",
    text: "ドアは、無慈悲に、しかし正確に閉まった。日本の鉄道は正確である。",
    last: "遅刻の言い訳は、電車の中で考えたかった。乗れていないのに。" }
];
var ENDING_BY_ID = {};
ENDINGS.forEach(function (e) { ENDING_BY_ID[e.id] = e; });

/* stats: {cleared, clearedStages, failZone, annoy, used:{punch,beam,cursor,thin,dogeza,window},
           totalTools, totalTimeLeft, idle} */
function decideEnding(s) {
  var u = s.used || {};
  function n(id) { return u[id] || 0; }
  if (s.annoy >= 100) return ENDING_BY_ID["report"];
  if (s.idle && s.clearedStages === 0 && !s.cleared) return ENDING_BY_ID["wait"];
  if (s.cleared) {
    if (n("window") > 0) return ENDING_BY_ID["window"];
    if (s.totalTools === 0 && s.annoy <= 20) return ENDING_BY_ID["model-win"];
    if (s.totalTimeLeft >= 14 && s.annoy < 55) return ENDING_BY_ID["perfect-win"];
    if (s.annoy >= 55) return ENDING_BY_ID["white-win"];
    // 最も使った手段（同数は beam>punch>cursor>thin>dogeza の順で優先）
    var order = ["beam", "punch", "cursor", "thin", "dogeza"];
    var best = null, bestN = 0;
    order.forEach(function (id) { if (n(id) > bestN) { bestN = n(id); best = id; } });
    var need = { beam: 1, punch: 3, cursor: 1, thin: 1, dogeza: 1 };
    if (best && bestN >= (need[best] || 1)) return ENDING_BY_ID[best + "-win"];
    return ENDING_BY_ID["normal-win"];
  }
  if (s.annoy >= 60) return ENDING_BY_ID["pushback-fail"];
  if (s.failZone === "door") return ENDING_BY_ID["sandwich-fail"];
  if (s.failZone === "inside") return ENDING_BY_ID["shallow-fail"];
  return ENDING_BY_ID["door-fail"];
}

var API = {
  FIELD: FIELD, STAGES: STAGES, TOOLS: TOOLS, ENDINGS: ENDINGS, ENDING_BY_ID: ENDING_BY_ID,
  PLAYER_R: PLAYER_R, PLAYER_R_THIN: PLAYER_R_THIN, DT: DT,
  createWorld: createWorld, stepWorld: stepWorld, applyTool: applyTool,
  toolReady: toolReady, canUseWindow: canUseWindow, playerZone: playerZone,
  decideEnding: decideEnding, mulberry32: mulberry32
};
if (typeof module !== "undefined" && module.exports) module.exports = API;
global.ManinLogic = API;
})(typeof window !== "undefined" ? window : globalThis);
