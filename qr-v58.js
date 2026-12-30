// =============================================================================
// CĐHA VPI v5.8 — MÃ QR THIẾT BỊ (qr-v58.js)
//  - Mã QR chứa ĐƯỜNG LINK: https://<tên miền>/?tb=<mã máy> → quét bằng camera điện thoại
//    mở thẳng hồ sơ máy (đăng nhập trước nếu chưa đăng nhập; dữ liệu vẫn được bảo vệ)
//  - Quét trong App bằng camera thật (BarcodeDetector, dự phòng thư viện jsQR);
//    đọc được cả mã cũ dạng "VPI_RADOPS_<mã>_<tên>" đã dán trên máy
//  - Hồ sơ máy: toàn bộ thông số kỹ thuật, nhật ký vận hành (mọi lần báo cáo trong ngày),
//    lịch sử bảo trì / sửa chữa, lịch bảo trì định kỳ
//  - In tem QR cho 1 máy hoặc tất cả máy
// Nạp SAU messages-v54.js, TRƯỚC update-v55.js
// =============================================================================
(function () {
  'use strict';
  if (typeof RadOpsApp === 'undefined' || !window.VpiSec) return;
  const P = RadOpsApp.prototype;
  const S = window.VpiSec;
  const esc = S.esc;
  const JSQR_URL = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';

  const deviceUrl = (dev) => location.origin + '/?tb=' + encodeURIComponent(dev.id);
  const fmtDate = (v) => v ? S.formatDateVN(String(v)) : '—';
  const val = (v) => (v === undefined || v === null || v === '') ? '<span class="text-slate-400">—</span>' : esc(v);

  // ---------------------------------------------------------------------------
  // VẼ MÃ QR (thư viện qrcodejs trên máy; dự phòng ảnh từ dịch vụ tạo QR)
  // ---------------------------------------------------------------------------
  function drawQR(el, text, size) {
    if (!el) return;
    el.innerHTML = '';
    try {
      if (window.QRCode) {
        new window.QRCode(el, { text, width: size, height: size, correctLevel: window.QRCode.CorrectLevel.M });
        const img = el.querySelector('img'); if (img) img.style.cssText = 'width:100%;height:100%';
        const cv = el.querySelector('canvas'); if (cv) cv.style.cssText = 'width:100%;height:100%';
        return;
      }
    } catch (e) {}
    el.innerHTML = `<img alt="Mã QR" style="width:100%;height:100%" src="https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=0&data=${encodeURIComponent(text)}">`;
  }
  function qrDataUrl(text, size) {
    const box = document.createElement('div');
    drawQR(box, text, size);
    const cv = box.querySelector('canvas');
    if (cv) { try { return cv.toDataURL('image/png'); } catch (e) {} }
    const img = box.querySelector('img');
    return img ? img.src : '';
  }

  // ---------------------------------------------------------------------------
  // MỞ HỒ SƠ MÁY TỪ ĐƯỜNG LINK ?tb=... (sau khi đăng nhập)
  // ---------------------------------------------------------------------------
  try {
    const q = new URLSearchParams(location.search);
    const tb = q.get('tb') || q.get('device');
    if (tb) {
      sessionStorage.setItem('vpi_open_device', tb);
      q.delete('tb'); q.delete('device');
      const rest = q.toString();
      history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    }
  } catch (e) {}
  let deepTimer = null;
  function startDeepTimer() {
    if (deepTimer) clearInterval(deepTimer);
    deepTimer = setInterval(deepTick, 700);
  }
  startDeepTimer();
  function deepTick() {
    let want = null;
    try { want = sessionStorage.getItem('vpi_open_device'); } catch (e) {}
    if (!want) { clearInterval(deepTimer); return; }
    const app = window.radOpsApp;
    if (!app || !app.data) return;
    const c = app.cloud;
    const ready = c ? (c.ready && c.account && !c.account.must_change && !c.account.disabled && !c.needsSeed)
      : !!(app.getCurrentUser && app.getCurrentUser());
    if (!ready || !(app.data.devices || []).length) return;
    clearInterval(deepTimer);
    try { sessionStorage.removeItem('vpi_open_device'); } catch (e) {}
    if (app.cloud) app.cloud.publicLogin = false;
    const dev = findDevice(app, want);
    if (dev) setTimeout(() => app.openDeviceDetailModal(dev.id), 300);
    else alert('Không tìm thấy thiết bị có mã "' + want + '" trong danh mục.');
  }

  function findDevice(app, key) {
    const k = String(key || '').trim().toLowerCase();
    if (!k) return null;
    return (app.data.devices || []).find(d => String(d.id).toLowerCase() === k || String(d.code || '').toLowerCase() === k) || null;
  }

  // Nội dung quét được → thiết bị (link mới, mã cũ VPI_RADOPS_..., hoặc chỉ mã máy)
  function deviceFromScan(app, text) {
    const t = String(text || '').trim();
    try {
      const u = new URL(t);
      const tb = u.searchParams.get('tb') || u.searchParams.get('device');
      if (tb) return findDevice(app, tb);
    } catch (e) {}
    const m = /^VPI_RADOPS_(.+?)_/.exec(t) || /^VPI_RADOPS_(.+)$/.exec(t);
    if (m) return findDevice(app, m[1]) || findDevice(app, decodeURIComponent(m[1]));
    return findDevice(app, t);
  }

  // ---------------------------------------------------------------------------
  // HỒ SƠ MÁY ĐẦY ĐỦ (bổ sung vào hộp thoại chi tiết thiết bị sẵn có)
  // ---------------------------------------------------------------------------
  const origDetail = P.openDeviceDetailModal;
  P.openDeviceDetailModal = function (deviceId) {
    const r = origDetail.apply(this, arguments);
    const dev = (this.data.devices || []).find(d => d.id === deviceId);
    const box = document.getElementById('modal-container');
    if (!dev || !box) return r;
    this._profileDevice = dev.id;
    try { enhanceProfile(this, dev, box); } catch (e) { console.warn('[VPI QR] hồ sơ máy', e); }
    if (window.lucide) window.lucide.createIcons();
    return r;
  };

  function enhanceProfile(app, dev, box) {
    // 1. Mã QR → đường link mở hồ sơ
    const qrImg = box.querySelector('img[alt="QR Code"]');
    if (qrImg) {
      const holder = qrImg.parentElement;
      holder.innerHTML = '<div id="dev-qr" style="width:100%;height:100%"></div>';
      drawQR(document.getElementById('dev-qr'), deviceUrl(dev), 220);
      const card = holder.parentElement;
      const note = card.querySelector('.text-\\[11px\\]');
      if (note) note.innerHTML = 'Quét bằng camera điện thoại → mở thẳng hồ sơ máy này (cần đăng nhập)';
      card.insertAdjacentHTML('beforeend', `
        <div class="flex items-center justify-center gap-2 pt-1 no-print">
          <button onclick="radOpsApp.printDeviceQRLabels(['${esc(dev.id)}'])" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1"><i data-lucide="printer" class="w-3.5 h-3.5"></i>In tem QR</button>
          <button onclick="radOpsApp.copyDeviceLink('${esc(dev.id)}')" class="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1"><i data-lucide="link" class="w-3.5 h-3.5"></i>Sao chép link</button>
        </div>`);
    }

    // 2. Thông số kỹ thuật & pháp lý: đầy đủ mọi trường
    const specTitle = Array.from(box.querySelectorAll('div')).find(d => /^Thông số kỹ thuật & Pháp lý/.test((d.textContent || '').trim()) && d.children.length === 0);
    const specTable = specTitle && specTitle.nextElementSibling;
    if (specTable) {
      const sched = (app.data.maintenanceSchedules || []).find(s => s.deviceId === dev.id);
      const row = (label, v, cls) => `<div class="p-2 grid grid-cols-[42%_58%] gap-2"><span class="text-slate-500">${label}</span><span class="font-semibold text-slate-800 dark:text-slate-200 text-right ${cls || ''}">${v}</span></div>`;
      const group = (title) => `<div class="px-2 py-1.5 bg-slate-50 dark:bg-slate-900/60 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">${title}</div>`;
      const lic = dev.licenseDaysLeft, ins = dev.inspectionDaysLeft;
      const tone = (n) => n === undefined || n === null || n >= 9999 ? '' : n < 0 ? 'text-red-600' : n <= 30 ? 'text-amber-600' : 'text-emerald-600';
      specTitle.textContent = 'Thông số kỹ thuật & Pháp lý (đầy đủ):';
      specTable.innerHTML = [
        group('Định danh thiết bị'),
        row('Mã thiết bị', val(dev.code)), row('Tên thiết bị', val(dev.name)),
        row('Nhóm / Loại', val([dev.category, dev.subCategory].filter(Boolean).join(' • '))),
        row('Model', val(dev.modelDisplay || dev.model)), row('Hãng / Nước', val([dev.manufacturer, dev.country].filter(Boolean).join(' – '))),
        row('Số serial', `<span class="font-mono">${val(dev.serialNumber)}</span>`),
        row('Năm sản xuất', val(dev.yearManufacture)), row('Năm đưa vào sử dụng', val(dev.yearUsage)),
        row('Tình trạng', val(dev.statusText || dev.status)),
        group('Vị trí & phụ trách'),
        row('Phòng lắp đặt', val(dev.room)), row('Vị trí', val(dev.roomLocation)),
        row('KTV phụ trách', val(dev.personInCharge)), row('Điện thoại', val(dev.phone)),
        group('Thông số kỹ thuật'),
        dev.kvMa ? row('Thông số phát tia (kV/mA)', `<span class="font-mono">${val(dev.kvMa)}</span>`) : '',
        dev.tubeSeconds ? row('Bóng phát tia / bộ phận chính', val(dev.tubeSeconds)) : '',
        `<div class="p-2"><div class="text-slate-500 mb-1">Cấu hình chi tiết</div><div class="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">${val(dev.specifications)}</div></div>`,
        group('Pháp lý (Luật NLNT, NĐ 142/2020, TT 23)'),
        row('Giấy phép bức xạ', val(dev.licenseNumber)), row('Cơ quan cấp', val(dev.licenseAuthority)),
        row('Ngày cấp GP', val(fmtDate(dev.licenseDate))),
        row('Hạn GP', `${val(fmtDate(dev.licenseExpiry))}${lic < 9999 ? ` <span class="${tone(lic)}">(${S.daysLabel(lic)})</span>` : ''}`),
        row('Số GCN kiểm định', val(dev.inspectionNumber)), row('Ngày kiểm định', val(fmtDate(dev.inspectionDate))),
        row('Hạn kiểm định', `${val(fmtDate(dev.inspectionExpiry))}${ins < 9999 ? ` <span class="${tone(ins)}">(${S.daysLabel(ins)})</span>` : ''}`),
        group('Bảo trì'),
        row('Đơn vị bảo trì / HĐ', val(dev.maintenancePartner)),
        sched ? row('Chu kỳ bảo trì', val(sched.cycle)) : '',
        sched ? row('Lần gần nhất / kế tiếp', val(fmtDate(sched.lastDate) + ' → ' + fmtDate(sched.nextDate))) : '',
        sched && sched.serviceProvider ? row('Đơn vị thực hiện', val(sched.serviceProvider + (sched.contact ? ' (' + sched.contact + ')' : ''))) : '',
        dev.notes ? `<div class="p-2"><div class="text-slate-500 mb-1">Ghi chú</div><div class="text-slate-700 dark:text-slate-300">${val(dev.notes)}</div></div>` : ''
      ].join('');
      specTable.className = 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-700/60 overflow-hidden';
    }

    // 3. Nhật ký vận hành: toàn bộ lịch sử (mọi lần báo cáo trong ngày) + lịch sử bảo trì
    const logHead = Array.from(box.querySelectorAll('span')).find(s => /Nhật Ký Vận Hành & Sử Dụng Máy Hằng Ngày/.test(s.textContent || ''));
    const logSection = logHead && logHead.closest('.space-y-2.text-xs');
    if (logSection) {
      const last = logSection.lastElementChild;
      const holder = document.createElement('div');
      holder.id = 'dev-history';
      if (last && last !== logSection.firstElementChild) last.replaceWith(holder); else logSection.appendChild(holder);
      app.renderDeviceHistory(dev.id, app._devHistRange === undefined ? 0 : app._devHistRange); // mặc định: toàn bộ nhật ký
      logSection.insertAdjacentHTML('afterend', maintenanceHtml(app, dev));
    }
  }

  P.renderDeviceHistory = function (deviceId, days) {
    this._devHistRange = days;
    const el = document.getElementById('dev-history');
    if (!el) return;
    const V5 = window.VpiV5 || {};
    const since = days ? new Date(Date.now() - days * 86400000).toISOString().slice(0, 10) : '';
    const logs = (this.data.deviceLogs || []).filter(l => l.deviceId === deviceId && (!since || String(l.date) >= since))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const totalCa = logs.reduce((s, l) => s + (parseInt(l.patientCount, 10) || 0), 0);
    const totalH = logs.reduce((s, l) => s + (parseFloat(l.operatingHours) || 0), 0);
    const incidents = logs.reduce((s, l) => s + (l.incidentCount || (l.status === 'issue' ? 1 : 0)), 0);
    const chip = (d, label) => `<button onclick="radOpsApp.renderDeviceHistory('${esc(deviceId)}', ${d})" class="px-2 py-1 rounded-lg text-[10.5px] font-bold ${days === d ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}">${label}</button>`;
    const typeLabel = { shift: ['Ca trực', 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'], extra: ['Phát sinh', 'bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300'], incident: ['Sự cố', 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'] };
    const stLabel = (s) => s === 'issue' ? '<span class="text-red-600 font-bold">Sự cố</span>' : s === 'attention' ? '<span class="text-amber-600 font-bold">Lưu ý</span>' : '<span class="text-emerald-600 font-bold">Ổn định</span>';
    el.innerHTML = `
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex gap-1">${chip(7, '7 ngày')}${chip(30, '30 ngày')}${chip(0, 'Tất cả')}</div>
        <div class="text-[10.5px] text-slate-500">${logs.length} ngày • <strong>${totalCa}</strong> ca • ${Math.round(totalH * 10) / 10}h${incidents ? ` • <strong class="text-red-600">${incidents} sự cố</strong>` : ''}</div>
      </div>
      ${logs.length ? `<div class="space-y-1.5 mt-2 max-h-80 overflow-y-auto pr-1">${logs.map(l => {
        const es = V5.logEntriesOf ? V5.logEntriesOf(l) : [];
        return `
          <div class="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 space-y-1">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-slate-900 dark:text-white">${esc(fmtDate(l.date))}</span>
              <span class="text-[10.5px] text-slate-500"><strong class="text-blue-600">${l.patientCount || 0}</strong> ca • ${l.operatingHours || 0}h${l.heliumLevel != null && l.heliumLevel !== '' ? ` • Heli <strong class="text-cyan-600">${esc(l.heliumLevel)}%</strong>` : ''} • ${stLabel(l.status)}</span>
            </div>
            ${es.length ? es.map(e => {
              const t = typeLabel[e.type] || typeLabel.shift;
              const who = (e.reporters || []).map(x => x.name || x.raw).filter(Boolean).join(', ');
              const what = e.type === 'incident'
                ? `<span class="text-red-700 dark:text-red-300">${esc(e.incidentDesc || '')}</span>${e.actionTaken ? ' — Xử lý: ' + esc(e.actionTaken) : ''}${e.incidentResult ? ' (' + esc(e.incidentResult) + ')' : ''}`
                : `${esc(e.shiftName || '')} ${e.shiftStart ? esc(e.shiftStart) + '–' + esc(e.shiftEnd) : ''} • ${e.patientCount || 0} ca • ${e.operatingHours || 0}h${e.notes ? ' — ' + esc(e.notes) : ''}`;
              return `<div class="flex items-start gap-1.5 text-[10.5px]"><span class="font-mono text-slate-500 w-9 shrink-0">${esc(e.time || '')}</span><span class="px-1 rounded font-bold shrink-0 ${t[1]}">${t[0]}</span><span class="text-slate-700 dark:text-slate-300 min-w-0">${what}${who ? ` <span class="text-slate-400">• ${esc(who)}</span>` : ''}</span></div>`;
            }).join('') : `<div class="text-[10.5px] text-slate-500">${esc(l.technician || '')}${l.notes ? ' — ' + esc(l.notes) : ''}</div>`}
          </div>`;
      }).join('')}</div>` : '<div class="text-[11px] text-slate-400 italic p-2 mt-2 bg-slate-50 dark:bg-slate-900/60 rounded-xl">Chưa có nhật ký trong khoảng thời gian này.</div>'}`;
  };

  function maintenanceHtml(app, dev) {
    const list = (app.data.maintenanceLogs || []).filter(m => m.deviceId === dev.id || (m.deviceName && m.deviceName === dev.name))
      .sort((a, b) => String(b.dateReported || '').localeCompare(String(a.dateReported || '')));
    const stText = (s) => s === 'completed' ? ['Hoàn thành', 'text-emerald-600'] : s === 'in_progress' ? ['Đang xử lý', 'text-amber-600'] : s === 'pending' ? ['Chờ xử lý', 'text-red-600'] : [s || '', 'text-slate-500'];
    return `
      <div class="space-y-2 text-xs pt-1">
        <div class="font-bold flex items-center justify-between">
          <span class="flex items-center gap-1.5 text-orange-600 dark:text-orange-400"><i data-lucide="wrench" class="w-4 h-4"></i><span>Lịch sử bảo trì / sửa chữa (${list.length}):</span></span>
          <button onclick="radOpsApp.openNewWorkOrderModal('${esc(dev.name)}')" class="text-[10px] font-bold text-red-600 hover:underline">+ Báo hỏng</button>
        </div>
        ${list.length ? `<div class="space-y-1.5 max-h-60 overflow-y-auto pr-1">${list.map(m => {
          const st = stText(m.status);
          return `<div class="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 space-y-0.5">
            <div class="flex items-center justify-between gap-2"><span class="font-bold text-slate-900 dark:text-white">${esc(fmtDate(m.dateReported))} • ${esc(m.priority || '')}</span><span class="text-[10.5px] font-bold ${st[1]}">${esc(st[0])}</span></div>
            <div class="text-[10.5px] text-slate-700 dark:text-slate-300"><strong>Hiện tượng/nội dung:</strong> ${esc(m.symptom || '')}</div>
            ${m.solution ? `<div class="text-[10.5px] text-slate-600 dark:text-slate-400"><strong>Xử lý:</strong> ${esc(m.solution)}</div>` : ''}
            <div class="text-[10px] text-slate-400">${esc(m.ticketCode || '')}${m.technician ? ' • ' + esc(m.technician) : ''}${m.reportedBy ? ' • Báo: ' + esc(m.reportedBy) : ''}</div>
          </div>`;
        }).join('')}</div>` : '<div class="text-[11px] text-slate-400 italic p-2 bg-slate-50 dark:bg-slate-900/60 rounded-xl">Chưa có phiếu bảo trì / sửa chữa nào.</div>'}
      </div>`;
  }

  P.copyDeviceLink = function (deviceId) {
    const dev = (this.data.devices || []).find(d => d.id === deviceId);
    if (!dev) return;
    const url = deviceUrl(dev);
    const done = () => (window.VpiCloud ? window.VpiCloud.toast('Đã sao chép link hồ sơ máy') : alert('Đã sao chép: ' + url));
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => prompt('Sao chép link:', url));
    else prompt('Sao chép link:', url);
  };

  // ---------------------------------------------------------------------------
  // IN TEM QR (1 máy hoặc nhiều máy) — dùng chế độ in của App
  // ---------------------------------------------------------------------------
  P.printDeviceQRLabels = function (ids) {
    const all = this.data.devices || [];
    const list = ids && ids.length ? all.filter(d => ids.includes(d.id)) : all;
    if (!list.length) return;
    const hosp = (this.data.hospital && this.data.hospital.name) || 'Bệnh viện Vĩnh Phúc VPI';
    const labels = list.map(d => `
      <div class="qr-label" style="border:1.5px solid #0f172a;border-radius:10px;padding:8px;display:flex;gap:8px;align-items:center;break-inside:avoid;page-break-inside:avoid;background:#fff;color:#0f172a">
        <img src="${qrDataUrl(deviceUrl(d), 240)}" alt="QR" style="width:30mm;height:30mm;flex-shrink:0">
        <div style="min-width:0;font-family:Arial,sans-serif">
          <div style="font-size:8pt;font-weight:700;color:#1d4ed8;text-transform:uppercase">Khoa CĐHA • ${esc(hosp)}</div>
          <div style="font-size:10pt;font-weight:800;line-height:1.2;margin-top:2px">${esc(d.name)}</div>
          <div style="font-size:8.5pt;margin-top:3px">Mã: <b style="font-family:monospace">${esc(d.code || d.id)}</b> • SN: <span style="font-family:monospace">${esc(d.serialNumber || '—')}</span></div>
          <div style="font-size:8.5pt">${esc(d.room || '')}</div>
          <div style="font-size:7.5pt;color:#475569;margin-top:3px">Quét để xem hồ sơ, nhật ký vận hành, báo hỏng</div>
        </div>
      </div>`).join('');
    this.showModal(`
      <div class="p-5 space-y-3 text-xs">
        <div class="flex items-center justify-between no-print">
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">In tem QR thiết bị (${list.length})</h3>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <p class="text-[11px] text-slate-500 no-print">Tem mới chứa đường link — quét bằng camera điện thoại là mở hồ sơ máy. Nên in trên giấy decal, dán thay tem cũ.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(85mm,1fr));gap:6mm">${labels}</div>
        <div class="flex justify-end gap-2 no-print">
          <button onclick="radOpsApp.closeModal()" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold">Đóng</button>
          <button onclick="window.print()" class="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold flex items-center gap-1"><i data-lucide="printer" class="w-4 h-4"></i>In</button>
        </div>
      </div>`, 'max-w-3xl');
  };

  // ---------------------------------------------------------------------------
  // QUÉT MÃ QR BẰNG CAMERA TRONG APP
  // ---------------------------------------------------------------------------
  function loadJsQR() {
    return new Promise((res) => {
      if (window.jsQR) return res(true);
      const s = document.createElement('script');
      s.src = JSQR_URL; s.async = true;
      s.onload = () => res(!!window.jsQR); s.onerror = () => res(false);
      document.head.appendChild(s);
    });
  }

  P.stopQRScanner = function () {
    const st = this._qrScan;
    this._qrScan = null;
    if (st) {
      st.stop = true;
      if (st.stream) st.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
    }
  };
  const origClose = P.closeModal;
  P.closeModal = function () { this.stopQRScanner(); return origClose.apply(this, arguments); };

  P.openQRScannerModal = async function () {
    const devices = this.data.devices || [];
    this.showModal(`
      <div class="p-4 sm:p-5 space-y-3 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">Quét mã QR thiết bị</h3>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <div class="relative w-full max-w-[320px] aspect-square mx-auto bg-slate-900 rounded-2xl overflow-hidden">
          <video id="qr-video" playsinline muted class="w-full h-full object-cover"></video>
          <div class="absolute inset-[14%] border-2 border-white/80 rounded-2xl pointer-events-none"></div>
          <div id="qr-status" class="absolute inset-x-0 bottom-0 p-2 text-center text-[11px] font-semibold text-white bg-black/50">Đang bật camera…</div>
        </div>
        <div class="text-[10.5px] text-slate-500 text-center">Đọc được cả tem mới (đường link) và tem cũ đã dán trên máy. Có thể dùng luôn camera của điện thoại để quét tem mới.</div>
        <div>
          <label class="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Hoặc chọn thiết bị</label>
          <select onchange="if(this.value){radOpsApp.closeModal(); radOpsApp.openDeviceDetailModal(this.value)}" class="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2">
            <option value="">— Chọn máy —</option>
            ${devices.map(d => `<option value="${esc(d.id)}">${esc(d.name)} (${esc(d.code || d.id)})</option>`).join('')}
          </select>
        </div>
        <button onclick="radOpsApp.closeModal(); radOpsApp.printDeviceQRLabels()" class="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center justify-center gap-1"><i data-lucide="printer" class="w-4 h-4"></i>In tem QR cho tất cả ${devices.length} thiết bị</button>
      </div>`, 'max-w-md');

    this.stopQRScanner();
    const st = { stop: false, stream: null };
    this._qrScan = st;
    const status = (t) => { const e = document.getElementById('qr-status'); if (e) e.textContent = t; };
    const video = document.getElementById('qr-video');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return status('Trình duyệt không hỗ trợ camera — hãy chọn thiết bị bên dưới.');
    try {
      st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    } catch (e) {
      return status(/NotAllowed|Permission/i.test(String(e && e.name)) ? 'Chưa cho phép dùng camera. Bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép.' : 'Không mở được camera.');
    }
    if (st.stop) { st.stream.getTracks().forEach(t => t.stop()); return; }
    video.srcObject = st.stream;
    try { await video.play(); } catch (e) {}

    let detector = null;
    if ('BarcodeDetector' in window) {
      try { const f = await window.BarcodeDetector.getSupportedFormats(); if (f.includes('qr_code')) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) {}
    }
    if (!detector && !(await loadJsQR())) return status('Không tải được bộ đọc QR — hãy chọn thiết bị bên dưới.');
    status('Đưa tem QR vào khung');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const tick = async () => {
      if (st.stop || this._qrScan !== st) return;
      let text = null;
      try {
        if (video.readyState >= 2) {
          if (detector) {
            const codes = await detector.detect(video);
            if (codes && codes[0]) text = codes[0].rawValue;
          } else {
            const w = video.videoWidth, h = video.videoHeight, sc = Math.min(1, 640 / Math.max(w, h));
            canvas.width = Math.round(w * sc); canvas.height = Math.round(h * sc);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
            if (code) text = code.data;
          }
        }
      } catch (e) {}
      if (text) {
        const dev = deviceFromScan(this, text);
        if (dev) {
          try { if (navigator.vibrate) navigator.vibrate(80); } catch (e) {}
          this.closeModal();
          this.openDeviceDetailModal(dev.id);
          return;
        }
        status('Mã không thuộc thiết bị nào: ' + String(text).slice(0, 40));
      }
      setTimeout(tick, 180);
    };
    tick();
  };

  // ---------------------------------------------------------------------------
  // v5.9: QUÉT TEM KHI CHƯA ĐĂNG NHẬP → TRANG THÔNG SỐ MÁY CÔNG KHAI
  // (chỉ các trường máy chủ cho phép — xem supabase/06-qr-cong-khai.sql)
  // ---------------------------------------------------------------------------
  const pendingDevice = () => { try { return sessionStorage.getItem('vpi_open_device'); } catch (e) { return null; } };
  const origLogin = P.renderCloudLogin;
  if (origLogin) {
    P.renderCloudLogin = function () {
      const id = pendingDevice();
      if (!id || (this.cloud && this.cloud.publicLogin)) return origLogin.apply(this, arguments);
      setTimeout(() => this.loadPublicDevice(id), 0);
      return `<div id="public-device" class="h-full overflow-y-auto bg-slate-50 dark:bg-slate-900"><div class="p-8 text-center text-xs text-slate-400">Đang tải thông số thiết bị…</div></div>`;
    };
  }
  P.showLoginFromPublic = function () { if (this.cloud) this.cloud.publicLogin = true; startDeepTimer(); this.render(); };
  P.leavePublicDevice = function () {
    try { sessionStorage.removeItem('vpi_open_device'); } catch (e) {}
    if (this.cloud) this.cloud.publicLogin = false;
    this.render();
  };

  P.loadPublicDevice = async function (id) {
    const el = document.getElementById('public-device');
    if (!el) return;
    const C = window.VpiCloud;
    let d = null, err = '';
    try {
      const r = await C.sb.rpc('cdha_public_device', { p_id: id });
      if (r.error) err = /function|schema cache|not find/i.test(r.error.message || '') ? 'setup' : (r.error.message || 'error');
      else d = r.data;
    } catch (e) { err = 'network'; }
    const box = document.getElementById('public-device');
    if (!box) return;
    if (!d) {
      box.innerHTML = `<div class="max-w-md mx-auto p-6 space-y-3 text-center text-xs">
        <div class="text-sm font-extrabold text-slate-900 dark:text-white">${err === 'setup' ? 'Chưa bật xem công khai' : err === 'network' ? 'Không kết nối được máy chủ' : 'Không tìm thấy thiết bị'}</div>
        <div class="text-slate-500">${err === 'setup' ? 'Quản trị cần chạy file 06-qr-cong-khai.sql trong Supabase.' : err === 'network' ? 'Kiểm tra mạng rồi thử lại.' : 'Mã "' + esc(id) + '" không có trong danh mục thiết bị.'}</div>
        <button onclick="radOpsApp.showLoginFromPublic()" class="w-full py-2.5 rounded-xl bg-blue-600 text-white font-bold">Đăng nhập App</button></div>`;
      return;
    }
    const fmt = (v) => v ? S.formatDateVN(String(v)) : '—';
    const left = (v) => { const n = v ? S.daysUntil(String(v)) : null; return n === null ? '' : ` <span class="${n < 0 ? 'text-red-600' : n <= 30 ? 'text-amber-600' : 'text-emerald-600'} font-semibold">(${S.daysLabel(n)})</span>`; };
    const row = (k, v) => `<div class="px-3 py-2 grid grid-cols-[40%_60%] gap-2 text-xs"><span class="text-slate-500">${k}</span><span class="font-semibold text-slate-800 dark:text-slate-100 text-right break-words">${v}</span></div>`;
    const sec = (title, rows) => `<div class="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden"><div class="px-3 py-2 bg-slate-50 dark:bg-slate-900/60 text-[10.5px] font-extrabold uppercase tracking-wide text-slate-500">${title}</div><div class="divide-y divide-slate-100 dark:divide-slate-700/60">${rows}</div></div>`;
    const comps = d.components && typeof d.components === 'object' ? Object.values(d.components).filter(c => c && typeof c === 'object') : [];
    const probes = Array.isArray(d.probes) ? d.probes : [];
    const statusOk = d.status === 'active';
    box.innerHTML = `
      <div class="max-w-xl mx-auto p-3 sm:p-4 space-y-3 pb-10">
        <div class="rounded-2xl p-4 bg-gradient-to-br from-blue-700 to-indigo-800 text-white space-y-1.5">
          <div class="text-[10.5px] font-bold uppercase tracking-wide text-blue-100">${esc(d.hospital || 'Bệnh viện')} • Khoa Chẩn đoán hình ảnh</div>
          <div class="text-base font-extrabold leading-snug">${esc(d.name || '')}</div>
          <div class="text-[11.5px] text-blue-100">${esc(d.model || '')}${d.manufacturer ? ' • ' + esc(d.manufacturer) : ''}</div>
          <div class="flex flex-wrap gap-1.5 pt-1">
            <span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/15">Mã: ${esc(d.code || d.id)}</span>
            <span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/15">${esc(d.room || '')}</span>
            <span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold ${statusOk ? 'bg-emerald-400/30' : 'bg-amber-400/40'}">${statusOk ? '● Đang hoạt động' : '● ' + esc(d.statusText || d.status || '')}</span>
          </div>
        </div>
        ${sec('Định danh thiết bị', [
          row('Nhóm / loại', esc([d.category, d.subCategory].filter(Boolean).join(' • ') || '—')),
          row('Hãng / nước', esc([d.manufacturer, d.country].filter(Boolean).join(' – ') || '—')),
          row('Số serial', `<span class="font-mono">${esc(d.serialNumber || '—')}</span>`),
          row('Năm sản xuất / sử dụng', esc((d.yearManufacture || '—') + ' / ' + (d.yearUsage || '—'))),
          row('Vị trí', esc([d.room, d.roomLocation].filter(Boolean).join(' – ') || '—'))
        ].join(''))}
        ${sec('Thông số kỹ thuật', [
          d.kvMa ? row('Phát tia (kV / mA)', `<span class="font-mono">${esc(d.kvMa)}</span>`) : '',
          d.tubeSeconds ? row('Bóng phát tia / bộ phận chính', esc(d.tubeSeconds)) : '',
          `<div class="px-3 py-2 text-xs"><div class="text-slate-500 mb-1">Cấu hình chi tiết</div><div class="text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">${esc(d.specifications || '—')}</div></div>`,
          ...comps.map(c => row(esc(c.name || 'Linh kiện'), esc([c.model, c.manufacturer].filter(Boolean).join(' – ')) + (c.serial ? ` <span class="font-mono text-slate-500">SN ${esc(c.serial)}</span>` : ''))),
          ...probes.map((p, i) => row('Đầu dò ' + (i + 1), esc(p.name || '') + (p.model ? ' – ' + esc(p.model) : '') + (p.serial ? ` <span class="font-mono text-slate-500">SN ${esc(p.serial)}</span>` : '')))
        ].join(''))}
        ${sec('Pháp lý & kiểm định', [
          d.licenseNumber ? row('Giấy phép bức xạ', esc(d.licenseNumber) + (d.licenseAuthority ? `<div class="text-[10.5px] font-normal text-slate-500">${esc(d.licenseAuthority)}</div>` : '')) : '',
          d.licenseExpiry ? row('Hạn giấy phép', fmt(d.licenseExpiry) + left(d.licenseExpiry)) : '',
          row('GCN kiểm định', esc(d.inspectionNumber || '—')),
          row('Ngày kiểm định / hạn', fmt(d.inspectionDate) + ' → ' + fmt(d.inspectionExpiry) + left(d.inspectionExpiry))
        ].join(''))}
        ${sec('Bảo trì & vận hành', [
          row('Đơn vị bảo trì', esc(d.maintenancePartner || '—')),
          d.maintenance ? row('Chu kỳ bảo trì', esc(d.maintenance.cycle || '—')) : '',
          d.maintenance ? row('Lần gần nhất / kế tiếp', fmt(d.maintenance.lastDate) + ' → ' + fmt(d.maintenance.nextDate) + left(d.maintenance.nextDate)) : '',
          row('Ghi nhật ký gần nhất', d.lastLog ? fmt(d.lastLog.date) + (d.lastLog.status === 'issue' ? ' <span class="text-red-600">• có sự cố</span>' : d.lastLog.status === 'attention' ? ' <span class="text-amber-600">• cần lưu ý</span>' : ' <span class="text-emerald-600">• ổn định</span>') : '—')
        ].join(''))}
        <div class="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3 space-y-2 text-xs">
          <div class="text-slate-700 dark:text-slate-200">Nhân viên khoa: đăng nhập để xem <strong>nhật ký vận hành</strong>, <strong>lịch sử bảo trì</strong>, ghi nhật ký và <strong>báo hỏng</strong> máy này.</div>
          <button onclick="radOpsApp.showLoginFromPublic()" class="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold">Đăng nhập</button>
        </div>
        <div class="text-center text-[10px] text-slate-400">Thông tin công khai phục vụ tra cứu thiết bị • CĐHA VPI</div>
      </div>`;
  };

  window.VpiQR = { deviceUrl, deviceFromScan: (t) => deviceFromScan(window.radOpsApp, t), drawQR };
})();
