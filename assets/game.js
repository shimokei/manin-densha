"use strict";
/* 満員電車になんとかして乗る.com 本体 */
(function () {
var L = window.ManinLogic;

/* ---------- ドット絵（ピクセルマップ→Canvas） ---------- */
var PAL = { K:"#20242c", S:"#f2c79b", B:"#2b50aa", W:"#ffffff", R:"#d23b3b", G:"#7a7f87", Y:"#f5c542", C:"#57c7e3", P:"#e58bb1", D:"#4a3b2a", N:"#31435f" };
var SPRITES = {
  hero: [
    "..KKKK..",
    ".KSSSSK.",
    ".SSSSSS.",
    "..KBBK..",
    ".BBBBBB.",
    "SBBBBBBS",
    "..B..B..",
    ".KK..KK."
  ],
  salary: [
    "..KKKK..",
    ".KSSSSK.",
    ".SSKKSS.",
    "...NN...",
    ".NNNNNN.",
    "SNNNNNNS",
    "..N..N..",
    ".KK..KK."
  ],
  lady: [
    "..DDDD..",
    ".DSSSSD.",
    ".SSSSSS.",
    "...PP...",
    ".PPPPPP.",
    "SPPPPPS.",
    "..P..P..",
    ".RR..RR."
  ],
  student: [
    "..KKKK..",
    ".KSSSSK.",
    ".SSSSSS.",
    "...YY...",
    ".YYYYYY.",
    "SYYYYYYS",
    "..Y..Y..",
    ".KK..KK."
  ],
  cursor: [
    "W.......",
    "WW......",
    "WKW.....",
    "WKKW....",
    "WKKKW...",
    "WKKKKW..",
    "WKWW....",
    "W.W.W..."
  ]
};
function drawSprite(canvas, name, scale) {
  var map = SPRITES[name]; if (!map) return;
  var ctx = canvas.getContext("2d");
  var h = map.length, w = map[0].length;
  canvas.width = w * scale; canvas.height = h * scale;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var c = map[y][x]; if (c === "." || !PAL[c]) continue;
    ctx.fillStyle = PAL[c]; ctx.fillRect(x * scale, y * scale, scale, scale);
  }
}

/* ---------- 音（WebAudio合成） ---------- */
var AC = null, soundOn = (localStorage.getItem("manin_sound") !== "off");
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === "suspended") AC.resume(); return AC; }
function beep(freq, dur, type, vol, when) {
  if (!soundOn) return; var c = ac(); if (!c) return;
  var t = c.currentTime + (when || 0);
  var o = c.createOscillator(), g = c.createGain();
  o.type = type || "square"; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol || 0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur);
}
function sndTap(n) { beep(300 + Math.min(n, 40) * 18, 0.06, "square", 0.045); }
function sndChoice() { beep(660, 0.08, "square", 0.05); beep(880, 0.1, "square", 0.05, 0.07); }
function sndWin() { [523, 659, 784, 1046].forEach(function (f, i) { beep(f, 0.14, "triangle", 0.07, i * 0.1); }); }
function sndFail() { [392, 330, 262, 196].forEach(function (f, i) { beep(f, 0.16, "sawtooth", 0.045, i * 0.11); }); }
function sndDoor() { beep(1175, 0.3, "sine", 0.06); beep(880, 0.4, "sine", 0.06, 0.25); }

/* ---------- 記録 ---------- */
var REC_KEY = "manin_records_v1";
function loadRec() { try { return JSON.parse(localStorage.getItem(REC_KEY)) || {}; } catch (e) { return {}; } }
function saveRec(r) { try { localStorage.setItem(REC_KEY, JSON.stringify(r)); } catch (e) {} }
function blankRec() { return { plays: 0, boarded: 0, gameover: 0, endings: {} }; }

/* ---------- 状態 ---------- */
var state = null, sceneIdx = 0, action = null;
function $(id) { return document.getElementById(id); }
function show(id) {
  ["scr-title", "scr-prep", "scr-action", "scr-result", "scr-zukan"].forEach(function (s) { $(s).style.display = (s === id) ? "block" : "none"; });
}
function metersHTML(st) {
  return "🚃 混み率 <b>" + st.crowd + "%</b>（定員とは）　😤 迷惑度 <b>" + st.annoy + "</b>" + (st.annoy >= 70 ? "（ざわついている…）" : "");
}

/* ---------- タイトル ---------- */
function renderTitle() {
  var r = Object.assign(blankRec(), loadRec());
  $("title-rec").innerHTML = "挑戦 " + r.plays + " 回／乗車成功 " + r.boarded + " 回／ゲームオーバー " + r.gameover + " 回／エンディング " + Object.keys(r.endings).length + "／" + L.ENDINGS.length + " 種";
  $("btn-sound").textContent = soundOn ? "🔊 音ON" : "🔇 音OFF";
  show("scr-title");
}

/* ---------- 前半：手段選択 ---------- */
function startGame() {
  state = { crowd: L.START_CROWD, annoy: 0, flags: [], used: [] };
  sceneIdx = 0; renderScene();
}
function renderScene() {
  var sc = L.SCENES[sceneIdx];
  $("prep-title").textContent = sc.title;
  $("prep-announce").textContent = "📢 " + sc.announce;
  $("prep-meters").innerHTML = metersHTML(state);
  var box = $("prep-choices"); box.innerHTML = "";
  sc.choices.forEach(function (ch) {
    var b = document.createElement("button");
    b.className = "choice-btn"; b.type = "button";
    b.innerHTML = "<b>" + ch.label + "</b><br><small>" + ch.desc + "（混み" + (ch.dc <= 0 ? ch.dc : "+" + ch.dc) + "／迷惑" + (ch.da >= 0 ? "+" + ch.da : ch.da) + "）</small>";
    b.addEventListener("click", function () { choose(ch); });
    box.appendChild(b);
  });
  show("scr-prep");
}
function choose(ch) {
  sndChoice();
  state = L.applyChoice(state, ch);
  $("prep-react").textContent = ch.react;
  if (ch.endsGame) { finish({ boarded: false, timeLeft: 0 }); return; }
  if (state.annoy >= 100) { finish({ boarded: false, timeLeft: 0 }); return; }
  sceneIdx++;
  if (sceneIdx >= L.SCENES.length) { startAction(); return; }
  setTimeout(renderScene, 650);
}

/* ---------- 後半：乗り込みアクション ---------- */
function startAction() {
  var need = L.requiredTaps(state.crowd);
  action = { need: need, taps: 0, progress: 0, left: 8.0, done: false, timer: null, last: null };
  $("act-info").innerHTML = "必要連打 <b>" + need + "回</b>／8秒　" + metersHTML(state) + (state.annoy >= 50 ? "<br>😤 迷惑度が高く、車内から押し返される！" : "");
  $("act-progress").style.transform = "scaleX(0)";
  $("act-time").textContent = "8.0";
  buildCrowd();
  show("scr-action");
  sndDoor();
  action.last = performance.now();
  action.timer = setInterval(tick, 100);
}
function buildCrowd() {
  var box = $("act-crowd"); box.innerHTML = "";
  var kinds = ["salary", "lady", "student", "salary", "lady"];
  kinds.forEach(function (k, i) {
    var cv = document.createElement("canvas"); cv.className = "crowd-sprite"; drawSprite(cv, k, 5);
    cv.style.left = (6 + i * 17) + "%"; box.appendChild(cv);
  });
  var hero = document.createElement("canvas"); hero.id = "hero-sprite"; drawSprite(hero, "hero", 6);
  box.appendChild(hero);
  if (state.flags.indexOf("cursor") >= 0) { var cu = document.createElement("canvas"); cu.className = "cursor-sprite"; drawSprite(cu, "cursor", 5); box.appendChild(cu); }
}
function tick() {
  var now = performance.now();
  var dt = (now - action.last) / 1000; action.last = now;
  action.left -= dt;
  if (state.annoy >= 50) {
    action.progress = Math.max(0, action.progress - L.decayPerSec(state.annoy) * dt);
  }
  renderAction();
  if (action.progress >= 100) { endAction(true); return; }
  if (action.left <= 0) { endAction(false); }
}
function renderAction() {
  $("act-progress").style.transform = "scaleX(" + Math.min(1, action.progress / 100) + ")";
  $("act-time").textContent = Math.max(0, action.left).toFixed(1);
  $("act-count").textContent = action.taps + " 連打";
  var hero = $("hero-sprite");
  if (hero) hero.style.transform = "translateX(" + (action.progress * 0.9) + "px)";
}
function tapAction(e) {
  if (e) e.preventDefault();
  if (!action || action.done) return;
  action.taps++;
  action.progress += 100 / action.need;
  sndTap(action.taps);
  var box = $("act-crowd");
  box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake");
  if (navigator.vibrate && action.taps % 10 === 0) navigator.vibrate(15);
  renderAction();
  if (action.progress >= 100) endAction(true);
}
function endAction(boarded) {
  if (action.done) return; action.done = true;
  clearInterval(action.timer);
  finish({ boarded: boarded, timeLeft: Math.max(0, action.left) });
}

/* ---------- 結果 ---------- */
function finish(result) {
  result.state = state;
  var end = L.decideEnding(result);
  var r = Object.assign(blankRec(), loadRec());
  r.plays++; if (result.boarded) r.boarded++; else r.gameover++;
  r.endings[end.id] = true; saveRec(r);
  if (result.boarded) sndWin(); else sndFail();
  $("res-card").className = "cp-card ending-" + end.cat;
  $("res-shout").textContent = end.shout;
  $("res-title").textContent = "【" + end.title + "】";
  $("res-text").textContent = end.text;
  $("res-last").textContent = end.last;
  $("res-stats").innerHTML = "最終混み率 " + state.crowd + "%／迷惑度 " + state.annoy + "／使った手段：" +
    state.used.map(function (u) {
      for (var i = 0; i < L.SCENES.length; i++) for (var j = 0; j < L.SCENES[i].choices.length; j++)
        if (L.SCENES[i].choices[j].id === u) return L.SCENES[i].choices[j].label;
      return u;
    }).join("、") +
    "<br>図鑑 " + Object.keys(r.endings).length + "／" + L.ENDINGS.length + " 種";
  show("scr-result");
}
function shareResult() {
  var t = $("res-shout").textContent + "｜" + $("res-title").textContent + "\n" + $("res-last").textContent + "\n満員電車になんとかして乗る.com\n" + location.href;
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { $("btn-share").textContent = "コピーした！"; setTimeout(function () { $("btn-share").textContent = "結果をコピーしてシェア"; }, 1600); });
}

/* ---------- 図鑑 ---------- */
function renderZukan() {
  var r = Object.assign(blankRec(), loadRec());
  $("zukan-list").innerHTML = L.ENDINGS.map(function (e) {
    var got = !!r.endings[e.id];
    return "<div class='zukan-row" + (got ? " got" : "") + "'>" + (got ? "✅ 【" + e.title + "】" + e.shout : "🔒 ？？？（まだ見ていない結末）") + "</div>";
  }).join("");
  $("zukan-count").textContent = Object.keys(r.endings).length + "／" + L.ENDINGS.length + " 種到達";
  show("scr-zukan");
}

/* ---------- 初期化 ---------- */
document.addEventListener("DOMContentLoaded", function () {
  drawSprite($("title-hero"), "hero", 9);
  drawSprite($("title-salary"), "salary", 7);
  drawSprite($("title-lady"), "lady", 7);
  $("btn-start").addEventListener("click", function () { ac(); startGame(); });
  $("btn-zukan").addEventListener("click", renderZukan);
  $("btn-sound").addEventListener("click", function () { soundOn = !soundOn; localStorage.setItem("manin_sound", soundOn ? "on" : "off"); renderTitle(); });
  $("act-area").addEventListener("pointerdown", tapAction);
  $("btn-again").addEventListener("click", function () { ac(); startGame(); });
  $("btn-title").addEventListener("click", renderTitle);
  $("btn-share").addEventListener("click", shareResult);
  $("btn-zukan-back").addEventListener("click", renderTitle);
  document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
  document.addEventListener("dblclick", function (e) { e.preventDefault(); });
  renderTitle();
});
})();
