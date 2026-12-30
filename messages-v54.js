// =============================================================================
// CĐHA VPI v5.4 — HỘP THƯ: GIAO VIỆC / TIN NHẮN RIÊNG, GÓP Ý, THÔNG BÁO TỨC THÌ
// Nạp SAU cloud-v5.js và features-v52.js. Cần chạy supabase/05-gop-y-giao-viec.sql.
// Dữ liệu nằm trong bảng riêng trên máy chủ (không nằm chung dữ liệu khoa):
//  - Góp ý: chỉ lãnh đạo khoa đọc; người gửi xem lại của mình; ẩn danh = máy chủ không lưu người gửi
//  - Việc được giao: chỉ người giao và người nhận xem
// Thông báo tức thì: Supabase Realtime trên bảng notifications (+ kiểm tra định kỳ 60 giây dự phòng)
// =============================================================================
(function () {
  'use strict';
  const C = window.VpiCloud;
  if (!C || typeof RadOpsApp === 'undefined' || !window.VpiSec) return;
  const sb = C.sb, P = RadOpsApp.prototype, S = window.VpiSec, esc = S.esc;

  const INPUT = 'w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white';
  const LABEL = 'block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1';
  const TASK_STATUS = {
    sent: ['Chưa tiếp nhận', 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'],
    received: ['Đã tiếp nhận', 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'],
    in_progress: ['Đang thực hiện', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'],
    done: ['Hoàn thành', 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'],
    not_done: ['Chưa hoàn thành', 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'],
    cancelled: ['Đã hủy', 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400']
  };
  const PRIORITY = { normal: ['Bình thường', ''], high: ['Ưu tiên', 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300'], urgent: ['KHẨN', 'bg-red-600 text-white'] };
  const FB_STATUS = {
    new: ['Mới', 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'],
    seen: ['Đã xem', 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'],
    in_progress: ['Đang xử lý', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'],
    resolved: ['Đã giải quyết', 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'],
    closed: ['Đã đóng', 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400']
  };
  const FB_CATEGORIES = ['Nhắn tin / trao đổi công việc', 'Chuyên môn – quy trình', 'Thiết bị – vật tư', 'An toàn bức xạ', 'Cơ sở vật chất', 'Phân công – lịch trực', 'Phần mềm CĐHA VPI', 'Khác'];
  const OPEN = ['sent', 'received', 'in_progress'];

  const acct = (app) => app.cloud && app.cloud.account;
  const isAdmin = (app) => { const a = acct(app); return !!(a && a.is_admin); };
  const fmt = (t) => t ? new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const fmtShort = (t) => t ? new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';
  const badge = (pair) => `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-md whitespace-nowrap ${pair[1]}">${pair[0]}</span>`;
  const notReady = (e) => /function|schema cache|does not exist|not find/i.test(String((e && e.message) || ''));
  function localDT(v) { // ISO → giá trị cho <input type="datetime-local">
    if (!v) return '';
    const d = new Date(v), p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  const toISO = (v) => v ? new Date(v).toISOString() : null;
  function overdue(t) {
    const lim = t.due_at ? new Date(t.due_at) : null;
    return !!(lim && OPEN.includes(t.status) && lim < new Date());
  }

  // ---------------------------------------------------------------------------
  // THÔNG BÁO TỨC THÌ
  // ---------------------------------------------------------------------------
  function popup(app, n) {
    let box = document.getElementById('inbox-pop');
    if (!box) {
      box = document.createElement('div');
      box.id = 'inbox-pop';
      box.style.cssText = 'position:fixed;right:12px;top:12px;z-index:10000;max-width:min(360px,calc(100vw - 24px));display:flex;flex-direction:column;gap:8px;';
      document.body.appendChild(box);
    }
    const urgent = /KHẨN/.test(n.title || '');
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'text-left rounded-2xl shadow-2xl border p-3 text-xs ' + (urgent ? 'bg-red-600 text-white border-red-400' : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border-blue-300 dark:border-blue-800');
    el.innerHTML = `<div class="flex items-start gap-2"><span class="text-base leading-none">${n.kind === 'feedback' ? '💬' : n.kind === 'feedback_reply' ? '📩' : n.kind === 'task_update' ? '🔄' : '📌'}</span>
      <div class="min-w-0"><div class="font-extrabold leading-snug">${esc(n.title || '')}</div>${n.body ? `<div class="mt-0.5 ${urgent ? 'text-red-100' : 'text-slate-500 dark:text-slate-400'}">${esc(n.body)}</div>` : ''}
      <div class="mt-1 text-[10px] font-bold ${urgent ? 'text-white' : 'text-blue-600'}">Bấm để mở hộp thư</div></div></div>`;
    el.onclick = () => { el.remove(); app.openInbox(n.kind === 'feedback' || n.kind === 'feedback_reply' ? 'feedback' : n.kind === 'task_update' ? 'sent' : 'tasks'); };
    box.appendChild(el);
    setTimeout(() => el.remove(), urgent ? 20000 : 10000);
    try { if (app.playAlertSound) app.playAlertSound(urgent ? 'danger' : 'info'); } catch (e) {}
    try {
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('CĐHA VPI – ' + (n.title || ''), { body: n.body || '', icon: 'icon-192.png', tag: 'vpi-' + n.id });
    } catch (e) {}
  }

  P.inboxInit = function () {
    const uid = this.cloud.uid;
    if (this.inbox && this.inbox.channel) { try { sb.removeChannel(this.inbox.channel); } catch (e) {} }
    if (this.inbox && this.inbox.timer) clearInterval(this.inbox.timer);
    this.inbox = { uid, unread: 0, lastId: null, channel: null, timer: null, tab: 'tasks', available: true };
    try {
      this.inbox.channel = sb.channel('inbox-' + uid)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cdha_notifications', filter: 'recipient_id=eq.' + uid }, (payload) => {
          const n = payload && payload.new;
          if (!n || !n.recipient_id || n.recipient_id !== uid) return;
          if (!this.inbox || this.inbox.uid !== uid || !this.cloud || this.cloud.uid !== uid) return;
          this.inboxOnNew([n]);
        })
        .subscribe();
    } catch (e) { console.warn('[VPI inbox] realtime', e); }
    // Dự phòng khi Realtime chưa bật / mất kết nối: kiểm tra mỗi 60 giây
    this.inbox.timer = setInterval(() => { if (!document.hidden) this.inboxRefresh(true); }, 60000);
    this.inboxRefresh(false);
  };

  P.inboxRefresh = async function (announce) {
    if (!this.inbox) return;
    try {
      const { data, error } = await sb.rpc('cdha_my_notifications', { p_limit: 50 });
      if (error) { if (notReady(error)) this.inbox.available = false; return; }
      const rows = data || [];
      const fresh = this.inbox.lastId === null ? [] : rows.filter(n => n.id > this.inbox.lastId);
      this.inbox.lastId = rows.reduce((m, n) => Math.max(m, n.id), this.inbox.lastId || 0);
      this.inbox.unread = rows.filter(n => !n.read_at).length;
      if (announce && fresh.length) fresh.slice(0, 3).reverse().forEach(n => popup(this, n));
      await this.inboxCounts();
      this.inboxPaintBadge();
    } catch (e) {}
  };

  // Đếm số việc / góp ý cần chú ý (cho thẻ Tổng quan và thanh dưới cùng)
  P.inboxCounts = async function () {
    if (!this.inbox) return;
    const ib = this.inbox;
    const before = JSON.stringify([ib.openTasks, ib.pending, ib.newFeedback, ib.sentOpen, ib.sentLate]);
    try {
      const { data } = await sb.rpc('cdha_my_tasks');
      const mine = data || [];
      ib.openTasks = mine.filter(t => OPEN.includes(t.status)).length;
      ib.pending = mine.filter(t => t.status === 'sent').length;
      if (isAdmin(this)) {
        const [fb, sent] = await Promise.all([sb.rpc('cdha_admin_list_feedback'), sb.rpc('cdha_admin_sent_tasks')]);
        ib.newFeedback = (fb.data || []).filter(x => x.status === 'new').length;
        ib.sentOpen = (sent.data || []).filter(t => OPEN.includes(t.status)).length;
        ib.sentLate = (sent.data || []).filter(overdue).length;
      }
    } catch (e) {}
    ib.navCount = Math.max(ib.unread || 0, (ib.pending || 0) + (ib.newFeedback || 0));
    // Đang ở Tổng quan và số liệu đổi → vẽ lại thẻ Hộp thư
    if (before !== JSON.stringify([ib.openTasks, ib.pending, ib.newFeedback, ib.sentOpen, ib.sentLate])) {
      const card = document.getElementById('inbox-summary-card');
      if (card) { card.outerHTML = this.renderInboxSummaryCard(); if (window.lucide) window.lucide.createIcons(); }
    }
  };

  P.inboxOnNew = function (list) {
    if (!this.inbox) return;
    list.forEach(n => {
      if (this.inbox.lastId !== null && n.id <= this.inbox.lastId) return;
      this.inbox.lastId = Math.max(this.inbox.lastId || 0, n.id);
      this.inbox.unread++;
      popup(this, n);
    });
    this.inboxPaintBadge();
    const modalOpen = (document.getElementById('modal-container')?.innerHTML || '').trim();
    if (this.currentTab === 'inbox' && !modalOpen) this.inboxLoadPage();
    this.inboxCounts().then(() => this.inboxPaintBadge());
  };

  P.inboxPaintBadge = function () {
    const n = (this.inbox && this.inbox.unread) || 0;
    const el = document.getElementById('inbox-badge');
    if (el) { el.textContent = n > 99 ? '99+' : String(n); el.classList.toggle('hidden', !n); }
    const m = (this.inbox && this.inbox.navCount) || 0;
    const nav = document.getElementById('inbox-nav-badge');
    if (nav) { nav.textContent = m > 99 ? '99+' : String(m); nav.classList.toggle('hidden', !m); }
  };

  // Thẻ Hộp thư ở đầu Tổng quan — luôn hiện để mọi người thấy chỗ nhắn tin / góp ý / việc được giao
  P.renderInboxSummaryCard = function () {
    if (!acct(this)) return '';
    const ib = this.inbox || {};
    const admin = isAdmin(this);
    const stat = (n, label, cls) => `<div class="rounded-xl px-2 py-1.5 text-center ${cls}"><div class="text-base font-black leading-none">${n || 0}</div><div class="text-[10px] font-semibold mt-0.5">${label}</div></div>`;
    return `
      <div id="inbox-summary-card" class="rounded-2xl p-3 border border-indigo-200 dark:border-indigo-900 bg-gradient-to-r from-indigo-50 to-blue-50 dark:from-indigo-950/40 dark:to-blue-950/30 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <button onclick="radOpsApp.openInbox()" class="flex items-center gap-2 min-w-0 text-left">
            <div class="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0"><i data-lucide="inbox" class="w-4 h-4"></i></div>
            <div class="min-w-0"><div class="text-xs font-extrabold text-slate-900 dark:text-white">Hộp thư & Tin nhắn</div>
              <div class="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">${admin ? 'Giao việc, nhắn tin nhân viên, nhận góp ý' : 'Việc được giao, nhắn tin & góp ý cho Lãnh đạo Khoa'}</div></div>
          </button>
          <button onclick="radOpsApp.openInbox()" class="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:underline shrink-0">Mở ›</button>
        </div>
        <div class="grid ${admin ? 'grid-cols-4' : 'grid-cols-2'} gap-1.5">
          ${stat(ib.openTasks, 'Việc của tôi', 'bg-white/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100')}
          ${stat(ib.pending, 'Chưa tiếp nhận', ib.pending ? 'bg-red-600 text-white' : 'bg-white/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100')}
          ${admin ? stat(ib.newFeedback, 'Góp ý mới', ib.newFeedback ? 'bg-violet-600 text-white' : 'bg-white/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100') : ''}
          ${admin ? stat(ib.sentOpen, ib.sentLate ? ib.sentLate + ' quá hạn' : 'Đã giao', ib.sentLate ? 'bg-amber-500 text-white' : 'bg-white/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100') : ''}
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          ${admin ? `
            <button onclick="radOpsApp.openNewTaskForm()" class="py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center justify-center gap-1"><i data-lucide="send" class="w-3.5 h-3.5"></i>Giao việc / Nhắn tin NV</button>
            <button onclick="radOpsApp.openInbox('feedback')" class="py-2 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold flex items-center justify-center gap-1"><i data-lucide="message-square" class="w-3.5 h-3.5"></i>Hộp góp ý${ib.newFeedback ? ' (' + ib.newFeedback + ')' : ''}</button>`
          : `
            <button onclick="radOpsApp.openInbox('tasks')" class="py-2 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold flex items-center justify-center gap-1"><i data-lucide="clipboard-list" class="w-3.5 h-3.5"></i>Việc được giao</button>
            <button onclick="radOpsApp.openInbox('feedback', false, true)" class="py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center justify-center gap-1"><i data-lucide="message-square-plus" class="w-3.5 h-3.5"></i>Nhắn tin / Góp ý</button>`}
        </div>
      </div>`;
  };

  P.renderInboxButton = function () {
    if (!acct(this)) return '';
    const n = (this.inbox && this.inbox.unread) || 0;
    return `<button onclick="radOpsApp.openInbox()" title="Hộp thư: việc được giao, góp ý, thông báo" class="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition relative">
      <i data-lucide="inbox" class="w-4 h-4"></i>
      <span id="inbox-badge" class="${n ? '' : 'hidden'} absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 bg-blue-600 text-white rounded-full text-[9px] font-bold flex items-center justify-center">${n > 99 ? '99+' : n}</span>
    </button>`;
  };

  // Khởi động hộp thư sau khi đăng nhập xong; dọn khi đăng xuất
  const origRender = P.render;
  P.render = function () {
    const r = origRender.apply(this, arguments);
    const a = acct(this);
    if (a && !a.must_change && !a.disabled && this.cloud.ready && !this.cloud.needsSeed) {
      if (!this.inbox || this.inbox.uid !== this.cloud.uid) this.inboxInit();
      else this.inboxPaintBadge();
    }
    return r;
  };
  const origLogout = P.cloudLogout;
  P.cloudLogout = async function () {
    if (this.inbox) {
      if (this.inbox.timer) clearInterval(this.inbox.timer);
      if (this.inbox.channel) { try { await sb.removeChannel(this.inbox.channel); } catch (e) {} }
      this.inbox = null;
    }
    this._inboxOpen = false;
    return origLogout.apply(this, arguments);
  };
  const origClose = P.closeModal;
  P.closeModal = function () { this._inboxOpen = false; return origClose.apply(this, arguments); };

  // ---------------------------------------------------------------------------
  // HỘP THƯ
  // ---------------------------------------------------------------------------
  // v5.7: Hộp thư là MỘT TRANG RIÊNG (mục "Hộp thư" ở thanh dưới cùng), không còn là hộp thoại
  P.openInbox = function (tab, _silent, focusForm) {
    if (!acct(this)) return;
    if (!this.inbox) this.inboxInit();
    tab = tab || this.inbox.tab || 'tasks';
    if (tab === 'sent' && !isAdmin(this)) tab = 'tasks';
    this.inbox.tab = tab;
    this.inbox.focusForm = !!focusForm;
    origClose.call(this);
    if (this.currentTab !== 'inbox') {
      this.currentTab = 'inbox';
      this.render();
      try { document.querySelector('main').scrollTop = 0; } catch (e) {}
    }
    this.inboxLoadPage();
  };

  function shell(app, tab, body, counts) {
    const admin = isAdmin(app);
    const ib = app.inbox || {};
    const tabBtn = (k, icon, label, n) => `<button onclick="radOpsApp.openInbox('${k}')" class="flex-1 min-w-max px-2 pb-2 text-[12px] font-bold border-b-2 transition flex items-center justify-center gap-1 ${tab === k ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'}"><i data-lucide="${icon}" class="w-4 h-4"></i>${label}${n ? ` <span class="min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold inline-flex items-center justify-center">${n}</span>` : ''}</button>`;
    return `
      <div class="rounded-2xl p-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0"><div class="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0"><i data-lucide="inbox" class="w-5 h-5"></i></div>
            <div class="min-w-0"><h2 class="text-sm font-extrabold text-slate-900 dark:text-white">Hộp thư & Tin nhắn</h2>
              <div class="text-[10.5px] text-slate-500 truncate">🔒 Riêng tư: chỉ người gửi và người nhận xem được</div></div></div>
          ${'Notification' in window && Notification.permission === 'default' ? `<button onclick="radOpsApp.enableSystemNotifications()" title="Hiện thông báo cả khi đang mở tab khác" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 shrink-0">🔔 Bật thông báo</button>` : ''}
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          ${admin ? `
            <button onclick="radOpsApp.openNewTaskForm()" class="py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"><i data-lucide="send" class="w-4 h-4"></i>Giao việc / Nhắn tin NV</button>
            <button onclick="radOpsApp.openInbox('feedback')" class="py-2.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 text-xs font-bold flex items-center justify-center gap-1.5"><i data-lucide="message-square" class="w-4 h-4"></i>Hộp góp ý${ib.newFeedback ? ' (' + ib.newFeedback + ' mới)' : ''}</button>`
          : `
            <button onclick="radOpsApp.openInbox('tasks')" class="py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center gap-1.5"><i data-lucide="clipboard-list" class="w-4 h-4"></i>Việc được giao</button>
            <button onclick="radOpsApp.openInbox('feedback', false, true)" class="py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"><i data-lucide="message-square-plus" class="w-4 h-4"></i>Nhắn tin / Góp ý Lãnh đạo</button>`}
        </div>
        <div class="flex border-b border-slate-200 dark:border-slate-700 overflow-x-auto no-scrollbar">
          ${tabBtn('tasks', 'clipboard-list', 'Việc của tôi', ib.pending)}
          ${admin ? tabBtn('sent', 'send', 'Đã giao', ib.sentLate) : ''}
          ${tabBtn('feedback', 'message-square', admin ? 'Góp ý / Tin nhắn' : 'Nhắn tin & Góp ý', admin ? ib.newFeedback : 0)}
          ${tabBtn('notif', 'bell', 'Thông báo', ib.unread)}
        </div>
      </div>
      <div id="inbox-body" class="space-y-2 text-xs">${body}</div>`;
  }

  P.renderInboxPage = function () {
    if (!acct(this)) return '';
    if (!this.inbox) this.inboxInit();
    const tab = this.inbox.tab || 'tasks';
    const cached = this.inbox.pageHtml && this.inbox.pageTab === tab;
    if (!cached || Date.now() - (this.inbox.pageAt || 0) > 30000) setTimeout(() => this.inboxLoadPage(), 0);
    return `<div id="inbox-page" class="space-y-3 pb-10 animate-fadeIn">${cached ? this.inbox.pageHtml : shell(this, tab, '<div class="p-8 text-center text-slate-400">Đang tải hộp thư…</div>')}</div>`;
  };

  P.inboxLoadPage = async function () {
    if (!this.inbox) return;
    const tab = this.inbox.tab || 'tasks';
    const token = (this.inbox.loadToken = (this.inbox.loadToken || 0) + 1);
    let body = '', counts = {};
    try {
      if (tab === 'tasks') body = await this.inboxTasksHtml(counts);
      else if (tab === 'sent') body = await this.inboxSentHtml(counts);
      else if (tab === 'feedback') body = await this.inboxFeedbackHtml(counts);
      else body = await this.inboxNotifHtml();
    } catch (e) {
      body = notReady(e)
        ? `<div class="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200">Chức năng Hộp thư chưa được bật trên máy chủ. Quản trị cần chạy file <strong>05-gop-y-giao-viec.sql</strong> trong Supabase.</div>`
        : `<div class="p-4 text-red-600">Không tải được: ${esc(C.cleanErr(e))}</div>`;
    }
    if (!this.inbox || token !== this.inbox.loadToken) return; // đã có lần tải mới hơn
    const kinds = { tasks: ['task'], sent: ['task_update'], feedback: ['feedback', 'feedback_reply'], notif: null };
    sb.rpc('cdha_mark_notifications_read', { p_kinds: kinds[tab] }).then(() => this.inboxRefresh(false), () => {});
    this.inbox.pageHtml = shell(this, tab, body, counts);
    this.inbox.pageTab = tab;
    this.inbox.pageAt = Date.now();
    const el = document.getElementById('inbox-page');
    if (el && this.currentTab === 'inbox') {
      el.innerHTML = this.inbox.pageHtml;
      if (window.lucide) window.lucide.createIcons();
      if (this.inbox.focusForm) { this.inbox.focusForm = false; const f = document.getElementById('fb-subject'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } }
    }
  };

  P.enableSystemNotifications = async function () {
    try { const p = await Notification.requestPermission(); if (p === 'granted') C.toast('Đã bật thông báo hệ thống'); } catch (e) {}
    this.inboxLoadPage();
  };

  // Nhân viên trả lời / hỏi lại người giao việc (giữ nguyên trạng thái, ghi vào lịch sử)
  P.replyTask = async function (id, status) {
    const note = prompt('Nội dung trả lời / hỏi lại người giao việc:');
    if (!note || !note.trim()) return;
    const st = status === 'sent' ? 'received' : (['received', 'in_progress', 'done', 'not_done'].includes(status) ? status : 'received');
    const { error } = await sb.rpc('cdha_update_my_task', { p_id: id, p_status: st, p_note: note.trim(), p_expected_at: null });
    if (error) return alert('❌ ' + C.cleanErr(error));
    C.toast('Đã gửi trả lời cho người giao việc');
    this.inboxLoadPage();
  };

  function historyHtml(t) {
    const h = Array.isArray(t.history) ? t.history : [];
    if (!h.length) return '';
    return `<details class="text-[10.5px]"><summary class="cursor-pointer text-slate-500 font-semibold">Lịch sử (${h.length})</summary>
      <div class="mt-1 space-y-1 border-l-2 border-slate-200 dark:border-slate-700 pl-2">${h.map(x => `
        <div><span class="font-mono text-slate-400">${esc(fmtShort(x.at))}</span> • <strong>${esc(x.by || '')}</strong>: ${esc((TASK_STATUS[x.status] || [x.status])[0])}${x.note ? ' — ' + esc(x.note) : ''}${x.expected ? ' • dự kiến ' + esc(fmtShort(x.expected)) : ''}</div>`).join('')}</div></details>`;
  }

  P.inboxTasksHtml = async function (counts) {
    const { data, error } = await sb.rpc('cdha_my_tasks');
    if (error) throw error;
    const list = data || [];
    counts.myOpen = list.filter(t => OPEN.includes(t.status)).length;
    if (!list.length) return '<div class="p-6 text-center text-slate-400">Bạn chưa có việc nào được giao.</div>';
    return list.map(t => {
      const open = OPEN.includes(t.status);
      const od = overdue(t);
      const quick = (st, label, cls) => `<button onclick="radOpsApp.quickTaskStatus(${Number(t.id)}, '${st}')" class="px-2 py-1 rounded-lg text-[10.5px] font-bold ${cls}">${label}</button>`;
      return `
        <div class="rounded-2xl border ${od ? 'border-red-300 dark:border-red-800' : t.status === 'sent' ? 'border-blue-300 dark:border-blue-800' : 'border-slate-200 dark:border-slate-700'} bg-white dark:bg-slate-800 p-3 space-y-1.5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">${t.priority !== 'normal' ? badge(PRIORITY[t.priority]) : ''}<span class="font-extrabold text-slate-900 dark:text-white">${esc(t.title)}</span></div>
              <div class="text-[10.5px] text-slate-500">Từ <strong>${esc(t.from_name)}</strong> • ${esc(fmt(t.created_at))}</div>
            </div>
            ${badge(TASK_STATUS[t.status] || [t.status, ''])}
          </div>
          ${t.body ? `<div class="text-[11.5px] text-slate-700 dark:text-slate-200 whitespace-pre-line">${esc(t.body)}</div>` : ''}
          <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px]">
            ${t.due_at ? `<span class="${od ? 'text-red-600 font-bold' : 'text-slate-500'}">Hạn: ${esc(fmt(t.due_at))}${od ? ' (quá hạn)' : ''}</span>` : ''}
            ${t.expected_at ? `<span class="text-blue-600 dark:text-blue-400">Bạn dự kiến xong: ${esc(fmt(t.expected_at))}</span>` : ''}
          </div>
          ${t.status_note ? `<div class="text-[10.5px] text-slate-500 italic">Ghi chú của bạn: ${esc(t.status_note)}</div>` : ''}
          ${open ? `<div class="flex flex-wrap gap-1.5 pt-1">
              ${t.status === 'sent' ? quick('received', '✓ Đã tiếp nhận', 'bg-blue-600 text-white') : ''}
              ${t.status !== 'in_progress' ? quick('in_progress', 'Đang làm', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300') : ''}
              ${quick('done', 'Hoàn thành', 'bg-emerald-600 text-white')}
              <button onclick="radOpsApp.openTaskUpdateForm(${Number(t.id)}, 'not_done')" class="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300">Chưa hoàn thành</button>
              <button onclick="radOpsApp.openTaskUpdateForm(${Number(t.id)})" class="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">Báo cáo / thời gian dự kiến…</button>
              <button onclick="radOpsApp.replyTask(${Number(t.id)}, '${t.status}')" class="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">💬 Trả lời</button>
            </div>` : (t.status === 'done' || t.status === 'not_done') ? `<div class="flex gap-3"><button onclick="radOpsApp.openTaskUpdateForm(${Number(t.id)})" class="text-[10.5px] font-bold text-blue-600 hover:underline">Cập nhật lại</button><button onclick="radOpsApp.replyTask(${Number(t.id)}, '${t.status}')" class="text-[10.5px] font-bold text-indigo-600 hover:underline">💬 Trả lời</button></div>` : ''}
          ${historyHtml(t)}
        </div>`;
    }).join('');
  };

  P.quickTaskStatus = async function (id, status) {
    const { error } = await sb.rpc('cdha_update_my_task', { p_id: id, p_status: status, p_note: null, p_expected_at: null });
    if (error) return alert('❌ ' + C.cleanErr(error));
    C.toast('Đã cập nhật: ' + TASK_STATUS[status][0]);
    this.openInbox('tasks', true);
  };

  P.openTaskUpdateForm = function (id, presetStatus) {
    this.showModal(`
      <form onsubmit="event.preventDefault(); radOpsApp.submitTaskUpdate(${Number(id)})" class="p-5 space-y-2.5 text-xs">
        <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">Báo cáo tiến độ công việc</h3>
        <div><label class="${LABEL}">Trạng thái *</label><select id="tu-status" class="${INPUT}">
          ${['received', 'in_progress', 'done', 'not_done'].map(s => `<option value="${s}" ${s === (presetStatus || 'in_progress') ? 'selected' : ''}>${TASK_STATUS[s][0]}</option>`).join('')}</select></div>
        <div><label class="${LABEL}">Thời gian dự kiến hoàn thành</label><input type="datetime-local" id="tu-expected" class="${INPUT}"></div>
        <div><label class="${LABEL}">Ghi chú / lý do ${presetStatus === 'not_done' ? '*' : ''}</label><textarea id="tu-note" rows="3" ${presetStatus === 'not_done' ? 'required' : ''} placeholder="Tiến độ, vướng mắc, lý do chưa hoàn thành, cần hỗ trợ gì…" class="${INPUT}"></textarea></div>
        <div class="flex justify-end gap-2"><button type="button" onclick="radOpsApp.openInbox('tasks')" class="bg-slate-100 dark:bg-slate-700 font-bold py-2 px-3 rounded-xl">Hủy</button><button class="bg-blue-600 text-white font-bold py-2 px-4 rounded-xl">Gửi báo cáo</button></div>
      </form>`, 'max-w-md');
    this._inboxOpen = false;
  };

  P.submitTaskUpdate = async function (id) {
    const status = document.getElementById('tu-status').value;
    const note = document.getElementById('tu-note').value.trim();
    const exp = document.getElementById('tu-expected').value;
    if (status === 'not_done' && !note) return alert('Ghi rõ lý do chưa hoàn thành.');
    const { error } = await sb.rpc('cdha_update_my_task', { p_id: id, p_status: status, p_note: note || null, p_expected_at: toISO(exp) });
    if (error) return alert('❌ ' + C.cleanErr(error));
    C.toast('Đã gửi báo cáo cho người giao việc');
    this.openInbox('tasks');
  };

  P.inboxSentHtml = async function (counts) {
    const { data, error } = await sb.rpc('cdha_admin_sent_tasks');
    if (error) throw error;
    const list = data || [];
    const f = this.inbox.sentFilter || 'open';
    const shown = list.filter(t => f === 'all' ? true : f === 'open' ? OPEN.includes(t.status) : f === 'late' ? overdue(t) : f === 'done' ? t.status === 'done' : t.status === 'not_done');
    const chip = (k, label, n) => `<button onclick="radOpsApp.inbox.sentFilter='${k}'; radOpsApp.openInbox('sent', true)" class="px-2 py-1 rounded-lg text-[10.5px] font-bold ${f === k ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}">${label} (${n})</button>`;
    const head = `
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex gap-1 flex-wrap">${chip('open', 'Đang mở', list.filter(t => OPEN.includes(t.status)).length)}${chip('late', 'Quá hạn', list.filter(overdue).length)}${chip('done', 'Hoàn thành', list.filter(t => t.status === 'done').length)}${chip('not_done', 'Chưa HT', list.filter(t => t.status === 'not_done').length)}${chip('all', 'Tất cả', list.length)}</div>
        <button onclick="radOpsApp.openNewTaskForm()" class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1"><i data-lucide="plus" class="w-3.5 h-3.5"></i>Giao việc / nhắn riêng</button>
      </div>`;
    if (!shown.length) return head + '<div class="p-6 text-center text-slate-400">Không có việc nào.</div>';
    return head + shown.map(t => {
      const od = overdue(t);
      return `
        <div class="rounded-2xl border ${od ? 'border-red-300 dark:border-red-800' : 'border-slate-200 dark:border-slate-700'} bg-white dark:bg-slate-800 p-3 space-y-1.5">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">${t.priority !== 'normal' ? badge(PRIORITY[t.priority]) : ''}<span class="font-extrabold text-slate-900 dark:text-white">${esc(t.title)}</span></div>
              <div class="text-[10.5px] text-slate-500">Giao cho <strong>${esc(t.to_name)}</strong> • ${esc(fmt(t.created_at))}${t.from_name ? ' • bởi ' + esc(t.from_name) : ''}</div>
            </div>
            ${badge(TASK_STATUS[t.status] || [t.status, ''])}
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px]">
            ${t.due_at ? `<span class="${od ? 'text-red-600 font-bold' : 'text-slate-500'}">Hạn: ${esc(fmt(t.due_at))}${od ? ' (quá hạn)' : ''}</span>` : ''}
            ${t.received_at ? `<span class="text-slate-500">Tiếp nhận: ${esc(fmtShort(t.received_at))}</span>` : '<span class="text-amber-600 font-semibold">Chưa tiếp nhận</span>'}
            ${t.expected_at ? `<span class="text-blue-600 dark:text-blue-400">Dự kiến xong: ${esc(fmt(t.expected_at))}</span>` : ''}
            ${t.done_at ? `<span class="text-emerald-600">Xong lúc: ${esc(fmtShort(t.done_at))}</span>` : ''}
          </div>
          ${t.status_note ? `<div class="text-[11px] text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900/60 rounded-lg p-1.5">💬 ${esc(t.status_note)}</div>` : ''}
          <div class="flex flex-wrap gap-1.5">
            <button onclick="radOpsApp.adminTaskAction(${Number(t.id)}, 'comment')" class="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">Nhắn thêm / nhắc</button>
            ${OPEN.includes(t.status) ? `<button onclick="radOpsApp.adminTaskAction(${Number(t.id)}, 'cancel')" class="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300">Hủy việc</button>` : `<button onclick="radOpsApp.adminTaskAction(${Number(t.id)}, 'reopen')" class="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">Mở lại</button>`}
          </div>
          ${historyHtml(t)}
        </div>`;
    }).join('');
  };

  P.adminTaskAction = async function (id, action) {
    let note = null;
    if (action === 'comment') { note = prompt('Nội dung nhắn thêm / nhắc việc:'); if (!note || !note.trim()) return; }
    else if (action === 'cancel') { if (!confirm('Hủy việc này? Người nhận sẽ được báo.')) return; note = prompt('Lý do hủy (không bắt buộc):') || null; }
    else if (!confirm('Mở lại việc này để người nhận làm tiếp?')) return;
    const { error } = await sb.rpc('cdha_admin_update_task', { p_id: id, p_action: action, p_note: note });
    if (error) return alert('❌ ' + C.cleanErr(error));
    C.toast('Đã cập nhật và báo người nhận');
    this.openInbox('sent', true);
  };

  P.openNewTaskForm = function (preselectIds) {
    const pre = Array.isArray(preselectIds) ? preselectIds : [];
    const me = acct(this);
    const staff = (this.data.staff || []).filter(s => s.roleKey !== 'auditor' && (!me || s.id !== me.staff_id));
    this.showModal(`
      <form onsubmit="event.preventDefault(); radOpsApp.submitNewTask()" class="p-5 space-y-2.5 text-xs max-h-[88vh] overflow-y-auto">
        <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">Giao việc / Nhắn tin riêng cho nhân viên</h3>
        <p class="text-[10.5px] text-slate-500">Mỗi người nhận một tin riêng, chỉ người đó và người giao xem được. Người nhận phải bấm <strong>Đã tiếp nhận</strong> và báo tiến độ.</p>
        <div>
          <div class="flex items-center justify-between"><label class="${LABEL} mb-0">Người nhận *</label>
            <label class="text-[10.5px] font-bold text-blue-600 flex items-center gap-1"><input type="checkbox" onchange="document.querySelectorAll('.nt-to').forEach(c => c.checked = this.checked)"> Chọn tất cả</label></div>
          <div class="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-1 max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl p-2">
            ${staff.map(s => `<label class="flex items-center gap-1.5 p-1 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-900"><input type="checkbox" class="nt-to" value="${esc(s.id)}" ${pre.includes(s.id) ? 'checked' : ''}><span class="truncate"><strong>${esc(s.name)}</strong> <span class="text-slate-400">${esc(s.role || '')}</span></span></label>`).join('')}
          </div>
        </div>
        <div><label class="${LABEL}">Tiêu đề *</label><input id="nt-title" required maxlength="200" placeholder="VD: Hoàn thiện hồ sơ gia hạn GPBX máy CT GE" class="${INPUT}"></div>
        <div><label class="${LABEL}">Nội dung</label><textarea id="nt-body" rows="4" maxlength="4000" placeholder="Yêu cầu cụ thể, tài liệu cần chuẩn bị…" class="${INPUT}"></textarea></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="${LABEL}">Mức độ</label><select id="nt-priority" class="${INPUT}"><option value="normal">Bình thường</option><option value="high">Ưu tiên</option><option value="urgent">KHẨN</option></select></div>
          <div><label class="${LABEL}">Hạn hoàn thành</label><input type="datetime-local" id="nt-due" class="${INPUT}"></div>
        </div>
        <div class="flex justify-end gap-2 pt-1"><button type="button" onclick="radOpsApp.openInbox('sent')" class="bg-slate-100 dark:bg-slate-700 font-bold py-2 px-3 rounded-xl">Hủy</button><button id="nt-btn" class="bg-blue-600 text-white font-bold py-2 px-4 rounded-xl">Gửi</button></div>
      </form>`, 'max-w-lg');
    this._inboxOpen = false;
  };

  P.submitNewTask = async function () {
    const ids = Array.from(document.querySelectorAll('.nt-to:checked')).map(c => c.value);
    if (!ids.length) return alert('Chọn ít nhất 1 người nhận.');
    const btn = document.getElementById('nt-btn'); if (btn) { btn.disabled = true; btn.textContent = 'Đang gửi…'; }
    const { data, error } = await sb.rpc('cdha_admin_send_task', {
      p_to_staff_ids: ids, p_title: document.getElementById('nt-title').value.trim(), p_body: document.getElementById('nt-body').value.trim(),
      p_priority: document.getElementById('nt-priority').value, p_due_at: toISO(document.getElementById('nt-due').value)
    });
    if (error) { if (btn) { btn.disabled = false; btn.textContent = 'Gửi'; } return alert('❌ ' + C.cleanErr(error)); }
    const skipped = ids.length - (data || 0);
    C.toast('Đã gửi cho ' + data + ' người' + (skipped ? ' • ' + skipped + ' người chưa có tài khoản / đang khóa' : ''), skipped ? 'warn' : undefined);
    this.inbox.sentFilter = 'open';
    this.openInbox('sent');
  };

  P.inboxFeedbackHtml = async function () {
    if (isAdmin(this)) {
      const { data, error } = await sb.rpc('cdha_admin_list_feedback');
      if (error) throw error;
      const list = data || [];
      const f = this.inbox.fbFilter || 'open';
      const shown = list.filter(x => f === 'all' ? true : f === 'open' ? ['new', 'seen', 'in_progress'].includes(x.status) : x.status === f);
      const chip = (k, label, n) => `<button onclick="radOpsApp.inbox.fbFilter='${k}'; radOpsApp.openInbox('feedback', true)" class="px-2 py-1 rounded-lg text-[10.5px] font-bold ${f === k ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}">${label} (${n})</button>`;
      return `
        <div class="text-[10.5px] text-slate-500 bg-slate-50 dark:bg-slate-900/60 rounded-xl p-2">🔒 Chỉ KTV Trưởng / Lãnh đạo Khoa xem được. Góp ý ẩn danh: máy chủ không lưu người gửi.</div>
        <div class="flex gap-1 flex-wrap">${chip('open', 'Cần xử lý', list.filter(x => ['new', 'seen', 'in_progress'].includes(x.status)).length)}${chip('new', 'Mới', list.filter(x => x.status === 'new').length)}${chip('resolved', 'Đã giải quyết', list.filter(x => x.status === 'resolved').length)}${chip('all', 'Tất cả', list.length)}</div>
        ${shown.length ? shown.map(x => `
          <div class="rounded-2xl border ${x.status === 'new' ? 'border-blue-300 dark:border-blue-800' : 'border-slate-200 dark:border-slate-700'} bg-white dark:bg-slate-800 p-3 space-y-1.5">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0"><div class="font-extrabold text-slate-900 dark:text-white">${esc(x.subject)}</div>
                <div class="text-[10.5px] text-slate-500">${x.is_anonymous ? '🕶️ Ẩn danh' : '👤 ' + esc(x.sender_name || '')} • ${esc(x.category)} • ${esc(fmt(x.created_at))}</div></div>
              ${badge(FB_STATUS[x.status] || [x.status, ''])}
            </div>
            <div class="text-[11.5px] text-slate-700 dark:text-slate-200 whitespace-pre-line">${esc(x.body)}</div>
            ${x.admin_reply ? `<div class="text-[11px] bg-emerald-50 dark:bg-emerald-950/40 rounded-lg p-1.5 text-emerald-900 dark:text-emerald-200">↩ ${esc(x.replied_by || '')}: ${esc(x.admin_reply)}</div>` : ''}
            <div class="grid grid-cols-[1fr_auto] gap-1.5 items-start">
              <textarea id="fb-reply-${Number(x.id)}" rows="2" placeholder="${x.is_anonymous ? 'Ẩn danh: người gửi không nhận được phản hồi riêng' : 'Phản hồi cho người góp ý (không bắt buộc)'}" class="${INPUT}"></textarea>
              <div class="flex flex-col gap-1">
                <select id="fb-status-${Number(x.id)}" class="${INPUT} py-1">${Object.keys(FB_STATUS).map(s => `<option value="${s}" ${s === (x.status === 'new' ? 'seen' : x.status) ? 'selected' : ''}>${FB_STATUS[s][0]}</option>`).join('')}</select>
                <button onclick="radOpsApp.saveFeedbackAdmin(${Number(x.id)})" class="px-2 py-1 rounded-lg bg-blue-600 text-white text-[10.5px] font-bold">Lưu</button>
              </div>
            </div>
          </div>`).join('') : '<div class="p-6 text-center text-slate-400">Không có góp ý nào.</div>'}`;
    }
    const { data, error } = await sb.rpc('cdha_my_feedback');
    if (error) throw error;
    const mine = data || [];
    return `
      <form onsubmit="event.preventDefault(); radOpsApp.submitFeedback()" class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
        <div class="font-extrabold text-slate-900 dark:text-white">✉️ Nhắn tin & góp ý cho Lãnh đạo Khoa</div>
        <div class="text-[10.5px] text-slate-500">🔒 Chỉ KTV Trưởng / Lãnh đạo Khoa đọc được. Đồng nghiệp không xem được.</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div><label class="${LABEL}">Chủ đề</label><select id="fb-cat" class="${INPUT}">${FB_CATEGORIES.map(c => `<option>${c}</option>`).join('')}</select></div>
          <div class="sm:col-span-2"><label class="${LABEL}">Tiêu đề *</label><input id="fb-subject" required maxlength="200" class="${INPUT}"></div>
        </div>
        <div><label class="${LABEL}">Nội dung *</label><textarea id="fb-body" required rows="4" maxlength="4000" placeholder="Vấn đề, đề xuất cải tiến…" class="${INPUT}"></textarea></div>
        <label class="flex items-start gap-2 text-[11px] text-slate-700 dark:text-slate-300"><input type="checkbox" id="fb-anon" class="mt-0.5">
          <span><strong>Gửi ẩn danh</strong> — máy chủ không lưu tên bạn, lãnh đạo khoa không biết ai gửi. Khi đó bạn sẽ không xem lại được góp ý này và không nhận phản hồi riêng.</span></label>
        <div class="flex justify-end"><button id="fb-btn" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold">Gửi tin nhắn</button></div>
      </form>
      <div class="font-bold text-slate-700 dark:text-slate-300 pt-1">Góp ý đã gửi (${mine.length})</div>
      ${mine.length ? mine.map(x => `
        <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-1">
          <div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="font-bold text-slate-900 dark:text-white">${esc(x.subject)}</div><div class="text-[10.5px] text-slate-500">${esc(x.category)} • ${esc(fmt(x.created_at))}</div></div>${badge(FB_STATUS[x.status] || [x.status, ''])}</div>
          <div class="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-line line-clamp-3">${esc(x.body)}</div>
          ${x.admin_reply ? `<div class="text-[11px] bg-emerald-50 dark:bg-emerald-950/40 rounded-lg p-1.5 text-emerald-900 dark:text-emerald-200">↩ <strong>${esc(x.replied_by || 'Lãnh đạo Khoa')}</strong> (${esc(fmtShort(x.replied_at))}): ${esc(x.admin_reply)}</div>` : ''}
        </div>`).join('') : '<div class="text-slate-400 text-center p-3">Chưa có.</div>'}`;
  };

  P.submitFeedback = async function () {
    const subject = document.getElementById('fb-subject').value.trim();
    const body = document.getElementById('fb-body').value.trim();
    const anon = document.getElementById('fb-anon').checked;
    if (!subject || !body) return alert('Nhập tiêu đề và nội dung.');
    if (anon && !confirm('Gửi ẩn danh? Bạn sẽ không xem lại được góp ý này.')) return;
    const btn = document.getElementById('fb-btn'); if (btn) { btn.disabled = true; btn.textContent = 'Đang gửi…'; }
    const { error } = await sb.rpc('cdha_submit_feedback', { p_category: document.getElementById('fb-cat').value, p_subject: subject, p_body: body, p_anonymous: anon });
    if (error) { if (btn) { btn.disabled = false; btn.textContent = 'Gửi góp ý'; } return alert('❌ ' + C.cleanErr(error)); }
    C.toast('✅ Đã gửi góp ý tới Lãnh đạo Khoa');
    this.openInbox('feedback', true);
  };

  P.saveFeedbackAdmin = async function (id) {
    const status = document.getElementById('fb-status-' + id).value;
    const reply = document.getElementById('fb-reply-' + id).value.trim();
    const { error } = await sb.rpc('cdha_admin_update_feedback', { p_id: id, p_status: status, p_reply: reply || null });
    if (error) return alert('❌ ' + C.cleanErr(error));
    C.toast('Đã lưu' + (reply ? ' và gửi phản hồi' : ''));
    this.openInbox('feedback', true);
  };

  P.inboxNotifHtml = async function () {
    const { data, error } = await sb.rpc('cdha_my_notifications', { p_limit: 100 });
    if (error) throw error;
    const list = data || [];
    if (!list.length) return '<div class="p-6 text-center text-slate-400">Chưa có thông báo.</div>';
    return list.map(n => `
      <button onclick="radOpsApp.openInbox('${n.kind === 'feedback' || n.kind === 'feedback_reply' ? 'feedback' : n.kind === 'task_update' ? 'sent' : 'tasks'}')" class="w-full text-left rounded-xl border ${n.read_at ? 'border-slate-200 dark:border-slate-700' : 'border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20'} p-2.5 flex items-start gap-2">
        <span class="text-sm leading-none">${n.kind === 'feedback' ? '💬' : n.kind === 'feedback_reply' ? '📩' : n.kind === 'task_update' ? '🔄' : '📌'}</span>
        <span class="min-w-0"><span class="block font-bold text-slate-900 dark:text-white">${esc(n.title)}</span>${n.body ? `<span class="block text-[10.5px] text-slate-500">${esc(n.body)}</span>` : ''}<span class="block text-[10px] text-slate-400 mt-0.5">${esc(fmt(n.created_at))}</span></span>
      </button>`).join('');
  };
})();
