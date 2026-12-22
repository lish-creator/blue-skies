// =====================================================================
//  EDIT THIS ONE LINE: paste your Google Sheet "Publish to web" CSV link
//  (File > Share > Publish to web > Comma-separated values (.csv))
// =====================================================================
window.SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRvfFO0YTWXWRIVTb7HWl5vx6Djt7PUL9voahqcIm5y5H53HxmUleyp4WF6_d6VvQ/pub?gid=898547986&single=true&output=csv";
//window.SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQAmHog6qc65w6raJ5SoWEjs_V9D4m65QXTEC8gDLPE2ymQmgn9X1L0HSw3-4j3Cw/pub?gid=1504328789&single=true&output=csv";
// =====================================================================

(function () {
  "use strict";
  var CACHE_KEY = "vocab_sheet_cache_v1";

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
      c: findCol(headers, /章节|chapter/)
    };
    var data = rows.slice(1);
    if (col.h < 0) { // no recognisable header row: assume the standard column order
      col = { h: 1, p: 2, e: 3, x: 4, g: 5, c: 6 };
      data = rows;
    }
    var get = function (r, k) { return col[k] >= 0 && r[col[k]] != null ? String(r[col[k]]).trim() : ""; };
    var out = [];
    data.forEach(function (r) {
      var h = get(r, "h");
      if (!h) return;
      var cNum = parseFloat(get(r, "c"));
      out.push({
        h: h,
        p: get(r, "p").replace(/\s+/g, " "),
        e: get(r, "e"),
        x: get(r, "x"),
        g: get(r, "g") || "—",
        c: isNaN(cNum) ? 0 : cNum
      });
    });
    return out;
  }

  function normaliseUrl(u) {
    u = String(u).trim();
    if (/\/pubhtml/.test(u)) u = u.replace(/\/pubhtml.*/, "/pub?output=csv");
    return u + (u.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now();
  }

  // Resolves to an array of {h,p,e,x,g,c}. Falls back to the last good copy if offline.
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
