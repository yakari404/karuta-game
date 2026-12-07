/*
 * 当たり前カルタ  オンライン対戦のルーム（2〜6人）
 * ─────────────────────────────────────
 * Cloudflare の Durable Object（本番）と dev-server.mjs（ローカル確認用）の両方で使う共通ロジック。
 *
 * ・早い者勝ちの判定・得点・進行はすべてここ（サーバー側）で決める
 * ・休眠（WebSocket Hibernation）に対応するため、
 *     - 状態は serialize() / RoomCore.restore() で丸ごと保存・復元できる
 *     - タイマーは関数ではなく「名前付きの予定」として持ち、host.arm(時刻) で知らせる
 *       （本番は Durable Object の Alarm、ローカルは setTimeout で動かす）
 */

export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;
/* 1枚の流れ（全員同じ時刻で、サーバーが決める）
 *   読み上げ（read）… 読み終わる時刻 openAt まで。このあいだに「札を取る」を押すとフライング
 *   取る時間（grab）… 30秒。だれかが正しい札を取ったら終わり
 *   考える時間（think）… 全員が取れなかったら 5秒
 *   再挑戦（retry）… 30秒（1枚につき1回だけ。お手つきした人ももう一度取れる。フライングした人は取れない）
 *   答え（over）… 正解と説明（文化の知識）を見せて、少しして次の札へ */
const GRAB_MS = 30000;
const THINK_MS = 5000;
const RETRY_MS = 30000;
const READ_DEFAULT = 7000;      // 読み上げ時間がわからないときの見込み
const READ_MIN = 1500, READ_MAX = 20000;
const NEXT_AFTER_TAKE = 8000;       // 答えと文化の説明を見る時間
const NEXT_AFTER_TIMEOUT = 8000;
const LOBBY_GRACE_MS = 20000;   // 待合室で接続が切れた人の席を残しておく時間
const EMPTY_ROOM_MS = 30 * 60 * 1000; // 全員いなくなったルームを片づけるまでの時間
const COLORS = ["#cf613e", "#8797b3", "#3d3935", "#e0a07f", "#5f6879", "#b8a58e"]; // 陶紅・霧青・深炭茶と、その間の色（陶紅＋暖米、霧青＋深炭茶、暖米＋深炭茶）
const NORMAL_IDS = Array.from({ length: 44 }, (_, i) => String(i + 1).padStart(2, "0"));
const SPECIAL_IDS = ["45", "46"];
const COUNTS = [10, 20, 30, 44];          // 札の数（普通札）
const TALK_MINUTES = [1, 2, 3, 4, 5];     // 話し合いの時間（分）
const TALK_DEFAULT = 3;
export const MAX_IMAGE_CHARS = 450000;

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/* 自由札の内容の短い指紋（内容が変わったかどうかの判定用） */
function freeSig(c) {
  const t = [c.kana, c.country, c.title, c.yomi, c.text, c.lang, c.image.length, c.image.slice(-64)].join("\u0001");
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
function str(v, max) { return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max) : ""; }

const noopHost = { arm() {}, now: () => Date.now() };

export class RoomCore {
  /* host = { arm(at|null): 次の予定時刻を知らせる, now(): 現在時刻 } */
  constructor(code, host) {
    this.code = code;
    this.host = host || noopHost;
    this.conns = new Map();   // 接続 → pid（保存しない。休眠からの復帰時は接続側の情報から作り直す）
    this.dirtyFree = new Set(); // 自由札を保存し直す必要がある人
    this.players = [];
    this.hostPid = null;
    this.settings = { count: 10, special: true, free: true, voice: "all", talk: TALK_DEFAULT };
    this.phase = "lobby";
    this.timers = [];         // { id, at, kind, arg }
    this.tid = 0;
    this.resetGame();
  }

  /* ---------- 保存と復元 ---------- */
  serialize() {
    return {
      v: 1, code: this.code, hostPid: this.hostPid, settings: this.settings, phase: this.phase,
      players: this.players.map((p) => Object.assign({}, p, { free: undefined })),
      deck: this.deck, field: this.field, gone: this.gone, seen: this.seen, i: this.i,
      round: this.round, freeUsed: this.freeUsed, took: this.took, roundTimer: this.roundTimer,
      timers: this.timers, tid: this.tid, readMs: this.readMs
    };
  }
  /* data: serialize() の結果、freeByPid: { pid: [自由札] } */
  static restore(data, freeByPid, host) {
    const r = new RoomCore(data.code, host);
    for (const k of ["hostPid", "settings", "phase", "deck", "field", "gone", "seen", "i", "round", "freeUsed", "took", "roundTimer", "timers", "tid", "readMs"]) {
      if (data[k] !== undefined) r[k] = data[k];
    }
    r.players = (data.players || []).map((p) => Object.assign({}, p, { online: false, free: (freeByPid && freeByPid[p.pid]) || [] }));
    r.settings = RoomCore.cleanSettings(r.settings);
    return r;
  }
  /* 保存されていた設定（古い版のものも）を、今使える値だけにそろえる */
  static cleanSettings(s) {
    s = Object.assign({ count: 10, special: true, free: true, voice: "all", talk: TALK_DEFAULT }, s || {});
    if (!COUNTS.includes(s.count)) s.count = 10;
    if (!TALK_MINUTES.includes(s.talk)) s.talk = TALK_DEFAULT;
    delete s.place;
    return s;
  }

  resetGame() {
    this.deck = []; this.field = []; this.gone = []; this.seen = [];
    this.i = -1; this.round = null; this.freeUsed = []; this.took = {}; this.readMs = this.readMs || {};
    if (this.roundTimer) this.clear(this.roundTimer);
    this.roundTimer = null;
    this.clearKind("talk");
  }

  /* ---------- 名前付きタイマー ---------- */
  set(kind, ms, arg) {
    const id = ++this.tid;
    this.timers.push({ id, at: this.host.now() + ms, kind, arg: arg === undefined ? null : arg });
    this.arm();
    return id;
  }
  clear(id) {
    const n = this.timers.length;
    this.timers = this.timers.filter((t) => t.id !== id);
    if (n !== this.timers.length) this.arm();
  }
  clearKind(kind, arg) {
    this.timers = this.timers.filter((t) => !(t.kind === kind && (arg === undefined || t.arg === arg)));
    this.arm();
  }
  nextAt() { return this.timers.length ? Math.min.apply(null, this.timers.map((t) => t.at)) : null; }
  arm() { this.host.arm(this.nextAt()); }
  /* 時刻が来た予定を実行（Alarm / setTimeout から呼ぶ） */
  runDue() {
    for (let guard = 0; guard < 50; guard++) {
      const now = this.host.now();
      const due = this.timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((t) => t.id !== due.id);
      this.fire(due);
    }
    this.arm();
  }
  fire(t) {
    const live = this.round && this.round.n === t.arg && !this.round.over && this.phase === "play";
    if (t.kind === "open") { if (live && this.round.stage === "read") this.open(); }
    else if (t.kind === "round") { if (live && (this.round.stage === "grab" || this.round.stage === "retry")) this.fail(); }
    else if (t.kind === "think") { if (live && this.round.stage === "think") this.retry(); }
    else if (t.kind === "next") { if (this.round && this.round.n === t.arg) this.next(); }
    // 話し合いの時間が終わった：その話し合いの札のままなら、全員そろって次の札へ（同じ札で二度動かない）
    else if (t.kind === "talk") { if (this.phase === "discuss" && this.round && this.round.n === t.arg) this.next(); }
    else if (t.kind === "leave") {
      const q = this.player(t.arg);
      if (q && !q.online && this.phase === "lobby") {
        this.players = this.players.filter((x) => x.pid !== t.arg);
        this.fixHost(); this.broadcastFree(); this.broadcast();
      }
    } else if (t.kind === "empty") {
      if (!this.online().length) { this.resetGame(); this.phase = "lobby"; this.players = []; this.hostPid = null; this.timers = []; }
    }
  }

  /* ---------- 接続 ---------- */
  join(conn) { this.conns.set(conn, null); }
  /* 休眠から戻ったとき：接続と pid の対応（と、その接続に送った自由札の記録）を復元する */
  reattach(conn, pid, sentFree) {
    if (sentFree && typeof sentFree === "object") conn.sentFree = sentFree;
    this.conns.set(conn, pid || null);
    const p = pid && this.player(pid);
    if (p) p.online = true;
  }

  leave(conn) {
    const pid = this.conns.get(conn);
    this.conns.delete(conn);
    if (!pid) return;
    if ([...this.conns.values()].includes(pid)) return; // 同じ人の別の接続が残っている
    const p = this.player(pid);
    if (!p) return;
    p.online = false;
    if (this.phase === "lobby") this.set("leave", LOBBY_GRACE_MS, pid); // ページの再読み込み対策
    this.fixHost();
    if (this.phase === "play" && this.round && !this.round.over && this.allLocked()) this.timeUp(true);
    if (!this.online().length) this.set("empty", EMPTY_ROOM_MS);
    this.broadcast();
  }

  player(pid) { return this.players.find((p) => p.pid === pid); }
  online() { return this.players.filter((p) => p.online); }

  fixHost() {
    const h = this.player(this.hostPid);
    if (h && h.online) return;
    const next = this.online()[0];
    if (next) this.hostPid = next.pid;
    else if (!h) this.hostPid = this.players[0] ? this.players[0].pid : null;
  }

  send(conn, msg) { try { conn.send(JSON.stringify(msg)); } catch (e) { /* 切断済み */ } }
  sendAll(msg) { const s = JSON.stringify(msg); for (const c of this.conns.keys()) { try { c.send(s); } catch (e) {} } }
  /* その人の端末（同じ pid のすべての接続）だけに送る：お手つき・フライングは本人だけに知らせる */
  sendTo(pid, msg) { const s = JSON.stringify(msg); for (const [c, p] of this.conns) { if (p === pid) { try { c.send(s); } catch (e) {} } } }

  /* ---------- メッセージ ---------- */
  message(conn, raw) {
    if (typeof raw !== "string" || raw.length > 3000000) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== "string") return;
    const pid = this.conns.get(conn);
    if (m.t === "hello") return this.hello(conn, m);
    if (!pid) return;
    const isHost = pid === this.hostPid;
    switch (m.t) {
      case "settings": if (isHost && this.phase === "lobby") this.setSettings(m); break;
      case "start": if (isHost && this.phase === "lobby") { this.setReadMs(m.read); this.start(conn); } break;
      case "take": this.take(pid, str(m.id, 12)); break;
      case "next": if (isHost && this.phase === "discuss" && (m.n === undefined || m.n === this.i)) this.next(); break;   // 話し合いを早めに終える（古い押しまちがいは無視）
      case "lobby": if (isHost && this.phase === "end") this.toLobby(); break;
      case "end": if (isHost && this.phase !== "lobby") this.finish(); break;
      case "kick": if (isHost && this.phase === "lobby") this.kick(str(m.pid, 40)); break;
      case "freeimg": if (this.phase === "lobby") this.freeImage(pid, m); break;
    }
  }

  hello(conn, m) {
    const pid = str(m.pid, 40);
    const name = str(m.name, 12).trim();
    if (!/^[a-z0-9-]{8,40}$/i.test(pid) || !name) return this.send(conn, { t: "error", code: "bad", msg: "名前を入れてください" });
    let p = this.player(pid);
    if (!p) {
      if (this.phase !== "lobby") return this.send(conn, { t: "error", code: "playing", msg: "このルームは対戦中です。終わるまで待ってください。" });
      if (this.players.length >= MAX_PLAYERS) return this.send(conn, { t: "error", code: "full", msg: "このルームは満員です（最大6人）。" });
      const used = this.players.map((x) => x.color);
      p = { pid, name, color: COLORS.find((c) => !used.includes(c)) || COLORS[0], score: 0, took: 0, miss: 0, online: true, free: [] };
      this.players.push(p);
    }
    p.name = name; p.online = true;
    this.clearKind("leave", pid);
    this.clearKind("empty");
    if (this.phase === "lobby") { p.free = this.cleanFree(m.free); this.dirtyFree.add(pid); }
    this.conns.set(conn, pid);
    if (!this.hostPid || !this.player(this.hostPid) || !this.player(this.hostPid).online) this.hostPid = pid;
    this.send(conn, { t: "welcome", you: pid, code: this.code });
    // 新しく変わった札は全員へ（この人も含む）。残りの札はこの人にだけ送る（同じ札を2回送らない）
    this.broadcastFree(); // この人（新しい接続）には全部、ほかの人には変わった札だけが届く
    this.broadcast();
  }

  /* 自由札の写真は1枚ずつ別のメッセージで届く（Cloudflare の WebSocket は1通1MBまでのため） */
  freeImage(pid, m) {
    const p = this.player(pid);
    if (!p) return;
    const f = (p.free || []).find((x) => x.slot === Number(m.slot));
    if (!f) return;
    const image = this.cleanImage(m.image);
    if (!f.wait && (!image || f.image === image)) return;
    delete f.wait; // 写真が大きすぎる・こわれている場合も、写真なしで配る
    if (image) f.image = image;
    this.dirtyFree.add(pid);
    this.broadcastFree();
  }
  cleanImage(v) {
    return typeof v === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(v) && v.length <= MAX_IMAGE_CHARS ? v : "";
  }

  cleanFree(list) {
    if (!Array.isArray(list)) return [];
    const out = [], seen = {};
    for (const f of list.slice(0, 5)) {
      if (!f || typeof f.kana !== "string" || !f.kana || seen[f.kana]) continue;
      const slot = Number(f.slot);
      if (!(slot >= 1 && slot <= 5)) continue;
      seen[f.kana] = 1;
      const image = this.cleanImage(f.image);
      const card = { slot, kana: str(f.kana, 2), country: str(f.country, 60), title: str(f.title, 80), yomi: str(f.yomi, 160), text: str(f.text, 400), lang: str(f.lang, 8), image };
      // 写真があとから届く札は、届くまで配らない（同じ札を2回送らないため）
      if (!image && f.hasImage === true) card.wait = true;
      out.push(card);
    }
    return out;
  }

  /* みんなの自由札：同じひらがなは先に入った人の札だけ使う */
  freePool() {
    const used = [], skipped = [], kanaSeen = {};
    this.players.forEach((p) => {
      for (const f of p.free || []) {
        const id = "P" + p.pid.slice(0, 6) + "-" + f.slot;
        if (kanaSeen[f.kana]) skipped.push({ kana: f.kana, owner: p.pid, by: kanaSeen[f.kana] });
        else { kanaSeen[f.kana] = p.pid; used.push(Object.assign({ id, owner: p.pid, type: "free" }, f)); }
      }
    });
    return { used, skipped };
  }
  /* 自由札は「接続ごとに、まだ届けていない（または内容が変わった）札」だけを1枚ずつ送る
     → 同じ札を2回送らない／つなぎ直した人・あとから入った人には全部届く */
  sendFreeTo(conn, cards) {
    if (!this.conns.get(conn)) return; // 名前を送ってくる前の接続には送らない
    const sent = conn.sentFree || (conn.sentFree = {});
    for (const c of cards || this.readyFree()) {
      const h = freeSig(c);
      if (sent[c.id] === h) continue;
      sent[c.id] = h;
      this.send(conn, { t: "freecard", card: c });
    }
  }
  readyFree() { return this.freePool().used.filter((c) => !c.wait); }
  broadcastFree() {
    const cards = this.readyFree();
    for (const conn of this.conns.keys()) this.sendFreeTo(conn, cards);
  }

  setSettings(m) {
    const s = this.settings;
    if (COUNTS.includes(Number(m.count))) s.count = Number(m.count);
    if (typeof m.special === "boolean") s.special = m.special;
    if (typeof m.free === "boolean") s.free = m.free;
    if (["all", "host", "none"].includes(m.voice)) s.voice = m.voice;
    if (TALK_MINUTES.includes(Number(m.talk))) s.talk = Number(m.talk);       // 話し合いの時間（1〜5分）
    this.broadcast();
  }

  kick(pid) {
    if (!pid || pid === this.hostPid) return;
    for (const [c, p] of this.conns) if (p === pid) { this.send(c, { t: "error", code: "kicked", msg: "ルームから外されました。" }); this.conns.delete(c); try { c.close(4000, "kicked"); } catch (e) {} }
    this.players = this.players.filter((p) => p.pid !== pid);
    this.dirtyFree.add(pid);
    this.broadcastFree(); this.broadcast();
  }

  /* ---------- 対戦 ---------- */
  start(conn) {
    if (this.online().length < MIN_PLAYERS) return this.send(conn, { t: "error", code: "few", msg: "2人以上そろうと始められます。" });
    this.resetGame();
    this.players = this.players.filter((p) => p.online);
    for (const p of this.players) { p.score = 0; p.took = 0; p.miss = 0; }
    const s = this.settings;
    const normal = shuffle(NORMAL_IDS).slice(0, s.count);
    this.freeUsed = s.free ? this.freePool().used.map((c) => c.id) : [];
    const deck = shuffle(normal.concat(this.freeUsed));
    // 話し合いの札（を・ん のどちらか 1 枚）は、1 回の対戦で 1 回だけ、半分まで進んだところで出す
    //   10枚 → 5枚目のあと／20枚 → 10枚目のあと／30枚 → 15枚目のあと／44枚 → 22枚目のあと
    //   山札の決まった位置に 1 枚だけ入れるので、取りまちがい・連打・再読み込み・通信の遅れで二度出ることはない
    //   「を」「ん」の2枚は、この1回の話し合いの時間に続けて出す（山札には話し合いの印として1つだけ入れる）
    if (s.special) deck.splice(Math.min(s.count / 2, deck.length), 0, SPECIAL_IDS[0]);
    this.deck = deck;
    this.field = shuffle(deck.filter((id) => !SPECIAL_IDS.includes(id)));
    this.next();
  }

  /* ホストの端末が見込んだ「札ごとの読み上げ時間」。全員この時間で読み終わり（取れる時刻）をそろえる */
  setReadMs(read) {
    this.readMs = {};
    if (!read || typeof read !== "object") return;
    let n = 0;
    for (const k of Object.keys(read)) {
      if (n >= 200 || !/^[A-Za-z0-9_-]{1,12}$/.test(k)) continue;
      const v = Number(read[k]);
      if (Number.isFinite(v)) { this.readMs[k] = Math.round(Math.min(READ_MAX, Math.max(READ_MIN, v))); n++; }
    }
  }

  next() {
    if (this.roundTimer) { this.clear(this.roundTimer); this.roundTimer = null; }
    this.clearKind("talk");
    this.i++;
    if (this.i >= this.deck.length) return this.finish();
    const id = this.deck[this.i];
    if (SPECIAL_IDS.includes(id)) {
      // 話し合い：時間はサーバーが決めて全員に送る（startedAt と talkMs）。時間になったら全員そろって次の札へ
      const talk = TALK_MINUTES.includes(this.settings.talk) ? this.settings.talk : TALK_DEFAULT;
      this.phase = "discuss";
      this.round = { id, ids: SPECIAL_IDS.slice(), special: true, n: this.i, startedAt: this.host.now(), talkMs: talk * 60000 };
      this.set("talk", talk * 60000, this.i);
    } else {
      this.phase = "play";
      const now = this.host.now(), read = this.readMs[id] || READ_DEFAULT;
      this.round = { id, locked: [], early: [], winner: null, over: false, reveal: false, startedAt: now, n: this.i,
        stage: "read", openAt: now + read, stageEnd: now + read, retried: false };
      this.roundTimer = this.set("open", read, this.i);
    }
    this.broadcast();
  }

  allLocked() {
    const on = this.online();
    return on.length > 0 && on.every((p) => this.round.locked.includes(p.pid));
  }

  take(pid, id) {
    const r = this.round;
    if (this.phase !== "play" || !r || r.over) return;
    if (r.locked.includes(pid)) return;
    if (!this.field.includes(id) || this.gone.includes(id)) return;
    const p = this.player(pid); if (!p) return;
    if (r.stage === "think") return;                  // 考える時間：まだ押せない（押しても何も起きない）
    if (r.stage === "read") {
      // フライング：読み終わる前に「札を取る」を押した。正しい札でも取れず、この札（再挑戦も）はもう取れない
      r.locked.push(pid); (r.early = r.early || []).push(pid);
      this.sendTo(pid, { t: "event", kind: "early", pid });   // 選んだ札の正誤は判定も公開もしない
      this.broadcast();
      return;
    }
    if (id === r.id) {
      r.over = true; r.winner = pid; r.stage = "over";
      p.score += 1; p.took += 1;
      this.gone.push(id); this.seen.push(id); this.took[id] = pid;
      this.sendAll({ t: "event", kind: "take", pid, id });
      this.after(NEXT_AFTER_TAKE);
    } else {
      // まちがい：点数は変わらない。その札（いま読まれている札）はもう取れない
      r.locked.push(pid); p.miss += 1;
      this.sendTo(pid, { t: "event", kind: "wrong", pid });   // どの札をまちがえたかは、ほかの人には送らない
      if (this.allLocked()) { this.fail(); return; }
    }
    this.broadcast();
  }

  /* 読み終わり：全員同時に取れるようになる（30秒） */
  open() {
    const r = this.round, now = this.host.now();
    r.stage = "grab"; r.openAt = now; r.stageEnd = now + GRAB_MS;   // 実際に取れるようになった時刻（全員同じ）
    this.roundTimer = this.set("round", GRAB_MS, r.n);
    if (this.allLocked()) return this.fail();         // 全員フライングしていた
    this.broadcast();
  }
  /* だれも正しい札を取れなかった：1回目なら 5秒考えて再挑戦。2回目（またはもう取れる人がいない）なら答え */
  fail() {
    const r = this.round;
    if (!r || r.over) return;
    if (this.roundTimer) { this.clear(this.roundTimer); this.roundTimer = null; }
    const early = r.early || [];
    const canRetry = !r.retried && this.online().some((p) => !early.includes(p.pid));
    if (!canRetry) return this.timeUp(r.stage !== "retry" || this.allLocked());
    r.stage = "think"; r.stageEnd = this.host.now() + THINK_MS;
    this.sendAll({ t: "event", kind: "think", id: null });
    this.roundTimer = this.set("think", THINK_MS, r.n);
    this.broadcast();
  }
  retry() {
    const r = this.round;
    r.stage = "retry"; r.retried = true; r.stageEnd = this.host.now() + RETRY_MS;
    r.locked = (r.early || []).slice();               // お手つきした人はもう一度。フライングした人はそのまま
    this.roundTimer = this.set("round", RETRY_MS, r.n);
    this.broadcast();
  }

  timeUp(allWrong) {
    const r = this.round;
    if (!r || r.over) return;
    r.over = true; r.reveal = true; r.stage = "over";
    this.gone.push(r.id); this.seen.push(r.id); this.took[r.id] = null;
    this.sendAll({ t: "event", kind: allWrong ? "allwrong" : "timeout", id: r.id });
    this.after(NEXT_AFTER_TIMEOUT);
    this.broadcast();
  }

  after(ms) {
    if (this.roundTimer) this.clear(this.roundTimer);
    this.roundTimer = this.set("next", ms, this.round.n);
  }

  finish() {
    if (this.roundTimer) { this.clear(this.roundTimer); this.roundTimer = null; }
    this.clearKind("talk");
    if (this.round && this.round.special) this.seen.push(this.round.id);
    this.phase = "end"; this.round = null;
    this.broadcast();
  }

  toLobby() {
    this.resetGame();
    this.phase = "lobby";
    this.players = this.players.filter((p) => p.online);
    for (const p of this.players) { p.score = 0; p.took = 0; p.miss = 0; }
    this.broadcast();
  }

  /* ---------- 状態を全員に送る ---------- */
  snapshot() {
    const pool = this.freePool();
    return {
      t: "state", code: this.code, phase: this.phase, host: this.hostPid,
      players: this.players.map((p) => ({ pid: p.pid, name: p.name, color: p.color, score: p.score, took: p.took, miss: p.miss, online: p.online, freeCount: (p.free || []).length })),
      settings: this.settings, deckLen: this.deck.length, i: this.i,
      round: this.round, field: this.field, gone: this.gone, seen: this.seen, took: this.took,
      freeUsed: this.phase === "lobby" ? pool.used.map((c) => c.id) : this.freeUsed,
      freeSkipped: pool.skipped, max: MAX_PLAYERS, min: MIN_PLAYERS, now: this.host.now(), grabMs: GRAB_MS, thinkMs: THINK_MS, retryMs: RETRY_MS
    };
  }
  broadcast() { this.sendAll(this.snapshot()); }
}

/* ルームコード：見まちがえやすい文字（0/O、1/I/L）は使わない */
export function newRoomCode() {
  const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const buf = new Uint8Array(5);
  globalThis.crypto.getRandomValues(buf);
  let s = "";
  for (const b of buf) s += A[b % A.length];
  return s;
}
export function validCode(c) { return /^[A-Z0-9]{4,8}$/.test(c || ""); }
