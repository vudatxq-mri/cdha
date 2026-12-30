// =============================================================================
// CĐHA VPI v5.2 — TÍNH NĂNG BỔ SUNG (features-v52.js)
// Nạp SAU cloud-v5.js.
//  1. Nhật ký vận hành: khung giờ trực, nhiều lần báo cáo trong ngày
//     (báo cáo ca / phát sinh ngoài giờ / sự cố), nhiều nhân viên báo cáo (1, 2, 3…)
//  2. Hồ sơ đào tạo & CME: chứng nhận CME và chứng nhận khác, thống kê số tiết
//     theo năm và theo chu kỳ, cảnh báo đủ / thiếu hằng năm
// Dữ liệu:
//  - deviceLogs[i].entries[]  : các lần báo cáo trong ngày của một máy
//    (các trường tổng của ngày — patientCount, operatingHours, status, technician… —
//     được tính lại từ entries để sổ nhật ký, Excel, báo cáo in vẫn chạy như cũ)
//  - staff[i].trainings[]     : hồ sơ đào tạo của từng người (nhân viên tự cập nhật
//    hồ sơ của mình; máy chủ chỉ cho sửa hồ sơ của chính mình — xem save_section)
//  - hospital.shiftTemplates  : các khung giờ trực (lãnh đạo khoa chỉnh)
//  - hospital.cmeConfig       : quy định số tiết CME (lãnh đạo khoa chỉnh)
// =============================================================================
(function () {
  'use strict';
  if (typeof RadOpsApp === 'undefined' || !window.VpiSec) return;
  const P = RadOpsApp.prototype;
  const S = window.VpiSec;
  const V5 = window.VpiV5 || {};
  const esc = S.esc;

  const INPUT = 'w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white';
  const LABEL = 'block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1';

  const DEFAULT_SHIFTS = [
    { name: 'Ca hành chính', start: '07:30', end: '17:00' },
    { name: 'Ca sáng', start: '07:00', end: '12:00' },
    { name: 'Ca chiều', start: '13:00', end: '17:30' },
    { name: 'Trực đêm', start: '17:00', end: '07:00' },
    { name: 'Trực 24 giờ', start: '07:00', end: '07:00' }
  ];
  // Mặc định theo Luật KB,CB 2023 & Thông tư 32/2023/TT-BYT: tối thiểu 120 tiết / 5 năm.
  // Chỉ tiêu năm = 24 tiết (chia đều). Lãnh đạo khoa chỉnh được trong tab Đào tạo & CME.
  const DEFAULT_CME = { cycleYears: 5, cycleHours: 120, yearHours: 24, legalBasis: 'Luật KB,CB 2023 & TT 32/2023/TT-BYT' };
  const CME_EXEMPT_ROLES = ['secretary', 'auditor'];

  const ENTRY_TYPES = {
    shift: { label: 'Báo cáo ca trực', short: 'Ca trực', cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900' },
    extra: { label: 'Phát sinh ngoài giờ', short: 'Phát sinh', cls: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-900' },
    incident: { label: 'Báo cáo sự cố', short: 'Sự cố', cls: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900' }
  };
  const STATUS_RANK = { normal: 0, attention: 1, issue: 2 };
  const STATUS_LABEL = { normal: 'Ổn định', attention: 'Cần lưu ý', issue: 'Có sự cố' };

  const TRAINING_TYPES = {
    CME: 'Đào tạo liên tục (CME)',
    ATBX: 'Chứng chỉ An toàn bức xạ',
    BLS: 'Cấp cứu cơ bản / nâng cao (BLS/ACLS)',
    KSNK: 'Kiểm soát nhiễm khuẩn',
    CHUYEN_MON: 'Chứng chỉ chuyên môn / định hướng',
    KHAC: 'Chứng nhận khác'
  };

  const pad = (n) => String(n).padStart(2, '0');
  const nowTime = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const nowStamp = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); };
  const uid = (p) => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  function durationHours(a, b) {
    const x = toMin(a), y = toMin(b);
    if (x === null || y === null) return 0;
    let d = y - x; if (d <= 0) d += 24 * 60;
    return Math.round(d / 30) / 2;
  }

  function isAdmin(app) {
    if (app.cloud && app.cloud.account) return !!app.cloud.account.is_admin;
    const r = app.getCurrentUserRole ? app.getCurrentUserRole() : null;
    return !!(r && (r.canManagePermissions || r.id === 'admin'));
  }
  function me(app) { return app.getCurrentUser ? app.getCurrentUser() : null; }
  function shiftTemplates(app) {
    const t = app.data.hospital && app.data.hospital.shiftTemplates;
    return Array.isArray(t) && t.length ? t : DEFAULT_SHIFTS;
  }
  function cmeConfig(app) {
    return Object.assign({}, DEFAULT_CME, (app.data.hospital && app.data.hospital.cmeConfig) || {});
  }

  // ===========================================================================
  // 1. NHẬT KÝ VẬN HÀNH — NHIỀU LẦN BÁO CÁO TRONG NGÀY
  // ===========================================================================

  // Bản ghi cũ (chưa có entries) → coi như một lần báo cáo ca trực
  function entriesOf(log) {
    if (!log) return [];
    if (Array.isArray(log.entries) && log.entries.length) return log.entries;
    let shiftName = 'Ca làm việc';
    if (log.shift) shiftName = String(log.shift).split('(')[0].trim() || shiftName;
    return [{
      id: (log.id || 'LOG') + '-E1', type: 'shift',
      time: log.completedAt ? String(log.completedAt).split(' ')[0] : '',
      shiftName, shiftStart: log.shiftStart || '', shiftEnd: log.shiftEnd || '',
      reporters: Array.isArray(log.reporters) && log.reporters.length ? log.reporters
        : (log.technician ? String(log.technician).split(',').map((r, i) => ({ raw: r.trim(), name: r.split('(')[0].trim(), role: 'Nhân viên báo cáo ' + (i + 1) })) : []),
      patientCount: parseInt(log.patientCount, 10) || 0,
      operatingHours: parseFloat(log.operatingHours) || 0,
      status: log.status || 'normal', notes: log.notes || '',
      heliumLevel: log.heliumLevel, heliumPressure: log.heliumPressure, chillerTemp: log.chillerTemp, compressorStatus: log.compressorStatus,
      createdAt: log.completedAt || ''
    }];
  }

  // Tính lại các trường tổng của ngày từ các lần báo cáo
  function recomputeDay(log) {
    const es = log.entries || [];
    log.patientCount = es.reduce((s, e) => s + (parseInt(e.patientCount, 10) || 0), 0);
    log.operatingHours = Math.round(es.reduce((s, e) => s + (parseFloat(e.operatingHours) || 0), 0) * 10) / 10;
    log.status = es.reduce((w, e) => (STATUS_RANK[e.status] || 0) > (STATUS_RANK[w] || 0) ? e.status : w, 'normal');
    const seen = new Map();
    es.forEach(e => (e.reporters || []).forEach(r => { const k = r.name || r.raw; if (k && !seen.has(k)) seen.set(k, r); }));
    log.reporters = Array.from(seen.values()).map((r, i) => Object.assign({}, r, { role: 'Nhân viên báo cáo ' + (i + 1) }));
    log.technician = log.reporters.map(r => r.raw || r.name).join(', ') || 'Nhân viên báo cáo';
    log.signature = log.reporters.length ? (log.reporters[0].name || '') : '';
    const shifts = [];
    es.forEach(e => {
      const label = e.type === 'incident' ? ('Sự cố ' + (e.time || '')) : ((e.shiftName || 'Ca') + ' (' + (e.shiftStart || '') + ' - ' + (e.shiftEnd || '') + ')');
      if (!shifts.includes(label)) shifts.push(label);
    });
    log.shift = shifts.join('; ');
    const first = es.find(e => e.type !== 'incident') || es[0];
    if (first) { log.shiftStart = first.shiftStart || ''; log.shiftEnd = first.shiftEnd || ''; }
    const heli = es.slice().reverse().find(e => e.heliumLevel != null && e.heliumLevel !== '');
    log.heliumLevel = heli ? heli.heliumLevel : null;
    log.heliumPressure = heli ? heli.heliumPressure : null;
    log.chillerTemp = heli ? heli.chillerTemp : null;
    log.compressorStatus = heli ? heli.compressorStatus : null;
    log.incidentCount = es.filter(e => e.type === 'incident').length;
    log.reportCount = es.length;
    log.notes = es.map(e => {
      const t = (ENTRY_TYPES[e.type] || ENTRY_TYPES.shift).short + (e.time ? ' ' + e.time : '');
      const body = e.type === 'incident' ? [e.incidentDesc, e.actionTaken ? 'Xử lý: ' + e.actionTaken : ''].filter(Boolean).join('. ') : (e.notes || '');
      return body ? '[' + t + '] ' + body : '';
    }).filter(Boolean).join(' | ');
    const last = es[es.length - 1];
    log.completedAt = last ? (last.createdAt || log.completedAt) : log.completedAt;
    return log;
  }
  V5.logEntriesOf = entriesOf;

  function staffOptions(app, selected) {
    const list = (app.data.staff || []).filter(s => s.roleKey !== 'auditor');
    let found = !selected;
    const opts = list.map(s => {
      const v = s.name + ' (' + s.code + ')';
      const sel = selected && (selected === v || selected.indexOf(s.name) === 0);
      if (sel) found = true;
      return `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(s.name)} – ${esc(s.role || '')}</option>`;
    }).join('');
    const custom = !found ? `<option value="${esc(selected)}" selected>${esc(selected)}</option>` : '';
    return `<option value="">— Chọn nhân viên —</option>${opts}${custom}<option value="custom">✏️ Người khác (tự nhập)…</option>`;
  }

  function reporterRow(app, idx, value) {
    return `
      <div class="log-reporter-row flex items-center gap-1.5" data-idx="${idx}">
        <span class="text-[10px] font-bold text-slate-500 w-[74px] shrink-0">NV báo cáo ${idx + 1}${idx === 0 ? ' *' : ''}</span>
        <select onchange="radOpsApp.onReporterSelect(this)" class="log-reporter-select ${INPUT} py-1.5">${staffOptions(app, value)}</select>
        <input type="text" placeholder="Họ tên…" class="log-reporter-custom hidden ${INPUT} py-1.5">
        ${idx > 0 ? `<button type="button" onclick="radOpsApp.removeReporterRow(this)" title="Bỏ người này" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>` : '<span class="w-[26px] shrink-0"></span>'}
      </div>`;
  }

  P.onReporterSelect = function (sel) {
    const row = sel.closest('.log-reporter-row');
    const custom = row && row.querySelector('.log-reporter-custom');
    if (!custom) return;
    if (sel.value === 'custom') { custom.classList.remove('hidden'); sel.classList.add('hidden'); custom.focus(); }
  };
  P.addReporterRow = function () {
    const box = document.getElementById('log-reporters');
    if (!box) return;
    const n = box.querySelectorAll('.log-reporter-row').length;
    if (n >= 8) return alert('Tối đa 8 nhân viên cho một lần báo cáo.');
    box.insertAdjacentHTML('beforeend', reporterRow(this, n, ''));
    if (window.lucide) window.lucide.createIcons();
  };
  P.removeReporterRow = function (btn) {
    const row = btn.closest('.log-reporter-row');
    if (row) row.remove();
    document.querySelectorAll('#log-reporters .log-reporter-row').forEach((r, i) => {
      const lab = r.querySelector('span');
      if (lab) lab.textContent = 'NV báo cáo ' + (i + 1) + (i === 0 ? ' *' : '');
    });
  };
  P.applyShiftTemplate = function (i) {
    const t = shiftTemplates(this)[i];
    if (!t) return;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    set('log-shift-name', t.name); set('log-shift-start', t.start); set('log-shift-end', t.end);
    set('log-operatingHours', durationHours(t.start, t.end));
    document.querySelectorAll('.shift-chip').forEach((c, k) => {
      c.classList.toggle('bg-blue-600', k === i); c.classList.toggle('text-white', k === i); c.classList.toggle('border-blue-600', k === i);
    });
  };
  P.onShiftTimeChange = function () {
    const a = document.getElementById('log-shift-start')?.value, b = document.getElementById('log-shift-end')?.value;
    const h = document.getElementById('log-operatingHours');
    if (h && a && b) h.value = durationHours(a, b);
  };
  P.onLogTypeChange = function (type) {
    document.querySelectorAll('[data-log-type]').forEach(b => {
      const on = b.getAttribute('data-log-type') === type;
      b.classList.toggle('ring-2', on); b.classList.toggle('ring-blue-500', on); b.classList.toggle('font-extrabold', on);
    });
    const hidden = document.getElementById('log-type'); if (hidden) hidden.value = type;
    document.getElementById('log-incident-box')?.classList.toggle('hidden', type !== 'incident');
    document.getElementById('log-shift-box')?.classList.toggle('hidden', type === 'incident');
    const hel = document.getElementById('log-heliumLevel'); if (hel) hel.required = type === 'shift';
    const pc = document.getElementById('log-patientCount'); if (pc) pc.required = type !== 'incident';
    const hours = document.getElementById('log-operatingHours');
    if (type === 'incident') {
      const r = document.querySelector('input[name="log-status"][value="issue"]'); if (r) r.checked = true;
      // Sự cố không tính thêm giờ máy chạy (giờ chạy đã nằm trong báo cáo ca)
      if (hours && !this._logEditing) hours.value = 0;
    } else if (hours && !this._logEditing) {
      this.onShiftTimeChange();
    }
  };

  P.openDailyLogModal = function (preselectedDeviceId, entryId) {
    const devices = this.data.devices || [];
    if (!devices.length) return alert('Chưa có thiết bị nào.');
    const dev = devices.find(d => d.id === preselectedDeviceId) || devices[0];
    const today = this.getTodayDateString();
    const date = (this._logModalDate && this._logModalDevice === dev.id) ? this._logModalDate : today;
    this._logModalDate = date; this._logModalDevice = dev.id;
    const dayLog = (this.data.deviceLogs || []).find(l => l.deviceId === dev.id && l.date === date);
    const entries = entriesOf(dayLog);
    const editing = entryId ? entries.find(e => e.id === entryId) : null;
    this._logEditing = !!editing;
    const isMri = dev.id === 'TB-03' || /MRI|Cộng hưởng từ/i.test((dev.name || '') + ' ' + (dev.subCategory || ''));
    const u = me(this);
    const type = editing ? editing.type : (entries.length ? 'extra' : 'shift');
    const tpls = shiftTemplates(this);
    const e = editing || {};
    const defTpl = tpls[0] || DEFAULT_SHIFTS[0];
    const shiftName = e.shiftName || defTpl.name, shiftStart = e.shiftStart || defTpl.start, shiftEnd = e.shiftEnd || defTpl.end;
    const reporters = editing ? (editing.reporters || []).map(r => r.raw || r.name) : [u ? (u.name + ' (' + u.code + ')') : ''];
    if (!reporters.length) reporters.push('');
    const typeBtn = (k) => `<button type="button" data-log-type="${k}" onclick="radOpsApp.onLogTypeChange('${k}')" class="px-2 py-2 rounded-xl border text-[11px] font-bold ${ENTRY_TYPES[k].cls}">${ENTRY_TYPES[k].label}</button>`;
    const radio = (v, cls) => `<label class="p-2 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer"><input type="radio" name="log-status" value="${v}" ${(e.status || 'normal') === v ? 'checked' : ''}><span class="font-bold ${cls}">${STATUS_LABEL[v]}</span></label>`;

    const timeline = entries.length ? entries.map((x, i) => {
      const t = ENTRY_TYPES[x.type] || ENTRY_TYPES.shift;
      const who = (x.reporters || []).map(r => r.name || r.raw).filter(Boolean).join(', ');
      const body = x.type === 'incident'
        ? `<div class="text-red-700 dark:text-red-300 font-semibold">${esc(x.incidentDesc || '')}</div>${x.actionTaken ? `<div class="text-slate-500">Xử lý: ${esc(x.actionTaken)}${x.incidentResult ? ' • ' + esc(x.incidentResult) : ''}</div>` : ''}`
        : `<div class="text-slate-600 dark:text-slate-300">${esc(x.shiftName || '')} ${x.shiftStart ? '(' + esc(x.shiftStart) + ' – ' + esc(x.shiftEnd) + ')' : ''} • <strong>${x.patientCount || 0}</strong> ca • ${x.operatingHours || 0}h${x.heliumLevel != null && x.heliumLevel !== '' ? ' • Heli ' + esc(x.heliumLevel) + '%' : ''}</div>${x.notes ? `<div class="text-slate-500">${esc(x.notes)}</div>` : ''}`;
      return `
        <div class="flex items-start gap-2 p-2 rounded-xl ${x.id === entryId ? 'bg-blue-50 dark:bg-blue-950/40 ring-1 ring-blue-300' : 'bg-white dark:bg-slate-800'} border border-slate-200 dark:border-slate-700">
          <div class="text-center shrink-0 w-10"><div class="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">${esc(x.time || '--:--')}</div><div class="text-[9px] text-slate-400">#${i + 1}</div></div>
          <div class="min-w-0 flex-1 text-[11px] space-y-0.5">
            <div class="flex items-center gap-1.5 flex-wrap"><span class="text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${t.cls}">${t.short}</span>
              <span class="text-[10px] font-bold ${x.status === 'issue' ? 'text-red-600' : x.status === 'attention' ? 'text-amber-600' : 'text-emerald-600'}">${STATUS_LABEL[x.status] || ''}</span>
              <span class="text-[10px] text-slate-500 truncate">${esc(who)}</span></div>
            ${body}
          </div>
          <div class="flex flex-col gap-1 shrink-0">
            <button type="button" onclick="radOpsApp.openDailyLogModal('${dev.id}', '${esc(x.id)}')" title="Sửa lần báo cáo này" class="p-1 rounded-lg text-blue-600 hover:bg-blue-50"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
            <button type="button" onclick="radOpsApp.deleteLogEntry('${dev.id}', '${esc(date)}', '${esc(x.id)}')" title="Xóa lần báo cáo này" class="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
          </div>
        </div>`;
    }).join('') : '<div class="text-[11px] text-slate-400 italic p-2">Chưa có lần báo cáo nào trong ngày.</div>';

    this.showModal(`
      <div class="p-4 sm:p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl ${isMri ? 'bg-cyan-600' : 'bg-blue-600'} text-white flex items-center justify-center shrink-0"><i data-lucide="clipboard-pen" class="w-4 h-4"></i></div>
            <div class="min-w-0">
              <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">Nhật ký vận hành & sử dụng máy</h3>
              <div class="text-[11px] text-slate-500 truncate">${editing ? 'Đang sửa lần báo cáo lúc ' + esc(editing.time || '') : 'Mỗi lần phát sinh (ca trực, ngoài giờ, sự cố) là một lần báo cáo riêng'}</div>
            </div>
          </div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 shrink-0"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div class="sm:col-span-2">
            <label class="${LABEL}">Thiết bị *</label>
            <select id="log-deviceId" onchange="radOpsApp._logModalDate=null; radOpsApp.openDailyLogModal(this.value)" class="${INPUT} font-bold">
              ${devices.map(d => { const has = (this.data.deviceLogs || []).some(l => l.deviceId === d.id && l.date === today); return `<option value="${d.id}" ${d.id === dev.id ? 'selected' : ''}>${has ? '✅' : '⚠️'} ${esc(d.name)} (${esc(d.code || d.id)})</option>`; }).join('')}
            </select>
          </div>
          <div>
            <label class="${LABEL}">Ngày vận hành *</label>
            <input type="date" id="log-date" value="${esc(date)}" onchange="radOpsApp._logModalDate=this.value; radOpsApp._logModalDevice='${dev.id}'; radOpsApp.openDailyLogModal('${dev.id}')" class="${INPUT} font-mono font-bold">
          </div>
        </div>

        <!-- Các lần báo cáo trong ngày -->
        <div class="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-slate-700 dark:text-slate-300">Các lần báo cáo ngày ${esc(S.formatDateVN(date))} (${entries.length})</span>
            ${dayLog ? `<span class="text-[10px] text-slate-500">Tổng: <strong>${dayLog.patientCount || 0}</strong> ca • ${dayLog.operatingHours || 0}h</span>` : ''}
          </div>
          <div class="space-y-1.5">${timeline}</div>
          ${editing ? `<button type="button" onclick="radOpsApp.openDailyLogModal('${dev.id}')" class="text-[11px] font-bold text-blue-600 hover:underline">+ Thêm lần báo cáo mới thay vì sửa</button>` : ''}
        </div>

        <form onsubmit="event.preventDefault(); radOpsApp.submitDailyLogForm('${dev.id}', '${editing ? esc(editing.id) : ''}');" class="space-y-3">
          <input type="hidden" id="log-type" value="${type}">
          <div>
            <label class="${LABEL}">${editing ? 'Loại báo cáo' : 'Thêm lần báo cáo'} *</label>
            <div class="grid grid-cols-3 gap-1.5">${typeBtn('shift')}${typeBtn('extra')}${typeBtn('incident')}</div>
          </div>

          <!-- Khung giờ trực -->
          <div id="log-shift-box" class="space-y-1.5 ${type === 'incident' ? 'hidden' : ''}">
            <div class="flex items-center justify-between">
              <label class="${LABEL} mb-0">Khung giờ trực / thực hiện *</label>
              ${isAdmin(this) ? `<button type="button" onclick="radOpsApp.openShiftTemplatesModal('${dev.id}')" class="text-[10px] font-bold text-blue-600 hover:underline">Sửa khung giờ</button>` : ''}
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${tpls.map((t, i) => `<button type="button" onclick="radOpsApp.applyShiftTemplate(${i})" class="shift-chip px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold ${t.name === shiftName ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'}">${esc(t.name)} <span class="opacity-70 font-mono">${esc(t.start)}–${esc(t.end)}</span></button>`).join('')}
            </div>
            <div class="grid grid-cols-3 gap-1.5">
              <input type="text" id="log-shift-name" value="${esc(shiftName)}" placeholder="Tên ca" class="${INPUT} font-bold">
              <input type="time" id="log-shift-start" value="${esc(shiftStart)}" onchange="radOpsApp.onShiftTimeChange()" class="${INPUT} font-mono">
              <input type="time" id="log-shift-end" value="${esc(shiftEnd)}" onchange="radOpsApp.onShiftTimeChange()" class="${INPUT} font-mono">
            </div>
          </div>

          <!-- Sự cố -->
          <div id="log-incident-box" class="space-y-2 rounded-2xl border border-red-200 dark:border-red-900 bg-red-50/60 dark:bg-red-950/30 p-2.5 ${type === 'incident' ? '' : 'hidden'}">
            <div class="grid grid-cols-3 gap-1.5">
              <div><label class="${LABEL}">Thời điểm *</label><input type="time" id="log-incident-time" value="${esc(e.time || nowTime())}" class="${INPUT} font-mono"></div>
              <div class="col-span-2"><label class="${LABEL}">Tình trạng sau xử lý</label>
                <select id="log-incident-result" class="${INPUT}">
                  ${['Đã khắc phục, máy hoạt động lại', 'Tạm dừng máy, chờ kỹ thuật/hãng', 'Hoạt động hạn chế, cần theo dõi', 'Đang xử lý'].map(o => `<option ${e.incidentResult === o ? 'selected' : ''}>${o}</option>`).join('')}
                </select></div>
            </div>
            <div><label class="${LABEL}">Mô tả sự cố *</label><textarea id="log-incident-desc" rows="2" placeholder="Hiện tượng, mã lỗi, thời gian gián đoạn, ảnh hưởng tới người bệnh…" class="${INPUT}">${esc(e.incidentDesc || '')}</textarea></div>
            <div><label class="${LABEL}">Xử lý ban đầu / người được báo</label><textarea id="log-incident-action" rows="2" placeholder="Đã làm gì, đã báo ai (KTV Trưởng, kỹ sư hãng…)" class="${INPUT}">${esc(e.actionTaken || '')}</textarea></div>
          </div>

          <!-- Nhân viên báo cáo -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="${LABEL} mb-0">Nhân viên báo cáo (BS, ĐD, KTV…)</label>
              <button type="button" onclick="radOpsApp.addReporterRow()" class="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1"><i data-lucide="user-plus" class="w-3.5 h-3.5"></i>Thêm người</button>
            </div>
            <div id="log-reporters" class="space-y-1.5">${reporters.map((r, i) => reporterRow(this, i, r)).join('')}</div>
          </div>

          ${isMri ? `
          <div class="rounded-2xl border border-cyan-200 dark:border-cyan-900 bg-cyan-50/60 dark:bg-cyan-950/30 p-2.5 space-y-1.5">
            <div class="text-[11px] font-bold text-cyan-800 dark:text-cyan-300">Chỉ số Heli MRI <span class="font-normal text-cyan-700/70">(bắt buộc ở báo cáo ca trực)</span></div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <div><label class="${LABEL}">Heli (%)</label><input type="number" step="0.1" min="0" max="100" id="log-heliumLevel" value="${esc(e.heliumLevel != null ? e.heliumLevel : '')}" class="${INPUT} font-mono font-bold"></div>
              <div><label class="${LABEL}">Áp suất (psi)</label><input type="number" step="0.01" id="log-heliumPressure" value="${esc(e.heliumPressure != null ? e.heliumPressure : '')}" class="${INPUT} font-mono"></div>
              <div><label class="${LABEL}">Chiller (°C)</label><input type="number" step="0.1" id="log-chillerTemp" value="${esc(e.chillerTemp != null ? e.chillerTemp : '')}" class="${INPUT} font-mono"></div>
              <div><label class="${LABEL}">Máy nén</label><select id="log-compressorStatus" class="${INPUT}">
                <option value="normal" ${(e.compressorStatus || 'normal') === 'normal' ? 'selected' : ''}>Bình thường</option>
                <option value="warning" ${e.compressorStatus === 'warning' ? 'selected' : ''}>Rung ồn</option>
                <option value="error" ${e.compressorStatus === 'error' ? 'selected' : ''}>Lỗi / quá nhiệt</option></select></div>
            </div>
          </div>` : ''}

          <div class="grid grid-cols-2 gap-2">
            <div><label class="${LABEL}">Số ca chụp / khám</label><input type="number" min="0" id="log-patientCount" value="${esc(e.patientCount != null ? e.patientCount : '')}" placeholder="0" class="${INPUT} font-mono font-bold"></div>
            <div><label class="${LABEL}">Giờ máy chạy</label><input type="number" step="0.5" min="0" max="24" id="log-operatingHours" value="${esc(e.operatingHours != null ? e.operatingHours : (type === 'incident' ? 0 : durationHours(shiftStart, shiftEnd)))}" class="${INPUT} font-mono"></div>
          </div>

          <div>
            <label class="${LABEL}">Tình trạng kỹ thuật *</label>
            <div class="grid grid-cols-3 gap-1.5">${radio('normal', 'text-emerald-700 dark:text-emerald-300')}${radio('attention', 'text-amber-700 dark:text-amber-300')}${radio('issue', 'text-red-700 dark:text-red-300')}</div>
          </div>

          <div><label class="${LABEL}">Ghi chú vận hành, vật tư tiêu hao</label><textarea id="log-notes" rows="2" class="${INPUT}" placeholder="Bóng phát, chất lượng hình ảnh, thuốc tương phản…">${esc(e.notes || '')}</textarea></div>

          <div class="flex items-center justify-between gap-2 pt-1">
            <button type="button" onclick="radOpsApp.openDeviceLogLedgerModal()" class="text-blue-600 dark:text-blue-400 font-bold hover:underline flex items-center gap-1"><i data-lucide="book-open" class="w-3.5 h-3.5"></i>Sổ nhật ký</button>
            <div class="flex gap-2">
              <button type="button" onclick="radOpsApp.closeModal()" class="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 px-3 rounded-xl">Hủy</button>
              <button type="submit" class="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-xl flex items-center gap-1.5"><i data-lucide="check-circle-2" class="w-4 h-4"></i>${editing ? 'Lưu thay đổi' : 'Lưu báo cáo'}</button>
            </div>
          </div>
        </form>
      </div>`, 'max-w-2xl');
    this.onLogTypeChange(type);
  };

  P.submitDailyLogForm = function (deviceId, entryId) {
    const dev = (this.data.devices || []).find(d => d.id === deviceId);
    if (!dev) return;
    const val = (id) => (document.getElementById(id)?.value || '').trim();
    const date = val('log-date') || this.getTodayDateString();
    const type = val('log-type') || 'shift';
    const isMri = dev.id === 'TB-03' || /MRI|Cộng hưởng từ/i.test((dev.name || '') + ' ' + (dev.subCategory || ''));

    const reporters = [];
    document.querySelectorAll('#log-reporters .log-reporter-row').forEach(row => {
      const sel = row.querySelector('.log-reporter-select');
      const cus = row.querySelector('.log-reporter-custom');
      let v = sel && sel.value === 'custom' ? (cus ? cus.value.trim() : '') : (sel ? sel.value : '');
      if (!v && cus && !cus.classList.contains('hidden')) v = cus.value.trim();
      if (v && !reporters.some(r => r.raw === v)) reporters.push({ raw: v, name: v.split('(')[0].trim(), role: 'Nhân viên báo cáo ' + (reporters.length + 1) });
    });
    if (!reporters.length) return alert('Chọn ít nhất 1 nhân viên báo cáo.');

    const status = (document.querySelector('input[name="log-status"]:checked') || {}).value || 'normal';
    const num = (id, f) => { const v = val(id); return v === '' ? null : f(v); };
    const entry = {
      id: entryId || uid('LE'), type,
      reporters,
      patientCount: num('log-patientCount', v => Math.max(0, parseInt(v, 10) || 0)) || 0,
      operatingHours: num('log-operatingHours', v => Math.max(0, parseFloat(v) || 0)) || 0,
      status, notes: val('log-notes')
    };
    if (type === 'incident') {
      entry.time = val('log-incident-time') || nowTime();
      entry.incidentDesc = val('log-incident-desc');
      entry.actionTaken = val('log-incident-action');
      entry.incidentResult = val('log-incident-result');
      if (!entry.incidentDesc) return alert('Nhập mô tả sự cố.');
      if (entry.status === 'normal') entry.status = 'issue';
    } else {
      entry.shiftName = val('log-shift-name') || 'Ca làm việc';
      entry.shiftStart = val('log-shift-start');
      entry.shiftEnd = val('log-shift-end');
      if (!entry.shiftStart || !entry.shiftEnd) return alert('Nhập khung giờ bắt đầu và kết thúc.');
      entry.time = entry.shiftEnd;
    }
    if (isMri) {
      entry.heliumLevel = num('log-heliumLevel', parseFloat);
      entry.heliumPressure = num('log-heliumPressure', parseFloat);
      entry.chillerTemp = num('log-chillerTemp', parseFloat);
      entry.compressorStatus = val('log-compressorStatus') || 'normal';
      if (type === 'shift' && (entry.heliumLevel === null || isNaN(entry.heliumLevel))) return alert('Báo cáo ca trực máy MRI bắt buộc nhập mức Heli (%).');
      if (entry.heliumLevel !== null && entry.heliumLevel < 60) alert('🚨 Mức Heli dưới 60%: nguy cơ Quench. Báo KTV Trưởng và đơn vị cung cấp nạp bù ngay.');
    }

    if (!this.data.deviceLogs) this.data.deviceLogs = [];
    let log = this.data.deviceLogs.find(l => l.deviceId === dev.id && l.date === date);
    if (!log) {
      log = { id: 'LOG-' + date.replace(/-/g, '') + '-' + dev.id, deviceId: dev.id, deviceName: dev.name, date, entries: [] };
      this.data.deviceLogs.unshift(log);
    } else if (!Array.isArray(log.entries) || !log.entries.length) {
      log.entries = entriesOf(log);
    }
    const old = entryId ? log.entries.find(x => x.id === entryId) : null;
    if (old) {
      entry.createdAt = old.createdAt; entry.createdBy = old.createdBy;
      entry.updatedAt = nowStamp();
      log.entries[log.entries.indexOf(old)] = entry;
    } else {
      const u = me(this);
      entry.createdAt = nowStamp(); entry.createdBy = u ? u.name : '';
      log.entries.push(entry);
    }
    log.entries.sort((a, b) => (toMin(a.time) ?? 9999) - (toMin(b.time) ?? 9999));
    log.deviceName = dev.name;
    log.technicianRole = (this.getCurrentUserRole() || {}).title || '';
    recomputeDay(log);

    if (this.data.auth) {
      if (!this.data.auth.auditLogs) this.data.auth.auditLogs = [];
      const u = me(this);
      this.data.auth.auditLogs.unshift({ id: 'LOG-AUDIT-' + Date.now(), time: nowStamp(), userName: u ? u.name : '', role: '', status: 'success', ip: 'Nhật ký vận hành',
        action: (old ? 'Sửa ' : 'Thêm ') + (ENTRY_TYPES[type] || ENTRY_TYPES.shift).label.toLowerCase() + ': ' + dev.name + ' ngày ' + S.formatDateVN(date) });
      if (V5.onAudit) { try { V5.onAudit(this.data.auth.auditLogs[0]); } catch (er) {} }
    }
    this.saveData();
    this._logModalDate = date; this._logModalDevice = dev.id;
    this.render();
    this.openDailyLogModal(dev.id);
    if (typeof this.toast === 'function') this.toast('Đã lưu báo cáo');
  };

  P.deleteLogEntry = function (deviceId, date, entryId) {
    const log = (this.data.deviceLogs || []).find(l => l.deviceId === deviceId && l.date === date);
    if (!log) return;
    if (!confirm('Xóa lần báo cáo này khỏi nhật ký ngày ' + S.formatDateVN(date) + '?')) return;
    log.entries = entriesOf(log).filter(x => x.id !== entryId);
    if (!log.entries.length) this.data.deviceLogs = this.data.deviceLogs.filter(l => l !== log);
    else recomputeDay(log);
    this.saveData();
    this.render();
    this.openDailyLogModal(deviceId);
  };

  // Đóng hộp thoại → lần mở sau quay về ngày hôm nay
  const origClose = P.closeModal;
  P.closeModal = function () {
    this._logModalDate = null; this._logModalDevice = null;
    return origClose.apply(this, arguments);
  };

  // Quản lý khung giờ trực (lãnh đạo khoa)
  P.openShiftTemplatesModal = function (backDeviceId) {
    if (!isAdmin(this)) return alert('Chỉ KTV Trưởng / Lãnh đạo Khoa được sửa khung giờ trực.');
    const rows = shiftTemplates(this).map((t) => `
      <div class="shift-tpl-row grid grid-cols-[1fr_88px_88px_28px] gap-1.5 items-center">
        <input class="tpl-name ${INPUT}" value="${esc(t.name)}"><input type="time" class="tpl-start ${INPUT} font-mono" value="${esc(t.start)}"><input type="time" class="tpl-end ${INPUT} font-mono" value="${esc(t.end)}">
        <button type="button" onclick="this.closest('.shift-tpl-row').remove()" class="p-1 text-slate-400 hover:text-red-600"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
      </div>`).join('');
    this.showModal(`
      <div class="p-5 space-y-3 text-xs">
        <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">Khung giờ trực của Khoa</h3>
        <p class="text-[11px] text-slate-500">Hiện thành nút chọn nhanh khi ghi nhật ký. Ca qua đêm: giờ kết thúc nhỏ hơn giờ bắt đầu.</p>
        <div id="shift-tpl-list" class="space-y-1.5">${rows}</div>
        <button type="button" onclick="radOpsApp.addShiftTemplateRow()" class="text-[11px] font-bold text-blue-600 hover:underline">+ Thêm khung giờ</button>
        <div class="flex justify-end gap-2 pt-1">
          <button onclick="radOpsApp.openDailyLogModal('${esc(backDeviceId || '')}')" class="bg-slate-100 dark:bg-slate-700 font-bold py-2 px-3 rounded-xl">Quay lại</button>
          <button onclick="radOpsApp.saveShiftTemplates('${esc(backDeviceId || '')}')" class="bg-blue-600 text-white font-bold py-2 px-4 rounded-xl">Lưu</button>
        </div>
      </div>`, 'max-w-md');
  };
  P.addShiftTemplateRow = function () {
    const box = document.getElementById('shift-tpl-list');
    if (!box) return;
    box.insertAdjacentHTML('beforeend', `<div class="shift-tpl-row grid grid-cols-[1fr_88px_88px_28px] gap-1.5 items-center"><input class="tpl-name ${INPUT}" placeholder="Tên ca"><input type="time" class="tpl-start ${INPUT} font-mono"><input type="time" class="tpl-end ${INPUT} font-mono"><button type="button" onclick="this.closest('.shift-tpl-row').remove()" class="p-1 text-slate-400 hover:text-red-600">✕</button></div>`);
  };
  P.saveShiftTemplates = function (backDeviceId) {
    const list = [];
    document.querySelectorAll('#shift-tpl-list .shift-tpl-row').forEach(r => {
      const name = r.querySelector('.tpl-name').value.trim(), start = r.querySelector('.tpl-start').value, end = r.querySelector('.tpl-end').value;
      if (name && start && end) list.push({ name, start, end });
    });
    if (!list.length) return alert('Cần ít nhất 1 khung giờ.');
    this.data.hospital.shiftTemplates = list;
    this.saveData();
    this.openDailyLogModal(backDeviceId || undefined);
  };

  // Sổ nhật ký: hiện từng lần báo cáo trong ngày bên dưới mỗi dòng
  V5.renderLogEntriesRow = function (l) {
    const es = entriesOf(l);
    if (es.length <= 1 && !(es[0] && es[0].type === 'incident')) return '';
    return `<tr class="bg-slate-50/70 dark:bg-slate-900/40"><td></td><td colspan="7" class="px-2.5 pb-2 pt-0">
      <div class="space-y-1">${es.map((x, i) => {
        const t = ENTRY_TYPES[x.type] || ENTRY_TYPES.shift;
        const who = (x.reporters || []).map(r => r.name || r.raw).filter(Boolean).join(', ');
        const what = x.type === 'incident' ? esc(x.incidentDesc || '') + (x.incidentResult ? ' — ' + esc(x.incidentResult) : '')
          : esc(x.shiftName || '') + ' ' + esc(x.shiftStart || '') + '–' + esc(x.shiftEnd || '') + ' • ' + (x.patientCount || 0) + ' ca • ' + (x.operatingHours || 0) + 'h';
        return `<div class="flex items-start gap-1.5 text-[10.5px]"><span class="font-mono font-bold text-slate-600 dark:text-slate-300 w-9 shrink-0">${esc(x.time || '')}</span><span class="text-[9.5px] font-bold px-1 rounded border ${t.cls} shrink-0">${i + 1}. ${t.short}</span><span class="text-slate-700 dark:text-slate-300">${what}</span><span class="text-slate-400 truncate">• ${esc(who)}</span></div>`;
      }).join('')}</div></td></tr>`;
  };

  // ===========================================================================
  // 2. HỒ SƠ ĐÀO TẠO & CME
  // ===========================================================================
  function trainingYear(t) { const d = S.parseDate(t.endDate || t.issueDate || t.startDate || ''); return d ? d.getFullYear() : null; }
  function cmeHours(member, fromYear, toYear) {
    return (member.trainings || []).filter(t => t.type === 'CME').reduce((s, t) => {
      const y = trainingYear(t);
      return (y !== null && y >= fromYear && y <= toYear) ? s + (parseFloat(t.hours) || 0) : s;
    }, 0);
  }
  function cmeApplies(member) { return member && !CME_EXEMPT_ROLES.includes(member.roleKey); }
  function cmeStatus(app, member, year) {
    const cfg = cmeConfig(app);
    const y = year || new Date().getFullYear();
    const yh = cmeHours(member, y, y);
    const ch = cmeHours(member, y - cfg.cycleYears + 1, y);
    return { year: y, yearHours: yh, yearTarget: cfg.yearHours, yearOk: yh >= cfg.yearHours, yearShort: Math.max(0, cfg.yearHours - yh),
      cycleHours: ch, cycleTarget: cfg.cycleHours, cycleOk: ch >= cfg.cycleHours, cycleShort: Math.max(0, cfg.cycleHours - ch) };
  }
  V5.cmeStatus = (app, m, y) => cmeStatus(app, m, y);

  // Thêm cảnh báo CME & chứng nhận sắp hết hạn vào "Việc cần làm gấp"
  if (typeof V5.refreshDerived === 'function') {
    const origRefresh = V5.refreshDerived;
    V5.refreshDerived = function (data) {
      origRefresh(data);
      try {
        if (!data || !Array.isArray(data.staff)) return;
        const app = { data };
        const now = new Date();
        const tasks = data.urgentTasks || (data.urgentTasks = []);
        const meId = data.auth && data.auth.currentUserId;
        const shortList = [];
        data.staff.forEach(m => {
          (m.trainings || []).forEach(t => {
            if (t.type === 'CME' || !t.expiryDate) return;
            const n = S.daysUntil(t.expiryDate);
            if (n !== null && n <= 60) tasks.push({ id: 'AUTO-TRN-' + m.id + '-' + t.id, sortKey: n, title: 'Chứng nhận sắp/đã hết hạn: ' + m.name,
              description: (TRAINING_TYPES[t.type] || 'Chứng nhận') + ': ' + (t.title || '') + ' — hết hạn ' + S.formatDateVN(t.expiryDate) + '.',
              deadline: S.daysLabel(n), level: n <= 15 ? 'danger' : 'warning', status: 'todo', category: 'Đào tạo', actionUrl: 'open_training:' + m.id });
          });
          // Nhắc CME từ tháng 10 hằng năm cho người chưa đủ số tiết của năm
          if (cmeApplies(m) && now.getMonth() >= 9) {
            const st = cmeStatus(app, m, now.getFullYear());
            if (!st.yearOk) {
              shortList.push(m.name);
              // Mục riêng cho chính người đang đăng nhập
              if (m.id === meId) {
                const left = Math.round((new Date(now.getFullYear(), 11, 31) - now) / 86400000);
                tasks.push({ id: 'AUTO-CME-' + m.id, sortKey: left, title: 'Bạn còn thiếu ' + st.yearShort + ' tiết CME năm ' + st.year,
                  description: 'Đã có ' + st.yearHours + '/' + st.yearTarget + ' tiết trong năm; chu kỳ ' + st.cycleHours + '/' + st.cycleTarget + ' tiết. Cập nhật chứng nhận ở Nhân sự → Đào tạo & CME.',
                  deadline: 'Còn ' + left + ' ngày', level: left <= 30 ? 'danger' : 'warning', status: 'todo', category: 'CME', actionUrl: 'open_training:' + m.id });
              }
            }
          }
        });
        // Một mục tổng cho cả khoa (tránh làm ngập danh sách việc gấp)
        if (shortList.length) {
          const left = Math.round((new Date(now.getFullYear(), 11, 31) - now) / 86400000);
          tasks.push({ id: 'AUTO-CME-ALL', sortKey: left + 0.5, title: shortList.length + ' nhân viên chưa đủ số tiết CME năm ' + now.getFullYear(),
            description: shortList.slice(0, 6).join(', ') + (shortList.length > 6 ? ' và ' + (shortList.length - 6) + ' người khác' : '') + '. Chỉ tiêu năm: ' + cmeConfig(app).yearHours + ' tiết.',
            deadline: 'Còn ' + left + ' ngày', level: left <= 30 ? 'danger' : 'warning', status: 'todo', category: 'CME', actionUrl: 'open_training:all' });
        }
        tasks.sort((a, b) => a.sortKey - b.sortKey);
      } catch (e) { console.warn('[VPI v5.2] CME', e); }
    };
  }
  const origUrgent = P.handleUrgentAction;
  P.handleUrgentAction = function (actionUrl) {
    if (typeof actionUrl === 'string' && actionUrl.indexOf('open_training:') === 0) {
      this.currentTab = 'staff'; this.currentStaffSubTab = 'training'; this.closeModal && this.closeModal(); this.render();
      const id = actionUrl.split(':')[1];
      return id === 'all' ? undefined : this.openTrainingModal(id);
    }
    return origUrgent ? origUrgent.apply(this, arguments) : undefined;
  };

  // Thêm sub-tab "Đào tạo & CME" vào tab Nhân sự
  const origStaffTab = P.renderStaffTab;
  function staffSwitcher(app) {
    const sub = app.currentStaffSubTab || 'list';
    const tab = (k, icon, label) => `
      <button onclick="radOpsApp.switchStaffSubTab('${k}')" class="flex-1 pb-2.5 text-center text-xs font-bold transition relative ${sub === k ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}">
        <div class="flex items-center justify-center gap-1.5"><i data-lucide="${icon}" class="w-4 h-4"></i><span>${label}</span></div>
        ${sub === k ? '<div class="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400"></div>' : ''}
      </button>`;
    return `<div class="flex border-b border-slate-200 dark:border-slate-700 overflow-x-auto no-scrollbar">
      ${tab('list', 'users', 'Hồ sơ (' + (app.data.staff || []).length + ')')}
      ${tab('training', 'graduation-cap', 'Đào tạo & CME')}
      ${tab('rewards', 'award', 'Khen thưởng (' + (app.data.rewardsAndDisciplines || []).length + ')')}
    </div>`;
  }
  P.renderStaffTab = function () {
    if (this.currentStaffSubTab === 'training') {
      return `<div class="space-y-3 animate-fadeIn pb-10">${staffSwitcher(this)}${this.renderTrainingSubTab()}</div>`;
    }
    const html = origStaffTab.apply(this, arguments);
    return html.replace(/<div class="flex border-b border-slate-200 dark:border-slate-700">[\s\S]*?<\/button>\s*<\/div>/, staffSwitcher(this));
  };

  P.renderTrainingSubTab = function () {
    const cfg = cmeConfig(this);
    const year = this.cmeYear || new Date().getFullYear();
    const admin = isAdmin(this);
    const u = me(this);
    const people = (this.data.staff || []).filter(cmeApplies);
    const stats = people.map(m => ({ m, st: cmeStatus(this, m, year) }));
    const ok = stats.filter(x => x.st.yearOk).length;
    const none = stats.filter(x => !(x.m.trainings || []).some(t => t.type === 'CME')).length;
    const mine = u && cmeApplies(u) ? cmeStatus(this, u, year) : null;
    const bar = (v, t) => `<div class="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden"><div class="h-full rounded-full ${v >= t ? 'bg-emerald-500' : v >= t / 2 ? 'bg-amber-500' : 'bg-red-500'}" style="width:${Math.min(100, t ? v / t * 100 : 100)}%"></div></div>`;
    const years = []; for (let y = new Date().getFullYear(); y >= new Date().getFullYear() - 5; y--) years.push(y);

    const rows = stats.sort((a, b) => (a.st.yearOk - b.st.yearOk) || (a.st.yearHours - b.st.yearHours)).map(({ m, st }) => {
      const canEdit = admin || (u && u.id === m.id);
      const others = (m.trainings || []).filter(t => t.type !== 'CME').length;
      return `
        <div class="bg-white dark:bg-slate-800 rounded-2xl p-3 border ${st.yearOk ? 'border-slate-200 dark:border-slate-700' : 'border-amber-200 dark:border-amber-900'} space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-xs font-bold text-slate-900 dark:text-white truncate">${esc(m.name)}</div>
              <div class="text-[10px] text-slate-500 truncate">${esc(m.role || '')}</div>
            </div>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${st.yearOk ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}">${st.yearOk ? 'Đủ năm ' + year : 'Thiếu ' + st.yearShort + ' tiết'}</span>
          </div>
          <div class="grid grid-cols-2 gap-3 text-[10.5px]">
            <div><div class="flex justify-between text-slate-500"><span>Năm ${year}</span><strong class="text-slate-800 dark:text-slate-200">${st.yearHours}/${st.yearTarget}</strong></div>${bar(st.yearHours, st.yearTarget)}</div>
            <div><div class="flex justify-between text-slate-500"><span>${cfg.cycleYears} năm</span><strong class="text-slate-800 dark:text-slate-200">${st.cycleHours}/${st.cycleTarget}</strong></div>${bar(st.cycleHours, st.cycleTarget)}</div>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] text-slate-400">${(m.trainings || []).filter(t => t.type === 'CME').length} chứng nhận CME${others ? ' • ' + others + ' chứng nhận khác' : ''}</span>
            <div class="flex gap-1.5">
              <button onclick="radOpsApp.openTrainingModal('${esc(m.id)}')" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-bold">Hồ sơ</button>
              ${canEdit ? `<button onclick="radOpsApp.openTrainingForm('${esc(m.id)}')" class="px-2 py-1 rounded-lg bg-blue-600 text-white text-[10.5px] font-bold">+ Thêm</button>` : ''}
            </div>
          </div>
        </div>`;
    }).join('');

    return `
      <div class="bg-white dark:bg-slate-800 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-700 space-y-2.5">
        <div class="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <div class="text-sm font-extrabold text-slate-900 dark:text-white">Đào tạo liên tục (CME)</div>
            <div class="text-[11px] text-slate-500">Quy định: tối thiểu <strong>${cfg.cycleHours} tiết / ${cfg.cycleYears} năm</strong> • chỉ tiêu năm <strong>${cfg.yearHours} tiết</strong> • ${esc(cfg.legalBasis || '')}</div>
          </div>
          <div class="flex items-center gap-1.5">
            <select onchange="radOpsApp.cmeYear = parseInt(this.value, 10); radOpsApp.render()" class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold">
              ${years.map(y => `<option value="${y}" ${y === year ? 'selected' : ''}>Năm ${y}</option>`).join('')}
            </select>
            ${admin ? `<button onclick="radOpsApp.openCmeConfigModal()" title="Cấu hình quy định" class="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300"><i data-lucide="settings-2" class="w-3.5 h-3.5"></i></button>` : ''}
          </div>
        </div>
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-2"><div class="text-lg font-black text-emerald-700 dark:text-emerald-300">${ok}</div><div class="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">Đủ năm ${year}</div></div>
          <div class="rounded-xl bg-amber-50 dark:bg-amber-950/40 p-2"><div class="text-lg font-black text-amber-700 dark:text-amber-300">${people.length - ok}</div><div class="text-[10px] text-amber-700/80 dark:text-amber-300/80">Chưa đủ</div></div>
          <div class="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-2"><div class="text-lg font-black text-slate-700 dark:text-slate-200">${none}</div><div class="text-[10px] text-slate-500">Chưa có hồ sơ CME</div></div>
        </div>
        ${mine ? `<div class="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 p-2.5 text-[11px] flex items-center justify-between gap-2">
            <span>CME của bạn năm ${year}: <strong>${mine.yearHours}/${mine.yearTarget} tiết</strong> • chu kỳ: <strong>${mine.cycleHours}/${mine.cycleTarget}</strong>${mine.yearOk ? ' ✅' : ' — còn thiếu <strong class="text-amber-700 dark:text-amber-300">' + mine.yearShort + ' tiết</strong>'}</span>
            <button onclick="radOpsApp.openTrainingForm('${esc(u.id)}')" class="px-2 py-1 rounded-lg bg-blue-600 text-white text-[10.5px] font-bold shrink-0">+ Thêm chứng nhận</button>
          </div>` : ''}
        ${admin && people.length - ok > 0 ? `<button onclick="radOpsApp.broadcastCmeReminder(${year})" class="w-full sm:w-auto px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center justify-center gap-1"><i data-lucide="megaphone" class="w-3.5 h-3.5"></i>Phát nhắc nhở ${people.length - ok} người chưa đủ CME</button>` : ''}
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${rows || '<div class="text-xs text-slate-500">Chưa có nhân sự.</div>'}</div>
      <p class="text-[10.5px] text-slate-400">Số tiết CME tính theo năm của ngày kết thúc khóa học. Thư ký y khoa không thuộc diện người hành nghề nên không tính chỉ tiêu. Nhân viên tự cập nhật hồ sơ của mình; lãnh đạo khoa cập nhật cho mọi người.</p>`;
  };

  P.openTrainingModal = function (staffId) {
    const m = (this.data.staff || []).find(s => s.id === staffId);
    if (!m) return;
    const u = me(this);
    const canEdit = isAdmin(this) || (u && u.id === m.id);
    const st = cmeApplies(m) ? cmeStatus(this, m, this.cmeYear || new Date().getFullYear()) : null;
    const list = (m.trainings || []).slice().sort((a, b) => String(b.endDate || b.issueDate || '').localeCompare(String(a.endDate || a.issueDate || '')));
    const rows = list.map(t => {
      const n = t.expiryDate ? S.daysUntil(t.expiryDate) : null;
      return `
        <div class="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-start justify-between gap-2">
          <div class="min-w-0 text-[11px] space-y-0.5">
            <div class="flex items-center gap-1.5 flex-wrap"><span class="text-[10px] font-bold px-1.5 py-0.5 rounded-md ${t.type === 'CME' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}">${esc(t.type === 'CME' ? 'CME' : (TRAINING_TYPES[t.type] || 'Khác'))}</span>
              ${t.type === 'CME' ? `<strong class="text-blue-700 dark:text-blue-300">${esc(t.hours || 0)} tiết</strong>` : ''}
              ${n !== null ? `<span class="text-[10px] font-bold ${n < 0 ? 'text-red-600' : n <= 60 ? 'text-amber-600' : 'text-emerald-600'}">${S.daysLabel(n)}</span>` : ''}</div>
            <div class="font-bold text-slate-900 dark:text-white">${esc(t.title || '')}</div>
            <div class="text-slate-500">${esc(t.organizer || '')}${t.startDate || t.endDate ? ' • ' + esc(S.formatDateVN(t.startDate || '')) + (t.endDate ? ' – ' + esc(S.formatDateVN(t.endDate)) : '') : ''}${t.certNo ? ' • Số GCN: ' + esc(t.certNo) : ''}</div>
            ${t.note ? `<div class="text-slate-500 italic">${esc(t.note)}</div>` : ''}
          </div>
          ${canEdit ? `<div class="flex flex-col gap-1 shrink-0">
            <button onclick="radOpsApp.openTrainingForm('${esc(m.id)}', '${esc(t.id)}')" class="p-1 rounded-lg text-blue-600 hover:bg-blue-50"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
            <button onclick="radOpsApp.deleteTraining('${esc(m.id)}', '${esc(t.id)}')" class="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button></div>` : ''}
        </div>`;
    }).join('');
    this.showModal(`
      <div class="p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between gap-2">
          <div><h3 class="text-sm font-extrabold text-slate-900 dark:text-white">Hồ sơ đào tạo – ${esc(m.name)}</h3>
            <div class="text-[11px] text-slate-500">${esc(m.role || '')}${st ? ` • CME năm ${st.year}: <strong>${st.yearHours}/${st.yearTarget}</strong> • chu kỳ: <strong>${st.cycleHours}/${st.cycleTarget}</strong>` : ''}</div></div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <div class="space-y-1.5">${rows || '<div class="text-slate-400 italic">Chưa có chứng nhận nào.</div>'}</div>
        ${canEdit ? `<button onclick="radOpsApp.openTrainingForm('${esc(m.id)}')" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 rounded-xl">+ Thêm chứng nhận / khóa học</button>` : ''}
      </div>`, 'max-w-xl');
  };

  P.openTrainingForm = function (staffId, trainingId) {
    const m = (this.data.staff || []).find(s => s.id === staffId);
    if (!m) return;
    const u = me(this);
    if (!(isAdmin(this) || (u && u.id === m.id))) return alert('Bạn chỉ được cập nhật hồ sơ đào tạo của chính mình.');
    const t = trainingId ? (m.trainings || []).find(x => x.id === trainingId) || {} : { type: 'CME' };
    this.showModal(`
      <form onsubmit="event.preventDefault(); radOpsApp.saveTraining('${esc(m.id)}', '${esc(trainingId || '')}')" class="p-5 space-y-2.5 text-xs">
        <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">${trainingId ? 'Sửa' : 'Thêm'} chứng nhận – ${esc(m.name)}</h3>
        <div><label class="${LABEL}">Loại *</label><select id="tr-type" onchange="document.getElementById('tr-hours-box').classList.toggle('opacity-50', this.value !== 'CME')" class="${INPUT}">
          ${Object.keys(TRAINING_TYPES).map(k => `<option value="${k}" ${t.type === k ? 'selected' : ''}>${TRAINING_TYPES[k]}</option>`).join('')}</select></div>
        <div><label class="${LABEL}">Tên khóa học / chứng nhận *</label><input id="tr-title" required value="${esc(t.title || '')}" placeholder="VD: Cập nhật kỹ thuật chụp CT tim" class="${INPUT}"></div>
        <div><label class="${LABEL}">Đơn vị tổ chức / cấp</label><input id="tr-org" value="${esc(t.organizer || '')}" placeholder="VD: Bệnh viện Bạch Mai, Hội CĐHA Việt Nam" class="${INPUT}"></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="${LABEL}">Từ ngày</label><input type="date" id="tr-start" value="${esc(t.startDate || '')}" class="${INPUT}"></div>
          <div><label class="${LABEL}">Đến ngày / ngày cấp *</label><input type="date" id="tr-end" required value="${esc(t.endDate || t.issueDate || '')}" class="${INPUT}"></div>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div id="tr-hours-box" class="${t.type === 'CME' ? '' : 'opacity-50'}"><label class="${LABEL}">Số tiết CME</label><input type="number" id="tr-hours" min="0" step="0.5" value="${esc(t.hours || '')}" class="${INPUT} font-mono font-bold"></div>
          <div><label class="${LABEL}">Số giấy CN</label><input id="tr-cert" value="${esc(t.certNo || '')}" class="${INPUT}"></div>
          <div><label class="${LABEL}">Hết hạn (nếu có)</label><input type="date" id="tr-exp" value="${esc(t.expiryDate || '')}" class="${INPUT}"></div>
        </div>
        <div><label class="${LABEL}">Ghi chú</label><input id="tr-note" value="${esc(t.note || '')}" class="${INPUT}"></div>
        <div class="flex justify-end gap-2 pt-1">
          <button type="button" onclick="radOpsApp.openTrainingModal('${esc(m.id)}')" class="bg-slate-100 dark:bg-slate-700 font-bold py-2 px-3 rounded-xl">Hủy</button>
          <button type="submit" class="bg-blue-600 text-white font-bold py-2 px-4 rounded-xl">Lưu</button>
        </div>
      </form>`, 'max-w-md');
  };

  P.saveTraining = function (staffId, trainingId) {
    const m = (this.data.staff || []).find(s => s.id === staffId);
    if (!m) return;
    const v = (id) => (document.getElementById(id)?.value || '').trim();
    const rec = {
      id: trainingId || uid('TR'), type: v('tr-type') || 'CME', title: v('tr-title'), organizer: v('tr-org'),
      startDate: v('tr-start'), endDate: v('tr-end'), hours: parseFloat(v('tr-hours')) || 0,
      certNo: v('tr-cert'), expiryDate: v('tr-exp'), note: v('tr-note'), updatedAt: new Date().toISOString().slice(0, 10)
    };
    if (!rec.title || !rec.endDate) return alert('Nhập tên khóa học và ngày kết thúc / ngày cấp.');
    if (rec.type === 'CME' && !(rec.hours > 0)) return alert('Nhập số tiết CME của chứng nhận.');
    if (rec.type !== 'CME') rec.hours = 0;
    if (!Array.isArray(m.trainings)) m.trainings = [];
    const i = m.trainings.findIndex(x => x.id === rec.id);
    if (i >= 0) m.trainings[i] = rec; else m.trainings.push(rec);
    this.saveData();
    this.render();
    this.openTrainingModal(m.id);
  };

  P.deleteTraining = function (staffId, trainingId) {
    const m = (this.data.staff || []).find(s => s.id === staffId);
    if (!m || !confirm('Xóa chứng nhận này?')) return;
    m.trainings = (m.trainings || []).filter(x => x.id !== trainingId);
    this.saveData();
    this.render();
    this.openTrainingModal(m.id);
  };

  P.openCmeConfigModal = function () {
    if (!isAdmin(this)) return;
    const c = cmeConfig(this);
    this.showModal(`
      <form onsubmit="event.preventDefault(); radOpsApp.saveCmeConfig()" class="p-5 space-y-2.5 text-xs">
        <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">Quy định đào tạo liên tục (CME)</h3>
        <div class="grid grid-cols-3 gap-2">
          <div><label class="${LABEL}">Chu kỳ (năm)</label><input type="number" id="cme-years" min="1" max="10" value="${c.cycleYears}" class="${INPUT}"></div>
          <div><label class="${LABEL}">Tiết / chu kỳ</label><input type="number" id="cme-cycle" min="0" value="${c.cycleHours}" class="${INPUT}"></div>
          <div><label class="${LABEL}">Chỉ tiêu / năm</label><input type="number" id="cme-year" min="0" value="${c.yearHours}" class="${INPUT}"></div>
        </div>
        <div><label class="${LABEL}">Căn cứ</label><input id="cme-basis" value="${esc(c.legalBasis || '')}" class="${INPUT}"></div>
        <p class="text-[10.5px] text-slate-500">Mặc định 120 tiết / 5 năm theo Luật KB,CB 2023 và Thông tư 32/2023/TT-BYT; chỉ tiêu năm 24 tiết là chia đều để nhắc sớm. Đối chiếu quy chế nội bộ của Bệnh viện và chỉnh nếu khác.</p>
        <div class="flex justify-end gap-2"><button type="button" onclick="radOpsApp.closeModal()" class="bg-slate-100 dark:bg-slate-700 font-bold py-2 px-3 rounded-xl">Hủy</button><button class="bg-blue-600 text-white font-bold py-2 px-4 rounded-xl">Lưu</button></div>
      </form>`, 'max-w-md');
  };
  P.saveCmeConfig = function () {
    const n = (id) => parseFloat(document.getElementById(id)?.value) || 0;
    this.data.hospital.cmeConfig = { cycleYears: Math.max(1, n('cme-years')), cycleHours: n('cme-cycle'), yearHours: n('cme-year'),
      legalBasis: (document.getElementById('cme-basis')?.value || '').trim() };
    this.saveData();
    this.closeModal();
    this.render();
  };

  P.broadcastCmeReminder = function (year) {
    if (!isAdmin(this)) return;
    const short = (this.data.staff || []).filter(cmeApplies).map(m => ({ m, st: cmeStatus(this, m, year) })).filter(x => !x.st.yearOk);
    if (!short.length) return alert('Tất cả đã đủ số tiết CME năm ' + year + '.');
    if (!confirm('Phát thông báo nhắc ' + short.length + ' người chưa đủ CME năm ' + year + ' tới toàn khoa?')) return;
    const u = me(this);
    if (!Array.isArray(this.data.broadcastNotices)) this.data.broadcastNotices = [];
    this.data.broadcastNotices.unshift({
      id: uid('BC'), active: true, level: 'warning', type: 'cme_reminder',
      title: 'Nhắc hoàn thành đào tạo liên tục (CME) năm ' + year,
      message: 'Chỉ tiêu năm: ' + cmeConfig(this).yearHours + ' tiết. Chưa đủ: ' + short.map(x => x.m.name + ' (' + x.st.yearHours + ' tiết)').join(', ') + '. Đề nghị đăng ký khóa học và cập nhật chứng nhận vào mục Nhân sự → Đào tạo & CME.',
      sender: u ? u.name : 'Lãnh đạo Khoa', senderRole: (this.getCurrentUserRole() || {}).title || '',
      createdAt: nowStamp()
    });
    this.saveData();
    this.render();
  };
})();
