// =============================================================================
// CĐHA VPI v6.2 — TÀI SẢN, BIÊN BẢN KÝ 2 BÊN, QR TÀI SẢN, BÁO CÁO THỐNG KÊ (assets-v62.js)
//  1. Ảnh tài sản: nút Chụp ảnh (camera) + Chọn ảnh, xoay đúng chiều, báo lỗi rõ khi ảnh không đọc được
//  2. Mã QR từng tài sản (?ts=<id>): in tem; quét không cần đăng nhập → xem thông tin tài sản
//     (máy chủ chỉ trả các trường công khai — supabase/07-qr-tai-san.sql)
//  3. Báo tăng / Báo giảm / Điều chuyển: bỏ Nguyên giá, có bên giao – bên nhận ký trực tiếp trên App,
//     lập xong in biên bản A4 hoặc tải file Word; sổ biến động xuất Excel
//  4. Dãy chọn phòng & danh mục phòng tự chạy ngang
//  5. Trung tâm Báo cáo thống kê (Admin / người có quyền "Xuất báo cáo"): biểu đồ, bảng, In, Word, Excel
// Nạp SAU devices-v61.js, TRƯỚC update-v55.js
// =============================================================================
(function () {
  'use strict';
  if (typeof RadOpsApp === 'undefined' || !window.VpiSec) return;
  const P = RadOpsApp.prototype;
  const S = window.VpiSec;
  const esc = (v) => S.esc(v === undefined || v === null ? '' : String(v));
  const todayIso = () => new Date().toISOString().slice(0, 10);
  const fmt = (iso) => iso ? S.formatDateVN(String(iso).slice(0, 10)) : '';
  const inCls = 'w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2 text-slate-900 dark:text-white';
  const lbl = (t, req) => `<label class="block text-slate-600 dark:text-slate-300 font-bold mb-1">${t}${req ? ' <span class="text-red-500">*</span>' : ''}</label>`;
  const CATS = ['Máy chính', 'Bảo hộ / Chì', 'Đo lường / Cấp cứu', 'Thiết bị phụ trợ', 'CNTT / In ấn', 'Nội thất / CSVC'];
  const STATUS = { active: 'Đang hoạt động tốt', warning: 'Cần bảo dưỡng', repair: 'Đang sửa chữa', standby: 'Dự phòng', pending_disposal: 'Chờ thanh lý' };

  function roleOf(app) { return (app.getCurrentUserRole && app.getCurrentUserRole()) || {}; }
  function isAdmin(app) {
    if (app.cloud && app.cloud.account) return !!app.cloud.account.is_admin || (app.cloudCanWrite ? app.cloudCanWrite('hospital') : false);
    return !!roleOf(app).canManagePermissions;
  }
  const canManage = (app) => { const r = roleOf(app); return !!(r.canManageDevices || r.canManagePermissions) || isAdmin(app); };
  const canReport = (app) => { const r = roleOf(app); return !!(r.canExportReport || r.canManagePermissions) || isAdmin(app); };
  const me = (app) => (app.getCurrentUser && app.getCurrentUser()) || null;
  const toast = (m) => (window.VpiCloud && window.VpiCloud.toast ? window.VpiCloud.toast(m) : alert(m));

  // ===========================================================================
  // 1. ẢNH TÀI SẢN
  // ===========================================================================
  async function decodeImage(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {}
      try { return await createImageBitmap(file); } catch (e) {}
    }
    return await new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode')); };
      img.src = url;
    });
  }
  // Thay hàm nén ảnh cũ (cũ: ảnh HEIC/lỗi → im lặng, không báo gì)
  P.compressImageFile = function (file, maxW, maxH, quality, callback) {
    if (!file) return;
    if (file.type && !/^image\//.test(file.type) && !/\.(heic|heif)$/i.test(file.name || '')) { alert('Tệp đã chọn không phải ảnh.'); return; }
    decodeImage(file).then(img => {
      const w0 = img.width, h0 = img.height;
      const sc = Math.min(1, maxW / w0, maxH / h0);
      const w = Math.max(1, Math.round(w0 * sc)), h = Math.max(1, Math.round(h0 * sc));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      // Dấu thời gian chụp ở góc ảnh
      const stamp = new Date().toLocaleString('vi-VN', { hour12: false });
      ctx.font = `bold ${Math.max(11, Math.round(w / 32))}px Arial`;
      const tw = ctx.measureText(stamp).width;
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(w - tw - 14, h - Math.round(w / 32) - 14, tw + 10, Math.round(w / 32) + 10);
      ctx.fillStyle = '#fff'; ctx.fillText(stamp, w - tw - 9, h - 9);
      if (img.close) try { img.close(); } catch (e) {}
      callback(c.toDataURL('image/jpeg', quality || 0.75));
    }).catch(() => {
      alert(/heic|heif/i.test(file.type + ' ' + file.name)
        ? 'Ảnh định dạng HEIC/HEIF chưa đọc được trên trình duyệt này.\nCách khắc phục: dùng nút "Chụp ảnh" của App, hoặc vào Cài đặt camera điện thoại chọn định dạng "Tương thích nhất" (JPG) rồi chụp lại.'
        : 'Không đọc được ảnh này. Hãy chụp lại hoặc chọn ảnh JPG/PNG khác.');
    });
  };
  P.onAssetPhotoSelected = function (event) {
    const input = event && event.target;
    const file = input && input.files && input.files[0];
    if (!file) return;
    const hint = document.getElementById('ra-photo-hint');
    if (hint) hint.textContent = 'Đang xử lý ảnh…';
    this.compressImageFile(file, 900, 900, 0.72, (dataUrl) => {
      this.tempAssetPhoto = dataUrl;
      const prev = document.getElementById('ra-photo-preview');
      const ph = document.getElementById('ra-photo-placeholder');
      if (prev) { prev.src = dataUrl; prev.classList.remove('hidden'); }
      if (ph) ph.classList.add('hidden');
      if (hint) hint.textContent = 'Đã có ảnh (' + Math.round(dataUrl.length * 0.75 / 1024) + ' KB). Bấm Lưu để cập nhật.';
      const rm = document.getElementById('ra-photo-remove'); if (rm) rm.classList.remove('hidden');
    });
    try { input.value = ''; } catch (e) {}
  };
  P.removeAssetPhoto = function () {
    this.tempAssetPhoto = '';
    const prev = document.getElementById('ra-photo-preview');
    const ph = document.getElementById('ra-photo-placeholder');
    if (prev) { prev.src = ''; prev.classList.add('hidden'); }
    if (ph) ph.classList.remove('hidden');
    const hint = document.getElementById('ra-photo-hint'); if (hint) hint.textContent = 'Đã bỏ ảnh. Bấm Lưu để cập nhật.';
    const rm = document.getElementById('ra-photo-remove'); if (rm) rm.classList.add('hidden');
  };

  function patchAssetForm(app) {
    const box = document.getElementById('modal-container');
    if (!box) return;
    const inp = box.querySelector('input[type=file][onchange*="onAssetPhotoSelected"]');
    if (inp) {
      const label = inp.closest('label');
      const holder = label && label.parentElement;
      if (holder) {
        const hasPhoto = !!app.tempAssetPhoto;
        holder.innerHTML = `
          <div class="flex flex-wrap gap-1.5">
            <label class="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-bold">
              <i data-lucide="camera" class="w-3.5 h-3.5"></i>Chụp ảnh
              <input type="file" accept="image/*" capture="environment" class="hidden" onchange="radOpsApp.onAssetPhotoSelected(event)">
            </label>
            <label class="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold">
              <i data-lucide="image-up" class="w-3.5 h-3.5"></i>Chọn ảnh
              <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*" class="hidden" onchange="radOpsApp.onAssetPhotoSelected(event)">
            </label>
            <button type="button" id="ra-photo-remove" onclick="radOpsApp.removeAssetPhoto()" class="${hasPhoto ? '' : 'hidden'} inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg text-[11px] font-bold"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i>Bỏ ảnh</button>
          </div>
          <div id="ra-photo-hint" class="text-[10px] text-slate-500 mt-1">Ảnh tự nén, tự ghi ngày giờ chụp lên góc ảnh.</div>`;
      }
    }
    // Bỏ ô Nguyên giá (giữ ô ẩn để hàm lưu cũ không lỗi)
    const ov = box.querySelector('#ra-originalValue');
    if (ov) { ov.value = '0'; const w = ov.closest('div'); if (w) w.style.display = 'none'; }
    if (window.lucide) window.lucide.createIcons();
  }
  const origAddAsset = P.openAddRoomAssetModal;
  P.openAddRoomAssetModal = function () {
    this.tempAssetPhoto = '';
    const r = origAddAsset.apply(this, arguments);
    patchAssetForm(this);
    return r;
  };
  const origEditAsset = P.openEditRoomAssetModal;
  P.openEditRoomAssetModal = function () {
    const r = origEditAsset.apply(this, arguments);
    patchAssetForm(this);
    return r;
  };
  const origSaveAsset = P.saveRoomAsset;
  P.saveRoomAsset = function () {
    const r = origSaveAsset.apply(this, arguments);
    this.tempAssetPhoto = undefined;
    return r;
  };

  // ===========================================================================
  // 2. MÃ QR TÀI SẢN
  // ===========================================================================
  const assetUrl = (a) => location.origin + '/?ts=' + encodeURIComponent(a.id);
  function qrDataUrl(text, size) {
    const box = document.createElement('div');
    if (window.VpiQR && window.VpiQR.drawQR) window.VpiQR.drawQR(box, text, size);
    const cv = box.querySelector('canvas');
    if (cv) { try { return cv.toDataURL('image/png'); } catch (e) {} }
    const img = box.querySelector('img');
    return img ? img.src : '';
  }
  try {
    const q = new URLSearchParams(location.search);
    const ts = q.get('ts');
    if (ts) {
      sessionStorage.setItem('vpi_open_asset', ts);
      q.delete('ts');
      const rest = q.toString();
      history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    }
  } catch (e) {}
  const pendingAsset = () => { try { return sessionStorage.getItem('vpi_open_asset'); } catch (e) { return null; } };
  let assetTimer = null;
  function startAssetTimer() { if (assetTimer) clearInterval(assetTimer); assetTimer = setInterval(assetTick, 700); }
  function assetTick() {
    const want = pendingAsset();
    if (!want) { clearInterval(assetTimer); return; }
    const app = window.radOpsApp;
    if (!app || !app.data) return;
    const c = app.cloud;
    const ready = c ? (c.ready && c.account && !c.account.must_change && !c.account.disabled && !c.needsSeed) : !!(app.getCurrentUser && app.getCurrentUser());
    if (!ready || !(app.data.roomAssets || []).length) return;
    clearInterval(assetTimer);
    try { sessionStorage.removeItem('vpi_open_asset'); } catch (e) {}
    if (c) c.publicLogin = false;
    const a = (app.data.roomAssets || []).find(x => x.id === want || String(x.assetCode || '').toLowerCase() === String(want).toLowerCase());
    if (a) setTimeout(() => app.openAssetDetailModal(a.id), 300);
    else alert('Không tìm thấy tài sản có mã "' + want + '".');
  }
  if (pendingAsset()) startAssetTimer();

  const origLogin = P.renderCloudLogin;
  if (origLogin) {
    P.renderCloudLogin = function () {
      const id = pendingAsset();
      if (!id || (this.cloud && this.cloud.publicLogin)) return origLogin.apply(this, arguments);
      setTimeout(() => this.loadPublicAsset(id), 0);
      return `<div id="public-asset" class="h-full overflow-y-auto bg-slate-50 dark:bg-slate-900"><div class="p-8 text-center text-xs text-slate-400">Đang tải thông tin tài sản…</div></div>`;
    };
  }
  const origShowLogin = P.showLoginFromPublic;
  P.showLoginFromPublic = function () { startAssetTimer(); return origShowLogin ? origShowLogin.apply(this, arguments) : (this.cloud && (this.cloud.publicLogin = true), this.render()); };

  P.loadPublicAsset = async function (id) {
    const C = window.VpiCloud;
    let a = null, err = '';
    try {
      const r = await C.sb.rpc('cdha_public_asset', { p_id: id });
      if (r.error) err = /function|schema cache|not find/i.test(r.error.message || '') ? 'setup' : 'error';
      else a = r.data;
    } catch (e) { err = 'network'; }
    const box = document.getElementById('public-asset');
    if (!box) return;
    if (!a) {
      box.innerHTML = `<div class="max-w-md mx-auto p-6 space-y-3 text-center text-xs">
        <div class="text-sm font-extrabold text-slate-900 dark:text-white">${err === 'setup' ? 'Chưa bật xem công khai tài sản' : err === 'network' ? 'Không kết nối được máy chủ' : 'Không tìm thấy tài sản'}</div>
        <div class="text-slate-500">${err === 'setup' ? 'Quản trị cần chạy file 07-qr-tai-san.sql trong Supabase.' : err === 'network' ? 'Kiểm tra mạng rồi thử lại.' : 'Mã này không có trong danh mục tài sản.'}</div>
        <button onclick="radOpsApp.showLoginFromPublic()" class="w-full py-2.5 rounded-xl bg-blue-600 text-white font-bold">Đăng nhập App</button></div>`;
      return;
    }
    const row = (k, v) => `<div class="px-3 py-2 grid grid-cols-[38%_62%] gap-2 text-xs"><span class="text-slate-500">${k}</span><span class="font-semibold text-slate-800 dark:text-slate-100 text-right break-words">${v || '—'}</span></div>`;
    box.innerHTML = `
      <div class="max-w-xl mx-auto p-3 sm:p-4 space-y-3 pb-10">
        <div class="rounded-2xl p-4 bg-gradient-to-br from-emerald-700 to-teal-800 text-white space-y-1.5">
          <div class="text-[10.5px] font-bold uppercase tracking-wide text-emerald-100">${esc(a.hospital || 'Bệnh viện')} • ${esc(a.department || 'Khoa Chẩn đoán hình ảnh')}</div>
          <div class="text-base font-extrabold leading-snug">${esc(a.name)}</div>
          <div class="flex flex-wrap gap-1.5 pt-1">
            <span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/15 font-mono">${esc(a.assetCode || a.id)}</span>
            <span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/15">${esc(a.roomName || '')}</span>
            <span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold ${a.status === 'active' ? 'bg-emerald-300/30' : 'bg-amber-300/40'}">● ${esc(STATUS[a.status] || a.status || '')}</span>
          </div>
        </div>
        ${S.safeImg && S.safeImg(a.photo) ? `<img src="${S.safeImg(a.photo)}" alt="Ảnh tài sản" class="w-full max-h-72 object-contain rounded-2xl bg-white border border-slate-200">` : ''}
        <div class="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden divide-y divide-slate-100 dark:divide-slate-700/60">
          ${row('Mã TSCĐ / CCDC', `<span class="font-mono">${esc(a.assetCode)}</span>`)}
          ${row('Chủng loại', esc(a.category))}
          ${row('Số lượng', esc((a.quantity || 1) + ' ' + (a.unit || '')))}
          ${row('Nơi sử dụng', esc([a.roomName, a.floor].filter(Boolean).join(' – ')))}
          ${a.model ? row('Model', `<span class="font-mono">${esc(a.model)}</span>`) : ''}
          ${a.serial ? row('Số seri', `<span class="font-mono">${esc(a.serial)}</span>`) : ''}
          ${a.manufacturer ? row('Hãng sản xuất', esc(a.manufacturer)) : ''}
          ${a.yearInUse ? row('Năm sử dụng', esc(a.yearInUse)) : ''}
          ${row('Tình trạng', esc(STATUS[a.status] || a.status))}
          ${a.lastInventoryDate ? row('Kiểm kê gần nhất', esc(fmt(a.lastInventoryDate))) : ''}
        </div>
        <div class="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3 space-y-2 text-xs">
          <div class="text-slate-700 dark:text-slate-200">Nhân viên khoa: đăng nhập để xem lịch sử biến động, điều chuyển, báo hỏng tài sản này.</div>
          <button onclick="radOpsApp.showLoginFromPublic()" class="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold">Đăng nhập</button>
        </div>
        <div class="text-center text-[10px] text-slate-400">Thông tin công khai phục vụ tra cứu tài sản • CĐHA VPI</div>
      </div>`;
  };

  P.openAssetDetailModal = function (assetId) {
    const a = (this.data.roomAssets || []).find(x => x.id === assetId);
    if (!a) return;
    const room = (this.data.rooms || []).find(r => r.id === a.roomId || r.name === a.roomName);
    const txns = (this.data.assetTransactions || []).filter(t => t.assetId === a.id || (t.items || []).some(i => i.assetId === a.id));
    const row = (k, v) => `<div class="py-1.5 grid grid-cols-[38%_62%] gap-2"><span class="text-slate-500">${k}</span><span class="font-semibold text-slate-800 dark:text-slate-100 text-right break-words">${v || '—'}</span></div>`;
    const cm = canManage(this);
    this.showModal(`
      <div class="p-4 sm:p-5 space-y-3 max-h-[88vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 dark:bg-emerald-950 px-2 py-0.5 rounded-full">Hồ sơ tài sản</span>
            <h3 class="text-sm font-extrabold text-slate-900 dark:text-white mt-1 leading-snug">${esc(a.name)}</h3>
            <div class="text-slate-500 font-mono">${esc(a.assetCode)}</div>
          </div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-[1fr_150px] gap-3">
          <div class="space-y-2">
            ${S.safeImg(a.photo) ? `<img src="${S.safeImg(a.photo)}" alt="Ảnh tài sản" class="w-full max-h-56 object-contain rounded-xl bg-slate-50 border border-slate-200 dark:border-slate-700">` : ''}
            <div class="divide-y divide-slate-100 dark:divide-slate-700/60">
              ${row('Nơi sử dụng', esc([a.roomName, room && room.floor].filter(Boolean).join(' – ')))}
              ${row('Chủng loại', esc(a.category))}
              ${row('Số lượng', esc((a.quantity || 1) + ' ' + (a.unit || '')))}
              ${row('Model / Số seri', esc([a.model, a.serial].filter(Boolean).join(' / ')))}
              ${row('Hãng sản xuất', esc(a.manufacturer))}
              ${row('Năm sử dụng', esc(a.yearInUse))}
              ${row('Tình trạng', esc(STATUS[a.status] || a.status))}
              ${row('Người phụ trách', esc(a.inChargeStaff))}
              ${row('Nguồn gốc', esc(a.origin))}
              ${a.notes ? row('Ghi chú', esc(a.notes)) : ''}
            </div>
          </div>
          <div class="text-center space-y-1.5">
            <div id="asset-qr" class="w-[150px] h-[150px] mx-auto bg-white p-1.5 rounded-xl border border-slate-200"></div>
            <div class="text-[10px] text-slate-500">Quét để xem tài sản (không cần đăng nhập)</div>
            <button onclick="radOpsApp.printAssetQRLabels(['${esc(a.id)}'])" class="w-full py-1.5 rounded-lg bg-slate-800 text-white font-bold text-[11px] flex items-center justify-center gap-1"><i data-lucide="printer" class="w-3.5 h-3.5"></i>In tem QR</button>
          </div>
        </div>
        ${cm ? `<div class="flex flex-wrap gap-1.5 pt-1">
          <button onclick="radOpsApp.closeModal(); radOpsApp.openEditRoomAssetModal('${esc(a.id)}')" class="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-bold">Sửa / ảnh</button>
          <button onclick="radOpsApp.closeModal(); radOpsApp.openAssetTransferModal('${esc(a.id)}')" class="px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold">Điều chuyển</button>
          <button onclick="radOpsApp.closeModal(); radOpsApp.openAssetDecreaseModal('${esc(a.id)}')" class="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-bold">Báo giảm</button>
        </div>` : ''}
        <div>
          <div class="font-extrabold text-slate-800 dark:text-slate-100 mb-1">Lịch sử biến động (${txns.length})</div>
          ${txns.length ? txns.map(t => `<div class="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-700/60">
            <span>${esc(fmt(t.date))} • <b>${esc(TXN[t.type] ? TXN[t.type].short : t.type)}</b> • ${esc(t.fromRoom || '')} → ${esc(t.toRoom || '')}</span>
            <button onclick="radOpsApp.printAssetTxn('${esc(t.id)}')" class="text-blue-600 font-bold shrink-0">In</button></div>`).join('') : '<div class="text-slate-400">Chưa có biến động.</div>'}
        </div>
      </div>`, 'max-w-lg');
    const qr = document.getElementById('asset-qr');
    if (qr && window.VpiQR) window.VpiQR.drawQR(qr, assetUrl(a), 136);
    if (window.lucide) window.lucide.createIcons();
  };

  P.printAssetQRLabels = function (ids, roomId) {
    let list = this.data.roomAssets || [];
    if (ids && ids.length) list = list.filter(a => ids.includes(a.id));
    else if (roomId && roomId !== 'all') list = list.filter(a => a.roomId === roomId);
    if (!list.length) { alert('Không có tài sản để in tem.'); return; }
    const hosp = (this.data.hospital && this.data.hospital.name) || 'Bệnh viện';
    const labels = list.map(a => `
      <div style="border:1.2px solid #0f172a;border-radius:8px;padding:5px;display:flex;gap:6px;align-items:center;break-inside:avoid;page-break-inside:avoid;background:#fff;color:#0f172a;height:28mm;overflow:hidden">
        <img src="${qrDataUrl(assetUrl(a), 200)}" alt="QR" style="width:24mm;height:24mm;flex-shrink:0">
        <div style="min-width:0;font-family:Arial,sans-serif;line-height:1.2">
          <div style="font-size:6.5pt;font-weight:700;color:#047857;text-transform:uppercase">${esc(hosp)} • CĐHA</div>
          <div style="font-size:8pt;font-weight:800;margin-top:1px;max-height:3.6em;overflow:hidden">${esc(a.name)}</div>
          <div style="font-size:7.5pt;margin-top:2px;font-family:monospace;font-weight:700">${esc(a.assetCode || a.id)}</div>
          <div style="font-size:7pt;color:#334155">${esc(a.roomName || '')}</div>
        </div>
      </div>`).join('');
    this.showModal(`
      <div class="p-5 space-y-3 text-xs">
        <div class="flex items-center justify-between no-print">
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">In tem QR tài sản (${list.length})</h3>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <p class="text-[11px] text-slate-500 no-print">Tem 2 cột trên giấy A4 (in trên giấy decal rồi cắt dán). Quét bằng camera điện thoại là xem được thông tin tài sản, không cần đăng nhập.</p>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4mm">${labels}</div>
        <div class="flex justify-end gap-2 no-print">
          <button onclick="radOpsApp.closeModal()" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold">Đóng</button>
          <button onclick="window.print()" class="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold flex items-center gap-1"><i data-lucide="printer" class="w-4 h-4"></i>In tem</button>
        </div>
      </div>`, 'max-w-3xl');
  };

  // Thẻ tài sản: thêm nút QR; tên tài sản bấm được để mở hồ sơ
  const origAssetsTab = P.renderRoomAssetsSubTab;
  P.renderRoomAssetsSubTab = function () {
    let html = origAssetsTab.apply(this, arguments);
    if (typeof html !== 'string') return html;
    html = html.replace(/(<button[^>]*onclick="radOpsApp\.openEditRoomAssetModal\('([^']+)'\)"[\s\S]*?<\/button>)/g,
      (m, btn, id) => `<button onclick="radOpsApp.openAssetDetailModal('${id}')" title="Hồ sơ & mã QR tài sản" class="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] flex items-center gap-1"><i data-lucide="qr-code" class="w-3.5 h-3.5"></i>QR</button>${btn}`);
    const room = this.selectedAssetRoomFilter && this.selectedAssetRoomFilter !== 'all' ? this.selectedAssetRoomFilter : '';
    html = html.replace(/(<span>In Bảng Kê \(A4\)<\/span>\s*<\/button>)/, `$1
      <button onclick="radOpsApp.printAssetQRLabels(null, '${esc(room)}')" class="bg-slate-800 hover:bg-slate-900 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1"><i data-lucide="qr-code" class="w-3.5 h-3.5"></i><span>In tem QR${room ? ' phòng' : ''}</span></button>`);
    return html;
  };

  // ===========================================================================
  // 3. BIÊN BẢN BÁO TĂNG / BÁO GIẢM / ĐIỀU CHUYỂN — KÝ 2 BÊN TRÊN APP
  // ===========================================================================
  const TXN = {
    increase: { short: 'Báo tăng', prefix: 'BT', title: 'Biên bản bàn giao tiếp nhận tài sản (Báo tăng)', badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', giver: 'Bên giao', receiver: 'Bên nhận (Khoa CĐHA)' },
    decrease: { short: 'Báo giảm', prefix: 'BG', title: 'Biên bản báo giảm tài sản', badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300', giver: 'Bên giao (Khoa CĐHA)', receiver: 'Bên nhận' },
    transfer: { short: 'Điều chuyển', prefix: 'DC', title: 'Biên bản điều chuyển tài sản', badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300', giver: 'Bên giao', receiver: 'Bên nhận' }
  };
  function nextDocNo(app, type) {
    const y = new Date().getFullYear();
    const pre = TXN[type].prefix + '-' + y + '-';
    const n = (app.data.assetTransactions || []).reduce((m, t) => { const k = String(t.docNo || ''); return k.startsWith(pre) ? Math.max(m, parseInt(k.slice(pre.length), 10) || 0) : m; }, 0);
    return pre + String(n + 1).padStart(3, '0');
  }

  // --- Ô ký tay ---
  function sigPadHtml(id) {
    return `<div class="space-y-1">
      <div class="relative">
        <canvas id="${id}" class="w-full h-28 bg-white rounded-xl border-2 border-dashed border-slate-300 touch-none cursor-crosshair"></canvas>
        <div id="${id}-ph" class="absolute inset-0 flex items-center justify-center text-slate-300 text-[11px] pointer-events-none">Ký vào đây</div>
      </div>
      <button type="button" onclick="radOpsApp.clearSigPad('${id}')" class="text-[10.5px] font-bold text-slate-500 hover:text-red-600">↺ Ký lại</button>
    </div>`;
  }
  function initSigPad(id) {
    const c = document.getElementById(id);
    if (!c) return;
    const ratio = Math.max(1, window.devicePixelRatio || 1);
    const rect = c.getBoundingClientRect();
    c.width = Math.round(rect.width * ratio); c.height = Math.round(rect.height * ratio);
    const ctx = c.getContext('2d');
    ctx.scale(ratio, ratio); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1e3a8a';
    let drawing = false, last = null;
    const pos = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.addEventListener('pointerdown', (e) => { drawing = true; last = pos(e); c.setPointerCapture(e.pointerId); e.preventDefault(); });
    c.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const p = pos(e);
      ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      last = p; c.dataset.drawn = '1';
      const ph = document.getElementById(id + '-ph'); if (ph) ph.style.display = 'none';
      e.preventDefault();
    });
    const end = () => { drawing = false; };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end); c.addEventListener('pointerleave', end);
  }
  P.clearSigPad = function (id) {
    const c = document.getElementById(id);
    if (!c) return;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    c.dataset.drawn = '';
    const ph = document.getElementById(id + '-ph'); if (ph) ph.style.display = '';
  };
  function sigData(id) {
    const c = document.getElementById(id);
    if (!c || c.dataset.drawn !== '1') return '';
    // Thu nhỏ chữ ký để lưu gọn
    const out = document.createElement('canvas');
    const w = 300, h = Math.round(300 * c.height / c.width);
    out.width = w; out.height = h;
    const ctx = out.getContext('2d');
    ctx.drawImage(c, 0, 0, w, h);
    return out.toDataURL('image/png');
  }
  function partyHtml(key, title, name, unit) {
    return `<div class="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
      <div class="font-extrabold text-slate-800 dark:text-slate-100">${title}</div>
      <div class="grid grid-cols-2 gap-2">
        <div>${lbl('Họ tên', true)}<input type="text" id="tx-${key}-name" value="${esc(name)}" required class="${inCls} font-semibold"></div>
        <div>${lbl('Chức vụ / đơn vị')}<input type="text" id="tx-${key}-title" value="${esc(unit)}" class="${inCls}"></div>
      </div>
      ${sigPadHtml('tx-' + key + '-sig')}
    </div>`;
  }
  function readParty(key) {
    const g = (s) => String((document.getElementById('tx-' + key + '-' + s) || {}).value || '').trim();
    return { name: g('name'), title: g('title'), sign: sigData('tx-' + key + '-sig'), signedAt: '' };
  }
  function assetOptions(app, selectedId) {
    const rooms = app.data.rooms || [];
    const assets = app.data.roomAssets || [];
    const groups = rooms.map(r => ({ r, list: assets.filter(a => a.roomId === r.id || a.roomName === r.name) })).filter(g => g.list.length);
    const loose = assets.filter(a => !rooms.some(r => a.roomId === r.id || a.roomName === r.name));
    const opt = (a) => `<option value="${esc(a.id)}" ${a.id === selectedId ? 'selected' : ''}>${esc(a.assetCode)} – ${esc(a.name.length > 70 ? a.name.slice(0, 70) + '…' : a.name)} (SL ${esc(a.quantity || 1)})</option>`;
    return groups.map(g => `<optgroup label="${esc(g.r.name)}">${g.list.map(opt).join('')}</optgroup>`).join('')
      + (loose.length ? `<optgroup label="Khác">${loose.map(opt).join('')}</optgroup>` : '');
  }
  P.filterTxAsset = function (q) {
    const sel = document.getElementById('tx-asset');
    if (!sel) return;
    const k = String(q || '').toLowerCase().trim();
    Array.from(sel.querySelectorAll('option')).forEach(o => { o.hidden = !!k && !o.textContent.toLowerCase().includes(k); });
    const first = Array.from(sel.options).find(o => !o.hidden);
    if (first && sel.selectedOptions[0] && sel.selectedOptions[0].hidden) sel.value = first.value;
    this.onTxAssetChange();
  };
  P.onTxAssetChange = function () {
    const sel = document.getElementById('tx-asset');
    const a = sel && (this.data.roomAssets || []).find(x => x.id === sel.value);
    const info = document.getElementById('tx-asset-info');
    const qty = document.getElementById('tx-qty');
    if (a && qty) { qty.max = a.quantity || 1; if (+qty.value > (a.quantity || 1) || !qty.value) qty.value = a.quantity || 1; }
    if (info) info.innerHTML = a ? `Đang ở: <b>${esc(a.roomName)}</b> • SL hiện có: <b>${esc(a.quantity || 1)} ${esc(a.unit || '')}</b> • ${esc(STATUS[a.status] || '')}` : '';
    const giverTitle = document.getElementById('tx-giver-title');
    if (a && giverTitle && !giverTitle.dataset.touched && document.getElementById('tx-type').value === 'transfer') giverTitle.value = a.roomName;
  };

  function txnModal(app, type, assetId) {
    if (!canManage(app)) { alert('Bạn không có quyền lập phiếu tài sản.'); return; }
    const T = TXN[type];
    const rooms = app.data.rooms || [];
    const user = me(app);
    const myName = user ? user.name : '';
    const myTitle = user ? (user.role || user.position || 'Khoa CĐHA') : 'Khoa CĐHA';
    if (type !== 'increase' && !(app.data.roomAssets || []).length) { alert('Chưa có tài sản trong danh mục.'); return; }
    const pickAsset = type === 'increase' ? '' : `
      <div class="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
        <div class="font-extrabold text-slate-800 dark:text-slate-100">Tài sản</div>
        <input type="text" oninput="radOpsApp.filterTxAsset(this.value)" placeholder="Tìm theo tên hoặc mã tài sản…" class="${inCls}">
        <select id="tx-asset" required onchange="radOpsApp.onTxAssetChange()" size="5" class="${inCls} text-[11px]">${assetOptions(app, assetId)}</select>
        <div id="tx-asset-info" class="text-[11px] text-slate-600 dark:text-slate-300"></div>
        <div class="grid grid-cols-2 gap-2">
          <div>${lbl('Số lượng ' + (type === 'transfer' ? 'điều chuyển' : 'báo giảm'), true)}<input type="number" id="tx-qty" min="1" value="1" required class="${inCls}"></div>
          ${type === 'decrease' ? `<div>${lbl('Hình thức')}<select id="tx-action" class="${inCls}">
              <option value="remove">Xuất khỏi sổ (đã bàn giao / thanh lý)</option>
              <option value="pending">Chờ thanh lý (vẫn giữ trong sổ)</option>
              <option value="repair">Hỏng – chuyển đi sửa chữa</option></select></div>`
          : `<div>${lbl('Đến', true)}<select id="tx-target" onchange="document.getElementById('tx-ext-wrap').style.display=this.value==='__ext'?'':'none'" class="${inCls}">
              ${rooms.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}
              <option value="__ext">Ngoài khoa (nhập tên khoa/phòng)…</option></select></div>`}
        </div>
        ${type === 'transfer' ? `<div id="tx-ext-wrap" style="display:none">${lbl('Khoa / phòng nhận ngoài khoa')}<input type="text" id="tx-ext" class="${inCls}"></div>` : ''}
      </div>`;
    const newAsset = type !== 'increase' ? '' : `
      <div class="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
        <div class="font-extrabold text-slate-800 dark:text-slate-100">Tài sản tiếp nhận</div>
        <div>${lbl('Tên tài sản', true)}<input type="text" id="tx-name" required class="${inCls} font-semibold" placeholder="Tên theo hồ sơ bàn giao"></div>
        <div class="grid grid-cols-2 gap-2">
          <div>${lbl('Mã TSCĐ / CCDC', true)}<input type="text" id="tx-code" required class="${inCls} font-mono" placeholder="VD: CC.QX.ĐH-110"></div>
          <div>${lbl('Phòng sử dụng', true)}<select id="tx-room" required class="${inCls}">${rooms.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select></div>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div>${lbl('Chủng loại')}<select id="tx-cat" class="${inCls}">${CATS.map(c => `<option>${c}</option>`).join('')}</select></div>
          <div>${lbl('Số lượng', true)}<input type="number" id="tx-qty" min="1" value="1" required class="${inCls}"></div>
          <div>${lbl('ĐVT')}<input type="text" id="tx-unit" value="Cái" list="tx-unit-list" class="${inCls}"><datalist id="tx-unit-list"><option>Cái<option>Chiếc<option>Bộ<option>Hệ thống<option>Tấm<option>Máy</datalist></div>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div>${lbl('Model')}<input type="text" id="tx-model" class="${inCls} font-mono"></div>
          <div>${lbl('Số seri')}<input type="text" id="tx-serial" class="${inCls} font-mono"></div>
          <div>${lbl('Hãng SX')}<input type="text" id="tx-mfr" class="${inCls}"></div>
        </div>
      </div>`;
    const giver = type === 'increase' ? partyHtml('giver', T.giver, '', '') : partyHtml('giver', T.giver, myName, type === 'transfer' ? '' : myTitle);
    const receiver = type === 'increase' ? partyHtml('receiver', T.receiver, myName, myTitle) : partyHtml('receiver', T.receiver, '', '');
    app.showModal(`
      <div class="p-4 sm:p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between">
          <div>
            <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${T.badge}">${T.short} tài sản</span>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white mt-1">${T.title}</h3>
            <div class="text-slate-500">Số biên bản: <b class="font-mono">${nextDocNo(app, type)}</b> (tự cấp)</div>
          </div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <form onsubmit="event.preventDefault(); radOpsApp.saveAssetTxn();" class="space-y-3">
          <input type="hidden" id="tx-type" value="${type}">
          ${newAsset}${pickAsset}
          <div class="grid grid-cols-2 gap-2">
            <div>${lbl('Ngày lập', true)}<input type="date" id="tx-date" value="${todayIso()}" required class="${inCls}"></div>
            <div>${lbl('Căn cứ (số QĐ / phiếu / HĐ)')}<input type="text" id="tx-decision" class="${inCls}" placeholder="Có thể để trống"></div>
          </div>
          <div>${lbl(type === 'decrease' ? 'Lý do báo giảm' : type === 'transfer' ? 'Lý do điều chuyển' : 'Nội dung / lý do tiếp nhận', type !== 'increase')}<textarea id="tx-reason" rows="2" ${type !== 'increase' ? 'required' : ''} class="${inCls}"></textarea></div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${giver}${receiver}</div>
          <label class="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300"><input type="checkbox" id="tx-allow-unsigned" class="w-4 h-4"> Lưu khi chưa đủ chữ ký (ký tay trên bản in sau)</label>
          <div class="flex gap-2">
            <button type="submit" class="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5"><i data-lucide="check" class="w-4 h-4"></i>Lưu biên bản</button>
            <button type="button" onclick="radOpsApp.closeModal()" class="bg-slate-100 dark:bg-slate-700 font-bold py-2.5 px-4 rounded-xl">Hủy</button>
          </div>
        </form>
      </div>`, 'max-w-2xl');
    setTimeout(() => {
      ['tx-giver-sig', 'tx-receiver-sig'].forEach(initSigPad);
      const gt = document.getElementById('tx-giver-title'); if (gt) gt.addEventListener('input', () => { gt.dataset.touched = '1'; });
      if (type !== 'increase') app.onTxAssetChange();
      if (window.lucide) window.lucide.createIcons();
    }, 60);
  }
  P.openAssetIncreaseModal = function () { txnModal(this, 'increase'); };
  P.openAssetDecreaseModal = function (assetId) { txnModal(this, 'decrease', assetId); };
  P.openAssetTransferModal = function (assetId) { txnModal(this, 'transfer', assetId); };

  P.saveAssetTxn = function () {
    if (!canManage(this)) return;
    const g = (id) => String((document.getElementById(id) || {}).value || '').trim();
    const type = g('tx-type');
    const T = TXN[type];
    const d = this.data;
    if (!Array.isArray(d.roomAssets)) d.roomAssets = [];
    if (!Array.isArray(d.assetTransactions)) d.assetTransactions = [];
    const giver = readParty('giver'), receiver = readParty('receiver');
    if (!giver.name || !receiver.name) { alert('Nhập họ tên bên giao và bên nhận.'); return; }
    const unsignedOk = !!(document.getElementById('tx-allow-unsigned') || {}).checked;
    if ((!giver.sign || !receiver.sign) && !unsignedOk) {
      alert('Chưa đủ chữ ký của ' + (!giver.sign && !receiver.sign ? 'hai bên' : !giver.sign ? 'bên giao' : 'bên nhận') + '.\nHãy ký vào ô, hoặc tích "Lưu khi chưa đủ chữ ký" để ký tay trên bản in.');
      return;
    }
    const now = new Date().toISOString();
    if (giver.sign) giver.signedAt = now;
    if (receiver.sign) receiver.signedAt = now;
    const qty = Math.max(1, parseInt(g('tx-qty'), 10) || 1);
    const rooms = d.rooms || [];
    const user = me(this);
    const txn = {
      id: 'GD-TS-' + Date.now(), docNo: nextDocNo(this, type), type, date: g('tx-date') || todayIso(),
      decisionNumber: g('tx-decision'), reason: g('tx-reason'), quantity: qty,
      giver, receiver, executor: user ? user.name : giver.name, approver: '', createdAt: now
    };

    if (type === 'increase') {
      const name = g('tx-name'), code = g('tx-code');
      if (!name || !code) { alert('Nhập tên và mã tài sản.'); return; }
      if (d.roomAssets.some(a => String(a.assetCode).trim().toLowerCase() === code.toLowerCase()) && !confirm('Mã "' + code + '" đã có trong danh mục. Vẫn thêm?')) return;
      const room = rooms.find(r => r.id === g('tx-room'));
      const asset = {
        id: 'TS-' + Date.now(), roomId: room ? room.id : '', roomName: room ? room.name : '',
        assetCode: code, name, category: g('tx-cat') || 'Thiết bị phụ trợ', unit: g('tx-unit') || 'Cái', quantity: qty,
        model: g('tx-model'), serial: g('tx-serial'), manufacturer: g('tx-mfr'), yearInUse: new Date(txn.date).getFullYear() || '',
        status: 'active', origin: 'Báo tăng ' + txn.docNo, inChargeStaff: receiver.name,
        lastInventoryDate: txn.date, inventoryStatus: 'Mới tiếp nhận', notes: txn.decisionNumber ? 'Căn cứ: ' + txn.decisionNumber : ''
      };
      d.roomAssets.unshift(asset);
      Object.assign(txn, { assetId: asset.id, assetCode: code, assetName: name, unit: asset.unit, fromRoom: giver.title || giver.name, toRoom: asset.roomName });
    } else {
      const a = d.roomAssets.find(x => x.id === g('tx-asset'));
      if (!a) { alert('Chọn tài sản.'); return; }
      const have = parseInt(a.quantity, 10) || 1;
      if (qty > have) { alert('Số lượng vượt quá số hiện có (' + have + ').'); return; }
      Object.assign(txn, { assetId: a.id, assetCode: a.assetCode, assetName: a.name, unit: a.unit, fromRoom: a.roomName });
      const partial = qty < have;
      if (type === 'decrease') {
        const action = g('tx-action') || 'remove';
        txn.action = action;
        txn.toRoom = receiver.title || receiver.name;
        if (action === 'remove') {
          if (partial) a.quantity = have - qty; else d.roomAssets = d.roomAssets.filter(x => x.id !== a.id);
        } else {
          const st = action === 'pending' ? 'pending_disposal' : 'repair';
          if (partial) {
            a.quantity = have - qty;
            d.roomAssets.unshift(Object.assign({}, a, { id: 'TS-' + Date.now(), quantity: qty, status: st, notes: T.short + ' ' + txn.docNo }));
          } else { a.status = st; a.notes = [a.notes, T.short + ' ' + txn.docNo].filter(Boolean).join(' • '); }
        }
      } else {
        const target = g('tx-target');
        let room = null, extName = '';
        if (target === '__ext') { extName = g('tx-ext'); if (!extName) { alert('Nhập tên khoa / phòng nhận.'); return; } }
        else room = rooms.find(r => r.id === target);
        if (room && (room.id === a.roomId || room.name === a.roomName)) { alert('Phòng nhận trùng phòng hiện tại.'); return; }
        const toName = room ? room.name : 'Ngoài khoa: ' + extName;
        txn.toRoom = toName;
        const moved = partial ? Object.assign({}, a, { id: 'TS-' + Date.now(), quantity: qty }) : a;
        if (partial) { a.quantity = have - qty; d.roomAssets.unshift(moved); }
        moved.roomId = room ? room.id : ''; moved.roomName = toName;
        moved.inChargeStaff = receiver.name;
        moved.notes = [moved.notes, 'Điều chuyển ' + txn.docNo + ' từ ' + txn.fromRoom].filter(Boolean).join(' • ');
        txn.newAssetId = moved.id;
      }
    }
    d.assetTransactions.unshift(txn);
    this.saveData();
    this.closeModal();
    this.render();
    this.openAssetTxnResult(txn.id);
  };

  P.openAssetTxnResult = function (id) {
    const t = (this.data.assetTransactions || []).find(x => x.id === id);
    if (!t) return;
    const T = TXN[t.type] || TXN.transfer;
    const signed = (p) => p && p.sign ? '<span class="text-emerald-600 font-bold">✓ đã ký</span>' : '<span class="text-amber-600 font-bold">chưa ký</span>';
    this.showModal(`
      <div class="p-5 space-y-3 text-xs">
        <div class="flex items-start gap-2.5">
          <div class="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0"><i data-lucide="check-circle-2" class="w-5 h-5"></i></div>
          <div><div class="text-sm font-extrabold text-slate-900 dark:text-white">Đã lưu ${esc(T.short.toLowerCase())} ${esc(t.docNo || '')}</div>
            <div class="text-slate-500">${esc(t.assetName)} • SL ${esc(t.quantity)} ${esc(t.unit || '')}</div></div>
        </div>
        <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-1">
          <div>${esc(t.fromRoom || '')} → <b>${esc(t.toRoom || '')}</b></div>
          <div>${esc(T.giver)}: <b>${esc(t.giver && t.giver.name)}</b> (${signed(t.giver)}) • ${esc(T.receiver)}: <b>${esc(t.receiver && t.receiver.name)}</b> (${signed(t.receiver)})</div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button onclick="radOpsApp.printAssetTxn('${esc(t.id)}')" class="py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-1.5"><i data-lucide="printer" class="w-4 h-4"></i>In biên bản (A4)</button>
          <button onclick="radOpsApp.printAssetTxn('${esc(t.id)}', 'word')" class="py-2.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold flex items-center justify-center gap-1.5"><i data-lucide="file-down" class="w-4 h-4"></i>Tải file Word</button>
        </div>
        <button onclick="radOpsApp.closeModal()" class="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold">Đóng</button>
      </div>`, 'max-w-md');
    if (window.lucide) window.lucide.createIcons();
  };

  function txnDoc(app, t) {
    const T = TXN[t.type] || TXN.transfer;
    const g = t.giver || { name: t.executor || '' }, r = t.receiver || { name: '' };
    const a = (app.data.roomAssets || []).find(x => x.id === t.assetId || x.id === t.newAssetId) || {};
    const act = t.type === 'decrease' ? ({ remove: 'Xuất khỏi sổ theo dõi của khoa', pending: 'Chuyển trạng thái chờ thanh lý', repair: 'Hỏng – chuyển đi sửa chữa' }[t.action] || '') : '';
    const body = `
      <p>Hôm nay, ngày ${esc(fmt(t.date))}, tại ${esc((app.data.hospital && app.data.hospital.department) || 'Khoa Chẩn đoán hình ảnh')}, chúng tôi gồm:</p>
      <p><b>${esc(T.giver.toUpperCase())}:</b> Ông/Bà <b>${esc(g.name)}</b>${g.title ? ' – ' + esc(g.title) : ''}</p>
      <p><b>${esc(T.receiver.toUpperCase())}:</b> Ông/Bà <b>${esc(r.name)}</b>${r.title ? ' – ' + esc(r.title) : ''}</p>
      ${t.decisionNumber ? `<p>Căn cứ: ${esc(t.decisionNumber)}</p>` : ''}
      <p>Hai bên cùng thống nhất ${t.type === 'increase' ? 'bàn giao – tiếp nhận' : t.type === 'decrease' ? 'báo giảm' : 'điều chuyển'} tài sản như sau:</p>
      <table><thead><tr><th>STT</th><th>Mã TSCĐ / CCDC</th><th>Tên tài sản</th><th>ĐVT</th><th>SL</th><th>Từ</th><th>Đến</th></tr></thead>
        <tbody><tr><td class="c">1</td><td class="m">${esc(t.assetCode || a.assetCode || '')}</td><td>${esc(t.assetName)}${a.model || a.serial ? `<div class="muted">${esc([a.model, a.serial && 'SN ' + a.serial].filter(Boolean).join(' – '))}</div>` : ''}</td>
          <td class="c">${esc(t.unit || a.unit || '')}</td><td class="c">${esc(t.quantity)}</td><td>${esc(t.fromRoom || '')}</td><td>${esc(t.toRoom || '')}</td></tr></tbody></table>
      ${t.reason ? `<p><b>Lý do:</b> ${esc(t.reason)}</p>` : ''}
      ${act ? `<p><b>Hình thức xử lý:</b> ${esc(act)}</p>` : ''}
      <p>Tình trạng tài sản khi bàn giao: ${esc(STATUS[a.status] || 'theo thực tế kiểm tra')}. Biên bản lập thành 02 bản, mỗi bên giữ 01 bản có giá trị như nhau.</p>
      ${(!g.sign || !r.sign) ? '<p class="muted"><i>Chữ ký điện tử chưa đủ — các bên ký tay trên bản in.</i></p>' : ''}`;
    return {
      title: T.title, docNo: t.docNo || '', docTitle: (t.docNo || T.short) + ' ' + (t.assetName || '').slice(0, 40), body,
      signers: [{ title: T.giver, name: g.name, image: g.sign || '' }, { title: T.receiver, name: r.name, image: r.sign || '' }]
    };
  }
  P.printAssetTxn = function (id, mode) {
    const t = (this.data.assetTransactions || []).find(x => x.id === id);
    if (!t) return;
    const doc = txnDoc(this, t);
    if (mode === 'word') this.exportA4Word(doc, doc.docTitle);
    else this.printA4(doc);
  };

  function txnRows(app, list) {
    return [['Số biên bản', 'Loại', 'Ngày', 'Mã tài sản', 'Tên tài sản', 'ĐVT', 'SL', 'Từ', 'Đến', 'Lý do', 'Căn cứ', 'Bên giao', 'Bên giao ký', 'Bên nhận', 'Bên nhận ký']]
      .concat(list.map(t => [t.docNo || t.id, (TXN[t.type] || {}).short || t.type, fmt(t.date), t.assetCode || '', t.assetName || '', t.unit || '', t.quantity || '',
        t.fromRoom || '', t.toRoom || '', t.reason || '', t.decisionNumber || '',
        (t.giver && t.giver.name) || t.executor || '', t.giver && t.giver.sign ? 'Đã ký' : 'Chưa ký',
        (t.receiver && t.receiver.name) || '', t.receiver && t.receiver.sign ? 'Đã ký' : 'Chưa ký']));
  }
  P.exportAssetTxns = function (mode) {
    if (!canReport(this) && !canManage(this)) { alert('Bạn không có quyền xuất báo cáo.'); return; }
    const list = this.data.assetTransactions || [];
    if (mode === 'csv') return this.exportCsv(txnRows(this, list), 'So-bien-dong-tai-san-' + todayIso());
    const rows = list.map((t, i) => `<tr><td class="c">${i + 1}</td><td class="m">${esc(t.docNo || '')}</td><td>${esc((TXN[t.type] || {}).short || '')}</td><td class="c">${esc(fmt(t.date))}</td><td>${esc(t.assetName)}<div class="muted">${esc(t.assetCode || '')}</div></td><td class="c">${esc(t.quantity || '')}</td><td>${esc(t.fromRoom || '')} → ${esc(t.toRoom || '')}</td><td>${esc((t.giver && t.giver.name) || t.executor || '')} / ${esc((t.receiver && t.receiver.name) || '')}</td></tr>`).join('');
    const doc = { title: 'Sổ theo dõi biến động tài sản', subtitle: 'Tính đến ngày ' + fmt(todayIso()), landscape: true, docTitle: 'So bien dong tai san',
      body: `<table><thead><tr><th>STT</th><th>Số BB</th><th>Loại</th><th>Ngày</th><th>Tài sản</th><th>SL</th><th>Lộ trình</th><th>Bên giao / Bên nhận</th></tr></thead><tbody>${rows || '<tr><td colspan="8" class="c">Chưa có biến động</td></tr>'}</tbody></table>`,
      signers: [{ title: 'Người lập', name: (me(this) || {}).name || '' }, { title: (this.data.hospital && this.data.hospital.headOfDeptTitle) || 'Lãnh đạo khoa', name: (this.data.hospital && this.data.hospital.headOfDept) || '' }] };
    if (mode === 'word') this.exportA4Word(doc, 'So-bien-dong-tai-san-' + todayIso()); else this.printA4(doc);
  };

  P.renderAssetTransactionsSubTab = function () {
    const list = this.data.assetTransactions || [];
    const cm = canManage(this), cr = canReport(this) || cm;
    const count = (ty) => list.filter(t => t.type === ty).length;
    const kpi = (label, n, cls) => `<div class="bg-white dark:bg-slate-800 p-3 rounded-2xl border border-slate-200 dark:border-slate-700"><div class="text-[11px] text-slate-500 font-semibold">${label}</div><div class="text-xl font-black ${cls}">${n}</div></div>`;
    return `
      <div class="space-y-3 animate-fadeIn">
        <div class="grid grid-cols-3 gap-2">${kpi('Báo tăng', count('increase'), 'text-emerald-600')}${kpi('Báo giảm', count('decrease'), 'text-rose-600')}${kpi('Điều chuyển', count('transfer'), 'text-amber-600')}</div>
        <div class="bg-white dark:bg-slate-800 rounded-2xl p-3 sm:p-4 border border-slate-200 dark:border-slate-700 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div><div class="text-xs font-extrabold text-slate-900 dark:text-white uppercase">Sổ biến động tài sản (${list.length})</div>
              <div class="text-[11px] text-slate-500">Mỗi phiếu có bên giao – bên nhận ký trên App, in hoặc tải Word được.</div></div>
            <div class="flex flex-wrap gap-1.5 text-xs">
              ${cm ? `<button onclick="radOpsApp.openAssetIncreaseModal()" class="bg-emerald-600 text-white font-bold py-1.5 px-2.5 rounded-xl">+ Báo tăng</button>
              <button onclick="radOpsApp.openAssetDecreaseModal()" class="bg-rose-600 text-white font-bold py-1.5 px-2.5 rounded-xl">− Báo giảm</button>
              <button onclick="radOpsApp.openAssetTransferModal()" class="bg-amber-500 text-slate-950 font-bold py-1.5 px-2.5 rounded-xl">⇄ Điều chuyển</button>` : ''}
              ${cr ? `<button onclick="radOpsApp.exportAssetTxns()" class="bg-slate-100 dark:bg-slate-700 font-bold py-1.5 px-2.5 rounded-xl">In sổ</button>
              <button onclick="radOpsApp.exportAssetTxns('csv')" class="bg-slate-100 dark:bg-slate-700 font-bold py-1.5 px-2.5 rounded-xl">Excel</button>` : ''}
            </div>
          </div>
          <div class="divide-y divide-slate-100 dark:divide-slate-700/60">
            ${list.length ? list.map(t => {
              const T = TXN[t.type] || TXN.transfer;
              const sg = (p) => p && p.sign ? '✓' : '○';
              return `<div class="py-2.5 flex items-start justify-between gap-2">
                <div class="min-w-0 space-y-0.5">
                  <div class="flex flex-wrap items-center gap-1.5"><span class="text-[10px] font-black px-2 py-0.5 rounded-full ${T.badge}">${T.short}</span><span class="font-mono text-[11px] text-slate-500">${esc(t.docNo || t.id)}</span><span class="text-[11px] text-slate-400">${esc(fmt(t.date))}</span></div>
                  <div class="text-xs font-bold text-slate-900 dark:text-white">${esc(t.assetName)}${t.quantity ? ` <span class="font-normal text-slate-500">(SL ${esc(t.quantity)})</span>` : ''}</div>
                  <div class="text-[11px] text-slate-600 dark:text-slate-300">${esc(t.fromRoom || '')} → <b>${esc(t.toRoom || '')}</b>${t.reason ? ' • ' + esc(t.reason) : ''}</div>
                  <div class="text-[10.5px] text-slate-500">Giao: ${esc((t.giver && t.giver.name) || t.executor || '')} ${sg(t.giver)} • Nhận: ${esc((t.receiver && t.receiver.name) || '')} ${sg(t.receiver)}</div>
                </div>
                <div class="flex flex-col gap-1 shrink-0">
                  <button onclick="radOpsApp.printAssetTxn('${esc(t.id)}')" class="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold text-[11px]">In</button>
                  <button onclick="radOpsApp.printAssetTxn('${esc(t.id)}', 'word')" class="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-[11px]">Word</button>
                </div>
              </div>`;
            }).join('') : '<div class="p-6 text-center text-slate-400 text-xs">Chưa có biến động tài sản.</div>'}
          </div>
        </div>
      </div>`;
  };

  // ===========================================================================
  // 4. DANH MỤC PHÒNG (tab Phòng) — tự chạy ngang theo khu X-quang / Siêu âm
  // ===========================================================================
  const roomGroup = (r) => /^SA-/.test(r.roomCode || '') || /siêu âm/i.test(r.name || '') ? 'sa' : (r.roomCode ? 'xq' : 'other');
  P.renderRoomsTab = function () {
    const rooms = this.data.rooms || [];
    const assets = this.data.roomAssets || [];
    const devices = this.data.devices || [];
    const cm = canManage(this);
    const bar = window.VpiDevices61 && window.VpiDevices61.syncBar ? window.VpiDevices61.syncBar(this) : '';
    const card = (r) => {
      const ra = assets.filter(a => a.roomId === r.id || a.roomName === r.name);
      const units = ra.reduce((s, a) => s + (parseInt(a.quantity, 10) || 1), 0);
      const bad = ra.filter(a => a.status === 'repair' || a.status === 'warning' || a.status === 'pending_disposal').length;
      const devs = devices.filter(x => x.room === r.name);
      return `<div class="w-[250px] shrink-0 bg-white dark:bg-slate-800 rounded-2xl p-3 border border-slate-200 dark:border-slate-700 space-y-2">
        <div class="flex items-start justify-between gap-1">
          <div class="min-w-0"><div class="font-extrabold text-[13px] text-slate-900 dark:text-white leading-snug">${esc(r.name)}</div>
            <div class="text-[10.5px] text-slate-500">${esc(r.floor || '')}${r.inCharge ? ' • ' + esc(r.inCharge) : ''}</div></div>
          ${cm ? `<button onclick="radOpsApp.openRoomFormModal('${esc(r.id)}')" title="Sửa phòng" class="p-1 rounded-lg text-slate-400 hover:text-blue-600"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>` : ''}
        </div>
        <div class="grid grid-cols-3 gap-1 text-center">
          <div class="rounded-lg bg-blue-50 dark:bg-blue-950/40 py-1"><div class="text-sm font-black text-blue-700 dark:text-blue-300">${devs.length}</div><div class="text-[9.5px] text-slate-500">máy</div></div>
          <div class="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 py-1"><div class="text-sm font-black text-emerald-700 dark:text-emerald-300">${ra.length}</div><div class="text-[9.5px] text-slate-500">tài sản</div></div>
          <div class="rounded-lg ${bad ? 'bg-amber-50 dark:bg-amber-950/40' : 'bg-slate-50 dark:bg-slate-900/50'} py-1"><div class="text-sm font-black ${bad ? 'text-amber-700' : 'text-slate-500'}">${bad}</div><div class="text-[9.5px] text-slate-500">cần xử lý</div></div>
        </div>
        <div class="text-[10.5px] text-slate-600 dark:text-slate-300 line-clamp-2 min-h-[2.6em]">${devs.length ? devs.map(x => esc(x.name)).join(' • ') : ra.length ? esc(units + ' đơn vị tài sản') : '<span class="text-slate-400">Chưa có tài sản</span>'}</div>
        <div class="flex flex-wrap gap-1 text-[10.5px]">
          <button onclick="radOpsApp.switchTab('equipment'); radOpsApp.switchEquipmentSubTab('room_assets'); radOpsApp.setAssetRoomFilter('${esc(r.id)}')" class="px-2 py-1 rounded-lg bg-blue-600 text-white font-bold">Tài sản</button>
          ${cm ? `<button onclick="radOpsApp.openAddRoomAssetModal('${esc(r.id)}')" class="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-bold">+ Thêm</button>
          <button onclick="radOpsApp.openRoomInventoryModal('${esc(r.id)}')" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 font-bold">Kiểm kê</button>` : ''}
          <button onclick="radOpsApp.printRoomInventorySheet('${esc(r.id)}')" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 font-bold">In bảng kê</button>
          ${ra.length ? `<button onclick="radOpsApp.printAssetQRLabels(null, '${esc(r.id)}')" class="px-2 py-1 rounded-lg bg-slate-800 text-white font-bold">Tem QR</button>` : ''}
        </div>
      </div>`;
    };
    const section = (title, list) => list.length ? `
      <div class="space-y-1.5">
        <div class="flex items-center justify-between"><div class="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">${title} (${list.length} phòng)</div><div class="text-[10px] text-slate-400">Tự chạy • chạm để dừng</div></div>
        <div class="vpi-auto flex gap-2 overflow-x-auto no-scrollbar pb-1">${list.map(card).join('')}</div>
      </div>` : '';
    return `
      <div class="space-y-3 animate-fadeIn pb-12">
        ${bar}
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div><h2 class="text-base font-extrabold text-slate-900 dark:text-white">Phòng & tài sản</h2>
            <div class="text-xs text-slate-500">${rooms.length} phòng • ${assets.length} tài sản • ${devices.length} thiết bị</div></div>
          <div class="flex gap-1.5 text-xs">
            ${cm ? `<button onclick="radOpsApp.openRoomFormModal()" class="bg-blue-600 text-white font-bold py-1.5 px-2.5 rounded-xl">+ Thêm phòng</button>` : ''}
            <button onclick="radOpsApp.switchTab('equipment'); radOpsApp.switchEquipmentSubTab('room_assets')" class="bg-slate-100 dark:bg-slate-700 font-bold py-1.5 px-2.5 rounded-xl">Sổ tài sản</button>
          </div>
        </div>
        ${section('Khu X-quang', rooms.filter(r => roomGroup(r) === 'xq'))}
        ${section('Khu Siêu âm', rooms.filter(r => roomGroup(r) === 'sa'))}
        ${section('Phòng khác', rooms.filter(r => roomGroup(r) === 'other'))}
        ${rooms.length ? '' : '<div class="p-6 text-center text-slate-400 text-xs">Chưa có phòng.</div>'}
      </div>`;
  };

  // ===========================================================================
  // 5. TỰ CHẠY NGANG (dãy chọn phòng + danh mục phòng)
  // ===========================================================================
  const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  function initAutoScroll() {
    if (reduced()) return;
    const cands = Array.from(document.querySelectorAll('#app-container .overflow-x-auto'))
      .filter(el => el.classList.contains('vpi-auto') || el.querySelector('[onclick*="setAssetRoomFilter("],[onclick*="setRoomFilter("]'));
    cands.forEach(el => {
      if (el._vpiAuto) return;
      el._vpiAuto = true;
      el._pos = el.scrollLeft;
      el._pause = Date.now() + 1500;
      const sel = el.querySelector('.bg-blue-600');
      if (sel && !sel.textContent.includes('Tất cả')) {
        el.scrollLeft = Math.max(0, sel.offsetLeft - 16); el._pos = el.scrollLeft; el._pause = Date.now() + 6000;
      }
      const hold = (ms) => () => { el._pause = Date.now() + ms; el._pos = el.scrollLeft; };
      ['pointerdown', 'touchstart', 'wheel', 'focusin'].forEach(ev => el.addEventListener(ev, hold(8000), { passive: true }));
      el.addEventListener('mouseenter', hold(600000));
      el.addEventListener('mouseleave', hold(1200));
      el.addEventListener('scroll', () => { if (Math.abs(el.scrollLeft - el._pos) > 2) { el._pos = el.scrollLeft; } }, { passive: true });
      const step = () => {
        if (!document.body.contains(el)) return;
        const max = el.scrollWidth - el.clientWidth;
        if (max > 4 && Date.now() > el._pause && !document.hidden) {
          el._pos += 0.45;
          if (el._pos >= max) { el._pause = Date.now() + 2000; el._pos = 0; el.scrollTo({ left: 0, behavior: 'smooth' }); }
          else el.scrollLeft = el._pos;
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
  const origRender = P.render;
  P.render = function () {
    const r = origRender.apply(this, arguments);
    setTimeout(initAutoScroll, 60);
    return r;
  };

  // ===========================================================================
  // 6. TRUNG TÂM BÁO CÁO THỐNG KÊ
  // ===========================================================================
  function periodRange(p) {
    const y = p.year;
    if (p.mode === 'month') { const m = p.month; const last = new Date(y, m, 0).getDate(); return { from: `${y}-${String(m).padStart(2, '0')}-01`, to: `${y}-${String(m).padStart(2, '0')}-${last}`, label: `Tháng ${m}/${y}` }; }
    if (p.mode === 'quarter') { const q = p.quarter, m1 = (q - 1) * 3 + 1, m3 = m1 + 2, last = new Date(y, m3, 0).getDate(); return { from: `${y}-${String(m1).padStart(2, '0')}-01`, to: `${y}-${String(m3).padStart(2, '0')}-${last}`, label: `Quý ${q}/${y}` }; }
    return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Năm ${y}` };
  }
  function computeStats(app, p) {
    const d = app.data, R = periodRange(p);
    const inR = (date) => { const s = String(date || '').slice(0, 10); return s >= R.from && s <= R.to; };
    const devices = d.devices || [], assets = d.roomAssets || [], rooms = d.rooms || [], logs = d.deviceLogs || [];
    const pLogs = logs.filter(l => inR(l.date));
    const patients = pLogs.reduce((s, l) => s + (parseInt(l.patientCount, 10) || 0), 0);
    const hours = Math.round(pLogs.reduce((s, l) => s + (parseFloat(l.operatingHours) || 0), 0) * 10) / 10;
    const incidents = pLogs.reduce((s, l) => s + (parseInt(l.incidentCount, 10) || (l.status === 'issue' ? 1 : 0)), 0);
    const byDevice = devices.map(x => {
      const ls = pLogs.filter(l => l.deviceId === x.id);
      return { name: x.name, code: x.code, days: ls.length, patients: ls.reduce((s, l) => s + (parseInt(l.patientCount, 10) || 0), 0), hours: Math.round(ls.reduce((s, l) => s + (parseFloat(l.operatingHours) || 0), 0) * 10) / 10, incidents: ls.reduce((s, l) => s + (parseInt(l.incidentCount, 10) || (l.status === 'issue' ? 1 : 0)), 0) };
    }).filter(x => x.days || x.patients).sort((a, b) => b.patients - a.patients);
    const months = Array.from({ length: 12 }, (_, i) => {
      const k = `${p.year}-${String(i + 1).padStart(2, '0')}`;
      return { label: 'T' + (i + 1), value: logs.filter(l => String(l.date || '').startsWith(k)).reduce((s, l) => s + (parseInt(l.patientCount, 10) || 0), 0) };
    });
    const catCount = (list, key, labels) => labels.map(l => ({ label: l, value: list.filter(x => (x[key] || '') === l).length })).filter(x => x.value);
    const devCats = catCount(devices, 'category', ['Bức xạ', 'Từ trường', 'Không bức xạ', 'Đo lường']);
    const devStatus = [['active', 'Hoạt động'], ['warning', 'Cảnh báo'], ['repair', 'Sửa chữa']].map(([k, l]) => ({ label: l, value: devices.filter(x => (x.status || 'active') === k).length }));
    const legal = devices.filter(x => x.category === 'Bức xạ' || x.licenseExpiry || x.inspectionExpiry).map(x => ({
      name: x.name, lic: x.licenseExpiry, licDays: S.daysUntil(x.licenseExpiry), ins: x.inspectionExpiry, insDays: S.daysUntil(x.inspectionExpiry)
    })).sort((a, b) => (a.licDays === null ? 1e9 : a.licDays) - (b.licDays === null ? 1e9 : b.licDays));
    const byRoom = rooms.map(r => { const ra = assets.filter(a => a.roomId === r.id || a.roomName === r.name); return { label: r.name, value: ra.length, units: ra.reduce((s, a) => s + (parseInt(a.quantity, 10) || 1), 0) }; }).filter(x => x.value);
    const assetCats = catCount(assets, 'category', CATS);
    const assetStatus = Object.keys(STATUS).map(k => ({ label: STATUS[k], value: assets.filter(a => (a.status || 'active') === k).length })).filter(x => x.value);
    const txns = (d.assetTransactions || []).filter(t => inR(t.date));
    const txnBy = ['increase', 'decrease', 'transfer'].map(k => ({ label: TXN[k].short, value: txns.filter(t => t.type === k).length }));
    const upcoming = (d.maintenanceSchedules || []).map(s => ({ name: (devices.find(x => x.id === s.deviceId) || {}).name || s.deviceName || s.deviceId, next: s.nextDate, days: S.daysUntil(s.nextDate), cycle: s.cycle }))
      .filter(s => s.days !== null && s.days <= 60).sort((a, b) => a.days - b.days);
    return { R, devices, assets, rooms, pLogs, patients, hours, incidents, byDevice, months, devCats, devStatus, legal, byRoom, assetCats, assetStatus, txns, txnBy, upcoming,
      staff: (d.staff || []).length, units: assets.reduce((s, a) => s + (parseInt(a.quantity, 10) || 1), 0) };
  }
  const days = (n) => n === null || n === undefined ? '' : n < 0 ? `quá ${-n} ngày` : `còn ${n} ngày`;
  const tone = (n) => n === null || n === undefined ? 'text-slate-400' : n < 0 ? 'text-red-600' : n <= 45 ? 'text-amber-600' : 'text-emerald-600';
  function bars(list, color, unit) {
    const max = Math.max(1, ...list.map(x => x.value));
    return list.length ? `<div class="space-y-1">${list.map(x => `
      <div class="grid grid-cols-[minmax(0,40%)_1fr_auto] items-center gap-2 text-[11px]">
        <span class="truncate text-slate-600 dark:text-slate-300" title="${esc(x.label)}">${esc(x.label)}</span>
        <div class="h-2.5 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden"><div class="h-full rounded-full ${color}" style="width:${Math.max(2, Math.round(x.value / max * 100))}%"></div></div>
        <span class="font-bold text-slate-800 dark:text-slate-100 tabular-nums">${x.value}${unit ? ' ' + unit : ''}</span>
      </div>`).join('')}</div>` : '<div class="text-[11px] text-slate-400">Chưa có số liệu.</div>';
  }
  function columns(list) {
    const max = Math.max(1, ...list.map(x => x.value));
    return `<div class="flex items-end gap-1 h-28 pt-3">${list.map(x => `
      <div class="flex-1 flex flex-col items-center justify-end h-full gap-0.5">
        <span class="text-[9px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">${x.value || ''}</span>
        <div class="w-full rounded-t bg-blue-500" style="height:${x.value ? Math.max(3, Math.round(x.value / max * 100)) : 0}%"></div>
        <span class="text-[9px] text-slate-500">${esc(x.label)}</span>
      </div>`).join('')}</div>`;
  }

  P.openStatsCenter = function () {
    if (!canReport(this)) { alert('Báo cáo thống kê dành cho tài khoản Quản trị hoặc người được phân quyền "Xuất báo cáo".'); return; }
    const now = new Date();
    if (!this._statsP) this._statsP = { mode: 'month', year: now.getFullYear(), month: now.getMonth() + 1, quarter: Math.floor(now.getMonth() / 3) + 1 };
    const p = this._statsP;
    const st = computeStats(this, p);
    const card = (label, value, sub, cls) => `<div class="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"><div class="text-[10.5px] text-slate-500 font-semibold">${label}</div><div class="text-lg font-black ${cls || 'text-slate-900 dark:text-white'} tabular-nums leading-tight">${value}</div>${sub ? `<div class="text-[10px] text-slate-400">${sub}</div>` : ''}</div>`;
    const box = (title, inner) => `<div class="p-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2"><div class="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">${title}</div>${inner}</div>`;
    const y = now.getFullYear();
    const years = []; for (let k = y - 4; k <= y; k++) years.push(k);
    const sel = (id, opts, v, on) => `<select id="${id}" onchange="${on}" class="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-semibold">${opts.map(o => `<option value="${o[0]}" ${String(o[0]) === String(v) ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>`;
    this.showModal(`
      <div class="p-3 sm:p-4 space-y-3 max-h-[92vh] overflow-y-auto text-xs bg-slate-50 dark:bg-slate-900">
        <div class="flex items-start justify-between gap-2">
          <div><div class="text-[10px] font-bold uppercase tracking-wider text-blue-600">Báo cáo thống kê</div>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Khoa CĐHA – ${esc(st.R.label)}</h3>
            <div class="text-[11px] text-slate-500">Từ ${esc(fmt(st.R.from))} đến ${esc(fmt(st.R.to))} • số liệu lấy trực tiếp từ App</div></div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          ${sel('st-mode', [['month', 'Theo tháng'], ['quarter', 'Theo quý'], ['year', 'Theo năm']], p.mode, 'radOpsApp.setStatsPeriod()')}
          ${p.mode === 'month' ? sel('st-month', Array.from({ length: 12 }, (_, i) => [i + 1, 'Tháng ' + (i + 1)]), p.month, 'radOpsApp.setStatsPeriod()') : ''}
          ${p.mode === 'quarter' ? sel('st-quarter', [[1, 'Quý 1'], [2, 'Quý 2'], [3, 'Quý 3'], [4, 'Quý 4']], p.quarter, 'radOpsApp.setStatsPeriod()') : ''}
          ${sel('st-year', years.map(k => [k, 'Năm ' + k]), p.year, 'radOpsApp.setStatsPeriod()')}
          <div class="flex-1"></div>
          <button onclick="radOpsApp.exportStats('print')" class="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-bold flex items-center gap-1"><i data-lucide="printer" class="w-3.5 h-3.5"></i>In</button>
          <button onclick="radOpsApp.exportStats('word')" class="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">Word</button>
          <button onclick="radOpsApp.exportStats('csv')" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">Excel</button>
          <button onclick="radOpsApp.openPrintTemplates()" class="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 font-bold">Mẫu in chi tiết</button>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          ${card('Ca chụp trong kỳ', st.patients.toLocaleString('vi-VN'), st.pLogs.length + ' ngày có nhật ký', 'text-blue-700 dark:text-blue-300')}
          ${card('Giờ vận hành', st.hours.toLocaleString('vi-VN'), 'tổng các máy')}
          ${card('Sự cố báo cáo', st.incidents, 'trong kỳ', st.incidents ? 'text-red-600' : '')}
          ${card('Biến động tài sản', st.txns.length, st.txnBy.map(x => x.label + ' ' + x.value).join(' • '))}
          ${card('Thiết bị', st.devices.length, st.devStatus.map(x => x.label + ' ' + x.value).join(' • '))}
          ${card('Tài sản', st.assets.length, st.units + ' đơn vị • ' + st.rooms.length + ' phòng')}
          ${card('GP / KĐ sắp hết (≤45 ngày)', st.legal.filter(x => (x.licDays !== null && x.licDays <= 45) || (x.insDays !== null && x.insDays <= 45)).length, 'máy cần xử lý', 'text-amber-600')}
          ${card('Nhân sự', st.staff, 'trong danh sách')}
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-2">
          ${box('Số ca chụp theo tháng – năm ' + p.year, columns(st.months))}
          ${box('Số ca theo thiết bị – ' + esc(st.R.label), bars(st.byDevice.slice(0, 10).map(x => ({ label: x.name, value: x.patients })), 'bg-blue-500', 'ca'))}
          ${box('Thiết bị theo nhóm', bars(st.devCats, 'bg-indigo-500'))}
          ${box('Tài sản theo phòng (số dòng)', bars(st.byRoom, 'bg-emerald-500'))}
          ${box('Tài sản theo chủng loại', bars(st.assetCats, 'bg-teal-500'))}
          ${box('Tình trạng tài sản', bars(st.assetStatus, 'bg-amber-500'))}
        </div>
        ${box('Giấy phép & kiểm định thiết bị', st.legal.length ? `<div class="overflow-x-auto"><table class="w-full text-[11px]"><thead class="text-slate-500"><tr class="border-b border-slate-200 dark:border-slate-700"><th class="text-left py-1">Thiết bị</th><th class="text-left py-1">Hạn GP</th><th class="text-left py-1">Hạn kiểm định</th></tr></thead><tbody>
          ${st.legal.map(x => `<tr class="border-b border-slate-100 dark:border-slate-700/60"><td class="py-1 pr-2">${esc(x.name)}</td><td class="py-1 pr-2 whitespace-nowrap">${esc(fmt(x.lic) || '—')} <span class="${tone(x.licDays)}">${esc(days(x.licDays))}</span></td><td class="py-1 whitespace-nowrap">${esc(fmt(x.ins) || '—')} <span class="${tone(x.insDays)}">${esc(days(x.insDays))}</span></td></tr>`).join('')}
          </tbody></table></div>` : '<div class="text-[11px] text-slate-400">Chưa có thiết bị bức xạ.</div>')}
        ${box('Bảo trì đến hạn trong 60 ngày', st.upcoming.length ? st.upcoming.map(s => `<div class="flex justify-between gap-2 text-[11px] py-0.5"><span>${esc(s.name)}</span><span class="${tone(s.days)} font-semibold whitespace-nowrap">${esc(fmt(s.next))} (${esc(days(s.days))})</span></div>`).join('') : '<div class="text-[11px] text-slate-400">Không có lịch bảo trì đến hạn.</div>')}
      </div>`, 'max-w-4xl');
    if (window.lucide) window.lucide.createIcons();
  };
  P.setStatsPeriod = function () {
    const g = (id) => (document.getElementById(id) || {}).value;
    const p = this._statsP;
    p.mode = g('st-mode') || p.mode;
    if (g('st-month')) p.month = +g('st-month');
    if (g('st-quarter')) p.quarter = +g('st-quarter');
    if (g('st-year')) p.year = +g('st-year');
    this.openStatsCenter();
  };
  P.exportStats = function (mode) {
    if (!canReport(this)) return;
    const st = computeStats(this, this._statsP);
    const L = st.R.label;
    if (mode === 'csv') {
      const rows = [['BÁO CÁO THỐNG KÊ KHOA CĐHA', L], ['Từ ngày', fmt(st.R.from), 'Đến ngày', fmt(st.R.to)], [],
        ['TỔNG HỢP'], ['Ca chụp', st.patients], ['Giờ vận hành', st.hours], ['Sự cố', st.incidents], ['Thiết bị', st.devices.length], ['Tài sản (dòng)', st.assets.length], ['Tài sản (đơn vị)', st.units], ['Nhân sự', st.staff], [],
        ['SỐ CA THEO THÁNG – NĂM ' + this._statsP.year], ...st.months.map(m => [m.label, m.value]), [],
        ['HOẠT ĐỘNG THEO THIẾT BỊ', 'Mã', 'Ngày có nhật ký', 'Số ca', 'Giờ vận hành', 'Sự cố'], ...st.byDevice.map(x => [x.name, x.code, x.days, x.patients, x.hours, x.incidents]), [],
        ['GIẤY PHÉP & KIỂM ĐỊNH', 'Hạn GP', 'Còn (ngày)', 'Hạn KĐ', 'Còn (ngày)'], ...st.legal.map(x => [x.name, fmt(x.lic), x.licDays === null ? '' : x.licDays, fmt(x.ins), x.insDays === null ? '' : x.insDays]), [],
        ['TÀI SẢN THEO PHÒNG', 'Số dòng', 'Số đơn vị'], ...st.byRoom.map(x => [x.label, x.value, x.units]), [],
        ['TÀI SẢN THEO CHỦNG LOẠI', 'Số dòng'], ...st.assetCats.map(x => [x.label, x.value]), [],
        ['BIẾN ĐỘNG TÀI SẢN TRONG KỲ', 'Số phiếu'], ...st.txnBy.map(x => [x.label, x.value])];
      return this.exportCsv(rows, 'Bao-cao-thong-ke-' + L.replace(/[\s/]+/g, '-'));
    }
    const tbl = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'c' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}" class="c">Chưa có số liệu</td></tr>`}</tbody></table>`;
    const body = `
      <h2>I. Tổng hợp</h2>
      ${tbl(['Chỉ tiêu', 'Kết quả'], [['Số ca chụp', st.patients], ['Giờ vận hành', st.hours], ['Số sự cố báo cáo', st.incidents], ['Số thiết bị', st.devices.length], ['Số tài sản (dòng / đơn vị)', st.assets.length + ' / ' + st.units], ['Số phiếu biến động tài sản', st.txns.length], ['Nhân sự', st.staff]])}
      <h2>II. Hoạt động thiết bị</h2>
      ${tbl(['Thiết bị', 'Ngày có NK', 'Số ca', 'Giờ VH', 'Sự cố'], st.byDevice.map(x => [x.name, x.days, x.patients, x.hours, x.incidents]))}
      ${tbl(st.months.map(m => m.label), [st.months.map(m => m.value)])}
      <h2>III. Giấy phép & kiểm định</h2>
      ${tbl(['Thiết bị', 'Hạn GP', 'Tình trạng GP', 'Hạn KĐ', 'Tình trạng KĐ'], st.legal.map(x => [x.name, fmt(x.lic) || '—', days(x.licDays), fmt(x.ins) || '—', days(x.insDays)]))}
      <h2>IV. Tài sản</h2>
      ${tbl(['Phòng', 'Số dòng', 'Số đơn vị'], st.byRoom.map(x => [x.label, x.value, x.units]))}
      ${tbl(['Chủng loại', 'Số dòng'], st.assetCats.map(x => [x.label, x.value]))}
      ${tbl(['Biến động trong kỳ', 'Số phiếu'], st.txnBy.map(x => [x.label, x.value]))}
      <h2>V. Bảo trì đến hạn (60 ngày)</h2>
      ${tbl(['Thiết bị', 'Ngày đến hạn', 'Còn'], st.upcoming.map(s => [s.name, fmt(s.next), days(s.days)]))}`;
    const h = this.data.hospital || {};
    const doc = { title: 'Báo cáo thống kê hoạt động Khoa CĐHA', subtitle: L + ' (từ ' + fmt(st.R.from) + ' đến ' + fmt(st.R.to) + ')', body, docTitle: 'Bao cao thong ke ' + L,
      signers: [{ title: 'Người lập', name: (me(this) || {}).name || '' }, { title: h.headOfDeptTitle || 'Lãnh đạo khoa', name: h.headOfDept || '' }] };
    if (mode === 'word') this.exportA4Word(doc, 'Bao-cao-thong-ke-' + L.replace(/[\s/]+/g, '-')); else this.printA4(doc);
  };

  // Nút "In báo cáo" (thanh trên cùng, Tổng quan) → Trung tâm báo cáo thống kê; mẫu in chi tiết vẫn giữ
  const origUniversal = P.openUniversalPrintModal;
  P.openUniversalPrintModal = function () {
    if (!canReport(this)) { alert('In và xuất báo cáo dành cho tài khoản Quản trị hoặc người được phân quyền "Xuất báo cáo".'); return; }
    if (arguments.length === 0 && !this._forceTemplates) return this.openStatsCenter();
    this._forceTemplates = false;
    return origUniversal.apply(this, arguments);
  };
  P.openPrintTemplates = function () { this._forceTemplates = true; this.openUniversalPrintModal(); };

  window.VpiAssets62 = { assetUrl, computeStats };
})();
