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
ok(st.phase === "play" && st.deckLen === 14 && st.field.length === 12, "開始：10枚＋自由札2＋特別札2＝14枚、取り札12枚");
ok(JSON.stringify(B.state().field) === JSON.stringify(st.field), "全員の取り札の並びが同じ");
{ const d = (await R.instance()).core.deck; ok(["45", "46"].includes(d.at(-1)) && ["45", "46"].includes(d.at(-2)) && d.slice(0, -2).every((id) => id !== "45" && id !== "46"), "特別札2枚は山札のいちばん最後"); }
const P8 = await connect(code, "pppppppp-0008", "P8");
ok(P8.client.inbox.some((m) => m.t === "error" && m.code === "playing"), "対戦中は新しい人は入れない");

console.log("早い者勝ち・お手つき・休眠をまたいだ進行");
async function playRound(winner) {
  st = A.state();
  if (st.phase === "discuss") { await A.send({ t: "next" }); return "discuss"; }
  if (st.phase !== "play") return st.phase;
  const correct = st.round.id;
  if (winner) await winner.send({ t: "take", id: correct });
  return correct;
}
st = A.state();
const wrong = st.field.find((id) => id !== st.round.id);
await B.send({ t: "take", id: wrong });
ok(scores(A) === "あおい:0 ボブ:0 チェン:0" && A.state().round.locked.includes("bbbbbbbb-0002"), "まちがえても点数は変わらず、その札はロック");
await B.send({ t: "take", id: A.state().round.id });
ok(A.state().players[1].score === 0, "ロックされた人は同じ札を取れない");
R.hibernate();                                   // 対戦の途中で休眠
const firstId = A.state().round.id;
await C.send({ t: "take", id: firstId });        // 復帰して処理
await A.send({ t: "take", id: firstId });        // ほぼ同時の2人目
ok(scores(B) === "あおい:0 ボブ:0 チェン:1", "休眠をまたいでも、先に取った1人だけが得点（全員に同じ得点）");
ok(A.events().filter((e) => e.kind === "take").length === 1, "「取った」の知らせは1回だけ");
NOW += 3000; R.hibernate(); await R.fireAlarmIfDue();
ok(A.state().i === 1, "取った2.8秒後に Alarm で次の札へ（休眠中でも進む）");

console.log("時間切れ（Alarm）");
const before = A.state().round.id;
NOW += 25500; R.hibernate(); await R.fireAlarmIfDue();
ok(A.state().round.over && A.state().round.reveal && A.state().gone.includes(before), "25秒だれも取らないと正解を表示");
NOW += 3500; await R.fireAlarmIfDue();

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
  NOW += 3300; if (guard % 2) R.hibernate(); await R.fireAlarmIfDue();
}
st = A.state();
ok(st.phase === "end", "最後まで進んで結果画面に");
ok(discussSeen === 2, "特別札2枚で話し合い（ホストが次へ）");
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
  ok(st2.freeUsed.length === 6 && st2.deckLen === 10 + 6 + 2 && st2.field.filter((id) => id.startsWith("P")).length === 6, "対戦の札に自由札6枚が入る");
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

// ---- 特別札の出すところ（最後／途中）と話し合いの時間（なし・1〜5分） ----
{
  const code3 = (await (await worker.fetch(new Request("https://karuta.example/api/new"), env)).json()).code;
  const H = await connect(code3, "hhhhhhhh-0001", "ホスト", []);
  const G = await connect(code3, "gggggggg-0002", "ゲスト", []);
  ok(H.state().settings.place === "end" && H.state().settings.talk === 0, "はじめは「最後」・話し合いの時間なし（これまでと同じ）");
  await H.send({ t: "settings", count: 20, special: true, free: false, voice: "all", place: "middle", talk: 3 });
  ok(G.state().settings.place === "middle" && G.state().settings.talk === 3, "ホストが「途中」「3分」にすると全員に届く");
  await H.send({ t: "settings", count: 20, special: true, free: false, voice: "all", place: "top", talk: 9 });
  ok(G.state().settings.place === "middle" && G.state().settings.talk === 3, "ありえない値（place:top・talk:9）は受けつけない");
  await G.send({ t: "settings", count: 20, special: true, free: false, voice: "all", place: "end", talk: 0 });
  ok(H.state().settings.place === "middle", "ホスト以外は変えられない");
  const R3 = rooms.get(code3);
  let middleOk = true, notAllEnd = false;
  for (let k = 0; k < 30; k++) {   // 途中に入る位置は毎回ちがうので、何回か始めて確かめる
    await H.send({ t: "start" });
    const d = (await R3.instance()).core.deck;
    const pos = ["45", "46"].map((id) => d.indexOf(id)).sort((x, y) => x - y);
    if (!(d.length === 22 && pos[0] >= 5 && pos[1] > pos[0])) middleOk = false;
    if (pos[1] < d.length - 1 || pos[0] < d.length - 2) notAllEnd = true;
    await H.send({ t: "end" }); await H.send({ t: "lobby" });
  }
  ok(middleOk, "「途中」：特別札2枚は5枚目より後に入り、全部で22枚");
  ok(notAllEnd, "「途中」：いつも最後になるわけではない");
  await H.send({ t: "start" });
  const core3 = (await R3.instance()).core;
  let guard = 0;
  while (core3.phase !== "discuss" && guard++ < 40) core3.next();
  core3.broadcast();
  const sd = G.state();
  ok(sd.phase === "discuss" && sd.round.talkMs === 180000 && typeof sd.round.startedAt === "number", "話し合いの札：3分（180000ms）と始まった時刻が全員に届く");
  await H.send({ t: "end" }); await H.send({ t: "lobby" });
  await H.send({ t: "settings", count: 10, special: true, free: false, voice: "all", place: "end", talk: 0 });
  await H.send({ t: "start" });
  const d0 = (await R3.instance()).core.deck;
  ok(["45", "46"].includes(d0.at(-1)) && ["45", "46"].includes(d0.at(-2)), "「最後」に戻すと、特別札はまた山札のいちばん最後");
  const c4 = (await R3.instance()).core; let g2 = 0;
  while (c4.phase !== "discuss" && g2++ < 40) c4.next();
  c4.broadcast();
  ok(G.state().round.talkMs === 0, "話し合いの時間「なし」：時間を決めない（これまでと同じ）");
  await H.close(); await G.close();
}

console.log("\n保存の回数: " + R.ctx.storage.writes + " 回 / 最大の値: " + Math.round(R.ctx.storage.maxValue / 1024) + " KB（上限 2048 KB）");
console.log("\n合計 " + passed + " 項目 すべて成功");
