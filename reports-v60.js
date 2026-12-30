// =============================================================================
// CĐHA VPI v6.0 — IN ẤN & BÁO CÁO (reports-v60.js)
//  - Khung văn bản A4 dùng chung (thể thức NĐ 30/2020): tên đơn vị, người ký LẤY TỪ CÀI ĐẶT
//  - Mọi số liệu tính từ dữ liệu thật; bỏ các câu kết luận/số liệu viết cứng của bản cũ
//    ("100% hợp lệ", "100% khớp", liều 0.08 mSv, "14 thiết bị ổn định", định mức 500 ca…)
//  - Biên bản điều chuyển: in qua cửa sổ riêng (bản cũ in ra trang trắng)
//  - Biên bản kiểm kê: in đúng kết quả đối soát từng tài sản của đợt kiểm kê
// Nạp SAU layout-v59.js, TRƯỚC update-v55.js
// =============================================================================
(function () {
  'use strict';
  if (typeof RadOpsApp === 'undefined' || !window.VpiSec) return;
  const P = RadOpsApp.prototype;
  const S = window.VpiSec;
  const esc = S.esc;
  const fmtD = (v) => v ? S.formatDateVN(String(v).split(' ')[0].split('T')[0]) : '';
  const num = (v) => (v === undefined || v === null || v === '' || isNaN(parseFloat(v))) ? null : parseFloat(v);

  function org(app) {
    const h = app.data.hospital || {};
    return {
      legal: h.legalName || '', name: h.name || 'Bệnh viện', dept: h.department || 'Khoa Chẩn đoán hình ảnh',
      officer: h.officer || '', officerTitle: h.officerTitle || 'Kỹ thuật viên trưởng',
      head: h.headOfDept || '', headTitle: h.headOfDeptTitle || 'Lãnh đạo khoa',
      place: h.city || 'Vĩnh Phúc'
    };
  }

  // ---------------------------------------------------------------------------
  // KHUNG VĂN BẢN A4 DÙNG CHUNG — mở cửa sổ riêng và in
  // ---------------------------------------------------------------------------
  P.printA4 = function (opts) {
    const w = window.open('', '_blank');
    if (!w) { alert('Trình duyệt đang chặn cửa sổ in. Hãy cho phép cửa sổ bật lên (pop-up) cho trang này rồi bấm In lại.'); return false; }
    w.document.open();
    w.document.write(this.buildA4Html(opts, 'print'));
    w.document.close();
    return true;
  };

  // Tải văn bản về máy dạng file Word (.doc) — mở được bằng Microsoft Word / WPS
  P.exportA4Word = function (opts, fileName) {
    const html = this.buildA4Html(opts, 'word');
    const blob = new Blob(['﻿', html], { type: 'application/msword' });
    downloadBlob(blob, (fileName || opts.docTitle || opts.title || 'van-ban').replace(/[\\/:*?"<>|]+/g, '-') + '.doc');
  };
  // Tải bảng dữ liệu dạng CSV (mở bằng Excel, giữ dấu tiếng Việt)
  P.exportCsv = function (rows, fileName) {
    const cell = (v) => { const s = v === undefined || v === null ? '' : String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = rows.map(r => r.map(cell).join(',')).join('\r\n');
    downloadBlob(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), String(fileName || 'du-lieu').replace(/[\\/:*?"<>|]+/g, '-') + '.csv');
  };
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  P.buildA4Html = function ({ title, subtitle, docNo, body, signers, landscape, docTitle }, mode) {
    const o = org(this);
    const now = new Date();
    const word = mode === 'word';
    const sig = (signers || []).map(s => `
      <div class="sig">
        <div class="sig-t">${esc(s.title || '')}</div>
        <div class="sig-n">${esc(s.note || '(Ký, ghi rõ họ tên)')}</div>
        <div class="sig-img">${S.safeImg(s.image) ? `<img src="${S.safeImg(s.image)}" alt="Chữ ký">` : ''}</div>
        <div class="sig-name">${esc(s.name || '')}</div>
      </div>`).join('');
    const sigWord = (signers || []).length ? `<table style="width:100%;border:none;margin-top:22px"><tr>${(signers || []).map(s => `<td style="border:none;text-align:center;vertical-align:top;width:${Math.floor(100 / signers.length)}%">
        <b style="text-transform:uppercase">${esc(s.title || '')}</b><br><i>${esc(s.note || '(Ký, ghi rõ họ tên)')}</i><br>${S.safeImg(s.image) ? `<img src="${S.safeImg(s.image)}" width="150" height="55">` : '<br><br><br>'}<br><b>${esc(s.name || '')}</b></td>`).join('')}</tr></table>` : '';
    return (`<!DOCTYPE html><html lang="vi"${word ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"' : ''}><head><meta charset="utf-8">
<title>${esc(docTitle || title || 'Văn bản')}</title>
<style>
  @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 15mm 15mm 15mm 20mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.4; color: #000; margin: 0; padding: 12px; background: #fff; }
  .bar { position: sticky; top: 0; background: #f1f5f9; border-bottom: 1px solid #cbd5e1; padding: 8px; margin: -12px -12px 12px; display: flex; gap: 8px; justify-content: flex-end; font-family: Arial, sans-serif; }
  .bar button { font: 600 13px Arial, sans-serif; padding: 6px 14px; border-radius: 8px; border: 1px solid #94a3b8; background: #fff; cursor: pointer; }
  .bar button.p { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
  .hd { display: flex; justify-content: space-between; text-align: center; gap: 12px; }
  .hd > div { flex: 1; } .b { font-weight: bold; } .u { text-transform: uppercase; }
  .ln { width: 110px; border-top: 1px solid #000; margin: 3px auto 0; }
  .no { font-size: 11pt; margin-top: 4px; } .dt { font-style: italic; margin-top: 6px; }
  h1 { text-align: center; font-size: 14pt; margin: 18px 0 2px; text-transform: uppercase; }
  .sub { text-align: center; font-style: italic; margin-bottom: 12px; }
  h2 { font-size: 12pt; margin: 14px 0 6px; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 10px; font-size: 10.5pt; page-break-inside: auto; }
  tr { page-break-inside: avoid; }
  th, td { border: 1px solid #000; padding: 4px 5px; vertical-align: top; }
  th { background: #eef2f7; text-align: center; font-weight: bold; }
  td.c { text-align: center; } td.r { text-align: right; } td.m { font-family: 'Courier New', monospace; }
  ul { margin: 4px 0 8px 20px; padding: 0; } li { margin: 2px 0; }
  .muted { color: #444; font-size: 10pt; }
  .sigs { display: flex; justify-content: space-around; margin-top: 22px; page-break-inside: avoid; text-align: center; }
  .sig { flex: 1; padding: 0 6px; } .sig-t { font-weight: bold; text-transform: uppercase; font-size: 11pt; }
  .sig-n { font-style: italic; font-size: 10pt; } .sig-img { height: 70px; display: flex; align-items: center; justify-content: center; }
  .sig-img img { max-height: 64px; max-width: 100%; } .sig-name { font-weight: bold; }
  @media print { .bar { display: none; } body { padding: 0; } }
</style></head><body>
${word ? '' : '<div class="bar"><button onclick="window.close()">Đóng</button><button class="p" onclick="window.print()">In văn bản</button></div>'}
${word ? `<table style="width:100%;border:none"><tr>
  <td style="border:none;text-align:center;width:45%">${o.legal ? `${esc(o.legal).toUpperCase()}<br>` : ''}<b>${esc(o.name).toUpperCase()}</b><br><b>${esc(o.dept).toUpperCase()}</b>${docNo ? `<br>Số: ${esc(docNo)}` : ''}</td>
  <td style="border:none;text-align:center"><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br><b>Độc lập - Tự do - Hạnh phúc</b><br><i>${esc(o.place)}, ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}</i></td></tr></table>` : `<div class="hd">
  <div>${o.legal ? `<div class="u">${esc(o.legal)}</div>` : ''}<div class="b u">${esc(o.name)}</div><div class="b u">${esc(o.dept)}</div><div class="ln"></div>${docNo ? `<div class="no">Số: ${esc(docNo)}</div>` : ''}</div>
  <div><div class="b u">Cộng hòa xã hội chủ nghĩa Việt Nam</div><div class="b">Độc lập - Tự do - Hạnh phúc</div><div class="ln"></div>
    <div class="dt">${esc(o.place)}, ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}</div></div>
</div>`}
<h1>${esc(title || '')}</h1>${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ''}
${body}
${word ? sigWord : (sig ? `<div class="sigs">${sig}</div>` : '')}
${word ? '' : `<script>window.addEventListener('load', function () { setTimeout(function () { window.print(); }, 400); });<\/script>`}
</body></html>`);
  };

  function defaultSigners(app, first) {
    const o = org(app);
    const me = app.getCurrentUser ? app.getCurrentUser() : null;
    return [
      { title: first || 'Người lập biểu', name: me ? me.name : '' },
      { title: o.officerTitle || 'Kỹ thuật viên trưởng', name: o.officer },
      { title: o.headTitle || 'Lãnh đạo khoa', name: o.head, note: '(Ký, ghi rõ họ tên)' }
    ];
  }

  // ---------------------------------------------------------------------------
  // TRUNG TÂM IN BÁO CÁO: năm chọn theo năm hiện tại (bản cũ cố định 2024–2027)
  // ---------------------------------------------------------------------------
  const origUniversal = P.openUniversalPrintModal;
  P.openUniversalPrintModal = function () {
    const r = origUniversal.apply(this, arguments);
    const y = new Date().getFullYear();
    const opts = [];
    for (let k = y - 5; k <= y + 1; k++) opts.push(`<option value="${k}" ${k === y ? 'selected' : ''}>Năm ${k}</option>`);
    ['print-input-quarter-year', 'print-input-year'].forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = opts.join(''); });
    return r;
  };

  function periodFilter(app, mode, forcedVal) {
    const today = app.getTodayDateString();
    const now = new Date(), cy = now.getFullYear(), cm = now.getMonth() + 1;
    const val = (id, d) => (document.getElementById(id) || {}).value || d;
    if (mode === 'today') return { label: 'Ngày ' + fmtD(today), fn: (d) => d === today };
    if (mode === 'day') { const t = forcedVal || val('print-input-date', today); return { label: 'Ngày ' + fmtD(t), fn: (d) => d === t }; }
    if (mode === 'month') { const t = forcedVal || val('print-input-month', cy + '-' + String(cm).padStart(2, '0')); const [y, m] = t.split('-'); return { label: `Tháng ${m} năm ${y}`, fn: (d) => !!d && String(d).startsWith(t) }; }
    if (mode === 'quarter') {
      const q = parseInt(val('print-input-quarter', Math.ceil(cm / 3)), 10), y = parseInt(val('print-input-quarter-year', cy), 10);
      return { label: `Quý ${['I', 'II', 'III', 'IV'][q - 1]} năm ${y}`, fn: (d) => { if (!d || !String(d).startsWith(String(y))) return false; const mm = parseInt(String(d).slice(5, 7), 10); return Math.ceil(mm / 3) === q; } };
    }
    if (mode === 'year') { const y = parseInt(val('print-input-year', cy), 10); return { label: 'Năm ' + y, fn: (d) => !!d && String(d).startsWith(String(y)) }; }
    return { label: 'Toàn bộ thời gian (lũy kế)', fn: () => true };
  }

  const ST_ASSET = { active: 'Tốt', warning: 'Cần bảo dưỡng', repair: 'Đang sửa chữa', standby: 'Dự phòng', pending_disposal: 'Chờ thanh lý', missing: 'Thiếu' };
  const ST_LOG = { normal: 'Ổn định', attention: 'Cần lưu ý', issue: 'Có sự cố' };

  P.executePrintDocument = function (forcedType, forcedMode, forcedVal) {
    const type = forcedType || ((document.querySelector('input[name="print-report-type"]:checked') || {}).value || 'daily_log');
    const mode = forcedMode || this.currentPrintPeriodMode || 'month';
    const pf = periodFilter(this, mode, forcedVal);
    const d = this.data;
    let title = '', body = '', signers = defaultSigners(this);

    if (type === 'daily_log') {
      title = 'Báo cáo nhật ký vận hành thiết bị';
      const logs = (d.deviceLogs || []).filter(l => pf.fn(l.date)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const V5 = window.VpiV5 || {};
      const entriesOf = (l) => V5.logEntriesOf ? V5.logEntriesOf(l) : [];
      let ca = 0, hours = 0, reports = 0, incidents = 0;
      const per = {};
      logs.forEach(l => {
        ca += parseInt(l.patientCount, 10) || 0; hours += parseFloat(l.operatingHours) || 0;
        const es = entriesOf(l); reports += es.length || 1;
        es.forEach(e => {
          if (e.type === 'incident') incidents++;
          (e.reporters || []).forEach(r => { const n = r.name || r.raw; if (!n) return; per[n] = per[n] || { ca: 0, lan: 0 }; per[n].ca += parseInt(e.patientCount, 10) || 0; per[n].lan++; });
        });
      });
      const staffRows = Object.entries(per).sort((a, b) => b[1].ca - a[1].ca);
      body = `
        <h2>1. Tổng hợp</h2>
        <ul><li>Số lượt chụp / chiếu / khám: <b>${ca.toLocaleString('vi-VN')} ca</b></li>
          <li>Tổng giờ máy vận hành: <b>${Math.round(hours * 10) / 10} giờ</b></li>
          <li>Số ngày-máy có nhật ký: <b>${logs.length}</b>; số lần báo cáo: <b>${reports}</b>; số báo cáo sự cố: <b>${incidents}</b></li></ul>
        <h2>2. Số ca theo nhân viên thực hiện</h2>
        <table><thead><tr><th style="width:36px">STT</th><th>Họ và tên</th><th style="width:110px">Số ca</th><th style="width:120px">Số lần báo cáo</th></tr></thead><tbody>
        ${staffRows.length ? staffRows.map(([n, v], i) => `<tr><td class="c">${i + 1}</td><td>${esc(n)}</td><td class="c">${v.ca}</td><td class="c">${v.lan}</td></tr>`).join('') : '<tr><td colspan="4" class="c"><i>Không có dữ liệu trong kỳ</i></td></tr>'}
        </tbody></table>
        <h2>3. Chi tiết nhật ký</h2>
        <table><thead><tr><th style="width:78px">Ngày</th><th>Thiết bị</th><th>Các lần báo cáo trong ngày</th><th style="width:48px">Số ca</th><th style="width:52px">Giờ</th><th style="width:70px">Tình trạng</th></tr></thead><tbody>
        ${logs.length ? logs.map(l => {
          const es = entriesOf(l);
          const lines = es.length ? es.map(e => e.type === 'incident'
            ? `<div>• ${esc(e.time || '')} <b>Sự cố:</b> ${esc(e.incidentDesc || '')}${e.incidentResult ? ' (' + esc(e.incidentResult) + ')' : ''}</div>`
            : `<div>• ${esc(e.shiftName || '')} ${esc(e.shiftStart || '')}–${esc(e.shiftEnd || '')}: ${e.patientCount || 0} ca — ${esc((e.reporters || []).map(r => r.name || r.raw).join(', '))}</div>`).join('')
            : esc(l.technician || '');
          return `<tr><td class="c">${fmtD(l.date)}</td><td>${esc(l.deviceName || '')}${l.heliumLevel != null && l.heliumLevel !== '' ? `<div class="muted">Heli: ${esc(l.heliumLevel)}%</div>` : ''}</td><td>${lines}</td><td class="c">${l.patientCount || 0}</td><td class="c">${l.operatingHours || 0}</td><td class="c">${ST_LOG[l.status] || ''}</td></tr>`;
        }).join('') : '<tr><td colspan="6" class="c"><i>Không có nhật ký trong kỳ</i></td></tr>'}
        </tbody></table>`;
    }

    else if (type === 'rewards') {
      title = 'Báo cáo thi đua khen thưởng – kỷ luật';
      const items = (d.rewardsAndDisciplines || []).filter(i => pf.fn(i.date));
      const cnt = (t) => items.filter(i => i.type === t).length;
      body = `
        <h2>1. Tổng hợp</h2>
        <ul><li>Khen thưởng: <b>${cnt('reward')}</b></li><li>Kỷ luật / nhắc nhở: <b>${cnt('discipline')}</b></li><li>Sự cố / suýt sai sót: <b>${cnt('incident')}</b></li></ul>
        <h2>2. Danh sách chi tiết</h2>
        <table><thead><tr><th style="width:36px">STT</th><th style="width:78px">Ngày</th><th style="width:90px">Loại</th><th>Nội dung</th><th style="width:130px">Cán bộ</th><th style="width:140px">Hình thức / Số QĐ</th></tr></thead><tbody>
        ${items.length ? items.map((it, i) => `<tr><td class="c">${i + 1}</td><td class="c">${fmtD(it.date)}</td><td class="c">${it.type === 'reward' ? 'Khen thưởng' : it.type === 'discipline' ? 'Kỷ luật' : 'Sự cố'}</td>
          <td><b>${esc(it.title || '')}</b><div class="muted">${esc(it.description || '')}</div></td><td>${esc(it.staffName || '')}</td><td>${esc(it.rewardOrPenalty || '')}${it.decisionNumber ? `<div class="muted">${esc(it.decisionNumber)}</div>` : ''}</td></tr>`).join('') : '<tr><td colspan="6" class="c"><i>Không có hồ sơ trong kỳ</i></td></tr>'}
        </tbody></table>`;
    }

    else if (type === 'inventory') {
      title = 'Bảng kê trang thiết bị, tài sản khoa';
      const assets = d.roomAssets || [];
      const by = {};
      assets.forEach(a => { by[a.status] = (by[a.status] || 0) + 1; });
      const sess = (d.assetInventorySessions || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const latest = sess[0];
      body = `
        <h2>1. Tổng hợp</h2>
        <ul><li>Số danh mục tài sản: <b>${assets.length}</b> (tổng số lượng ${assets.reduce((s, a) => s + (a.quantity || 1), 0)})</li>
          <li>Hiện trạng: ${Object.keys(ST_ASSET).filter(k => by[k]).map(k => `${ST_ASSET[k]} <b>${by[k]}</b>`).join('; ') || '—'}</li>
          <li>Đợt kiểm kê gần nhất: ${latest ? `${esc(latest.title || '')} (${fmtD(latest.date)}) — ${latest.intactCount ?? '—'}/${latest.totalAssets ?? '—'} đạt, thiếu ${latest.missingCount ?? 0}, cần xử lý ${latest.damagedCount ?? 0}` : 'chưa có'}</li></ul>
        <h2>2. Danh mục chi tiết</h2>
        <table><thead><tr><th style="width:32px">STT</th><th style="width:96px">Mã tài sản</th><th>Tên tài sản</th><th style="width:110px">Phòng</th><th style="width:40px">SL</th><th style="width:44px">ĐVT</th><th style="width:84px">Hiện trạng</th><th style="width:78px">Kiểm kê</th></tr></thead><tbody>
        ${assets.map((a, i) => `<tr><td class="c">${i + 1}</td><td class="m">${esc(a.assetCode || '')}</td><td><b>${esc(a.name || '')}</b><div class="muted">${esc([a.model, a.manufacturer, a.serial ? 'SN ' + a.serial : ''].filter(Boolean).join(' • '))}</div></td>
          <td>${esc(a.roomName || '')}</td><td class="c">${a.quantity || 1}</td><td class="c">${esc(a.unit || '')}</td><td class="c">${ST_ASSET[a.status] || esc(a.status || '')}</td><td class="c">${fmtD(a.lastInventoryDate) || '—'}</td></tr>`).join('')}
        </tbody></table>`;
    }

    else if (type === 'radiation') {
      title = 'Báo cáo an toàn bức xạ: liều kế cá nhân & chứng nhận đào tạo';
      const staff = d.staff || [];
      const certs = d.radiationCertificates || [];
      const certOf = (s) => certs.find(c => c.staffId === s.id) || certs.find(c => c.staffName && s.name && c.staffName.replace(/^.*\.\s*/, '') === s.name.replace(/^.*\.\s*/, ''));
      const rows = staff.filter(s => s.isTldMonitored !== false || certOf(s));
      const dose = (s) => { const x = s.tldDose2026 || {}; const q = [num(x.q1), num(x.q2), num(x.q3), num(x.q4)]; const has = q.some(v => v !== null); return { q, t: has ? Math.round(q.reduce((a, v) => a + (v || 0), 0) * 100) / 100 : null }; };
      const totals = rows.filter(s => s.isTldMonitored !== false).map(s => dose(s).t).filter(v => v !== null);
      const cValid = certs.filter(c => c.status === 'active').length, cDue = certs.filter(c => c.status === 'due_soon').length;
      const cBad = certs.length - cValid - cDue;
      body = `
        <h2>1. Tổng hợp</h2>
        <ul><li>Nhân viên đeo liều kế: <b>${staff.filter(s => s.isTldMonitored !== false).length}</b>; đã có số liệu đo: <b>${totals.length}</b></li>
          <li>Liều tổng năm cao nhất: <b>${totals.length ? Math.max(...totals).toFixed(2) + ' mSv' : 'chưa có số liệu'}</b>; số người vượt giới hạn 20 mSv/năm: <b>${totals.filter(t => t > 20).length}</b></li>
          <li>Chứng nhận đào tạo ATBX: còn hạn <b>${cValid}</b>, sắp hết hạn <b>${cDue}</b>, hết hạn / chưa có <b>${cBad}</b> (tổng ${certs.length})</li></ul>
        <h2>2. Chi tiết theo nhân viên</h2>
        <table><thead><tr><th style="width:30px">STT</th><th>Họ và tên</th><th style="width:76px">Mã TLD</th><th style="width:42px">Q1</th><th style="width:42px">Q2</th><th style="width:42px">Q3</th><th style="width:42px">Q4</th><th style="width:50px">Tổng (mSv)</th><th style="width:100px">Số chứng nhận</th><th style="width:72px">Hết hạn CN</th></tr></thead><tbody>
        ${rows.map((s, i) => { const x = dose(s); const c = certOf(s); const mon = s.isTldMonitored !== false;
          return `<tr><td class="c">${i + 1}</td><td><b>${esc(s.name)}</b><div class="muted">${esc(s.role || '')}</div></td><td class="m">${mon ? esc(s.tldCode || '—') : 'Miễn trừ'}</td>
            ${x.q.map(v => `<td class="c">${mon && v !== null ? v.toFixed(2) : '—'}</td>`).join('')}<td class="c"><b>${mon && x.t !== null ? x.t.toFixed(2) : '—'}</b></td>
            <td>${c && c.certNumber ? esc(c.certNumber) : '—'}</td><td class="c">${c ? (esc(c.nextTrainingDate || '') || fmtD(c.expiryDate) || '—') : '—'}</td></tr>`; }).join('')}
        </tbody></table>
        <div class="muted">Giới hạn liều nghề nghiệp: 20 mSv/năm (TT 19/2012/TT-BKHCN). "—": chưa có số liệu.</div>`;
    }

    else {
      title = 'Báo cáo bảo trì, sửa chữa thiết bị';
      const list = (d.maintenanceLogs || []).filter(m => pf.fn(m.dateReported || m.dateTime)).sort((a, b) => String(a.dateReported || '').localeCompare(String(b.dateReported || '')));
      const devs = d.devices || [];
      const dCnt = (f) => devs.filter(f).length;
      body = `
        <h2>1. Tổng hợp</h2>
        <ul><li>Số phiếu bảo trì / sửa chữa trong kỳ: <b>${list.length}</b> (hoàn thành ${list.filter(m => m.status === 'completed').length}, chưa hoàn thành ${list.filter(m => m.status !== 'completed').length})</li>
          <li>Hiện trạng ${devs.length} thiết bị tại thời điểm in: đang hoạt động <b>${dCnt(x => x.status === 'active')}</b>; cần xử lý <b>${dCnt(x => x.status === 'warning' || x.status === 'danger')}</b>; đang sửa chữa <b>${dCnt(x => x.status === 'repair')}</b>; đang điều chuyển <b>${dCnt(x => x.isTransferred)}</b></li></ul>
        <h2>2. Chi tiết</h2>
        <table><thead><tr><th style="width:30px">STT</th><th style="width:76px">Ngày</th><th>Thiết bị</th><th>Hiện tượng / nội dung</th><th>Xử lý / linh kiện thay</th><th style="width:110px">Thực hiện</th><th style="width:76px">Kết quả</th></tr></thead><tbody>
        ${list.length ? list.map((m, i) => `<tr><td class="c">${i + 1}</td><td class="c">${fmtD(m.dateReported)}</td><td><b>${esc(m.deviceName || '')}</b><div class="muted">${esc(m.room || '')}</div></td>
          <td>${esc(m.symptom || '')}</td><td>${esc(m.solution || '')}${m.partsReplaced ? `<div class="muted">Thay: ${esc(m.partsReplaced)}</div>` : ''}</td><td>${esc(m.technician || '')}</td>
          <td class="c">${m.status === 'completed' ? 'Hoàn thành' : m.status === 'in_progress' ? 'Đang xử lý' : 'Chờ xử lý'}</td></tr>`).join('') : '<tr><td colspan="7" class="c"><i>Không có phiếu trong kỳ</i></td></tr>'}
        </tbody></table>`;
    }

    this.printA4({ title, subtitle: 'Kỳ báo cáo: ' + pf.label, docNo: '……/BC-CĐHA', body, signers, docTitle: title });
  };

  // ---------------------------------------------------------------------------
  // ATBX → KIỂM ĐỊNH & GIẤY PHÉP: bản cũ VẼ CỨNG 4 máy với số GP / hạn cố định
  // ("112/GP-SKHCN hạn 20/03/2027", "CT Revolution 42 ngày"…) → nay lấy từ danh mục máy bức xạ
  // ---------------------------------------------------------------------------
  P.renderRadiationInspectionSubTab = function () {
    const role = this.getCurrentUserRole();
    const canManage = !!(role && (role.canManageLegal || role.canManagePermissions));
    const th = (this.data.hospital && this.data.hospital.thresholds) || {};
    const licDays = th.licenseDays || 45, insDays = th.inspectionDays || 30;
    const devs = (this.data.devices || []).filter(d => d.isRadiationMonitored !== false && (d.category === 'Bức xạ' || d.isRadiationMonitored === true));
    const L = (d) => (typeof d.licenseDaysLeft === 'number' && d.licenseDaysLeft < 9999) ? d.licenseDaysLeft : (d.licenseExpiry ? S.daysUntil(d.licenseExpiry) : null);
    const I = (d) => (typeof d.inspectionDaysLeft === 'number' && d.inspectionDaysLeft < 9999) ? d.inspectionDaysLeft : (d.inspectionExpiry ? S.daysUntil(d.inspectionExpiry) : null);
    const licDue = devs.filter(d => { const n = L(d); return n !== null && n <= licDays; });
    const insDue = devs.filter(d => { const n = I(d); return n !== null && n <= insDays; });
    const tone = (n, lim) => n === null ? 'text-slate-400' : n < 0 ? 'text-red-600' : n <= lim ? 'text-amber-600' : 'text-emerald-600';
    const pill = (d) => {
      const l = L(d), i = I(d);
      if ((l !== null && l < 0) || (i !== null && i < 0)) return ['Quá hạn', 'bg-red-600 text-white'];
      if ((l !== null && l <= licDays) || (i !== null && i <= insDays)) return ['Sắp đến hạn', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'];
      if (l === null && i === null) return ['Chưa có hồ sơ', 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'];
      return ['Còn hạn', 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'];
    };
    const nearest = (arr, f) => arr.slice().sort((a, b) => f(a) - f(b))[0];
    const tile = (title, n, note, cls) => `
      <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3">
        <div class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">${title}</div>
        <div class="text-lg font-black leading-tight mt-1 ${n ? cls : 'text-emerald-600'}">${n} <span class="text-[11px] font-bold">${n ? 'cần xử lý' : 'đều còn hạn'}</span></div>
        <div class="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">${note}</div>
      </div>`;
    const nL = nearest(licDue, L), nI = nearest(insDue, I);

    const card = (d) => {
      const l = L(d), i = I(d), p = pill(d);
      const comps = d.components && typeof d.components === 'object' ? Object.values(d.components).filter(c => c && typeof c === 'object').slice(0, 2) : [];
      return `
        <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">${esc(d.name || '')}</div>
              <div class="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">${esc(d.room || '')} • ${esc(d.model || '')}${d.serialNumber ? ' • SN ' + esc(d.serialNumber) : ''}</div>
            </div>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${p[1]}">${p[0]}</span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-[10.5px]">
            <div class="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-2">
              <div class="text-slate-400">Giấy phép bức xạ</div>
              <div class="font-bold text-slate-800 dark:text-slate-200 truncate">${esc(d.licenseNumber || '—')}</div>
              <div>Hạn ${esc(fmtD(d.licenseExpiry) || '—')} <span class="font-semibold ${tone(l, licDays)}">${l !== null ? '(' + S.daysLabel(l) + ')' : ''}</span></div>
            </div>
            <div class="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-2">
              <div class="text-slate-400">Kiểm định</div>
              <div class="font-bold text-slate-800 dark:text-slate-200 truncate">${esc(d.inspectionNumber || '—')}</div>
              <div>Hạn ${esc(fmtD(d.inspectionExpiry) || '—')} <span class="font-semibold ${tone(i, insDays)}">${i !== null ? '(' + S.daysLabel(i) + ')' : ''}</span></div>
            </div>
          </div>
          ${d.kvMa || comps.length ? `<div class="text-[10.5px] text-slate-600 dark:text-slate-300">${d.kvMa ? `<span class="font-mono font-bold text-amber-700 dark:text-amber-300">${esc(d.kvMa)}</span>` : ''}${comps.map(c => ` • ${esc(c.name || '')}${c.serial ? ' (SN ' + esc(c.serial) + ')' : ''}`).join('')}</div>` : ''}
          <div class="flex gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-700">
            <button onclick="radOpsApp.openDeviceDetailModal('${esc(d.id)}')" class="flex-1 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold">Hồ sơ máy</button>
            <button onclick="radOpsApp.openDossierModal('${esc(d.id)}')" class="flex-1 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold">Hồ sơ gia hạn GP</button>
            ${canManage ? `<button onclick="radOpsApp.openScheduleInspectionModal('${esc(d.id)}')" class="flex-1 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold">Lịch kiểm định</button>` : ''}
          </div>
        </div>`;
    };

    return `
      <div class="space-y-3 animate-fadeIn">
        <div class="grid grid-cols-2 gap-2">
          ${tile('Kiểm định máy', insDue.length, nI ? esc(nI.name) + ' — ' + S.daysLabel(I(nI)) : 'Ngưỡng cảnh báo ' + insDays + ' ngày', 'text-red-600')}
          ${tile('Giấy phép bức xạ', licDue.length, nL ? esc(nL.name) + ' — ' + S.daysLabel(L(nL)) : 'Nộp gia hạn trước ' + licDays + ' ngày (NĐ 142/2020)', 'text-amber-600')}
        </div>
        <div class="flex items-center justify-between gap-2">
          <div class="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">${devs.length} thiết bị bức xạ đang kiểm soát</div>
          ${canManage ? `<button onclick="radOpsApp.openManageRadiationDevicesModal()" class="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold flex items-center gap-1"><i data-lucide="sliders" class="w-3.5 h-3.5"></i>Thêm / bớt máy</button>` : ''}
        </div>
        ${devs.length ? `<div class="grid grid-cols-1 md:grid-cols-2 gap-2">${devs.slice().sort((a, b) => Math.min(L(a) ?? 1e9, I(a) ?? 1e9) - Math.min(L(b) ?? 1e9, I(b) ?? 1e9)).map(card).join('')}</div>`
          : '<div class="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-400">Chưa có thiết bị bức xạ trong danh mục.</div>'}
        <p class="text-[10.5px] text-slate-400">Sửa số giấy phép, hạn kiểm định tại hồ sơ từng máy (TB & Tài sản → sửa máy). Trang này tự cập nhật theo dữ liệu.</p>
      </div>`;
  };
  // ---------------------------------------------------------------------------
  // HỒ SƠ GIA HẠN GIẤY PHÉP: bản cũ cố định "máy CT – còn 42 ngày", tích sẵn đủ giấy tờ,
  // nút "Tải bộ hồ sơ" chỉ hiện thông báo → nay theo từng máy, danh mục tự tích & lưu, in được
  // ---------------------------------------------------------------------------
  const DOSSIER_ITEMS = [
    'Đơn đề nghị gia hạn giấy phép tiến hành công việc bức xạ (mẫu theo NĐ 142/2020/NĐ-CP)',
    'Báo cáo đánh giá an toàn bức xạ của cơ sở',
    'Giấy chứng nhận kiểm định thiết bị còn hiệu lực',
    'Chứng chỉ / giấy chứng nhận đào tạo ATBX của người phụ trách và nhân viên bức xạ',
    'Kết quả đo liều kế cá nhân các kỳ gần nhất',
    'Biên bản đo kiểm xạ khu vực làm việc (che chắn phòng máy)',
    'Giấy phép đang có hiệu lực (bản sao)'
  ];
  P.openDossierModal = function (deviceId) {
    const devs = this.data.devices || [];
    const d = devs.find(x => x.id === deviceId) || devs.find(x => x.category === 'Bức xạ');
    if (!d) return alert('Chưa có thiết bị bức xạ.');
    const n = d.licenseExpiry ? S.daysUntil(d.licenseExpiry) : null;
    const th = (this.data.hospital && this.data.hospital.thresholds) || {};
    const lim = th.licenseDays || 45;
    const st = d.dossierChecklist || {};
    const done = DOSSIER_ITEMS.filter((_, i) => st[i]).length;
    const deadline = d.licenseExpiry ? new Date(S.parseDate(d.licenseExpiry).getTime() - lim * 86400000) : null;
    this.showModal(`
      <div class="p-5 space-y-3 text-xs">
        <div class="flex items-start justify-between gap-2">
          <div><div class="text-[10px] font-bold uppercase tracking-wide text-red-600">Gia hạn giấy phép bức xạ</div>
            <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">${esc(d.name)}</h3>
            <div class="text-[11px] text-slate-500">${esc(d.room || '')} • GP: ${esc(d.licenseNumber || '—')}</div></div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <div class="rounded-xl p-2.5 ${n !== null && n <= lim ? 'bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-200' : 'bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}">
          Giấy phép hết hạn: <b>${esc(fmtD(d.licenseExpiry) || 'chưa nhập')}</b>${n !== null ? ` (${S.daysLabel(n)})` : ''}.
          ${deadline ? `Hạn chót nộp hồ sơ gia hạn (trước ${lim} ngày): <b>${S.formatDateVN(deadline.toISOString().slice(0, 10))}</b>.` : ''}
        </div>
        <div class="flex items-center justify-between"><span class="font-bold text-slate-900 dark:text-white">Thành phần hồ sơ</span><span class="text-[11px] font-bold ${done === DOSSIER_ITEMS.length ? 'text-emerald-600' : 'text-amber-600'}">Đã có ${done}/${DOSSIER_ITEMS.length}</span></div>
        <div class="space-y-1.5">${DOSSIER_ITEMS.map((t, i) => `
          <label class="flex items-start gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 cursor-pointer">
            <input type="checkbox" ${st[i] ? 'checked' : ''} onchange="radOpsApp.toggleDossierItem('${esc(d.id)}', ${i}, this.checked)" class="mt-0.5">
            <span class="text-slate-700 dark:text-slate-200">${i + 1}. ${esc(t)}</span></label>`).join('')}</div>
        <p class="text-[10.5px] text-slate-400">Tích vào giấy tờ đã chuẩn bị xong — trạng thái được lưu theo từng máy. Đối chiếu thành phần hồ sơ với quy định hiện hành trước khi nộp.</p>
        <div class="flex gap-2">
          <button onclick="radOpsApp.closeModal()" class="flex-1 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold">Đóng</button>
          <button onclick="radOpsApp.printDossierChecklist('${esc(d.id)}')" class="flex-1 py-2 rounded-xl bg-blue-600 text-white font-bold flex items-center justify-center gap-1"><i data-lucide="printer" class="w-4 h-4"></i>In danh mục hồ sơ</button>
        </div>
      </div>`, 'max-w-lg');
  };
  P.toggleDossierItem = function (deviceId, i, on) {
    const d = (this.data.devices || []).find(x => x.id === deviceId);
    if (!d) return;
    d.dossierChecklist = Object.assign({}, d.dossierChecklist || {}, { [i]: !!on });
    this.saveData();
    this.openDossierModal(deviceId);
  };
  P.printDossierChecklist = function (deviceId) {
    const d = (this.data.devices || []).find(x => x.id === deviceId);
    if (!d) return;
    const st = d.dossierChecklist || {};
    const body = `
      <p>Thiết bị: <b>${esc(d.name)}</b> — Model ${esc(d.model || '')}, SN ${esc(d.serialNumber || '')}, đặt tại ${esc(d.room || '')}.</p>
      <p>Giấy phép hiện có: <b>${esc(d.licenseNumber || '—')}</b>, cơ quan cấp: ${esc(d.licenseAuthority || '—')}, hết hạn ngày <b>${esc(fmtD(d.licenseExpiry) || '—')}</b>.</p>
      <table><thead><tr><th style="width:36px">STT</th><th>Thành phần hồ sơ</th><th style="width:90px">Tình trạng</th><th style="width:120px">Ghi chú</th></tr></thead><tbody>
      ${DOSSIER_ITEMS.map((t, i) => `<tr><td class="c">${i + 1}</td><td>${esc(t)}</td><td class="c">${st[i] ? 'Đã có' : 'Chưa có'}</td><td></td></tr>`).join('')}
      </tbody></table>`;
    this.printA4({ title: 'Danh mục hồ sơ đề nghị gia hạn giấy phép bức xạ', subtitle: d.name, docNo: '……/CĐHA', body,
      docTitle: 'Hồ sơ gia hạn GP - ' + d.name, signers: defaultSigners(this, 'Người lập') });
  };
  P.exportDossierPackage = function () { alert('Chọn "In danh mục hồ sơ" trong hồ sơ gia hạn của từng máy.'); };

  // ---------------------------------------------------------------------------
  // PHIẾU BÁO HỎNG: lưu đúng mã máy & phòng; mã phiếu theo ngày + số thứ tự (bản cũ: 3 số ngẫu nhiên, dễ trùng)
  // ---------------------------------------------------------------------------
  P.submitWorkOrder = function (e) {
    if (e && e.preventDefault) e.preventDefault();
    const name = (document.getElementById('wo-device') || {}).value || '';
    const dev = (this.data.devices || []).find(x => x.name === name);
    const today = this.getTodayDateString();
    const list = this.data.maintenanceLogs || (this.data.maintenanceLogs = []);
    const prefix = 'SC-' + today.replace(/-/g, '') + '-';
    const seq = list.filter(m => String(m.ticketCode || '').startsWith(prefix)).length + 1;
    const ticket = {
      id: 'BT-' + Date.now(), ticketCode: prefix + String(seq).padStart(2, '0'),
      deviceId: dev ? dev.id : '', deviceName: name, room: dev ? dev.room : '',
      reportedBy: (document.getElementById('wo-reporter') || {}).value || '',
      dateReported: today, priority: (document.getElementById('wo-priority') || {}).value || 'Trung bình',
      symptom: (document.getElementById('wo-symptom') || {}).value || '',
      status: 'in_progress', technician: 'Chờ phân công'
    };
    if (!ticket.symptom.trim()) return alert('Nhập mô tả lỗi.');
    list.unshift(ticket);
    this.saveData();
    this.closeModal();
    alert('Đã gửi phiếu báo hỏng. Mã phiếu: ' + ticket.ticketCode);
    this.switchTab('maintenance');
  };

  // Nút cũ "Xem biên bản GCN" gọi hàm chưa từng tồn tại → mở hồ sơ máy
  if (typeof P.openInspectionCertModal !== 'function') {
    P.openInspectionCertModal = function (id) { return this.openDeviceDetailModal(id); };
  }

  // Nút "In báo cáo A4" ở Tổng quan gọi hàm này nhưng bản cũ CHƯA từng định nghĩa → bấm không có tác dụng
  if (typeof P.openPrintReportModal !== 'function') {
    P.openPrintReportModal = function () { return this.openUniversalPrintModal('daily_log'); };
  }

  // ---------------------------------------------------------------------------
  // BIÊN BẢN KIỂM KÊ: in đúng kết quả đối soát của đợt kiểm kê
  // ---------------------------------------------------------------------------
  P.printRoomInventorySheet = function (roomId, sessionId) {
    const d = this.data;
    const rooms = d.rooms || [];
    const sess = sessionId ? (d.assetInventorySessions || []).find(s => s.id === sessionId) : null;
    const room = rooms.find(r => r.id === (roomId || (sess && sess.roomId)) || r.name === roomId) || null;
    const roomName = room ? room.name : (sess ? sess.roomName : 'Toàn khoa');
    const assets = (d.roomAssets || []).filter(a => !room || a.roomId === room.id || a.roomName === room.name);
    const RES = { active: 'Đủ – tốt', warning: 'Cần bảo dưỡng', repair: 'Hỏng / sửa chữa', missing: 'Thiếu' };
    const results = sess && Array.isArray(sess.results) ? sess.results : null;

    let rowsHtml, summary, members;
    if (results) {
      rowsHtml = results.map((r, i) => `<tr><td class="c">${i + 1}</td><td class="m">${esc(r.assetCode || '')}</td><td><b>${esc(r.name || '')}</b><div class="muted">${esc([r.model, r.serial ? 'SN ' + r.serial : ''].filter(Boolean).join(' • '))}</div></td>
        <td class="c">${esc(r.unit || '')}</td><td class="c">${r.qtyBook || 1}</td><td class="c">${r.result === 'missing' ? 0 : (r.qtyBook || 1)}</td><td class="c">${RES[r.result] || ''}</td><td>${esc(r.note || '')}</td></tr>`).join('');
      summary = `<ul><li>Tổng số tài sản kiểm kê: <b>${sess.totalAssets}</b>; đủ – tốt: <b>${sess.intactCount}</b>; cần bảo dưỡng / hỏng: <b>${sess.damagedCount || 0}</b>; thiếu: <b>${sess.missingCount || 0}</b></li>
        <li>Kết luận: ${esc(sess.conclusion || '')}</li></ul>`;
    } else {
      // Chưa có kết quả từng tài sản → PHIẾU KIỂM KÊ để đoàn điền tay (không tự ghi "khớp 100%")
      rowsHtml = assets.map((a, i) => `<tr><td class="c">${i + 1}</td><td class="m">${esc(a.assetCode || '')}</td><td><b>${esc(a.name || '')}</b><div class="muted">${esc([a.model, a.serial ? 'SN ' + a.serial : ''].filter(Boolean).join(' • '))}</div></td>
        <td class="c">${esc(a.unit || '')}</td><td class="c">${a.quantity || 1}</td><td></td><td></td><td></td></tr>`).join('');
      summary = sess
        ? `<ul><li>Đợt kiểm kê ngày ${fmtD(sess.date)}: ${sess.intactCount ?? '—'}/${sess.totalAssets ?? '—'} đạt, thiếu ${sess.missingCount ?? 0}, cần xử lý ${sess.damagedCount ?? 0}.</li><li>Kết luận: ${esc(sess.conclusion || '')}</li>
           <li class="muted">Đợt kiểm kê này được lập ở bản cũ nên không lưu kết quả từng tài sản; cột thực tế để trống.</li></ul>`
        : `<p>Kết luận của Đoàn kiểm kê: ……………………………………………………………………………………………………………</p>`;
    }
    members = sess
      ? `<ul><li>Chủ trì: <b>${esc(sess.leadAuditor || '')}</b></li><li>Đại diện phòng VT-TBYT: <b>${esc(sess.hospitalRepresentative || '……………………………')}</b></li><li>Lãnh đạo khoa: <b>${esc(sess.departmentHead || '')}</b></li></ul>`
      : `<ul><li>Chủ trì: ……………………………………</li><li>Đại diện phòng VT-TBYT: ……………………………………</li><li>Lãnh đạo khoa: ……………………………………</li></ul>`;

    const body = `
      <p>Địa điểm kiểm kê: <b>${esc(roomName)}</b>. Thời gian: ${sess ? 'ngày ' + fmtD(sess.date) : '…… giờ …… ngày …… / …… / ……'}.</p>
      <h2>1. Thành phần đoàn kiểm kê</h2>${members}
      <h2>2. Kết quả đối soát</h2>
      <table><thead><tr><th style="width:30px">STT</th><th style="width:96px">Mã tài sản</th><th>Tên tài sản</th><th style="width:42px">ĐVT</th><th style="width:46px">SL sổ</th><th style="width:50px">SL thực tế</th><th style="width:92px">Hiện trạng</th><th style="width:110px">Ghi chú</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="8" class="c"><i>Không có tài sản</i></td></tr>'}</tbody></table>
      <h2>3. Tổng hợp & kết luận</h2>${summary}
      <p class="muted">Biên bản lập thành 03 bản: 01 bản lưu tại khoa, 01 bản gửi Phòng VT-TBYT, 01 bản gửi Hội đồng kiểm kê bệnh viện.</p>`;
    const o = org(this);
    this.printA4({
      title: results || sess ? 'Biên bản kiểm kê tài sản' : 'Phiếu kiểm kê tài sản', subtitle: sess ? sess.title : roomName,
      docNo: '……/BB-KK', body, docTitle: 'Kiểm kê - ' + roomName,
      signers: [
        { title: 'Chủ trì kiểm kê', name: sess ? String(sess.leadAuditor || '').replace(/\s*\(.*\)$/, '') : '' },
        { title: 'Đại diện P. VT-TBYT', name: sess ? String(sess.hospitalRepresentative || '').replace(/\s*\(.*\)$/, '') : '' },
        { title: o.headTitle, name: sess ? String(sess.departmentHead || '').replace(/\s*\(.*\)$/, '') : o.head }
      ]
    });
  };
  P.printAllRoomsInventoryReport = function () { this.printRoomInventorySheet(null, null); };

  // ---------------------------------------------------------------------------
  // BIÊN BẢN BÀN GIAO & ĐIỀU CHUYỂN: in qua cửa sổ riêng
  // ---------------------------------------------------------------------------
  P.printTransferReceipt = function (transferId) {
    const tr = (this.data.transfers || []).find(t => t.id === transferId);
    if (!tr) return;
    const dev = (this.data.devices || []).find(x => x.id === tr.deviceId);
    const [dPart, tPart] = String(tr.transferDate || '').replace('T', ' ').split(' ');
    const comps = Array.isArray(tr.transferredComponents) ? tr.transferredComponents : [];
    const typeText = tr.type === 'in' ? 'Tiếp nhận thiết bị' : tr.type === 'internal' ? 'Điều chuyển nội bộ' : 'Điều chuyển thiết bị đi';
    const row = (k, v) => `<tr><td style="width:34%"><b>${k}</b></td><td>${v}</td></tr>`;
    const body = `
      <p>Hôm nay, ${tPart ? 'hồi <b>' + esc(tPart) + '</b> ' : ''}ngày <b>${fmtD(dPart) || '……/……/……'}</b>, chúng tôi gồm:</p>
      <h2>A. Bên giao</h2>
      <ul><li>Ông/Bà: <b>${esc(tr.fromPerson || '')}</b> — Chức vụ: ${esc(tr.fromPersonRole || '')}</li><li>Đơn vị: ${esc(tr.fromDept || '')}${tr.fromRoom ? ' — ' + esc(tr.fromRoom) : ''}</li></ul>
      <h2>B. Bên nhận</h2>
      <ul><li>Ông/Bà: <b>${esc(tr.toPerson || '')}</b> — Chức vụ: ${esc(tr.toPersonRole || '')}</li><li>Đơn vị: ${esc(tr.toDept || '')}${tr.toRoom ? ' — ' + esc(tr.toRoom) : ''}</li></ul>
      <p>Cùng thống nhất bàn giao thiết bị với nội dung sau (${typeText.toLowerCase()}):</p>
      <table><tbody>
        ${row('Tên thiết bị', '<b>' + esc(tr.deviceName || (dev && dev.name) || '') + '</b>')}
        ${row('Mã quản lý', esc((dev && dev.code) || tr.deviceId || ''))}
        ${row('Model', esc(tr.deviceModel || (dev && dev.model) || ''))}
        ${row('Số serial', esc(tr.deviceSerial || (dev && dev.serialNumber) || ''))}
        ${row('Lý do', esc(tr.reason || ''))}
        ${row('Tình trạng kỹ thuật khi giao', esc(tr.condition || ''))}
        ${row('Phụ kiện, tài liệu kèm theo', esc(tr.accessories || '—'))}
        ${row('Dự kiến hoàn trả', fmtD(tr.expectedReturnDate) || '—')}
      </tbody></table>
      ${comps.length ? `<h2>Linh kiện / đầu dò bàn giao kèm theo</h2><table><thead><tr><th style="width:30px">STT</th><th>Tên</th><th>Model</th><th>Serial</th></tr></thead><tbody>
        ${comps.map((c, i) => `<tr><td class="c">${i + 1}</td><td>${esc(c.name || '')}</td><td>${esc(c.model || '')}</td><td class="m">${esc(c.serial || '')}</td></tr>`).join('')}</tbody></table>` : ''}
      <h2>Trách nhiệm</h2>
      <p>1. Bên nhận chịu trách nhiệm bảo quản, vận hành đúng hướng dẫn của nhà sản xuất và quy định an toàn bức xạ (đối với thiết bị bức xạ).</p>
      <p>2. Khi có sự cố hoặc hết thời gian sử dụng, bên nhận thông báo cho Khoa CĐHA và Phòng VT-TBYT để xử lý hoặc hoàn trả.</p>
      ${tr.status === 'returned' || tr.returnDate ? `<p><b>Đã hoàn trả</b> ngày ${fmtD(tr.returnDate)}${tr.returnReceiver ? ', người nhận lại: ' + esc(tr.returnReceiver) : ''}.</p>` : ''}
      <p class="muted">Biên bản lập thành 02 bản có giá trị như nhau, mỗi bên giữ 01 bản.</p>`;
    this.printA4({
      title: 'Biên bản bàn giao và điều chuyển thiết bị y tế', subtitle: typeText,
      docNo: (tr.code || '') + '/BB-ĐCTB', body, docTitle: 'Biên bản ' + (tr.code || ''),
      signers: [
        { title: 'Đại diện bên giao', name: tr.fromPerson, image: tr.fromSignature || '' },
        { title: 'Đại diện bên nhận', name: tr.toPerson, image: tr.toSignature || '' }
      ]
    });
  };

  // Hộp thoại xem biên bản: nút "In Biên Bản (A4)" in qua cửa sổ riêng (bản cũ in ra trang trắng)
  const origView = P.viewTransferReceipt;
  P.viewTransferReceipt = function (transferId) {
    const r = origView.apply(this, arguments);
    const box = document.getElementById('modal-container');
    if (box) {
      const btn = Array.from(box.querySelectorAll('button')).find(b => /In Biên Bản/i.test(b.textContent || ''));
      if (btn) btn.setAttribute('onclick', `radOpsApp.printTransferReceipt('${String(transferId).replace(/'/g, '')}')`);
      // Ngày hiển thị theo dạng dd/mm/yyyy
      const tr = (this.data.transfers || []).find(t => t.id === transferId);
      if (tr && tr.transferDate) {
        const iso = String(tr.transferDate).split(' ')[0];
        box.querySelectorAll('strong, div').forEach(el => { if (el.children.length === 0 && el.textContent.includes(iso)) el.textContent = el.textContent.split(iso).join(fmtD(iso)); });
      }
    }
    return r;
  };

  // v6.0.1: Xóa 2 biên bản điều chuyển MẪU của bản cũ (dữ liệu giả: DC-VPI-001 gắn nhầm siêu âm vào máy MRI,
  // DC-VPI-002 người nhận giả). Nhận diện chặt bằng cả mã nội bộ + tên người nhận mẫu, chỉ tài khoản quản trị thực hiện.
  const DEMO_TRANSFERS = { 'DC-2026-001': 'BS. Nguyễn Thị Mai', 'DC-2026-002': 'BS. Lê Hoàng Nam' };
  function purgeDemoTransfers(app) {
    const list = app.data && app.data.transfers;
    if (!Array.isArray(list) || !list.length) return false;
    const keep = list.filter(t => !(t && DEMO_TRANSFERS[t.id] && t.toPerson === DEMO_TRANSFERS[t.id]));
    if (keep.length === list.length) return false;
    app.data.transfers = keep;
    (app.data.devices || []).forEach(d => {
      if (d && /^DC-VPI-00[12]$/.test(d.transferCode || '') && !keep.some(t => t.code === d.transferCode)) {
        d.transferCode = null; d.isTransferred = false; d.transferredTo = null;
      }
    });
    return true;
  }
  // v6.0.1: Đổi tên đơn vị "Bệnh viện Quốc tế Vĩnh Phúc" → "Bệnh viện Vĩnh Phúc VPI" trong phần Cài đặt đã lưu trên máy chủ
  function renameHospital(app) {
    const h = app.data && app.data.hospital;
    if (!h || typeof h !== 'object') return false;
    const fix = (s) => s
      .replace(/(Bệnh viện|BV)\s+(Đa khoa\s+)?Quốc tế Vĩnh Phúc(\s*\(VPI\))?/g, '$1 Vĩnh Phúc VPI')
      .replace(/(BỆNH VIỆN|BV)\s+(ĐA KHOA\s+)?QUỐC TẾ VĨNH PHÚC(\s*\(VPI\))?/g, '$1 VĨNH PHÚC VPI');
    let changed = false;
    Object.keys(h).forEach(k => { if (typeof h[k] === 'string') { const v = fix(h[k]); if (v !== h[k]) { h[k] = v; changed = true; } } });
    return changed;
  }
  const origRender = P.render;
  P.render = function () {
    try {
      const c = this.cloud;
      if (c && c.account && !c.needsSeed && !c.demoPurged && this.cloudCanWrite && this.cloudCanWrite('hospital')) {
        c.demoPurged = true;
        const a = purgeDemoTransfers(this);
        const b = renameHospital(this);
        if (a || b) { this.saveData(); console.info('[VPI] Đã dọn dữ liệu mẫu / cập nhật tên bệnh viện'); }
      }
    } catch (e) { console.warn('[VPI] purge demo', e); }
    return origRender.apply(this, arguments);
  };
})();
