/* Small, dependency-free helpers shared by the engine and the UI. */
(function (root) {
  'use strict';

  var NAIRA = '₦';

  function groupDigits(n) {
    var s = String(Math.round(Math.abs(n)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /** 50000 -> "₦50,000" */
  function naira(n) {
    n = Number(n) || 0;
    return (n < 0 ? '-' : '') + NAIRA + groupDigits(n);
  }

  /** Parses "50,000" or "₦50000" into a whole number. */
  function parseAmount(str) {
    var digits = String(str == null ? '' : str).replace(/[^\d]/g, '');
    return digits ? parseInt(digits, 10) : 0;
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  /** "Fri, 23 May 2026" */
  function fmtDate(ts) {
    var d = new Date(ts);
    return DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }
  /** "23 May" */
  function fmtDayMonth(ts) {
    var d = new Date(ts);
    return d.getDate() + ' ' + MONTHS[d.getMonth()];
  }
  /** "May 2026" */
  function fmtMonthYear(ts) {
    var d = new Date(ts);
    return MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }
  /** "May 1, 2026" */
  function fmtShort(ts) {
    var d = new Date(ts);
    return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }
  /** "6:45 PM" */
  function fmtTime(ts) {
    var d = new Date(ts);
    var h = d.getHours();
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + pad2(d.getMinutes()) + ' ' + ap;
  }

  function startOfDay(ts) {
    var d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  /** Label used to group the activity feed. */
  function dayLabel(ts, now) {
    var diff = Math.round((startOfDay(now) - startOfDay(ts)) / 86400000);
    if (diff <= 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return MONTHS[new Date(ts).getMonth()] + ' ' + new Date(ts).getDate() + ', ' + new Date(ts).getFullYear();
  }

  /** Splits a duration in ms into days/hours/mins/secs. */
  function splitDuration(ms) {
    ms = Math.max(0, Math.floor(ms / 1000));
    return {
      d: Math.floor(ms / 86400),
      h: Math.floor((ms % 86400) / 3600),
      m: Math.floor((ms % 3600) / 60),
      s: ms % 60
    };
  }

  /** "in 3 days", "in 4 hours", "in 12 minutes" */
  function relativeFuture(ms) {
    var p = splitDuration(ms);
    if (p.d >= 1) return p.d + (p.d === 1 ? ' day' : ' days');
    if (p.h >= 1) return p.h + (p.h === 1 ? ' hour' : ' hours');
    if (p.m >= 1) return p.m + (p.m === 1 ? ' minute' : ' minutes');
    return 'a moment';
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    var a = parts[0] ? parts[0][0] : '?';
    var b = parts.length > 1 ? parts[parts.length - 1][0] : '';
    return (a + b).toUpperCase();
  }

  function firstName(name) {
    return String(name || '').trim().split(/\s+/)[0] || '';
  }

  var AVATAR_COLORS = [
    ['#0B7A4B', '#E3F3EA'], ['#B7791F', '#FBF0D5'], ['#1F6F8B', '#DDEFF6'],
    ['#8A3B6B', '#F6E3EF'], ['#5B4BB7', '#E9E6FA'], ['#B5472A', '#FAE5DC'],
    ['#2E7D5B', '#DCF1E6'], ['#6B5B2E', '#F1EBD6']
  ];
  function hashStr(s) {
    var h = 2166136261;
    s = String(s);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function avatarColors(key) { return AVATAR_COLORS[hashStr(key) % AVATAR_COLORS.length]; }

  function uid(prefix) {
    var r = Math.floor(Math.random() * 0xffffffff).toString(36);
    return (prefix || 'x') + r + Date.now().toString(36).slice(-3);
  }

  var CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function inviteCode(len) {
    var out = '';
    for (var i = 0; i < (len || 8); i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return out;
  }

  /** Deterministic PRNG so a circle's payout order can be reproduced. */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, seedStr) {
    var rnd = mulberry32(hashStr(seedStr));
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  /** localStorage that never throws (private windows, blocked storage). */
  var memoryStore = {};
  var storage = {
    get: function (k) {
      try { var v = root.localStorage.getItem(k); return v == null ? (memoryStore[k] || null) : v; }
      catch (e) { return memoryStore[k] || null; }
    },
    set: function (k, v) {
      memoryStore[k] = v;
      try { root.localStorage.setItem(k, v); } catch (e) { /* in-memory only */ }
    },
    remove: function (k) {
      delete memoryStore[k];
      try { root.localStorage.removeItem(k); } catch (e) { /* ignore */ }
    }
  };

  /** Clipboard with a selection fallback. Resolves true when copied. */
  function copyText(text) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        return !!ok;
      } catch (e) { return false; }
    }
    if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
      return root.navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }

  var U = {
    NAIRA: NAIRA, naira: naira, parseAmount: parseAmount, groupDigits: groupDigits,
    fmtDate: fmtDate, fmtDayMonth: fmtDayMonth, fmtMonthYear: fmtMonthYear, fmtShort: fmtShort, fmtTime: fmtTime,
    dayLabel: dayLabel, startOfDay: startOfDay, splitDuration: splitDuration, relativeFuture: relativeFuture, pad2: pad2,
    esc: esc, initials: initials, firstName: firstName, avatarColors: avatarColors, hashStr: hashStr,
    uid: uid, inviteCode: inviteCode, mulberry32: mulberry32, shuffle: shuffle, clamp: clamp,
    storage: storage, copyText: copyText
  };

  root.AjoUtil = U;
  if (typeof module !== 'undefined' && module.exports) module.exports = U;
})(typeof window !== 'undefined' ? window : globalThis);
