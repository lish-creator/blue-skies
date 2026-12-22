// Loads the vocabulary from the Google Sheet. The link itself lives in config.js.
(function () {
  "use strict";
  var CACHE_KEY = "vocab_sheet_cache_v2";

  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var rows = [], row = [], field = "", inQ = false, i = 0, ch;
    while (i < text.length) {
      ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"') { inQ = true; i++; continue; }
      if (ch === ",") { row.push(field); field = ""; i++; continue; }
      if (ch === "\r") { i++; continue; }
      if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
      field += ch; i++;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function findCol(headers, re) {
    for (var i = 0; i < headers.length; i++) if (re.test(headers[i])) return i;
    return -1;
  }

  function rowsToWords(rows) {
    if (!rows.length) return [];
    var headers = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
    var col = {
      h: findCol(headers, /词语|word|phrase/),
      p: findCol(headers, /拼音|pinyin/),
      e: findCol(headers, /英文|english|translation/),
      x: findCol(headers, /华文|解释|explanation/),
      g: findCol(headers, /年级|班级|grade/),
      c: findCol(headers, /章节|chapter/),
      z: findCol(headers, /生字/),
      s: findCol(headers, /例句|example|sentence/)
    };
    var data = rows.slice(1);
    if (col.h < 0) { // no recognisable header row: assume the standard column order
      col = { h: 1, p: 2, e: 3, x: 4, g: 5, c: 6, z: -1, s: -1 };
      data = rows;
    }
    var get = function (r, k) { return col[k] >= 0 && r[col[k]] != null ? String(r[col[k]]).trim() : ""; };
    var out = [];
    data.forEach(function (r) {
      var rawH = get(r, "h");
      var h = rawH.replace(/^[*＊★☆\s]+/, "");
      if (!h) return;
      var cRaw = get(r, "c");
      var cVal = /^\d+(\.0+)?$/.test(cRaw) ? String(parseInt(cRaw, 10)) : (cRaw || "—");
      out.push({
        h: h,
        p: get(r, "p").replace(/\s+/g, " "),
        e: get(r, "e"),
        x: get(r, "x"),
        g: get(r, "g") || "—",
        c: cVal,
        o: /^[*＊★☆]/.test(rawH),
        z: get(r, "z"),
        s: get(r, "s")
      });
    });
    return out;
  }

  function normaliseUrl(u) {
    u = String(u).trim();
    if (/\/pubhtml/.test(u)) u = u.replace(/\/pubhtml.*/, "/pub?output=csv");
    return u + (u.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now();
  }

  // ---- chapter helpers (chapters may be numbers like 14 or Chinese like 第十四课) ----
  var CN = { "〇": 0, "零": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };
  function cnToNum(s) {
    var n = 0, cur = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === "百") { n += (cur || 1) * 100; cur = 0; }
      else if (ch === "十") { n += (cur || 1) * 10; cur = 0; }
      else cur = CN[ch];
    }
    return n + cur;
  }
  function chapterNumber(c) {
    c = String(c).trim();
    var m = c.match(/第\s*([0-9]+|[〇零一二三四五六七八九十百]+)\s*课/) || c.match(/^([0-9]+|[〇零一二三四五六七八九十百]+)$/);
    if (!m) return NaN;
    return /^[0-9]+$/.test(m[1]) ? parseInt(m[1], 10) : cnToNum(m[1]);
  }
  window.chapterLabel = function (c) { return /^([0-9]+|[〇零一二三四五六七八九十百]+)$/.test(String(c)) ? "第" + c + "课" : String(c); };
  // unique chapters: sorted by chapter number when every chapter has one, otherwise in sheet order
  window.orderChapters = function (words) {
    var seen = [];
    words.forEach(function (w) { if (seen.indexOf(w.c) < 0) seen.push(w.c); });
    var nums = seen.map(chapterNumber);
    if (nums.some(function (n) { return isNaN(n); })) return seen;
    return seen.map(function (c, i) { return { c: c, n: nums[i], i: i }; })
      .sort(function (a, b) { return a.n - b.n || a.i - b.i; })
      .map(function (o) { return o.c; });
  };

  // Resolves to an array of {h,p,e,x,g,c,z,s}. Falls back to the last good copy if offline.
  window.loadWords = function () {
    var url = window.SHEET_CSV_URL;
    if (!url || /PASTE_YOUR/.test(url)) return Promise.reject(new Error("NO_URL"));
    window.WORDS_FROM_CACHE = false;
    return fetch(normaliseUrl(url), { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      })
      .then(function (text) {
        if (/^\s*</.test(text)) throw new Error("that link is a web page, not a CSV");
        var words = rowsToWords(parseCSV(text));
        if (!words.length) throw new Error("EMPTY");
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(words)); } catch (e) {}
        return words;
      })
      .catch(function (err) {
        window.WORDS_ERROR = String((err && err.message) || err);
        var cached = null;
        try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (e) {}
        if (cached && cached.length) { window.WORDS_FROM_CACHE = true; return cached; }
        throw err;
      });
  };

  window.__parseWords = function (csvText) { return rowsToWords(parseCSV(csvText)); }; // used for testing
})();
