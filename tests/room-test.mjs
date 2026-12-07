/*
 * オンライン対戦サーバーのテスト（Node.js だけで実行。Cloudflare の環境をまねして動かす）
 *   npm test
 * ・WebSocket Hibernation API（acceptWebSocket / getWebSockets / attachment）
 * ・Durable Object の保存（storage）と Alarm
 * ・途中で何度も「休眠 → 復帰」させても、得点や進行が正しく続くかを確かめる
 */
import assert from "node:assert/strict";

/* ---------- 時計（テストで進められる） ---------- */
let NOW = 1_800_000_000_000;
Date.now = () => NOW;

/* ---------- Cloudflare のランタイムのまね ---------- */
const MAX_VALUE = 2 * 1024 * 1024; // SQLite 版 Durable Object の1つの値の上限（2MB）
class MockStorage {
  constructor() { this.m = new Map(); this.alarm = null; this.writes = 0; this.maxValue = 0; }
  async get(k) { return this.m.has(k) ? structuredClone(this.m.get(k)) : undefined; }
  async put(k, v) {
    const size = JSON.stringify(v).length;
    assert.ok(size < MAX_VALUE, "値が大きすぎます: " + k + " " + size);
    this.maxValue = Math.max(this.maxValue, size);
    this.writes++; this.m.set(k, structuredClone(v));
  }
  async delete(k) { (Array.isArray(k) ? k : [k]).forEach((x) => this.m.delete(x)); this.writes++; }
  async list({ prefix }) { const out = new Map(); for (const [k, v] of this.m) if (k.startsWith(prefix)) out.set(k, structuredClone(v)); return out; }
  async deleteAll() { this.m.clear(); this.alarm = null; }
  async setAlarm(t) { this.alarm = t; }
  async deleteAlarm() { this.alarm = null; }
  async getAlarm() { return this.alarm; }
}
class ServerSocket {
  constructor(client) { this.client = client; this.att = null; this.closed = false; }
  send(s) {
    if (this.closed) throw new Error("closed");
    assert.ok(s.length < 1024 * 1024, "サーバーから送る1通が1MBを超えています: " + s.length);
    this.client.inbox.push(JSON.parse(s));
  }
  close() { this.closed = true; this.client.closed = true; }
  serializeAttachment(v) { assert.ok(JSON.stringify(v).length <= 2048, "attachment が2KBを超えています"); this.att = structuredClone(v); }
  deserializeAttachment() { return structuredClone(this.att); }
}
globalThis.WebSocketPair = class {
  constructor() { const client = { inbox: [], closed: false }; const server = new ServerSocket(client); client.server = server; this[0] = client; this[1] = server; }
};
const RealResponse = Response;
globalThis.Response = class extends RealResponse {
  constructor(body, init = {}) { if (init.status === 101) { super(null, { status: 200 }); this.webSocket = init.webSocket; this.status101 = true; } else super(body, init); }
  static json(o, i) { return RealResponse.json(o, i); }
};

const { default: worker, KarutaRoom } = await import("../worker/index.js");

/* ルーム1つ分の「Durable Object の環境」 */
function makeRoomEnv() {
  const ctx = {
    storage: new MockStorage(),
    sockets: [],
    acceptWebSocket(ws) { this.sockets.push(ws); },
    getWebSockets() { return this.sockets.filter((s) => !s.closed); },
    blockConcurrencyWhile(fn) { this.ready = fn(); return this.ready; }
  };
  let obj = null;
  const env = {};
  const room = {
    ctx,
    async instance() { if (!obj) { obj = new KarutaRoom(ctx, env); await ctx.ready; } return obj; },
    /* 休眠：メモリ上のオブジェクトを捨てる（WebSocket と storage は残る） */
    hibernate() { obj = null; },
    async fireAlarmIfDue() {
      const at = ctx.storage.alarm;
      if (at && at <= NOW) { ctx.storage.alarm = null; await (await room.instance()).alarm(); return true; }
      return false;
    }
  };
  return room;
}

const rooms = new Map();
const env = {
  ASSETS: { fetch: async (req) => new RealResponse("asset " + new URL(req.url).pathname) },
  ROOMS: {
    idFromName: (n) => n,
    get: (id) => {
      if (!rooms.has(id)) rooms.set(id, makeRoomEnv());
      const r = rooms.get(id);
      return { fetch: async (req) => (await r.instance()).fetch(req) };
    }
  }
};

/* ---------- テスト用のプレイヤー ---------- */
async function connect(code, pid, name, free) {
  const res = await worker.fetch(new Request("https://karuta.example/api/room/" + code.toLowerCase() + "/ws", { headers: { Upgrade: "websocket" } }), env);
  assert.ok(res.status101, "WebSocket に切り替わる");
  const client = res.webSocket;
  const p = { pid, name, client, room: rooms.get(code) };
  p.send = async (o) => {
    const s = JSON.stringify(o);
    assert.ok(s.length < 1024 * 1024, "クライアントから送る1通が1MBを超えています: " + s.length);
    return (await p.room.instance()).webSocketMessage(client.server, s);
  };
  p.close = async () => { client.server.closed = true; await (await p.room.instance()).webSocketClose(client.server, 1001, "", true); };
  p.state = () => client.inbox.filter((m) => m.t === "state").at(-1);
  p.events = () => client.inbox.filter((m) => m.t === "event");
  // 本物のクライアント（app.js）と同じ送り方：文字だけ先に、写真は1枚ずつ
  free = free || [];
  await p.send({ t: "hello", pid, name, free: free.map((f) => Object.assign({}, f, { image: "", hasImage: !!f.image })) });
  for (const f of free) if (f.kana && f.image) await p.send({ t: "freeimg", slot: f.slot, image: f.image });
  return p;
}
/* そのプレイヤーの画面にある自由札（id → 最後に届いた内容） */
const freeView = (p) => { const m = {}; for (const x of p.client.inbox) if (x.t === "freecard") m[x.card.id] = x.card; return m; };
const usedView = (p) => { const v = freeView(p); return p.state().freeUsed.map((id) => v[id]).map((c) => c && [c.id, c.kana, c.title, c.image.length].join("|")).sort().join(","); };
const scores = (p) => p.state().players.map((x) => x.name + ":" + x.score).join(" ");
let passed = 0;
function ok(cond, label) { assert.ok(cond, label); passed++; console.log("  ✔ " + label); }

/* ================= テスト ================= */
console.log("ルームコードとページの配信");
const newRes = await worker.fetch(new Request("https://karuta.example/api/new"), env);
const { code } = await newRes.json();
ok(/^[A-Z0-9]{5}$/.test(code), "/api/new でルームコードができる（" + code + "）");
ok((await (await worker.fetch(new Request("https://karuta.example/index.html"), env)).text()) === "asset /index.html", "ページは静的アセットとして配信");
ok((await worker.fetch(new Request("https://karuta.example/api/room/" + code + "/ws"), env)).status === 426, "WebSocket でない接続は断る");
ok((await worker.fetch(new Request("https://karuta.example/api/zzz"), env)).status === 404, "知らない API は 404");

console.log("参加・休眠からの復帰");
const photo = "data:image/jpeg;base64," + "A".repeat(160000);
const A = await connect(code, "aaaaaaaa-0001", "あおい", [{ slot: 1, kana: "さ", country: "中国", title: "春節", yomi: "さわがしい/春節の夜", text: "春節の爆竹", lang: "ja-JP", image: photo }]);
const B = await connect(code, "bbbbbbbb-0002", "ボブ", [{ slot: 1, kana: "さ", country: "台湾", title: "重複", yomi: "さかな", text: "x", lang: "ja-JP", image: "" }, { slot: 2, kana: "ぬ", country: "新加坡", title: "", yomi: "ぬいぐるみ", text: "y", lang: "zh-CN", image: "" }]);
const C = await connect(code, "cccccccc-0003", "チェン");
ok(A.state().players.length === 3 && A.state().host === "aaaaaaaa-0001", "3人が参加、最初の人がホスト");
ok(A.client.inbox.filter((m) => m.t === "freecard").length === 2, "自由札が集まる（同じ「さ」は先の人だけ → 2枚）");
const R = rooms.get(code);
R.hibernate();
const woke = await R.instance();
ok(woke.core.players.length === 3 && woke.core.hostPid === "aaaaaaaa-0001", "休眠から復帰しても参加者とホストが戻る");
ok(woke.core.players[0].free[0].image.length === photo.length, "自由札の写真も保存から戻る");
ok([...woke.core.conns.values()].filter(Boolean).length === 3, "接続と pid の対応が attachment から戻る");

console.log("満員・対戦中の参加");
const extra = [];
for (let i = 4; i <= 6; i++) extra.push(await connect(code, "pppppppp-000" + i, "P" + i));
const P7 = await connect(code, "pppppppp-0007", "P7");
ok(P7.client.inbox.some((m) => m.t === "error" && m.code === "full"), "7人目は満員で入れない");
await extra[2].close(); await extra[1].close(); await extra[0].close();
NOW += 21000; await R.fireAlarmIfDue();
ok(A.state().players.length === 3, "待合室で切れた人は20秒後に席が空く（Alarm）");

console.log("ルール設定と開始");
await B.send({ t: "settings", count: 20 });
ok(A.state().settings.count === 10, "ホスト以外はルールを変えられない");
await A.send({ t: "settings", count: 10, special: true, free: true, voice: "host" });
ok(C.state().settings.voice === "host", "ルールの変更が全員に届く");
await A.send({ t: "start" });
let st = A.state();
ok(st.phase === "play" && st.deckLen === 13 && st.field.length === 12, "開始：10枚＋自由札2＋話し合いの札1＝13枚、取り札12枚");
ok(JSON.stringify(B.state().field) === JSON.stringify(st.field), "全員の取り札の並びが同じ");
{ const d = (await R.instance()).core.deck; const sp = d.filter((id) => id === "45" || id === "46"); ok(sp.length === 1 && d.indexOf(sp[0]) === 5, "話し合いの札は1枚だけ、半分（5枚目のあと）に出る"); }
const P8 = await connect(code, "pppppppp-0008", "P8");
ok(P8.client.inbox.some((m) => m.t === "error" && m.code === "playing"), "対戦中は新しい人は入れない");

console.log("早い者勝ち・お手つき・休眠をまたいだ進行");
/* 読み上げが終わる（取れるようになる）時刻まで進める。読み上げ時間がわからないときは 7 秒 */
async function openUp(Rx) { NOW += 7100; await Rx.fireAlarmIfDue(); }
async function playRound(winner) {
  st = A.state();
  if (st.phase === "discuss") { await A.send({ t: "next" }); return "discuss"; }
  if (st.phase !== "play") return st.phase;
  if (st.round.stage === "read") { await openUp(R); st = A.state(); }
  const correct = st.round.id;
  if (winner) await winner.send({ t: "take", id: correct });
  return correct;
}
ok(A.state().round.stage === "read" && A.state().round.openAt - A.state().round.startedAt === 7000, "始めは読み上げの時間（ホストの見込みがないときは7秒）");
await openUp(R);
st = A.state();
ok(st.round.stage === "grab" && st.round.stageEnd - st.round.openAt === 30000, "読み終わると全員同時に取れる（30秒）");
const wrong = st.field.find((id) => id !== st.round.id);
await B.send({ t: "take", id: wrong });
ok(scores(A) === "あおい:0 ボブ:0 チェン:0" && A.state().round.locked.includes("bbbbbbbb-0002"), "まちがえても点数は変わらず、その札はロック");
ok(B.events().some((e) => e.kind === "wrong") && !A.events().some((e) => e.kind === "wrong") && !C.events().some((e) => e.kind === "wrong"), "お手つきは本人だけに知らせる（ほかの人には届かない）");
ok(![A, B, C].some((P) => P.events().some((e) => e.kind === "wrong" && "id" in e)) && !JSON.stringify(A.state().round).includes(wrong), "まちがえた札がどれかは、だれにも送らない（状態にも入らない）");
await B.send({ t: "take", id: A.state().round.id });
ok(A.state().players[1].score === 0, "ロックされた人は同じ札を取れない");
R.hibernate();                                   // 対戦の途中で休眠
const firstId = A.state().round.id;
await C.send({ t: "take", id: firstId });        // 復帰して処理
await A.send({ t: "take", id: firstId });        // ほぼ同時の2人目
ok(scores(B) === "あおい:0 ボブ:0 チェン:1", "休眠をまたいでも、先に取った1人だけが得点（全員に同じ得点）");
ok(A.events().filter((e) => e.kind === "take").length === 1, "「取った」の知らせは1回だけ");
NOW += 7000; await R.fireAlarmIfDue();
ok(A.state().i === 0 && A.state().round.over, "答え（文化の説明）を見せている間は次へ進まない");
NOW += 1100; R.hibernate(); await R.fireAlarmIfDue();
ok(A.state().i === 1, "取った8秒後に Alarm で次の札へ（休眠中でも進む）");

console.log("時間切れ → 5秒考える → 再挑戦（Alarm）");
const before = A.state().round.id;
await openUp(R);
await B.send({ t: "take", id: A.state().field.find((id) => id !== before && !A.state().gone.includes(id)) });   // ボブはお手つき
NOW += 30100; R.hibernate(); await R.fireAlarmIfDue();
let sr = A.state();
ok(!sr.round.over && sr.round.stage === "think" && sr.round.stageEnd - NOW === 5000, "30秒だれも取れないと、答えは出さずに5秒考える時間");
const cBefore = A.state().players[2].score;
await C.send({ t: "take", id: before });
ok(!A.state().round.over && A.state().players[2].score === cBefore && !A.state().round.locked.includes("cccccccc-0003"), "考える時間には取れない（押しても何も起きない）");
NOW += 5100; R.hibernate(); await R.fireAlarmIfDue();
sr = A.state();
ok(sr.round.stage === "retry" && sr.round.retried && sr.round.locked.length === 0, "再挑戦（30秒）：お手つきした人ももう一度取れる");
NOW += 30100; await R.fireAlarmIfDue();
sr = A.state();
ok(sr.round.over && sr.round.reveal && sr.gone.includes(before) && sr.round.stage === "over", "再挑戦でもだれも取れないと正解を表示（再挑戦は1回だけ）");
NOW += 8100; await R.fireAlarmIfDue();
{
  console.log("再挑戦で取る");
  const id2 = A.state().round.id;
  await openUp(R);
  for (const P of [A, B, C]) await P.send({ t: "take", id: A.state().field.find((id) => id !== id2 && !A.state().gone.includes(id)) });
  ok(A.state().round.stage === "think", "全員お手つきすると、30秒を待たずに5秒考える時間へ");
  NOW += 5100; await R.fireAlarmIfDue();
  await B.send({ t: "take", id: id2 });
  ok(A.state().round.over && A.state().round.winner === "bbbbbbbb-0002" && A.state().players[1].score === 1, "再挑戦で正しい札を取ると1点");
  B.client.inbox.length = 0;
  NOW += 8100; await R.fireAlarmIfDue();
}

console.log("フライング（読み終わる前に「札を取る」を押した：サーバーが判定）");
{
  const r0 = A.state().round, missC = A.state().players[2].miss, scoreC = A.state().players[2].score;
  ok(r0.stage === "read", "新しい札は読み上げから");
  await C.send({ t: "take", id: r0.id });                         // 正しい札でも、読み終わる前はフライング
  let s1 = A.state();
  ok(s1.round.locked.includes("cccccccc-0003") && s1.round.early.includes("cccccccc-0003") && !s1.round.over, "読み終わる前に押すとフライング：正しい札でも取れない（全員に同じ状態）");
  ok(s1.players[2].miss === missC && s1.players[2].score === scoreC, "フライングは点数もお手つきの回数も変えない");
  ok(C.events().some((e) => e.kind === "early") && !A.events().some((e) => e.kind === "early"), "フライングは本人だけに知らせる");
  await C.send({ t: "take", id: r0.id }); await C.send({ t: "take", id: r0.id });
  ok(A.state().round.early.filter((x) => x === "cccccccc-0003").length === 1, "連打しても1回だけ");
  await openUp(R);
  await C.send({ t: "take", id: r0.id });
  ok(A.state().players[2].score === scoreC && !A.state().round.over, "読み終わったあとも、フライングした人は取れない");
  await A.send({ t: "take", id: A.state().field.find((id) => id !== r0.id && !A.state().gone.includes(id)) });
  await B.send({ t: "take", id: A.state().field.find((id) => id !== r0.id && !A.state().gone.includes(id)) });
  ok(A.state().round.stage === "think", "フライングとお手つきで全員が取れなくなると5秒考える時間");
  NOW += 5100; await R.fireAlarmIfDue();
  ok(A.state().round.stage === "retry" && A.state().round.locked.join() === "cccccccc-0003", "再挑戦：お手つきの2人はもう一度、フライングした人は取れないまま");
  await C.send({ t: "take", id: r0.id });
  ok(!A.state().round.over, "再挑戦でもフライングした人は取れない");
  await A.send({ t: "take", id: r0.id });
  ok(A.state().round.over && A.state().round.winner === "aaaaaaaa-0001", "再挑戦で取れる");
  NOW += 8100; await R.fireAlarmIfDue();
  ok(A.state().round.early.length === 0 && A.state().round.n !== r0.n, "次の札ではフライングの記録が消えている");
}
{
  console.log("全員フライング");
  const r1 = A.state().round;
  for (const P of [A, B, C]) await P.send({ t: "take", id: r1.id });
  await openUp(R);
  ok(A.state().round.over && A.state().round.reveal && !A.state().round.retried, "全員フライングなら、読み終わりで正解を表示（再挑戦できる人がいない）");
  NOW += 8100; await R.fireAlarmIfDue();
}
{
  console.log("ホストの読み上げ時間の見込み");
  const core = (await R.instance()).core;
  core.setReadMs({ "01": 4321, "02": 99999, "03": 10, "bad key!": 5000, "04": "x" });
  ok(core.readMs["01"] === 4321 && core.readMs["02"] === 20000 && core.readMs["03"] === 1500 && !("bad key!" in core.readMs) && !("04" in core.readMs), "読み上げ時間の見込みは 1.5〜20 秒にそろえ、おかしな値は使わない");
}

console.log("つなぎ直し");
const cScore = A.state().players[2].score;
await C.close();
ok(A.state().players[2].online === false, "切れた人はオフライン表示");
const C2 = await connect(code, "cccccccc-0003", "チェン");
ok(C2.state().players[2].online && C2.state().players[2].score === cScore && C2.state().phase !== "lobby", "同じ pid でつなぎ直すと得点そのまま対戦に戻る");

console.log("最後まで進める");
let guard = 0, discussSeen = 0;
while (A.state().phase !== "end" && guard++ < 60) {
  const r = await playRound([A, B, C2][guard % 3]);
  if (r === "discuss") discussSeen++;
  NOW += 8100; if (guard % 2) R.hibernate(); await R.fireAlarmIfDue();
}
st = A.state();
ok(st.phase === "end", "最後まで進んで結果画面に");
ok(discussSeen === 1, "話し合いの札は1回だけ（ホストが次へ）");
const total = st.players.reduce((s, p) => s + p.score, 0);
ok(total + Object.values(st.took).filter((v) => v === null).length === 12, "得点の合計＋だれも取らなかった札＝取り札12枚");
ok(JSON.stringify(B.state().players) === JSON.stringify(C2.state().players), "全員に同じ結果が届く");

console.log("待合室に戻る・ルームの片づけ");
await A.send({ t: "lobby" });
ok(A.state().phase === "lobby" && A.state().players.every((p) => p.score === 0), "ホストが「もう一度」→ 待合室、得点リセット");
await A.close();
ok(B.state().host === "bbbbbbbb-0002", "ホストが抜けると次の人がホストに");
await B.close(); await C2.close(); await P7.close(); await P8.close();
NOW += 21000; R.hibernate(); await R.fireAlarmIfDue();
ok(R.ctx.storage.m.size === 0 && R.ctx.storage.alarm === null, "全員いなくなったルームは保存データも Alarm も消える");

console.log("自由札：写真・同期・つなぎ直し・休眠（別のルーム）");
{
  const code2 = "FREE2";
  const big = (n) => "data:image/jpeg;base64," + String(n).repeat(440000 - 23);
  const five = (who) => ["あ", "い", "う", "え", "お"].map((k, i) => ({ slot: i + 1, kana: k, country: who, title: who + k, yomi: k + "のよみ", text: "せつめい", lang: "ja-JP", image: big(i) }));
  const X = await connect(code2, "xxxxxxxx-0001", "エックス", five("X"));
  const R2 = rooms.get(code2);
  ok(Object.keys(freeView(X)).length === 5 && Object.values(freeView(X)).every((c) => c.image.length === 440000), "写真つき5枚（1枚約440KB）を1枚ずつ送っても全部そろう");
  ok([...R2.ctx.storage.m.keys()].filter((k) => k.startsWith("free:")).length === 5, "自由札は1枚ずつ別に保存（2MBの上限をこえない）");
  const Y = await connect(code2, "yyyyyyyy-0002", "ワイ", [{ slot: 1, kana: "あ", country: "Y", title: "かぶり", yomi: "あ", text: "", lang: "ja-JP", image: big(7) }, { slot: 3, kana: "か", country: "Y", title: "Yか", yomi: "かのよみ", text: "", lang: "ja-JP", image: big(8) }]);
  ok(Y.state().freeUsed.length === 6 && Y.state().freeSkipped.length === 1 && Y.state().freeSkipped[0].kana === "あ", "同じ「あ」は先に出した人の札だけ（6枚使用・1枚除外）");
  const dupMsgs = Y.client.inbox.filter((m) => m.t === "freecard").map((m) => m.card.id);
  ok(dupMsgs.length === new Set(dupMsgs).size, "あとから入った人にも同じ札は1回ずつしか送らない");
  ok(usedView(X) === usedView(Y) && usedView(X).split(",").length === 6, "2人の画面の自由札がまったく同じ（文字も写真も）");
  R2.hibernate();
  const Z = await connect(code2, "zzzzzzzz-0003", "ゼット");
  ok(usedView(Z) === usedView(X), "休眠のあとに入った人にも同じ自由札が届く");
  await Y.close();
  const Y2 = await connect(code2, "yyyyyyyy-0002", "ワイ", [{ slot: 1, kana: "あ", country: "Y", title: "かぶり", yomi: "あ", text: "", lang: "ja-JP", image: big(7) }, { slot: 3, kana: "か", country: "Y", title: "Yか", yomi: "かのよみ", text: "", lang: "ja-JP", image: big(8) }]);
  ok(usedView(Y2) === usedView(X) && Y2.state().players.length === 3, "待合室でつなぎ直しても自由札はそのまま（順番も変わらない）");
  R2.hibernate(); const w2 = await R2.instance();
  ok(w2.core.freePool().used.length === 6 && w2.core.freePool().used.every((c) => c.image.length === 440000), "休眠から戻っても6枚の写真が全部残る");
  await X.send({ t: "start" });
  const st2 = X.state();
  ok(st2.freeUsed.length === 6 && st2.deckLen === 10 + 6 + 1 && st2.field.filter((id) => id.startsWith("P")).length === 6, "対戦の札に自由札6枚が入る");
  await Y2.send({ t: "freeimg", slot: 3, image: big(9) });
  ok(Object.values(freeView(X)).find((c) => c.title === "Yか").image === big(8), "対戦中は自由札を変えられない");
  await X.close();
  const X2 = await connect(code2, "xxxxxxxx-0001", "エックス", []);
  ok(X2.state().freeUsed.length === 6 && usedView(X2) === usedView(Z), "対戦中につなぎ直しても自由札は消えない（空の札で上書きしない）");
  await Z.send({ t: "kick", pid: "yyyyyyyy-0002" });
  ok(X2.state().phase === "play", "ホスト以外は外せない");
  ok(X2.state().host === "yyyyyyyy-0002", "対戦中にホストが抜けると次の人（ワイ）がホストに");
  await X2.send({ t: "end" });
  ok(X2.state().phase === "play", "ホストでなくなった人は対戦を終わらせられない");
  await Y2.send({ t: "end" }); await Y2.send({ t: "lobby" });
  ok(X2.state().phase === "lobby", "新しいホストが終了 → 待合室へ");
  await Y2.send({ t: "kick", pid: "xxxxxxxx-0001" });
  const sx = Y2.state();
  ok(!sx.players.some((p) => p.pid === "xxxxxxxx-0001") && sx.freeUsed.length === 2 && sx.freeSkipped.length === 0, "外された人の自由札は使われなくなり、重なっていた「あ」はワイの札が使われる");
  ok(![...R2.ctx.storage.m.keys()].some((k) => k.startsWith("free:xxxxxxxx")), "外された人の自由札は保存からも消える");
  ok(usedView(Y2) === usedView(Z), "残った2人の自由札も同じ");
  await X2.close(); await Y2.close(); await Z.close();
}

// ---- 話し合いの札（1回だけ・半分のところ）と、サーバーが決める話し合いの時間（1〜5分） ----
console.log("話し合いの札と話し合いの時間");
{
  const newRoom = async () => (await (await worker.fetch(new Request("https://karuta.example/api/new"), env)).json()).code;
  const code3 = await newRoom();
  const H = await connect(code3, "hhhhhhhh-0001", "ホスト", []);
  let G = await connect(code3, "gggggggg-0002", "ゲスト", []);
  const R3 = rooms.get(code3);
  ok(H.state().settings.talk === 3 && H.state().settings.special === true, "話し合いの時間は、はじめは3分");
  await H.send({ t: "settings", count: 30, special: true, free: false, voice: "all", talk: 5 });
  ok(G.state().settings.count === 30 && G.state().settings.talk === 5, "30枚・5分にすると全員に届く");
  for (const bad of [{ count: 25 }, { count: 0 }, { talk: 0 }, { talk: 6 }, { talk: "3" + "0" }]) await H.send(Object.assign({ t: "settings", count: 30, special: true, free: false, voice: "all", talk: 5 }, bad));
  ok(G.state().settings.count === 30 && G.state().settings.talk === 5, "ありえない札の数・時間（25枚・0分・6分・30分）は受けつけない");
  await G.send({ t: "settings", count: 10, special: true, free: false, voice: "all", talk: 1 });
  ok(H.state().settings.count === 30 && H.state().settings.talk === 5, "ホスト以外は変えられない");

  /* 4つの札の数で、最後まで遊んで確かめる（話し合いの札の位置・回数・時間・得点） */
  for (const [count, half] of [[10, 5], [20, 10], [30, 15], [44, 22]]) {
    await H.send({ t: "settings", count, special: true, free: false, voice: "all", talk: 2 });
    await H.send({ t: "start" });
    const s0 = H.state();
    ok(s0.deckLen === count + 1 && s0.field.length === count, count + "枚：山札は " + count + "＋話し合い1、取り札 " + count + " 枚");
    let played = 0, discussAt = -1, discussCount = 0, guard = 0;
    while (H.state().phase !== "end" && guard++ < 200) {
      const s = H.state();
      if (s.phase === "discuss") {
        discussCount++; discussAt = played;
        ok(G.state().phase === "discuss" && G.state().round.talkMs === 120000 && G.state().round.startedAt === s.round.startedAt, count + "枚：話し合いの時間（2分）と始まった時刻が全員同じ");
        ok(JSON.stringify(G.state().round.ids) === '["45","46"]', count + "枚：同じ話し合いの時間に「を」「ん」の2枚が続けて出る");
        await G.send({ t: "take", id: s.field[0] });                  // 話し合い中は取れない
        await H.send({ t: "next", n: s.i - 1 });                        // 古い番号の「次へ」は無視
        ok(H.state().phase === "discuss" && H.state().players.every((p) => p.score + p.miss === H.state().players.find((q) => q.pid === p.pid).score + p.miss), count + "枚：話し合い中は取れない・古い「次へ」で進まない");
        NOW += 119000; await R3.fireAlarmIfDue();
        ok(H.state().phase === "discuss", count + "枚：2分になるまでは話し合いのまま");
        await G.close(); G = await connect(code3, "gggggggg-0002", "ゲスト", []);   // 途中でつなぎ直し（ページの再読み込みと同じ）
        ok(G.state().phase === "discuss" && G.state().round.startedAt === s.round.startedAt && G.state().round.talkMs === 120000, count + "枚：つなぎ直しても同じ話し合いの時間（残り時間が正しい）");
        NOW += 1500; R3.hibernate(); await R3.fireAlarmIfDue();
        ok(H.state().phase === "play" && G.state().phase === "play" && H.state().i === s.i + 1, count + "枚：時間になると（休眠中でも）全員そろって次の札へ");
        continue;
      }
      if (s.round.stage === "read") await openUp(R3);
      await G.send({ t: "take", id: s.round.id });
      played++;
      NOW += 8100; await R3.fireAlarmIfDue();
    }
    const end = H.state();
    ok(end.phase === "end" && played === count, count + "枚：普通札 " + count + " 枚を最後まで遊べる");
    ok(discussCount === 1 && discussAt === half, count + "枚：話し合いは1回だけ、" + half + "枚目のあと");
    ok(end.players.find((p) => p.name === "ゲスト").score === count && end.players.find((p) => p.name === "ホスト").score === 0, count + "枚：話し合いの札は得点に入らない（" + count + "点）");
    await H.send({ t: "lobby" });
  }

  /* 話し合いなし */
  const code4 = await newRoom();
  const H4 = await connect(code4, "hhhhhhhh-0004", "ホスト", []);
  const G4 = await connect(code4, "gggggggg-0004", "ゲスト", []);
  const R4 = rooms.get(code4);
  await H4.send({ t: "settings", count: 10, special: false, free: false, voice: "all", talk: 3 });
  await H4.send({ t: "start" });
  ok(H4.state().deckLen === 10 && !(await R4.instance()).core.deck.some((id) => id === "45" || id === "46"), "話し合いをしない設定：話し合いの札は出ない");
  let n4 = 0, saw = false;
  while (H4.state().phase !== "end" && n4++ < 30) { const s = H4.state(); if (s.phase === "discuss") saw = true; else { await openUp(R4); await G4.send({ t: "take", id: s.round.id }); NOW += 8100; await R4.fireAlarmIfDue(); } }
  ok(H4.state().phase === "end" && !saw, "話し合いをしない設定：最後まで話し合いなしで終わる");

  /* ホストが早めに終える・その後に時間の予定が来ても二度進まない */
  await H4.send({ t: "lobby" });
  await H4.send({ t: "settings", count: 10, special: true, free: false, voice: "all", talk: 1 });
  await H4.send({ t: "start" });
  for (let k = 0; k < 5; k++) { await openUp(R4); await G4.send({ t: "take", id: H4.state().round.id }); NOW += 8100; await R4.fireAlarmIfDue(); }
  const sd = H4.state();
  ok(sd.phase === "discuss", "話し合いの札（10枚・5枚目のあと）");
  await H4.send({ t: "next", n: sd.i }); await H4.send({ t: "next", n: sd.i });   // 連打
  const after = H4.state();
  ok(after.phase === "play" && after.i === sd.i + 1, "ホストが「次へ」を連打しても1枚だけ進む");
  const core4 = (await R4.instance()).core;
  ok(!core4.timers.some((t) => t.kind === "talk"), "話し合いを早めに終えると、話し合いの時間の予定も消える（あとで二度進まない）");
  NOW += 20000; await R4.fireAlarmIfDue();
  ok(H4.state().i === sd.i + 1 && !H4.state().round.over && H4.state().round.stage === "grab", "その後も普通の札の時間（読み上げ＋30秒）どおりに進む");

  /* 6人で同じ時間 */
  await H4.send({ t: "end" }); await H4.send({ t: "lobby" });
  const more = [];
  for (let k = 3; k <= 6; k++) more.push(await connect(code4, "mmmmmmmm-000" + k, "P" + k, []));
  await H4.send({ t: "settings", count: 10, special: true, free: false, voice: "all", talk: 4 });
  await H4.send({ t: "start" });
  for (let k = 0; k < 5; k++) { await openUp(R4); await G4.send({ t: "take", id: H4.state().round.id }); NOW += 8100; await R4.fireAlarmIfDue(); }
  const all6 = [H4, G4].concat(more).map((x) => x.state());
  ok(all6.length === 6 && all6.every((x) => x.phase === "discuss" && x.round.talkMs === 240000 && x.round.startedAt === all6[0].round.startedAt && x.round.id === all6[0].round.id), "6人全員に同じ話し合いの札・同じ時間（4分）・同じ開始時刻");
  NOW += 240500; await R4.fireAlarmIfDue();
  ok([H4, G4].concat(more).every((x) => x.state().phase === "play" && x.state().i === all6[0].i + 1), "4分で6人全員そろって次の札へ");
  for (const x of [H4, G4].concat(more)) await x.close();
}

// ---- 遊び方の動画：Safari が必要とする部分読み込み（Range）に答える（/media/…） ----
console.log("動画の配信（Range）");
{
  const fs = await import("node:fs");
  const file = new Uint8Array(fs.readFileSync(new URL("../public/howto-web-ja.mp4", import.meta.url)));
  const menv = Object.assign({}, env, { ASSETS: { fetch: async (req) => {
    const pth = new URL(req.url).pathname;
    if (pth === "/howto-web-ja.mp4") return new RealResponse(file, { headers: { etag: "\"v1\"" } });
    return new RealResponse("nf", { status: 404 });
  } } });
  const get = (path, headers, method) => worker.fetch(new Request("https://karuta.example" + path, { method: method || "GET", headers: headers || {} }), menv);
  let r = await get("/media/howto-web-ja.mp4", { range: "bytes=0-1" });
  let b = new Uint8Array(await r.arrayBuffer());
  ok(r.status === 206 && r.headers.get("content-range") === "bytes 0-1/" + file.length && b.length === 2 && b[0] === file[0] && b[1] === file[1], "Safari の最初の確認（bytes=0-1）に 206 と 2 バイトで答える");
  ok(r.headers.get("content-type") === "video/mp4" && r.headers.get("accept-ranges") === "bytes", "Content-Type は video/mp4、Accept-Ranges: bytes");
  r = await get("/media/howto-web-ja.mp4", { range: "bytes=1000000-" }); b = new Uint8Array(await r.arrayBuffer());
  ok(r.status === 206 && b.length === file.length - 1000000 && b[0] === file[1000000] && b.at(-1) === file.at(-1), "途中から最後まで（bytes=1000000-）");
  r = await get("/media/howto-web-ja.mp4", { range: "bytes=-500" }); b = new Uint8Array(await r.arrayBuffer());
  ok(r.status === 206 && b.length === 500 && b[0] === file[file.length - 500], "最後の 500 バイト（bytes=-500）");
  r = await get("/media/howto-web-ja.mp4", { range: "bytes=10-19" }); b = new Uint8Array(await r.arrayBuffer());
  ok(r.status === 206 && r.headers.get("content-length") === "10" && b.every((x, k) => x === file[10 + k]), "指定した 10 バイトの中身が元のファイルと同じ");
  r = await get("/media/howto-web-ja.mp4"); b = new Uint8Array(await r.arrayBuffer());
  ok(r.status === 200 && b.length === file.length && r.headers.get("accept-ranges") === "bytes", "Range なし：全体を 200 で");
  r = await get("/media/howto-web-ja.mp4", { range: "bytes=0-1" }, "HEAD");
  ok(r.status === 206 && (await r.arrayBuffer()).byteLength === 0, "HEAD には中身を付けない");
  r = await get("/media/howto-web-ja.mp4", { range: "bytes=" + (file.length + 5) + "-" });
  ok(r.status === 416 && r.headers.get("content-range") === "bytes */" + file.length, "ファイルより先の範囲は 416");
  r = await get("/media/howto-web-ja.mp4", { range: "bytes=0-1", "if-range": "\"old\"" });
  ok(r.status === 200, "If-Range が古いときは全体を返す");
  ok((await get("/media/howto-web-en.mp4")).status === 404 && (await get("/media/secret.mp4")).status === 404 && (await get("/media/../index.html")).status !== 206, "ない動画・決められていない名前には答えない");
}

console.log("\n保存の回数: " + R.ctx.storage.writes + " 回 / 最大の値: " + Math.round(R.ctx.storage.maxValue / 1024) + " KB（上限 2048 KB）");
console.log("\n合計 " + passed + " 項目 すべて成功");
