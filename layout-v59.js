// =============================================================================
// CĐHA VPI v5.9 — CĂN CHỈNH BỐ CỤC (layout-v59.js)
//  - Hồ sơ chứng nhận ATBX: bảng 8 cột (phải kéo ngang) → thẻ gọn, cân đối
//  - Số liệu tính từ dữ liệu thật (bỏ chữ viết cứng "Hạn cuối 2026", "8 cán bộ", "Google Sheet")
// Nạp SAU qr-v58.js, TRƯỚC update-v55.js
// =============================================================================
(function () {
  'use strict';
  if (typeof RadOpsApp === 'undefined' || !window.VpiSec) return;
  const P = RadOpsApp.prototype;
  const S = window.VpiSec;
  const esc = S.esc;

  const initials = (name) => {
    const parts = String(name || '').replace(/^((BS|KTV|ĐD|DD|CN|ThS|TS|CKI|CKII)\.?\s*)+/gi, '').trim().split(/\s+/);
    return ((parts[parts.length - 1] || 'NV')[0] || 'N').toUpperCase();
  };

  P.renderRadiationTrainingSubTab = function () {
    const role = this.getCurrentUserRole();
    const canManage = !!(role && (role.canManageLegal || role.canManagePermissions || (this.getCurrentUser() || {}).roleKey === 'admin'));
    const certs = this.data.radiationCertificates || [];
    const isWarn = (c) => c.status === 'warning' || !c.issueDate || (c.statusText && /Cần|hết hạn/i.test(c.statusText));
    const total = certs.length;
    const valid = certs.filter(c => c.status === 'active').length;
    const dueSoon = certs.filter(c => c.status === 'due_soon').length;
    const needs = certs.filter(isWarn).length;
    const pct = total ? Math.round(valid / total * 100) : 100;

    const filter = this.currentRadiationCertFilter || 'all';
    let list = filter === 'active' ? certs.filter(c => c.status === 'active')
      : filter === 'due_soon' ? certs.filter(c => c.status === 'due_soon')
      : filter === 'warning' ? certs.filter(isWarn) : certs.slice();
    const q = (this.radiationCertSearchQuery || '').trim().toLowerCase();
    if (q) list = list.filter(c => [c.staffName, c.certNumber, c.role, c.trainingInstitution, c.notes, c.staffCode].some(v => v && String(v).toLowerCase().includes(q)));
    // Cần xử lý lên trước, rồi theo hạn gần nhất
    const rank = (c) => isWarn(c) ? 0 : c.status === 'due_soon' ? 1 : 2;
    list.sort((a, b) => rank(a) - rank(b) || (a.daysLeft ?? 99999) - (b.daysLeft ?? 99999));

    const tile = (n, label, cls) => `
      <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2.5 text-center">
        <div class="text-xl font-black leading-none ${cls}">${n}</div>
        <div class="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">${label}</div>
      </div>`;
    const chip = (k, label, n, on) => `<button onclick="radOpsApp.setRadiationCertFilter('${k}')" class="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold transition ${filter === k ? on : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}">${label} <span class="opacity-75">${n}</span></button>`;
    const fmt = (v) => v ? S.formatDateVN(String(v)) : '—';

    const card = (c) => {
      const warn = isWarn(c), due = c.status === 'due_soon';
      const tone = warn ? ['border-rose-200 dark:border-rose-900', 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300']
        : due ? ['border-amber-200 dark:border-amber-900', 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300']
        : ['border-slate-200 dark:border-slate-700', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'];
      const label = c.statusText || (warn ? 'Cần đào tạo' : due ? 'Sắp đến hạn' : 'Còn hạn');
      const days = typeof c.daysLeft === 'number' ? S.daysLabel(c.daysLeft) : '';
      const hasCert = c.certNumber && !/lập danh sách/i.test(c.certNumber);
      return `
        <div class="rounded-2xl border ${tone[0]} bg-white dark:bg-slate-800 p-3 space-y-2">
          <div class="flex items-start gap-2.5">
            <div class="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-extrabold flex items-center justify-center text-sm shrink-0">${esc(initials(c.staffName))}</div>
            <div class="min-w-0 flex-1">
              <button onclick="radOpsApp.openViewRadiationCertModal('${esc(c.id)}')" class="block text-left text-xs font-extrabold text-slate-900 dark:text-white hover:text-blue-600 truncate max-w-full">${esc(c.staffName || '')}</button>
              <div class="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">${esc(c.role || 'Nhân viên bức xạ')}${c.staffCode ? ' • ' + esc(c.staffCode) : ''}</div>
            </div>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${tone[1]}">${esc(label)}</span>
          </div>
          <div class="text-[11px]">
            ${hasCert
              ? `<span class="font-mono font-bold text-blue-700 dark:text-blue-300">${esc(c.certNumber)}</span>${c.trainingInstitution ? `<span class="text-slate-400"> • ${esc(c.trainingInstitution)}</span>` : ''}`
              : `<span class="italic text-rose-600 dark:text-rose-400">${esc(c.certNumber || 'Chưa có chứng nhận — cần cử đi học')}</span>`}
          </div>
          <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-700">
            <div class="grid grid-cols-2 gap-3 text-[10.5px] min-w-0">
              <div><div class="text-slate-400">Ngày cấp</div><div class="font-mono font-bold text-slate-700 dark:text-slate-200">${fmt(c.issueDate)}</div></div>
              <div><div class="text-slate-400">Hết hạn / đào tạo lại</div><div class="font-mono font-bold text-slate-900 dark:text-white">${esc(c.nextTrainingDate || fmt(c.expiryDate))}${days ? ` <span class="font-sans font-semibold ${warn ? 'text-rose-600' : due ? 'text-amber-600' : 'text-emerald-600'}">(${esc(days)})</span>` : ''}</div></div>
            </div>
            <div class="flex items-center shrink-0">
              <button onclick="radOpsApp.openViewRadiationCertModal('${esc(c.id)}')" title="Xem chi tiết" class="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-lg"><i data-lucide="eye" class="w-4 h-4"></i></button>
              ${canManage ? `
                <button onclick="radOpsApp.openEditRadiationCertModal('${esc(c.id)}')" title="Sửa" class="p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/60 rounded-lg"><i data-lucide="edit-3" class="w-4 h-4"></i></button>
                <button onclick="radOpsApp.deleteRadiationCert('${esc(c.id)}')" title="Xóa" class="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : ''}
            </div>
          </div>
        </div>`;
    };

    return `
      <div class="space-y-3 animate-fadeIn">
        <div class="grid grid-cols-4 gap-2">
          ${tile(total, 'Nhân sự bức xạ', 'text-slate-900 dark:text-white')}
          ${tile(valid, 'Còn hạn (' + pct + '%)', 'text-emerald-600')}
          ${tile(dueSoon, 'Sắp đến hạn', 'text-amber-600')}
          ${tile(needs, 'Cần đào tạo', 'text-rose-600')}
        </div>

        <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2.5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-sm font-extrabold text-slate-900 dark:text-white">Hồ sơ chứng nhận ATBX</div>
              <div class="text-[10.5px] text-slate-500 dark:text-slate-400">Chứng nhận đào tạo an toàn bức xạ • hiệu lực 03 năm (TT 02/2022/TT-BKHCN)</div>
            </div>
            ${canManage ? `<button onclick="radOpsApp.openAddRadiationCertModal()" class="shrink-0 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1"><i data-lucide="plus" class="w-3.5 h-3.5"></i>Thêm</button>` : ''}
          </div>
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            ${chip('all', 'Tất cả', total, 'bg-slate-900 text-white dark:bg-white dark:text-slate-900')}
            ${chip('active', 'Còn hạn', valid, 'bg-emerald-600 text-white')}
            ${chip('due_soon', 'Sắp đến hạn', dueSoon, 'bg-amber-500 text-white')}
            ${chip('warning', 'Cần đào tạo', needs, 'bg-rose-600 text-white')}
          </div>
          <div class="relative">
            <input type="text" id="atbx-search" value="${esc(this.radiationCertSearchQuery || '')}" oninput="radOpsApp.searchRadiationCert(this.value)" placeholder="Tìm họ tên, số chứng nhận, chức danh…" class="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white">
            <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5"></i>
          </div>
        </div>

        ${list.length ? `<div class="grid grid-cols-1 md:grid-cols-2 gap-2">${list.map(card).join('')}</div>`
          : '<div class="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-400">Không có chứng nhận phù hợp bộ lọc.</div>'}

        <p class="text-[10.5px] text-slate-400 leading-relaxed">Căn cứ Điều 5 Thông tư 02/2022/TT-BKHCN: giấy chứng nhận đào tạo ATBX có giá trị 03 năm; nhân viên bức xạ phải bồi dưỡng lại trước khi hết hạn.</p>
      </div>`;
  };

  // ---------------------------------------------------------------------------
  // LIỀU KẾ CÁ NHÂN (TLD): bảng 10 cột → thẻ gọn; đánh giá theo số liệu thật
  // Giới hạn liều nghề nghiệp: 20 mSv/năm (TT 19/2012/TT-BKHCN). Ngưỡng theo dõi nội bộ: 6 mSv/năm.
  // Chưa có số liệu → hiển thị "—" (không tự gán liều giả như bản cũ)
  // ---------------------------------------------------------------------------
  const DOSE_LIMIT = 20, DOSE_WATCH = 6, QUARTER_WATCH = DOSE_LIMIT / 4;
  const num = (v) => (v === undefined || v === null || v === '' || isNaN(parseFloat(v))) ? null : parseFloat(v);
  function doseOf(s) {
    const d = s.tldDose2026 || {};
    const q = [num(d.q1), num(d.q2), num(d.q3), num(d.q4)];
    const has = q.some(x => x !== null);
    const total = has ? Math.round(q.reduce((a, x) => a + (x || 0), 0) * 100) / 100 : null;
    return { q, total };
  }
  function doseLevel(total) {
    if (total === null) return ['Chưa có số liệu', 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300', 'border-slate-200 dark:border-slate-700', 'bg-slate-300'];
    if (total > DOSE_LIMIT) return ['Vượt giới hạn năm', 'bg-red-600 text-white', 'border-red-300 dark:border-red-800', 'bg-red-600'];
    if (total >= DOSE_WATCH) return ['Cần theo dõi', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300', 'border-amber-200 dark:border-amber-900', 'bg-amber-500'];
    return ['An toàn', 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300', 'border-slate-200 dark:border-slate-700', 'bg-emerald-500'];
  }

  P.renderRadiationDosimetrySubTab = function () {
    const role = this.getCurrentUserRole();
    const canManage = !!(role && (role.canManageLegal || role.canManagePermissions));
    const reports = (this.data.dosimetryReports || []).slice().sort((a, b) => String(b.issueDate || '').localeCompare(String(a.issueDate || '')));
    const staff = this.data.staff || [];
    const monitored = staff.filter(s => s.isTldMonitored !== false);
    const showAll = this.tldRosterFilter === 'all';
    const shown = showAll ? staff : monitored;
    const withData = monitored.map(s => doseOf(s).total).filter(t => t !== null);
    const avg = withData.length ? (withData.reduce((a, b) => a + b, 0) / withData.length) : null;
    const max = withData.length ? Math.max(...withData) : null;
    const over = withData.filter(t => t > DOSE_LIMIT).length;
    const watch = withData.filter(t => t >= DOSE_WATCH && t <= DOSE_LIMIT).length;
    const f2 = (v) => v === null ? '—' : v.toFixed(2);

    const tile = (v, label, cls) => `
      <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2.5 text-center">
        <div class="text-lg font-black leading-none ${cls}">${v}</div>
        <div class="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-tight">${label}</div>
      </div>`;

    const card = (s) => {
      const isMon = s.isTldMonitored !== false;
      const { q, total } = doseOf(s);
      const lv = isMon ? doseLevel(total) : ['Miễn trừ', 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400', 'border-slate-200 dark:border-slate-700', 'bg-slate-300'];
      const pct = total === null ? 0 : Math.min(100, total / DOSE_LIMIT * 100);
      const cell = (label, v, strong) => `<div class="text-center rounded-lg ${strong ? 'bg-blue-50 dark:bg-blue-950/40' : 'bg-slate-50 dark:bg-slate-900/60'} py-1">
          <div class="text-[9.5px] text-slate-400">${label}</div>
          <div class="font-mono text-[11px] font-bold ${v !== null && !strong && v > QUARTER_WATCH ? 'text-red-600' : strong ? 'text-blue-700 dark:text-blue-300' : 'text-slate-800 dark:text-slate-200'}">${v === null ? '—' : v.toFixed(2)}</div></div>`;
      return `
        <div class="rounded-2xl border ${lv[2]} bg-white dark:bg-slate-800 p-3 space-y-2 ${isMon ? '' : 'opacity-75'}">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-xs font-extrabold text-slate-900 dark:text-white truncate">${esc(s.name)}</div>
              <div class="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">${esc(s.role || '')} • <span class="font-mono">${esc(s.code || '')}</span></div>
            </div>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${lv[1]}">${lv[0]}</span>
          </div>
          ${isMon ? `
            <div class="flex items-center gap-1.5 text-[10.5px]">
              <span class="font-mono font-bold text-blue-700 dark:text-blue-300">${esc(s.tldCode || 'Chưa cấp mã TLD')}</span>
              ${s.tldBadgeCode ? `<span class="font-mono text-slate-500">• ${esc(s.tldBadgeCode)}</span>` : ''}
            </div>
            <div class="grid grid-cols-5 gap-1">${cell('Q1', q[0])}${cell('Q2', q[1])}${cell('Q3', q[2])}${cell('Q4', q[3])}${cell('Tổng', total, true)}</div>
            <div class="flex items-center gap-2">
              <div class="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden"><div class="h-full rounded-full ${lv[3]}" style="width:${pct}%"></div></div>
              <span class="text-[10px] text-slate-500 whitespace-nowrap">${total === null ? 'chưa đo' : Math.round(pct) + '% giới hạn'}</span>
            </div>` : `<div class="text-[10.5px] text-slate-400 italic">Không thuộc diện đeo liều kế</div>`}
          ${canManage ? `
            <div class="flex justify-end gap-1 pt-1 border-t border-slate-100 dark:border-slate-700">
              ${isMon ? `<button onclick="radOpsApp.openUpdateQuarterlyDoseModal('${esc(s.id)}')" class="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[10.5px] font-bold flex items-center gap-1"><i data-lucide="edit" class="w-3.5 h-3.5"></i>Nhập liều</button>` : ''}
              <button onclick="radOpsApp.toggleStaffTldMonitoring('${esc(s.id)}')" class="px-2 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 ${isMon ? 'text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40' : 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300'}"><i data-lucide="${isMon ? 'user-minus' : 'user-plus'}" class="w-3.5 h-3.5"></i>${isMon ? 'Ngưng theo dõi' : 'Bật theo dõi'}</button>
            </div>` : ''}
        </div>`;
    };

    const repCard = (r) => {
      const exceed = num(r.exceededLimitCount);
      return `
        <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-1.5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0"><span class="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">${esc(r.quarter || '')}</span>
              <div class="text-xs font-bold text-slate-900 dark:text-white mt-1 truncate">${esc(r.reportNumber || 'Phiếu đo liều')}</div></div>
            <span class="text-[10px] font-mono text-slate-400 shrink-0">${r.issueDate ? esc(S.formatDateVN(r.issueDate)) : ''}</span>
          </div>
          <div class="text-[10.5px] text-slate-600 dark:text-slate-300 grid grid-cols-2 gap-x-2">
            <span>Số người đo: <strong>${r.totalMonitored != null ? esc(r.totalMonitored) : '—'}</strong></span>
            <span>Liều cao nhất: <strong class="text-blue-600">${esc(r.maxDoseRecorded || '—')}</strong></span>
            <span class="col-span-2 truncate">Đơn vị đo: ${esc(r.measuringLab || '—')}</span>
          </div>
          <div class="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-700">
            <span class="text-[10.5px] font-semibold ${exceed ? 'text-red-600' : exceed === 0 ? 'text-emerald-600' : 'text-slate-400'}">${exceed ? exceed + ' người vượt ngưỡng' : exceed === 0 ? 'Không ai vượt ngưỡng' : 'Chưa ghi số vượt ngưỡng'}</span>
            <button onclick="radOpsApp.openDosimetryReportView('${esc(r.id)}')" class="text-[10.5px] font-bold text-blue-600 hover:underline flex items-center gap-1"><i data-lucide="eye" class="w-3.5 h-3.5"></i>Xem</button>
          </div>
        </div>`;
    };

    return `
      <div class="space-y-3 animate-fadeIn">
        <div class="grid grid-cols-4 gap-2">
          ${tile(monitored.length, 'Người đeo TLD', 'text-slate-900 dark:text-white')}
          ${tile(f2(avg), 'Liều TB năm (mSv)', 'text-emerald-600')}
          ${tile(f2(max), 'Cao nhất (mSv)', max !== null && max > DOSE_LIMIT ? 'text-red-600' : max !== null && max >= DOSE_WATCH ? 'text-amber-600' : 'text-purple-600')}
          ${tile(over ? over : watch ? watch : '0', over ? 'Vượt giới hạn' : 'Cần theo dõi', over ? 'text-red-600' : watch ? 'text-amber-600' : 'text-slate-900 dark:text-white')}
        </div>

        <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2.5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-sm font-extrabold text-slate-900 dark:text-white">Phiếu kết quả đo liều (${reports.length})</div>
              <div class="text-[10.5px] text-slate-500 dark:text-slate-400">Lưu phiếu trả kết quả của đơn vị đo để phục vụ thanh tra ATBX</div>
            </div>
            <button onclick="radOpsApp.openUploadDosimetryModal()" class="shrink-0 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1"><i data-lucide="upload" class="w-3.5 h-3.5"></i>Nạp phiếu</button>
          </div>
          ${reports.length ? `<div class="grid grid-cols-1 md:grid-cols-2 gap-2">${reports.map(repCard).join('')}</div>` : '<div class="text-[11px] text-slate-400 italic text-center py-3">Chưa nạp phiếu kết quả nào.</div>'}
        </div>

        <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2.5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-sm font-extrabold text-slate-900 dark:text-white">Liều kế cá nhân năm 2026</div>
              <div class="text-[10.5px] text-slate-500 dark:text-slate-400">Liều từng quý & tổng năm (mSv) • giới hạn ${DOSE_LIMIT} mSv/năm (TT 19/2012/TT-BKHCN)</div>
            </div>
            ${canManage ? `<button onclick="radOpsApp.openManageTldListModal()" class="shrink-0 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1"><i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i>Danh sách</button>` : ''}
          </div>
          <div class="inline-flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-xl text-[11px] font-bold">
            <button onclick="radOpsApp.setTldRosterFilter('monitored')" class="px-2.5 py-1 rounded-lg ${!showAll ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs' : 'text-slate-500'}">Đeo TLD (${monitored.length})</button>
            <button onclick="radOpsApp.setTldRosterFilter('all')" class="px-2.5 py-1 rounded-lg ${showAll ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs' : 'text-slate-500'}">Tất cả (${staff.length})</button>
          </div>
        </div>

        ${shown.length ? `<div class="grid grid-cols-1 md:grid-cols-2 gap-2">${shown
          .slice().sort((a, b) => ((doseOf(b).total ?? -1) - (doseOf(a).total ?? -1)))
          .map(card).join('')}</div>` : '<div class="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-400">Chưa có nhân sự trong danh sách.</div>'}

        <p class="text-[10.5px] text-slate-400 leading-relaxed">Đánh giá: dưới ${DOSE_WATCH} mSv/năm — an toàn; từ ${DOSE_WATCH} đến ${DOSE_LIMIT} mSv — cần theo dõi, tìm nguyên nhân; trên ${DOSE_LIMIT} mSv — vượt giới hạn, báo cáo theo quy định. Liều một quý trên ${QUARTER_WATCH} mSv được tô đỏ.</p>
      </div>`;
  };

  P.openDosimetryReportView = function (id) {
    const r = (this.data.dosimetryReports || []).find(x => x.id === id);
    if (!r) return;
    const row = (k, v) => `<div class="px-3 py-2 grid grid-cols-[40%_60%] gap-2 text-xs"><span class="text-slate-500">${k}</span><span class="font-semibold text-slate-800 dark:text-slate-100 text-right break-words">${v}</span></div>`;
    this.showModal(`
      <div class="p-5 space-y-3 text-xs">
        <div class="flex items-start justify-between gap-2">
          <div><div class="text-[10px] font-bold uppercase tracking-wide text-emerald-600">${esc(r.quarter || '')}</div>
            <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">Phiếu đo liều ${esc(r.reportNumber || '')}</h3></div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <div class="rounded-2xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700/60 overflow-hidden">
          ${row('Ngày trả kết quả', esc(r.issueDate ? S.formatDateVN(r.issueDate) : '—'))}
          ${row('Đơn vị đo', esc(r.measuringLab || '—'))}
          ${row('Số người đo', esc(r.totalMonitored != null ? r.totalMonitored : '—'))}
          ${row('Liều cao nhất', esc(r.maxDoseRecorded || '—'))}
          ${row('Số người vượt ngưỡng', esc(r.exceededLimitCount != null ? r.exceededLimitCount : '—'))}
          ${row('Tệp đính kèm', esc(r.scanFileName || '—'))}
        </div>
        ${r.conclusion ? `<div class="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-2.5"><div class="text-slate-500 mb-1">Kết luận</div><div class="text-slate-800 dark:text-slate-100 whitespace-pre-line">${esc(r.conclusion)}</div></div>` : ''}
        <button onclick="radOpsApp.closeModal()" class="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold">Đóng</button>
      </div>`, 'max-w-md');
  };

  // Chưa đăng nhập (màn đăng nhập / trang QR công khai): ẩn các nút Xuất Excel, In báo cáo, đổi bố cục
  const origRender = P.render;
  P.render = function () {
    const r = origRender.apply(this, arguments);
    const guest = !!(this.cloud && !this.cloud.account);
    document.body.classList.toggle('vpi-guest', guest);
    return r;
  };

  // Giữ con trỏ trong ô tìm kiếm sau khi danh sách vẽ lại
  const origSearch = P.searchRadiationCert;
  if (origSearch) {
    P.searchRadiationCert = function (v) {
      const r = origSearch.apply(this, arguments);
      const el = document.getElementById('atbx-search');
      if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {} }
      return r;
    };
  }
})();
