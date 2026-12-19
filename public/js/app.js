/* =========================================================
   当たり前カルタ  app.js
   画面：ホーム / 札一覧 / 授業モード / ロボット対戦 / 自由札
   ========================================================= */
(function () {
  "use strict";

  /* ---------------- 言語（日本語 / English / 中文） ----------------
     はじめは日本語。右上で English・中文 を選んだ人だけその言語になる（選んだ言語はこの端末に記憶）。
     T("日本語の文") → 英語は js/i18n-en.js、中国語は js/i18n-zh.js の訳、日本語のときはそのまま */
  var LANG = (function () { try { var l = localStorage.getItem("karuta-lang"); return l === "en" || l === "zh" ? l : "ja"; } catch (e) { return "ja"; } })();
  var EN = LANG === "en";                 /* 英語だけの書き方（空白・順位の 1st など） */
  var ZH = LANG === "zh";                 /* 中国語だけの書き方 */
  var INTL = LANG !== "ja";               /* 日本語以外：札は角标（A, KA …）で示し、その言語の札の画像と文を使う */
  var L_TEXT = (EN ? window.KARUTA_EN : ZH ? window.KARUTA_ZH : null) || {};
  var L_CARDS = (EN ? window.KARUTA_CARDS_EN : ZH ? window.KARUTA_CARDS_ZH : null) || {};
  var MISSING = {};
  function T(s) {
    if (!INTL) return s;
    var v = L_TEXT[s];
    if (v == null) { MISSING[s] = 1; return s; }
    return v;
  }
  window.__karutaMissing = MISSING;
  document.documentElement.lang = EN ? "en" : ZH ? "zh-CN" : "ja";

  /* ---------------- 小さな道具 ---------------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var main = $("#main");

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var KANJI = "[\\u3400-\\u9FFF\\uF900-\\uFAFF々〆ヶ]+";
  var RE_BAR = /｜([^《｜]+)《([^》]+)》/g;
  var RE_KANJI = new RegExp("(" + KANJI + ")《([^》]+)》", "g");
  /* 漢字《かな》 → <ruby> */
  function ruby(s) {
    return esc(s).replace(RE_BAR, "<ruby>$1<rt>$2</rt></ruby>").replace(RE_KANJI, "<ruby>$1<rt>$2</rt></ruby>");
  }
  /* 読み上げ用：漢字を読みに置き換える（読み間違い防止） */
  function speechText(s) {
    return String(s || "").replace(RE_BAR, "$2").replace(RE_KANJI, "$2").replace(/\//g, EN ? " " : ZH ? "，" : "、");
  }
  /* 振り仮名なしの文字 */
  function plain(s) { return String(s || "").replace(/《[^》]*》/g, "").replace(/｜/g, "").replace(/\//g, " "); }
  function lines(s) {
    return String(s || "").split("/").filter(Boolean).map(function (l) { return '<span class="line">' + ruby(l) + "</span>"; }).join(EN ? " " : ""); /* 英語は行の間に空白を入れる */
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem(key) || "null");
      localStorage.setItem(key, JSON.stringify(val)); return true;
    } catch (e) { return val === undefined ? null : false; }
  }

  var ICON = {
    speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
    /* 性別のわからないシンプルな人 */
    person: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.2" r="4.2" fill="currentColor"/><path d="M3.8 21.5c.6-4.6 4-7.3 8.2-7.3s7.6 2.7 8.2 7.3z" fill="currentColor"/></svg>',
    robot: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2v3.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="2.6" r="1.6" fill="currentColor"/><rect x="4.5" y="6.5" width="15" height="12.5" rx="3.5" fill="currentColor"/><rect x="2.2" y="10.5" width="2.3" height="5" rx="1" fill="currentColor"/><rect x="19.5" y="10.5" width="2.3" height="5" rx="1" fill="currentColor"/><circle cx="9.2" cy="12.2" r="1.8" fill="#f8f5ef"/><circle cx="14.8" cy="12.2" r="1.8" fill="#f8f5ef"/><rect x="9" y="15.4" width="6" height="1.6" rx=".8" fill="#f8f5ef"/><path d="M7 21.8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20l4-4 4 4M7 9h6M7 12h4"/></svg>',
    pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z"/><path d="M13.5 7l3 3"/></svg>',
    cards: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="3" width="12" height="16" rx="2"/><path d="M5.5 6.5L4 7v12.5A1.5 1.5 0 0 0 5.5 21H15"/></svg>',
    users: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8.5" cy="8" r="3.3" fill="currentColor"/><path d="M2 19.5c.5-3.6 3.2-5.7 6.5-5.7s6 2.1 6.5 5.7z" fill="currentColor"/><circle cx="16.5" cy="9" r="2.8" fill="currentColor" opacity=".7"/><path d="M15.6 14.3c3.4-.6 6 1.3 6.4 4.7h-5" fill="currentColor" opacity=".7"/></svg>',
    bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21.5h4"/><path d="M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.5.4.8 1 .8 1.7V16h6v-.1c0-.6.3-1.2.8-1.6A6.5 6.5 0 0 0 12 2.5z"/></svg>',
    crown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5l4.6 3.8L12 5l4.4 7.3L21 8.5 19.3 19H4.7z" fill="#faebce" stroke="#3d3935" stroke-width="1.4" stroke-linejoin="round"/><circle cx="3" cy="8" r="1.6" fill="#faebce" stroke="#3d3935" stroke-width="1.2"/><circle cx="21" cy="8" r="1.6" fill="#faebce" stroke="#3d3935" stroke-width="1.2"/><circle cx="12" cy="4.5" r="1.6" fill="#faebce" stroke="#3d3935" stroke-width="1.2"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9.5" r="1.8"/><path d="M21 16l-5-5-9 9"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20V9M7 13.5l5-5 5 5M5 4h14"/></svg>',
    scissors: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="6.5" r="2.8"/><circle cx="6" cy="17.5" r="2.8"/><path d="M8.3 8.2L20 18M8.3 15.8L20 6"/></svg>',
    rotate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'
  };

  function ic(name) { return '<span class="ic">' + ICON[name] + "</span>"; }

  /* ---------------- トースト ---------------- */
  var toastTimer;
  function toast(msg, ms) {
    var t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, ms || 2600);
  }

  /* 英語・中国語の録音ファイル（public/audio/en・zh）をアップロードしたら true にする */
  var AUDIO_READY = false;

  /* ---------------- 読み上げ（Web Speech API） ---------------- */
  var TTS = (function () {
    var synth = window.speechSynthesis;
    var ok = !!(synth && window.SpeechSynthesisUtterance);
    var voices = [];
    var warned = false;
    var current = null;
    function load() { if (ok) { try { voices = synth.getVoices() || []; } catch (e) { voices = []; } } }
    load();
    if (ok && "onvoiceschanged" in synth) synth.onvoiceschanged = load;
    if (ok && synth.addEventListener) synth.addEventListener("voiceschanged", load);
    /* 声の一覧は、ページを開いた直後はまだ空のことがある（Chrome・iPhone）。最初に画面をさわったときにも読み直す */
    ["pointerdown", "touchstart", "keydown"].forEach(function (ev) { document.addEventListener(ev, function () { if (!voices.length) load(); }, { passive: true, capture: true }); });

    /* 使いたい声（上ほど優先）。iPhone・Mac・Windows・Android（Chrome）の標準の声 */
    var PREF = {
      "ja": ["Kyoko", "O-Ren", "Nanami", "Google 日本語", "Haruka", "Ayumi", "Otoya", "Hattori"],
      "en": ["Samantha", "Ava", "Allison", "Susan", "Zoe", "Nicky", "Alex", "Evan", "Tom", "Google US English", "Aria", "Jenny", "Guy", "Zira", "David", "Daniel", "Karen", "Moira"],
      "zh": ["Tingting", "Ting-Ting", "Lili", "Lilian", "Shasha", "Yu-shu", "Lanlan", "Google 普通话", "Xiaoxiao", "Yunxi", "Huihui", "Kangkang", "Yaoyao"],
      "ko": ["Yuna", "Google 한국의", "SunHi", "Heami"]
    };
    /* iPhone・Mac に入っている「おもしろ声」（ロボット声・歌う声など）。札の朗読には使わない */
    var NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Good News|Hysterical|Jester|Junior|Organ|Pipe Organ|Princess|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Kathy|Agnes|Bruce|Vicki|Victoria|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/i;
    /* 言語の書き方をそろえる：en_US → en-us、cmn-Hans-CN（普通話）→ zh-cn */
    function norm(l) {
      l = String(l || "").replace(/_/g, "-").toLowerCase();
      if (/^cmn/.test(l)) l = "zh-cn";
      if (/^zh-hans/.test(l)) l = "zh-cn";
      return l;
    }
    function isMandarin(l) { l = norm(l); return l.indexOf("zh") === 0 && !/zh-(hk|tw|mo)|hant|yue/.test(l); }
    /* その言語で使える声（おもしろ声を除く） */
    function candidates(lang) {
      if (!voices.length) load();
      var want = norm(lang || "ja-JP"), base = want.slice(0, 2);
      var all = voices.filter(function (v) { return norm(v.lang).indexOf(base) === 0 && !NOVELTY.test(v.name); });
      /* 中国語は普通話（zh-CN）の声だけ。広東語（zh-HK）・台湾（zh-TW）の声で簡体字を読ませない */
      if (base === "zh") all = all.filter(function (v) { return isMandarin(v.lang); });
      var exact = all.filter(function (v) { return norm(v.lang) === want; });
      return exact.length ? exact : all;
    }
    function pick(lang) {
      var base = norm(lang || "ja-JP").slice(0, 2);
      var list = candidates(lang);
      var pref = PREF[base] || [];
      for (var i = 0; i < pref.length; i++) {
        for (var j = 0; j < list.length; j++) if (list[j].name.indexOf(pref[i]) !== -1) return list[j];
      }
      /* 好みの声がないとき：端末のその言語の既定の声 → 端末内の声 → 最初の声 */
      return list.filter(function (v) { return v.default; })[0] || list.filter(function (v) { return v.localService; })[0] || list[0] || null;
    }
    function estimate(text) { return 1200 + text.length * (/[\u3040-\u9fff]/.test(text) ? 210 : 85); }
    function stop() {
      if (current) { current.done(); current = null; }
      if (ok) synth.cancel();
      if (aud && !aud.paused) { try { aud.pause(); } catch (e) {} }
      $$(".icon-btn.speaking").forEach(function (b) { b.classList.remove("speaking"); });
    }
    /* 読み終わると解決する Promise を返す */
    function speak(text, opts) {
      opts = opts || {};
      stop();
      text = String(text || "").trim();
      return new Promise(function (resolve) {
        if (!text) return resolve();
        var btn = opts.btn;
        var finished = false;
        var guard;
        function done() {
          if (finished) return; finished = true;
          clearTimeout(guard);
          if (btn) btn.classList.remove("speaking");
          resolve();
        }
        current = { done: done };
        if (btn) btn.classList.add("speaking");
        if (!ok) {
          if (!warned) { warned = true; toast(T("このブラウザは音声の読み上げに対応していません")); }
          guard = setTimeout(done, estimate(text));
          return;
        }
        var u = new SpeechSynthesisUtterance(text);
        var lang = opts.lang === undefined ? "ja-JP" : opts.lang;
        if (!voices.length) load();
        if (lang) {
          u.lang = lang; var v = pick(lang); if (v) u.voice = v;
          /* その言語の声が端末に 1 つもないと、端末の言語（日本語など）の声で読まれてしまう → 知らせる */
          if (!v && voices.length) noVoice(lang);
        }
        u.rate = opts.rate || 0.9;
        u.onend = done; u.onerror = done;
        /* 読んでいる位置（対応している端末だけ）→ 進み具合の表示に使う */
        if (opts.onProgress) u.onboundary = function (e) { if (!finished && typeof e.charIndex === "number") opts.onProgress(Math.min(1, (e.charIndex + (e.charLength || 1)) / text.length)); };
        /* 一部のブラウザで onend が来ない場合の保険 */
        guard = setTimeout(done, estimate(text) * 2.2 + 3000);
        synth.speak(u);
        /* Chrome で一時停止状態から戻らないことがある対策 */
        if (synth.paused) synth.resume();
      });
    }
    var told = {};
    function noVoice(lang) {
      var b = norm(lang).slice(0, 2);
      if (told[b]) return; told[b] = true;
      var name = { en: ["英語", "English", "英语"], zh: ["中国語", "Chinese", "中文"], ja: ["日本語", "Japanese", "日语"], ko: ["韓国語", "Korean", "韩语"] }[b] || [lang, lang, lang];
      toast(EN ? "This device has no " + name[1] + " voice, so the text may be read in another language. Add one in your device settings (Accessibility → Spoken Content → Voices)."
        : ZH ? "这台设备没有" + name[2] + "朗读声音，可能会用其他语言来读。请在系统设置中添加（辅助功能 → 朗读内容 → 声音）。"
        : "この端末には" + name[0] + "の読み上げ音声がないため、ほかの言語で読まれることがあります。端末の設定で音声を追加してください。", 7000);
    }
    /* ---------- 録音した音声ファイル（英語・中国語の札） ----------
       端末の声にたよると、iPhone などで英語・中国語が日本語の声で読まれることがある。
       そこで札の朗読は、Mac の声（Samantha・Ting-Ting）で作った音声ファイル（audio/en・audio/zh）を再生する。
       ファイルがない・再生できないときだけ、これまでどおり端末の声で読む */
    var aud = null, bad = {};
    var SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
    function audioEl() { if (!aud) { aud = new Audio(); aud.preload = "auto"; } return aud; }
    /* iPhone では、最初に画面をさわったときに一度だけ音を出す準備をしておく（あとで自動で読むときも鳴るように） */
    function unlock() {
      var a = audioEl(); if (a.__ready) return; a.__ready = true;
      try { a.src = SILENT; var p = a.play(); if (p && p.then) p.then(function () { if (a.src === SILENT) a.pause(); }, function () { a.__ready = false; }); } catch (e) { a.__ready = false; }
    }
    /* 録音ファイルがあるときだけ準備する（ないときに無音を鳴らすと、iPhone で読み上げの声が出なくなることがある） */
    if (AUDIO_READY) ["pointerdown", "touchend", "keydown"].forEach(function (ev) { document.addEventListener(ev, unlock, { passive: true, capture: true }); });
    function play(url, opts) {
      opts = opts || {};
      if (bad[url] || !window.Audio) return opts.fallback();
      stop();
      return new Promise(function (resolve) {
        var a = audioEl(), btn = opts.btn, finished = false, guard;
        function done() {
          if (finished) return; finished = true; clearTimeout(guard);
          if (btn) btn.classList.remove("speaking");
          a.onended = a.onerror = a.onloadedmetadata = null;
          resolve();
        }
        function fallback() {   /* ファイルがない・再生できない → 端末の声で */
          if (finished) return; finished = true; clearTimeout(guard);
          a.onended = a.onerror = a.onloadedmetadata = null;
          if (current && current.done === done) current = null;
          if (btn) btn.classList.remove("speaking");
          opts.fallback().then(resolve);
        }
        current = { done: function () { try { a.pause(); } catch (e) {} done(); } };
        if (btn) btn.classList.add("speaking");
        a.onended = done;
        a.onerror = function () { bad[url] = true; fallback(); };
        a.onloadedmetadata = function () { clearTimeout(guard); guard = setTimeout(done, (a.duration || 20) * 1000 + 4000); };
        guard = setTimeout(fallback, 8000);   /* 読み込みが進まないとき */
        a.src = url;
        try {
          var p = a.play();
          if (p && p.catch) p.catch(function (err) { if (err && err.name === "AbortError") return; fallback(); });
        } catch (e) { fallback(); }
      });
    }
    /* 声の確認ページ（#/voices）用 */
    function info() { load(); return { ok: ok, voices: voices.slice(), pick: pick, candidates: candidates }; }
    return { speak: speak, play: play, stop: stop, supported: ok, info: info };
  })();

  /* ---------------- カード ---------------- */
  /* ひらがな → 英語版の札の記号（A, KA, SHI …）。英語版の札と同じ。濁音などは一般的なローマ字 */
  var CODE = {};
  (function () {
    var en = window.KARUTA_CARDS_EN || {};
    (window.KARUTA_CARDS || []).forEach(function (c) { if (en[c.id]) CODE[c.kana] = en[c.id].code; });
    var extra = { "が": "GA", "ぎ": "GI", "ぐ": "GU", "げ": "GE", "ご": "GO", "ざ": "ZA", "じ": "JI", "ず": "ZU", "ぜ": "ZE", "ぞ": "ZO",
      "だ": "DA", "ぢ": "JI", "づ": "ZU", "で": "DE", "ど": "DO", "ば": "BA", "び": "BI", "ぶ": "BU", "べ": "BE", "ぼ": "BO",
      "ぱ": "PA", "ぴ": "PI", "ぷ": "PU", "ぺ": "PE", "ぽ": "PO" };
    for (var k in extra) if (!CODE[k]) CODE[k] = extra[k];
  })();
  function code(kana) { return CODE[kana] || kana || ""; }
  /* 札に表示する記号：日本語＝ひらがな、英語＝英字の記号 */
  function mark(kana) { return INTL ? code(kana) : kana; }
  /* かっこ：日本語は（ ）、英語は ( ) */
  /* 英語の順位：1st, 2nd, 3rd … */
  function ordinal(n) { var v = n % 100; return n + (v >= 11 && v <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); }
  function paren(x) { return EN ? " (" + x + ")" : "（" + x + "）"; }
  /* 中国語の順位：第 2 名 */
  function rankText(n) { return EN ? ordinal(n) : ZH ? "第 " + n + " 名" : n + ruby(T("位《い》")); }

  /* 英語のときは、英語版の札の文（題名・国名・読み句・説明）に差しかえる。札の番号とひらがな（判定に使う）は同じ */
  var BASE = (window.KARUTA_CARDS || []).map(function (c) {
    var e = INTL && L_CARDS[c.id];
    return e ? Object.assign({}, c, { country: e.country, title: e.title, yomi: e.yomi, text: e.text, code: e.code }) : c;
  });
  var FREE_KEY = "karuta-free-v1";
  function freeRaw() { return store(FREE_KEY) || []; }
  function freeCards() {
    return freeRaw().filter(function (f) { return f && f.kana; }).map(function (f) {
      return {
        id: "F" + f.slot, slot: f.slot, kana: f.kana, country: f.country || "", title: f.title || "",
        yomi: f.yomi || "", text: f.text || "", lang: f.lang == null ? "ja-JP" : f.lang, image: f.image || "", type: "free"
      };
    }).sort(function (a, b) { return a.slot - b.slot; });
  }
  function allCards() { return BASE.concat(freeCards()); }
  function findCard(id) { return allCards().filter(function (c) { return c.id === id; })[0]; }
  /* ページの見出し：左にタイトル、右上に遊び方ボタン */
  function pageHead(title, help) {
    return '<div class="page-head"><h1 class="page-title">' + ruby(title) + '</h1><button type="button" class="btn btn-sm help-btn" data-help="' + help + '" aria-label="' + esc(plain(T("遊《あそ》び方《かた》"))) + '" title="' + esc(plain(T("遊《あそ》び方《かた》"))) + '">？</button></div>';
  }
  function cardName(c) { return INTL ? code(c.kana) + " · " + plain(c.title) : "「" + c.kana + "」" + plain(c.title); }
  function kanaTag(c) { return INTL ? '<span class="code-tag">' + esc(code(c.kana)) + "</span> · " : "「" + esc(c.kana) + "」"; }

  var FACE_LABEL = { yomi: T("読み札"), yomiBack: T("読み札（裏）"), tori: T("取り札") };
  /* which: yomi（絵） / yomiBack（読み句） / tori（取り札） / back（取り札の裏） */
  function face(c, which) {
    if (which === "back") return T('<div class="kcard"><img src="img/tori-back.webp" alt="取り札の裏" loading="lazy" decoding="async"></div>');
    var alt = INTL ? FACE_LABEL[which] + paren(code(c.kana) + " · " + plain(c.title)) : c.kana + "の" + FACE_LABEL[which] + "（" + plain(c.title) + "）";
    if (c.type !== "free") {
      /* 画像は面ごとのフォルダに分けてある（GitHub のブラウザ画面から100枚ずつ上げられるように） */
      var dir = which === "yomi" ? "front" : which === "yomiBack" ? "back" : "tori";
      if (INTL) dir = LANG + "/" + dir;   /* 英語版・中国語版の札の画像（img/en/…、img/zh/…） */
      return '<div class="kcard"><img src="img/' + dir + "/" + c.id + '.webp" alt="' + esc(alt) + '" loading="lazy" decoding="async"></div>';
    }
    var lang = c.lang ? ' lang="' + esc(c.lang.slice(0, 2)) + '"' : "";
    var ribbon = T('<span class="free-ribbon">自由札</span>');
    if (which === "yomi") {
      return '<div class="kcard" role="img" aria-label="' + esc(alt) + '"><img src="img/free-yomi.webp" alt="">' +
        (c.image ? '<div class="free-illust"><img src="' + esc(c.image) + '" alt=""></div>' : "") +
        '<div class="free-kana-wrap"><span>' + esc(mark(c.kana)) + "</span></div>" + ribbon + "</div>";
    }
    if (which === "yomiBack") {
      return '<div class="kcard" role="img" aria-label="' + esc(alt) + '"><img src="img/free-yomi-back.webp" alt="">' +
        '<div class="free-kana-wrap"><span>' + esc(mark(c.kana)) + "</span></div>" +
        '<div class="free-vert yomi"' + lang + "><div>" + String(c.yomi).split("/").map(ruby).join("<br>") + "</div></div>" + ribbon + "</div>";
    }
    return '<div class="kcard" role="img" aria-label="' + esc(alt) + '"><img src="img/free-tori.webp" alt="">' +
      '<div class="free-kana-wrap tori"><span>' + esc(mark(c.kana)) + "</span></div>" +
      '<div class="free-vert tori"' + lang + ">" + ruby(c.text) + "</div>" +
      '<div class="free-country"' + lang + ">" + ruby(c.country) + "</div>" + ribbon + "</div>";
  }
  /* 自由札：文字が枠からはみ出すときだけ、少しずつ小さくする */
  function fitFree(root) {
    $$(".free-vert", root || document).forEach(function (el) {
      if (!el.offsetWidth) return;
      el.style.fontSize = "";
      var base = parseFloat(getComputedStyle(el).fontSize), size = base, min = base * 0.55;
      while ((el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) && size > min) {
        size *= 0.92; el.style.fontSize = size + "px";
      }
    });
  }
  var fitTimer;
  /* 短い文は、どの言語でもできるだけ1行に収める
     ・.one-line をつけた文（最小で元の 62%）と、自動で見つける短い文（段落・見出し・説明・ヒントなど。最小で元の 70%）
     ・短い＝ふりがなを除いて、日本語・中国語は40字まで、英語は70字まで
     ・1行に入らないときだけ文字を少し小さくする（11px より小さくはしない）。それでも入らないときは今までどおり折り返す
     ・読み句・説明文・取り札の場・状態の帯などは対象外 */
  /* 箇条書き（li）は、1つだけ小さくなると並びが不ぞろいになるので対象にしない */
  var FIT_AUTO = "main p, main h1, main h2, main h3, main h4, main figcaption, main .hint, " +
    ".modal-box p, .modal-box h2, .modal-box h3, .modal-box figcaption, .modal-box .hint";
  var FIT_SKIP = ".yomi-text, .long-text, .know-t, #field, .gstat, .peek, .kcard, .status-line, .go-flash, textarea, input, [contenteditable], .no-fit, .discuss-q p, .mp-talk, .hl";   // 遊び方の説明は文字を縮めない
  function plainLen(el) {
    var n = 0, w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), t;
    while ((t = w.nextNode())) { if (!t.parentNode.closest("rt, rp")) n += t.nodeValue.replace(/\s+/g, " ").length; }
    return n;
  }
  /* 何行で表示されているか（ふりがなは数えない）。幅を変えずに測るので、まわりの配置が広がらない */
  function lineCount(el) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), t, rg = document.createRange(), bottoms = [], fs = parseFloat(getComputedStyle(el).fontSize) || 16;
    while ((t = w.nextNode())) {
      if (!t.nodeValue.trim() || t.parentNode.closest("rt, rp")) continue;
      rg.selectNodeContents(t);
      var rs = rg.getClientRects();
      for (var i = 0; i < rs.length; i++) {
        if (rs[i].width < 1) continue;
        var bt = rs[i].bottom, seen = false;
        for (var j = 0; j < bottoms.length; j++) if (Math.abs(bottoms[j] - bt) < fs * 0.6) { seen = true; break; }
        if (!seen) bottoms.push(bt);
      }
    }
    return bottoms.length;
  }
  function fitOne(el, minRatio) {
    var sig = el.innerHTML + "|" + (el.parentNode ? el.parentNode.clientWidth : 0);   /* 改行の調整（glue）で中身が変わったときも測りなおす */
    if (el.__fitSig === sig) return;
    el.style.fontSize = ""; el.style.whiteSpace = "";
    if (!el.clientWidth) return;
    if (lineCount(el) > 1) {
      var base = parseFloat(getComputedStyle(el).fontSize) || 16, min = Math.max(11, base * minRatio), fs = base;
      while (lineCount(el) > 1 && fs > min) { fs = Math.max(min, fs - 0.5); el.style.fontSize = fs + "px"; }
      if (lineCount(el) > 1) el.style.fontSize = "";   /* 小さくしても入らない：元の大きさで折り返す */
    }
    el.__fitSig = el.innerHTML + "|" + (el.parentNode ? el.parentNode.clientWidth : 0);
  }
  function fitLines() {
    $$(".one-line").forEach(function (el) { fitOne(el, parseFloat(el.getAttribute("data-fit-min")) || 0.62); });
    $$(FIT_AUTO).forEach(function (el) {
      if (el.classList.contains("one-line") || el.closest(FIT_SKIP)) return;
      if (el.querySelector("p, div, ul, ol, table, h1, h2, h3, h4, br, img, svg:not(.ic svg), button, input, select")) return;
      var d = getComputedStyle(el).display; if (d !== "block" && d !== "list-item") return;
      var txt = el.textContent || "", cjk = /[\u3040-\u30ff\u3400-\u9fff]/.test(txt);
      if (plainLen(el) > (cjk ? 40 : 70)) return;
      fitOne(el, 0.7);
    });
  }
  var lineTimer = null, lineForce = false;
  function fitLinesSoon(force) {
    if (force === true) lineForce = true;
    clearTimeout(lineTimer);
    lineTimer = setTimeout(function () {
      if (lineForce) { lineForce = false; $$(".one-line, " + FIT_AUTO).forEach(function (el) { el.__fitSig = null; }); }
      fitLines();
    }, 60);
  }
  /* 画面の大きさが変わったとき・文字（フォント）が読み込まれたときは、全部測りなおす */
  window.addEventListener("resize", function () { fitLinesSoon(true); });
  window.addEventListener("orientationchange", function () { fitLinesSoon(true); });
  if (document.fonts) {
    if (document.fonts.ready) document.fonts.ready.then(function () { fitLinesSoon(true); });
    if (document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { fitLinesSoon(true); });
  }
  /* ゲーム中に何度も書きかわる所（状態の帯・残り時間など）の変化では計算しなおさない */
  new MutationObserver(function (recs) {
    for (var i = 0; i < recs.length; i++) {
      var t = recs[i].target; if (t.nodeType !== 1) t = t.parentNode;
      if (t && t.closest && !t.closest("#gstat, .peek-stat, #status, #tb, .timebar, #mpTalkT, .wheel")) { fitLinesSoon(); return; }
    }
  }).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(function () { clearTimeout(fitTimer); fitTimer = setTimeout(fitFree, 60); })
    .observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", function () { clearTimeout(fitTimer); fitTimer = setTimeout(fitFree, 120); });

  function speakBtn(label, attrs) {
    return '<button type="button" class="icon-btn speak-btn" aria-label="' + esc(label) + '" ' + (attrs || "") + ">" + ICON.speaker + "</button>";
  }
  function speakCard(c, part, btn, onProgress) {
    var src = part === "text" ? c.text : c.yomi;
    /* 英語：読み句のあとに札の記号を読む（英語版の札の遊び方どおり） */
    var say = speechText(src);
    /* 英語：読み句のあとに札の記号を 1 文字ずつ読む（SHI を「シャイ」のように英単語として読まないように） */
    if (EN && part !== "text" && c.kana) say += " … Code " + code(c.kana).split("").join(" ") + ".";
    /* 中国語：短韵句のあとに角标を読む。英字は 1 文字ずつ読ませる（KA → K A） */
    if (ZH && part !== "text" && c.kana) say += "……角标，" + code(c.kana).split("").join(" ") + "。";
    var lang = c.type === "free" ? c.lang : EN ? "en-US" : ZH ? "zh-CN" : "ja-JP";
    function device() { return TTS.speak(say, { btn: btn, lang: lang, onProgress: onProgress }); }
    /* 英語・中国語の札（自由札以外）は、録音した音声ファイルを使う */
    /* 録音ファイルをアップロードしたあと（AUDIO_READY = true）だけ使う。
       ないときに「ファイルを探す → なければ端末の声」とすると、タップから時間がたってしまい、
       iPhone・iPad・Mac の Safari が読み上げを止めてしまう（音が出ない）ため、すぐ端末の声で読む */
    if (AUDIO_READY && INTL && c.type !== "free" && /^\d\d$/.test(c.id)) {
      return TTS.play("audio/" + LANG + "/" + c.id + "-" + (part === "text" ? "text" : "yomi") + ".m4a?v=" + AUDIO_V, { btn: btn, fallback: device });
    }
    return device();
  }
  var AUDIO_V = "1";

  /* ---------------- 読み上げの進み具合と「取って！」の合図（ロボット対戦・みんなで対戦） ----------------
     読んでいる間：時間の帯が陶紅でのびる → 終わりが近づくと「もうすぐ読み終わるよ！」
     読み終わったら：大きく「取って！」を出し、下の文字も目立たせる */
  function readMs(c) {   /* だいたいの読み上げ時間（端末の声の速さ 0.9 倍で） */
    var t = plain(c.yomi).replace(/[\s、。，,.!！?？…/]/g, "");
    var per = c.type === "free" ? (/[a-z]/i.test(t) ? 75 : /[\u4e00-\u9fff]/.test(t) && !/[\u3040-\u30ff]/.test(t) ? 230 : 150) : EN ? 75 : ZH ? 230 : 150;
    return 900 + t.length * per + (INTL ? 1800 : 0);   /* 英語・中国語は最後に記号（角标）も読む */
  }
  /* 取れるようになった合図の音（短い2音）。音は最初のタップのあとだけ鳴らせる（ブラウザの決まり） */
  var Chime = (function () {
    var ctx = null;
    function ensure() {
      try {
        if (!ctx) { var A = window.AudioContext || window.webkitAudioContext; if (!A) return; ctx = new A(); }
        if (ctx.state === "suspended") ctx.resume();
      } catch (e) {}
    }
    ["pointerdown", "touchend", "keydown"].forEach(function (ev) { document.addEventListener(ev, ensure, { capture: true, passive: true }); });
    function play() {
      try {
        if (!ctx || ctx.state !== "running") return;
        var t = ctx.currentTime;
        [[784, 0], [1175, 0.13]].forEach(function (n) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = "sine"; o.frequency.value = n[0];
          g.gain.setValueAtTime(0.0001, t + n[1]);
          g.gain.exponentialRampToValueAtTime(0.22, t + n[1] + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 0.32);
          o.connect(g); g.connect(ctx.destination);
          o.start(t + n[1]); o.stop(t + n[1] + 0.36);
        });
      } catch (e) {}
    }
    return { play: play };
  })();
  /* 読み上げなしのとき：読み句を、読み上げと同じ速さで1文字ずつ表示する。全部出た時刻＝「読み終わり」
     （ふりがなのついた語は語ごと。runReveal(el, 全体の時間, もう過ぎた時間) → 止める関数を返す） */
  function runReveal(el, ms, ago) {
    if (!el) return function () {};
    var units = [];
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          Array.from(n.nodeValue).forEach(function (ch) {
            if (/\s/.test(ch)) { frag.appendChild(document.createTextNode(ch)); return; }
            var sp = document.createElement("span"); sp.className = "rv"; sp.textContent = ch; frag.appendChild(sp); units.push(sp);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1) {
          if (n.tagName === "RUBY") { n.classList.add("rv"); units.push(n); } else walk(n);
        }
      });
    })(el);
    var start = Date.now() - (ago || 0), timer = null;
    function step() {
      var k = ms > 0 ? Math.ceil(units.length * Math.min(1, (Date.now() - start) / ms)) : units.length;
      for (var i = 0; i < k; i++) units[i].classList.add("on");
      if (k >= units.length) { clearInterval(timer); timer = null; }
    }
    step(); if (units.length) timer = setInterval(step, 50);
    return function stop() { clearInterval(timer); units.forEach(function (u) { u.classList.add("on"); }); };
  }
  var Cue = (function () {
    var timers = [];
    function clear() { timers.forEach(clearTimeout); timers = []; }
    function setStatus(html, cls) { var st = $("#status"); if (st) { st.className = "status-line " + (cls || ""); st.innerHTML = html; } }
    /* 読み始め：帯をのばし、終わりの少し前に「もうすぐ」 */
    function reading(ms, startedAgo, textOnly) {   /* textOnly：読み上げなし（読み句を1文字ずつ表示） */
      clear();
      var tb = $("#tb"); startedAgo = startedAgo || 0;
      var left = Math.max(300, ms - startedAgo);
      if (tb) {
        tb.parentNode.classList.add("is-reading");
        tb.style.transition = "none"; tb.style.transform = "scaleX(" + Math.min(0.95, startedAgo / ms).toFixed(3) + ")";
        void tb.offsetWidth;
        tb.style.transition = "transform " + left + "ms linear"; tb.style.transform = "scaleX(0.95)";
      }
      setStatus(textOnly ? ruby(T("読《よ》み句《く》を表示《ひょうじ》しています。お待《ま》ちください。")) : ruby(T("読《よ》み上《あ》げが終《お》わるまでお待《ま》ちください。")), "reading");
      timers.push(setTimeout(function () { setStatus(ruby(T("もうすぐ読《よ》み終《お》わるよ！")), "soon"); }, Math.max(0, left - Math.min(1800, ms * 0.3))));
    }
    /* 読み終わり：画面をおおう表示はやめ、上の「合図の行」（左に大きな文・右に残り秒数）を、文字がはずむ動きで目立たせる */
    function go(again) {   /* again：再挑戦のはじまり */
      clear();
      var tb = $("#tb"); if (tb) tb.parentNode.classList.remove("is-reading");
      setStatus(again ? ruby(T("再《さい》チャレンジ！")) : ruby(T("札《ふだ》を取《と》ってください！")), "go");
      Chime.play();
      var cue = $("#cue");
      if (cue) { cue.classList.remove("is-go"); void cue.offsetWidth; cue.classList.add("is-go"); }
    }
    /* 実際の読み上げ位置がわかる端末：帯と「もうすぐ」を、その位置に合わせる */
    function progress(frac) {
      var tb = $("#tb");
      if (timers.length) clear();   /* 時間の見込みでの表示はやめる */
      if (tb && tb.parentNode.classList.contains("is-reading")) { tb.style.transition = "transform .25s linear"; tb.style.transform = "scaleX(" + Math.min(0.97, frac).toFixed(3) + ")"; }
      var st = $("#status");
      if (frac >= 0.6 && st && !st.classList.contains("soon") && !st.classList.contains("go")) setStatus(ruby(T("もうすぐ読《よ》み終《お》わるよ！")), "soon");
    }
    function stop() { clear(); var tb = $("#tb"); if (tb) tb.parentNode.classList.remove("is-reading"); }
    return { reading: reading, progress: progress, go: go, stop: stop };
  })();

  /* ===================================================================
     取り札の場（ロボット対戦・みんなで対戦で共通）
     ・札の絵を押す → 大きく見るだけ（取らない）
     ・札の下の「札を取る」ボタンを押したときだけ取る（押して指をはなしたとき＝click で送る）
     ・札の表示サイズ（小・標準・大）はこの端末だけの設定（localStorage）
     ・上に固定した「いまの状態」の帯（段階・残り時間・取れるかどうか・得点）
     =================================================================== */
  var CSIZES = ["s", "m", "l"];
  function cardSize() { var v = store("karuta-cardsize"); return CSIZES.indexOf(v) !== -1 ? v : "m"; }
  function applyCardSize(v) {
    var h = document.documentElement;
    CSIZES.forEach(function (x) { h.classList.remove("fs-" + x); });
    h.classList.add("fs-" + v);
  }
  applyCardSize(cardSize());
  function sizeHTML() {
    var cur = cardSize();
    return '<div class="fsize" role="radiogroup" aria-label="' + esc(T("札の表示サイズ")) + '"><span class="fsize-lbl" aria-hidden="true">' + ruby(T("札《ふだ》の表示《ひょうじ》サイズ")) + "</span>" +
      [["s", T("小《しょう》")], ["m", T("標準《ひょうじゅん》")], ["l", T("大《だい》")]].map(function (o) {
        return '<button type="button" role="radio" data-size="' + o[0] + '" aria-checked="' + (o[0] === cur) + '">' + ruby(o[1]) + "</button>";
      }).join("") + "</div>";
  }
  /* どの画面のサイズ切りかえも同じ設定。押してもゲームは止めず、札の並び順も変えない（CSS の列の数だけ変わる） */
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".fsize button[data-size]"); if (!b) return;
    var v = b.getAttribute("data-size");
    store("karuta-cardsize", v); applyCardSize(v);
    $$(".fsize button[data-size]").forEach(function (x) { x.setAttribute("aria-checked", String(x.getAttribute("data-size") === v)); });
  });
  var ZOOM_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15 15l5 5M10.5 8v5M8 10.5h5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  function slotHTML(c) {
    return '<div class="fslot">' +
      '<button type="button" class="fcard" data-id="' + esc(c.id) + '" aria-haspopup="dialog" aria-label="' + esc(T("大きく見る：") + (INTL ? code(c.kana) : mark(c.kana)) + T("の取り札")) + '">' + face(c, "tori") +
      '<span class="mark"></span><span class="zoom-ic">' + ZOOM_IC + "</span></button>" +
      '<button type="button" class="take-btn" data-take="' + esc(c.id) + '">' + ruby(T("札《ふだ》を取《と》る")) + "</button></div>";
  }
  /* 場の札をクリックしたときの振り分け（take：札を取る／peek：大きく見る） */
  function bindField(field, take, peek) {
    field.addEventListener("click", function (e) {
      var t = e.target.closest(".take-btn");
      if (t) { if (!t.disabled && !t.closest(".fslot").querySelector(".fcard.gone")) take(t.getAttribute("data-take"), t); return; }
      var b = e.target.closest(".fcard");
      if (b && !b.classList.contains("gone")) peek(b.getAttribute("data-id"));
    });
  }
  function fieldIds(field) { return $$(".fcard:not(.gone)", field).map(function (b) { return b.getAttribute("data-id"); }); }

  /* いまの状態の帯：info = { prog, stage, left（秒）, can（true/false/null）, why, score（HTML） } */
  var STAGE_LABEL = {
    read: "読《よ》み上《あ》げ中《ちゅう》", grab: "取《と》る時間《じかん》", think: "考《かんが》える時間《じかん》", retry: "再《さい》チャレンジ",
    over: "答《こた》え", discuss: "話《はな》し合《あ》い", wait: "準備中《じゅんびちゅう》"
  };
  function gstatHTML(info) {
    if (!info) return "";
    var left = info.left == null ? "" : info.stage === "discuss" ? mmss(info.left) : info.left + T("秒");
    var can = info.can == null ? "" : '<span class="gs-can ' + (info.can ? "ok" : "no") + '">' + (info.can ? "✓ " + ruby(T("取《と》れる")) :
      "✕ " + ruby(info.why === "early" ? T("フライング") : info.why === "miss" ? T("お手《て》つき") : T("取《と》れない"))) + "</span>";
    return '<span class="gs-prog">' + esc(info.prog || "") + "</span>" +
      '<span class="gs-stage st-' + info.stage + '">' + ruby(T(STAGE_LABEL[info.stage] || "")) + (left ? ' <b class="gs-left">' + left + "</b>" : "") + "</span>" +
      can + '<span class="gs-score">' + (info.score || "") + "</span>";
  }
  /* 合図の行の右側：残りの秒数（取る時間・考える時間・再チャレンジのときだけ） */
  var CUE_TIME = '<div class="cue-time" id="cueTime" aria-hidden="true" hidden><b></b><small>' + ruby(T("秒")) + "</small></div>";
  function cueSync(info) {
    var cue = $("#cue"), ct = $("#cueTime"); if (!cue || !ct || !info) return;
    cue.setAttribute("data-stage", info.stage);
    var show = info.left != null && info.stage !== "discuss";
    ct.hidden = !show;
    if (show) { var b = ct.firstChild; if (b.textContent !== String(info.left)) b.textContent = info.left; ct.classList.toggle("low", info.left <= 5 && info.stage !== "think"); }
  }
  function mmss(sec) { var m = Math.floor(sec / 60), r = sec % 60; return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r; }

  /* 答えのあとに見せる文化の知識 */
  /* 答えと文化の解説（札の場の上。スクロールすると一緒に動くので、下の札にかぶらない）
     ・札の絵と取り札の小さな絵・題名・国名・説明。だれが取ったかはすぐ上の状態の行に出る
     ・右の「閉じる／開く」で説明をたたむ（この端末に覚える） */
  function knowOpen() { return store("karuta-know") !== "closed"; }
  function knowHTML(c, who, extra) {
    var open = knowOpen();
    return '<section class="know' + (open ? "" : " is-closed") + '" aria-label="' + esc(T("答えと解説")) + '">' +
      '<div class="know-top"><button type="button" class="know-cards" aria-label="' + esc(T("くわしく見る")) + '">' +
      face(c, "yomi").replace(' loading="lazy"', "") + face(c, "tori").replace(' loading="lazy"', "") + "</button>" +
      '<p class="know-h">' + kanaTag(c) + ruby(c.title) + (c.country ? ' <span class="know-c">' + ruby(c.country) + "</span>" : "") + "</p>" +
      (extra || "") +
      '<button type="button" class="know-tg" aria-expanded="' + open + '" aria-label="' + esc(open ? T("説明を閉じる") : T("説明を開く")) + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>' +
      '<div class="know-body">' + (c.text ? '<p class="know-t" title="' + esc(T("タップで全文")) + '">' + ruby(c.text) + "</p>" : "") + "</div></section>";
  }
  /* パソコン（幅 760px 以上）：説明の文字の大きさを、札ごとに「だいたい1行半」になるように決める（20〜30px） */
  function knowFit() {
    var t = $(".know-t"); if (!t) return;
    t.style.fontSize = "";
    if (window.innerWidth < 760 || !t.clientWidth) return;
    var probe = document.createElement("span"), f0 = 20;
    probe.style.cssText = "position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;font-size:" + f0 + "px;font-weight:" + getComputedStyle(t).fontWeight + ";font-family:" + getComputedStyle(t).fontFamily;
    probe.innerHTML = t.innerHTML; document.body.appendChild(probe);
    var full = probe.getBoundingClientRect().width; probe.remove();
    if (!full) return;
    var fs = Math.max(20, Math.min(30, f0 * (1.5 * t.clientWidth) / full));
    t.style.fontSize = fs.toFixed(1) + "px";
  }
  window.addEventListener("resize", function () { clearTimeout(knowFit.t); knowFit.t = setTimeout(knowFit, 120); });
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest(".know-t");   /* スマホ：説明は3行まで。押すと全文 */
    if (t) { t.closest(".know").classList.toggle("is-full"); return; }
    var b = e.target.closest && e.target.closest(".know-tg"); if (!b) return;
    var k = b.closest(".know"), open = k.classList.toggle("is-closed") === false;
    store("karuta-know", open ? "open" : "closed");
    b.setAttribute("aria-expanded", String(open));
    b.setAttribute("aria-label", open ? T("説明を閉じる") : T("説明を開く"));
  });

  /* ---------- 札を大きく見る窓 ----------
     ctx = { ids()：見られる札（場の順）, card(id), info()：状態の帯, can(id)：いま取れるか, take(id), key()：いまの札の番号 }
     開いてもゲーム・読み上げ・残り時間は止めない。札が終わったら（だれかが取ったら）ゲームの側から close() する */
  var Peek = (function () {
    var el = null, ctx = null, cur = null, key = null, tick = null, back = null, tx = null;
    function isOpen() { return !!el; }
    function open(id, c) {
      close(true);
      ctx = c; cur = id; key = ctx.key(); back = document.activeElement;
      el = document.createElement("div");
      el.className = "peek"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "peekTitle");
      el.innerHTML = '<div class="peek-box">' +
        '<div class="peek-top"><div class="gstat peek-stat" id="peekStat"></div>' +
        '<button type="button" class="icon-btn peek-x" id="peekX" aria-label="' + esc(T("閉じる")) + '">×</button></div>' +
        '<div class="peek-stage" id="peekStage">' +
        '<button type="button" class="peek-nav prev" id="peekPrev" aria-label="' + esc(T("前の札")) + '">‹</button>' +
        '<div class="peek-card" id="peekCard"></div>' +
        '<button type="button" class="peek-nav next" id="peekNext" aria-label="' + esc(T("次の札")) + '">›</button></div>' +
        '<p class="peek-cap" id="peekTitle"></p>' +
        '<div class="peek-foot"><button type="button" class="btn btn-primary btn-lg peek-take" id="peekTake">' + ruby(T("この札《ふだ》を取《と》る")) + "</button></div>" +
        "</div>";
      document.body.appendChild(el);
      el.addEventListener("click", function (e) { if (e.target === el) close(); });
      $("#peekX").onclick = function () { close(); };
      $("#peekPrev").onclick = function () { nav(-1); };
      $("#peekNext").onclick = function () { nav(1); };
      $("#peekTake").onclick = function () {
        /* 開いたときと同じ札の番のときだけ。終わった番の古い窓からは送らない */
        if (!ctx || ctx.key() !== key || !ctx.can(cur)) { refresh(); return; }
        var id = cur, c = ctx; close(); c.take(id);
      };
      var st = $("#peekStage");
      /* 左右にスワイプで前後の札（取らない）。縦のスクロールはそのまま */
      st.addEventListener("touchstart", function (e) { if (e.touches.length === 1) tx = { x: e.touches[0].clientX, y: e.touches[0].clientY }; else tx = null; }, { passive: true });
      st.addEventListener("touchend", function (e) {
        if (!tx || !e.changedTouches.length) return;
        var dx = e.changedTouches[0].clientX - tx.x, dy = e.changedTouches[0].clientY - tx.y; tx = null;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) nav(dx < 0 ? 1 : -1);
      });
      document.addEventListener("keydown", onKey, true);
      draw(); refresh();
      tick = setInterval(refresh, 250);
      $("#peekX").focus({ preventScroll: true });
    }
    function onKey(e) {
      if (!el) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); nav(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); nav(1); }
      else if (e.key === "Tab") {
        var f = $$("button:not([disabled])", el);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
        else if (!el.contains(document.activeElement)) { e.preventDefault(); f[0].focus(); }
      }
    }
    function nav(d) {
      var ids = ctx.ids(); if (!ids.length) return;
      var i = ids.indexOf(cur); if (i === -1) i = 0; else i = (i + d + ids.length) % ids.length;
      cur = ids[i]; draw(); refresh();
    }
    function draw() {
      var c = ctx.card(cur), ids = ctx.ids(), i = ids.indexOf(cur);
      $("#peekCard").innerHTML = face(c, "tori");
      /* 取る前に見てよいもの（札の記号・題名）だけ。国名・正解・説明は出さない */
      $("#peekTitle").innerHTML = kanaTag(c) + ruby(c.title) + (i !== -1 ? ' <span class="peek-n">' + (i + 1) + " / " + ids.length + "</span>" : "");
    }
    function refresh() {
      if (!el || !ctx) return;
      $("#peekStat").innerHTML = gstatHTML(ctx.info());
      var ok = ctx.key() === key && ctx.can(cur);
      $("#peekTake").disabled = !ok;
      if (ctx.key() !== key) close();   // 次の札になった：古い窓は閉じる
    }
    function close(silent) {
      clearInterval(tick); tick = null;
      document.removeEventListener("keydown", onKey, true);
      if (el) { el.remove(); el = null; if (!silent && back && back.focus && document.contains(back)) back.focus({ preventScroll: true }); }
      ctx = null;
    }
    return { open: open, close: close, isOpen: isOpen };
  })();

  /* ---------------- 回転式の数字選び（iPhone のホイールのような選び方） ----------------
     上下にスワイプ（スマホ・iPad）／マウスのホイール（パソコン）／↑↓キーで選ぶ。
     まん中の帯に入っている数字が選ばれた値 */
  function wheelHTML(id, values, cur, unit, disabled, labelId) {
    return '<div class="wheel' + (disabled ? " is-disabled" : "") + '" id="' + id + '" data-value="' + cur + '" role="spinbutton" tabindex="' + (disabled ? "-1" : "0") + '"' +
      ' aria-valuemin="' + values[0] + '" aria-valuemax="' + values[values.length - 1] + '" aria-valuenow="' + cur + '" aria-labelledby="' + labelId + '"' + (disabled ? ' aria-disabled="true"' : "") + ">" +
      '<div class="wheel-win"><div class="wheel-list">' + values.map(function (v) { return '<div class="wheel-item" data-v="' + v + '">' + v + "</div>"; }).join("") + "</div></div>" +
      '<span class="wheel-unit" aria-hidden="true">' + unit + "</span></div>";
  }
  function wheelBind(el, onChange) {
    var list = el.querySelector(".wheel-list"), items = $$(".wheel-item", list);
    var values = items.map(function (x) { return +x.getAttribute("data-v"); });
    var cur = +el.getAttribute("data-value"), H = items[0].offsetHeight || 44, settleT = null;
    function idx(v) { var i = values.indexOf(v); return i < 0 ? 0 : i; }
    function look() {   /* 回転しているように見せる（まん中から離れるほど傾けて薄く） */
      var top = list.scrollTop;
      items.forEach(function (it, i) {
        var d = (i * H - top) / H, a = Math.max(-1.6, Math.min(1.6, d));
        it.style.transform = "rotateX(" + (-a * 24).toFixed(1) + "deg) scale(" + (1 - Math.abs(a) * 0.12).toFixed(3) + ")";
        it.style.opacity = Math.max(0.18, 1 - Math.abs(a) * 0.45).toFixed(2);
        it.classList.toggle("on", Math.abs(d) < 0.5);
      });
    }
    function go(i, smooth) {
      i = Math.max(0, Math.min(values.length - 1, i));
      if (smooth && list.scrollTo) list.scrollTo({ top: i * H, behavior: "smooth" }); else list.scrollTop = i * H;
      look();
    }
    function settle() {
      var i = Math.max(0, Math.min(values.length - 1, Math.round(list.scrollTop / H)));
      if (Math.abs(list.scrollTop - i * H) > 1) go(i, true);
      var v = values[i];
      if (v !== cur) {
        cur = v; el.setAttribute("data-value", v); el.setAttribute("aria-valuenow", v);
        if (onChange) onChange(v);
      }
    }
    go(idx(cur), false);
    if (!onChange) return;   /* 見るだけ（ホスト以外） */
    list.addEventListener("scroll", function () { look(); clearTimeout(settleT); settleT = setTimeout(settle, 140); }, { passive: true });
    items.forEach(function (it, i) { it.addEventListener("click", function () { go(i, true); clearTimeout(settleT); settleT = setTimeout(settle, 350); }); });
    el.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
      if (!d) return;
      e.preventDefault(); go(idx(cur) + d, false); settle();
    });
  }

  /* ---------------- モーダル ---------------- */
  var modal = $("#modal"), modalBody = $("#modalBody"), lastFocus = null, onModalClose = null;
  function openModal(html, opts) {
    opts = opts || {};
    lastFocus = document.activeElement;
    modalBody.innerHTML = html;
    /* 窓の中の札の絵はすぐ読み込む（iPhone の Safari は、スクロールする箱の中の loading=lazy の絵を途中までしか描かないことがある） */
    $$("img[loading=lazy]", modalBody).forEach(function (im) { im.loading = "eager"; });
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    onModalClose = opts.onClose || null;
    var box = $(".modal-box", modal); box.scrollTop = 0;
    box.classList.toggle("is-letter", !!opts.letter);   /* 説明は牛皮紙の手紙の見た目 */
    setTimeout(function () { $(".modal-close", modal).focus(); }, 30);
  }
  function closeModal() {
    if (modal.hidden) return;
    TTS.stop();
    modal.hidden = true; modalBody.innerHTML = "";
    if (!document.body.classList.contains("nav-open")) document.body.style.overflow = "";
    if (onModalClose) { var f = onModalClose; onModalClose = null; f(); }
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  modal.addEventListener("click", function (e) { if (e.target.closest("[data-close]")) closeModal(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { if (!modal.hidden) closeModal(); else closeNav(); }
    if (e.key === "Tab" && !modal.hidden) { /* モーダル内にフォーカスを閉じ込める */
      var f = $$("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])", modal).filter(function (el) { return el.offsetParent !== null; });
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });

  function showDetail(c) {
    var html = '<div class="detail">' +
      '<div class="detail-cards">' +
      "<figure>" + face(c, "yomi") + T("<figcaption>読み札（絵）</figcaption></figure>") +
      "<figure>" + face(c, "yomiBack") + T("<figcaption>読み札（読み句）</figcaption></figure>") +
      "<figure>" + face(c, "tori") + T("<figcaption>取り札</figcaption></figure>") +
      "</div><div>" +
      '<h2 id="modalTitle" class="one-line">' + kanaTag(c) + ruby(c.title) +
      (c.country ? '<span class="title-country">' + ruby(c.country) + "</span>" : "") + "</h2>" +
      (c.type === "special" ? T('<p class="notice">特別札：取り合いをせず、みんなで話し合う札です。</p>') : "") +
      (c.type === "free" ? T('<p class="notice">自由札：書いた人の言葉のまま表示します。</p>') : "") +
      T('<div class="text-block"><div class="label"><span>読み札</span>') + speakBtn(T("読み札を読み上げる"), 'data-speak="yomi"') + "</div>" +
      '<div class="yomi-text">' + lines(c.yomi) + "</div></div>" +
      T('<div class="text-block tori" style="margin-top:12px"><div class="label"><span>取り札（説明）</span>') + speakBtn(T("説明文を読み上げる"), 'data-speak="text"') + "</div>" +
      '<p class="long-text">' + ruby(c.text) + "</p></div>" +
      "</div></div>";
    openModal(html, { letter: true });
    $$("[data-speak]", modalBody).forEach(function (b) {
      b.addEventListener("click", function () { speakCard(c, b.getAttribute("data-speak"), b); });
    });
  }

  /* ページ内の確認ダイアログ（ブラウザの confirm は使わない） */
  function ask(msg, okLabel) {
    return new Promise(function (resolve) {
      var answered = false;
      openModal('<div style="padding:8px 4px"><p id="modalTitle" style="font-size:1.1rem;font-weight:700;margin:8px 0 18px">' + esc(msg) + '</p>' +
        '<div class="btn-row"><button type="button" class="btn btn-primary" id="askOk">' + esc(okLabel || T("はい")) + '</button>' +
        T('<button type="button" class="btn" id="askNo">いいえ</button></div></div>'), { onClose: function () { if (!answered) resolve(false); } });
      $("#askOk").onclick = function () { answered = true; closeModal(); resolve(true); };
      $("#askNo").onclick = function () { closeModal(); };
      setTimeout(function () { $("#askNo") && $("#askNo").focus(); }, 40);
    });
  }


  /* ---------------- 遊び方の自動ふりがな（日本語のときだけ） ----------------
     遊び方の文章は英語・中国語の翻訳のキーにもなっているので、文章そのものは変えず、
     表示するときに辞書でふりがなを付ける。すでにふりがながある所・キー表示・「漢字《かんじ》」の書き方の例には付けない */
  var FURI = {
    "全員同時": "ぜんいんどうじ", "全部表示": "ぜんぶひょうじ", "制限時間": "せいげんじかん", "不正解": "ふせいかい", "共通点": "きょうつうてん",
    "札一覧": "ふだいちらん", "枚獲得": "まいかくとく", "正解者": "せいかいしゃ", "特別札": "とくべつふだ", "秒以内": "びょういない",
    "終了後": "しゅうりょうご", "自由札": "じゆうふだ", "虫眼鏡": "むしめがね", "通常札": "つうじょうふだ", "一度": "いちど", "一覧": "いちらん",
    "世界": "せかい", "保存": "ほぞん", "先生": "せんせい", "全員": "ぜんいん", "全部": "ぜんぶ", "写真": "しゃしん", "勝敗": "しょうはい",
    "半分": "はんぶん", "参加": "さんか", "口頭": "こうとう", "名前": "なまえ", "回答": "かいとう", "国名": "こくめい", "地域": "ちいき",
    "基本": "きほん", "場合": "ばあい", "場所": "ばしょ", "大切": "たいせつ", "対戦": "たいせん", "招待": "しょうたい", "拡大": "かくだい",
    "授業": "じゅぎょう", "接続": "せつぞく", "操作": "そうさ", "教室": "きょうしつ", "文化": "ぶんか", "文字": "もじ", "時点": "じてん",
    "時間": "じかん", "最大": "さいだい", "最後": "さいご", "枚数": "まいすう", "正解": "せいかい", "減点": "げんてん", "漢字": "かんじ",
    "獲得": "かくとく", "画面": "がめん", "確認": "かくにん", "秒間": "びょうかん", "端末": "たんまつ", "終了": "しゅうりょう", "習慣": "しゅうかん",
    "背景": "はいけい", "自分": "じぶん", "自動": "じどう", "表向": "おもてむ", "表示": "ひょうじ", "解説": "かいせつ", "説明": "せつめい",
    "途中": "とちゅう", "間違": "まちが", "関係": "かんけい", "音量": "おんりょう",
    "上": "あ", "並": "なら", "中": "ちゅう", "付": "つ", "作": "つく", "使": "つか", "先": "さき", "再": "さい", "分": "わ", "切": "き",
    "別": "べつ", "前": "まえ", "勝": "か", "友": "とも", "取": "と", "句": "く", "各": "かく", "合": "あ", "同": "おな", "回": "かい",
    "国": "くに", "多": "おお", "大": "おお", "学": "まな", "引": "ひ", "当": "あ", "待": "ま", "後": "あと", "思": "おも", "手": "て",
    "押": "お", "数": "かず", "方": "かた", "早": "はや", "時": "とき", "暗": "くら", "暮": "く", "書": "か", "最": "もっと", "札": "ふだ",
    "枚": "まい", "楽": "たの", "次": "つぎ", "正": "ただ", "気": "き", "決": "き", "点": "てん", "直": "なお", "知": "し", "短": "みじか",
    "確": "たし", "秒": "びょう", "空": "あ", "競": "きそ", "答": "こた", "紙": "かみ", "組": "くみ", "絵": "え", "続": "つづ", "考": "かんが",
    "聞": "き", "表": "おもて", "裏": "うら", "見": "み", "話": "はな", "読": "よ", "誰": "だれ", "赤": "あか", "込": "こ", "送": "おく",
    "速": "はや", "進": "すす", "遊": "あそ", "違": "ちが", "選": "えら", "重": "かさ", "開": "ひら", "集": "あつ", "青": "あお", "音": "おと",
    "人": "ひと", "出": "で", "入": "い", "終": "お", "注意": "ちゅうい", "減": "へ"
  };
  var FURI_RE = new RegExp(Object.keys(FURI).sort(function (a, b) { return b.length - a.length; }).join("|"), "g");
  function furiYomi(w, before, after) {
    if (w === "人" && /[0-9０-９〜~]$/.test(before)) return "にん";
    if (w === "出" && after.charAt(0) === "す") return "だ";
    if (w === "入" && after.charAt(0) === "っ") return "はい";
    return FURI[w];
  }
  function furi(root) {
    if (LANG !== "ja" || !root) return root;
    var walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), list = [], n;
    while ((n = walk.nextNode())) list.push(n);
    list.forEach(function (t) {
      var el = t.parentNode;
      if (!el || el.closest("ruby, rt, kbd, script, style, video")) return;
      var b = el.closest("b"); if (b && /《/.test(b.textContent)) return;   /* 「漢字《かんじ》」の書き方の例 */
      var s = t.nodeValue; if (!/[\u4e00-\u9fff]/.test(s)) return;
      var frag = document.createDocumentFragment(), last = 0;
      s.replace(FURI_RE, function (w, i) {
        var y = furiYomi(w, s.slice(0, i), s.slice(i + w.length));
        if (!y) return w;
        if (i > last) frag.appendChild(document.createTextNode(s.slice(last, i)));
        var r = document.createElement("ruby"); r.appendChild(document.createTextNode(w));
        var rt = document.createElement("rt"); rt.textContent = y; r.appendChild(rt);
        frag.appendChild(r); last = i + w.length; return w;
      });
      if (last === 0) return;
      if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
      el.replaceChild(frag, t);
    });
    return root;
  }

  /* ---------------- 遊び方（説明） ---------------- */
  /* 遊び方の文章を、読みやすい形にならべ直す（文章そのものは変えない）
     ・最初の段落 → 大きめの「ひとことで言うと」
     ・番号つきの手順 → 赤い丸数字の手順
     ・見出し＋説明 → 1つずつの小さなカード
     ・キーボードの表 → キーの形のリスト */
  function helpHTML(key) {
    var box = document.createElement("div");
    box.innerHTML = HELP[key].html;
    furi(box);
    var out = document.createElement("div"); out.className = "hl";
    var leadDone = false;   /* 最初の段落＝紹介（リード）、そのあとの段落＝補足のメモ */
    var cards = document.createElement("div"); cards.className = "hl-cards";
    var card = null;
    Array.prototype.slice.call(box.childNodes).forEach(function (n) {
      var tag = n.nodeName;
      if (tag === "H3") {
        /* 「01｜見出し」の番号は、見出しの上の小さなラベルに分ける */
        var f0 = n.firstChild, mm = f0 && f0.nodeType === 3 && /^(\d{2})｜/.exec(f0.nodeValue);
        if (mm) { f0.nodeValue = f0.nodeValue.slice(mm[0].length); var no = document.createElement("span"); no.className = "hl-no"; no.textContent = mm[1]; n.insertBefore(no, n.firstChild); }
        card = document.createElement("section"); card.className = "hl-card"; card.appendChild(n); cards.appendChild(card); return;
      }
      if (card) {
        if (tag === "TABLE" && !/キーボード|Keyboard|键盘/.test(card.textContent)) {
          /* キーボード以外の表（選択肢の説明など）：同じ大きさのラベル＋その下に説明 */
          var ol2 = document.createElement("ul"); ol2.className = "hl-opts";
          Array.prototype.slice.call(n.querySelectorAll("tr")).forEach(function (tr) {
            var li = document.createElement("li");
            li.innerHTML = '<span class="hl-tag">' + tr.querySelector("th").innerHTML + "</span><span>" + tr.querySelector("td").innerHTML + "</span>";
            ol2.appendChild(li);
          });
          card.appendChild(ol2); card.classList.add("hl-wide"); return;
        }
        if (tag === "TABLE") {
          var ul = document.createElement("ul"); ul.className = "hl-keys";
          Array.prototype.slice.call(n.querySelectorAll("tr")).forEach(function (tr) {
            var li = document.createElement("li");
            li.innerHTML = tr.querySelector("th").innerHTML.split(" / ").map(function (k) { return "<kbd>" + k + "</kbd>"; }).join('<span class="hl-or">/</span>') +
              "<span>" + tr.querySelector("td").innerHTML + "</span>";
            ul.appendChild(li);
          });
          card.appendChild(ul); card.classList.add("hl-wide"); return;
        }
        card.appendChild(n); return;
      }
      if (tag === "P") { n.className = leadDone ? "hl-note" : "hl-lead"; leadDone = true; out.appendChild(n); return; }
      if (tag === "OL" || tag === "UL") leadDone = true;
      if (tag === "OL") { n.className = "hl-steps"; out.appendChild(n); return; }
      if (tag === "UL") { n.className = "hl-list"; out.appendChild(n); return; }
      out.appendChild(n);
    });
    /* カードの数で列を決める（左右対称に）：3枚までは1行、4枚は2×2、5枚以上は3列 */
    var n = cards.querySelectorAll(".hl-card:not(.hl-wide)").length;
    cards.setAttribute("data-cols", n <= 3 ? Math.max(1, n) : n === 4 ? 2 : 3);
    /* カードが2枚以上なら、1枚ずつ前後にめくる「デッキ」にする（01 → 02 …） */
    var list = Array.prototype.slice.call(cards.children).filter(function (c) { return !c.classList.contains("hl-wide"); });
    var wide = Array.prototype.slice.call(cards.children).filter(function (c) { return c.classList.contains("hl-wide"); });   /* 表（キーボードなど）はめくらずに下に置く */
    if (false && list.length >= 2) {   /* 2026-12-19：めくる方式はやめ、全部を一度に見せる（探しやすく） */
      wide.forEach(function (c) { cards.removeChild(c); });
      var deck = document.createElement("div"); deck.className = "hl-deck"; deck.setAttribute("data-i", "0");
      deck.setAttribute("role", "region"); deck.setAttribute("aria-roledescription", EN ? "carousel" : ZH ? "轮播" : "カルーセル");
      var view = document.createElement("div"); view.className = "hl-view";
      cards.className = "hl-cards hl-track"; cards.removeAttribute("data-cols");
      list.forEach(function (c, i) {
        c.classList.add("hl-slide"); c.setAttribute("role", "group");
        c.setAttribute("aria-label", (i + 1) + " / " + list.length);
        if (i) { c.setAttribute("inert", ""); c.setAttribute("aria-hidden", "true"); } else c.classList.add("is-on");
      });
      view.appendChild(cards); deck.appendChild(view);
      var pad2 = function (x) { return (x < 10 ? "0" : "") + x; };
      var chev = function (d) { return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="' + (d < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7") + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
      var nav = document.createElement("div"); nav.className = "hl-nav";
      nav.innerHTML = '<button type="button" class="hl-prev" data-deck="-1" aria-label="' + (EN ? "Previous" : ZH ? "上一张" : "前へ") + '" disabled>' + chev(-1) + "</button>" +
        '<div class="hl-mid"><span class="hl-count" aria-live="polite"><b>' + pad2(1) + "</b> / " + pad2(list.length) + "</span>" +
        '<span class="hl-dots">' + list.map(function (_, i) { return '<button type="button" data-deck-to="' + i + '" aria-label="' + (i + 1) + '"' + (i ? "" : ' aria-current="true"') + "></button>"; }).join("") + "</span></div>" +
        '<button type="button" class="hl-next" data-deck="1" aria-label="' + (EN ? "Next" : ZH ? "下一张" : "次へ") + '">' + chev(1) + "</button>";
      deck.appendChild(nav);
      out.appendChild(deck);
      if (wide.length) { var rest = document.createElement("div"); rest.className = "hl-cards"; wide.forEach(function (c) { rest.appendChild(c); }); out.appendChild(rest); }
    } else if (cards.childNodes.length) out.appendChild(cards);
    return out.outerHTML;
  }
  var HELP = {   /* 2026-12-19：小学生にもわかる短い説明に書き直し */
    basic: { name: T("基本"), html:
      T("<p>読まれた句に合う札を、だれよりも早く取るゲームです。</p><ul>") +
      T("<li><b style='color:var(--red)'>読み札（赤）</b>：絵と短い句が書いてあります。</li>") +
      T("<li><b style='color:var(--blue)'>取り札（青）</b>：その国の文化の説明が書いてあります。</li></ul><ol>") +
      T("<li>取り札をならべる</li><li>読み札を聞く</li><li>合う取り札を取る</li><li>いちばん多く取った人の勝ち！</li></ol>") +
      T("<h3>特別札（を・ん）</h3><p>取り合いはしません。みんなで話し合う札です。</p>") +
      "<h3><span class=\"ic inline\">" + ICON.speaker +
      T("</span>ボタン</h3><p>押すと札を読み上げます。</p>") },
    present: { name: EN ? "Classroom" : T("授業モード"), html:
      T("<p>大きな画面で、クラスのみんなで遊ぶモードです。</p><ol>") +
      T("<li>読み札を見せて、読み上げる</li><li>みんなで「どの札かな？」と考える</li><li>「取り札を見る」で答えを見る</li><li>「次の札へ」で進む</li></ol>") +
      T("<h3>特別札が出たら</h3><p>話し合いの画面になります。タイマーも使えます。</p>") +
      T("<h3>キーボード操作</h3><table><tr><th>→ / スペース</th><td>次の札へ</td></tr><tr><th>←</th><td>前の札へ</td></tr><tr><th>Enter</th><td>取り札を見る</td></tr><tr><th>S</th><td>読み上げ</td></tr></table>") },
    cpu: { name: T("ロボット対戦"), html:
      T("<p>ロボットと札の取り合いをします。たくさん取ったほうの勝ち！（通常札だけを使います）</p>") +
      T("<h3>01｜聞く</h3><p>読み札が最後まで読まれるのを待ちます。</p>") +
      T("<h3>02｜取る</h3><p>読み終わったら、30秒以内に「札を取る」を押します。</p>") +
      T("<h3>03｜フライングに注意</h3><p>読み終わる前に押すと、その回は取れません。</p>") +
      T("<h3>04｜まちがえたら</h3><p>点は減りません。だれも正解しなかったら、もう一度チャレンジできます。</p>") +
      T("<h3>05｜ヒント</h3><p>ちがう札の半分が暗くなります。</p>") },
    online: { name: T("みんなで対戦"), html:
      T("<p>2〜6人で、インターネットで遊びます。</p><ol>") +
      T("<li>「ルームを作る」を押す</li><li>招待リンクを友だちに送る</li><li>みんな入ったら「対戦スタート」</li></ol>") +
      T("<h3>01｜ルール</h3><p>ロボット対戦と同じです。読み終わってから取ります。</p>") +
      T("<h3>02｜話し合いタイム</h3><p>とちゅうで、文化についてみんなで話す時間があります。</p>") +
      T("<h3>03｜読み上げ</h3><p>同じ教室なら「ホストの端末だけ」にすると、音が重なりません。</p>") +
      T("<h3>04｜自由札</h3><p>みんなが作った自由札も、ルームで使えます。</p>") },
    free: { name: T("自由札"), html:
      T("<p>自分の国や地域の「当たり前」を、札にできます（5組まで）。</p><ol>") +
      T("<li>空いている札を選ぶ</li><li>ひらがなを1つ選ぶ</li><li>句・説明・国名を書いて、絵を入れる</li><li>保存する</li></ol>") +
      T("<p>漢字に読みをつけるときは「<b>漢字《かんじ》</b>」と書きます。</p>") +
      T("<p>札はこの端末に保存されます。ほかの端末で使うときは、ファイルに書き出してください。</p>") }
  };
  /* 遊び方のデッキ：前後のボタン・点・スワイプ・左右キーでめくる */
  function deckGo(deck, i) {
    var slides = $$(".hl-slide", deck), n = slides.length;
    i = Math.max(0, Math.min(n - 1, i));
    deck.setAttribute("data-i", i);
    $(".hl-track", deck).style.transform = "translateX(" + (-100 * i) + "%)";
    slides.forEach(function (c, k) {
      c.classList.toggle("is-on", k === i); c.classList.toggle("is-before", k < i); c.classList.toggle("is-after", k > i);
      if (k === i) { c.removeAttribute("inert"); c.removeAttribute("aria-hidden"); } else { c.setAttribute("inert", ""); c.setAttribute("aria-hidden", "true"); }
    });
    var b = $(".hl-count b", deck); if (b) b.textContent = (i + 1 < 10 ? "0" : "") + (i + 1);
    $$("[data-deck-to]", deck).forEach(function (d, k) { if (k === i) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current"); });
    $(".hl-prev", deck).disabled = i === 0; $(".hl-next", deck).disabled = i === n - 1;
    deckFit(deck);
  }
  /* 枠の大きさはデッキの中でいちばん長いカードに合わせて固定（めくっても大きさが変わらない） */
  function deckFit(deck) {
    var v = $(".hl-view", deck), slides = $$(".hl-slide", deck); if (!v || !slides.length) return;
    slides.forEach(function (c) { c.style.minHeight = ""; });
    var h = 0; slides.forEach(function (c) { h = Math.max(h, c.offsetHeight); });
    slides.forEach(function (c) { c.style.minHeight = h + "px"; });
    var cs = getComputedStyle(v);
    v.style.height = (h + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)) + "px";
  }
  /* 読み札の句（授業モード・ゲームの読み上げ欄）は必ず1行：折り返さず、枠に入る大きさまで文字を縮める */
  var YOMI_ONE = ".stage-yomi, #rText";
  function yomiOne(el) {
    if (!el || !el.clientWidth) return;
    el.style.fontSize = ""; el.style.whiteSpace = "nowrap";
    var cs = getComputedStyle(el), base = parseFloat(cs.fontSize);
    var avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    /* 中身を動かさずに幅を測る（動かすと見張り役が反応して、何度も測り直してしまう） */
    var rg = document.createRange(); rg.selectNodeContents(el);
    var w = rg.getBoundingClientRect().width;
    if (!(w > avail && w > 0)) return;
    var fs = Math.max(8, Math.floor(base * avail / w * 0.98 * 10) / 10); el.style.fontSize = fs + "px";
    while (el.scrollWidth > el.clientWidth + 1 && fs > 8) { fs = Math.max(8, fs - 0.5); el.style.fontSize = fs + "px"; }   /* ふりがなの幅などで、まだはみ出すときは少しずつ縮める */
  }
  function yomiOneAll() { $$(YOMI_ONE).forEach(yomiOne); }
  window.addEventListener("resize", function () { clearTimeout(yomiOneAll.t); yomiOneAll.t = setTimeout(yomiOneAll, 100); });
  window.addEventListener("orientationchange", function () { setTimeout(yomiOneAll, 250); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(yomiOneAll);
  var yomiSig = "";
  new MutationObserver(function () {
    /* 句の中身が変わったときだけ測り直す */
    var sig = $$(YOMI_ONE).map(function (e) { return e.textContent + "|" + e.clientWidth; }).join("#");
    if (sig === yomiSig) return; yomiSig = sig; requestAnimationFrame(yomiOneAll);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });

  /* 答えの板の絵が読み込めなかったときは、空の枠を残さない */
  document.addEventListener("error", function (e) {
    var im = e.target; if (!im || im.tagName !== "IMG" || !im.closest(".know-cards")) return;
    im.setAttribute("data-broken", ""); var f = im.closest(".face, .kcard, figure"); if (f && f !== im) f.style.display = "none";
  }, true);
  function deckFitAll() { $$(".hl-deck").forEach(deckFit); }
  window.addEventListener("resize", deckFitAll);
  new MutationObserver(function (ms) {
    for (var k = 0; k < ms.length; k++) for (var j = 0; j < ms[k].addedNodes.length; j++) {
      var nd = ms[k].addedNodes[j];
      if (nd.nodeType === 1 && (nd.matches(".hl-deck") || nd.querySelector(".hl-deck"))) { requestAnimationFrame(deckFitAll); return; }
    }
  }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-deck], [data-deck-to]"); if (!b) return;
    var deck = b.closest(".hl-deck"); if (!deck) return;
    var i = +deck.getAttribute("data-i");
    deckGo(deck, b.hasAttribute("data-deck-to") ? +b.getAttribute("data-deck-to") : i + (+b.getAttribute("data-deck")));
  });
  document.addEventListener("keydown", function (e) {
    var deck = e.target.closest && e.target.closest(".hl-deck"); if (!deck) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); deckGo(deck, +deck.getAttribute("data-i") + (e.key === "ArrowLeft" ? -1 : 1)); }
  });
  var deckTouch = null;
  document.addEventListener("touchstart", function (e) {
    var v = e.target.closest && e.target.closest(".hl-view"); if (!v || e.touches.length !== 1) { deckTouch = null; return; }
    deckTouch = { deck: v.closest(".hl-deck"), x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  document.addEventListener("touchend", function (e) {
    if (!deckTouch) return; var t = e.changedTouches[0], dx = t.clientX - deckTouch.x, dy = t.clientY - deckTouch.y, d = deckTouch.deck; deckTouch = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) deckGo(d, +d.getAttribute("data-i") + (dx < 0 ? 1 : -1));
  }, { passive: true });
  function openHelp(tab) {
    tab = HELP[tab] ? tab : "basic";
    var tabs = Object.keys(HELP).map(function (k) {
      return '<button type="button" class="chip" data-tab="' + k + '" aria-pressed="' + (k === tab) + '">' + HELP[k].name + "</button>";
    }).join("");
    openModal(T('<div class="help"><h2 id="modalTitle">遊び方</h2><div class="help-tabs">') + tabs + '</div><div id="helpBody">' + helpHTML(tab) + "</div></div>", { letter: true });
    furi($(".help h2", modalBody)); furi($(".help-tabs", modalBody));
    $$("[data-tab]", modalBody).forEach(function (b) {
      b.addEventListener("click", function () {
        $$("[data-tab]", modalBody).forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
        $("#helpBody", modalBody).innerHTML = helpHTML(b.getAttribute("data-tab"));
      });
    });
  }
  document.addEventListener("click", function (e) {
    var h = e.target.closest("[data-help]");
    if (h) { closeNav(); openHelp(h.getAttribute("data-help")); }
  });

  /* ---------------- メニュー（スマホ） ---------------- */
  var menuBtn = $("#menuBtn"), nav = $("#siteNav");
  function closeNav() {
    nav.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.setAttribute("aria-label", T("メニューを開く"));
    document.body.classList.remove("nav-open"); if (modal.hidden) document.body.style.overflow = "";
  }
  menuBtn.addEventListener("click", function () {
    var open = !nav.classList.contains("open");
    if (!open) return closeNav();
    nav.classList.add("open"); menuBtn.setAttribute("aria-expanded", "true");
    menuBtn.setAttribute("aria-label", T("メニューを閉じる"));
    document.body.classList.add("nav-open");
  });
  nav.addEventListener("click", function (e) { if (e.target.closest("a")) closeNav(); });
  window.matchMedia("(min-width: 960px)").addEventListener("change", closeNav);

  /* ---------------- ルーター ---------------- */
  var cleanup = null;
  /* =========================================================
     文の最後の数文字だけが 1 行になるのを防ぐ（スマホ・パソコン共通）
     ・日本語／中国語：最後の 4 文字（句読点は数えない）を 1 つにまとめて、途中で改行させない
     ・英語：最後の 2 語を 1 つにまとめる
     CSS の text-wrap: pretty（対応ブラウザ）と合わせて、どのブラウザでも同じになるようにする
     ========================================================= */
  var Glue = (function () {
    var SEL = "p, li, h1, h2, h3, h4, figcaption, td, th, dd, summary, .notice, .hint, .toast, .gal-cap b, .gal-cap small";
    var SKIP = ".gal-h1, .gal-count, .site-nav, .lang-switch, .kana-btn, .opt, .line, .btn, .icon-btn, .gal-arrow, .gal-pill, [contenteditable], .room-code, .voice-table";
    var STOP = /^(BR|BUTTON|INPUT|SELECT|TEXTAREA|IMG|SVG|CANVAS|VIDEO|IFRAME|UL|OL|DIV|P|TABLE)$/;
    var PUNCT = /[\s。、，．,.！!？?」』）)\]】・…—–\-：:；;“”"'’]/g;
    var CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
    function visibleText(node) {
      if (node.nodeType === 3) return node.nodeValue;
      if (node.nodeType !== 1 || node.tagName === "RT" || node.tagName === "RP") return "";
      var t = ""; for (var c = node.firstChild; c; c = c.nextSibling) t += visibleText(c); return t;
    }
    function isAtom(el) {   /* まとめて 1 つに数える行内の要素（ふりがな付きの字・太字など） */
      if (el.nodeType !== 1 || STOP.test(el.tagName.toUpperCase())) return false;
      if (el.classList.contains("title-country") || el.classList.contains("code-tag") || el.classList.contains("badge") || el.classList.contains("glue")) return false;
      var d = getComputedStyle(el).display;
      return d === "inline" || d === "ruby" || d === "inline-block" && el.tagName === "RUBY";
    }
    function glue(el) {
      if (el.closest(SKIP) || el.querySelector(":scope > .glue")) return;
      /* 最後が文の入った <span> などなら、その中で処理する */
      var last = el.lastChild;
      while (last && last.nodeType === 3 && !last.nodeValue.trim()) last = last.previousSibling;
      if (last && last.nodeType === 1 && /^(SPAN|B|STRONG|EM|A|SMALL|LABEL)$/.test(last.tagName) && !last.classList.contains("glue") &&
          !last.classList.contains("title-country") && visibleText(last).trim().length >= 8 && getComputedStyle(last).display !== "none" &&
          !last.querySelector("div, p, ul, ol, table, button, input, img, svg")) { glue(last); return; }
      var full = visibleText(el).replace(/\s+/g, " ").trim();
      if (full.length < 8) return;
      /* flex・grid の見出し（アイコン＋文字など）は、そのまま分けると文字が別々の箱になって崩れる。
         文字の部分（最後の続き）を 1 つの <span> にまとめてから、その中で処理する */
      var disp = getComputedStyle(el).display;
      if (/flex|grid/.test(disp)) {
        var run = [];
        for (var q = el.lastChild; q; q = q.previousSibling) {
          if (q.nodeType === 3 || (q.nodeType === 1 && isAtom(q))) run.unshift(q); else break;
        }
        if (!run.length) return;
        var box = document.createElement("span"); box.className = "glue-box";
        el.insertBefore(box, run[0]); run.forEach(function (x) { box.appendChild(x); });
        glue(box); return;
      }
      var cjk = CJK.test(full.slice(-12));
      /* 後ろから、まとめる部分を集める */
      var nodes = [], count = 0, words = 0, splitNode = null, splitAt = 0;
      for (var n = el.lastChild; n; n = n.previousSibling) {
        if (n.nodeType === 3) {
          var t = n.nodeValue;
          if (cjk) {
            for (var i = t.length - 1; i >= 0; i--) {
              if (!t[i].match(PUNCT)) count++;
              if (count >= 4) { splitNode = n; splitAt = i; break; }
            }
          } else {
            var trimmed = t.replace(/\s+$/, "");
            for (var j = trimmed.length - 1; j >= 0; j--) {
              if (/\s/.test(trimmed[j]) && j < trimmed.length - 1) { words++; if (words >= 2) { splitNode = n; splitAt = j + 1; break; } }
            }
            if (!splitNode && /^\s/.test(t) && trimmed.length) { /* この文の前に空白がある */ }
          }
          nodes.unshift(n);
          if (splitNode) break;
        } else if (isAtom(n)) {
          var vt = visibleText(n);
          if (cjk) count += vt.replace(PUNCT, "").length; else if (/\s/.test(vt.trim())) break;
          nodes.unshift(n);
          if (cjk && count >= 4) { splitNode = n; splitAt = -1; break; }
        } else break;
      }
      if (!splitNode) return;
      if (!cjk) {   /* 英語：2 語より長い・長すぎる場合はしない */
        var tail = (splitAt >= 0 ? splitNode.nodeValue.slice(splitAt) : "") + nodes.slice(1).map(visibleText).join("");
        if (tail.length > 28 || tail.trim().split(/\s+/).length < 2) return;
      }
      if (el.clientWidth && el.clientWidth < parseFloat(getComputedStyle(el).fontSize) * 6) return;   /* とても細い欄ではしない */
      if (splitAt > 0) { var rest = splitNode.splitText(splitAt); nodes[0] = rest; }
      var span = document.createElement("span"); span.className = "glue";
      el.insertBefore(span, nodes[0]);
      nodes.forEach(function (x) { span.appendChild(x); });
    }
    var queued = false, mo;
    function run() {
      queued = false;
      if (mo) mo.disconnect();
      $$(SEL).forEach(function (el) { try { glue(el); } catch (e) {} });
      if (mo) mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    function schedule() { if (!queued) { queued = true; requestAnimationFrame(run); } }
    function start() {
      if (!window.MutationObserver) return;
      mo = new MutationObserver(schedule);
      mo.observe(document.body, { childList: true, subtree: true, characterData: true });
      schedule();
    }
    return { start: start, run: run };
  })();

  /* =========================================================
     声の確認ページ（#/voices）：メニューには出さない。朗読の言語がおかしいときの確認用
     ========================================================= */
  function viewVoices() {
    var I = TTS.info();
    var SAMPLE = { "ja-JP": "あいさつに、あたまをさげる、おじぎ。", "en-US": "A quiet bow, a lowered head.", "zh-CN": "见面轻轻弯个腰，谢意问候都收到。" };
    function row(l) {
      var v = I.pick(l);
      return "<tr><th>" + l + "</th><td>" + (v ? esc(v.name) + " <small>(" + esc(v.lang) + ")</small>" : '<b style="color:var(--red)">× なし / none / 没有</b>') +
        '</td><td><button type="button" class="btn btn-sm" data-try="' + l + '">▶</button></td></tr>';
    }
    main.innerHTML = '<div class="setup"><h1 class="page-title">Voices / 声の確認 / 朗读声音</h1><div class="panel">' +
      "<p>UI: <b>" + LANG + "</b>　speechSynthesis: <b>" + (I.ok ? "OK" : "×") + "</b>　voices: <b>" + I.voices.length + "</b></p>" +
      '<p style="font-size:.8rem;word-break:break-all">' + esc(navigator.userAgent) + "</p>" +
      '<table class="voice-table">' + ["ja-JP", "en-US", "zh-CN"].map(row).join("") + "</table>" +
      '<details style="margin-top:12px"><summary>All voices (' + I.voices.length + ")</summary><ul style=\"font-size:.8rem\">" +
      I.voices.map(function (v) { return "<li>" + esc(v.name) + " — " + esc(v.lang) + (v["default"] ? " (default)" : "") + (v.localService ? "" : " (online)") + "</li>"; }).join("") +
      '</ul></details><div class="btn-row"><button type="button" class="btn" id="vReload">↻</button></div></div></div>';
    $$("[data-try]", main).forEach(function (b) { b.onclick = function () { var l = b.getAttribute("data-try"); TTS.speak(SAMPLE[l], { btn: b, lang: l }); }; });
    $("#vReload").onclick = function () { viewVoices(); };
  }
  var ROUTES = { "voices": viewVoices, "": viewHome, "cards": viewCards, "present": viewPresent, "cpu": viewCpu, "free": viewFree, "online": viewOnline, "room": viewRoom, "howto": viewHowto, "about": viewAbout };
  var routed = false;
  function route() {
    routed = true;
    var parts = (location.hash.replace(/^#\/?/, "").split("?")[0] || "").split("/");
    var path = parts[0], param = parts[1];
    var view = ROUTES[path] || viewHome;
    if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
    // ホーム専用の見た目（透明で浮いたヘッダー）は、毎回ページに合わせて付け外しする
    // （前のページの後片づけに頼らない。iPhone の Safari でホームの見た目が残る問題の対策）
    document.body.classList.toggle("is-home", view === viewHome);
    document.body.setAttribute("data-route", ROUTES[path] ? (path || "home") : "home");   // ページ見出しの上の小さな英字ラベル（CSS）用
    TTS.stop(); closeModal(); closeNav();
    $$(".site-nav a").forEach(function (a) {
      var p = a.getAttribute("href").replace(/^#\/?/, "");
      if (p === path || (path === "room" && p === "online")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    main.innerHTML = "";
    cleanup = view(param) || null;
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", route);
  Glue.start();

  /* ---------- 言語の切り替え ----------
     選ぶと、その言語をこの端末に記憶して、ページを読み直す（すべての文が確実に切りかわるように） */
  $$(".lang-switch [data-lang]").forEach(function (b) {
    b.setAttribute("aria-pressed", String(b.getAttribute("data-lang") === LANG));
    b.onclick = function () {
      var l = b.getAttribute("data-lang");
      if (l === LANG) return;
      try { localStorage.setItem("karuta-lang", l); } catch (e) {}
      location.reload();
    };
  });
  /* ページの固定の部分（メニュー・下の帯など）を英語に */
  if (ZH) {
    var NAV_ZH = { "#/about": "关于", "#/cards": "全部卡牌", "#/free": "制作自由牌", "#/howto": "玩法说明",
      "#/present": "课堂模式", "#/cpu": "人机对战", "#/online": "好友对战" };
    $$(".site-nav a").forEach(function (a) { var t = NAV_ZH[a.getAttribute("href")]; if (t) a.innerHTML = '<ruby>' + t + '<rt aria-hidden="true">&nbsp;</rt></ruby>'; });
    $("#siteNav").setAttribute("aria-label", "主菜单");
    $(".logo").setAttribute("aria-label", "World Karuta / Atarimae — 日常文化歌牌 — 首页");
    $(".skip").textContent = "跳到正文";
    var ftz = $(".site-footer p"); if (ftz) ftz.innerHTML = '<span class="ft-title">日常文化歌牌</span><span class="ft-sub">发现世界文化的歌牌游戏</span>';
    $(".modal-close").setAttribute("aria-label", "关闭");
    var mdz = document.querySelector('meta[name="description"]');
    if (mdz) mdz.setAttribute("content", "日常文化歌牌：边玩边认识世界各地的文化。可以朗读卡牌，有课堂模式、人机对战、在线好友对战，还能制作自己的自由牌。");
  }
  if (EN) {
    var NAV_EN = { "#/about": "About", "#/cards": "All Cards", "#/free": "Make a Free Card", "#/howto": "How to Play",
      "#/present": "Classroom Mode", "#/cpu": "vs. Robot", "#/online": "Play Together" };
    $$(".site-nav a").forEach(function (a) { var t = NAV_EN[a.getAttribute("href")]; if (t) a.innerHTML = '<ruby>' + t + '<rt aria-hidden="true">&nbsp;</rt></ruby>'; });
    $("#siteNav").setAttribute("aria-label", "Main menu");
    $(".logo").setAttribute("aria-label", "World Karuta / Atarimae — Everyday Culture Karuta — Home");
    $(".skip").textContent = "Skip to content";
    var ft = $(".site-footer p"); if (ft) ft.innerHTML = '<span class="ft-title">Everyday Culture Karuta</span><span class="ft-sub">A karuta game for discovering cultures</span>';
    $(".modal-close").setAttribute("aria-label", "Close");
    var md = document.querySelector('meta[name="description"]');
    if (md) md.setAttribute("content", "Everyday Culture Karuta: a fun way to explore cultures around the world. Read-aloud cards, Classroom Mode, vs. Robot, Play Together online, and your own Free Cards.");
  }

  /* =========================================================
     ホーム
     ========================================================= */
  /* =========================================================
     ホーム：3Dギャラリー（読み札の絵が両側の壁に並ぶ回廊）
     ========================================================= */
  var MODES = [
    { href: "#/present", color: "#3d3935", title: T("授業《じゅぎょう》モード"), tag: T("自由札《じゆうふだ》使用可《しようか》・授業向《じゅぎょうむ》け"),
      text: T("読《よ》み札《ふだ》を見《み》て、どこの国《くに》の文化《ぶんか》なのか、どのような背景《はいけい》があるのかをみんなで考《かんが》えよう。取《と》り札《ふだ》をめくって答《こた》え合《あ》わせ！") },
    { href: "#/cpu", color: "#3d3935", title: T("ロボット対戦《たいせん》"), tag: T("1人《ひとり》プレイ"),
      text: T("コンピューターと札《ふだ》を取《と》り合《あ》い、より多《おお》くの札《ふだ》を獲得《かくとく》しよう！") },
    { href: "#/online", color: "#3d3935", title: T("みんなで対戦《たいせん》"), tag: T("2〜6人《にん》プレイ・自由札《じゆうふだ》使用可《しようか》"),
      text: T("招待《しょうたい》リンクを共有《きょうゆう》して、みんなでカルタ対戦《たいせん》を楽《たの》しもう！自分《じぶん》たちで作《つく》った札《ふだ》でも遊《あそ》べるよ。") }
  ];

  function viewHome() {
    document.title = T("WORLD KARUTA｜当たり前カルタ");
    document.body.classList.add("is-home");
    var cards = BASE.concat(freeCards());       /* 46組 ＋ 自分の自由札 */
    var slots = cards.length + 1;               /* 最後は「あなたの札を飾ろう」の空の額縁 */
    main.innerHTML =
      T('<section class="gal" id="gal" aria-label="カルタのギャラリー">') +
      '<div class="gal-bg" aria-hidden="true"><i class="arch a1"></i><i class="arch a2"></i><i class="arch a3"></i></div>' +
      '<div class="gal-scene" id="scene"><canvas class="gal-room" id="room" aria-hidden="true"></canvas><div class="gal-world" id="world">' +

      cards.map(function (c, i) {
        return '<button type="button" class="gal-frame" data-i="' + i + '" aria-label="' + esc(cardName(c)) + T('：くわしく見る">') +
          '<span class="gal-pic">' + face(c, "yomi") + "</span>" +
          '<span class="gal-cap"><b>' + kanaTag(c) + ruby(c.title) + "</b><small>" + ruby(c.country || (c.type === "special" ? T("特別札《とくべつふだ》") : "")) + "</small></span></button>";
      }).join("") +
      '<a class="gal-frame gal-empty" data-i="' + cards.length + T('" href="#/free" aria-label="自由札をつくる">') +
      '<span class="gal-pic"><span class="gal-plus" aria-hidden="true">＋</span><span class="gal-empty-t">' + ruby(T("あなたの「当《あ》たり前《まえ》」を飾《かざ》ろう")) + "</span>" +
      '<span class="gal-empty-b">' + ruby(T("自由札《じゆうふだ》をつくる")) + " →</span></span></a>" +
      "</div></div>" +
      '<div class="gal-ui">' +
      T('<div class="gal-nav"><button type="button" class="gal-arrow" id="galPrev" aria-label="前の札へ">←</button><button type="button" class="gal-arrow" id="galNext" aria-label="次の札へ">→</button></div>') +
      '<div class="gal-meta"><span class="gal-count" id="galCount">01 / ' + String(slots).padStart(2, "0") + "</span>" +
      "</div>" +
      '<div class="gal-title">' +
      '<h1 class="gal-h1">WORLD<br>KARUTA</h1>' +
      '<a class="gal-howto" href="#/howto">' + ruby(T("遊《あそ》び方《かた》")) + ' <span aria-hidden="true">→</span></a></div>' +
      T('<div class="gal-modes" role="group" aria-label="遊ぶモード">') + MODES.map(function (m, i) {
        return '<div class="gal-mode" style="--mc:' + m.color + ";--mt:" + (m.ink || "#f8f5ef") + '"><div class="gal-tip" id="tip' + i + '" role="tooltip"><p>' + ruby(m.text) + '</p><span class="mode-tag" style="--mc:' + m.color + '">' + ruby(m.tag) + "</span></div>" +
          '<a class="gal-pill" href="' + m.href + '" aria-describedby="tip' + i + '"><span>' + ruby(m.title) + "</span></a></div>";
      }).join("") + "</div>" +
      "</div></section>";

    var gal = $("#gal"), scene = $("#scene"), world = $("#world");
    var frames = $$(".gal-frame", world);
    /* 回廊の壁・床・天井は canvas 1枚に描く（3D の板をたくさん並べるより、スマホでもずっと軽い）。
       額は 3D の要素のまま。どちらも同じ透視の計算なので、額は壁にぴったり重なる */
    var room = $("#room"), rc = room.getContext("2d");
    /* 回廊の色：壁＝陶紅 #CF613E、床＝霧青 #8797B3、天井＝暖瓷白 #F8F5EF、奥のかすみ＝暖米 #FAEBCE */
    var HAZE = [250, 235, 206];
    var COL = { l: [207, 97, 62], r: [207, 97, 62], f: [135, 151, 179], c: [248, 245, 239] };
    var SKIRT = [164, 87, 62];   /* 幅木：陶紅 7 ＋ 深炭茶 3 */
    function hazeAt(d) { return d <= 0 ? 1 : Math.max(0, Math.min(1, 1 - (d - 900) / 4800)); }
    function rgb(c, f, add) {
      add = add || 0;
      return "rgb(" + c.map(function (v, i) { return Math.max(0, Math.min(255, Math.round(HAZE[i] + (v - HAZE[i]) * f + add * f))); }).join(",") + ")";
    }
    /* 札の絵：遠いものは近づいてから読み込む（Safari は 3D の中の loading=lazy をうまく判断できないので自分で決める）。
       読み込むまでは紙の色を見せる（茶色い板に見えないように） */
    var pics = frames.map(function (f) { return f.querySelector(".kcard img"); });
    pics.forEach(function (img) {
      if (!img) return;
      var box = img.parentNode;
      function ok() { box.classList.add("ld"); }
      if (img.complete && img.naturalWidth) ok(); else img.addEventListener("load", ok);
    });
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var GAP = 560, D0 = 0, NEAR = 230;          /* 札の間隔・最初の札までの距離・止まるときの距離 */
    var cam = 0, target = 0, raf = 0, idle = 0, vel = 0, dims = {}, dead = false;
    var maxCam = (slots - 1) * GAP;
    function stopOf(i) { return i * GAP; }      /* i番目の札の前で止まるカメラ位置 */
    function measure() {
      var w = scene.clientWidth, h = scene.clientHeight;
      var narrow = w < 700;
      /* X = 回廊の半分の幅、FH = 額の高さ、K = 回廊の曲がり具合 */
      dims = { w: w, h: h,
        X: narrow ? Math.max(150, w * 0.42) : Math.max(300, Math.min(w * 0.36, 720)),
        FH: narrow ? Math.max(200, Math.min(h * 0.42, w * 0.78)) : Math.max(h < 560 ? 130 : 220, Math.min(h * 0.5, w * 0.32, 580)),
        K: narrow ? 0.00014 : 0.00009 };
      world.style.setProperty("--fh", dims.FH + "px");
      /* 近くの額の説明の文字が、下の「WORLD KARUTA」に重ならないように、額の大きさをおさえる */
      scene.style.perspective = "";              /* CSS に書いた透視の値を読むため、いったん戻す（読んだあと下で "none" にする） */
      var tt = $(".gal-title", gal);
      if (tt) {
        var cs0 = getComputedStyle(scene), P0 = parseFloat(cs0.perspective) || 900, oy0 = parseFloat(cs0.perspectiveOrigin.split(" ")[1]);
        var room0 = tt.getBoundingClientRect().top - scene.getBoundingClientRect().top - 14;
        var k0 = P0 / (P0 + NEAR - dims.FH * 0.36);          /* いちばん手前の額の端の拡大率 */
        var maxFH = ((room0 - oy0) / k0 - (world.offsetTop - oy0)) / 0.8;  /* 額＋説明の文字 ≒ 額の高さの 0.8 倍（中心から下） */
        if (maxFH > 80 && dims.FH > maxFH) { dims.FH = maxFH; world.style.setProperty("--fh", dims.FH + "px"); }
      }
      /* 壁：額の上に高く、下は床まで */
      dims.top = -dims.FH * 1.3; dims.floor = dims.FH * 0.78;
      dims.tilt = 0;                              /* 額は壁にぴったり（壁は canvas なので、めりこみの心配がない） */
      /* canvas の大きさと、CSS の透視（perspective）の値を読む */
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      room.width = Math.round(w * dpr); room.height = Math.round(h * dpr);
      rc.setTransform(dpr, 0, 0, dpr, 0, 0);
      rc.lineWidth = 1; rc.lineJoin = "miter"; rc.miterLimit = 2;
      var cs = getComputedStyle(scene);
      dims.P = parseFloat(cs.perspective) || 900;
      var po = cs.perspectiveOrigin.split(" ");
      dims.ox = parseFloat(po[0]); dims.oy = parseFloat(po[1]);
      dims.wx = world.offsetLeft; dims.wy = world.offsetTop;
      var qx = (dims.ox - dims.wx).toFixed(2), qy = (dims.oy - dims.wy).toFixed(2);
      scene.style.perspective = "none";          /* 親の透視は切る（額ごとに入れているので二重にしない。クリックの位置もずれない） */
      dims.pre = "translate(" + qx + "px," + qy + "px) perspective(" + dims.P + "px) translate(" + (-qx) + "px," + (-qy) + "px) ";
    }
    /* 回廊の形：奥へ行くほど右へゆるく曲がる。d = カメラからの奥行き */
    function bendAt(d) { d = Math.max(0, d); return dims.K * d * d; }
    function turnAt(d) { return Math.atan(2 * dims.K * Math.max(0, d)) * 180 / Math.PI; }
    /* 3D の点 → 画面の点（CSS の perspective と同じ計算） */
    function proj(x, y, d) {
      var k = dims.P / (dims.P + d);
      return [dims.ox + (dims.wx + x - dims.ox) * k, dims.oy + (dims.wy + y - dims.oy) * k];
    }
    function quad(a, b, c, e, fill) {
      rc.fillStyle = fill; rc.strokeStyle = fill; rc.beginPath();
      rc.moveTo(a[0], a[1]); rc.lineTo(b[0], b[1]); rc.lineTo(c[0], c[1]); rc.lineTo(e[0], e[1]); rc.closePath(); rc.fill();
    }
    function drawRoom() {
      var W = dims.w, H = dims.h;
      rc.fillStyle = rgb(HAZE, 0); rc.fillRect(0, 0, W, H);
      /* 手前（カメラの少し後ろ）から奥へ、細い帯に分けて、奥から手前へ描く */
      var ds = [], d = -dims.P * 0.7;
      while (d < 6300) { ds.push(d); d += 30 + Math.max(0, d) * 0.045; }
      ds.push(6300);
      for (var i = ds.length - 2; i >= 0; i--) {
        var d0 = ds[i], d1 = ds[i + 1];
        var d1x = d1 + Math.max(3, (d1 - d0) * 0.35);   /* 奥の帯に少し重ねて描く（奥→手前の順なので、つなぎ目が見えない） */
        var b0 = bendAt(d0), b1 = bendAt(d1x), X = dims.X;
        var f0 = hazeAt(d0), f1 = hazeAt(d1), fm = (f0 + f1) / 2;
        var lt0 = proj(-X + b0, dims.top, d0), lt1 = proj(-X + b1, dims.top, d1x);
        var lb0 = proj(-X + b0, dims.floor, d0), lb1 = proj(-X + b1, dims.floor, d1x);
        var rt0 = proj(X + b0, dims.top, d0), rt1 = proj(X + b1, dims.top, d1x);
        var rb0 = proj(X + b0, dims.floor, d0), rb1 = proj(X + b1, dims.floor, d1x);
        /* 色：帯の手前の端から奥の端へ、なめらかにかすみの色へ（帯ごとの段差＝縦じまが出ない） */
        function along(p0, p1, c) {
          var g = rc.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
          g.addColorStop(0, rgb(c, f0)); g.addColorStop(1, rgb(c, f1)); return g;
        }
        quad(lt0, lt1, rt1, rt0, along([(lt0[0] + rt0[0]) / 2, lt0[1]], [(lt1[0] + rt1[0]) / 2, lt1[1]], COL.c));
        quad(lb0, lb1, rb1, rb0, along([(lb0[0] + rb0[0]) / 2, lb0[1]], [(lb1[0] + rb1[0]) / 2, lb1[1]], COL.f));
        var sk = dims.floor - (dims.floor - dims.top) * 0.045;
        var ls0 = proj(-X + b0, sk, d0), ls1 = proj(-X + b1, sk, d1x), rs0 = proj(X + b0, sk, d0), rs1 = proj(X + b1, sk, d1x);
        quad(lt0, lt1, ls1, ls0, along([lt0[0], (lt0[1] + ls0[1]) / 2], [lt1[0], (lt1[1] + ls1[1]) / 2], COL.l));
        quad(rt0, rt1, rs1, rs0, along([rt0[0], (rt0[1] + rs0[1]) / 2], [rt1[0], (rt1[1] + rs1[1]) / 2], COL.r));
        quad(ls0, ls1, lb1, lb0, along(ls0, ls1, SKIRT));
        quad(rs0, rs1, rb1, rb0, along(rs0, rs1, SKIRT));
      }
    }
    function fogAt(d) { return d < 0 ? Math.max(0, 1 + d / 260) : Math.max(0, Math.min(1, 1 - (d - 2400) / 3800)); }
    function place() {
      frames.forEach(function (el, i) {
        var s = D0 + NEAR + i * GAP;            /* 回廊の中での位置 */
        var d = s - cam;                        /* カメラからの奥行き */
        if (d < -260 || d > 6300) { el.style.visibility = "hidden"; return; }
        if (d < 3400 && pics[i] && pics[i].loading === "lazy") pics[i].loading = "eager";
        var side = i % 2 === 0 ? -1 : 1;
        var turn = turnAt(d);
        /* 壁の面と同じ向き（左の壁は右を向き、右の壁は左を向く）。壁から少しだけ手前に浮かせる */
        var ang = (side < 0 ? 90 - turn : -90 - turn) + side * dims.tilt;
        /* 額を少しこちらへ向けたぶん、壁にめりこまないように内側へずらす */
        var inset = 2;                          /* 壁の面から 2px だけ手前（ほぼ壁と同じ面） */
        var x = side * (dims.X - inset) + bendAt(d);
        el.style.visibility = "visible";
        el.style.opacity = fogAt(d).toFixed(3);
        /* 透視は親（.gal-scene）から受け継がず、額ごとの transform に入れる。
           iPhone・iPad（Safari）は親の perspective を中の要素へうまく伝えられず、額が平らに浮いて見えるため。
           translate(O−W) perspective(P) translate(W−O) … は、親に perspective を置いたときとまったく同じ計算 */
        el.style.transform = dims.pre + "translate3d(" + x.toFixed(1) + "px," + (-dims.FH * 0.02).toFixed(1) + "px," + (-d).toFixed(1) + "px) rotateY(" + ang.toFixed(2) + "deg)";
        el.style.zIndex = String(10000 - Math.round(d));   /* 近い額ほど上（Safari の 3D の重なり順の補助） */
      });
      drawRoom();

      var n = Math.max(0, Math.min(slots - 1, Math.round(cam / GAP)));
      $("#galCount").textContent = String(n + 1).padStart(2, "0") + " / " + String(slots).padStart(2, "0");
    }
    var lastT = 0;
    function loop(t) {
      raf = 0;
      if (dead) return;
      var prev = cam;
      /* 経過時間で進める（画面が重くてコマ数が少ない端末でも、同じ時間で着く） */
      var dt = lastT ? Math.min(100, t - lastT) : 16;
      lastT = t;
      cam += (target - cam) * (reduce ? 1 : 1 - Math.pow(0.89, dt / 16.7));
      if (Math.abs(target - cam) < 0.4) cam = target;
      vel = cam - prev;
      place();
      if (cam !== target) raf = requestAnimationFrame(loop);
      else { vel = 0; lastT = 0; place(); }
    }
    function go(t, snap) {
      target = Math.max(0, Math.min(maxCam, t));
      clearTimeout(idle);
      if (snap !== false) idle = setTimeout(function () { target = stopOf(Math.round(target / GAP)); kick(); }, 180);
      kick();
    }
    function kick() { if (!raf && !dead) raf = requestAnimationFrame(loop); }
    function step(n) { go(stopOf(Math.max(0, Math.min(slots - 1, Math.round(target / GAP) + n))), false); }

    /* ---- 操作：ホイール・ドラッグ・スワイプ・キー ---- */
    function onWheel(e) {
      if (!modal.hidden) return;
      e.preventDefault();
      var dlt = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (e.deltaMode === 1) dlt *= 30;
      go(target + dlt * 1.4);
    }
    var drag = null, moved = false;
    function onDown(e) {
      if (e.button && e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, t: target }; moved = false;
    }
    function onMove(e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) > 6) { moved = true; try { scene.setPointerCapture(e.pointerId); } catch (er) {} gal.classList.add("dragging"); }
      if (moved) go(drag.t - (dy * 3.2 + dx * 2.6));
    }
    function onUp() { drag = null; gal.classList.remove("dragging"); }
    function onKey(e) {
      if (!modal.hidden || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "PageDown") { e.preventDefault(); step(1); }
      if (e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "PageUp") { e.preventDefault(); step(-1); }
    }
    gal.addEventListener("wheel", onWheel, { passive: false });
    scene.addEventListener("pointerdown", onDown);
    scene.addEventListener("pointermove", onMove);
    scene.addEventListener("pointerup", onUp);
    scene.addEventListener("pointercancel", onUp);
    document.addEventListener("keydown", onKey);
    $("#galPrev").onclick = function () { step(-1); };
    $("#galNext").onclick = function () { step(1); };

    /* 絵を押す → 遠い札はまずその前まで歩いて、近い札はくわしく見る */
    world.addEventListener("click", function (e) {
      var f = e.target.closest(".gal-frame");
      if (!f) return;
      if (moved) { e.preventDefault(); moved = false; return; }
      var i = +f.getAttribute("data-i");
      var near = Math.abs(stopOf(i) - target) <= GAP * 1.01;
      if (f.classList.contains("gal-empty")) { if (!near) { e.preventDefault(); go(stopOf(i), false); } return; }
      if (!near) { go(stopOf(i), false); return; }
      galleryDetail(cards, i, function (j) { go(stopOf(j), false); });
    });
    /* キーボードで札に移ったら、その札の前まで歩く */
    world.addEventListener("focusin", function (e) {
      var f = e.target.closest(".gal-frame"); if (f) go(stopOf(+f.getAttribute("data-i")), false);
    });

    pics.slice(0, 8).forEach(function (img) { if (img) img.loading = "eager"; });
    var ro = new ResizeObserver(function () { measure(); place(); });
    ro.observe(scene);
    measure(); place();
    /* はじめに少しだけ奥へ進む演出 */
    if (!reduce) { cam = -900; target = 0; kick(); }

    return function () {
      dead = true;
      document.body.classList.remove("is-home");
      cancelAnimationFrame(raf); clearTimeout(idle); ro.disconnect();
      document.removeEventListener("keydown", onKey);
    };
  }

  /* ギャラリーの札をくわしく見る（札一覧・ホームへのボタン付き） */
  function galleryDetail(cards, i, onMove) {
    var c = cards[i];
    var html = '<div class="gd">' +
      '<div class="gd-pics"><figure class="gd-main">' + face(c, "yomi") + "</figure>" +
      '<div class="gd-small"><figure>' + face(c, "yomiBack") + "<figcaption>" + ruby(T("読《よ》み札《ふだ》（裏《うら》）")) + "</figcaption></figure>" +
      "<figure>" + face(c, "tori") + "<figcaption>" + ruby(T("取《と》り札《ふだ》")) + "</figcaption></figure></div></div>" +
      '<div class="gd-info"><p class="gd-no">' + String(i + 1).padStart(2, "0") + " / " + String(cards.length).padStart(2, "0") + (c.type === "free" ? ' <span class="badge" style="background:var(--gold)">' + ruby(T("自由札《じゆうふだ》")) + "</span>" : "") + (c.type === "special" ? ' <span class="badge" style="background:var(--gold)">' + ruby(T("特別札《とくべつふだ》")) + "</span>" : "") + "</p>" +
      '<h2 id="modalTitle" class="gd-title one-line">' + kanaTag(c) + ruby(c.title) +
      (c.country ? '<span class="title-country">' + ruby(c.country) + "</span>" : "") + "</h2>" +
      '<div class="text-block"><div class="label"><span>' + ruby(T("読《よ》み札《ふだ》")) + "</span>" + speakBtn(T("読み札を読み上げる"), 'data-speak="yomi"') + '</div><div class="yomi-text">' + lines(c.yomi) + "</div></div>" +
      '<div class="text-block tori"><div class="label"><span>' + ruby(T("説明《せつめい》")) + "</span>" + speakBtn(T("説明文を読み上げる"), 'data-speak="text"') + '</div><p class="long-text">' + ruby(c.text) + "</p></div>" +
      '<div class="gd-step"><button type="button" class="btn btn-sm" id="gdPrev"' + (i === 0 ? " disabled" : "") + ">← " + ruby(T("前《まえ》の札《ふだ》")) + '</button><button type="button" class="btn btn-sm" id="gdNext"' + (i === cards.length - 1 ? " disabled" : "") + ">" + ruby(T("次《つぎ》の札《ふだ》")) + " →</button></div>" +
      '<div class="gd-links"><a class="btn btn-blue" href="#/cards">' + ic("cards") + ruby(T("札《ふだ》一覧《いちらん》へ")) + '</a><button type="button" class="btn btn-primary" id="gdHome">' + ruby(T("ホームに戻《もど》る")) + "</button></div>" +
      "</div></div>";
    openModal(html, { letter: true });
    $(".modal-box", modal).classList.add("gd-box");
    $$("[data-speak]", modalBody).forEach(function (b) { b.onclick = function () { speakCard(c, b.getAttribute("data-speak"), b); }; });
    $("#gdHome").onclick = function () { closeModal(); };
    var mv = function (j) { if (j < 0 || j >= cards.length) return; onMove(j); galleryDetail(cards, j, onMove); };
    $("#gdPrev").onclick = function () { mv(i - 1); };
    $("#gdNext").onclick = function () { mv(i + 1); };
  }

  var VIDEO_V = "1";   /* 動画を差しかえたら数字を上げる（ブラウザに古い動画が残らないように） */
  /* ---------- 遊び方（動画＋説明） ---------- */
  function viewHowto() {
    document.title = T("遊び方｜当たり前カルタ");
    /* 遊び方の動画：選んだ言語の動画を出す（public/howto-web-ja.mp4・howto-web-en.mp4・howto-web-zh.mp4。表紙は同じ名前の .jpg） */
    var vname = EN ? "How to play on the web (video)" : ZH ? "网页版玩法说明视频" : "Web版の遊び方（動画）";
    var video = '<video controls playsinline preload="metadata" poster="howto-web-' + LANG + '.jpg?v=' + VIDEO_V + '" title="' + vname + '" aria-label="' + vname + '">' +
      '<source src="media/howto-web-' + LANG + '.mp4?v=' + VIDEO_V + '" type="video/mp4"></video>';   /* media/ … 部分読み込みに答える Worker 経由（Safari 用） */
    var tabs = Object.keys(HELP);
    main.innerHTML = '<div class="howto-wrap"><h1 class="page-title">' + ruby(T("遊《あそ》び方《かた》")) + "</h1>" +
      '<section class="section video-wrap" style="margin-top:12px"><div class="video-frame">' + video + "</div></section>" +
      '<section class="panel help letter"><div class="help-tabs" role="group">' + tabs.map(function (k, n) { return '<button type="button" class="chip" data-ht="' + k + '" aria-pressed="' + (n === 0) + '">' + HELP[k].name + "</button>"; }).join("") +
      '</div><div id="howBody">' + helpHTML(tabs[0]) + "</div></section>" +
      '<div class="btn-row" style="margin-top:18px"><a class="btn btn-primary" href="#/">' + ruby(T("ホームに戻《もど》る")) + "</a></div></div>";
    furi($(".howto-wrap .help-tabs"));
    $$("[data-ht]").forEach(function (b) {
      b.onclick = function () { $$("[data-ht]").forEach(function (x) { x.setAttribute("aria-pressed", x === b); }); $("#howBody").innerHTML = helpHTML(b.getAttribute("data-ht")); };
    });
  }

  /* ---------- なぜ作ったか ---------- */
  function viewAbout() {
    document.title = T("このカルタについて｜当たり前カルタ");
    var P = [
      T("私《わたし》たちは普段《ふだん》、自分《じぶん》の国《くに》や地域《ちいき》の暮《く》らしを「当《あ》たり前《まえ》」だと思《おも》っています。"),
      T("でも、世界《せかい》に目《め》を向《む》けると、食《た》べ方《かた》も、あいさつも、生活《せいかつ》のルールもさまざまです。そこには、それぞれの歴史《れきし》や環境《かんきょう》、文化的《ぶんかてき》な背景《はいけい》があります。"),
      T("大切《たいせつ》なのは、違《ちが》いを知《し》るだけでなく、「なぜそうするのだろう」と考《かんが》えること。そして、違《ちが》うところだけでなく、共通《きょうつう》するところにも目《め》を向《む》けることです。"),
      T("このカルタが、世界《せかい》の多様《たよう》な暮《く》らしを知《し》り、自分《じぶん》の「当《あ》たり前《まえ》」を見《み》つめ直《なお》すきっかけになればうれしいです。")
    ];
    main.innerHTML = '<article class="about">' +
      '<p class="lead-en">ABOUT</p>' +
      '<h1 class="page-title">' + ruby(T("このカルタについて")) + "</h1>" +
      P.map(function (t) { return "<p>" + ruby(t) + "</p>"; }).join("") +
      '<div class="btn-row"><a class="btn btn-primary" href="#/">' + ruby(T("ホームに戻《もど》る")) + "</a></div></article>";
  }


  /* =========================================================
     札一覧
     ========================================================= */
  function viewCards() {
    document.title = T("札一覧｜当たり前カルタ");
    var filter = "all";
    main.innerHTML = pageHead(T("札《ふだ》一覧《いちらん》"), "basic") +
      '<p class="lead">' + ruby(T("札《ふだ》を押《お》すとくわしく見《み》られます。")) + '<span class="ic inline">' + ICON.speaker + "</span>" + ruby(T("で読《よ》み札《ふだ》を読《よ》み上《あ》げます。")) + "</p>" +
      T('<div class="filter-bar" role="group" aria-label="札の種類">') +
      chip("all", T("すべて")) + chip("normal", T("通常札《つうじょうふだ》")) + chip("special", T("特別札《とくべつふだ》")) + chip("free", T("自由札《じゆうふだ》")) +
      '</div><div class="card-grid" id="grid"></div>';
    function chip(k, t) { return '<button type="button" class="chip" data-f="' + k + '" aria-pressed="' + (k === filter) + '">' + ruby(t) + "</button>"; }
    function draw() {
      var list = allCards().filter(function (c) { return filter === "all" || c.type === filter; });
      var grid = $("#grid");
      if (!list.length) {
        grid.innerHTML = '<p style="grid-column:1/-1">' + ruby(T("まだ自由札《じゆうふだ》がありません。")) + ' <a href="#/free">' + ruby(T("自由札《じゆうふだ》をつくる")) + "</a></p>";
        return;
      }
      grid.innerHTML = list.map(function (c) {
        return '<div class="grid-item"><button type="button" class="open" data-id="' + c.id + '" aria-label="' + esc(cardName(c)) + T('をくわしく見る">') + face(c, "yomi") + "</button>" +
          '<div class="meta">' + speakBtn(cardName(c) + T("を読み上げる"), 'data-say="' + c.id + '"') + '<span class="name">' + kanaTag(c) + ruby(c.title) + "</span></div></div>";
      }).join("");
    }
    draw();
    main.addEventListener("click", onClick);
    function onClick(e) {
      var f = e.target.closest("[data-f]");
      if (f) { filter = f.getAttribute("data-f"); $$("[data-f]").forEach(function (x) { x.setAttribute("aria-pressed", x === f); }); draw(); return; }
      var s = e.target.closest("[data-say]");
      if (s) { speakCard(findCard(s.getAttribute("data-say")), "yomi", s); return; }
      var o = e.target.closest(".open");
      if (o) showDetail(findCard(o.getAttribute("data-id")));
    }
    return function () { main.removeEventListener("click", onClick); };
  }

  /* =========================================================
     授業モード
     ========================================================= */
  function viewPresent() {
    document.title = T("授業モード｜当たり前カルタ");
    var saved = store("karuta-present") || {};
    var opt = {
      special: saved.special !== false, freeSlots: saved.freeSlots || [], order: saved.order || "shuffle",
      place: saved.place || "middle", timer: saved.timer == null ? 180 : saved.timer, auto: !!saved.auto
    };
    var deck = [], idx = 0, revealed = false, timerId = null, timerLeft = 0, keyHandler = null;
    var root;

    function setup() {
      var frees = freeCards(), nFree = frees.length;
      main.innerHTML = '<div class="setup">' +
        pageHead(T("授業《じゅぎょう》モード"), "present") +
        '<p class="lead">' + ruby(T("プロジェクターや大《おお》きな画面《がめん》で、読《よ》み札《ふだ》と取《と》り札《ふだ》を順番《じゅんばん》に見《み》せます。")) + "</p>" +
        '<form class="panel form" id="pf">' +
        "<fieldset><legend>" + ruby(T("使《つか》う札《ふだ》")) + "</legend>" +
        '<label class="check"><input type="checkbox" checked disabled> ' + ruby(T("通常札《つうじょうふだ》 44枚《まい》")) + "</label>" +
        '<label class="check"><input type="checkbox" name="special"' + (opt.special ? " checked" : "") + "> " + ruby(T("特別札《とくべつふだ》（を・ん）2枚《まい》")) + "</label>" +
        "</fieldset>" +
        "<fieldset><legend>" + ruby(T("使《つか》う自由札《じゆうふだ》を選《えら》ぶ")) + (nFree ? ' <span class="free-count" id="freeCount"></span>' : "") + "</legend>" +
        (nFree ? '<div class="btn-row" style="margin-bottom:8px"><button type="button" class="btn btn-sm" id="freeAll">' + ruby(T("全部《ぜんぶ》選《えら》ぶ")) + '</button><button type="button" class="btn btn-sm btn-ghost" id="freeNone">' + ruby(T("全部《ぜんぶ》外《はず》す")) + "</button></div>" +
          '<div class="free-pick">' + frees.map(function (c) {
            var on = opt.freeSlots.indexOf(c.slot) !== -1;
            return '<label class="pick"><input type="checkbox" name="fs" value="' + c.slot + '"' + (on ? " checked" : "") + ">" +
              '<span class="pick-cards">' + face(c, "yomi") + face(c, "yomiBack") + face(c, "tori") + '</span><span class="pick-tick">' + ICON.check + "</span>" +
              '<span class="pick-cap">' + kanaTag(c) + esc(plain(c.title) || plain(c.country)) + "</span></label>";
          }).join("") + "</div>"
          : '<p class="hint">' + ruby(T("まだ自由札《じゆうふだ》がありません。")) + ' <a href="#/free">' + ruby(T("自由札《じゆうふだ》をつくる")) + "</a></p>") +
        "</fieldset>" +
        "<fieldset><legend>" + ruby(T("順番《じゅんばん》")) + '</legend><div class="opt-row">' +
        radio("order", "shuffle", T("シャッフル"), opt.order) + radio("order", "kana", T("あいうえお順《じゅん》"), opt.order) + "</div></fieldset>" +
        '<fieldset id="placeSet"><legend>' + ruby(T("特別札《とくべつふだ》を出《だ》すところ（シャッフルのとき）")) + '</legend><div class="opt-row">' +
        radio("place", "middle", T("途中《とちゅう》（11〜30枚目《まいめ》）"), opt.place) + radio("place", "end", T("最後《さいご》"), opt.place) + "</div></fieldset>" +
        "<fieldset><legend>" + ruby(T("話《はな》し合《あ》いタイマー")) + '</legend><div class="opt-row">' +
        radio("timer", "0", T("なし"), String(opt.timer)) + radio("timer", "60", T("1分《ぷん》"), String(opt.timer)) + radio("timer", "180", T("3分《ぷん》"), String(opt.timer)) + radio("timer", "300", T("5分《ふん》"), String(opt.timer)) + "</div></fieldset>" +
        '<label class="check"><input type="checkbox" name="auto"' + (opt.auto ? " checked" : "") + "> " + ruby(T("札《ふだ》を出《だ》したら自動《じどう》で読《よ》み上《あ》げる")) + "</label>" +
        '<div class="btn-row"><button class="btn btn-primary btn-lg" type="submit">' + ruby(T("はじめる")) + "</button></div>" +
        "</form></div>";
      root = document.createElement("div");
      root.className = "present-root game";
      main.appendChild(root);
      var f = $("#pf");
      function countFree() {
        $$(".pick", f).forEach(function (p) { p.classList.toggle("on", p.querySelector("input").checked); });
        var n = $$('input[name="fs"]:checked', f).length, el = $("#freeCount");
        if (el) el.textContent = n + " / " + frees.length + T("枚");
      }
      if ($("#freeAll")) {
        $("#freeAll").onclick = function () { $$('input[name="fs"]', f).forEach(function (x) { x.checked = true; }); countFree(); };
        $("#freeNone").onclick = function () { $$('input[name="fs"]', f).forEach(function (x) { x.checked = false; }); countFree(); };
        f.addEventListener("change", countFree); countFree();
        $$('input[name="fs"]', f).forEach(function (x) {
          x.addEventListener("focus", function () { if (x.matches(":focus-visible")) x.parentNode.classList.add("focus"); });
          x.addEventListener("blur", function () { x.parentNode.classList.remove("focus"); });
        });
      }
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        f.parentNode.remove();
        opt.special = f.special.checked;
        opt.freeSlots = $$('input[name="fs"]:checked', f).map(function (x) { return +x.value; });
        opt.order = f.order.value; opt.place = f.place.value; opt.timer = +f.timer.value; opt.auto = f.auto.checked;
        store("karuta-present", opt);
        build(); idx = 0; show();
      });
    }
    function radio(name, val, label, cur) {
      return '<label class="opt"><input type="radio" name="' + name + '" value="' + val + '"' + (val === cur ? " checked" : "") + "><span>" + ruby(label) + "</span></label>";
    }
    function build() {
      var normal = BASE.filter(function (c) { return c.type === "normal"; });
      var specials = opt.special ? BASE.filter(function (c) { return c.type === "special"; }) : [];
      var frees = freeCards().filter(function (c) { return opt.freeSlots.indexOf(c.slot) !== -1; });
      if (opt.order === "kana") { deck = normal.concat(frees, specials); return; }
      deck = shuffle(normal.concat(frees));
      /* 特別札「を」「ん」は2枚続けて出す（同じ話し合いの時間に）。最後：山札のあと／途中：11〜30枚目のどこか */
      if (opt.place === "end") { deck = deck.concat(specials); return; }
      var total = deck.length + specials.length, from = Math.min(10, Math.floor(total / 2)), to = Math.min(30, total);
      var at = Math.floor(rand(from, to - specials.length + 1));   /* 入れたあとの並びで、2枚とも 11〜30枚目に入る位置 */
      Array.prototype.splice.apply(deck, [Math.min(at, deck.length), 0].concat(specials));
    }
    function stopTimer() { clearInterval(timerId); timerId = null; }
    function fmt(s) { var m = Math.floor(Math.abs(s) / 60), r = Math.abs(s) % 60; return (s < 0 ? "−" : "") + m + ":" + (r < 10 ? "0" : "") + r; }

    function show() {
      stopTimer(); TTS.stop(); revealed = false;
      if (idx >= deck.length) return finish();
      var c = deck[idx];
      var bar = '<div class="game-bar"><span class="progress">' + (idx + 1) + " / " + deck.length + '</span><span class="grow"></span>' +
        T('<button type="button" class="btn btn-sm" data-help="present" aria-label="遊び方">？<span class="lbl"> ') + ruby(T("遊《あそ》び方《かた》")) + "</span></button>" +
        T('<button type="button" class="icon-btn" id="fsBtn" aria-label="全画面表示">') + ICON.full + "</button>" +
        '<button type="button" class="btn btn-sm btn-ghost" id="quit">' + ruby(T("終《お》わる")) + "</button></div>";
      var nav = '<div class="stage-nav"><button type="button" class="btn" id="prev"' + (idx === 0 ? " disabled" : "") + ">← " + ruby(T("前《まえ》へ")) + "</button>" +
        '<button type="button" class="btn btn-primary btn-lg" id="next">' + (idx === deck.length - 1 ? ruby(T("おしまい")) : ruby(T("次《つぎ》の札《ふだ》へ"))) + " →</button></div>";
      var body;
      if (c.type === "special") {
        var seen = deck.slice(0, idx).filter(function (x) { return x.type !== "special"; });
        body = '<div class="discuss">' +
          '<div class="stage-col"><div class="stage-card">' + face(c, "yomi") + "</div></div>" +
          '<div class="stage-col" style="align-items:stretch">' +
          '<div class="discuss-q"><p style="font-size:.95rem;color:var(--ink-soft);margin-bottom:4px">' + ruby(T("特別札《とくべつふだ》・話《はな》し合《あ》い")) + "</p>" +
          "<h2>" + kanaTag(c) + ruby(c.title) + "</h2><p>" + ruby(c.text) + "</p>" +
          '<div class="btn-row" style="margin-top:12px">' + speakBtnLabeled() + "</div></div>" +
          (opt.timer ? '<div class="panel timer"><span class="timer-display" id="td">' + fmt(opt.timer) + "</span>" +
            '<button type="button" class="btn btn-blue" id="tStart">' + ruby(T("スタート")) + '</button><button type="button" class="btn btn-ghost" id="tReset">' + ruby(T("リセット")) + "</button></div>" : "") +
          '<div class="panel"><h3 style="font-size:1rem">' + ruby(T("これまでに出《で》た札《ふだ》")) + paren(seen.length) + "</h3>" +
          (seen.length ? '<div class="seen-list">' + seen.map(function (s) {
            return '<button type="button" class="seen-item" data-id="' + s.id + '">' + face(s, "tori") + "<span>" + kanaTag(s) + ruby(s.country || "") + "</span></button>";
          }).join("") + "</div>" : "<p>" + ruby(T("まだありません。")) + "</p>") + "</div>" +
          "</div></div>";
      } else {
        body = '<div class="stage">' +
          '<div class="stage-col"><div class="stage-card">' + face(c, "yomi") + "</div>" +
          '<div class="stage-yomi">' + (c.type === "free" ? T('<span class="badge" style="background:var(--gold)">自由札</span><br>') : "") + '<span' + (c.type === "free" && c.lang ? ' lang="' + esc(c.lang.slice(0, 2)) + '"' : "") + ">" + lines(c.yomi) + "</span></div>" +
          '<div class="stage-actions">' + speakBtnLabeled() + '<button type="button" class="btn btn-blue btn-lg" id="reveal">' + ruby(T("取《と》り札《ふだ》を見《み》る")) + "</button></div></div>" +
          '<div class="stage-col"><div class="stage-card flip" id="flip"><div class="flip-inner"><div class="flip-face">' + face(c, "back") + '</div><div class="flip-face back">' + face(c, "tori") + "</div></div></div>" +
          '<div class="text-block tori stage-tori-text" id="toriText" hidden><div class="label"><span>' + ruby(c.country || "") + "</span>" + speakBtn(T("説明文を読み上げる"), 'id="sayText"') + '</div><p class="long-text">' + ruby(c.text) + "</p></div></div>" +
          "</div>";
      }
      root.innerHTML = bar + body + nav;
      wire(c);
      if (opt.auto) speakCard(c, c.type === "special" ? "text" : "yomi", $("#say"));
    }
    function speakBtnLabeled() {
      return '<button type="button" class="btn btn-lg" id="say" style="border-color:var(--red-dark);color:var(--red-dark)">' + ICON.speaker.replace("<svg", '<svg width="24" height="24"') + " " + ruby(T("読《よ》み上《あ》げ")) + "</button>";
    }
    function reveal() {
      var fl = $("#flip"); if (!fl || revealed) return;
      revealed = true; fl.classList.add("revealed");
      var t = $("#toriText"); if (t) t.hidden = false;
      var r = $("#reveal"); if (r) r.disabled = true;
    }
    function wire(c) {
      $("#next").onclick = function () { idx++; show(); };
      $("#prev").onclick = function () { if (idx > 0) { idx--; show(); } };
      $("#quit").onclick = function () { setupAgain(); };
      $("#say").onclick = function () { speakCard(c, c.type === "special" ? "text" : "yomi", $("#say")); };
      $("#fsBtn").onclick = toggleFs;
      if ($("#reveal")) $("#reveal").onclick = reveal;
      if ($("#sayText")) $("#sayText").onclick = function () { speakCard(c, "text", $("#sayText")); };
      $$(".seen-item", root).forEach(function (b) { b.onclick = function () { showDetail(findCard(b.getAttribute("data-id"))); }; });
      if ($("#tStart")) {
        timerLeft = opt.timer;
        var td = $("#td");
        $("#tStart").onclick = function () {
          if (timerId) { stopTimer(); this.innerHTML = ruby(T("再開《さいかい》")); return; }
          this.innerHTML = ruby(T("一時停止《いちじていし》"));
          var btn = this;
          timerId = setInterval(function () {
            timerLeft--; td.textContent = fmt(timerLeft); td.classList.toggle("over", timerLeft <= 0);
            if (timerLeft === 0) toast(T("時間です！"));
            if (timerLeft < -599) { stopTimer(); btn.innerHTML = ruby(T("スタート")); }
          }, 1000);
        };
        $("#tReset").onclick = function () { stopTimer(); timerLeft = opt.timer; td.textContent = fmt(timerLeft); td.classList.remove("over"); $("#tStart").innerHTML = ruby(T("スタート")); };
      }
    }
    function finish() {
      root.innerHTML = '<div class="result panel"><p class="big">' + ruby(T("おしまい")) + "</p><p>" + ruby(T("全部《ぜんぶ》で")) + deck.length + ruby(T("枚《まい》の札《ふだ》を見《み》ました。")) + "</p>" +
        '<div class="btn-row" style="justify-content:center"><button type="button" class="btn btn-primary" id="again">' + ruby(T("もう一度《いちど》")) + '</button><button type="button" class="btn" id="back">' + ruby(T("設定《せってい》にもどる")) + '</button><a class="btn btn-ghost" href="#/">' + ruby(T("ホーム")) + "</a></div></div>";
      $("#again").onclick = function () { build(); idx = 0; show(); };
      $("#back").onclick = setupAgain;
    }
    function setupAgain() { stopTimer(); TTS.stop(); exitFs(); setup(); }
    function toggleFs() {
      var d = document;
      if (d.fullscreenElement || d.webkitFullscreenElement) return exitFs();
      var el = root;
      var req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) { try { var p = req.call(el); if (p && p.catch) p.catch(function () { toast(T("全画面にできませんでした")); }); } catch (e) { toast(T("全画面にできませんでした")); } }
      else toast(T("この端末では全画面表示が使えません"));
    }
    function exitFs() {
      var d = document;
      if (d.fullscreenElement && d.exitFullscreen) d.exitFullscreen().catch(function () {});
      else if (d.webkitFullscreenElement && d.webkitExitFullscreen) d.webkitExitFullscreen();
    }
    keyHandler = function (e) {
      if (!root || !root.firstChild || !modal.hidden) return;
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (!$("#next")) return;
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); $("#next").click(); }
      else if (e.key === "ArrowLeft") { if (idx > 0) { idx--; show(); } }
      else if (e.key === "Enter" && !e.target.closest("button, a")) { reveal(); }
      else if (e.key === "s" || e.key === "S") { $("#say").click(); }
    };
    document.addEventListener("keydown", keyHandler);

    setup();

    return function () { stopTimer(); exitFs(); document.removeEventListener("keydown", keyHandler); };
  }

  /* =========================================================
     ロボット対戦
     ========================================================= */
  var LEVELS = {
    easy: { name: T("かんたん"), min: 5000, max: 8000, err: 0.15 },
    normal: { name: T("ふつう"), min: 3000, max: 5000, err: 0.08 },
    hard: { name: T("むずかしい"), min: 1500, max: 3000, err: 0.03 }
  };
  /* 1枚の流れ（ロボット対戦。みんなで対戦はサーバーの同じ時間を使う）
     読み終わり → 取る時間30秒 → だれも取れなければ5秒考えて → 再挑戦30秒（1回だけ） → 答えと説明 */
  var GRAB_MS = 30000, THINK_MS = 5000, RETRY_MS = 30000, AFTER_MS = 8000;
  function viewCpu() {
    document.title = T("ロボット対戦｜当たり前カルタ");
    var saved = store("karuta-cpu") || {};
    var opt = { count: saved.count || 10, level: saved.level || "normal", auto: saved.auto !== false };
    var S = null;            /* ゲームの状態 */
    var timers = [];
    var alive = true;
    function later(fn, ms) { var t = setTimeout(function () { if (alive) fn(); }, ms); timers.push(t); return t; }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }

    function setup() {
      clearTimers(); TTS.stop(); clearInterval(gtick); Peek.close();
      main.innerHTML = '<div class="setup">' +
        pageHead(T("ロボット対戦《たいせん》"), "cpu") +
        '<p class="lead">' + ruby(T("ロボットが読《よ》み上《あ》げる札《ふだ》に合《あ》う取《と》り札《ふだ》を、ロボットより早《はや》く取《と》ろう！ 通常札《つうじょうふだ》だけを使《つか》います。")) + "</p>" +
        '<form class="panel form" id="cf">' +
        "<fieldset><legend>" + ruby(T("札《ふだ》の数《かず》")) + '</legend><div class="opt-row opt-even opt-even4">' +
        r("count", "10", T("10枚《まい》"), "") + r("count", "20", T("20枚《まい》"), "") + r("count", "30", T("30枚《まい》"), "") + r("count", "44", T("全部《ぜんぶ》"), T("44枚《まい》")) + "</div></fieldset>" +
        "<fieldset><legend>" + ruby(T("ロボットの強《つよ》さ")) + '</legend><div class="opt-row">' +
        r("level", "easy", T("かんたん"), "") + r("level", "normal", T("ふつう"), "") + r("level", "hard", T("むずかしい"), "") + "</div></fieldset>" +

        '<label class="check"><input type="checkbox" name="auto"' + (opt.auto && TTS.supported ? " checked" : "") + (TTS.supported ? "" : " disabled") + "> " + ruby(T("札《ふだ》を自動《じどう》で読《よ》み上《あ》げる")) +
        '<small class="hint one-line" style="display:block;margin:0">' + ruby(T("オフにすると文字《もじ》だけ（")) + '<span class="ic inline">' + ICON.speaker + "</span>" + ruby(T("で読《よ》み上《あ》げ）")) + "</small></label>" +
        (TTS.supported ? "" : '<p class="notice">' + ruby(T("このブラウザは読《よ》み上《あ》げに対応《たいおう》していません。読《よ》み句《く》の文字《もじ》を見《み》て遊《あそ》んでください。")) + "</p>") +
        '<div class="btn-row"><button class="btn btn-primary btn-lg" type="submit">' + ruby(T("対戦《たいせん》スタート")) + "</button></div>" +
        "</form></div>";
      var f = $("#cf");
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        opt.count = +f.count.value; opt.level = f.level.value; opt.auto = f.auto.checked && TTS.supported;
        store("karuta-cpu", opt);
        start();
      });
      function r(name, val, label, sub) {
        var cur = String(opt[name]);
        return '<label class="opt"><input type="radio" name="' + name + '" value="' + val + '"' + (val === cur ? " checked" : "") + '><span><b class="opt-c">' + ruby(label) + (sub ? "<small>" + ruby(sub) + "</small>" : "") + "</b></span></label>";
      }
    }

    function start() {
      var normal = BASE.filter(function (c) { return c.type === "normal"; });
      var picked = shuffle(normal).slice(0, Math.min(opt.count, normal.length));
      S = { order: shuffle(picked), field: shuffle(picked), i: -1, you: 0, cpu: 0, took: {}, miss: [], hints: 0, botMiss: 0, round: null };
      main.innerHTML = '<div class="game cpu-game">' +
        '<div class="game-tools">' + sizeHTML() + T('<button type="button" class="btn btn-sm" data-help="cpu" aria-label="遊び方">？<span class="lbl"> ') + ruby(T("遊《あそ》び方《かた》")) + '</span></button><button type="button" class="btn btn-sm btn-ghost" id="quit">' + ruby(T("やめる")) + "</button></div>" +
        '<div class="gstat" id="gstat"></div>' +
        '<div class="cpu-head">' +
        T('<div class="vs" id="vs" role="group" aria-label="得点">') +
        '<div class="side you" id="sideYou"><span class="avatar" aria-hidden="true">' + ICON.person + '</span><span class="who">' + ruby(T("あなた")) + '</span><b class="pts" id="sYou" aria-live="polite">0</b><span class="lead-tag">' + ruby(T("リード")) + "</span></div>" +
        '<div class="mid"><span class="vs-badge">VS</span><span class="prog" id="prog"></span></div>' +
        T('<div class="side bot" id="sideBot"><b class="pts" id="sCpu" aria-live="polite">0</b><span class="who">ロボット</span><span class="avatar" aria-hidden="true">') + ICON.robot + '</span><span class="lead-tag">' + ruby(T("リード")) + "</span></div>" +
        "</div>" +
        '<div class="reader"><div class="mini"><div class="kcard"><img src="img/front/02.webp" alt=""></div></div><div class="reader-text no-fit" id="rText" aria-live="polite"></div>' +
        speakBtn(T("もう一度読み上げる"), 'id="again"') + "</div>" +
        '<div class="cue" id="cue"><div class="status-line" id="status" role="status"></div>' + CUE_TIME +
        '<button type="button" class="btn btn-sm" id="hint">' + ic("bulb") + ruby(T("ヒント")) + "</button></div>" +
        '<div class="timebar" aria-hidden="true"><i id="tb"></i></div>' +
        "</div>" +
        '<div id="know"></div>' +   /* 答えと解説：上に固定される所の外に置く（下の札にかぶらない） */
        '<div class="field" id="field">' + S.field.map(slotHTML).join("") + "</div></div>";
      $("#quit").onclick = function () { ask(T("対戦をやめますか？"), T("やめる")).then(function (y) { if (y && alive) setup(); }); };
      $("#again").onclick = function () { if (S.round) speakCard(S.round.card, "yomi", $("#again")); };
      $("#hint").onclick = useHint;
      bindField($("#field"), function (id) { playerTake(btnOf(id)); }, function (id) { Peek.open(id, peekCtx); });
      clearInterval(gtick); gtick = setInterval(gstat, 250);
      later(next, 400);
    }

    function status(msg, cls) { Cue.stop(); var s = $("#status"); s.className = "status-line " + (cls || ""); s.innerHTML = msg; }
    var gtick = null, stopReveal = function () {};
    function cardById(id) { return S.order.filter(function (c) { return c.id === id; })[0]; }
    function canTake(id) {
      var r = S && S.round, b = id && btnOf(id);
      return !!(r && !r.over && r.stage !== "think" && !r.youLocked && (!b || !(b.classList.contains("gone") || b.classList.contains("dim"))));
    }
    var peekCtx = {
      ids: function () { return fieldIds($("#field")); }, card: cardById, info: info, can: canTake,
      take: function (id) { playerTake(btnOf(id)); }, key: function () { return S && S.round ? S.i : -1; }
    };
    function info() {
      var r = S && S.round; if (!r) return null;
      var stage = r.over ? "over" : r.stage;
      return { prog: (S.i + 1) + " / " + S.order.length, stage: stage,
        left: stage === "grab" || stage === "think" || stage === "retry" ? Math.max(0, Math.ceil((r.stageEnd - Date.now()) / 1000)) : null,
        can: r.over ? null : r.stage === "think" ? (r.youEarly ? false : null) : !r.youLocked, why: r.youEarly ? "early" : "miss",
        score: ruby(T("あなた")) + " <b>" + fmtScore(S.you) + "</b> : <b>" + fmtScore(S.cpu) + "</b> " + ruby(T("ロボット")) };
    }
    function gstat() { var g = $("#gstat"); if (g && S && S.round) { var x = info(); g.innerHTML = gstatHTML(x); cueSync(x); } }
    /* 場の札のボタンの状態（読み上げ中：押すとフライング／取る時間：押せる／考える時間・取れない：押せない） */
    function fieldState() {
      var f = $("#field"), r = S && S.round; if (!f || !r) return;
      f.classList.toggle("is-read", !r.over && r.stage === "read" && !r.youLocked);
      f.classList.toggle("is-open", !r.over && (r.stage === "grab" || r.stage === "retry") && !r.youLocked);
      f.classList.toggle("is-think", !r.over && r.stage === "think" && !r.youEarly);
      f.classList.toggle("is-out", !r.over && r.youLocked && !(r.stage === "think" && !r.youEarly));
      $$(".take-btn", f).forEach(function (t) { t.disabled = !canTake(t.getAttribute("data-take")); });
      gstat();
    }
    /* 得点の表示：リードしている側を目立たせ、増減をアニメーションで見せる */
    function setScore(who, delta) {
      $("#sYou").textContent = fmtScore(S.you); $("#sCpu").textContent = fmtScore(S.cpu);
      $("#sideYou").classList.toggle("leading", S.you > S.cpu);
      $("#sideBot").classList.toggle("leading", S.cpu > S.you);
      if (who && delta) {
        var side = $(who === "you" ? "#sideYou" : "#sideBot");
        var pop = document.createElement("span");
        pop.className = "pop " + (delta > 0 ? "plus" : "minus");
        pop.textContent = (delta > 0 ? "+" : "−") + fmtScore(Math.abs(delta));
        side.appendChild(pop);
        side.classList.remove("hit-plus", "hit-minus"); void side.offsetWidth;
        side.classList.add(delta > 0 ? "hit-plus" : "hit-minus");
        setTimeout(function () { pop.remove(); }, 1100);
      }
    }
    function fmtScore(n) { return (Math.round(n * 10) / 10).toString(); }
    function btnOf(id) { return $('.fcard[data-id="' + id + '"]'); }
    function tbAnim(ms) {
      var tb = $("#tb"); if (!tb) return;
      tb.style.transition = "none"; tb.style.transform = "scaleX(1)";
      void tb.offsetWidth;
      if (ms) { tb.style.transition = "transform " + ms + "ms linear"; tb.style.transform = "scaleX(0)"; }
    }

    function next() {
      clearTimers();
      $$(".fcard.took-you, .fcard.took-cpu, .fcard.correct", $("#field")).forEach(function (b) { b.classList.add("gone"); b.disabled = true; b.parentNode.classList.add("is-gone"); });   /* 取られた札の枠ごと消して、空きをつめる */
      $$(".fcard", $("#field")).forEach(function (b) { b.classList.remove("dim", "wrong"); if (!b.classList.contains("gone")) b.querySelector(".mark").textContent = ""; });
      Peek.close(); $("#know").innerHTML = ""; stopReveal();
      S.i++;
      if (S.i >= S.order.length) return result();
      var c = S.order[S.i];
      S.round = { card: c, stage: "read", stageEnd: 0, over: false, youLocked: false, youEarly: false, cpuLocked: false, hint: false, readDone: false, retried: false };
      fieldState();
      $("#prog").textContent = (S.i + 1) + " / " + S.order.length;
      $(".reader .mini").innerHTML = face(c, "yomi");
      var rt = $("#rText");
      rt.innerHTML = lines(c.yomi);
      $("#hint").disabled = false;
      tbAnim(0);
      var round = S.round;
      if (opt.auto) {
        /* 読み終わり＝声が最後まで終わった ＋ 見込みの読み上げ時間もたった（「もう一度」で止めても早く取れるようにはならない） */
        var minEnd = Date.now() + readMs(c);
        Cue.reading(readMs(c));
        speakCard(c, "yomi", $("#again"), function (f) { if (round === S.round && round.stage === "read" && !round.youLocked) Cue.progress(f); }).then(function () {
          if (!alive || round !== S.round || round.over || round.readDone) return;
          later(function () { if (round === S.round && !round.over && !round.readDone) afterRead(round); }, Math.max(0, minEnd - Date.now()));
        });
      } else {
        /* 読み上げなし：読み上げと同じ見込み時間で、読み句を1文字ずつ表示。全部出たら「読み終わり」（みんなで対戦と同じ計算） */
        var rm = readMs(c);
        Cue.reading(rm, 0, true);
        stopReveal = runReveal($("#rText"), rm, 0);
        later(function () { if (round === S.round && !round.over) afterRead(round); }, rm);
      }
    }
    /* 読み終わってから CPU が動き出す（長い句でも公平に） */
    function afterRead(round) {
      round.readDone = true; stopReveal();
      if (round.over) return;
      round.stage = "grab"; round.stageEnd = Date.now() + GRAB_MS;
      if (!round.youLocked) Cue.go();   /* フライングした人には「取って！」を出さない */
      tbAnim(GRAB_MS);
      var L = LEVELS[opt.level];
      later(function () { cpuAct(round); }, rand(L.min, L.max));
      later(function () { fail(round); }, GRAB_MS);
      fieldState();
    }
    /* だれも正しい札を取れなかった：1回目は5秒考えて再挑戦、2回目は答え */
    function fail(round) {
      if (round !== S.round || round.over) return;
      if (round.retried) return timeUp(round, true);
      clearTimers();
      round.stage = "think"; round.stageEnd = Date.now() + THINK_MS;
      if (!round.youEarly) status(ruby(T("もう一度《いちど》考《かんが》えてみましょう！")), "");
      tbAnim(THINK_MS);
      later(function () { retry(round); }, THINK_MS);
      fieldState();
    }
    function retry(round) {
      if (round !== S.round || round.over) return;
      round.stage = "retry"; round.retried = true; round.stageEnd = Date.now() + RETRY_MS;
      round.youLocked = round.youEarly; round.cpuLocked = false;   /* お手つきはもう一度。フライングは取れないまま */
      if (!round.youLocked) Cue.go(true);
      tbAnim(RETRY_MS);
      var L = LEVELS[opt.level];
      later(function () { cpuAct(round); }, rand(L.min, L.max));
      later(function () { timeUp(round); }, RETRY_MS);
      fieldState();
    }
    function cpuAct(round) {
      if (round !== S.round || round.over || round.cpuLocked || (round.stage !== "grab" && round.stage !== "retry")) return;
      var L = LEVELS[opt.level];
      var left = $$(".fcard:not(.gone)", $("#field")).filter(function (b) { return b.getAttribute("data-id") !== round.card.id; });
      if (left.length && Math.random() < L.err) {
        /* ロボットのお手つき：どの札をまちがえたかは見せない（札に印もつけない） */
        S.botMiss++;
        round.cpuLocked = true;
        if (round.youLocked) fail(round);
        return;
      }
      win(round, "cpu");
    }
    function playerTake(b) {
      var round = S && S.round;
      if (!round || round.over || !b || b.classList.contains("gone") || round.stage === "think") return;
      if (round.youLocked) { toast(round.youEarly ? T("フライング！このラウンドには参加できません。") : T("お手つき！ほかのプレイヤーの回答を待ちましょう。")); return; }
      if (b.classList.contains("dim")) return;
      if (round.stage === "read") {
        /* フライング：読み終わる（「取って！」が出る）前に「札を取る」を押した。正しい札でも取れず、再挑戦もできない */
        round.youLocked = true; round.youEarly = true;
        status(ruby(T("フライング！このラウンドには参加《さんか》できません。")), "bad");
        fieldState();
        return;
      }
      if (b.getAttribute("data-id") === round.card.id) { win(round, "you"); return; }
      S.miss.push({ id: round.card.id, wrong: b.getAttribute("data-id") });   /* 終わったあとの「ふりかえり」用。対戦中は札に印をつけない */
      /* まちがえても点数は変わらない。ただし、この札はもう取れない */
      round.youLocked = true;
      status(ruby(T("お手《て》つき！ほかのプレイヤーの回答《かいとう》を待《ま》ちましょう。")), "bad");
      fieldState();
      if (round.cpuLocked) fail(round);
    }
    function win(round, who) {
      if (round.over) return;
      round.over = true; round.stage = "over"; clearTimers(); tbAnim(0); TTS.stop();
      Peek.close();
      var b = btnOf(round.card.id);
      var pts = 1;   /* 得点＝取った札の数（ヒントを使っても1枚＝1点） */
      if (who === "you") S.you += pts; else S.cpu += 1;
      var scored = who === "you" ? pts : 1;
      S.took[round.card.id] = who;
      setScore(who === "you" ? "you" : "bot", scored);
      b.classList.add(who === "you" ? "took-you" : "took-cpu");
      b.querySelector(".mark").innerHTML = "<span>" + (who === "you" ? T("あなた +") + pts : T("ロボット +1")) + "</span>";
      $("#rText").classList.remove("hidden-text");
      status(who === "you" ? ruby(T("あなたが札《ふだ》を獲得《かくとく》しました！")) : ruby(T("ロボットが札《ふだ》を獲得《かくとく》しました！")), who === "you" ? "good" : "bad");
      $("#hint").disabled = true;
      showKnow(round, who);
    }
    function timeUp(round, both) {
      if (round !== S.round || round.over) return;
      round.over = true; round.stage = "over"; clearTimers(); tbAnim(0);
      Peek.close();
      S.took[round.card.id] = "none";
      var b = btnOf(round.card.id);
      b.classList.add("correct"); b.querySelector(".mark").innerHTML = "<span>" + ruby(T("正解《せいかい》")) + "</span>";
      $("#rText").classList.remove("hidden-text");
      status(ruby(T("正解者《せいかいしゃ》はいませんでした。")), "");
      $("#hint").disabled = true;
      showKnow(round, null);
    }
    /* 答えのあと：文化の知識を見せて、6秒後（または「次の札へ」）に次へ */
    function showKnow(round, who) {
      fieldState();
      var line = who === "you" ? ruby(T("あなたが札《ふだ》を獲得《かくとく》しました！")) : who === "cpu" ? ruby(T("ロボットが札《ふだ》を獲得《かくとく》しました！")) : ruby(T("正解者《せいかいしゃ》はいませんでした。"));
      $("#know").innerHTML = knowHTML(round.card, line);   /* 正しい札の内容だけを見せる窓（次の札へは自動で進む） */
      knowFit();
      $(".know-cards").onclick = function () { showDetail(round.card); };
      later(function () { if (round === S.round) next(); }, AFTER_MS);
    }
    function useHint() {
      var round = S.round; if (!round || round.over || round.hint) return;
      round.hint = true; S.hints++; $("#hint").disabled = true;
      var wrong = shuffle($$(".fcard:not(.gone)", $("#field")).filter(function (b) { return b.getAttribute("data-id") !== round.card.id; }));
      wrong.slice(0, Math.floor(wrong.length / 2)).forEach(function (b) { b.classList.add("dim"); });
      fieldState();
      toast(T("ヒントを使いました"));
    }

    function result() {
      TTS.stop(); clearTimers(); clearInterval(gtick); Peek.close();
      var y = S.you, c = S.cpu;
      var res = y > c ? "win" : y < c ? "lose" : "draw";
      var title = { win: T("あなたの勝《か》ち！"), lose: T("ロボットの勝《か》ち…"), draw: T("引《ひ》き分《わ》け") }[res];
      var sub = { win: T("おめでとう！ ロボットに勝《か》ちました。"), lose: T("おしい！ ふりかえりで札《ふだ》をおぼえて、もう一度《いちど》挑戦《ちょうせん》しよう。"), draw: T("いい勝負《しょうぶ》！ 次《つぎ》は勝《か》ちをめざそう。") }[res];
      var tookYou = S.order.filter(function (x) { return S.took[x.id] === "you"; }).length;
      var tookBot = S.order.filter(function (x) { return S.took[x.id] === "cpu"; }).length;
      var crown = '<span class="crown" aria-hidden="true">' + ICON.crown + "</span>";
      var confetti = res === "win" ? '<div class="confetti" aria-hidden="true">' + Array.apply(null, Array(28)).map(function (_, i) {
        var colors = ["#cf613e", "#8797b3", "#faebce", "#3d3935", "#f8f5ef"];
        return '<i style="left:' + (i * 3.6 + Math.random() * 3) + "%;background:" + colors[i % 5] + ";animation-delay:" + (Math.random() * 1.2).toFixed(2) + "s;animation-duration:" + (2.2 + Math.random() * 1.6).toFixed(2) + 's"></i>';
      }).join("") + "</div>" : "";
      var missBy = {};
      S.miss.forEach(function (m) { (missBy[m.id] = missBy[m.id] || []).push(m.wrong); });
      function item(x) {
        var miss = missBy[x.id];
        return '<button type="button" class="seen-item' + (miss ? " missed" : "") + '" data-id="' + x.id + '"><div class="seen-face">' + face(x, "tori") +
          (miss ? '<span class="miss-badge">' + ruby(T("お手《て》つき")) + "</span>" : "") + "</div><span>" + kanaTag(x) + ruby(x.country) + "</span></button>";
      }
      function group(who, label) {
        var list = S.order.filter(function (x) { return S.took[x.id] === who; });
        if (!list.length) return "";
        return "<h3>" + ruby(label) + paren(list.length) + "</h3><div class=\"seen-list\">" + list.map(item).join("") + "</div>";
      }
      function missGroup() {
        var ids = Object.keys(missBy);
        if (!ids.length) return '<p class="miss-none">' + ruby(T("お手《て》つきはありませんでした。")) + "</p>";
        return '<h3 class="miss-title">' + ruby(T("まちがえた札《ふだ》")) + paren(S.miss.length + ruby(T("回《かい》"))) + '</h3><ul class="miss-list">' + ids.map(function (id) {
          var c = findCard(id);
          return "<li><b>" + ruby(T("読《よ》まれた札《ふだ》")) + (EN ? ":</b> " : "：</b>") + kanaTag(c) + ruby(c.country) + paren(ruby(c.title)) + "<br><span class=\"miss-wrong\">× " +
            missBy[id].map(function (w) { var d = findCard(w); return kanaTag(d) + ruby(d.country); }).join(EN ? ", " : "、") + " " + ruby(T("を取《と》ってしまった")) + "</span></li>";
        }).join("") + "</ul>";
      }
      main.innerHTML = '<div class="result ' + res + '">' +
        '<div class="result-banner">' + confetti +
        '<p class="result-mark" aria-hidden="true">' + { win: "WIN", lose: "LOSE", draw: "DRAW" }[res] + "</p>" +
        '<p class="big">' + ruby(title) + '</p><p class="result-sub">' + ruby(sub) + "</p>" +
        '<div class="vs vs-final">' +
        '<div class="side you' + (res === "win" ? " winner" : res === "lose" ? " loser" : "") + '">' + (res === "win" ? crown : "") + '<span class="avatar" aria-hidden="true">' + ICON.person + '</span>' + '<span class="who">' + ruby(T("あなた")) + '</span><b class="pts">' + fmtScore(y) + "</b></div>" +
        '<div class="mid"><span class="vs-badge">VS</span></div>' +
        '<div class="side bot' + (res === "lose" ? " winner" : res === "win" ? " loser" : "") + '">' + (res === "lose" ? crown : "") + '<b class="pts">' + fmtScore(c) + T('</b><span class="who">ロボット</span>') + '<span class="avatar" aria-hidden="true">' + ICON.robot + '</span>' + "</div>" +
        "</div>" +
        '<ul class="result-stats">' +
        "<li><span>" + ruby(T("取《と》った札《ふだ》")) + "</span><b>" + tookYou + " : " + tookBot + "</b></li>" +
        "<li><span>" + ruby(T("お手《て》つき")) + "</span><b>" + S.miss.length + " : " + S.botMiss + "</b></li>" +
        "<li><span>" + ruby(T("ヒント")) + "</span><b>" + S.hints + ruby(T("回《かい》")) + "</b></li></ul>" +
        "</div>" +
        '<div class="btn-row" style="justify-content:center"><button type="button" class="btn btn-primary" id="again2">' + ruby(T("もう一度《いちど》")) + '</button><button type="button" class="btn" id="setup2">' + ruby(T("設定《せってい》を変《か》える")) + '</button><a class="btn btn-ghost" href="#/">' + ruby(T("ホーム")) + "</a></div>" +
        '<div class="review panel"><h2 class="section-title">' + ruby(T("ふりかえり")) + "</h2><p class=\"lead\">" + ruby(T("札《ふだ》を押《お》すと、文化《ぶんか》の説明《せつめい》が読《よ》めます。")) + "</p>" +
        missGroup() + group("you", T("あなたが取《と》った札《ふだ》")) + group("cpu", T("ロボットが取《と》った札《ふだ》")) + group("none", T("だれも取《と》れなかった札《ふだ》")) +
        "</div></div>";
      $("#again2").onclick = start;
      $("#setup2").onclick = setup;
      $$(".seen-item").forEach(function (b) { b.onclick = function () { showDetail(findCard(b.getAttribute("data-id"))); }; });
      S.round = null;
    }

    setup();
    return function () { alive = false; clearTimers(); Cue.stop(); clearInterval(gtick); Peek.close(); };
  }

  /* =========================================================
     自由札をつくる
     ========================================================= */
  var GOJUON = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん".split("");
  var DAKUON = "がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ".split("");
  var LANGS = [["ja-JP", EN ? "Japanese (日本語)" : ZH ? "日语（日本語）" : "日本語"], ["en-US", ZH ? "英语（English）" : "English"], ["zh-CN", EN ? "Chinese (中文)" : "中文"], ["ko-KR", EN ? "Korean (한국어)" : ZH ? "韩语（한국어）" : "한국어"], ["", T("その他（端末の設定）")]];

  function viewFree() {
    document.title = T("自由札をつくる｜当たり前カルタ");
    function list() {
      var raw = freeRaw();
      var by = {}; raw.forEach(function (f) { if (f) by[f.slot] = f; });
      main.innerHTML = pageHead(T("自由札《じゆうふだ》をつくる"), "free") +
        '<p class="lead">' + ruby(T("自分《じぶん》の国《くに》や地域《ちいき》の「当《あ》たり前《まえ》」を札《ふだ》にしよう。最大《さいだい》5組《くみ》までつくれます。")) + "</p>" +
        '<div class="slots">' + [1, 2, 3, 4, 5].map(function (n) {
          var f = by[n];
          if (!f) return '<button type="button" class="slot" data-slot="' + n + '"><div class="empty"><b>＋</b>' + ruby(T("自由札《じゆうふだ》")) + " " + n + "</div><span class=\"cap\">" + ruby(T("空《あ》き")) + "</span></button>";
          var c = freeCards().filter(function (x) { return x.slot === n; })[0];
          return '<button type="button" class="slot" data-slot="' + n + '">' + face(c, "yomi") + '<span class="cap">' + kanaTag(c) + esc(plain(c.title) || T("（タイトルなし）")) + "</span></button>";
        }).join("") + "</div>" +
        '<div class="section panel"><h2 class="section-title">' + ruby(T("保存《ほぞん》と引《ひ》っ越《こ》し")) + "</h2>" +
        "<p>" + ruby(T("自由札《じゆうふだ》はこの端末《たんまつ》のブラウザに保存《ほぞん》されます。ほかの端末《たんまつ》や先生《せんせい》に渡《わた》すときは、ファイルに書《か》き出《だ》してください。")) + "</p>" +
        '<div class="btn-row"><button type="button" class="btn" id="exp"' + (raw.length ? "" : " disabled") + ">" + ic("download") + ruby(T("ファイルに書《か》き出《だ》す")) + "</button>" +
        '<label class="btn" for="imp" tabindex="0" id="impLabel">' + ic("upload") + ruby(T("ファイルから読《よ》み込《こ》む")) + '</label><input type="file" id="imp" accept=".json,application/json" style="position:absolute;width:1px;height:1px;opacity:0">' +
        '<button type="button" class="btn" id="impPaste">' + ruby(T("貼《は》り付《つ》けて読《よ》み込《こ》む")) + "</button>" + "</div></div>";
      $$(".slot").forEach(function (b) { b.onclick = function () { edit(+b.getAttribute("data-slot")); }; });
      $("#exp").onclick = exportFree;
      $("#imp").onchange = importFree;
      $("#impPaste").onclick = importPaste;
      $("#impLabel").onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#imp").click(); } };
    }

    function edit(slot) {
      var raw = freeRaw();
      var cur = raw.filter(function (f) { return f && f.slot === slot; })[0] || { slot: slot, kana: "", country: "", title: "", yomi: "", text: "", lang: EN ? "en-US" : ZH ? "zh-CN" : "ja-JP", image: "" };   /* 新しい自由札の朗読の言語：画面の言語に合わせる */
      var d = JSON.parse(JSON.stringify(cur));
      var used = {}; raw.forEach(function (f) { if (f && f.slot !== slot && f.kana) used[f.kana] = f.slot; });
      var yl = String(d.yomi || "").split("/");
      var kanaTab = DAKUON.indexOf(d.kana) !== -1 ? "daku" : "sei";

      main.innerHTML = pageHead(T("自由札《じゆうふだ》 ") + slot, "free") +
        '<div class="editor"><form class="panel form" id="ef" novalidate>' +
        "<div><span class=\"field-label\" id=\"kanaLbl\">" + ruby(T("① ひらがなを選《えら》ぶ")) + " <small style=\"color:var(--red)\">" + ruby(T("必須《ひっす》")) + "</small></span>" +
        '<div class="kana-tabs"><button type="button" class="chip" data-kt="sei">' + ruby(T("清音《せいおん》")) + '</button><button type="button" class="chip" data-kt="daku">' + ruby(T("濁音《だくおん》・半濁音《はんだくおん》")) + "</button></div>" +
        '<div class="kana-grid" id="kg" role="group" aria-labelledby="kanaLbl"></div>' +
        '<p class="hint">' + ruby(T("線《せん》が引《ひ》いてある字《じ》は、ほかの自由札《じゆうふだ》が使《つか》っています。")) + "</p></div>" +
        '<div><label class="field-label" for="fLang">' + ruby(T("② 書《か》く言葉《ことば》（読《よ》み上《あ》げの声《こえ》）")) + '</label><select class="select" id="fLang">' +
        LANGS.map(function (l) { return '<option value="' + l[0] + '"' + (l[0] === (d.lang == null ? "ja-JP" : d.lang) ? " selected" : "") + ">" + l[1] + "</option>"; }).join("") + "</select></div>" +
        '<div><label class="field-label" for="fCountry">' + ruby(T("③ 国《くに》・地域《ちいき》")) + '</label><input class="input" id="fCountry" maxlength="60" value="' + esc(d.country) + T('" placeholder="例：中国《ちゅうごく》"></div>') +
        '<div><label class="field-label" for="fTitle">' + ruby(T("④ タイトル")) + '</label><input class="input" id="fTitle" maxlength="80" value="' + esc(d.title) + T('" placeholder="例：春節《しゅんせつ》の爆竹《ばくちく》"></div>') +
        '<div><span class="field-label">' + ruby(T("⑤ 読《よ》み句《く》（3行《ぎょう》まで）")) + ' <small style="color:var(--red)">' + ruby(T("必須《ひっす》")) + "</small></span>" +
        [0, 1, 2].map(function (i) { return '<input class="input" style="margin-bottom:6px" id="fY' + i + '" maxlength="48" value="' + esc(yl[i] || "") + T('" aria-label="読み句 ') + (i + 1) + T('行目">'); }).join("") +
        '<p class="hint">' + ruby(T("1行目《ぎょうめ》は、選《えら》んだひらがなで始《はじ》めましょう。")) + "</p></div>" +
        '<div><label class="field-label" for="fText">' + ruby(T("⑥ 説明《せつめい》（取《と》り札《ふだ》）")) + '</label><textarea class="textarea" id="fText" maxlength="400">' + esc(d.text) + "</textarea>" +
        '<p class="hint">' + ruby(T("漢字《かんじ》に読《よ》みを付《つ》けるときは")) + T(" <b>漢字《かんじ》</b> ") + ruby(T("のように書《か》きます。例《れい》：")) + T("<b>春節《しゅんせつ》</b> → ") + ruby(T("春節《しゅんせつ》")) + "</p></div>" +
        '<div><span class="field-label">' + ruby(T("⑦ 絵《え》・写真《しゃしん》")) + '</span><div class="upload">' +
        '<label class="btn" for="fImg" tabindex="0" id="imgLabel">' + ic("image") + ruby(T("画像《がぞう》を選《えら》ぶ")) + '</label><input type="file" id="fImg" accept="image/*">' +
        '<button type="button" class="btn btn-sm" id="imgCrop"' + (d.image ? "" : " hidden") + ">" + ic("scissors") + ruby(T("切《き》り取《と》りを直《なお》す")) + "</button>" +
        '<button type="button" class="btn btn-ghost btn-sm" id="imgDel"' + (d.image ? "" : " hidden") + ">" + ruby(T("画像《がぞう》を消《け》す")) + "</button></div>" +
        '<p class="hint">' + ruby(T("選《えら》んだあと、ドラッグで位置《いち》を動《うご》かし、拡大《かくだい》・回転《かいてん》して切《き》り取《と》れます。")) + "</p></div>" +
        '<div class="btn-row"><button type="submit" class="btn btn-primary btn-lg">' + ruby(T("保存《ほぞん》する")) + "</button>" +
        '<button type="button" class="btn" id="tryRead">' + ICON.speaker.replace("<svg", '<svg width="20" height="20"') + " " + ruby(T("試《ため》しに読《よ》む")) + "</button>" +
        '<button type="button" class="btn btn-ghost" id="cancel">' + ruby(T("もどる")) + "</button>" +
        (cur.kana ? '<button type="button" class="btn btn-ghost" id="del" style="color:var(--red-dark)">' + ruby(T("削除《さくじょ》")) + "</button>" : "") +
        "</div></form>" +
        '<div class="editor-preview"><div class="panel"><h2 class="section-title" style="font-size:1.05rem">' + ruby(T("プレビュー")) + '</h2><div class="preview-cards" id="pv"></div></div></div></div>';

      $$("input[placeholder]", main).forEach(function (i) { i.placeholder = plain(i.placeholder); });

      function drawKana() {
        var set = kanaTab === "daku" ? DAKUON : GOJUON;
        $$("[data-kt]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-kt") === kanaTab); });
        $("#kg").innerHTML = set.map(function (k) {
          var u = used[k];
          return '<button type="button" class="kana-btn" data-k="' + k + '" aria-pressed="' + (d.kana === k) + '"' + (u ? " disabled aria-label=\"" + mark(k) + T("（自由札") + u + T("で使用中）\"") : "") + ">" + (INTL ? '<span class="kb-code">' + code(k) + '</span><span class="kb-kana" lang="ja">' + k + "</span>" : k) + "</button>";
        }).join("");
      }
      function collect() {
        d.lang = $("#fLang").value; d.country = $("#fCountry").value.trim(); d.title = $("#fTitle").value.trim();
        d.yomi = [0, 1, 2].map(function (i) { return $("#fY" + i).value.trim().replace(/\//g, "／"); }).filter(Boolean).join("/");
        d.text = $("#fText").value.trim();
      }
      function preview() {
        collect();
        var c = { id: "F" + slot, slot: slot, kana: d.kana || "？", country: d.country, title: d.title, yomi: d.yomi, text: d.text, lang: d.lang, image: d.image, type: "free" };
        $("#pv").innerHTML = "<figure>" + face(c, "yomi") + T("<figcaption>読み札</figcaption></figure><figure>") + face(c, "yomiBack") + T("<figcaption>読み札（裏）</figcaption></figure><figure>") + face(c, "tori") + T("<figcaption>取り札</figcaption></figure>");
      }
      drawKana(); preview();
      $$("[data-kt]").forEach(function (b) { b.onclick = function () { kanaTab = b.getAttribute("data-kt"); drawKana(); }; });
      $("#kg").onclick = function (e) { var b = e.target.closest("[data-k]"); if (!b || b.disabled) return; d.kana = b.getAttribute("data-k"); drawKana(); preview(); };
      $("#ef").addEventListener("input", preview);
      $("#fLang").onchange = preview;
      $("#imgLabel").onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#fImg").click(); } };
      var lastSrc = null;   /* 切り取りをやり直すための元の画像（この画面にいる間だけ） */
      function crop(src) {
        cropImage(src).then(function (url) {
          if (!url) return;
          d.image = url; $("#imgDel").hidden = false; $("#imgCrop").hidden = false; preview();
        });
      }
      $("#fImg").onchange = function () {
        var file = this.files && this.files[0]; this.value = "";
        if (!file) return;
        if (!/^image\//.test(file.type)) { toast(T("画像ファイルを選んでください")); return; }
        loadImage(file).then(function (img) { lastSrc = img; crop(img); })
          .catch(function () { toast(T("画像を読み込めませんでした（HEIC は JPEG に変えてください）"), 3800); });
      };
      $("#imgCrop").onclick = function () {
        if (lastSrc) return crop(lastSrc);
        if (!d.image) return;
        var im = new Image(); im.onload = function () { lastSrc = im; crop(im); }; im.src = d.image;
      };
      $("#imgDel").onclick = function () { d.image = ""; lastSrc = null; this.hidden = true; $("#imgCrop").hidden = true; preview(); };
      $("#tryRead").onclick = function () { collect(); TTS.speak(speechText(d.yomi), { btn: null, lang: d.lang }); };
      $("#cancel").onclick = list;
      if ($("#del")) $("#del").onclick = function () {
        ask(T("この自由札を削除しますか？"), T("削除する")).then(function (y) {
          if (!y) return;
          store(FREE_KEY, freeRaw().filter(function (f) { return f && f.slot !== slot; }));
          toast(T("削除しました")); list();
        });
      };
      $("#ef").addEventListener("submit", function (e) {
        e.preventDefault(); collect();
        if (!d.kana) { toast(T("ひらがなを選んでください")); $("#kg button:not(:disabled)").focus(); return; }
        if (!d.yomi) { toast(T("読み句を書いてください")); $("#fY0").focus(); return; }
        var all = freeRaw().filter(function (f) { return f && f.slot !== slot; });
        if (all.some(function (f) { return f.kana === d.kana; })) { toast(T("そのひらがなは、ほかの自由札が使っています")); return; }
        all.push(d);
        if (!store(FREE_KEY, all)) { toast(T("保存できませんでした。画像を小さくするか、プライベートモードをやめてください"), 4200); return; }
        toast(T("保存しました")); list();
      });
    }

    /* 書き出し：ファイル保存と、コピー（ファイル保存ができない画面でも使える）の両方を用意 */
    function exportFree() {
      var json = JSON.stringify({ app: "atarimae-karuta", version: 1, free: freeRaw() });
      openModal('<div class="io"><h2 id="modalTitle" style="font-size:1.2rem">' + ruby(T("自由札《じゆうふだ》を書《か》き出《だ》す")) + "</h2>" +
        "<ol class=\"io-steps\"><li>" + ruby(T("「ファイルに保存《ほぞん》」を押《お》すと jiyufuda.json が保存《ほぞん》されます。")) + "</li>" +
        "<li>" + ruby(T("保存《ほぞん》できないとき（プレビュー画面《がめん》など）は「コピー」を押《お》して、メモ帳《ちょう》やメール、LINEなどに貼《は》り付《つ》けて保存《ほぞん》してください。")) + "</li></ol>" +
        '<div class="btn-row"><button type="button" class="btn btn-primary" id="ioSave">' + ic("download") + ruby(T("ファイルに保存《ほぞん》")) + '</button>' +
        '<button type="button" class="btn btn-blue" id="ioCopy">' + ruby(T("コピー")) + "</button></div>" +
        '<label class="field-label" for="ioText" style="margin-top:14px">' + ruby(T("書《か》き出《だ》したデータ")) + ' <small class="hint">（' + Math.ceil(json.length / 1024) + " KB）</small></label>" +
        '<textarea class="textarea io-text" id="ioText" readonly>' + esc(json) + "</textarea></div>");
      $("#ioSave").onclick = function () {
        try {
          var blob = new Blob([json], { type: "application/json" });
          var a = document.createElement("a");
          a.href = URL.createObjectURL(blob); a.download = "jiyufuda.json";
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
          toast(T("保存を始めました。保存されないときは「コピー」を使ってください"), 4200);
        } catch (e) { toast(T("この画面ではファイルに保存できません。「コピー」を使ってください"), 4200); }
      };
      $("#ioCopy").onclick = function () {
        var ta = $("#ioText");
        function fallback() {
          ta.focus(); ta.select(); ta.setSelectionRange(0, json.length);
          var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
          toast(ok ? T("コピーしました") : T("文字を全部選びました。長押し（右クリック）でコピーしてください"), 4200);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(json).then(function () { toast(T("コピーしました")); }, fallback);
        } else fallback();
      };
    }

    /* 読み込み：ファイル、または貼り付けた文字から */
    function importText(text) {
      try {
        var data = JSON.parse(String(text || "").trim());
        var arr = (data && data.free) || [];
        var seen = {};
        var clean = arr.filter(function (f) {
          if (!f || !(f.slot >= 1 && f.slot <= 5) || typeof f.kana !== "string" || seen[f.kana] || seen["s" + f.slot]) return false;
          seen[f.kana] = 1; seen["s" + f.slot] = 1;
          ["country", "title", "yomi", "text", "lang"].forEach(function (k) { if (f[k] != null && typeof f[k] !== "string") f[k] = ""; });
          if (f.image && !/^data:image\/(jpeg|png|webp);base64,/.test(f.image)) f.image = "";
          return true;
        });
        if (!clean.length) throw new Error();
        var save = function () {
          if (!store(FREE_KEY, clean)) { toast(T("保存できませんでした"), 3800); return; }
          closeModal(); toast(T("読み込みました（") + clean.length + T("枚）")); list();
        };
        if (freeRaw().length) ask(T("今の自由札を、読み込んだ札で置きかえますか？"), T("置きかえる")).then(function (y) { if (y) save(); });
        else save();
        return true;
      } catch (e) { toast(T("読み込めませんでした。書き出したデータか確かめてください"), 3800); return false; }
    }
    function importFree() {
      var file = this.files && this.files[0]; this.value = "";
      if (!file) return;
      var rd = new FileReader();
      rd.onload = function () { importText(rd.result); };
      rd.readAsText(file);
    }
    function importPaste() {
      openModal('<div class="io"><h2 id="modalTitle" style="font-size:1.2rem">' + ruby(T("貼《は》り付《つ》けて読《よ》み込《こ》む")) + "</h2>" +
        "<p>" + ruby(T("「コピー」で書《か》き出《だ》したデータを、下《した》に貼《は》り付《つ》けてください。")) + "</p>" +
        '<textarea class="textarea io-text" id="ioPaste" placeholder="{&quot;app&quot;:&quot;atarimae-karuta&quot;, ...}"></textarea>' +
        '<div class="btn-row" style="margin-top:12px"><button type="button" class="btn btn-primary" id="ioLoad">' + ic("upload") + ruby(T("読《よ》み込《こ》む")) + "</button></div></div>");
      $("#ioLoad").onclick = function () {
        var t = $("#ioPaste").value;
        if (!t.trim()) { toast(T("データを貼り付けてください")); return; }
        importText(t);
      };
    }
    list();
  }

  /* 画像ファイルを読み込む */
  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(); };
      img.src = url;
    });
  }

  /* 写真を自由に切り取る（ドラッグで移動・拡大・回転）。札の絵の部分（2:3）に合わせる */
  var OUT_W = 480, OUT_H = 720;
  function cropImage(srcImg) {
    return new Promise(function (resolve) {
      var done = false;
      openModal(
        '<div class="cropper"><h2 id="modalTitle" style="font-size:1.15rem">' + ruby(T("写真《しゃしん》を切《き》り取《と》る")) + "</h2>" +
        '<p class="hint" style="margin:-4px 0 10px">' + ruby(T("ドラッグで位置《いち》を動《うご》かし、スライダー（または2本指《ほんゆび》・マウスホイール）で拡大《かくだい》します。")) + "</p>" +
        '<div class="crop-stage"><div class="crop-view" id="cv"><canvas id="cc"></canvas><div class="crop-frame" aria-hidden="true"></div></div></div>' +
        T('<div class="crop-tools"><label class="crop-zoom"><span aria-hidden="true">－</span><input type="range" id="cz" min="1" max="4" step="0.01" value="1" aria-label="拡大"><span aria-hidden="true">＋</span></label>') +
        '<button type="button" class="btn btn-sm" id="crot">' + ic("rotate") + ruby(T("回転《かいてん》")) + '</button><button type="button" class="btn btn-sm btn-ghost" id="creset">' + ruby(T("元《もと》に戻《もど》す")) + "</button></div>" +
        '<div class="btn-row" style="margin-top:14px"><button type="button" class="btn btn-primary" id="cok">' + ruby(T("この形《かたち》で決定《けってい》")) + '</button><button type="button" class="btn" id="cng">' + ruby(T("やめる")) + "</button></div></div>",
        { onClose: function () { if (!done) resolve(null); } });

      var view = $("#cv"), cv = $("#cc"), ctx = cv.getContext("2d"), zoomEl = $("#cz");
      var src = srcImg, rot = 0;            /* 回転済みの元画像 */
      var VW, VH, base, zoom = 1, ox = 0, oy = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
      function iw() { return src.naturalWidth || src.width; }
      function ih() { return src.naturalHeight || src.height; }
      function rotated() {
        if (!rot) return srcImg;
        var w = srcImg.naturalWidth, h = srcImg.naturalHeight, c = document.createElement("canvas");
        var side = rot % 180 !== 0;
        c.width = side ? h : w; c.height = side ? w : h;
        var x = c.getContext("2d"); x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 180); x.drawImage(srcImg, -w / 2, -h / 2);
        return c;
      }
      function layout(reset) {
        VW = view.clientWidth; VH = view.clientHeight;
        cv.width = Math.round(VW * dpr); cv.height = Math.round(VH * dpr);
        base = Math.max(VW / iw(), VH / ih());
        if (reset) { zoom = 1; zoomEl.value = 1; var sc = base; ox = (VW - iw() * sc) / 2; oy = (VH - ih() * sc) / 2; }
        clamp(); draw();
      }
      function sc() { return base * zoom; }
      function clamp() {
        var w = iw() * sc(), h = ih() * sc();
        ox = Math.min(0, Math.max(VW - w, ox)); oy = Math.min(0, Math.max(VH - h, oy));
      }
      function draw() {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = "#f8f5ef"; ctx.fillRect(0, 0, VW, VH);
        ctx.drawImage(src, ox, oy, iw() * sc(), ih() * sc());
      }
      function setZoom(z, cx, cy) {
        z = Math.max(1, Math.min(4, z));
        if (cx == null) { cx = VW / 2; cy = VH / 2; }
        var px = (cx - ox) / sc(), py = (cy - oy) / sc();
        zoom = z; zoomEl.value = z;
        ox = cx - px * sc(); oy = cy - py * sc();
        clamp(); draw();
      }
      zoomEl.addEventListener("input", function () { setZoom(+zoomEl.value); });
      view.addEventListener("wheel", function (e) {
        e.preventDefault();
        var r = view.getBoundingClientRect();
        setZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), e.clientX - r.left, e.clientY - r.top);
      }, { passive: false });

      /* ドラッグ・ピンチ（ポインターイベント） */
      var pts = {}, last = null, pinch = null;
      function list() { return Object.keys(pts).map(function (k) { return pts[k]; }); }
      view.addEventListener("pointerdown", function (e) {
        view.setPointerCapture(e.pointerId); pts[e.pointerId] = { x: e.clientX, y: e.clientY };
        var p = list();
        if (p.length === 2) pinch = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), z: zoom };
        last = { x: e.clientX, y: e.clientY };
      });
      view.addEventListener("pointermove", function (e) {
        if (!pts[e.pointerId]) return;
        pts[e.pointerId] = { x: e.clientX, y: e.clientY };
        var p = list();
        if (p.length >= 2 && pinch) {
          var r = view.getBoundingClientRect(), d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
          setZoom(pinch.z * d / pinch.d, (p[0].x + p[1].x) / 2 - r.left, (p[0].y + p[1].y) / 2 - r.top);
          return;
        }
        if (last) { ox += e.clientX - last.x; oy += e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; clamp(); draw(); }
      });
      function up(e) { delete pts[e.pointerId]; if (list().length < 2) pinch = null; var p = list(); last = p.length ? { x: p[0].x, y: p[0].y } : null; }
      view.addEventListener("pointerup", up); view.addEventListener("pointercancel", up);
      /* 矢印キーでも動かせる */
      view.tabIndex = 0;
      view.addEventListener("keydown", function (e) {
        var m = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key];
        if (m) { e.preventDefault(); ox += m[0]; oy += m[1]; clamp(); draw(); }
        if (e.key === "+" || e.key === "=") setZoom(zoom * 1.1);
        if (e.key === "-") setZoom(zoom / 1.1);
      });

      $("#crot").onclick = function () { rot = (rot + 90) % 360; src = rotated(); layout(true); };
      $("#creset").onclick = function () { rot = 0; src = srcImg; layout(true); };
      $("#cng").onclick = function () { closeModal(); };
      $("#cok").onclick = function () {
        var out = document.createElement("canvas"); out.width = OUT_W; out.height = OUT_H;
        var k = OUT_W / VW, o = out.getContext("2d");
        o.fillStyle = "#f8f5ef"; o.fillRect(0, 0, OUT_W, OUT_H);
        o.imageSmoothingQuality = "high";
        o.drawImage(src, ox * k, oy * k, iw() * sc() * k, ih() * sc() * k);
        var url; try { url = out.toDataURL("image/jpeg", 0.82); } catch (e) { url = null; }
        done = true; closeModal(); resolve(url);
      };
      var ro = new ResizeObserver(function () { var cx = VW ? (VW / 2 - ox) / sc() : null, cy = VH ? (VH / 2 - oy) / sc() : null; layout(!VW); if (cx != null) { ox = VW / 2 - cx * sc(); oy = VH / 2 - cy * sc(); clamp(); draw(); } });
      ro.observe(view);
      requestAnimationFrame(function () { layout(true); });
    });
  }


  /* =========================================================
     みんなで対戦（オンライン・2〜6人）
     サーバー：Cloudflare Worker + Durable Object（worker/）
     ========================================================= */
  var SPECIAL_IDS = ["45", "46"];
  function myPid() {
    var p = store("karuta-pid");
    if (!p) {
      p = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
      store("karuta-pid", p);
    }
    return p;
  }
  function myName() { return store("karuta-name") || ""; }
  /* iPhone などは、ボタンを押したときに一度声を出しておかないと後で読み上げられない */
  function unlockSpeech() {
    try { if (window.speechSynthesis) { var u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } } catch (e) {}
  }
  function avatar(color, cls) {
    return '<span class="mp-avatar ' + (cls || "") + '" style="--pc:' + esc(color) + '" aria-hidden="true">' + ICON.person + "</span>";
  }
  function serverOk() {
    return fetch("api/new", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(); return r.json();
    }).then(function (j) { if (!j || !j.code) throw new Error(); return j.code; });
  }

  /* ---------- 入口：部屋をつくる／コードで入る ---------- */
  function viewOnline() {
    document.title = T("みんなで対戦｜当たり前カルタ");
    main.innerHTML = '<div class="setup">' + pageHead(T("みんなで対戦《たいせん》"), "online") +
      '<p class="lead one-line">' + ruby(T("招待《しょうたい》リンクを共有《きょうゆう》して、2〜6人《にん》で対戦《たいせん》できます。")) + "</p>" +
      '<div class="notice" id="noServer" hidden>' + ruby(T("この画面《がめん》ではオンライン対戦《たいせん》が使《つか》えません。Cloudflare に公開《こうかい》したサイト（またはローカルサーバー）で開《ひら》いてください。")) + "</div>" +
      T('<div class="entry-grid" role="group" aria-label="えらぶ">') +
      '<button type="button" class="entry-card" data-entry="make" aria-pressed="false"><span class="mode-icon" style="background:var(--red)" aria-hidden="true">' + ICON.users + "</span>" +
      "<h3>" + ruby(T("ルームを作《つく》る")) + "</h3><p class=\"one-line\">" + ruby(T("ルームを作《つく》って、招待《しょうたい》リンクを送《おく》ります。")) + "</p></button>" +
      '<button type="button" class="entry-card" data-entry="join" aria-pressed="false"><span class="mode-icon" style="background:var(--blue)" aria-hidden="true">' + ICON.upload.replace("M12 20V9M7 13.5l5-5 5 5M5 4h14", "M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M14 8l4 4-4 4M18 12H9") + "</span>" +
      "<h3>" + ruby(T("ルームに参加《さんか》する")) + "</h3><p class=\"one-line\">" + ruby(T("招待《しょうたい》リンクかルームコードで入《はい》ります。")) + "</p></button>" +
      "</div>" +
      '<form class="panel form" id="entryForm" hidden></form></div>';
    var mode = null;
    function show(m) {
      mode = m;
      $$("[data-entry]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-entry") === m); });
      var f = $("#entryForm"); f.hidden = false;
      f.innerHTML = '<h2 class="section-title">' + ruby(m === "make" ? T("ルームを作《つく》る") : T("ルームに参加《さんか》する")) + "</h2>" +
        '<div><label class="field-label" for="nName">' + ruby(T("あなたの名前《なまえ》")) + '</label><input class="input" id="nName" maxlength="12" autocomplete="nickname" value="' + esc(myName()) + T('" placeholder="例：ゆい"></div>') +
        (m === "join" ? '<div><label class="field-label" for="jCode">' + ruby(T("招待《しょうたい》リンク または ルームコード")) + T('</label><input class="input" id="jCode" autocomplete="off" autocapitalize="characters" placeholder="https://…/#/room/K7MPQ または K7MPQ"></div>') : "") +
        '<div class="btn-row"><button type="submit" class="btn ' + (m === "make" ? "btn-primary" : "btn-blue") + ' btn-lg" id="entryGo">' + ruby(m === "make" ? T("ルームを作《つく》る") : T("参加《さんか》する")) + "</button></div>" +
        (m === "join" ? '<p class="hint">' + ruby(T("招待《しょうたい》リンクを直接《ちょくせつ》開《ひら》いた場合《ばあい》は、そのまま名前《なまえ》を入《い》れるだけで参加《さんか》できます。")) + "</p>" : '<p class="hint">' + ruby(T("作《つく》ったあと、招待《しょうたい》リンクをコピーして送《おく》れます（最大《さいだい》6人《にん》）。")) + "</p>");
      setTimeout(function () { var el = m === "join" && myName() ? $("#jCode") : $("#nName"); if (el) el.focus(); }, 40);
      f.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    $$("[data-entry]").forEach(function (b) { b.onclick = function () { show(b.getAttribute("data-entry")); }; });
    $("#entryForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var n = $("#nName").value.trim().slice(0, 12);
      if (!n) { toast(T("名前を入れてください")); $("#nName").focus(); return; }
      store("karuta-name", n);
      unlockSpeech();
      if (mode === "make") {
        var b = $("#entryGo"); b.disabled = true;
        serverOk().then(function (code) { location.hash = "#/room/" + code; })
          .catch(function () { $("#noServer").hidden = false; b.disabled = false; toast(T("サーバーにつながりません")); });
        return;
      }
      var raw = $("#jCode").value.trim();
      var m2 = raw.match(/room\/([A-Za-z0-9]{4,8})/) || raw.toUpperCase().replace(/[^A-Z0-9]/g, "").match(/^([A-Z0-9]{4,8})$/);
      if (!m2) { toast(T("招待リンクかルームコードを確かめてください"), 3200); $("#jCode").focus(); return; }
      location.hash = "#/room/" + m2[1].toUpperCase();
    });
    serverOk().catch(function () { $("#noServer").hidden = false; });
  }

  /* ---------- 部屋 ---------- */
  function viewRoom(code) {
    code = String(code || "").toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(code)) { location.hash = "#/online"; return; }
    document.title = T("ルーム ") + code + T("｜当たり前カルタ");
    var pid = myPid();
    var ws = null, alive = true, retry = 0, retryTimer = null, S = null, freeMap = {};
    var lastRound = null, lastPhase = null, spoken = null, offset = 0, tick = null, flashT = {};
    var cueTimer = null, talkTick = null, gtick = null, lastStage = null, sentKey = null, sentAt = 0, stopReveal = function () {};
    /* 札を大きく見る窓に渡すもの（名前を入れる画面で先に return するので、ここで用意しておく） */
    var peekCtx = {
      ids: function () { return fieldIds($("#field")); }, card: cardOf, info: mpInfo, can: mpCan, take: mpTake,
      key: function () { return S && S.round && S.phase === "play" ? S.round.id + ":" + S.round.n : "-"; }
    };

    if (!myName()) return askName();
    connect();

    function askName() {
      main.innerHTML = '<div class="setup">' + pageHead(T("みんなで対戦《たいせん》"), "online") +
        '<form class="panel form" id="af"><p>' + ruby(T("ルーム")) + ' <b class="room-code">' + esc(code) + "</b> " + ruby(T("に招待《しょうたい》されました。")) + "</p>" +
        '<div><label class="field-label" for="aName">' + ruby(T("あなたの名前《なまえ》")) + T('</label><input class="input" id="aName" maxlength="12" autocomplete="nickname" placeholder="例：ゆい"></div>') +
        '<div class="btn-row"><button class="btn btn-primary btn-lg" type="submit">' + ruby(T("参加《さんか》する")) + "</button></div></form></div>";
      $("#af").addEventListener("submit", function (e) {
        e.preventDefault();
        var n = $("#aName").value.trim().slice(0, 12);
        if (!n) { toast(T("名前を入れてください")); return; }
        store("karuta-name", n); unlockSpeech(); connect();
      });
      setTimeout(function () { $("#aName") && $("#aName").focus(); }, 50);
    }

    function wsUrl() {
      var u = new URL("api/room/" + code + "/ws", location.href);
      u.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      u.hash = "";
      return u.href;
    }
    function connect() {
      if (!alive) return;
      if (!S) main.innerHTML = '<div class="setup"><div class="panel mp-wait"><span class="spinner" aria-hidden="true"></span>' + ruby(T("ルームにつないでいます…")) + "</div></div>";
      try { ws = new WebSocket(wsUrl()); } catch (e) { return noServer(); }
      var opened = false;
      ws.onopen = function () {
        opened = true; retry = 0; banner(false);
        // 写真は大きいので、札の文字とは別に1枚ずつ送る（Cloudflare の WebSocket は1通1MBまで）
        var raw = freeRaw();
        send({ t: "hello", pid: pid, name: myName(), free: raw.map(function (f) { return Object.assign({}, f, { image: "", hasImage: !!f.image }); }) });
        raw.forEach(function (f) { if (f && f.kana && f.image) send({ t: "freeimg", slot: f.slot, image: f.image }); });
      };
      ws.onmessage = function (ev) {
        var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        onMsg(m);
      };
      ws.onclose = function () {
        if (!alive) return;
        if (!opened && !S) return noServer();
        banner(true);
        retryTimer = setTimeout(connect, Math.min(8000, 800 * Math.pow(1.6, retry++)));
      };
    }
    function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
    function noServer() {
      main.innerHTML = '<div class="setup">' + pageHead(T("みんなで対戦《たいせん》"), "online") +
        '<div class="panel"><p class="notice">' + ruby(T("サーバーにつながりませんでした。この画面《がめん》（プレビューなど）ではオンライン対戦《たいせん》が使《つか》えません。Cloudflare に公開《こうかい》したサイトで開《ひら》いてください。")) + "</p>" +
        '<div class="btn-row"><button type="button" class="btn btn-primary" id="rt">' + ruby(T("もう一度《いちど》つなぐ")) + '</button><a class="btn btn-ghost" href="#/online">' + ruby(T("もどる")) + "</a></div></div></div>";
      $("#rt").onclick = function () { S = null; connect(); };
    }
    function banner(on) {
      var b = $("#mpBanner");
      if (on && !b) { b = document.createElement("div"); b.id = "mpBanner"; b.className = "mp-banner"; b.innerHTML = '<span class="spinner" aria-hidden="true"></span>' + ruby(T("接続《せつぞく》が切《き》れました。つなぎ直《なお》しています…")); document.body.appendChild(b); }
      if (!on && b) b.remove();
    }

    function onMsg(m) {
      if (m.t === "freecard" && m.card && m.card.id) { freeMap[m.card.id] = m.card; if (S) render(); return; }
      if (m.t === "error") {
        /* サーバーからの知らせは日本語。英語のときは、知らせの種類（code）に合わせた英語にする */
        if (EN) m.msg = ({ bad: "Please enter your name.", playing: "A game is in progress in this room. Please wait until it ends.",
          full: "This room is full (up to 6 players).", kicked: "You were removed from the room.", few: "You need at least 2 players to start." })[m.code] || m.msg;
        if (ZH) m.msg = ({ bad: "请输入名字。", playing: "这个房间正在游戏中，请等这一局结束。",
          full: "这个房间已满（最多 6 人）。", kicked: "你已被移出房间。", few: "至少需要 2 人才能开始。" })[m.code] || m.msg;
        if (m.code === "few" || m.code === "bad") { toast(m.msg, 3600); return; }
        alive = false; try { ws.close(); } catch (e) {}
        main.innerHTML = '<div class="setup">' + pageHead(T("みんなで対戦《たいせん》"), "online") + '<div class="panel"><p class="notice">' + esc(m.msg) + '</p><div class="btn-row"><a class="btn btn-primary" href="#/online">' + ruby(T("もどる")) + "</a></div></div></div>";
        return;
      }
      if (m.t === "event") return onEvent(m);
      if (m.t === "state") {
        offset = m.now - Date.now();
        var prevPhase = S && S.phase, prevRound = S && S.round && S.round.id + ":" + S.round.n;
        S = m;
        var roundKey = S.round && (S.round.id + ":" + S.round.n);
        var full = prevPhase !== S.phase || prevRound !== roundKey || !$("#mpRoot");
        render(full);
      }
    }
    function cardOf(id) {
      return freeMap[id] || BASE.filter(function (c) { return c.id === id; })[0] || { id: id, kana: "？", country: "", title: "", yomi: "", text: "", type: "free" };
    }
    function me() { return S.players.filter(function (p) { return p.pid === pid; })[0]; }
    function isHost() { return S.host === pid; }
    function playerOf(p) { return S.players.filter(function (x) { return x.pid === p; })[0]; }
    /* 札ごとの読み上げ時間の見込み（ホストの端末で計算して、開始のときにサーバーへ。全員この時間で取れるようになる） */
    function readMap() {
      var o = {};
      BASE.forEach(function (c) { o[c.id] = readMs(c) + 800; });
      Object.keys(freeMap).forEach(function (id) { o[id] = readMs(freeMap[id]) + 800; });
      return o;
    }
    function shouldSpeak() { return S.settings.voice === "all" || (S.settings.voice === "host" && isHost()); }

    /* ---------- 画面 ---------- */
    function render(full) {
      if (!S) return;
      if (S.phase === "lobby") return renderLobby();
      if (S.phase === "end") return renderEnd();
      if (full || !$("#mpRoot")) renderGameFrame();
      updateGame();
    }

    function scoreRow() {
      var top = Math.max.apply(null, S.players.map(function (p) { return p.score; }));
      return T('<div class="mp-scores" role="group" aria-label="得点">') + S.players.map(function (p) {
        var lead = S.phase !== "lobby" && p.score === top && top > 0;
        return '<div class="mp-score' + (p.pid === pid ? " me" : "") + (lead ? " lead" : "") + (p.online ? "" : " off") + '" style="--pc:' + esc(p.color) + '">' +
          avatar(p.color) + '<span class="mp-name">' + esc(p.name) + (p.pid === pid ? '<small>' + ruby(T("あなた")) + "</small>" : "") + "</span>" +
          '<b class="mp-pts" data-pid="' + esc(p.pid) + '">' + p.score + "</b></div>";
      }).join("") + "</div>";
    }

    function renderLobby() {
      TTS.stop(); clearInterval(tick); clearTimeout(cueTimer); clearInterval(talkTick); Cue.stop();
      var host = isHost(), s = S.settings, link = location.origin + location.pathname + "#/room/" + code;
      var slots = [];
      for (var i = 0; i < S.max; i++) {
        var p = S.players[i];
        if (!p) { slots.push('<li class="mp-slot empty"><span class="mp-avatar ghost" aria-hidden="true">' + ICON.person + "</span>" + ruby(T("空《あ》き")) + "</li>"); continue; }
        slots.push('<li class="mp-slot' + (p.online ? "" : " off") + '">' + avatar(p.color) +
          '<span class="mp-name">' + esc(p.name) + (p.pid === pid ? " <small>" + paren(ruby(T("あなた"))) + "</small>" : "") + "</span>" +
          (p.pid === S.host ? '<span class="badge host-badge">' + ruby(T("ホスト")) + "</span>" : "") +
          (p.online ? "" : '<span class="badge" style="background:var(--ink-soft)">' + ruby(T("接続《せつぞく》待《ま》ち")) + "</span>") +
          (host && p.pid !== pid ? '<button type="button" class="mp-kick" data-kick="' + esc(p.pid) + '" aria-label="' + esc(p.name) + T('を外す">×</button>') : "") + "</li>");
      }
      var used = (S.freeUsed || []).map(cardOf);
      var skipped = (S.freeSkipped || []).map(function (k) { var o = playerOf(k.owner), b = playerOf(k.by); return EN ? esc(code(k.kana)) + " · " + esc(o ? o.name : "") + " (same code as " + esc(b ? b.name : "") + "’s card)"
          : ZH ? esc(code(k.kana)) + " · " + esc(o ? o.name : "") + "（与 " + esc(b ? b.name : "") + T("さんの札と重なりました）")
          : "「" + esc(k.kana) + "」" + esc(o ? o.name : "") + "（" + esc(b ? b.name : "") + T("さんの札と重なりました）"); });
      var dis = host ? "" : " disabled";
      var onlineN = S.players.filter(function (p) { return p.online; }).length;
      var hadFocus = document.activeElement && document.activeElement.id;   /* 作り直したあと、ホイールの操作を続けられるように */
      main.innerHTML = '<div class="mp" id="mpLobby">' +
        pageHead(T("みんなで対戦《たいせん》"), "online") +
        '<div class="mp-invite panel"><div class="mp-code-wrap"><span class="hint" style="margin:0">' + ruby(T("ルームコード")) + '</span><b class="room-code big-code">' + esc(code) + "</b></div>" +
        '<div class="mp-link"><label class="field-label" for="invLink">' + ruby(T("招待《しょうたい》リンク")) + '</label><div class="mp-link-row"><input class="input" id="invLink" readonly value="' + esc(link) + '">' +
        '<button type="button" class="btn btn-blue" id="copyLink">' + ruby(T("コピー")) + "</button>" +
        (navigator.share ? '<button type="button" class="btn" id="shareLink">' + ruby(T("送《おく》る")) + "</button>" : "") + "</div>" +
        '<p class="hint">' + ruby(T("このリンクを友《とも》だちに送《おく》ると、同《おな》じルームに入《はい》れます（最大《さいだい》6人《にん》）。")) + "</p></div></div>" +
        '<div class="mp-lobby-grid">' +
        '<section class="panel"><h2 class="section-title">' + ruby(T("参加者《さんかしゃ》")) + " " + S.players.length + " / " + S.max + '</h2><ul class="mp-slots">' + slots.join("") + "</ul></section>" +
        '<section class="panel form" id="mpSet"><h2 class="section-title">' + ruby(T("ルール")) + (host ? "" : ' <small class="hint">' + paren(ruby(T("ホストが決《き》めます"))) + "</small>") + "</h2>" +
        "<fieldset><legend>" + ruby(T("札《ふだ》の数《かず》")) + '</legend><div class="opt-row opt-even opt-even4">' +
        [10, 20, 30, 44].map(function (n) { return '<label class="opt"><input type="radio" name="mcount" value="' + n + '"' + (s.count === n ? " checked" : "") + dis + '><span><b class="opt-c">' + (n === 44 ? ruby(T("全部《ぜんぶ》")) + "<small>44" + ruby(T("枚《まい》")) + "</small>" : n + ruby(T("枚《まい》"))) + "</b></span></label>"; }).join("") + "</div></fieldset>" +
        '<label class="check"><input type="checkbox" id="mSpecial"' + (s.special ? " checked" : "") + dis + "> " + ruby(T("特別札《とくべつふだ》（を・ん）で話《はな》し合《あ》う")) + "</label>" +
        /* 話し合いをするとき：話し合いの時間（1〜5分）をホイールで選ぶ。話し合いの札は、対戦の半分のところで1回だけ出る */
        (s.special ? '<div class="mp-sub"><div class="talk-set"><span class="talk-label" id="talkLbl">' + ruby(T("話《はな》し合《あ》いの時間《じかん》")) + "</span>" +
          wheelHTML("mTalk", [1, 2, 3, 4, 5], s.talk || 3, ruby(T("分《ふん》")), !host, "talkLbl") + "</div>" +
          '<p class="hint">' + ruby(T("話《はな》し合《あ》いの札《ふだ》は、対戦《たいせん》の半分《はんぶん》まで進《すす》んだところで1回《かい》だけ出《で》ます。時間《じかん》になると、全員《ぜんいん》そろって次《つぎ》の札《ふだ》に進《すす》みます。")) + "</p></div>" : "") +
        '<label class="check"><input type="checkbox" id="mFree"' + (s.free ? " checked" : "") + dis + "> " + ruby(T("みんなの自由札《じゆうふだ》を使《つか》う")) + paren(used.length + ruby(T("枚《まい》"))) + "</label>" +
        (used.length ? '<div class="mp-free">' + used.map(function (c) { var o = playerOf(c.owner); return '<button type="button" class="seen-item" data-id="' + esc(c.id) + '">' + face(c, "yomi") + "<span>" + kanaTag(c) + esc(o ? o.name : "") + "</span></button>"; }).join("") + "</div>" : '<p class="hint">' + ruby(T("自由札《じゆうふだ》は、それぞれが「自由札《じゆうふだ》をつくる」で作《つく》った札《ふだ》が自動《じどう》で集《あつ》まります。")) + "</p>") +
        (skipped.length ? '<p class="hint">' + ruby(T("同《おな》じひらがなの札《ふだ》は先《さき》に入《はい》った人《ひと》の札《ふだ》だけ使《つか》います：")) + "<br>" + skipped.join("<br>") + "</p>" : "") +
        "<fieldset><legend>" + ruby(T("読《よ》み上《あ》げ")) + '</legend><div class="opt-row">' +
        [["all", T("全員《ぜんいん》の端末《たんまつ》"), T("それぞれの場所《ばしょ》で遊《あそ》ぶとき")], ["host", T("ホストの端末《たんまつ》だけ"), T("同《おな》じ教室《きょうしつ》で遊《あそ》ぶとき")], ["none", T("読《よ》み上《あ》げない"), T("文字《もじ》だけ")]].map(function (v) {
          return '<label class="opt"><input type="radio" name="mvoice" value="' + v[0] + '"' + (s.voice === v[0] ? " checked" : "") + dis + "><span>" + ruby(v[1]) + "<small>" + ruby(v[2]) + "</small></span></label>";
        }).join("") + "</div></fieldset>" +
        "</section></div>" +
        '<div class="mp-start">' + (host
          ? '<button type="button" class="btn btn-primary btn-lg" id="mpStart"' + (onlineN < S.min ? " disabled" : "") + ">" + ruby(T("対戦《たいせん》スタート")) + "</button>" + (onlineN < S.min ? '<p class="hint">' + ruby(T("2人《ふたり》以上《いじょう》そろうと始《はじ》められます。")) + "</p>" : "")
          : '<p class="mp-wait"><span class="spinner" aria-hidden="true"></span>' + ruby(T("ホストが始《はじ》めるのを待《ま》っています…")) + "</p>") +
        '<a class="btn btn-ghost" href="#/online">' + ruby(T("ルームを出《で》る")) + "</a></div></div>";
      $("#copyLink").onclick = function () { copyText(link); };
      if ($("#shareLink")) $("#shareLink").onclick = function () { navigator.share({ title: T("当たり前カルタ"), text: T("当たり前カルタで対戦しよう！"), url: link }).catch(function () {}); };
      $$(".mp-free .seen-item").forEach(function (b) { b.onclick = function () { showDetail(cardOf(b.getAttribute("data-id"))); }; });
      if (!host && $("#mTalk")) wheelBind($("#mTalk"), null);
      if (host) {
        var push = function () {
          var f = $("#mpSet");
          var wh = $("#mTalk");
          send({ t: "settings", count: +f.querySelector("input[name=mcount]:checked").value, special: $("#mSpecial").checked, free: $("#mFree").checked, voice: f.querySelector("input[name=mvoice]:checked").value,
            talk: wh ? +wh.getAttribute("data-value") : (S.settings.talk || 3) });
        };
        $("#mpSet").addEventListener("change", push);
        if ($("#mTalk")) { wheelBind($("#mTalk"), function () { push(); }); if (hadFocus === "mTalk") $("#mTalk").focus({ preventScroll: true }); }
        $("#mpStart").onclick = function () { unlockSpeech(); send({ t: "start", read: readMap() }); };
        $$("[data-kick]").forEach(function (b) { b.onclick = function () { send({ t: "kick", pid: b.getAttribute("data-kick") }); }; });
      }
    }

    function copyText(t) {
      var fallback = function () {
        var i = $("#invLink"); if (!i) return;
        i.focus(); i.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
        toast(ok ? T("コピーしました") : T("リンクを選びました。長押し（右クリック）でコピーしてください"), 3600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(T("コピーしました")); }, fallback);
      else fallback();
    }

    function renderGameFrame() {
      Peek.close();
      main.innerHTML = '<div class="game mp-game" id="mpRoot">' +
        '<div class="game-tools">' + sizeHTML() + T('<button type="button" class="btn btn-sm" data-help="online" aria-label="遊び方">？<span class="lbl"> ') + ruby(T("遊《あそ》び方《かた》")) + "</span></button>" +
        (isHost() ? '<button type="button" class="btn btn-sm btn-ghost" id="mpEnd">' + ruby(T("対戦《たいせん》を終《お》える")) + "</button>" : "") +
        '<button type="button" class="btn btn-sm btn-ghost" id="mpLeave">' + ruby(T("ルームを出《で》る")) + "</button></div>" +
        '<div class="gstat" id="gstat"></div>' +
        '<div class="cpu-head"><div class="mp-scorebar"><div id="mpScores"></div><span class="mp-prog" id="mpProg"></span></div><div id="mpTop"></div></div>' +
        '<div id="mpBody"></div></div>';
      clearInterval(gtick); gtick = setInterval(gstat, 250); lastStage = null;
      $("#mpLeave").onclick = function () { ask(T("ルームを出ますか？"), T("出る")).then(function (y) { if (y) location.hash = "#/online"; }); };
      if ($("#mpEnd")) $("#mpEnd").onclick = function () { ask(T("対戦を終わって結果を見ますか？"), T("終える")).then(function (y) { if (y) send({ t: "end" }); }); };
      var r = S.round, c = r && cardOf(r.id);
      if (S.phase === "discuss") {
        clearTimeout(cueTimer); Cue.stop();
        var seen = (S.seen || []).map(cardOf);
        $("#mpTop").innerHTML = "";
        /* 残り時間は画面のいちばん上に（スマホでもスクロールせずに見える） */
        /* 「を」「ん」の2枚を、同じ話し合いの時間に続けて出す（古い版の状態のときは1枚） */
        var dcs = (r.ids && r.ids.length ? r.ids : [r.id]).map(cardOf);
        $("#mpBody").innerHTML = (r.talkMs ? '<div class="mp-talk mp-talk-top" id="mpTalk" role="timer" aria-live="off"><span class="mp-talk-l">' + ruby(T("話《はな》し合《あ》いの時間《じかん》")) + '</span><b id="mpTalkT"></b></div>' : "") +
          '<div class="discuss">' +
          '<div class="stage-col"><div class="stage-pair">' + dcs.map(function (x) { return '<div class="stage-card">' + face(x, "yomi") + "</div>"; }).join("") + "</div></div>" +
          '<div class="stage-col" style="align-items:stretch">' + dcs.map(function (x, k) {
            return '<div class="discuss-q"' + (k ? ' style="margin-top:12px"' : "") + '><p style="font-size:.95rem;color:var(--ink-soft);margin-bottom:4px">' + ruby(T("特別札《とくべつふだ》・話《はな》し合《あ》い")) + (dcs.length > 1 ? " " + (k + 1) + " / " + dcs.length : "") + "</p>" +
              "<h2>" + kanaTag(x) + ruby(x.title) + "</h2><p>" + ruby(x.text) + "</p>" +
              '<div class="btn-row" style="margin-top:12px">' + speakBtn(T("読み上げる"), 'data-dsay="' + k + '"' + (k ? "" : ' id="mpSay"')) + "</div></div>";
          }).join("") +
          '<div class="panel"><h3 style="font-size:1rem">' + ruby(T("これまでに出《で》た札《ふだ》")) + paren(seen.length) + "</h3>" +
          (seen.length ? '<div class="seen-list">' + seen.map(function (x) { return '<button type="button" class="seen-item" data-id="' + esc(x.id) + '">' + face(x, "tori") + "<span>" + kanaTag(x) + ruby(x.country || "") + "</span></button>"; }).join("") + "</div>" : "<p>" + ruby(T("まだありません。")) + "</p>") + "</div>" +
          '<div class="mp-start">' + (isHost() ? '<button type="button" class="btn btn-primary btn-lg" id="mpNext">' + ruby(T("話《はな》し合《あ》い終了《しゅうりょう》・次《つぎ》の札《ふだ》へ")) + " →</button>" : "") +
          '<p class="hint mp-talk-note">' + ruby(T("時間《じかん》になると、全員《ぜんいん》そろって次《つぎ》の札《ふだ》に進《すす》みます。")) + "</p></div>" +
          "</div></div>";
        $$("[data-dsay]", $("#mpBody")).forEach(function (bt) { bt.onclick = function () { speakCard(dcs[+bt.getAttribute("data-dsay")], "text", bt); }; });
        /* 早めに終えるときだけ使う（どの話し合いの札かを番号で送るので、押しまちがい・連打で二度進まない） */
        if ($("#mpNext")) $("#mpNext").onclick = function () { this.disabled = true; send({ t: "next", n: S.i }); };
        /* 残り時間：サーバーが決めた開始時刻と長さから計算するので、全員同じ。再読み込み・つなぎ直しでも正しい残り時間になる。
           0 になると、サーバーが全員そろって次の札へ進める */
        clearInterval(talkTick);
        if (r.talkMs) {
          var talkUpd = function () {
            var el = $("#mpTalkT"); if (!el || !S || S.phase !== "discuss") { clearInterval(talkTick); return; }
            var left = Math.max(0, Math.ceil((r.talkMs - (Date.now() + offset - r.startedAt)) / 1000));
            var m = Math.floor(left / 60), sec = left % 60;
            el.textContent = (m < 10 ? "0" : "") + m + ":" + (sec < 10 ? "0" : "") + sec;   /* MM:SS（03:00、02:59 …） */
            $("#mpTalk").classList.toggle("over", left <= 0);
            $("#mpTalk").classList.toggle("soon", left > 0 && left <= 10);
          };
          talkUpd(); talkTick = setInterval(talkUpd, 250);
        }
        $$(".seen-item", $("#mpBody")).forEach(function (b) { b.onclick = function () { showDetail(cardOf(b.getAttribute("data-id"))); }; });
        if (spoken !== r.id + ":d" && shouldSpeak()) {
          spoken = r.id + ":d";
          /* 1枚目を読み終えたら、続けて2枚目を読む（話し合いの時間のあいだだけ） */
          var dk = r.n;
          dcs.reduce(function (pr, x, k) {
            return pr.then(function () { if (S && S.phase === "discuss" && S.round && S.round.n === dk) return speakCard(x, "text", $('[data-dsay="' + k + '"]')); });
          }, Promise.resolve());
        }
        return;
      }
      $("#mpTop").innerHTML = '<div class="reader"><div class="mini">' + face(c, "yomi") + '</div><div class="reader-text no-fit" id="rText" aria-live="polite"' + (c.type === "free" && c.lang ? ' lang="' + esc(c.lang.slice(0, 2)) + '"' : "") + ">" + lines(c.yomi) + "</div>" +
        speakBtn(T("もう一度読み上げる"), 'id="again"') + "</div>" +
        '<div class="cue" id="cue"><div class="status-line" id="status" role="status"></div>' + CUE_TIME + '</div><div class="timebar" aria-hidden="true"><i id="tb"></i></div>';
      $("#mpBody").innerHTML = '<div id="know"></div><div class="field" id="field">' + S.field.map(function (id) { return slotHTML(cardOf(id)); }).join("") + "</div>";
      $("#again").onclick = function () { speakCard(c, "yomi", $("#again")); };
      bindField($("#field"), mpTake, function (id) { Peek.open(id, peekCtx); });
      /* 読み上げ：読み終わり（取れる時刻）はサーバーが決めて全員同じ。この端末の声は合図に使わない */
      var key = r.id + ":" + r.n, ago = Math.max(0, Date.now() + offset - r.startedAt);
      var readLen = Math.max(800, (r.openAt || r.startedAt) - r.startedAt);
      /* この端末で読み上げないとき（「読み上げない」・ホストだけが読むときのほかの人）：読み句を1文字ずつ、サーバーの時刻に合わせて表示 */
      stopReveal(); stopReveal = function () {};
      if (!r.over && r.stage === "read" && !shouldSpeak()) stopReveal = runReveal($("#rText"), readLen, ago);
      if (!r.over && r.stage === "read" && r.locked.indexOf(pid) === -1) Cue.reading(readLen, ago, !shouldSpeak());
      if (spoken !== key && shouldSpeak()) {
        spoken = key;
        speakCard(c, "yomi", $("#again"), function (f) { var q = S && S.round; if (q && q.id === r.id && q.n === r.n && q.stage === "read" && q.locked.indexOf(pid) === -1) Cue.progress(f); });
      }
      clearInterval(tick);
      tick = setInterval(timeBar, 200);
    }

    function timeBar() {
      var tb = $("#tb"); if (!tb || !S || !S.round || S.phase !== "play") return;
      var r = S.round;
      if (!r.over && r.stage === "read" && tb.parentNode.classList.contains("is-reading")) return;   /* 読んでいる間は「読み上げの帯」 */
      var dur = r.stage === "think" ? S.thinkMs : r.stage === "retry" ? S.retryMs : r.stage === "read" ? (r.openAt - r.startedAt) : S.grabMs;
      tb.style.transition = "";
      var left = r.over ? 0 : Math.max(0, Math.min(1, (r.stageEnd - (Date.now() + offset)) / (dur || 30000)));
      tb.style.transform = "scaleX(" + left.toFixed(3) + ")";
    }
    /* 「札を取る」：送るのはサーバー。読み上げ中に押すとサーバーがフライングと判定する */
    function mpTake(id) {
      var rr = S && S.round;
      if (!rr || rr.over || S.phase !== "play" || rr.stage === "think") return;
      if (rr.locked.indexOf(pid) !== -1) { toast((rr.early || []).indexOf(pid) !== -1 ? T("フライング！このラウンドには参加できません。") : T("お手つき！ほかのプレイヤーの回答を待ちましょう。")); return; }
      var k = rr.id + ":" + rr.n + ":" + rr.stage;
      if (sentKey === k && Date.now() - sentAt < 2500) return;   /* 連打・複数の指で二重に送らない（答えが返るまで） */
      sentKey = k; sentAt = Date.now();
      send({ t: "take", id: id });
    }
    function whoLine(w) {
      return w ? (w.pid === pid ? ruby(T("あなたが札《ふだ》を獲得《かくとく》しました！")) : esc(w.name) + ruby(T("さんが札《ふだ》を獲得《かくとく》しました！"))) : ruby(T("正解者《せいかいしゃ》はいませんでした。"));
    }
    function mpCan(id) {
      var r = S && S.round, b = id && $('.fcard[data-id="' + id + '"]', $("#field"));
      return !!(S && S.phase === "play" && r && !r.over && r.stage !== "think" && r.locked.indexOf(pid) === -1 && (!b || !b.classList.contains("gone")));
    }
    function mpInfo() {
      if (!S || !S.round) return null;
      var r = S.round, now = Date.now() + offset, my = me();
      var score = ruby(T("あなた")) + " <b>" + (my ? my.score : 0) + "</b>" + ruby(T("点《てん》"));
      if (S.phase === "discuss") return { prog: (S.i + 1) + " / " + S.deckLen, stage: "discuss", left: Math.max(0, Math.ceil((r.talkMs - (now - r.startedAt)) / 1000)), can: null, score: score };
      var stage = r.over ? "over" : r.stage || "grab", mine = r.locked.indexOf(pid) !== -1;
      return { prog: (S.i + 1) + " / " + S.deckLen, stage: stage,
        left: stage === "grab" || stage === "think" || stage === "retry" ? Math.max(0, Math.ceil((r.stageEnd - now) / 1000)) : null,
        can: r.over ? null : stage === "think" ? ((r.early || []).indexOf(pid) !== -1 ? false : null) : !mine,
        why: (r.early || []).indexOf(pid) !== -1 ? "early" : "miss", score: score };
    }
    function gstat() { var g = $("#gstat"); if (g && S && (S.phase === "play" || S.phase === "discuss")) { var x = mpInfo(); g.innerHTML = gstatHTML(x); cueSync(x); } }

    function updateGame() {
      $("#mpScores").innerHTML = scoreRow();
      $("#mpProg").textContent = (S.i + 1) + " / " + S.deckLen;
      if (S.phase !== "play") return;
      var r = S.round, st = $("#status");
      (S.gone || []).forEach(function (id) {
        var b = $('.fcard[data-id="' + id + '"]', $("#field"));
        if (b && !(r && r.id === id && r.over)) { b.classList.add("gone"); b.disabled = true; if (b.parentNode.classList.contains("fslot")) b.parentNode.classList.add("is-gone"); }
      });
      if (!r) return;
      var mine = r.locked.indexOf(pid) !== -1, early = mine && (r.early || []).indexOf(pid) !== -1;
      var stage = r.over ? "over" : r.stage || "grab", skey = r.id + ":" + r.n + ":" + stage, fresh = skey !== lastStage;
      if (stage !== "read") stopReveal();   /* 取れるようになったら読み句は全部見せる */
      lastStage = skey;
      var fld = $("#field");
      if (fld) {
        fld.classList.toggle("is-read", stage === "read" && !mine);
        fld.classList.toggle("is-open", (stage === "grab" || stage === "retry") && !mine);
        /* 考える時間：お手つきした人も次の再チャレンジに出られるので、灰色にせず「考える」表示（フライングした人だけ取れないまま） */
        fld.classList.toggle("is-think", stage === "think" && !early);
        fld.classList.toggle("is-out", !r.over && mine && !(stage === "think" && !early));
        $$(".take-btn", fld).forEach(function (t) { t.disabled = !mpCan(t.getAttribute("data-take")); });
      }
      gstat(); timeBar();
      if (!r.over && $("#know")) $("#know").innerHTML = "";
      if (r.over) {
        Cue.stop(); Peek.close();
        var wp = r.winner && playerOf(r.winner);
        if (fresh && $("#know")) {
          $("#know").innerHTML = knowHTML(cardOf(r.id), whoLine(wp));
          knowFit();
          $(".know-cards").onclick = function () { showDetail(cardOf(r.id)); };
        }
        var b = $('.fcard[data-id="' + r.id + '"]', $("#field"));
        var w = r.winner && playerOf(r.winner);
        if (b) {
          b.classList.add(w ? "took-mp" : "correct"); b.style.setProperty("--pc", w ? w.color : "");
          b.querySelector(".mark").innerHTML = "<span>" + (w ? esc(w.name) + " +1" : ruby(T("正解《せいかい》"))) + "</span>";
        }
        if (st) {
          st.className = "status-line " + (w && w.pid === pid ? "good" : w ? "bad" : "");
          st.innerHTML = whoLine(w);
        }
      } else if (mine && !(stage === "think" && !early)) {
        Cue.stop();
        if (st) { st.className = "status-line bad"; st.innerHTML = early ? ruby(T("フライング！このラウンドには参加《さんか》できません。")) : ruby(T("お手《て》つき！ほかのプレイヤーの回答《かいとう》を待《ま》ちましょう。")); }
      } else if (stage === "think") {
        Cue.stop();
        if (st) { st.className = "status-line"; st.innerHTML = ruby(T("もう一度《いちど》考《かんが》えてみましょう！")); }
      } else if (stage === "grab" || stage === "retry") {
        /* 読み終わり・再挑戦のはじまり：全員同じ時刻に大きな合図 */
        if (fresh || !st || !/\bgo\b/.test(st.className)) Cue.go(stage === "retry");
      }
      /* stage === "read"：「読み上げが終わるまでお待ちください」の表示をそのまま */
    }

    function onEvent(m) {
      if (!$("#field")) return;
      /* お手つき・フライングはサーバーから本人にだけ届く。札には印をつけない（ほかの人の消去法の手がかりにしない） */
      if (m.kind === "take") {
        TTS.stop();
        var el = $('.mp-pts[data-pid="' + m.pid + '"]');
        if (el) { var sc = el.closest(".mp-score"); sc.classList.remove("hit-plus"); void sc.offsetWidth; sc.classList.add("hit-plus"); }
      }
    }

    function renderEnd() {
      TTS.stop(); clearInterval(tick); clearTimeout(cueTimer); clearInterval(talkTick); clearInterval(gtick); Peek.close(); Cue.stop();
      var ranked = S.players.slice().sort(function (a, b) { return b.score - a.score || b.took - a.took; });
      var rank = 0, prev = null;
      ranked.forEach(function (p, i) { if (p.score !== prev) { rank = i + 1; prev = p.score; } p.rank = rank; });
      var mine = ranked.filter(function (p) { return p.pid === pid; })[0];
      var winners = ranked.filter(function (p) { return p.rank === 1; });
      var iWin = mine && mine.rank === 1;
      var title = winners.length > 1 ? (iWin ? T("同点《どうてん》1位《い》！ 引《ひ》き分《わ》け") : esc(winners.map(function (w) { return w.name; }).join(T("・"))) + T(" さんが同点《どうてん》1位《い》（引《ひ》き分《わ》け）")) :
        iWin ? T("あなたが1位《い》！") : esc(winners[0].name) + T(" さんの勝《か》ち");
      var confetti = iWin ? '<div class="confetti" aria-hidden="true">' + Array.apply(null, Array(28)).map(function (_, i) {
        var colors = ["#cf613e", "#8797b3", "#faebce", "#3d3935", "#f8f5ef"];
        return '<i style="left:' + (i * 3.6 + Math.random() * 3) + "%;background:" + colors[i % 5] + ";animation-delay:" + (Math.random() * 1.2).toFixed(2) + "s;animation-duration:" + (2.2 + Math.random() * 1.6).toFixed(2) + 's"></i>';
      }).join("") + "</div>" : "";
      var tookBy = {};
      Object.keys(S.took || {}).forEach(function (id) { var k = S.took[id] || "none"; (tookBy[k] = tookBy[k] || []).push(id); });
      main.innerHTML = '<div class="result ' + (iWin ? "win" : "lose") + ' mp-result">' +
        '<div class="result-banner">' + confetti +
        '<p class="result-mark" aria-hidden="true">' + (iWin ? "WIN" : "RESULT") + "</p>" +
        '<p class="big">' + (iWin ? ruby(title) : title.replace(/勝《か》ち/, "<ruby>勝<rt>か</rt></ruby>ち")) + "</p>" +
        '<ol class="mp-rank">' + ranked.map(function (p) {
          return '<li class="' + (p.rank === 1 ? "first" : "") + (p.pid === pid ? " me" : "") + '" style="--pc:' + esc(p.color) + '"><span class="mp-place">' + (p.rank === 1 ? '<span class="crown-s">' + ICON.crown + "</span>" : rankText(p.rank)) + "</span>" +
            avatar(p.color) + '<span class="mp-name">' + esc(p.name) + (p.pid === pid ? "<small>" + ruby(T("あなた")) + "</small>" : "") + "</span>" +
            '<span class="mp-detail">' + ruby(T("お手《て》つき")) + " " + p.miss + '</span><b class="mp-pts">' + p.score + "<small>" + ruby(T("点《てん》")) + "</small></b></li>";
        }).join("") + "</ol></div>" +
        '<div class="btn-row" style="justify-content:center">' +
        (isHost() ? '<button type="button" class="btn btn-primary" id="mpAgain">' + ruby(T("同《おな》じメンバーでもう一度《いちど》")) + "</button>" : '<p class="mp-wait" style="margin:0"><span class="spinner" aria-hidden="true"></span>' + ruby(T("ホストが次《つぎ》の対戦《たいせん》を準備《じゅんび》します")) + "</p>") +
        '<a class="btn btn-ghost" href="#/online">' + ruby(T("ルームを出《で》る")) + "</a></div>" +
        '<div class="review panel"><h2 class="section-title">' + ruby(T("ふりかえり")) + '</h2><p class="lead">' + ruby(T("札《ふだ》を押《お》すと、文化《ぶんか》の説明《せつめい》が読《よ》めます。")) + "</p>" +
        S.players.map(function (p) { return group(tookBy[p.pid], esc(p.name) + ruby(T(" が取《と》った札《ふだ》"))); }).join("") +
        group(tookBy.none, ruby(T("だれも取《と》れなかった札《ふだ》"))) + "</div></div>";
      function group(ids, label) {
        if (!ids || !ids.length) return "";
        return "<h3>" + label + paren(ids.length) + "</h3><div class=\"seen-list\">" + ids.map(function (id) { var x = cardOf(id); return '<button type="button" class="seen-item" data-id="' + esc(id) + '">' + face(x, "tori") + "<span>" + kanaTag(x) + ruby(x.country || "") + "</span></button>"; }).join("") + "</div>";
      }
      if ($("#mpAgain")) $("#mpAgain").onclick = function () { send({ t: "lobby" }); };
      $$(".seen-item").forEach(function (b) { b.onclick = function () { showDetail(cardOf(b.getAttribute("data-id"))); }; });
    }

    return function () { alive = false; clearInterval(tick); clearTimeout(retryTimer); clearTimeout(cueTimer); clearInterval(talkTick); clearInterval(gtick); Peek.close(); Cue.stop(); banner(false); if (ws) try { ws.close(); } catch (e) {} };
  }

  window.addEventListener("DOMContentLoaded", route);
  if (document.readyState !== "loading") route();
})();
