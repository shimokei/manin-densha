"use strict";
/* 満員電車になんとかして乗る.com ロジック（純関数中心・テスト対象） */
(function (global) {

var START_CROWD = 250; // 乗車率250%。定員とは

/* 手段定義：scene ごとに4択。dc=混み率変化, da=迷惑度変化, flag=記録フラグ */
var SCENES = [
  {
    id: "platform", title: "場面1：ホームの人波",
    announce: "まもなく、ドアが開きます。白線の内側までお下がりください。（下がれる場所はありません）",
    choices: [
      { id: "queue", label: "普通に並ぶ", desc: "常識人の鑑", dc: 0, da: 0, flags: ["polite"],
        react: "列に並んだ。……列が2つある。どっちが本物だ。" },
      { id: "cursor", label: "👆 左のカーソルで人をずらす", desc: "画面の外から指が来る", dc: -35, da: 25, flags: ["cursor"],
        react: "カーソルが人をドラッグして整理した。乗客「今、つままれた？」" },
      { id: "sumimasen", label: "「すみません」を連呼する", desc: "日本人の標準装備", dc: -12, da: 0, flags: ["polite"],
        react: "「すみません、すみません」人波がモーゼのように割れた。少しだけ。" },
      { id: "wait", label: "次の電車を待つ", desc: "逃げるのではない、戦略的撤退だ", dc: 0, da: 0, flags: ["wait"], endsGame: true,
        react: "ホームに残った。次の電車も、同じ顔をして混んでいた。" }
    ]
  },
  {
    id: "door", title: "場面2：ドア前、開いた",
    announce: "ドアが開きます。降りるお客様が先です。……誰も降りません。",
    choices: [
      { id: "push", label: "押す", desc: "基本にして奥義", dc: -28, da: 16, flags: ["push"],
        react: "押した。押された。押した分だけ世界は前に進んだ気がする。" },
      { id: "beam", label: "⚡ 右からビームを撃つ", desc: "スペースは作るもの", dc: -62, da: 42, flags: ["beam"],
        react: "ビームが当たった乗客は光って、少し縮んだ。物理的説明は、しない。" },
      { id: "punch", label: "👊 殴る", desc: "やめなさい（選択肢にあるのが悪い）", dc: -48, da: 62, flags: ["punch"],
        react: "拳が空間を切り開いた。周囲の視線も、同時に切り開いた。" },
      { id: "dogeza", label: "🙇 土下座でお願いする", desc: "尊厳と引き換えの最強技", dc: -20, da: -6, flags: ["dogeza"],
        react: "ホームに土下座が炸裂した。ざわついた人波が、そっと道を開けた。" }
    ]
  },
  {
    id: "last", title: "場面3：あと一歩が、入らない",
    announce: "駆け込み乗車はおやめください。……あと一歩なんです。分かります。",
    choices: [
      { id: "ryukku", label: "🎒 リュックを前に抱える", desc: "作法であり、武器である", dc: -14, da: 5, flags: ["ryukku"],
        react: "リュックを抱えた瞬間、自分の体積が半分になった気がした。気のせいではない、はず。" },
      { id: "thin", label: "📄 体を薄くする", desc: "息を止める最終奥義", dc: -22, da: 4, flags: ["thin"],
        react: "息を止めた。紙のように薄くなった。日本のサラリーマンは、ここまでできる。" },
      { id: "window", label: "🪟 窓から入る", desc: "それはもう乗車ではない", dc: -85, da: 82, flags: ["window"],
        react: "窓から入った。車内の全員と目が合った。誰も何も言わなかった。それが一番怖い。" },
      { id: "dash", label: "💨 全力で割り込む", desc: "明日の自分が謝ればいい", dc: -30, da: 50, flags: ["dash"],
        react: "割り込んだ。後ろめたさも一緒に割り込んだ。明日の自分、謝っといて。" }
    ]
  }
];

function clampCrowd(v) { return Math.max(60, Math.min(320, v)); }
function clampAnnoy(v) { return Math.max(0, Math.min(130, v)); }

function applyChoice(state, choice) {
  var s = { crowd: state.crowd, annoy: state.annoy, flags: state.flags.slice(), used: state.used.slice() };
  s.crowd = clampCrowd(s.crowd + choice.dc);
  s.annoy = clampAnnoy(s.annoy + choice.da);
  choice.flags.forEach(function (f) { if (s.flags.indexOf(f) < 0) s.flags.push(f); });
  s.used.push(choice.id);
  return s;
}

/* 後半アクション：必要タップ数と押し返し減衰 */
function requiredTaps(crowd) { return Math.round(34 + (crowd - 100) * 0.30); }
function decayPerSec(annoy) { return annoy * 0.055; } // %/秒。迷惑度100で5.5%/秒の押し返し

/* エンディングカタログ */
var ENDINGS = [
  { id: "report", cat: "pain", title: "通報エンド", shout: "確保されました",
    text: "駅員室は、静かで、暖かかった。満員電車より、よほど快適だった。",
    last: "明日からは、一本早い電車に乗ろう。たぶん、無理だけど。" },
  { id: "wait", cat: "wait", title: "待つという選択", shout: "乗らなかった",
    text: "見送った電車は、寿司詰めのまま走り去った。ホームのベンチは、空いていた。",
    last: "次の電車も混んでいた。だが、座って待つ時間は、悪くなかった。" },
  { id: "window", cat: "gag", title: "窓からこんにちは", shout: "窓から乗車した",
    text: "車内は静まり返った。その静けさは、満員電車の騒音より耳に残った。",
    last: "降りるときは、ドアから降りた。それがせめてもの礼儀だった。" },
  { id: "beam-win", cat: "gag", title: "ビーム乗車", shout: "ビームで乗った",
    text: "縮んだ乗客たちは、次の駅で少しずつ元に戻った。たぶん。",
    last: "ビームの出所は、誰も追及しなかった。朝は、みんな忙しい。" },
  { id: "punch-win", cat: "gag", title: "拳で開けた扉", shout: "拳で乗った",
    text: "拳が開けたのは、スペースと、周囲との距離だった。",
    last: "降りる駅まで、誰一人、目を合わせてくれなかった。" },
  { id: "dogeza-win", cat: "gag", title: "土下座は効く", shout: "土下座で乗った",
    text: "スーツの膝は汚れた。だが、電車には乗れた。勝ちだ。",
    last: "クリーニング代は、遅刻の罰金より安かった。" },
  { id: "thin-win", cat: "gag", title: "薄さ1ミリの男", shout: "薄くなって乗った",
    text: "紙のように薄くなった男は、吊り革の広告と並んで揺れていた。",
    last: "降りるとき、うっかりドアに挟まれた。薄さは、諸刃の剣である。" },
  { id: "cursor-win", cat: "gag", title: "ドラッグ＆ドロップ乗車", shout: "カーソルで乗った",
    text: "つままれて整理された乗客は、文句も言わず整列していた。訓練されたカーソル捌きだった。",
    last: "あの指の持ち主は、今日もどこかの画面を整理している。" },
  { id: "dash-win", cat: "win", title: "割り込み乗車", shout: "割り込んで乗った",
    text: "割り込んだ先の車内は、意外なほど静かだった。みんな、同じことを考えていたのかもしれない。",
    last: "明日の自分は、ちゃんと謝った。たぶん、今日の自分に。" },
  { id: "ryukku-win", cat: "win", title: "抱えたリュック", shout: "作法で乗った",
    text: "リュックを前に抱えた者だけが知る、静かな達成感があった。",
    last: "リュックの中の水筒は、少し漏れていた。それでも今日は勝ちだ。" },
  { id: "perfect-win", cat: "win", title: "余裕の乗車", shout: "余裕で乗った",
    text: "発車まで時間を余らせた男は、ドアにもたれて景色を眺めた。ホームの人波を。",
    last: "明日の朝も、同じ戦いが待っている。だが今日の勝ちは消えない。" },
  { id: "white-win", cat: "win", title: "白い目乗車", shout: "白い目で見られながら乗った",
    text: "車内の視線は冷たかった。だが、冷房も効いていた。差し引き、快適だった。",
    last: "白い目は、次の駅で降りていった。男は小さく息を吐いた。" },
  { id: "model-win", cat: "win", title: "模範乗車", shout: "清く正しく乗った",
    text: "何も悪いことをしていない男の背中は、満員電車の中でも真っ直ぐだった。",
    last: "明日も、同じように乗れるだろうか。それは明日の混み具合次第である。" },
  { id: "beam-fail", cat: "fail", title: "ビーム虚しく", shout: "ビームでも乗れなかった",
    text: "ビームは空間を作った。だが、男の入る順番は回ってこなかった。",
    last: "縮んだままの乗客が、申し訳なさそうにこちらを見ていた。" },
  { id: "thin-fail", cat: "fail", title: "薄くなりきれなかった", shout: "薄さが足りなかった",
    text: "あと0.5ミリ薄ければ。男の敗因は、昨日の夕飯だったのかもしれない。",
    last: "今日の昼は、軽めにしよう。男は静かに決意した。" },
  { id: "dash-fail", cat: "fail", title: "割り込んでも乗れない", shout: "割り込んでも乗れなかった",
    text: "割り込んだ男を、物理法則が押し返した。世の中は、よくできている。",
    last: "後ろめたさだけが、ホームに残った。" },
  { id: "pushback-fail", cat: "fail", title: "押し返された人", shout: "押し返された",
    text: "車内からの圧力は、結束していた。個の力では、どうにもならなかった。",
    last: "団結した乗客たちに、男は小さく敬意を払った。" },
  { id: "polite-fail", cat: "fail", title: "優しさは乗れない", shout: "優しくて乗れなかった",
    text: "「すみません」と言い続けた男の声は、発車メロディにかき消された。",
    last: "優しさが報われるのは、次の電車かもしれない。" },
  { id: "door-fail", cat: "fail", title: "ドアは閉まる", shout: "乗れなかった",
    text: "ドアは、無慈悲に、しかし正確に閉まった。日本の鉄道は正確である。",
    last: "遅刻の言い訳は、電車の中で考えたかった。乗れていないのに。" }
];
var ENDING_BY_ID = {};
ENDINGS.forEach(function (e) { ENDING_BY_ID[e.id] = e; });

/* 結果から状態を作る：result = {boarded:bool, timeLeft:sec, state:{crowd,annoy,flags,used}} */
function decideEnding(result) {
  var st = result.state, f = st.flags;
  function has(x) { return f.indexOf(x) >= 0; }
  if (has("wait")) return ENDING_BY_ID["wait"];
  if (st.annoy >= 100) return ENDING_BY_ID["report"];
  if (result.boarded) {
    if (has("window")) return ENDING_BY_ID["window"];
    if (has("beam")) return ENDING_BY_ID["beam-win"];
    if (has("punch")) return ENDING_BY_ID["punch-win"];
    if (has("thin")) return ENDING_BY_ID["thin-win"];
    if (st.annoy >= 55) return ENDING_BY_ID["white-win"];
    if (has("dash")) return ENDING_BY_ID["dash-win"];
    if (has("cursor") && result.timeLeft >= 1.5) return ENDING_BY_ID["cursor-win"];
    if (has("dogeza")) return ENDING_BY_ID["dogeza-win"];
    if (result.timeLeft >= 2.5) return ENDING_BY_ID["perfect-win"];
    if (has("polite") && st.annoy <= 21) return ENDING_BY_ID["model-win"];
    if (has("ryukku")) return ENDING_BY_ID["ryukku-win"];
    return ENDING_BY_ID["model-win"];
  }
  if (has("beam")) return ENDING_BY_ID["beam-fail"];
  if (has("thin")) return ENDING_BY_ID["thin-fail"];
  if (has("dash")) return ENDING_BY_ID["dash-fail"];
  if (st.annoy >= 60) return ENDING_BY_ID["pushback-fail"];
  if (st.annoy <= 12) return ENDING_BY_ID["polite-fail"];
  return ENDING_BY_ID["door-fail"];
}

var API = {
  START_CROWD: START_CROWD, SCENES: SCENES, ENDINGS: ENDINGS, ENDING_BY_ID: ENDING_BY_ID,
  applyChoice: applyChoice, requiredTaps: requiredTaps, decayPerSec: decayPerSec, decideEnding: decideEnding
};
if (typeof module !== "undefined" && module.exports) module.exports = API;
global.ManinLogic = API;
})(typeof window !== "undefined" ? window : globalThis);
