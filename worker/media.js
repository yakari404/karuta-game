/*
 * 当たり前カルタ  動画の配信（/media/<名前>.mp4）
 * ─────────────────────────────────────
 * iPhone・iPad・Mac の Safari は、動画を再生する前に「最初の 2 バイトだけ」のような
 * 部分の読み込み（Range リクエスト）をして、206 Partial Content が返ってこないと再生しません。
 * Cloudflare Workers の静的アセットは Range に答えないことがあるため、動画だけはこの Worker が
 * public/ の動画ファイルを読み、Range に正しく答えます（Chrome・Firefox もこのまま再生できます）。
 *
 * serveMedia(request, fetchAsset)
 *   fetchAsset(path) … public/ の中のファイル（例 "/howto-web-ja.mp4"）を Response で返す関数
 *     本番：env.ASSETS.fetch　／　ローカル（dev-server.mjs）：ファイルを読む
 */

/* 配信してよい動画（public/ の中のファイル名）。名前を足すときはここに書く */
export const MEDIA = /^\/media\/(howto-web-(?:ja|en|zh)\.mp4)$/;

export async function serveMedia(request, fetchAsset) {
  const url = new URL(request.url);
  const m = url.pathname.match(MEDIA);
  if (!m) return new Response("not found", { status: 404 });
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });

  const src = await fetchAsset("/" + m[1]);
  if (!src || !src.ok) return new Response("not found", { status: 404 });
  const buf = new Uint8Array(await src.arrayBuffer());
  const total = buf.byteLength;
  const etag = src.headers.get("etag") || "\"" + total.toString(36) + "\"";
  const base = {
    "content-type": "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=86400",
    "etag": etag
  };

  /* Range: bytes=a-b ／ bytes=a- ／ bytes=-n（1 つの範囲だけに答える。If-Range が合わないときは全体） */
  const range = request.headers.get("range");
  const ifRange = request.headers.get("if-range");
  if (range && (!ifRange || ifRange === etag)) {
    const r = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    let start = NaN, end = NaN;
    if (r && (r[1] !== "" || r[2] !== "")) {
      if (r[1] === "") { const n = Number(r[2]); start = Math.max(0, total - n); end = total - 1; }   // 最後の n バイト
      else { start = Number(r[1]); end = r[2] === "" ? total - 1 : Math.min(Number(r[2]), total - 1); }
    }
    if (!(start >= 0 && start <= end && start < total)) {
      return new Response(null, { status: 416, headers: Object.assign({}, base, { "content-range": "bytes */" + total }) });
    }
    const part = buf.subarray(start, end + 1);
    return new Response(request.method === "HEAD" ? null : part, {
      status: 206,
      headers: Object.assign({}, base, { "content-range": "bytes " + start + "-" + end + "/" + total, "content-length": String(part.byteLength) })
    });
  }
  return new Response(request.method === "HEAD" ? null : buf, { status: 200, headers: Object.assign({}, base, { "content-length": String(total) }) });
}
