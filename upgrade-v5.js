// =============================================================================
// CĐHA VPI v5 — MODULE NÂNG CẤP (upgrade-v5.js)
// Nạp SAU app.js. Ghi đè/bổ sung phương thức của RadOpsApp trước khi app khởi tạo.
//  1. Đăng nhập bằng mật khẩu/PIN băm PBKDF2, lưu tách riêng khỏi dữ liệu nghiệp vụ
//  2. Thiết lập quản trị viên lần đầu, cấp mật khẩu tạm, bắt buộc đổi mật khẩu
//  3. Phiên đăng nhập có hạn, khóa tài khoản, chặn leo thang quyền
//  4. Chống chèn mã (XSS) cho mọi dữ liệu lưu/nhập
//  5. Tự tính hạn GPBX, kiểm định, chứng chỉ ATBX theo ngày thực tế + danh sách việc gấp
//  6. Xuất Excel (.xlsx) nhiều trang
// =============================================================================
(function () {
  'use strict';
  if (typeof RadOpsApp === 'undefined' || typeof VpiSec === 'undefined') {
    console.error('[VPI v5] Thiếu app.js hoặc security.js');
    return;
  }

  const P = RadOpsApp.prototype;
  const S = VpiSec;
  const esc = S.esc;
  const CRED_KEY = 'radops_vpi_credentials_v5';
  const APP_VERSION = '5.0.0';
  window.RADOPS_VERSION = APP_VERSION;

  // ---------------------------------------------------------------------------
  // KHO THÔNG TIN XÁC THỰC (tách riêng: không nằm trong sao lưu, mã đồng bộ, snapshot)
  // { [staffId]: { pass: {salt,hash,iter}, pin: {...}, mustChange: bool, disabled: bool, updatedAt } }
  // ---------------------------------------------------------------------------
  function loadCreds() {
    try { return JSON.parse(localStorage.getItem(CRED_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveCreds(c) {
    try { localStorage.setItem(CRED_KEY, JSON.stringify(c)); } catch (e) { alert('Không lưu được thông tin đăng nhập: bộ nhớ trình duyệt đầy.'); }
  }
  function credOf(id) { return loadCreds()[id] || null; }
  function patchCred(id, patch) {
    const c = loadCreds();
    c[id] = Object.assign({}, c[id] || {}, patch, { updatedAt: new Date().toISOString() });
    saveCreds(c);
  }
  function anyAdminConfigured(app) {
    const c = loadCreds();
    return (app.data.staff || []).some(s => {
      const r = app.data.auth.roles[s.roleKey];
      return r && r.canManagePermissions && c[s.id] && c[s.id].pass && !c[s.id].disabled;
    });
  }

  function nowText() {
    return new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function deviceText() {
    const ua = navigator.userAgent || '';
    const kind = /iphone|ipad|android|mobile/i.test(ua) ? 'Điện thoại/Máy tính bảng' : 'Máy tính';
    return kind + ' • ' + (navigator.onLine ? 'Trực tuyến' : 'Ngoại tuyến');
  }
  function audit(app, member, action, status) {
    if (!app.data.auth.auditLogs) app.data.auth.auditLogs = [];
    app.data.auth.auditLogs.unshift({
      id: 'LOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      time: nowText(),
      userName: member ? member.name : 'Không xác định',
      role: member ? member.role : '',
      action: action,
      ip: deviceText(),
      status: status || 'success'
    });
    if (app.data.auth.auditLogs.length > 500) app.data.auth.auditLogs.length = 500;
    if (window.VpiV5 && typeof window.VpiV5.onAudit === 'function') {
      try { window.VpiV5.onAudit(app.data.auth.auditLogs[0]); } catch (e) {}
    }
  }

  // ---------------------------------------------------------------------------
  // DI CHUYỂN DỮ LIỆU CŨ & TÍNH TOÁN CÁC TRƯỜNG PHÁT SINH
  // ---------------------------------------------------------------------------
  const PLAINTEXT_FIELDS = ['pin', 'password', 'passCred', 'pinCred'];

  function stripSecrets(data) {
    (data.staff || []).forEach(m => {
      PLAINTEXT_FIELDS.forEach(f => { if (f in m) delete m[f]; });
      if (!m.username) m.username = String(m.code || m.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    });
    if (data.auth && data.auth.currentUser) delete data.auth.currentUser;
  }

  function thresholds(data) {
    const th = (data.hospital && data.hospital.thresholds) || {};
    return {
      licenseDays: th.licenseDays || 45,
      inspectionDays: th.inspectionDays || 30,
      certDays: th.certDays || 60
    };
  }

  function refreshDerived(data) {
    if (!data) return;
    const th = thresholds(data);

    (data.devices || []).forEach(d => {
      const lic = S.daysUntil(d.licenseExpiry);
      d.licenseDaysLeft = lic === null ? 9999 : lic;
      d.licenseAlertLevel = lic === null ? 'safe' : (lic <= th.licenseDays ? 'danger' : lic <= 90 ? 'warning' : 'safe');
      const ins = S.daysUntil(d.inspectionExpiry);
      d.inspectionDaysLeft = ins === null ? 9999 : ins;
      d.inspectionAlertLevel = ins === null ? 'safe' : (ins <= 7 ? 'danger' : ins <= th.inspectionDays ? 'warning' : 'safe');
    });

    (data.staff || []).forEach(m => {
      const n = S.daysUntil(m.certExpiry);
      if (n !== null) {
        m.daysLeft = n;
        m.status = n <= 30 ? 'danger' : n <= 90 ? 'warning' : 'safe';
      }
    });

    (data.maintenanceSchedules || []).forEach(s => {
      const n = S.daysUntil(s.inspectionExpiry || s.nextDate || s.dueDate);
      if (n !== null) s.daysLeft = n;
    });

    (data.radiationCertificates || []).forEach(c => {
      const n = S.daysUntil(c.expiryDate);
      if (n === null) return;
      c.daysLeft = n;
      if (n < 0) { c.status = 'warning'; c.statusText = 'Đã hết hạn – Cần đào tạo lại'; }
      else if (n <= th.certDays) { c.status = 'due_soon'; c.statusText = 'Sắp đến hạn (' + n + ' ngày)'; }
      else if (c.status !== 'active' && /hạn|đào tạo/i.test(c.statusText || '')) { c.status = 'active'; c.statusText = 'Còn hạn'; }
    });

    data.urgentTasks = buildUrgentTasks(data, th);
  }

  function buildUrgentTasks(data, th) {
    const tasks = [];
    (data.devices || []).forEach(d => {
      const isRad = d.category === 'Bức xạ' || d.isRadiationMonitored === true;
      if (isRad && d.licenseDaysLeft < 9999 && d.licenseDaysLeft <= th.licenseDays) {
        const expired = d.licenseDaysLeft < 0;
        tasks.push({
          id: 'AUTO-LIC-' + d.id, sortKey: d.licenseDaysLeft,
          title: d.name + ' (' + d.room + ')',
          description: expired
            ? 'Giấy phép bức xạ ' + (d.licenseNumber || '') + ' ĐÃ HẾT HẠN ngày ' + S.formatDateVN(d.licenseExpiry) + '. Tạm dừng phát tia và hoàn tất hồ sơ cấp lại.'
            : 'Giấy phép ' + (d.licenseNumber || '') + ' hết hạn ' + S.formatDateVN(d.licenseExpiry) + '. Nộp hồ sơ gia hạn trước ≥ 45 ngày (NĐ 142/2020).',
          deadline: S.daysLabel(d.licenseDaysLeft),
          level: 'danger', status: 'todo', category: 'Pháp lý ATBX',
          actionUrl: 'draft_dossier:' + d.id
        });
      }
      if (d.inspectionDaysLeft < 9999 && d.inspectionDaysLeft <= th.inspectionDays) {
        const expired = d.inspectionDaysLeft < 0;
        tasks.push({
          id: 'AUTO-INS-' + d.id, sortKey: d.inspectionDaysLeft,
          title: d.name + ' (' + d.room + ')',
          description: (expired ? 'Kiểm định/hiệu chuẩn ĐÃ HẾT HẠN ngày ' : 'Kiểm định/hiệu chuẩn hết hạn ngày ') + S.formatDateVN(d.inspectionExpiry) + '. Liên hệ đơn vị kiểm định đặt lịch.',
          deadline: S.daysLabel(d.inspectionDaysLeft),
          level: d.inspectionDaysLeft <= 7 ? 'danger' : 'warning', status: 'todo', category: 'Kiểm định thiết bị',
          actionUrl: 'schedule_inspection:' + d.id
        });
      }
    });
    (data.staff || []).forEach(m => {
      if (typeof m.daysLeft === 'number' && S.parseDate(m.certExpiry) && m.daysLeft <= th.certDays) {
        tasks.push({
          id: 'AUTO-CERT-' + m.id, sortKey: m.daysLeft,
          title: 'Đào tạo lại ATBX: ' + m.name,
          description: 'Chứng chỉ ATBX ' + (m.daysLeft < 0 ? 'đã hết hạn' : 'hết hạn') + ' ngày ' + S.formatDateVN(m.certExpiry) + ' (chu kỳ 3 năm – TT 02/2022/TT-BKHCN).',
          deadline: S.daysLabel(m.daysLeft),
          level: m.daysLeft <= 30 ? 'danger' : 'warning', status: 'todo', category: 'Đào tạo ATBX',
          actionUrl: 'register_training'
        });
      }
    });
    tasks.sort((a, b) => a.sortKey - b.sortKey);
    return tasks;
  }

  // Tổng hợp tuân thủ ATBX tính từ dữ liệu thật (thay cho số cứng trên Tổng quan)
  P.getComplianceSummary = function () {
    const data = this.data || {};
    const th = thresholds(data);
    let total = 0, valid = 0, licDue = 0, insDue = 0, certDue = 0, worst = null;
    (data.devices || []).forEach(d => {
      const isRad = d.category === 'Bức xạ' || d.isRadiationMonitored === true;
      if (isRad && d.licenseDaysLeft < 9999) {
        total++; if (d.licenseDaysLeft >= 0) valid++;
        if (d.licenseDaysLeft <= th.licenseDays) {
          licDue++;
          if (!worst || d.licenseDaysLeft < worst.licenseDaysLeft) worst = d;
        }
      }
      if (d.inspectionDaysLeft < 9999) {
        total++; if (d.inspectionDaysLeft >= 0) valid++;
        if (d.inspectionDaysLeft <= th.inspectionDays) insDue++;
      }
    });
    (data.staff || []).forEach(m => {
      if (typeof m.daysLeft === 'number' && S.parseDate(m.certExpiry)) {
        total++; if (m.daysLeft >= 0) valid++;
        if (m.daysLeft <= th.certDays) certDue++;
      }
    });
    return { pct: total ? Math.floor(valid / total * 100) : 100, licDue, insDue, certDue, worst, licenseDays: th.licenseDays };
  };

  // ---------------------------------------------------------------------------
  // NẠP / LƯU DỮ LIỆU
  // ---------------------------------------------------------------------------
  const origLoad = P.loadData;
  P.loadData = function () {
    const data = origLoad.call(this);
    try {
      stripSecrets(data);
      S.sanitizeDeep(data);
      const sess = S.readSession();
      data.auth.currentUserId = sess ? sess.uid : null;
      refreshDerived(data);
      // Xóa ngay các mật khẩu gốc còn sót trong bộ nhớ cũ (v4)
      localStorage.setItem('radops_vpi_data_v4_rbac', JSON.stringify(data));
      localStorage.removeItem('radops_vpi_checksum_v1');
      purgeSnapshotSecrets();
    } catch (e) { console.error('[VPI v5] migrate', e); }
    return data;
  };

  function purgeSnapshotSecrets() {
    try {
      const raw = localStorage.getItem('radops_vpi_snapshots_v1');
      if (!raw || !/"(pin|password)"\s*:/.test(raw)) return;
      const snaps = JSON.parse(raw);
      snaps.forEach(s => { if (s && s.data) stripSecrets(s.data); });
      localStorage.setItem('radops_vpi_snapshots_v1', JSON.stringify(snaps));
    } catch (e) {}
  }

  const origSave = P.saveData;
  P.saveData = function (snap) {
    if (this.data) {
      stripSecrets(this.data);
      S.sanitizeDeep(this.data);
    }
    return origSave.call(this, snap);
  };

  // ---------------------------------------------------------------------------
  // PHIÊN ĐĂNG NHẬP
  // ---------------------------------------------------------------------------
  P.getCurrentUser = function () {
    const id = this.data && this.data.auth && this.data.auth.currentUserId;
    if (!id) return null;
    if (!this._sess || this._sess.uid !== id || Date.now() > this._sess.exp) this._sess = S.readSession();
    if (!this._sess || this._sess.uid !== id) { this.data.auth.currentUserId = null; return null; }
    const m = (this.data.staff || []).find(s => s.id === id);
    if (!m) return null;
    const c = credOf(m.id);
    if (c && c.disabled) return null;
    return m;
  };

  const origLogout = P.logout;
  P.logout = function () {
    origLogout.call(this);
    if (!this.data.auth.currentUserId) { S.clearSession(); this._sess = null; }
  };

  P.completeLogin = function (member, method) {
    this.resetFailedLoginAttempts();
    this.isSessionLocked = false;
    this.lastUserActivity = Date.now();
    this._sess = S.startSession(member.id);
    this.data.auth.currentUserId = member.id;
    member.lastExternalLogin = nowText();
    audit(this, member, 'Đăng nhập thành công (' + method + ')', 'success');
    this.saveData(false);
    this.closeModal();
    this.render();
  };

  function failMessage(res) {
    return res.locked
      ? '⛔ Đã tạm khóa đăng nhập 15 phút do nhập sai 5 lần liên tiếp.'
      : '❌ Mật khẩu hoặc mã PIN không đúng. Còn ' + res.remainingAttempts + ' lần thử trước khi bị khóa 15 phút.';
  }

  function preLoginCheck(app, member) {
    if (app.isBruteForceLocked()) return '⛔ Hệ thống đang tạm khóa do nhập sai nhiều lần. Thử lại sau ' + app.getLockoutRemainingMinutes() + ' phút.';
    const c = credOf(member.id);
    if (c && c.disabled) return '⛔ Tài khoản ' + member.name + ' đang bị khóa. Liên hệ quản trị viên.';
    if (app.data.auth.locationMode === 'external' && !member.allowExternalAccess) {
      return '⛔ Tài khoản ' + member.name + ' chưa được cấp quyền truy cập ngoại viện.';
    }
    if (!c || (!c.pass && !c.pin)) return '🔑 Tài khoản ' + member.name + ' chưa được kích hoạt. Liên hệ KTV Trưởng / Lãnh đạo Khoa để được cấp mật khẩu tạm.';
    return '';
  }

  async function verifyMember(member, secret) {
    const c = credOf(member.id) || {};
    if (await S.verifyCredential(secret, c.pass)) return 'Mật khẩu';
    if (await S.verifyCredential(secret, c.pin)) return 'Mã PIN';
    return '';
  }

  P.handleFormLogin = async function () {
    const errBox = document.getElementById('staff-login-error');
    const show = (msg) => { if (errBox) { errBox.textContent = msg; errBox.classList.remove('hidden'); } else alert(msg); };
    if (errBox) errBox.classList.add('hidden');

    const userInput = (document.getElementById('inp-staff-username')?.value || '').trim();
    const selId = document.getElementById('inp-staff-user-select')?.value || '';
    const pass = document.getElementById('inp-staff-login-pass')?.value || '';

    let member = null;
    if (userInput) {
      const q = userInput.toLowerCase();
      const qn = q.replace(/[^a-z0-9]/g, '');
      member = (this.data.staff || []).find(s =>
        (s.username && s.username.toLowerCase() === q) ||
        (s.code && s.code.toLowerCase().replace(/[^a-z0-9]/g, '') === qn));
    }
    if (!member && selId) member = (this.data.staff || []).find(s => s.id === selId);
    if (!member) return show('❌ Không tìm thấy tài khoản. Kiểm tra lại Mã NV hoặc Tên đăng nhập.');
    if (!pass) return show('Vui lòng nhập mật khẩu hoặc mã PIN.');

    const problem = preLoginCheck(this, member);
    if (problem) return show(problem);

    const btn = document.querySelector('form [type="submit"]');
    if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
    try {
      const method = await verifyMember(member, pass);
      if (method) {
        this.completeLogin(member, method);
      } else {
        const res = this.recordFailedLoginAttempt(member.name);
        show(failMessage(res));
      }
    } catch (e) {
      show('Lỗi xác thực: ' + e.message);
    } finally {
      if (btn) { btn.disabled = false; btn.style.opacity = ''; }
    }
  };

  P.switchUser = async function (staffId, pinInput, staffCode) {
    const member = this.findStaff(staffId, staffCode || null);
    if (!member) return false;
    const problem = preLoginCheck(this, member);
    if (problem) { alert(problem); return false; }
    if (pinInput === null || pinInput === undefined || pinInput === '') {
      this.openPinLoginModal(member.id, member.code);
      return false;
    }
    const method = await verifyMember(member, String(pinInput));
    if (!method) {
      const res = this.recordFailedLoginAttempt(member.name);
      alert(failMessage(res));
      this.clearPinInput();
      return false;
    }
    this.completeLogin(member, method);
    return true;
  };

  P.unlockSession = async function (pinInput) {
    const me = this.getCurrentUser();
    if (!me) { this.isSessionLocked = false; this.render(); return; }
    if (this.isBruteForceLocked()) {
      alert('⛔ Đang tạm khóa do nhập sai nhiều lần. Thử lại sau ' + this.getLockoutRemainingMinutes() + ' phút.');
      return;
    }
    const method = await verifyMember(me, String(pinInput || '').trim());
    if (method) {
      this.resetFailedLoginAttempts();
      this.isSessionLocked = false;
      this.lastUserActivity = Date.now();
      this.render();
    } else {
      const res = this.recordFailedLoginAttempt(me.name);
      alert(failMessage(res));
      if (res.locked) { this.data.auth.currentUserId = null; S.clearSession(); this._sess = null; this.isSessionLocked = false; }
      this.render();
    }
  };

  // ---------------------------------------------------------------------------
  // RENDER: thiết lập lần đầu & bắt buộc đổi mật khẩu
  // ---------------------------------------------------------------------------
  const origRender = P.render;
  P.render = function () {
    const appEl = document.getElementById('app-container');
    if (!appEl) return;
    try { refreshDerived(this.data); } catch (e) { console.error(e); }

    if (!anyAdminConfigured(this)) {
      appEl.innerHTML = this.renderFirstRunSetup();
      if (window.lucide) window.lucide.createIcons();
      return;
    }
    const me = this.getCurrentUser();
    if (me && !this.isSessionLocked) {
      const c = credOf(me.id);
      if (c && c.mustChange) {
        appEl.innerHTML = this.renderForcedPasswordChange(me);
        if (window.lucide) window.lucide.createIcons();
        return;
      }
    }
    return origRender.call(this);
  };

  const INPUT = 'w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500';

  function pwFields(prefix, needCurrent, pinRequired) {
    return `
      ${needCurrent ? `
      <div>
        <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Mật khẩu hiện tại</label>
        <input type="password" id="${prefix}-cur" autocomplete="current-password" class="${INPUT}">
      </div>` : ''}
      <div>
        <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Mật khẩu mới <span class="text-red-500">*</span></label>
        <input type="password" id="${prefix}-new" autocomplete="new-password" class="${INPUT}" placeholder="Ít nhất 8 ký tự, có chữ và số">
      </div>
      <div>
        <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Nhập lại mật khẩu mới <span class="text-red-500">*</span></label>
        <input type="password" id="${prefix}-new2" autocomplete="new-password" class="${INPUT}">
      </div>
      <div>
        <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Mã PIN mở nhanh (4–6 số) ${pinRequired ? '<span class="text-red-500">*</span>' : '<span class="font-normal text-slate-400">(để trống nếu giữ nguyên)</span>'}</label>
        <input type="password" id="${prefix}-pin" inputmode="numeric" maxlength="6" autocomplete="off" class="${INPUT} font-mono tracking-widest">
      </div>
      <div id="${prefix}-err" class="hidden bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 p-2.5 rounded-xl font-semibold"></div>`;
  }

  function readPwFields(prefix, pinRequired) {
    const v = id => (document.getElementById(prefix + '-' + id)?.value || '');
    const out = { cur: v('cur'), pw: v('new'), pw2: v('new2'), pin: v('pin').trim() };
    out.error = S.passwordProblem(out.pw) ||
      (out.pw !== out.pw2 ? 'Hai lần nhập mật khẩu mới không khớp.' : '') ||
      ((pinRequired || out.pin) ? S.pinProblem(out.pin) : '');
    return out;
  }

  function showErr(prefix, msg) {
    const el = document.getElementById(prefix + '-err');
    if (el) { el.textContent = msg; el.classList.remove('hidden'); } else alert(msg);
  }

  P.renderFirstRunSetup = function () {
    const roles = this.data.auth.roles;
    const admins = (this.data.staff || []).filter(s => roles[s.roleKey] && roles[s.roleKey].canManagePermissions);
    return `
      <div class="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-50 dark:bg-slate-900">
        <div class="max-w-md mx-auto space-y-4">
          <div class="bg-gradient-to-br from-blue-900 to-indigo-900 text-white p-5 rounded-3xl text-center space-y-1">
            <img src="logo-vpi.png" alt="Logo" class="w-14 h-14 mx-auto rounded-2xl bg-white p-1.5">
            <h1 class="text-base font-extrabold mt-2">Thiết lập bảo mật lần đầu — CĐHA VPI v5</h1>
            <p class="text-xs text-blue-200">Phiên bản mới đã xóa toàn bộ mật khẩu cũ (vốn bị lộ công khai). Hãy tạo tài khoản quản trị để bắt đầu.</p>
          </div>
          <form onsubmit="event.preventDefault(); radOpsApp.submitFirstRunSetup();" class="bg-white dark:bg-slate-800 rounded-3xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm space-y-3 text-xs">
            <div>
              <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Quản trị viên <span class="text-red-500">*</span></label>
              <select id="fr-admin" class="${INPUT}" onchange="document.getElementById('fr-username').value = (radOpsApp.data.staff.find(s => s.id === this.value) || {}).username || ''">
                ${admins.map(s => `<option value="${esc(s.id)}">${esc(s.name)} — ${esc(roles[s.roleKey].title)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Tên đăng nhập <span class="text-red-500">*</span></label>
              <input type="text" id="fr-username" value="${esc(admins[0] ? admins[0].username : '')}" autocomplete="username" class="${INPUT} font-mono">
            </div>
            ${pwFields('fr', false, true)}
            <button type="submit" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-3 rounded-xl text-sm">Tạo tài khoản quản trị & đăng nhập</button>
            <p class="text-[11px] text-slate-500 leading-relaxed">Sau khi đăng nhập, vào <strong>Nhân sự → Quản lý tài khoản</strong> để cấp mật khẩu tạm cho từng nhân viên. Mật khẩu được mã hóa một chiều, không ai (kể cả quản trị viên) xem lại được.</p>
          </form>
        </div>
      </div>
      <div id="modal-container"></div>`;
  };

  P.submitFirstRunSetup = async function () {
    if (anyAdminConfigured(this)) { this.render(); return; }
    const id = document.getElementById('fr-admin')?.value;
    const member = (this.data.staff || []).find(s => s.id === id);
    const roles = this.data.auth.roles;
    if (!member || !roles[member.roleKey] || !roles[member.roleKey].canManagePermissions) return showErr('fr', 'Vui lòng chọn quản trị viên hợp lệ.');
    const username = (document.getElementById('fr-username')?.value || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (username.length < 3) return showErr('fr', 'Tên đăng nhập cần ít nhất 3 ký tự (chữ thường, số, dấu . _ -).');
    if (this.data.staff.some(s => s !== member && (s.username || '').toLowerCase() === username)) return showErr('fr', 'Tên đăng nhập đã được dùng.');
    const f = readPwFields('fr', true);
    if (f.error) return showErr('fr', f.error);
    member.username = username;
    patchCred(member.id, { pass: await S.makeCredential(f.pw), pin: await S.makeCredential(f.pin), mustChange: false, disabled: false });
    audit(this, member, 'Thiết lập tài khoản quản trị lần đầu (v5)', 'success');
    this.completeLogin(member, 'Thiết lập lần đầu');
  };

  P.renderForcedPasswordChange = function (me) {
    return `
      <div class="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-50 dark:bg-slate-900">
        <div class="max-w-md mx-auto space-y-4">
          <div class="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-4 rounded-2xl text-xs text-amber-900 dark:text-amber-200">
            <div class="font-extrabold text-sm mb-1">Xin chào ${esc(me.name)}</div>
            Bạn đang dùng <strong>mật khẩu tạm</strong>. Vui lòng đặt mật khẩu và mã PIN riêng trước khi tiếp tục.
          </div>
          <form onsubmit="event.preventDefault(); radOpsApp.submitChangePassword(true);" class="bg-white dark:bg-slate-800 rounded-3xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm space-y-3 text-xs">
            ${pwFields('cp', false, true)}
            <button type="submit" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-3 rounded-xl text-sm">Lưu & tiếp tục</button>
            <button type="button" onclick="radOpsApp.forceLogout()" class="w-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 rounded-xl">Đăng xuất</button>
          </form>
        </div>
      </div>
      <div id="modal-container"></div>`;
  };

  P.forceLogout = function () {
    const me = this.getCurrentUser();
    if (me) audit(this, me, 'Đăng xuất', 'success');
    this.data.auth.currentUserId = null;
    S.clearSession(); this._sess = null;
    this.saveData(false);
    this.closeModal();
    this.render();
  };

  P.openChangePasswordModal = function () {
    const me = this.getCurrentUser();
    if (!me) return;
    this.showModal(`
      <form onsubmit="event.preventDefault(); radOpsApp.submitChangePassword(false);" class="p-5 space-y-3 text-xs">
        <div class="flex items-start justify-between">
          <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Đổi mật khẩu & mã PIN</h3>
          <button type="button" onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        ${pwFields('cp', true, false)}
        <button type="submit" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-3 rounded-xl">Lưu thay đổi</button>
      </form>`);
  };

  P.submitChangePassword = async function (forced) {
    const me = this.getCurrentUser();
    if (!me) return;
    const c = credOf(me.id) || {};
    const f = readPwFields('cp', forced || !c.pin);
    if (f.error) return showErr('cp', f.error);
    if (!forced && !(await S.verifyCredential(f.cur, c.pass))) return showErr('cp', 'Mật khẩu hiện tại không đúng.');
    const patch = { pass: await S.makeCredential(f.pw), mustChange: false };
    if (f.pin) patch.pin = await S.makeCredential(f.pin);
    patchCred(me.id, patch);
    audit(this, me, forced ? 'Đổi mật khẩu tạm lần đầu' : 'Đổi mật khẩu / mã PIN', 'success');
    this.saveData(false);
    this.closeModal();
    this.render();
    alert('✅ Đã cập nhật mật khẩu' + (f.pin ? ' và mã PIN' : '') + ' thành công.');
  };

  // ---------------------------------------------------------------------------
  // QUẢN LÝ TÀI KHOẢN (chỉ người có quyền phân quyền)
  // ---------------------------------------------------------------------------
  function requirePerm(app, perm, msg) {
    const me = app.getCurrentUser();
    const role = app.getCurrentUserRole();
    if (!me || !role || !role[perm]) {
      alert(msg || '⛔ Bạn không có quyền thực hiện chức năng này.');
      return false;
    }
    return true;
  }

  P.openAccountListModal = function () {
    if (!requirePerm(this, 'canManagePermissions', '⛔ Chỉ KTV Trưởng / Lãnh đạo Khoa được quản lý tài khoản.')) return;
    const me = this.getCurrentUser();
    const creds = loadCreds();
    const roles = this.data.auth.roles;
    const rows = (this.data.staff || []).map((m, i) => {
      const c = creds[m.id] || {};
      const status = c.disabled ? ['Đã khóa', 'bg-slate-200 text-slate-600'] :
        !c.pass ? ['Chưa kích hoạt', 'bg-red-100 text-red-700'] :
        c.mustChange ? ['Chờ đổi MK tạm', 'bg-amber-100 text-amber-800'] :
        ['Hoạt động', 'bg-emerald-100 text-emerald-700'];
      return `
        <tr class="border-b border-slate-100 dark:border-slate-800">
          <td class="p-2 text-center text-slate-400">${i + 1}</td>
          <td class="p-2"><div class="font-bold text-slate-900 dark:text-white">${esc(m.name)}</div><div class="text-[10px] text-slate-400 font-mono">${esc(m.code)}</div></td>
          <td class="p-2 text-slate-600 dark:text-slate-300">${esc((roles[m.roleKey] || {}).title || m.role)}</td>
          <td class="p-2 font-mono font-bold text-blue-700 dark:text-blue-300">${esc(m.username || '')}</td>
          <td class="p-2"><span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${status[1]}">${status[0]}</span></td>
          <td class="p-2 text-center">
            <button onclick="radOpsApp.toggleExternalAccess('${esc(m.id)}'); radOpsApp.openAccountListModal()" class="text-[10px] font-bold px-2 py-0.5 rounded-full ${m.allowExternalAccess ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}">${m.allowExternalAccess ? '✓ Bật' : '✕ Tắt'}</button>
          </td>
          <td class="p-2 text-center whitespace-nowrap">
            <button onclick="radOpsApp.issueTempCredentials('${esc(m.id)}')" class="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold">${c.pass ? 'Đặt lại MK' : 'Cấp MK tạm'}</button>
            ${m.id !== me.id ? `<button onclick="radOpsApp.toggleAccountDisabled('${esc(m.id)}')" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold">${c.disabled ? 'Mở khóa' : 'Khóa'}</button>` : ''}
          </td>
        </tr>`;
    }).join('');

    this.showModal(`
      <div class="p-5 space-y-4 max-h-[90vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between">
          <div>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Quản lý tài khoản đăng nhập</h3>
            <div class="text-slate-500">Mật khẩu được mã hóa một chiều — không hiển thị, chỉ có thể cấp lại.</div>
          </div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <input type="text" oninput="radOpsApp.filterAccountList(this.value)" placeholder="Tìm theo tên, mã NV, tên đăng nhập..." class="${INPUT}">
        <div class="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-2xl">
          <table class="w-full text-left">
            <thead><tr class="bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200">
              <th class="p-2">#</th><th class="p-2">Nhân sự</th><th class="p-2">Vai trò</th><th class="p-2">Tên đăng nhập</th><th class="p-2">Trạng thái</th><th class="p-2 text-center">Ngoại viện</th><th class="p-2 text-center">Thao tác</th>
            </tr></thead>
            <tbody id="acc-table-body" class="bg-white dark:bg-slate-900">${rows}</tbody>
          </table>
        </div>
        <ul class="list-disc list-inside text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
          <li>“Cấp MK tạm” tạo mật khẩu + PIN ngẫu nhiên, hiển thị <strong>một lần</strong>. Nhân viên phải đổi ở lần đăng nhập đầu.</li>
          <li>Nhập sai 5 lần sẽ bị khóa 15 phút. Phiên đăng nhập tự hết hạn sau ${S.SESSION_HOURS} giờ, tự khóa màn hình sau 15 phút không thao tác.</li>
        </ul>
      </div>`, 'max-w-4xl');
  };

  P.issueTempCredentials = async function (staffId) {
    if (!requirePerm(this, 'canManagePermissions')) return;
    const m = (this.data.staff || []).find(s => s.id === staffId);
    if (!m) return;
    if (!confirm('Cấp mật khẩu tạm mới cho ' + m.name + '?\nMật khẩu cũ của tài khoản này sẽ không dùng được nữa.')) return;
    const tempPw = S.randomTempPassword();
    const tempPin = S.randomPin(6);
    if (!m.username) m.username = String(m.code || m.id).toLowerCase().replace(/[^a-z0-9]/g, '');
    patchCred(m.id, { pass: await S.makeCredential(tempPw), pin: await S.makeCredential(tempPin), mustChange: true, disabled: false });
    audit(this, this.getCurrentUser(), 'Cấp mật khẩu tạm cho ' + m.name, 'success');
    this.saveData(false);
    this._lastIssued = 'Tài khoản CĐHA VPI\nTên đăng nhập: ' + m.username + '\nMật khẩu tạm: ' + tempPw + '\nMã PIN tạm: ' + tempPin + '\n(Bắt buộc đổi ở lần đăng nhập đầu tiên)';
    this.showModal(`
      <div class="p-5 space-y-3 text-xs">
        <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Mật khẩu tạm cho ${esc(m.name)}</h3>
        <div class="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 rounded-xl text-amber-900 dark:text-amber-200">Thông tin chỉ hiển thị <strong>một lần</strong>. Hãy trao trực tiếp cho nhân viên, không gửi qua nhóm chat chung.</div>
        <div class="grid grid-cols-3 gap-2 font-mono text-center">
          <div class="bg-slate-50 dark:bg-slate-900 p-2 rounded-xl"><div class="text-[10px] text-slate-400 font-sans">Tên đăng nhập</div><div class="font-bold text-blue-700 dark:text-blue-300 break-all">${esc(m.username)}</div></div>
          <div class="bg-slate-50 dark:bg-slate-900 p-2 rounded-xl"><div class="text-[10px] text-slate-400 font-sans">Mật khẩu tạm</div><div class="font-bold text-emerald-700 dark:text-emerald-300">${esc(tempPw)}</div></div>
          <div class="bg-slate-50 dark:bg-slate-900 p-2 rounded-xl"><div class="text-[10px] text-slate-400 font-sans">PIN tạm</div><div class="font-bold text-amber-700 dark:text-amber-300">${esc(tempPin)}</div></div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button onclick="radOpsApp.copyIssuedCredential()" class="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 rounded-xl">Sao chép</button>
          <button onclick="radOpsApp._lastIssued = null; radOpsApp.openAccountListModal()" class="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 rounded-xl">Xong</button>
        </div>
      </div>`);
  };

  P.copyIssuedCredential = function () {
    const t = this._lastIssued;
    if (!t) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(() => alert('Đã sao chép.'), () => prompt('Sao chép:', t));
    } else prompt('Sao chép:', t);
  };
  P.copyCredential = function () { alert('Chức năng đã bỏ ở v5: mật khẩu không còn được lưu dạng đọc được.'); };

  P.toggleAccountDisabled = function (staffId) {
    if (!requirePerm(this, 'canManagePermissions')) return;
    const m = (this.data.staff || []).find(s => s.id === staffId);
    const me = this.getCurrentUser();
    if (!m || m.id === me.id) return;
    const c = credOf(m.id) || {};
    patchCred(m.id, { disabled: !c.disabled });
    audit(this, me, (c.disabled ? 'Mở khóa' : 'Khóa') + ' tài khoản ' + m.name, 'success');
    this.saveData(false);
    this.openAccountListModal();
  };

  // ---------------------------------------------------------------------------
  // CHẶN THAO TÁC NHẠY CẢM KHI KHÔNG ĐỦ QUYỀN
  // ---------------------------------------------------------------------------
  function guard(name, perm, msg) {
    const orig = P[name];
    if (typeof orig !== 'function') return;
    P[name] = function () {
      if (!requirePerm(this, perm, msg)) return;
      return orig.apply(this, arguments);
    };
  }
  const ADMIN_MSG = '⛔ Chỉ KTV Trưởng / Lãnh đạo Khoa được thực hiện thao tác khôi phục / nhập / xóa dữ liệu.';
  ['resetData', 'applySyncCode', 'handleImportJSON', 'triggerImportJSON', 'triggerImportBackupFile',
   'handleBackupFileUpload', 'rollbackSnapshot', 'deleteSnapshot', 'deleteStaff', 'deleteDevice']
    .forEach(n => guard(n, 'canManagePermissions', ADMIN_MSG));
  ['openCloudSyncModal', 'exportDataJSON', 'exportSecureBackup', 'exportDossierPackage']
    .forEach(n => guard(n, 'canExportReport', '⛔ Tài khoản của bạn không có quyền xuất dữ liệu.'));

  // In báo cáo: phải đăng nhập
  const origPrint = P.openUniversalPrintModal;
  P.openUniversalPrintModal = function () {
    if (!this.getCurrentUser()) { alert('Vui lòng đăng nhập để in báo cáo.'); return; }
    return origPrint.apply(this, arguments);
  };

  // Việc cần làm gấp: mở đúng thiết bị
  const origUrgent = P.handleUrgentAction;
  P.handleUrgentAction = function (actionUrl) {
    const [kind, devId] = String(actionUrl || '').split(':');
    if (devId && kind === 'draft_dossier') return this.openDossierModal(devId);
    if (devId && kind === 'schedule_inspection') return this.openScheduleInspectionModal(devId);
    return origUrgent.call(this, kind);
  };

  // ---------------------------------------------------------------------------
  // XUẤT EXCEL (.xlsx) — thư viện SheetJS nạp khi cần
  // ---------------------------------------------------------------------------
  const XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = XLSX_URL;
      s.onload = () => resolve(window.XLSX);
      s.onerror = () => reject(new Error('Không tải được thư viện Excel (kiểm tra kết nối mạng).'));
      document.head.appendChild(s);
    });
  }

  function genericRows(arr) {
    return (arr || []).map(o => {
      const r = {};
      Object.keys(o || {}).forEach(k => {
        const v = o[k];
        if (v === null || v === undefined) return;
        if (typeof v === 'string' && (v.startsWith('data:') || v.length > 500)) return;
        if (typeof v === 'object') return;
        r[k] = v;
      });
      return r;
    });
  }

  P.exportExcelWorkbook = async function () {
    if (!this.getCurrentUser()) { alert('Vui lòng đăng nhập trước.'); return; }
    if (!requirePerm(this, 'canExportReport', '⛔ Tài khoản của bạn không có quyền xuất báo cáo.')) return;
    let XLSX;
    try { XLSX = await loadXlsx(); } catch (e) { alert(e.message); return; }
    refreshDerived(this.data);
    const d = this.data;
    const wb = XLSX.utils.book_new();
    const add = (name, rows) => {
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Ghi chú': 'Không có dữ liệu' }]);
      XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
    };
    add('Thiết bị', (d.devices || []).map((x, i) => ({
      'STT': i + 1, 'Mã': x.code, 'Tên thiết bị': x.name, 'Nhóm': x.category, 'Model': x.model,
      'Hãng': x.manufacturer, 'Số serial': x.serialNumber, 'Phòng': x.room, 'Người phụ trách': x.personInCharge,
      'Số giấy phép': x.licenseNumber, 'Hạn giấy phép': S.formatDateVN(x.licenseExpiry), 'GP còn (ngày)': x.licenseDaysLeft >= 9999 ? '' : x.licenseDaysLeft,
      'Số kiểm định': x.inspectionNumber, 'Hạn kiểm định': S.formatDateVN(x.inspectionExpiry), 'KĐ còn (ngày)': x.inspectionDaysLeft >= 9999 ? '' : x.inspectionDaysLeft,
      'Trạng thái': x.statusText || x.status
    })));
    add('Nhân sự & ATBX', (d.staff || []).map((x, i) => ({
      'STT': i + 1, 'Mã NV': x.code, 'Họ tên': x.name, 'Chức danh': x.role, 'Điện thoại': x.phone,
      'Số CCHN': x.cchnNumber, 'Phạm vi CCHN': x.cchnScope, 'Chứng chỉ ATBX': x.radiationCert,
      'Ngày cấp': S.formatDateVN(x.certDate), 'Hạn chứng chỉ': S.formatDateVN(x.certExpiry), 'Còn (ngày)': x.daysLeft,
      'Mã liều kế TLD': x.tldCode || x.tldBadgeCode, 'Liều năm (mSv)': x.tldDose2026 ? x.tldDose2026.total : ''
    })));
    add('Việc cần làm gấp', (d.urgentTasks || []).map((x, i) => ({
      'STT': i + 1, 'Nội dung': x.title, 'Mô tả': x.description, 'Thời hạn': x.deadline, 'Nhóm': x.category,
      'Mức độ': x.level === 'danger' ? 'Khẩn' : 'Cảnh báo'
    })));
    add('Chứng nhận ATBX', genericRows(d.radiationCertificates));
    add('Liều kế TLD', genericRows(d.dosimetryReports));
    add('Lịch bảo trì', genericRows(d.maintenanceSchedules));
    add('Nhật ký bảo trì', genericRows(d.maintenanceLogs));
    add('Nhật ký vận hành', genericRows(d.deviceLogs));
    add('Tài sản phòng', genericRows(d.roomAssets));
    add('Điều chuyển', genericRows(d.transfers));
    add('Nhật ký truy cập', genericRows(d.auth.auditLogs));
    const date = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, 'CDHA-VPI-bao-cao-' + date + '.xlsx');
    audit(this, this.getCurrentUser(), 'Xuất báo cáo Excel', 'success');
    this.saveData(false);
  };

  // Dùng chung cho cloud-v5.js
  window.VpiV5 = { refreshDerived, stripSecrets, baseRender: origRender, audit, requirePerm };

  console.info('[VPI] CĐHA VPI phiên bản ' + APP_VERSION + ' đã nạp lớp bảo mật.');
})();
