/*
 * 当たり前カルタ  Cloudflare Worker（Workers Free プランで動く構成）
 * ─────────────────────────────────────
 * ・ページ（public/ の HTML/CSS/JS/画像）は静的アセットとして配信（Worker は呼ばれず無料枠を使わない）
 * ・/api/new             … 新しいルームコードを返す
 * ・/api/room/<CODE>/ws  … そのルームの WebSocket（Durable Object「KarutaRoom」）
 * ・/media/<名前>.mp4     … 遊び方の動画。iPhone・iPad の Safari が必要とする部分読み込み（Range）に答える（media.js）
 *
 * Durable Object は SQLite 版（無料プランで使える）＋ WebSocket Hibernation API。
 * 待っている間はメモリから外れて（休眠して）料金がかからず、メッセージが来ると自動で起きる。
 * 起きたときは保存しておいた状態（storage）と、接続に付けた pid（attachment）から元に戻す。
 */
import { RoomCore, newRoomCode, validCode } from "./room-core.js";
import { MEDIA, serveMedia } from "./media.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/new") {
      return Response.json({ code: newRoomCode() }, { headers: { "cache-control": "no-store" } });
    }
    const m = url.pathname.match(/^\/api\/room\/([A-Za-z0-9]{4,8})\/ws$/);
    if (m) {
      const code = m[1].toUpperCase();
      if (!validCode(code)) return new Response("bad room", { status: 400 });
      if (request.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      const headers = new Headers(request.headers);
      headers.set("x-room-code", code);
      return stub.fetch(new Request("https://room/ws", { headers }));
    }
    if (MEDIA.test(url.pathname)) return serveMedia(request, (p) => env.ASSETS.fetch(new Request(new URL(p, url))));
    if (url.pathname.startsWith("/api/")) return new Response("not found", { status: 404 });
    return env.ASSETS.fetch(request);
  }
};

const ROOM_KEY = "room";
const FREE_PREFIX = "free:";

export class KarutaRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.core = null;
    this.wrap = new Map(); // WebSocket → 接続オブジェクト（RoomCore 用）
    // 起動（休眠からの復帰も含む）のたびに、保存した状態を読み込む
    ctx.blockConcurrencyWhile(async () => { await this.load(); });
  }

  host() {
    return {
      now: () => Date.now(),
      arm: (at) => { this.nextAlarm = at; } // 実際の setAlarm は save() でまとめて行う
    };
  }

  async load() {
    const data = await this.ctx.storage.get(ROOM_KEY);
    if (data) {
      const freeMap = await this.ctx.storage.list({ prefix: FREE_PREFIX });
      const freeByPid = {};
      // キー: free:<pid>:<slot>（1枚ずつ。SQLite の1つの値は2MBまでなので写真を分けて保存）
      for (const [k, v] of freeMap) {
        const rest = k.slice(FREE_PREFIX.length), cut = rest.lastIndexOf(":");
        const pid = rest.slice(0, cut);
        (freeByPid[pid] = freeByPid[pid] || []).push(v);
      }
      for (const pid in freeByPid) freeByPid[pid].sort((a, b) => a.slot - b.slot);
      this.core = RoomCore.restore(data, freeByPid, this.host());
    }
    // 休眠中もつながったままの WebSocket を、pid と一緒に戻す
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() || {};
      if (!this.core && att.code) this.core = new RoomCore(att.code, this.host());
      if (this.core) this.core.reattach(this.conn(ws), att.pid || null, att.fs);
    }
  }

  conn(ws) {
    let c = this.wrap.get(ws);
    if (!c) {
      c = {
        ws,
        send: (s) => ws.send(s),
        close: (code, reason) => { try { ws.close(code, reason); } catch (e) {} }
      };
      this.wrap.set(ws, c);
    }
    return c;
  }

  /* 変わった状態を保存し、次の予定（Alarm）を合わせる */
  async save() {
    const core = this.core;
    if (!core) return;
    // 接続ごとの情報（pid・届けた自由札の指紋）を WebSocket に付けておく（休眠しても消えない、1接続2KBまで）
    for (const [ws, c] of this.wrap) {
      if (!core.conns.has(c)) continue;
      const att = { code: core.code, pid: core.conns.get(c) || null, fs: c.sentFree || {} };
      const key = JSON.stringify(att);
      if (key !== c.attKey) { c.attKey = key; try { ws.serializeAttachment(att); } catch (e) {} }
    }
    if (!core.players.length && !this.ctx.getWebSockets().length) {
      await this.ctx.storage.deleteAll();   // だれもいないルームは片づける
      await this.ctx.storage.deleteAlarm();
      return;
    }
    // 自由札：変わった人の分だけ、古い札を消して1枚ずつ保存し直す
    for (const pid of core.dirtyFree) {
      const old = await this.ctx.storage.list({ prefix: FREE_PREFIX + pid + ":" });
      const p = core.player(pid);
      const keep = new Set();
      for (const f of (p && p.free) || []) {
        const key = FREE_PREFIX + pid + ":" + f.slot;
        keep.add(key);
        await this.ctx.storage.put(key, f);
      }
      const dels = [...old.keys()].filter((k) => !keep.has(k));
      if (dels.length) await this.ctx.storage.delete(dels);
    }
    core.dirtyFree.clear();
    await this.ctx.storage.put(ROOM_KEY, core.serialize());
    const at = core.nextAt();
    if (at) await this.ctx.storage.setAlarm(at); else await this.ctx.storage.deleteAlarm();
  }

  async fetch(request) {
    const code = request.headers.get("x-room-code") || "";
    if (!this.core) this.core = new RoomCore(code, this.host());
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    // Hibernation API：Worker ではなくランタイムが接続を持つので、待ち時間に料金がかからない
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ code: this.core.code, pid: null, fs: {} });
    this.core.join(this.conn(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || !this.core) return;
    const c = this.conn(ws);
    this.core.message(c, message);
    if (!this.core.conns.has(c)) this.wrap.delete(ws);
    await this.save();
  }

  async webSocketClose(ws, code, reason) {
    if (this.core) this.core.leave(this.conn(ws));
    this.wrap.delete(ws);
    try { ws.close(1000, "bye"); } catch (e) {}
    await this.save();
  }

  async webSocketError(ws) {
    if (this.core) this.core.leave(this.conn(ws));
    this.wrap.delete(ws);
    await this.save();
  }

  async alarm() {
    if (!this.core) return;
    this.core.runDue();
    await this.save();
  }
}
