/*
 * 公開前のチェック（Node.js だけで実行。npm install 不要）
 *   node tests/config-check.mjs
 * wrangler.toml・Worker の入口・public フォルダ・画像・JS の文法などを確かめる
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let n = 0;
function ok(c, label) { if (!c) { console.error("  ✘ " + label); process.exit(1); } n++; console.log("  ✔ " + label); }

const toml = read("wrangler.toml");
const get = (k) => (toml.match(new RegExp("^" + k + '\\s*=\\s*"([^"]*)"', "m")) || [])[1];
ok(get("name") === "karuta", "Worker 名は karuta（今の公開アドレス karuta.oneyen.workers.dev と同じ）");
ok(get("main") === "worker/index.js" && exists("worker/index.js"), "Worker の入口 worker/index.js がある");
ok(/\[assets\][^\[]*directory\s*=\s*"\.\/public"/.test(toml) && exists("public/index.html"), "静的アセットは public フォルダ（index.html あり）");
ok(/\[\[durable_objects\.bindings\]\][^\[]*name\s*=\s*"ROOMS"[^\[]*class_name\s*=\s*"KarutaRoom"/.test(toml), "Durable Object の設定（ROOMS → KarutaRoom）");
ok(/new_sqlite_classes\s*=\s*\["KarutaRoom"\]/.test(toml), "無料プランで使える SQLite 版 Durable Object");
ok(!/new_classes\s*=/.test(toml), "有料の旧形式（new_classes）は使っていない");
ok(/^compatibility_date\s*=\s*"\d{4}-\d{2}-\d{2}"/m.test(toml), "compatibility_date が書いてある");

const idx = read("worker/index.js");
ok(/export class KarutaRoom/.test(idx) && /export default/.test(idx), "Worker が KarutaRoom と fetch を公開している");
ok(/acceptWebSocket/.test(idx) && /webSocketMessage/.test(idx) && /alarm\(\)/.test(idx), "WebSocket Hibernation API と Alarm を使っている");

const pkg = JSON.parse(read("package.json"));
ok(pkg.devDependencies && pkg.devDependencies.wrangler, "package.json に wrangler がある");

const gi = read(".gitignore");
ok(/node_modules/.test(gi) && /\.dev\.vars/.test(gi) && /\.env/.test(gi), ".gitignore で node_modules・秘密のファイルを除外");
ok(!exists("public/node_modules") && !fs.readdirSync(path.join(ROOT, "public")).some((f) => /wrangler|\.env|dev-server|\.dev\.vars/.test(f)), "public の中に設定や秘密のファイルがない");

// JS の文法チェック
new vm.Script(read("public/js/app.js"), { filename: "app.js" });
new vm.Script(read("public/js/data.js"), { filename: "data.js" });
ok(true, "public/js の文法エラーなし");
await import(path.join(ROOT, "worker/room-core.js"));
ok(true, "worker/room-core.js を読み込める");

// 札のデータと画像
const ctx = { window: {} }; vm.runInNewContext(read("public/js/data.js"), ctx);
const cards = ctx.window.KARUTA_CARDS;
ok(Array.isArray(cards) && cards.length === 46, "札のデータが46組");
const missing = [];
for (const c of cards) for (const d of ["front", "back", "tori"]) if (!exists("public/img/" + d + "/" + c.id + ".webp")) missing.push(d + "/" + c.id);
for (const f of ["tori-back", "free-yomi", "free-yomi-back", "free-tori", "free-badge-red", "free-badge-blue"]) if (!exists("public/img/" + f + ".webp")) missing.push(f);
ok(!missing.length, "札の画像 138枚＋自由札の部品 6枚がそろっている" + (missing.length ? " 不足: " + missing.join(",") : ""));

// HTML/CSS/JS の中の相対パスが全部あるか
const refs = new Set();
const html = read("public/index.html"), css = read("public/css/style.css");
for (const m of html.matchAll(/(?:src|href)="(?!https?:|#|mailto:|data:)([^"]+)"/g)) refs.add(m[1]);
for (const m of css.matchAll(/url\((?!data:|https?:)\.\.\/([^)]+)\)/g)) refs.add(m[1]);
const bad = [...refs].filter((r) => !exists("public/" + r.split(/[?#]/)[0]));
ok(!bad.length, "index.html・style.css が読むファイルが全部ある" + (bad.length ? " 不足: " + bad.join(",") : ""));
ok(!/localhost|127\.0\.0\.1/.test(read("public/js/app.js") + html), "本番のページが localhost に依存していない");

// 英語版：札 46 組の英文・英語の札の画像・画面の訳がそろっている
{
  const ctx = { window: {} };
  new Function("window", read("public/js/data-en.js") + "\n" + read("public/js/i18n-en.js"))(ctx.window);
  const E = ctx.window.KARUTA_CARDS_EN || {}, ids = Object.keys(E);
  ok(ids.length === 46 && ids.every((id) => E[id].code && E[id].title && E[id].yomi && E[id].text), "英語の札の文（data-en.js）46 組がそろっている");
  const missImg = [];
  for (const id of ids) for (const d of ["front", "back", "tori"]) if (!exists("public/img/en/" + d + "/" + id + ".webp")) missImg.push(d + "/" + id);
  ok(!missImg.length, "英語の札の画像 138 枚がある" + (missImg.length ? " 不足: " + missImg.slice(0, 5).join(",") : ""));
  ok(Object.keys(ctx.window.KARUTA_EN || {}).length > 300, "画面の英訳（i18n-en.js）が読み込める");
  ok(/l === "en" \|\| l === "zh" \? l : "ja"/.test(read("public/js/app.js")), "最初に開いたときは日本語（英語・中国語は選んだときだけ）");
}

// 中国語（簡体字）版：札 46 組の中文・中国語の札の画像・画面の訳がそろっている
{
  const w = {};
  new Function("window", read("public/js/data-zh.js") + "\n" + read("public/js/i18n-zh.js") + "\n" + read("public/js/data-en.js"))(w);
  const Z = w.KARUTA_CARDS_ZH || {}, ids = Object.keys(Z);
  ok(ids.length === 46 && ids.every((id) => Z[id].code && Z[id].title && Z[id].yomi && Z[id].text), "中国語の札の文（data-zh.js）46 組がそろっている");
  ok(ids.every((id) => w.KARUTA_CARDS_EN[id] && w.KARUTA_CARDS_EN[id].code === Z[id].code), "中国語の角标が英語版の記号と同じ");
  const miss = [];
  for (const id of ids) for (const d of ["front", "back", "tori"]) if (!exists("public/img/zh/" + d + "/" + id + ".webp")) miss.push(d + "/" + id);
  ok(!miss.length, "中国語の札の画像 138 枚がある" + (miss.length ? " 不足: " + miss.slice(0, 5).join(",") : ""));
  const en = {}; new Function("window", read("public/js/i18n-en.js"))(en);
  const ek = Object.keys(en.KARUTA_EN), zk = Object.keys(w.KARUTA_ZH || {});
  ok(zk.length === ek.length && ek.every((k) => k in w.KARUTA_ZH), "画面の中国語訳（i18n-zh.js）が英語訳と同じ項目数");
}

// 遊び方の動画（Web版の遊び方）：3 つの言語の動画と表紙がある
ok(["ja", "en", "zh"].every((l) => exists("public/howto-web-" + l + ".mp4") && exists("public/howto-web-" + l + ".jpg")), "遊び方の動画と表紙（日本語・英語・中国語）がある");
{
  // iPhone・iPad で再生できる形か：H.264（avc1）で、再生に必要な情報（moov）がファイルの先頭側にある
  const bad = ["ja", "en", "zh"].filter((l) => {
    const d = fs.readFileSync(path.join(ROOT, "public/howto-web-" + l + ".mp4"));
    const moov = d.indexOf("moov"), mdat = d.indexOf("mdat");
    return !(d.indexOf("avc1") > 0 && moov > 0 && mdat > moov);
  });
  ok(!bad.length, "動画は H.264・先頭から再生できる形（faststart）" + (bad.length ? " 問題: " + bad.join(",") : ""));
  const app = read("public/js/app.js"), media = read("worker/media.js"), idx = read("worker/index.js");
  ok(/media\/howto-web-' \+ LANG \+ '\.mp4/.test(app) && /howto-web-\(\?:ja\|en\|zh\)\\\.mp4/.test(media) && /serveMedia\(/.test(idx), "動画は /media/ 経由（Range に答える Worker）で、ページの参照と Worker の名前が合っている");
}

console.log("\n合計 " + n + " 項目 すべて成功");
