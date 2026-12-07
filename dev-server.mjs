/*
 * ローカル確認用サーバー（Node.js だけで動きます。追加のインストール不要）
 *   node dev-server.mjs        → http://localhost:8787
 * （公開には使いません。本番は Cloudflare Workers が public/ と worker/ を使います）
 * 本番の Cloudflare Worker と同じ部屋ロジック（worker/room-core.js）を使います。
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { RoomCore, newRoomCode, validCode } from "./worker/room-core.js";
import { MEDIA, serveMedia } from "./worker/media.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const PORT = Number(process.env.PORT) || 8787;
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const rooms = new Map();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (MEDIA.test(url.pathname)) {   /* 動画：本番と同じ部分読み込み（Range）の答え方 */
    const r = await serveMedia(new Request("http://x" + req.url, { method: req.method, headers: req.headers }),
      async (p) => { try { return new Response(fs.readFileSync(path.join(ROOT, p))); } catch (e) { return new Response("", { status: 404 }); } });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
  }
  if (url.pathname === "/api/new") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    return res.end(JSON.stringify({ code: newRoomCode() }));
  }
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT + path.sep) && file !== ROOT) { res.writeHead(404); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(buf);
  });
});

/* ---- 最小限の WebSocket（RFC 6455） ---- */
server.on("upgrade", (req, socket) => {
  const m = new URL(req.url, "http://x").pathname.match(/^\/api\/room\/([A-Za-z0-9]{4,8})\/ws$/);
  const key = req.headers["sec-websocket-key"];
  if (!m || !key || !validCode(m[1].toUpperCase())) { socket.destroy(); return; }
  const code = m[1].toUpperCase();
  const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
  socket.setNoDelay(true);

  if (!rooms.has(code)) {
    // 本番の Durable Object の Alarm の代わりに setTimeout で予定を動かす
    let h = null, room = null;
    const host = { now: () => Date.now(), arm: (at) => { clearTimeout(h); if (at) h = setTimeout(() => room.runDue(), Math.max(0, at - Date.now())); } };
    room = new RoomCore(code, host);
    rooms.set(code, room);
  }
  const room = rooms.get(code);
  let open = true;
  const frame = (op, payload) => {
    const len = payload.length;
    const head = len < 126 ? Buffer.from([0x80 | op, len]) : len < 65536 ? Buffer.from([0x80 | op, 126, len >> 8, len & 255]) : Buffer.concat([Buffer.from([0x80 | op, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(len)); return b; })()]);
    socket.write(Buffer.concat([head, payload]));
  };
  const conn = {
    send: (s) => { if (open) frame(1, Buffer.from(s, "utf8")); },
    close: (c) => { if (!open) return; const b = Buffer.alloc(2); b.writeUInt16BE(c || 1000); frame(8, b); socket.end(); }
  };
  room.join(conn);

  let buf = Buffer.alloc(0), parts = [];
  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const need = off + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      let data = buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) { const mask = buf.subarray(off, off + 4); data = Buffer.from(data.map((b, i) => b ^ mask[i % 4])); }
      buf = buf.subarray(need);
      if (op === 8) { conn.close(1000); return; }
      if (op === 9) { frame(10, data); continue; }
      if (op === 1 || op === 0) {
        parts.push(data);
        if (fin) { const text = Buffer.concat(parts).toString("utf8"); parts = []; room.message(conn, text); }
      }
    }
  });
  const gone = () => { if (!open) return; open = false; room.leave(conn); };
  socket.on("close", gone);
  socket.on("error", gone);
});

server.listen(PORT, () => console.log("当たり前カルタ ローカルサーバー: http://localhost:" + PORT));
