// =============================================================================
// CĐHA VPI v6.3 — AN TOÀN DỮ LIỆU & KIỂM TRA HỆ THỐNG (secure-v63.js)
//  1. Ảnh (tài sản, bảo trì…) chuyển sang kho ảnh riêng "cdha-anh" trước khi lưu lên máy chủ
//     → dữ liệu nhẹ, lịch sử phiên bản không bị nhân bản ảnh (tránh đầy 500 MB gói miễn phí)
//  2. Bản lưu tự động theo ngày (90 ngày) + khôi phục về ngày bất kỳ (quản trị)
//  3. "Kiểm tra hệ thống": máy chủ, phiên bản, dung lượng, tính năng SQL, sao lưu, dữ liệu chưa lưu
//  4. Sao lưu toàn bộ ra tệp (không còn lỗi tệp lớn trên điện thoại) + nhắc quản trị sao lưu hằng tuần
// Cần chạy supabase/08-kho-anh-ban-luu-ngay.sql. Nạp SAU assets-v62.js, TRƯỚC update-v55.js
// =============================================================================
(function () {
  'use strict';
  if (typeof RadOpsApp === 'undefined' || !window.VpiSec) return;
  const P = RadOpsApp.prototype;
  const S = window.VpiSec;
  const esc = (v) => S.esc(v === undefined || v === null ? '' : String(v));
  const BUCKET = 'cdha-anh';
  const BIG = 30000; // ảnh > ~22 KB thì đưa ra kho (chữ ký tay nhỏ hơn, giữ nguyên)
  const IMG_RE = /^data:image\/(jpeg|jpg|png|webp);base64,/;
  const LS_BACKUP = 'vpi_last_full_backup';
  const sb = () => window.VpiCloud && window.VpiCloud.sb;
  const isAdmin = (app) => !!(app.cloud && app.cloud.account && app.cloud.account.is_admin);
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const KEYS = () => (window.VpiCloud && window.VpiCloud.SYNC_KEYS) || ['hospital', 'devices', 'radiationRecords', 'staff', 'rooms', 'roomAssets', 'assetInventorySessions', 'assetTransactions',
    'deviceLogs', 'transfers', 'maintenanceSchedules', 'radiationCertificates', 'dosimetryReports', 'rewardsAndDisciplines', 'broadcastNotices', 'workOrders', 'maintenanceLogs'];

  // ===========================================================================
  // 1. ĐƯA ẢNH RA KHO ẢNH RIÊNG
  // ===========================================================================
  function findBigImages(obj, out, depth) {
    if (!obj || typeof obj !== 'object' || depth > 12) return out;
    const keys = Array.isArray(obj) ? obj.keys() : Object.keys(obj);
    for (const k of keys) {
      const v = obj[k];
      if (typeof v === 'string') { if (v.length > BIG && IMG_RE.test(v)) out.push({ holder: obj, key: k, value: v }); }
      else if (v && typeof v === 'object') findBigImages(v, out, depth + 1);
    }
    return out;
  }
  function dataUrlToBlob(u) {
    const m = /^data:([^;]+);base64,(.*)$/.exec(u);
    const bin = atob(m[2].replace(/\s+/g, ''));
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: m[1] === 'image/jpg' ? 'image/jpeg' : m[1] });
  }
  const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  async function uploadImage(dataUrl, folder) {
    const blob = dataUrlToBlob(dataUrl);
    const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
    const name = folder + '/' + new Date().toISOString().slice(0, 7) + '/' + rid() + '.' + ext;
    const { error } = await sb().storage.from(BUCKET).upload(name, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
    if (error) throw error;
    return sb().storage.from(BUCKET).getPublicUrl(name).data.publicUrl;
  }
  async function offloadImages(app) {
    if (!sb() || !sb().storage || !app.cloud || !app.cloud.account || app._imgOff === 'unavailable') return 0;
    let n = 0;
    for (const k of KEYS()) {
      const list = findBigImages(app.data[k], [], 0);
      for (const it of list) {
        if (it.holder[it.key] !== it.value) continue;
        try {
          const url = await uploadImage(it.value, k === 'roomAssets' ? 'tai-san' : /maint|workOrder/i.test(k) ? 'bao-tri' : 'khac');
          it.holder[it.key] = url; n++;
        } catch (e) {
          // Chưa chạy SQL 08 (chưa có kho ảnh) → giữ ảnh như cũ, không thử lại trong phiên này
          if (/bucket|not found|row-level|policy|403|404/i.test(String(e && (e.message || e.error || e.statusCode)))) app._imgOff = 'unavailable';
          console.warn('[VPI v6.3] chưa đưa được ảnh ra kho:', e && e.message);
          return n;
        }
      }
    }
    return n;
  }
  const origPush = P.cloudPush;
  if (origPush) {
    P.cloudPush = async function () {
      if (!this._offloading) {
        this._offloading = true;
        try { await offloadImages(this); } catch (e) {} finally { this._offloading = false; }
      }
      return origPush.apply(this, arguments);
    };
  }
  // Quản trị: đưa toàn bộ ảnh cũ (đang nằm trong dữ liệu) ra kho, một lần
  P.migrateImagesNow = async function () {
    if (!isAdmin(this)) return;
    this._imgOff = '';
    const before = KEYS().reduce((s, k) => s + findBigImages(this.data[k], [], 0).length, 0);
    if (!before) { alert('Không còn ảnh nào nằm trong dữ liệu.'); return; }
    const n = await offloadImages(this);
    this.saveData();
    alert(n ? `Đã chuyển ${n}/${before} ảnh sang kho ảnh riêng.` : 'Chưa chuyển được ảnh. Kiểm tra đã chạy file SQL 08 chưa.');
    this.openSystemCheck();
  };

  // ===========================================================================
  // 2. BẢN LƯU THEO NGÀY (90 ngày)
  // ===========================================================================
  P.openDailyBackups = async function () {
    if (!isAdmin(this)) { alert('Chỉ quản trị được xem bản lưu.'); return; }
    const { data, error } = await sb().rpc('admin_list_daily');
    if (error) { alert(/function|schema/i.test(error.message || '') ? 'Chưa có tính năng bản lưu theo ngày. Quản trị cần chạy file SQL 08.' : 'Lỗi: ' + error.message); return; }
    const label = (k) => (window.VpiCloud && window.VpiCloud.KEY_LABEL && window.VpiCloud.KEY_LABEL[k]) || k;
    const days = {};
    (data || []).forEach(r => { (days[r.day] = days[r.day] || []).push(r); });
    const html = Object.keys(days).sort().reverse().map(day => `
      <div class="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div class="px-3 py-1.5 bg-slate-50 dark:bg-slate-900/60 font-extrabold">${esc(S.formatDateVN(day))} <span class="font-normal text-slate-500">– dữ liệu cuối ngày hôm trước</span></div>
        <div class="divide-y divide-slate-100 dark:divide-slate-700/60">${days[day].map(r => `
          <div class="flex items-center justify-between gap-2 px-3 py-1.5">
            <span>${esc(label(r.key))} <span class="text-slate-400">v${esc(r.version)} • ${esc(r.size_kb)} KB</span></span>
            <button onclick="radOpsApp.restoreDaily('${esc(r.key)}', '${esc(r.day)}')" class="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-bold">Khôi phục</button>
          </div>`).join('')}</div>
      </div>`).join('');
    this.showModal(`
      <div class="p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between"><h3 class="text-base font-extrabold text-slate-900 dark:text-white">Bản lưu tự động theo ngày (90 ngày)</h3>
          <button onclick="radOpsApp.closeModal()" class="p-1 text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button></div>
        <p class="text-slate-500">Mỗi ngày, lần sửa đầu tiên của từng mục sẽ lưu lại bản trước đó. Khôi phục tạo phiên bản mới, không xóa gì; bản hiện tại vẫn còn trong Lịch sử phiên bản.</p>
        ${html || '<div class="text-slate-400">Chưa có bản lưu nào (bản đầu tiên được tạo khi dữ liệu thay đổi sau khi chạy SQL 08).</div>'}
      </div>`, 'max-w-2xl');
    if (window.lucide) window.lucide.createIcons();
  };
  P.restoreDaily = async function (key, day) {
    if (!confirm('Khôi phục "' + key + '" về dữ liệu ngày ' + S.formatDateVN(day) + '?\nMọi người sẽ thấy dữ liệu này ngay.')) return;
    const { error } = await sb().rpc('admin_restore_daily', { p_key: key, p_day: day });
    if (error) { alert('Lỗi: ' + error.message); return; }
    if (this.cloudPullChanged) await this.cloudPullChanged();
    this.closeModal(); this.render();
    alert('Đã khôi phục.');
  };

  // ===========================================================================
  // 3. SAO LƯU TOÀN BỘ RA TỆP + NHẮC SAO LƯU
  // ===========================================================================
  P.exportSecureBackup = function () {
    const now = new Date();
    const me = this.getCurrentUser ? this.getCurrentUser() : null;
    const db = {};
    KEYS().forEach(k => { if (this.data[k] !== undefined) db[k] = this.data[k]; });
    if (this.data.settings) db.settings = this.data.settings;
    const payload = {
      format: 'VPI-SECURE-BACKUP', version: window.VPI_BUILD || '6.3',
      hospital: (this.data.hospital && this.data.hospital.name) || '', createdAt: now.toISOString(),
      createdBy: me ? me.name : '', metadata: Object.fromEntries(Object.keys(db).map(k => [k, Array.isArray(db[k]) ? db[k].length : 1])),
      checksum: this.computeChecksum ? this.computeChecksum(JSON.stringify(db)) : '', database: db
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'VPI_CDHA_SAO_LUU_' + now.toISOString().slice(0, 10) + '.vpi-backup';
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
    ls.set(LS_BACKUP, now.toISOString());
    if (this.cloudLog) this.cloudLog('Xuất tệp sao lưu toàn bộ (' + Math.round(blob.size / 1024) + ' KB)');
    alert('Đã tải tệp sao lưu (' + Math.round(blob.size / 1024) + ' KB). Lưu tệp vào máy tính của khoa và một nơi khác (USB / Drive của bệnh viện).');
    this.render();
  };
  const backupAgeDays = () => { const t = ls.get(LS_BACKUP); return t ? Math.floor((Date.now() - Date.parse(t)) / 86400000) : null; };
  const origOverview = P.renderOverviewTab;
  P.renderOverviewTab = function () {
    const html = origOverview.apply(this, arguments);
    if (!isAdmin(this) || typeof html !== 'string') return html;
    const age = backupAgeDays();
    if (age !== null && age < 7) return html;
    const bar = `<div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-xs">
      <span class="text-amber-900 dark:text-amber-200"><b>Sao lưu định kỳ:</b> ${age === null ? 'máy này chưa tải tệp sao lưu nào' : 'lần sao lưu gần nhất cách đây ' + age + ' ngày'}. Nên sao lưu mỗi tuần.</span>
      <button onclick="radOpsApp.exportSecureBackup()" class="shrink-0 bg-amber-500 text-slate-950 font-bold px-2.5 py-1.5 rounded-lg">Sao lưu ngay</button></div>`;
    return html.replace(/(<div class="space-y-[0-9.]+ animate-fadeIn[^"]*">)/, '$1' + bar);
  };

  // ===========================================================================
  // 4. KIỂM TRA HỆ THỐNG (tự đánh giá)
  // ===========================================================================
  P.openSystemCheck = async function () {
    if (!isAdmin(this)) { alert('Chỉ quản trị được mở Kiểm tra hệ thống.'); return; }
    this.showModal(`<div class="p-6 text-center text-xs text-slate-500">Đang kiểm tra hệ thống…</div>`, 'max-w-2xl');
    const res = [];
    const add = (ok, title, detail, action) => res.push({ ok, title, detail, action });
    const c = sb();
    // Phiên bản & kết nối
    let ver = '';
    try { ver = (await (await fetch('/version.json?ts=' + Date.now(), { cache: 'no-store' })).json()).version; } catch (e) {}
    add(!ver || ver === window.VPI_BUILD, 'Phiên bản App', `Đang chạy ${esc(window.VPI_BUILD || '?')}${ver ? ' • máy chủ ' + esc(ver) : ''}`);
    let t0 = performance.now(), online = false;
    try { const r = await c.from('app_sections').select('key').limit(1); online = !r.error; } catch (e) {}
    add(online, 'Kết nối máy chủ dữ liệu', online ? `Phản hồi ${Math.round(performance.now() - t0)} ms` : 'Không kết nối được — kiểm tra mạng');
    const dirty = this.cloudIsDirty ? this.cloudIsDirty() : false;
    add(!dirty, 'Dữ liệu chưa lưu lên máy chủ', dirty ? 'Còn thay đổi chưa đồng bộ — giữ mạng, App sẽ tự lưu' : 'Đã đồng bộ hết');
    // Tính năng SQL
    const rpcOk = async (fn, args) => { try { const r = await c.rpc(fn, args || {}); return !(r.error && /function|schema cache|not find/i.test(r.error.message || '')); } catch (e) { return false; } };
    add(await rpcOk('cdha_public_device', { p_id: '__check__' }), 'QR thiết bị công khai (SQL 06)', 'Quét tem máy không cần đăng nhập');
    add(await rpcOk('cdha_public_asset', { p_id: '__check__' }), 'QR tài sản công khai (SQL 07)', 'Quét tem tài sản không cần đăng nhập');
    let usage = null;
    try { const r = await c.rpc('admin_storage_usage'); if (!r.error) usage = r.data; } catch (e) {}
    add(!!usage, 'Kho ảnh & bản lưu theo ngày (SQL 08)', usage ? 'Đã bật' : 'Chưa chạy file 08-kho-anh-ban-luu-ngay.sql');
    if (usage) {
      const mb = Number(usage.database_mb) || 0;
      add(mb < 350, 'Dung lượng cơ sở dữ liệu', `${mb} MB / 500 MB gói miễn phí • lịch sử ${Math.round(usage.history_kb / 1024)} MB • bản lưu ngày ${Math.round(usage.daily_kb / 1024)} MB • ${usage.photos} ảnh (${usage.photos_mb} MB, tính riêng 1 GB)`);
    }
    const inline = KEYS().reduce((s, k) => s + findBigImages(this.data[k], [], 0).length, 0);
    add(!inline, 'Ảnh còn nằm trong dữ liệu', inline ? `${inline} ảnh làm dữ liệu nặng` : 'Không có', inline && usage ? `<button onclick="radOpsApp.migrateImagesNow()" class="px-2 py-1 rounded-lg bg-blue-600 text-white font-bold">Chuyển sang kho ảnh</button>` : '');
    const age = backupAgeDays();
    add(age !== null && age < 7, 'Sao lưu ra tệp (máy này)', age === null ? 'Chưa sao lưu lần nào trên máy này' : `Cách đây ${age} ngày`, `<button onclick="radOpsApp.exportSecureBackup()" class="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold">Sao lưu ngay</button>`);
    // Dữ liệu
    const devs = this.data.devices || [];
    const lic = devs.filter(d => { const n = S.daysUntil(d.licenseExpiry); return n !== null && n < 45; });
    add(!lic.length, 'Giấy phép bức xạ', lic.length ? lic.map(d => esc(d.name) + ' (' + S.daysLabel(S.daysUntil(d.licenseExpiry)) + ')').join('; ') : 'Không có giấy phép sắp hết hạn trong 45 ngày');
    const ins = devs.filter(d => { const n = S.daysUntil(d.inspectionExpiry); return n !== null && n < 30; });
    add(!ins.length, 'Kiểm định thiết bị', ins.length ? ins.map(d => esc(d.name) + ' (' + S.daysLabel(S.daysUntil(d.inspectionExpiry)) + ')').join('; ') : 'Không có kiểm định sắp hết hạn trong 30 ngày');
    const noRoom = devs.filter(d => !d.room || !(this.data.rooms || []).some(r => r.name === d.room));
    add(!noRoom.length, 'Thiết bị chưa gắn đúng phòng', noRoom.length ? noRoom.map(d => esc(d.name)).join('; ') : 'Tất cả máy đã có phòng');
    let accs = null;
    try { const r = await c.rpc('admin_list_accounts'); if (!r.error) accs = r.data || []; } catch (e) {}
    if (accs) {
      const admins = accs.filter(a => a.is_admin && !a.disabled).length;
      const temp = accs.filter(a => a.must_change && !a.disabled).length;
      add(admins >= 2, 'Tài khoản quản trị dự phòng', admins >= 2 ? admins + ' quản trị đang hoạt động' : 'Chỉ có ' + admins + ' quản trị — nên cấp thêm 1 người dự phòng để không bị khóa ngoài hệ thống');
      add(!temp, 'Tài khoản còn mật khẩu tạm', temp ? temp + ' người chưa đổi mật khẩu tạm' : 'Không có');
    }
    add(location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1', 'Kết nối mã hóa HTTPS', location.protocol);
    const okN = res.filter(r => r.ok).length;
    const box = document.getElementById('modal-container');
    if (!box || !box.innerHTML.includes('Đang kiểm tra hệ thống')) return;
    this.showModal(`
      <div class="p-4 sm:p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between gap-2">
          <div><div class="text-[10px] font-bold uppercase tracking-wider text-blue-600">Tự đánh giá</div>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Kiểm tra hệ thống: ${okN}/${res.length} mục đạt</h3></div>
          <button onclick="radOpsApp.closeModal()" class="p-1 text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <div class="divide-y divide-slate-100 dark:divide-slate-700/60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
          ${res.map(r => `<div class="flex items-start gap-2 p-2.5">
            <span class="mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${r.ok ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}">${r.ok ? '✓' : '!'}</span>
            <div class="flex-1 min-w-0"><div class="font-bold text-slate-900 dark:text-white">${r.title}</div><div class="text-slate-500 break-words">${r.detail}</div></div>
            ${!r.ok && r.action ? `<div class="shrink-0">${r.action}</div>` : ''}
          </div>`).join('')}
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button onclick="radOpsApp.openDailyBackups()" class="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white font-bold">Bản lưu theo ngày</button>
          <button onclick="radOpsApp.openHistoryModal()" class="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 font-bold">Lịch sử phiên bản</button>
          <button onclick="radOpsApp.openServerAuditModal()" class="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 font-bold">Nhật ký truy cập</button>
          <button onclick="radOpsApp.exportSecureBackup()" class="px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold">Tải tệp sao lưu</button>
        </div>
      </div>`, 'max-w-2xl');
    if (window.lucide) window.lucide.createIcons();
  };

  // Nút "Kiểm tra hệ thống" trong Quản lý tài khoản & Trung tâm báo cáo (quản trị)
  const origAcc = P.openAccountListModal;
  if (origAcc) {
    P.openAccountListModal = async function () {
      const r = await origAcc.apply(this, arguments);
      const box = document.getElementById('modal-container');
      const first = box && box.querySelector('.p-5, .p-4');
      if (first && isAdmin(this) && !document.getElementById('sys-check-bar')) {
        first.insertAdjacentHTML('afterbegin', `<div id="sys-check-bar" class="flex flex-wrap gap-1.5 text-xs">
          <button onclick="radOpsApp.openSystemCheck()" class="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-bold">🛡 Kiểm tra hệ thống</button>
          <button onclick="radOpsApp.openDailyBackups()" class="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white font-bold">Bản lưu theo ngày</button>
          <button onclick="radOpsApp.exportSecureBackup()" class="px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold">Tải tệp sao lưu</button></div>`);
      }
      return r;
    };
  }

  window.VpiSecure63 = { offloadImages, findBigImages };
})();
