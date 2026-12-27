"use strict";
/* 満員電車になんとかして乗る.com v2 本体（Canvas描画・入力・音・画面遷移）
   ロジックと物理は logic.js（ManinLogic）。ここは表示と操作だけ。 */
(function () {
var L = window.ManinLogic;
var F = L.FIELD;

/* ---------- ドット絵 ---------- */
var BODY = [
  "..HHHHHHH...",
  ".HHHHHHHHH..",
  ".HSSSSSSSSH.",
  ".SSSSSSSSSS.",
  ".SSKSSSSKSS.",
  "..SSSSSSSS..",
  "...TTTTTT...",
  "..TTTTTTTT..",
  ".STTTTTTTTS.",
  ".STTTTTTTTS.",
  "...TTTTTT...",
  "...BBBBBB...",
  "...BB..BB...",
  "..KKK..KKK.."
];
var BODY_HEAVY = [
  "..HHHHHHH...",
  ".HHHHHHHHH..",
  ".HSSSSSSSSH.",
  ".SSSSSSSSSS.",
  ".SSKSSSSKSS.",
  "..SSSSSSSS..",
  "..TTTTTTTT..",
  ".TTTTTTTTTT.",
  "STTTTTTTTTTS",
  "STTTTTTTTTTS",
  "..TTTTTTTT..",
  "...BBBBBB...",
  "...BB..BB...",
  "..KKK..KKK.."
];
var PALS = {
  hero:   { H: "#20242c", S: "#f2c79b", T: "#2b50aa", B: "#31435f", K: "#20242c" },
  salary: { H: "#20242c", S: "#f2c79b", T: "#4a4f57", B: "#33363c", K: "#20242c" },
  lady:   { H: "#4a3b2a", S: "#f6cfa5", T: "#e58bb1", B: "#b04a72", K: "#7a2436" },
  student:{ H: "#20242c", S: "#f2c79b", T: "#f5c542", B: "#7a5b1e", K: "#20242c" },
  ojisan: { H: "#9a9a9a", S: "#e8b98a", T: "#6b4f35", B: "#4a3b2a", K: "#20242c" },
  sporty: { H: "#7a3b1e", S: "#e8b98a", T: "#3f9e4d", B: "#26532e", K: "#20242c" }
};
var CURSOR_MAP = [
  "W.......",
  "WW......",
  "WKW.....",
  "WKKW....",
  "WKKKW...",
  "WKKKKW..",
  "WKWW....",
  "W.W.W..."
];
var CURSOR_PAL = { W: "#ffffff", K: "#20242c" };
function renderSprite(map, pal, scale) {
  var cv = document.createElement("canvas");
  var h = map.length, w = map[0].length;
  cv.width = w * scale; cv.height = h * scale;
  var ctx = cv.getContext("2d");
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var c = map[y][x]; if (c === "." || !pal[c]) continue;
    ctx.fillStyle = pal[c]; ctx.fillRect(x * scale, y * scale, scale, scale);
  }
  return cv;
}
var SPR = {}; // type -> canvas
var CURSOR_SPR = null;
function buildSprites() {
  for (var t in PALS) SPR[t] = renderSprite(t === "ojisan" ? BODY_HEAVY : BODY, PALS[t], 5);
  CURSOR_SPR = renderSprite(CURSOR_MAP, CURSOR_PAL, 6);
}
function drawTitleSprites() {
  function put(id, type, scale) {
    var cv = document.getElementById(id); if (!cv) return;
    var s = renderSprite(type === "ojisan" ? BODY_HEAVY : BODY, PALS[type], scale);
    cv.width = s.width; cv.height = s.height;
    cv.getContext("2d").drawImage(s, 0, 0);
  }
  put("title-hero", "hero", 8); put("title-salary", "salary", 6); put("title-lady", "lady", 6);
}

/* ---------- 音（WebAudio合成） ---------- */
var AC = null, soundOn = (localStorage.getItem("manin_sound") !== "off");
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === "suspended") AC.resume(); return AC; }
function beep(freq, dur, type, vol, when, rampTo) {
  if (!soundOn) return; var c = ac(); if (!c) return;
  var t = c.currentTime + (when || 0);
  var o = c.createOscillator(), g = c.createGain();
  o.type = type || "square"; o.frequency.setValueAtTime(freq, t);
  if (rampTo) o.frequency.exponentialRampToValueAtTime(rampTo, t + dur);
  g.gain.setValueAtTime(vol || 0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur);
}
function sndPunch() { beep(150, 0.09, "square", 0.09); beep(70, 0.12, "square", 0.07, 0.02); }
function sndBeam() { beep(920, 0.28, "sawtooth", 0.05, 0, 180); }
function sndCursor() { beep(480, 0.1, "square", 0.05, 0, 940); }
function sndThin() { beep(280, 0.22, "sine", 0.06, 0, 660); }
function sndDogeza() { beep(392, 0.14, "triangle", 0.06); beep(330, 0.2, "triangle", 0.05, 0.1); }
function sndWindow() { beep(200, 0.3, "sawtooth", 0.04, 0, 840); }
function sndShove() { beep(170, 0.05, "square", 0.022); }
function sndClear() { [523, 659, 784, 1046].forEach(function (f, i) { beep(f, 0.15, "triangle", 0.07, i * 0.1); }); }
function sndFail() { [392, 330, 262, 196].forEach(function (f, i) { beep(f, 0.17, "sawtooth", 0.045, i * 0.11); }); }
function sndReport() { for (var i = 0; i < 3; i++) { beep(700, 0.13, "square", 0.06, i * 0.28); beep(500, 0.13, "square", 0.06, i * 0.28 + 0.14); } }
function sndDoorWarn() { beep(1175, 0.28, "sine", 0.06); beep(880, 0.38, "sine", 0.06, 0.24); }
function sndWarn() { beep(880, 0.12, "sine", 0.05); }
var TOOL_SND = { punch: sndPunch, beam: sndBeam, cursor: sndCursor, thin: sndThin, dogeza: sndDogeza, window: sndWindow };

/* ---------- 記録 ---------- */
var REC_KEY = "manin_records_v1";
function loadRec() { try { return JSON.parse(localStorage.getItem(REC_KEY)) || {}; } catch (e) { return {}; } }
function saveRec(r) { try { localStorage.setItem(REC_KEY, JSON.stringify(r)); } catch (e) {} }
function blankRec() { return { plays: 0, boarded: 0, gameover: 0, endings: {}, bestStage: 0 }; }
function cleanRec() {
  var r = Object.assign(blankRec(), loadRec());
  var ends = {};
  for (var id in r.endings) if (L.ENDING_BY_ID[id]) ends[id] = true;
  r.endings = ends; return r;
}

/* ---------- 状態 ---------- */
function $(id) { return document.getElementById(id); }
var cv, ctx;
var run = null, world = null, state = "title"; // title|intro|play|stageclear|result|zukan
var rafId = null, lastTs = 0, acc = 0;
var floats = []; // {x,y,text,life}
/* ゲームパッド入力：十字キーの押下状態（方向ごとにポインタを追跡） */
var pad = { up: false, down: false, left: false, right: false };
/* テストフック用の外部ベクトル（setJoy互換） */
var extVec = { active: false, x: 0, y: 0 };
var padUiShown = null;
var ptr = { x: 210, y: 300 };
var kb = {};
var lastShoveSnd = 0, winHintShown = false;
var btnCache = {};

var REACT = {
  punch: ["どけ！", "痛っ！", "押すなよ！", "朝から暴力…"],
  beam: ["光った！？", "縮んだ…", "まぶしい！", "体が小さい…"],
  flung: ["今、つままれた？", "うわっ", "どこへ行く…", "指だ…"],
  shove: ["押すなよ", "ちょっと！", "すみません…", "足、踏んだ？"],
  dogeza: ["道が開いた…", "そこまでするか", "ざわ…ざわ…"],
  thin: ["薄っ！", "紙みたいだ", "透けて見える"],
  window: ["窓から！？", "えっ、窓…", "見た？今の"]
};
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
function addFloat(x, y, text) {
  floats.push({ x: x, y: y, text: text, life: 1 });
  if (floats.length > 8) floats.shift();
}
function setAnnounce(t) { var el = $("hud-announce"); if (el && el.textContent !== t) el.textContent = "📢 " + t; }

function show(id) {
  ["scr-title", "scr-game", "scr-result", "scr-zukan"].forEach(function (s) { $(s).style.display = (s === id) ? "block" : "none"; });
}

/* ---------- コントローラ表示・リセット ---------- */
function syncPadUi() {
  var showCtl = state === "play" && !!world && !world.over;
  if (padUiShown === showCtl) return;
  padUiShown = showCtl;
  var el = $("pad-ui");
  if (el) el.style.display = showCtl ? "block" : "none";
}
function padBtnClass(el, on) {
  var base = "pad-btn";
  el.className = on ? base + " on" : base;
}
function resetPad() {
  pad.up = pad.down = pad.left = pad.right = false;
  extVec.active = false; extVec.x = 0; extVec.y = 0;
  ["pad-up", "pad-down", "pad-left", "pad-right"].forEach(function (id) {
    var el = $(id); if (el) padBtnClass(el, false);
  });
}

/* ---------- タイトル ---------- */
function renderTitle() {
  state = "title"; stopLoop(); resetPad(); syncPadUi();
  var r = cleanRec();
  $("title-rec").innerHTML = "挑戦 " + r.plays + " 回／全駅制覇 " + r.boarded + " 回／ゲームオーバー " + r.gameover + " 回／エンディング " + Object.keys(r.endings).length + "／" + L.ENDINGS.length + " 種";
  $("btn-sound").textContent = soundOn ? "🔊 音ON" : "🔇 音OFF";
  show("scr-title");
}

/* ---------- ラン管理 ---------- */
function freshRun() {
  return { stage: 0, annoy: 0, used: {}, totalTools: 0, totalTimeLeft: 0, clearedStages: 0, idleFirst: false, usedAny: false };
}
function mergeWorld() {
  if (!world) return;
  // 手段の使用回数だけを合算する（shoves等の内部統計は混ぜない）
  ["punch", "beam", "cursor", "thin", "dogeza", "window"].forEach(function (k) {
    run.used[k] = (run.used[k] || 0) + (world.stats[k] || 0);
  });
  run.totalTools = Object.keys(run.used).reduce(function (a, k) { return a + run.used[k]; }, 0);
  run.annoy = world.annoy;
}
function setupStage(idx) {
  run.stage = idx;
  world = L.createWorld(idx, (Math.random() * 1e9) | 0, run.annoy);
  floats = []; acc = 0; winHintShown = false;
  resetPad();
  var cfg = world.cfg;
  $("ov-title").textContent = cfg.name;
  $("ov-text").textContent = cfg.intro + "（制限時間" + cfg.time + "秒／乗車率" + cfg.crowdRate + "%）";
  $("ov-btn").textContent = "▶ 乗り込む";
  $("stage-overlay").style.display = "flex";
  setAnnounce(cfg.announce);
  state = "intro";
  updateHUD(); draw();
}
function startRun() {
  run = freshRun();
  show("scr-game");
  setupStage(0);
  startLoop();
}
function startLoop() { if (rafId == null) { lastTs = 0; rafId = requestAnimationFrame(loop); } }
function stopLoop() { if (rafId != null) { cancelAnimationFrame(rafId); rafId = null; } }

function loop(ts) {
  rafId = requestAnimationFrame(loop);
  syncPadUi();
  if (!lastTs) lastTs = ts;
  var dt = Math.min(100, ts - lastTs); lastTs = ts;
  if (state === "play" && world && !world.over) {
    acc += dt;
    var steps = 0;
    while (acc >= 1000 / 60 && steps < 4) {
      L.stepWorld(world, currentInput());
      acc -= 1000 / 60; steps++;
      drainEvents();
      if (world.over) { onWorldOver(); break; }
    }
    if (steps === 4) acc = 0;
    // 浮き文字の寿命
    for (var i = floats.length - 1; i >= 0; i--) { floats[i].life -= dt / 1100; floats[i].y -= dt * 0.02; if (floats[i].life <= 0) floats.splice(i, 1); }
    updateHUD();
  }
  if (world && state !== "title") draw();
}
function currentInput() {
  // 移動は十字キー＋キーボード＋テスト用ベクトルの合成。
  // カーソル発動中も十字キーで移動でき、画面ドラッグは指カーソルの操作に使う。
  var mx = 0, my = 0;
  if (pad.left) mx -= 1; if (pad.right) mx += 1; if (pad.up) my -= 1; if (pad.down) my += 1;
  if (kb.left) mx -= 1; if (kb.right) mx += 1; if (kb.up) my -= 1; if (kb.down) my += 1;
  if (extVec.active) { mx += extVec.x; my += extVec.y; }
  return { mx: mx, my: my, cx: ptr.x, cy: ptr.y };
}
function drainEvents() {
  if (!world) return;
  var now = performance.now();
  while (world.events.length) {
    var ev = world.events.shift();
    if (ev.type === "punch" || ev.type === "beam") addFloat(ev.x, ev.y - 18, pick(REACT[ev.type]));
    else if (ev.type === "flung") addFloat(ev.x, ev.y - 20, pick(REACT.flung));
    else if (ev.type === "shove") { addFloat(ev.x, ev.y - 20, pick(REACT.shove)); if (now - lastShoveSnd > 130) { sndShove(); lastShoveSnd = now; } }
    else if (ev.type === "dogeza") addFloat(ev.x, ev.y - 26, pick(REACT.dogeza));
    else if (ev.type === "thin") addFloat(ev.x, ev.y - 26, pick(REACT.thin));
    else if (ev.type === "window") addFloat(ev.x, ev.y - 26, pick(REACT.window));
    else if (ev.type === "annoy70") setAnnounce("車内がざわついております。皆さま、落ち着いてください。（ざわつきは収まっていません）");
    else if (ev.type === "annoy90") setAnnounce("これ以上の行為は、通報対象となります。……本気です。");
    else if (ev.type === "warn10") { setAnnounce("まもなくドアが閉まります。駆け込み乗車はおやめください。"); sndWarn(); }
    else if (ev.type === "warn5") { setAnnounce("ドアが閉まります。離れてください。（本気で閉まります）"); sndDoorWarn(); }
  }
  if (world && !winHintShown && L.canUseWindow(world)) {
    winHintShown = true;
    setAnnounce("左の窓が、開いている……（窓の前で 🪟 ボタン）");
  }
}
function onWorldOver() {
  mergeWorld();
  if (world.result === "clear") {
    run.clearedStages++;
    run.totalTimeLeft += Math.max(0, world.timeLeft);
    sndClear();
    if (run.stage >= L.STAGES.length - 1) { finishRun(true); return; }
    state = "stageclear";
    $("ov-title").textContent = "🚃 乗れた！ " + world.cfg.name + " クリア";
    $("ov-text").textContent = "奥まで押し込んだ。残り " + Math.max(0, world.timeLeft).toFixed(1) + " 秒。だが戦いは続く。次の駅は、もっと混んでいる。";
    $("ov-btn").textContent = "次の駅へ ▶";
    $("stage-overlay").style.display = "flex";
    setAnnounce("ご乗車ありがとうございます。……次は、もっと混みます。");
  } else {
    if (world.result === "report") sndReport(); else sndFail();
    finishRun(false);
  }
}
function finishRun(cleared) {
  var failZone = null;
  if (!cleared && world) failZone = world.result === "report" ? "outside" : L.playerZone(world);
  if (run.stage === 0 && !world.moved && run.totalTools === 0) run.idleFirst = true;
  var stats = {
    cleared: cleared, clearedStages: run.clearedStages, failZone: failZone,
    annoy: run.annoy, used: run.used, totalTools: run.totalTools,
    totalTimeLeft: run.totalTimeLeft, idle: run.idleFirst
  };
  var end = L.decideEnding(stats);
  var r = cleanRec();
  r.plays++; if (cleared) r.boarded++; else r.gameover++;
  r.endings[end.id] = true;
  if (run.clearedStages > r.bestStage) r.bestStage = run.clearedStages;
  saveRec(r);
  state = "result"; stopLoop(); resetPad(); syncPadUi();
  $("res-card").className = "cp-card ending-" + end.cat;
  $("res-shout").textContent = end.shout;
  $("res-title").textContent = "【" + end.title + "】";
  $("res-text").textContent = end.text;
  $("res-last").textContent = end.last;
  $("res-stages").innerHTML = L.STAGES.map(function (s, i) {
    var got = i < run.clearedStages;
    var here = !cleared && i === run.clearedStages;
    return "<div class='stage-row" + (got ? " got" : "") + (here ? " here" : "") + "'>" +
      (got ? "✅ " : here ? "👈 " : "🔒 ") + s.name + "（乗車率" + s.crowdRate + "%）" +
      (got ? " クリア" : here ? " ここまで行けた" : "") + "</div>";
  }).join("");
  var usedList = Object.keys(run.used).filter(function (k) { return run.used[k] > 0 && L.TOOLS[k]; })
    .map(function (k) { return L.TOOLS[k].label + "×" + run.used[k]; }).join("、") || "なし（素手）";
  $("res-stats").innerHTML = "到達：" + run.clearedStages + "／" + L.STAGES.length + " 駅クリア／最終迷惑度 " + run.annoy +
    "／使った手段：" + usedList + "<br>図鑑 " + Object.keys(r.endings).length + "／" + L.ENDINGS.length + " 種";
  show("scr-result");
}

/* ---------- HUD ---------- */
function updateHUD() {
  if (!world) return;
  var cfg = world.cfg;
  $("hud-stage").textContent = cfg.name;
  $("hud-crowd").textContent = "乗車率 " + cfg.crowdRate + "%（定員とは）";
  var tl = Math.max(0, world.timeLeft);
  $("hud-time").textContent = tl.toFixed(1);
  var tb = $("hud-timebar");
  tb.style.transform = "scaleX(" + Math.max(0, tl / cfg.time) + ")";
  tb.style.background = tl <= 5 ? "#d23b3b" : tl <= 10 ? "#e4a72e" : "#2e9e5b";
  $("hud-annoy-num").textContent = world.annoy;
  var ab = $("hud-annoybar");
  ab.style.transform = "scaleX(" + Math.min(1, world.annoy / 100) + ")";
  ab.style.background = world.annoy >= 70 ? "#d23b3b" : world.annoy >= 40 ? "#e4572e" : "#e4a72e";
  updateToolButtons();
}
function updateToolButtons() {
  ["punch", "beam", "cursor", "thin", "dogeza", "window"].forEach(function (id) {
    var btn = $("tool-" + id); if (!btn) return;
    var cd = world ? world.cooldowns[id] : 0;
    var usable = state === "play" && world && !world.over && cd <= 0 && (id !== "window" || L.canUseWindow(world));
    var active = (id === "cursor" && world && world.cursorT > 0) || (id === "thin" && world && world.player.thinT > 0) || (id === "dogeza" && world && world.dogezaT > 0);
    var desc = { punch: "吹っ飛ばす", beam: "前方を縮める", cursor: "指で弾く", thin: "薄くなって滑る", dogeza: "道が開ける", window: "窓の前で使う" }[id];
    var sub = active ? "発動中！" : cd > 0 ? "あと " + cd.toFixed(1) + " 秒" : id === "window" && state === "play" && !L.canUseWindow(world) ? "窓の前へ行け" : desc;
    var key = id + "|" + (usable ? 1 : 0) + "|" + (active ? 1 : 0) + "|" + sub;
    if (btnCache[id] === key) return;
    btnCache[id] = key;
    btn.disabled = !usable;
    btn.className = "tool-btn" + (active ? " active-tool" : usable ? " ready" : "");
    var subEl = (typeof btn.querySelector === "function") ? btn.querySelector(".tb-sub") : null;
    if (subEl) { if (subEl.textContent !== sub) subEl.textContent = sub; }
    else btn.innerHTML = L.TOOLS[id].label + "<small>" + sub + "</small>";
  });
}

/* ---------- 描画 ---------- */
function draw() {
  if (!ctx || !world) return;
  var w = world, p = w.player;
  // 背景：ホーム
  ctx.fillStyle = "#c9ccd1"; ctx.fillRect(0, F.WALL_Y + 12, F.W, F.H - F.WALL_Y - 12);
  ctx.fillStyle = "#b7bcc2"; for (var gy = F.WALL_Y + 70; gy < F.H; gy += 46) ctx.fillRect(0, gy, F.W, 2);
  // 点字ブロック帯
  ctx.fillStyle = "#f5c542"; ctx.fillRect(0, F.WALL_Y + 26, F.W, 16);
  ctx.fillStyle = "#d9a91f";
  for (var gx = 8; gx < F.W; gx += 22) { ctx.beginPath(); ctx.arc(gx, F.WALL_Y + 34, 3, 0, 7); ctx.fill(); }
  // 車体
  ctx.fillStyle = "#e8edf2"; ctx.fillRect(0, 0, F.W, F.WALL_Y + 12);
  ctx.fillStyle = "#2b50aa"; ctx.fillRect(0, 30, F.W, 12);
  ctx.fillStyle = "#9fb6c9";
  for (var wx = 14; wx < F.W; wx += 58) { if (wx > F.DOOR_X0 - 56 && wx < F.DOOR_X1) continue; ctx.fillRect(wx, 56, 44, 34); }
  // 車内の床
  ctx.fillStyle = "#d5dbe2"; ctx.fillRect(0, 96, F.W, F.WALL_Y - 96);
  // 乗車ライン
  ctx.strokeStyle = "#d9a91f"; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
  ctx.beginPath(); ctx.moveTo(6, F.GOAL_Y); ctx.lineTo(F.W - 6, F.GOAL_Y); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = "#8a6d00"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "left";
  ctx.fillText("乗車ライン（ここまで入ればOK）", 10, F.GOAL_Y - 6);
  // 壁
  ctx.fillStyle = "#565d66"; ctx.fillRect(0, F.WALL_Y - 12, F.W, 24);
  // ドア（開）
  ctx.fillStyle = "#3c4249";
  ctx.fillRect(F.DOOR_X0 - 8, F.WALL_Y - 14, 10, 28); ctx.fillRect(F.DOOR_X1 - 2, F.WALL_Y - 14, 10, 28);
  ctx.fillStyle = "#20242c"; ctx.fillRect(F.DOOR_X0, 150, F.DOOR_X1 - F.DOOR_X0, F.WALL_Y - 150);
  ctx.fillStyle = "#d5dbe2"; ctx.fillRect(F.DOOR_X0 + 3, 150, F.DOOR_X1 - F.DOOR_X0 - 6, F.WALL_Y - 150);
  // 窓（壁の左側）
  var winUsable = L.canUseWindow(w);
  ctx.fillStyle = "#9fb6c9"; ctx.fillRect(F.WIN_X0, F.WALL_Y - 13, F.WIN_X1 - F.WIN_X0, 26);
  ctx.strokeStyle = winUsable ? "#f5c542" : "#565d66"; ctx.lineWidth = winUsable ? 4 : 2;
  ctx.strokeRect(F.WIN_X0, F.WALL_Y - 13, F.WIN_X1 - F.WIN_X0, 26);
  ctx.fillStyle = "#20242c"; ctx.font = "bold 10px sans-serif"; ctx.textAlign = "center";
  ctx.fillText("窓", (F.WIN_X0 + F.WIN_X1) / 2, F.WALL_Y + 30);
  // ビーム
  if (w.fx.beamT > 0) {
    ctx.save();
    ctx.translate(w.fx.beamX, w.fx.beamY);
    ctx.rotate(Math.atan2(w.fx.beamDY, w.fx.beamDX));
    ctx.fillStyle = "rgba(245,197,66," + (w.fx.beamT / 0.28 * 0.55) + ")";
    ctx.fillRect(10, -27, 160, 54);
    ctx.fillStyle = "rgba(255,255,255," + (w.fx.beamT / 0.28 * 0.7) + ")";
    ctx.fillRect(10, -8, 160, 16);
    ctx.restore();
  }
  // 乗客
  for (var i = 0; i < w.passengers.length; i++) {
    var q = w.passengers[i];
    var spr = SPR[q.type]; if (!spr) continue;
    var dw = q.r * 2.35, dh = dw * (spr.height / spr.width);
    if (q.shrinkT > 0) { dw *= 0.62; dh *= 0.62; }
    ctx.drawImage(spr, q.x - dw / 2, q.y - dh / 2, dw, dh);
    if (q.heavy) { ctx.fillStyle = "#20242c"; ctx.font = "bold 9px sans-serif"; ctx.textAlign = "center"; ctx.fillText("狛犬", q.x, q.y - dh / 2 - 2); }
  }
  // プレイヤー
  var pspr = SPR.hero;
  var pw = p.r * 2.5, ph = pw * (pspr.height / pspr.width);
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.thinT > 0) ctx.scale(0.36, 1);
  if (w.dogezaT > 0) ctx.scale(1, 0.5);
  ctx.drawImage(pspr, -pw / 2, -ph / 2, pw, ph);
  ctx.restore();
  if (w.dogezaT > 0) { ctx.fillStyle = "#20242c"; ctx.font = "bold 10px sans-serif"; ctx.textAlign = "center"; ctx.fillText("🙇 土下座中…", p.x, p.y - ph / 2 - 4); }
  // カーソル
  if (w.cursorT > 0) {
    ctx.strokeStyle = "rgba(228,87,46,.6)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ptr.x, ptr.y, 30, 0, 7); ctx.stroke();
    ctx.drawImage(CURSOR_SPR, ptr.x - 6, ptr.y - 4, 44, 44);
  }
  // 浮き文字
  ctx.textAlign = "center"; ctx.font = "bold 12px sans-serif";
  for (var f = 0; f < floats.length; f++) {
    var fl = floats[f];
    ctx.globalAlpha = Math.max(0, Math.min(1, fl.life));
    ctx.fillStyle = "#20242c"; ctx.fillText(fl.text, fl.x + 1, fl.y + 1);
    ctx.fillStyle = "#fff200"; ctx.fillText(fl.text, fl.x, fl.y);
    ctx.globalAlpha = 1;
  }
  // 残り5秒で赤枠
  if (state === "play" && w.timeLeft <= 5 && w.timeLeft > 0) {
    ctx.strokeStyle = "rgba(210,59,59," + (0.4 + 0.3 * Math.sin(performance.now() / 90)) + ")";
    ctx.lineWidth = 8; ctx.strokeRect(0, 0, F.W, F.H);
  }
}

/* ---------- 入力 ---------- */
function toWorld(e) {
  var rect = cv.getBoundingClientRect();
  return { x: (e.clientX - rect.left) * F.W / rect.width, y: (e.clientY - rect.top) * F.H / rect.height };
}
function bindInput() {
  // Canvasのタッチは指カーソルの位置（カーソル発動中）専用。移動は十字キーが担う。
  cv.addEventListener("pointerdown", function (e) {
    e.preventDefault(); ac();
    var pos = toWorld(e); ptr.x = pos.x; ptr.y = pos.y;
  });
  cv.addEventListener("pointermove", function (e) {
    var pos = toWorld(e); ptr.x = pos.x; ptr.y = pos.y;
  });
  document.addEventListener("keydown", function (e) {
    var k = e.key.toLowerCase();
    if (k === "arrowleft" || k === "a") kb.left = true;
    else if (k === "arrowright" || k === "d") kb.right = true;
    else if (k === "arrowup" || k === "w") kb.up = true;
    else if (k === "arrowdown" || k === "s") kb.down = true;
    else if (state === "play") {
      var map = { j: "punch", k: "beam", l: "cursor", t: "thin", g: "dogeza", h: "window" };
      if (map[k]) { e.preventDefault(); useTool(map[k]); }
    }
    if (k.indexOf("arrow") === 0) e.preventDefault();
  });
  document.addEventListener("keyup", function (e) {
    var k = e.key.toLowerCase();
    if (k === "arrowleft" || k === "a") kb.left = false;
    else if (k === "arrowright" || k === "d") kb.right = false;
    else if (k === "arrowup" || k === "w") kb.up = false;
    else if (k === "arrowdown" || k === "s") kb.down = false;
  });
}
/* ---------- 十字キー ---------- */
function bindPad() {
  var dirs = { "pad-up": "up", "pad-down": "down", "pad-left": "left", "pad-right": "right" };
  Object.keys(dirs).forEach(function (id) {
    var el = $(id);
    if (!el || typeof el.addEventListener !== "function") return;
    var dir = dirs[id], pid = null;
    function on(e) {
      if (e && e.preventDefault) e.preventDefault();
      ac();
      if (pid !== null) return;
      pid = (e && e.pointerId != null) ? e.pointerId : "mouse";
      pad[dir] = true;
      padBtnClass(el, true);
      try { el.setPointerCapture(pid); } catch (err) {}
    }
    function off(e) {
      if (pid === null) return;
      if (e && e.pointerId != null && e.pointerId !== pid) return;
      pid = null;
      pad[dir] = false;
      padBtnClass(el, false);
    }
    el.addEventListener("pointerdown", on);
    el.addEventListener("pointerup", off);
    el.addEventListener("pointercancel", off);
    el.addEventListener("lostpointercapture", off);
    el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  });
}

/* ---------- 丸ボタン（手段） ---------- */
function bindTools() {
  ["punch", "beam", "cursor", "thin", "dogeza", "window"].forEach(function (id) {
    var btn = $("tool-" + id);
    if (!btn || typeof btn.addEventListener !== "function") return;
    var lastFire = -1e9;
    function fire(e) {
      var now = performance.now();
      if (now - lastFire < 350) return; // pointerdown→click の二重発火を抑止
      lastFire = now;
      if (e && e.preventDefault) e.preventDefault();
      ac();
      useTool(id);
    }
    btn.addEventListener("pointerdown", fire);
    btn.addEventListener("click", fire);
  });
}

function useTool(id) {
  if (state !== "play" || !world || world.over) return;
  if (L.applyTool(world, id)) { if (TOOL_SND[id]) TOOL_SND[id](); drainEvents(); updateToolButtons(); }
}

/* ---------- 図鑑 ---------- */
function renderZukan() {
  var r = cleanRec();
  $("zukan-list").innerHTML = L.ENDINGS.map(function (e) {
    var got = !!r.endings[e.id];
    return "<div class='zukan-row" + (got ? " got" : "") + "'>" + (got ? "✅ 【" + e.title + "】" + e.shout : "🔒 ？？？（まだ見ていない結末）") + "</div>";
  }).join("");
  $("zukan-count").textContent = Object.keys(r.endings).length + "／" + L.ENDINGS.length + " 種到達";
  state = "zukan";
  show("scr-zukan");
}
function shareResult() {
  var t = $("res-shout").textContent + "｜" + $("res-title").textContent + "\n" + $("res-last").textContent + "\n満員電車になんとかして乗る.com\n" + location.href;
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { $("btn-share").textContent = "コピーした！"; setTimeout(function () { $("btn-share").textContent = "結果をコピーしてシェア"; }, 1600); });
}

/* ---------- 初期化 ---------- */
document.addEventListener("DOMContentLoaded", function () {
  cv = $("cv"); ctx = cv.getContext("2d");
  ctx.scale(2, 2); // 論理座標 420x640 → 実ピクセル 840x1280
  buildSprites();
  drawTitleSprites();
  bindInput();
  $("btn-start").addEventListener("click", function () { ac(); startRun(); });
  $("btn-zukan").addEventListener("click", renderZukan);
  $("btn-sound").addEventListener("click", function () { soundOn = !soundOn; localStorage.setItem("manin_sound", soundOn ? "on" : "off"); renderTitle(); });
  $("ov-btn").addEventListener("click", function () {
    ac();
    if (state === "intro") { $("stage-overlay").style.display = "none"; state = "play"; }
    else if (state === "stageclear") { setupStage(run.stage + 1); }
  });
  bindPad();
  bindTools();
  $("btn-quit").addEventListener("click", renderTitle);
  $("btn-again").addEventListener("click", function () { ac(); startRun(); });
  $("btn-title").addEventListener("click", renderTitle);
  $("btn-share").addEventListener("click", shareResult);
  $("btn-zukan-back").addEventListener("click", renderTitle);
  document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
  document.addEventListener("dblclick", function (e) { e.preventDefault(); });
  renderTitle();
});

/* テスト用フック */
window.ManinGame = {
  startRun: startRun,
  getWorld: function () { return world; },
  getRun: function () { return run; },
  getState: function () { return state; },
  pressOverlay: function () { $("ov-btn").click(); },
  useTool: useTool,
  setJoy: function (dx, dy) { extVec.active = true; extVec.x = dx; extVec.y = dy; },
  clearJoy: function () { extVec.active = false; extVec.x = 0; extVec.y = 0; },
  pressPad: function (dir, on) { if (dir in pad) pad[dir] = !!on; },
  getPad: function () { return { up: pad.up, down: pad.down, left: pad.left, right: pad.right }; },
  setPtr: function (x, y) { ptr.x = x; ptr.y = y; }
};
})();
