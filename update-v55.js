// =============================================================================
// CĐHA VPI v5.5 — TỰ CẬP NHẬT PHIÊN BẢN & BẢNG "CÓ GÌ MỚI" (update-v55.js)
// Nạp CUỐI CÙNG. Khi đưa bản mới lên: tăng BUILD ở đây VÀ trong version.json (cùng số).
//  - App tự kiểm tra version.json khi mở lại app, khi có mạng lại và mỗi 5 phút
//  - Có bản mới: đẩy dữ liệu chưa lưu lên máy chủ → xóa bộ nhớ đệm → tải lại
//    (nếu đang mở hộp thoại / đang gõ thì hiện nút "Cập nhật ngay" thay vì tự tải lại)
//  - Sau khi cập nhật: hiện bảng "Có gì mới" một lần, có nút mở thẳng từng tính năng
// =============================================================================
(function () {
  'use strict';
  const BUILD = '6.3.0';
  window.VPI_BUILD = BUILD;
  const SEEN_KEY = 'vpi_seen_build';
  const ls = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  const ss = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} }
  };

  function paintVersion() {
    const el = document.getElementById('app-version');
    if (el) el.textContent = 'v' + BUILD.replace(/\.0$/, '');
  }
  paintVersion();
  document.addEventListener('DOMContentLoaded', paintVersion);

  // ---------------------------------------------------------------------------
  // KIỂM TRA & ÁP DỤNG BẢN MỚI
  // ---------------------------------------------------------------------------
  let checking = false;
  async function check() {
    if (checking || !navigator.onLine) return;
    checking = true;
    try {
      const r = await fetch(location.origin + '/version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      if (j && j.version && j.version !== BUILD) await apply(j.version);
    } catch (e) { /* mất mạng: bỏ qua */ } finally { checking = false; }
  }

  function busy() {
    const m = document.getElementById('modal-container');
    const a = document.activeElement;
    return !!((m && m.innerHTML.trim()) || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)));
  }

  async function apply(v) {
    const key = 'vpi_upd_' + v;
    const tries = parseInt(ss.get(key) || '0', 10);
    if (tries >= 2 || busy()) return banner(v); // tránh tải lại liên tục; đang thao tác thì hỏi trước
    ss.set(key, String(tries + 1));
    await reload();
  }

  async function reload() {
    const app = window.radOpsApp;
    try { if (app && app.cloudIsDirty && app.cloudIsDirty()) await app.cloudPush(); } catch (e) {}
    try {
      const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
      await Promise.all(regs.map(r => r.update().catch(() => {})));
    } catch (e) {}
    try { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); } catch (e) {}
    location.reload();
  }

  function banner(v) {
    if (document.getElementById('vpi-update-banner')) return;
    const b = document.createElement('div');
    b.id = 'vpi-update-banner';
    b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:76px;z-index:10001;max-width:calc(100vw - 24px);';
    b.innerHTML = '<div style="display:flex;align-items:center;gap:10px;background:#1d4ed8;color:#fff;padding:10px 12px;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.3);font:600 12px/1.3 system-ui,sans-serif">' +
      '<span>Đã có phiên bản mới v' + String(v).replace(/[^0-9.]/g, '') + '</span>' +
      '<button id="vpi-update-now" style="background:#fff;color:#1d4ed8;border:0;border-radius:10px;padding:6px 10px;font-weight:800;cursor:pointer">Cập nhật ngay</button></div>';
    document.body.appendChild(b);
    document.getElementById('vpi-update-now').onclick = () => { b.remove(); reload(); };
  }

  setTimeout(check, 3000);
  setInterval(() => { if (!document.hidden) check(); }, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.addEventListener('online', check);
  window.addEventListener('focus', check);

  // ---------------------------------------------------------------------------
  // BẢNG "CÓ GÌ MỚI"
  // ---------------------------------------------------------------------------
  function isAdmin(app) {
    const a = app && app.cloud && app.cloud.account;
    if (a) return !!a.is_admin;
    const r = app && app.getCurrentUserRole ? app.getCurrentUserRole() : null;
    return !!(r && r.canManagePermissions);
  }

  function showWhatsNew() {
    const app = window.radOpsApp;
    if (!app || !app.showModal) return;
    const admin = isAdmin(app);
    const item = (icon, color, title, desc, action, label) => `
      <div class="flex items-start gap-2.5 p-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
        <div class="w-8 h-8 rounded-xl ${color} flex items-center justify-center shrink-0"><i data-lucide="${icon}" class="w-4 h-4"></i></div>
        <div class="min-w-0 flex-1"><div class="text-xs font-bold text-slate-900 dark:text-white">${title}</div><div class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">${desc}</div></div>
        ${action ? `<button onclick="${action}" class="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0">${label || 'Mở'}</button>` : ''}
      </div>`;
    app.showModal(`
      <div class="p-4 sm:p-5 space-y-3 text-xs max-h-[88vh] overflow-y-auto">
        <div class="flex items-start justify-between gap-2">
          <div><div class="text-[10px] font-bold uppercase tracking-wide text-blue-600">Phiên bản v${BUILD.replace(/\.0$/, '')}</div>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Có gì mới trong CĐHA VPI</h3></div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        ${item('shield-check', 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300', 'v6.3: nhanh hơn, an toàn hơn', 'Mở App nhanh hơn (giao diện biên dịch sẵn, mã gộp 1 tệp, thư viện có mã kiểm tra toàn vẹn). Ảnh lưu ở kho riêng, dữ liệu nhẹ; bản lưu tự động theo ngày (90 ngày); ô Heli MRI không còn hiện số giả khi chưa đo.' + (admin ? ' Quản trị: "Kiểm tra hệ thống" tự đánh giá 14 mục, nhắc sao lưu hằng tuần.' : ''), admin ? "radOpsApp.closeModal(); radOpsApp.openSystemCheck()" : '', 'Kiểm tra')}
        ${item('bar-chart-3', 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300', 'Báo cáo thống kê (Quản trị / người có quyền)', 'Nút "In báo cáo": biểu đồ số ca theo tháng, theo máy, tài sản theo phòng, giấy phép – kiểm định; chọn tháng / quý / năm; In, tải Word, xuất Excel.', "radOpsApp.closeModal(); radOpsApp.openStatsCenter()", 'Mở')}
        ${item('file-signature', 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300', 'Báo tăng / Báo giảm / Điều chuyển: ký 2 bên trên App', 'Bỏ Nguyên giá. Bên giao và bên nhận ký ngay trên màn hình; lưu xong In biên bản A4 hoặc tải file Word. Sổ biến động xuất Excel.', "radOpsApp.closeModal(); radOpsApp.switchTab('equipment'); radOpsApp.switchEquipmentSubTab && radOpsApp.switchEquipmentSubTab('asset_logs')")}
        ${item('qr-code', 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300', 'Mã QR cho từng tài sản + ảnh tài sản', 'Nút QR trên mỗi thẻ tài sản, In tem QR theo phòng; quét không cần đăng nhập. Ảnh tài sản: nút Chụp ảnh / Chọn ảnh, tự ghi ngày giờ. Thêm 7 phòng Siêu âm; dãy phòng tự chạy ngang.', "radOpsApp.closeModal(); radOpsApp.switchTab('rooms')", 'Xem')}
        ${item('hard-drive', 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300', 'Hồ sơ thiết bị lớn & danh mục phòng theo biên bản bàn giao', 'Form Cập nhật thiết bị mới: kV/mA, nước SX, năm SX, giấy phép (thời gian cấp – thời hạn hết, tự báo Còn hạn/Hết hạn), ngày mua, bảo hành; thêm – sửa – xóa bộ phận và đầu dò ngay trong form.' + (admin ? ' Quản trị: nút “Đồng bộ hồ sơ bàn giao” nạp 8 phòng, 99 tài sản và cấu hình 10 máy lớn.' : ''), admin ? "radOpsApp.closeModal(); radOpsApp.openHandoverSyncModal()" : "radOpsApp.closeModal(); radOpsApp.switchTab('equipment')", admin ? 'Đồng bộ' : 'Xem')}
        ${item('printer', 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300', 'In ấn & báo cáo đã được kiểm soát lại', 'Biên bản bàn giao/điều chuyển in được (trước in ra trang trắng). Mọi báo cáo, biên bản kiểm kê, trang Kiểm định & Giấy phép lấy số liệu thật — bỏ các kết luận viết sẵn (100% hợp lệ, liều 0.08 mSv…). Tên đơn vị, người ký lấy từ Cài đặt.', "radOpsApp.closeModal(); radOpsApp.openUniversalPrintModal()", 'In báo cáo')}
        ${item('qr-code', 'bg-slate-900 text-white dark:bg-slate-700', 'Mã QR thiết bị — quét không cần đăng nhập', 'Quét tem bằng camera điện thoại: ai cũng xem được THÔNG SỐ MÁY (không cần tài khoản). Nhân viên đăng nhập xem thêm nhật ký vận hành, lịch sử bảo trì, báo hỏng. Nút “Quét mã QR” trong App đọc được cả tem cũ.', "radOpsApp.closeModal(); radOpsApp.printDeviceQRLabels()", 'In tem')}
        ${item('inbox', 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300', 'Hộp thư & Tin nhắn — mục “Hộp thư” ở thanh dưới cùng', 'Trang riêng + thẻ ở đầu Tổng quan. Nhận việc được giao, bấm Đã tiếp nhận / Đang làm / Hoàn thành / Chưa hoàn thành, báo thời gian dự kiến, 💬 Trả lời. Thông báo hiện ngay khi có tin mới. (Cài đặt: nút ⚙ trên thanh tiêu đề.)', "radOpsApp.closeModal(); radOpsApp.openInbox('tasks')")}
        ${!admin ? item('message-square-plus', 'bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-300', 'Nhắn tin & Góp ý cho Lãnh đạo Khoa', 'Bảo mật: chỉ Lãnh đạo Khoa đọc được, có thể gửi ẩn danh; nhận phản hồi trong Hộp thư.', "radOpsApp.closeModal(); radOpsApp.openInbox('feedback', false, true)", 'Viết tin') : item('message-square', 'bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-300', 'Hộp góp ý / tin nhắn của nhân viên', 'Chỉ Lãnh đạo Khoa đọc được; đổi trạng thái và trả lời từng tin.', "radOpsApp.closeModal(); radOpsApp.openInbox('feedback')")}
        ${admin ? item('send', 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300', 'Giao việc / Nhắn tin từng nhân viên (Quản trị)', 'Nút “Giao việc / Nhắn tin NV” trên Tổng quan & Hộp thư, hoặc nút “Nhắn tin / Giao việc” trên thẻ từng nhân viên (tab Nhân sự). Theo dõi ai đã tiếp nhận, dự kiến xong, quá hạn.', "radOpsApp.closeModal(); radOpsApp.openNewTaskForm()", 'Gửi tin') : ''}
        ${item('clipboard-pen', 'bg-cyan-50 text-cyan-600 dark:bg-cyan-950 dark:text-cyan-300', 'Nhật ký vận hành: khung giờ trực & nhiều lần báo cáo/ngày', 'Chọn nhanh ca trực; thêm báo cáo phát sinh ngoài giờ, báo cáo sự cố; nhiều nhân viên báo cáo (1, 2, 3…). Sổ nhật ký hiện đủ các lần trong ngày.', "radOpsApp.closeModal(); radOpsApp.openDailyLogModal()")}
        ${item('graduation-cap', 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300', 'Đào tạo & CME', 'Nhân sự → Đào tạo & CME: nhập chứng nhận, thống kê số tiết năm / 5 năm, cảnh báo đủ – thiếu.', "radOpsApp.closeModal(); radOpsApp.switchTab('staff'); radOpsApp.switchStaffSubTab('training')")}
        ${item('key-round', 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300', 'Quên mật khẩu', 'Ở màn hình đăng nhập: bấm "Quên mật khẩu?" để gửi yêu cầu cấp lại.' + (admin ? ' Quản trị xử lý trong Quản lý tài khoản.' : ''), admin ? "radOpsApp.closeModal(); radOpsApp.openAccountListModal()" : '', 'Xem yêu cầu')}
        ${admin ? item('user-plus', 'bg-pink-50 text-pink-600 dark:bg-pink-950 dark:text-pink-300', 'Thêm nhân sự kèm Mật khẩu tạm + PIN (Quản trị)', 'Form Thêm nhân sự có sẵn ô Mật khẩu tạm và Mã PIN (tự tạo, sửa được, nút ↻ Tạo mới). Lưu là cấp tài khoản ngay. Sửa hồ sơ người đã có: nút “Cấp lại MK + PIN”.', "radOpsApp.closeModal(); radOpsApp.openStaffFormModal()", 'Thêm') : ''}
        ${item('package', 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300', 'Bảng kê tài sản', 'Đã bỏ cột Nguyên giá khỏi danh sách, bảng kê in và biên bản kiểm kê.', "radOpsApp.closeModal(); radOpsApp.switchTab('equipment'); radOpsApp.switchEquipmentSubTab && radOpsApp.switchEquipmentSubTab('room_assets')")}
        <p class="text-[10.5px] text-slate-400">Mở lại bảng này bất cứ lúc nào: bấm số phiên bản ở góc trên bên trái.</p>
        <button onclick="radOpsApp.closeModal()" class="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-slate-700 dark:text-slate-200">Đã hiểu</button>
      </div>`, 'max-w-lg');
    ls.set(SEEN_KEY, BUILD);
  }

  // Hiện một lần sau khi đăng nhập xong ở phiên bản mới
  const timer = setInterval(() => {
    const app = window.radOpsApp;
    if (!app) return;
    const c = app.cloud;
    const ready = c ? (c.ready && c.account && !c.account.must_change && !c.account.disabled && !c.needsSeed)
      : !!(app.getCurrentUser && app.getCurrentUser());
    if (!ready) return;
    clearInterval(timer);
    if (ls.get(SEEN_KEY) === BUILD) return;
    const m = document.getElementById('modal-container');
    if (m && m.innerHTML.trim()) { setTimeout(() => { if (!document.getElementById('modal-container')?.innerHTML.trim()) showWhatsNew(); }, 4000); return; }
    showWhatsNew();
  }, 1500);

  window.VpiUpdate = { BUILD, check, reload, showWhatsNew };
})();
