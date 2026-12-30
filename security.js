// =============================================================================
// CĐHA VPI v5 — LỚP BẢO MẬT DÙNG CHUNG (security.js)
// - Băm mật khẩu/PIN bằng PBKDF2-SHA256 (Web Crypto), không lưu mật khẩu gốc
// - Phiên đăng nhập có thời hạn
// - Vô hiệu hóa ký tự nguy hiểm trong dữ liệu (chống chèn mã XSS)
// - Tính số ngày còn lại theo ngày thực tế
// Phải được nạp TRƯỚC app.js
// =============================================================================
(function (global) {
  'use strict';

  const SESSION_KEY = 'radops_vpi_session_v5';
  const SESSION_HOURS = 12;
  const PBKDF2_ITERATIONS = 120000;

  const enc = new TextEncoder();

  function toHex(buf) {
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function randomHex(bytes) {
    const a = new Uint8Array(bytes);
    crypto.getRandomValues(a);
    return toHex(a);
  }

  async function hashSecret(secret, salt, iterations) {
    if (!global.crypto || !crypto.subtle) {
      throw new Error('Trình duyệt không hỗ trợ mã hóa an toàn (cần HTTPS).');
    }
    const key = await crypto.subtle.importKey('raw', enc.encode(String(secret)), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: iterations || PBKDF2_ITERATIONS },
      key, 256
    );
    return toHex(bits);
  }

  // So sánh thời gian hằng định để tránh dò theo thời gian phản hồi
  function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  // Tạo bản ghi xác thực mới cho một bí mật (mật khẩu hoặc PIN)
  async function makeCredential(secret) {
    const salt = randomHex(16);
    const hash = await hashSecret(secret, salt, PBKDF2_ITERATIONS);
    return { salt, hash, iter: PBKDF2_ITERATIONS, alg: 'pbkdf2-sha256' };
  }

  async function verifyCredential(secret, cred) {
    if (!cred || !cred.salt || !cred.hash || !secret) return false;
    const h = await hashSecret(secret, cred.salt, cred.iter || PBKDF2_ITERATIONS);
    return safeEqual(h, cred.hash);
  }

  // Mật khẩu tạm: 10 ký tự, bỏ các ký tự dễ nhầm (0/O, 1/l/I)
  function randomTempPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const a = new Uint32Array(10);
    crypto.getRandomValues(a);
    let s = '';
    for (let i = 0; i < a.length; i++) s += chars[a[i] % chars.length];
    // Máy chủ yêu cầu có cả chữ và số → bảo đảm luôn có ít nhất 1 chữ số và 1 chữ cái
    const digits = '23456789', letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
    const r = new Uint32Array(4); crypto.getRandomValues(r);
    if (!/[0-9]/.test(s)) { const p = 4 + (r[0] % 6); s = s.slice(0, p) + digits[r[1] % digits.length] + s.slice(p + 1); }
    if (!/[A-Za-z]/.test(s)) { const p = r[2] % 4; s = s.slice(0, p) + letters[r[3] % letters.length] + s.slice(p + 1); }
    return s.slice(0, 4) + '-' + s.slice(4);
  }

  function randomPin(len) {
    // Bỏ các PIN dễ đoán (lặp lại, liên tiếp) để luôn qua được kiểm tra pinProblem
    for (let k = 0; k < 20; k++) {
      const a = new Uint32Array(len || 6);
      crypto.getRandomValues(a);
      const p = Array.from(a).map(n => String(n % 10)).join('');
      if (!/^(\d)\1+$/.test(p) && !'0123456789'.includes(p) && !'9876543210'.includes(p)) return p;
    }
    return '482615';
  }

  // Kiểm tra độ mạnh mật khẩu: ≥ 8 ký tự, có chữ và số
  function passwordProblem(pw) {
    if (!pw || pw.length < 8) return 'Mật khẩu phải có ít nhất 8 ký tự.';
    if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Mật khẩu phải có cả chữ và số.';
    if (/^(vpi@?\d+|password|matkhau|12345678)$/i.test(pw)) return 'Mật khẩu quá dễ đoán.';
    return '';
  }

  function pinProblem(pin) {
    if (!/^\d{4,6}$/.test(pin || '')) return 'Mã PIN phải gồm 4–6 chữ số.';
    if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) {
      return 'Mã PIN quá dễ đoán (số lặp lại hoặc liên tiếp).';
    }
    return '';
  }

  // ---------------- Phiên đăng nhập ----------------
  function readSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || !s.uid || !s.exp || Date.now() > s.exp) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return s;
    } catch (e) {
      return null;
    }
  }

  function startSession(uid) {
    const s = { uid, exp: Date.now() + SESSION_HOURS * 3600 * 1000, started: Date.now() };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }

  function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  // ---------------- Chống chèn mã (XSS) ----------------
  // App hiển thị dữ liệu bằng innerHTML và dùng dữ liệu trong onclick="...('x')".
  // Thay các ký tự có thể phá vỡ HTML/JS bằng ký tự Unicode trông tương tự.
  // Hàm có tính lũy đẳng (chạy nhiều lần cho kết quả như nhau).
  const NEUTRAL_MAP = { '<': '‹', '>': '›', '"': '”', "'": '’', '`': 'ˋ', '\\': '/' };
  const NEUTRAL_RE = /[<>"'`\\]/g;
  const SAFE_DATA_IMG = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;
  // Ảnh được phép hiển thị: base64 chuẩn hoặc tệp trong kho ảnh Supabase của App
  function safeImg(src) {
    const s = String(src || '');
    if (SAFE_DATA_IMG.test(s)) return s;
    const base = (global.VPI_CONFIG && global.VPI_CONFIG.supabaseUrl || '').replace(/\/+$/, '');
    if (base && s.startsWith(base + '/storage/v1/object/public/cdha-anh/') && /^[A-Za-z0-9:/._\-%]+$/.test(s)) return s;
    return '';
  }

  function neutralize(str) {
    if (typeof str !== 'string') return str;
    // v6.3: chỉ cho qua ảnh/chữ ký base64 đúng chuẩn (bảng ký tự base64 không có dấu nháy → không thoát được thuộc tính HTML).
    // Trước đây mọi chuỗi bắt đầu bằng "data:" đều được giữ nguyên → có thể bị lợi dụng chèn mã.
    if (SAFE_DATA_IMG.test(str)) return str;
    if (!NEUTRAL_RE.test(str)) { NEUTRAL_RE.lastIndex = 0; return str; }
    NEUTRAL_RE.lastIndex = 0;
    return str.replace(NEUTRAL_RE, ch => NEUTRAL_MAP[ch]);
  }

  function sanitizeDeep(obj, depth) {
    depth = depth || 0;
    if (depth > 40 || obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) {
        const v = obj[i];
        if (typeof v === 'string') obj[i] = neutralize(v);
        else if (v && typeof v === 'object') sanitizeDeep(v, depth + 1);
      }
      return obj;
    }
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (typeof v === 'string') obj[k] = neutralize(v);
      else if (v && typeof v === 'object') sanitizeDeep(v, depth + 1);
    }
    return obj;
  }

  // Thoát HTML cho nội dung mới viết ở v5
  function esc(v) {
    return String(v === undefined || v === null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // ---------------- Ngày tháng ----------------
  // Nhận 'YYYY-MM-DD' hoặc 'DD/MM/YYYY'. Trả về Date (00:00 giờ địa phương) hoặc null.
  function parseDate(str) {
    if (!str || typeof str !== 'string') return null;
    let m = str.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = str.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
    return null;
  }

  function daysUntil(str) {
    const d = parseDate(str);
    if (!d) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((d - today) / 86400000);
  }

  function daysLabel(n) {
    if (n === undefined || n === null || isNaN(n)) return 'Chưa có hạn';
    if (n >= 9999) return 'Không thời hạn';
    if (n < 0) return 'Quá hạn ' + Math.abs(n) + ' ngày';
    if (n === 0) return 'Hết hạn hôm nay';
    return 'Còn ' + n + ' ngày';
  }

  function formatDateVN(str) {
    const d = parseDate(str);
    if (!d) return str || '';
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  }

  global.VpiSec = {
    makeCredential, verifyCredential, randomTempPassword, randomPin,
    passwordProblem, pinProblem,
    readSession, startSession, clearSession,
    neutralize, sanitizeDeep, esc, safeImg,
    parseDate, daysUntil, daysLabel, formatDateVN,
    SESSION_HOURS
  };
})(window);
