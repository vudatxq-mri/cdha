// =============================================================================
// CĐHA VPI v5.1 — ĐỒNG BỘ MÁY CHỦ SUPABASE (cloud-v5.js)
// Nạp SAU upgrade-v5.js. Chỉ hoạt động khi config.js có supabaseUrl + supabaseAnonKey.
//  • Đăng nhập bằng Supabase Auth (tên đăng nhập + mật khẩu), phân quyền trên máy chủ
//  • Dữ liệu dùng chung mọi thiết bị, cập nhật tức thời, chống ghi đè (phiên bản + gộp thay đổi)
//  • Làm việc khi mất mạng, tự đồng bộ lại khi có mạng
//  • Quản lý tài khoản, nhật ký truy cập, lịch sử phiên bản trên máy chủ
// =============================================================================
(function () {
  'use strict';
  const CFG = window.VPI_CONFIG || {};
  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey) {
    console.info('[VPI cloud] Chưa cấu hình Supabase → chạy chế độ cục bộ.');
    // Trên tên miền thật (không phải máy cá nhân) tuyệt đối không cho chạy chế độ cục bộ:
    // đăng nhập cục bộ chỉ nằm trong trình duyệt, không an toàn cho vận hành.
    var h = location.hostname;
    var isDev = h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost');
    if (!isDev) {
      var block = function () {
        document.body.innerHTML = '<div style="font-family:sans-serif;max-width:480px;margin:20vh auto;padding:24px;text-align:center">' +
          '<h2>Hệ thống chưa được cấu hình máy chủ</h2>' +
          '<p>Vui lòng liên hệ Quản trị viên (KTV Trưởng) để hoàn tất cấu hình trước khi sử dụng.</p></div>';
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', block); else block();
    }
    return;
  }
  if (!window.supabase || !window.supabase.createClient || typeof RadOpsApp === 'undefined' || !window.VpiV5) {
    console.error('[VPI cloud] Thiếu thư viện supabase-js hoặc module v5.');
    return;
  }

  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'radops_vpi_sb_auth' }
  });
  window.VPI_CLOUD = true;
  // Dùng chung cho module hộp thư (messages-v54.js)
  window.VpiCloud = { sb, toast: (m, k) => toast(m, k), cleanErr: (e) => cleanErr(e), isOfflineError: (e) => isOfflineError(e) };

  const P = RadOpsApp.prototype;
  const S = VpiSec;
  const V5 = window.VpiV5;
  const esc = S.esc;
  const CACHE_KEY = 'radops_vpi_cloud_cache_v51';
  const EMAIL_DOMAIN = '@cdha-vpi.local';

  const SYNC_KEYS = ['hospital', 'devices', 'radiationRecords', 'staff', 'rooms', 'roomAssets',
    'assetInventorySessions', 'assetTransactions', 'maintenanceLogs', 'deviceLogs', 'transfers',
    'maintenanceSchedules', 'radiationCertificates', 'dosimetryReports', 'rewardsAndDisciplines', 'broadcastNotices'];
  const ADMIN_KEYS = ['hospital', 'radiationRecords', 'rooms', 'radiationCertificates', 'dosimetryReports', 'rewardsAndDisciplines'];
  const ADMIN_ROLES = ['truong_khoa', 'pho_khoa', 'phu_trach_khoa', 'admin', 'doctor'];
  const KEY_LABEL = {
    hospital: 'Thông tin bệnh viện', devices: 'Thiết bị', radiationRecords: 'Hồ sơ bức xạ', staff: 'Nhân sự',
    rooms: 'Phòng', roomAssets: 'Tài sản phòng', assetInventorySessions: 'Kiểm kê', assetTransactions: 'Biến động tài sản',
    maintenanceLogs: 'Nhật ký bảo trì', deviceLogs: 'Nhật ký vận hành', transfers: 'Điều chuyển',
    maintenanceSchedules: 'Lịch bảo trì', radiationCertificates: 'Chứng nhận ATBX', dosimetryReports: 'Liều kế',
    rewardsAndDisciplines: 'Khen thưởng/kỷ luật', broadcastNotices: 'Thông báo'
  };
  window.VpiCloud.KEY_LABEL = KEY_LABEL; window.VpiCloud.SYNC_KEYS = SYNC_KEYS;
  // Trường tính toán tại máy — không gửi lên máy chủ
  const DERIVED = {
    staff: ['daysLeft', 'status'],
    devices: ['licenseDaysLeft', 'licenseAlertLevel', 'inspectionDaysLeft', 'inspectionAlertLevel'],
    maintenanceSchedules: ['daysLeft'],
    radiationCertificates: ['daysLeft']
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  function canon(key, val) {
    const drop = DERIVED[key];
    if (!drop || !Array.isArray(val)) return val;
    return val.map(o => {
      if (!o || typeof o !== 'object') return o;
      const c = Object.assign({}, o);
      drop.forEach(k => delete c[k]);
      return c;
    });
  }
  const canonJson = (key, val) => JSON.stringify(canon(key, val === undefined ? null : val));

  function skeleton() {
    const d = clone(defaultData);
    d.auth.currentUserId = null;
    d.auth.locationMode = 'internal';
    d.auth.auditLogs = [];
    // Dữ liệu nghiệp vụ chỉ lấy từ máy chủ
    SYNC_KEYS.forEach(k => { if (Array.isArray(d[k])) d[k] = []; });
    d.urgentTasks = [];
    return d;
  }

  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { return null; }
  }
  function writeCache(app) {
    const c = app.cloud;
    if (!c || !c.uid) return;
    const payload = { uid: c.uid, account: c.account, base: c.base, data: {} };
    SYNC_KEYS.forEach(k => { payload.data[k] = app.data[k]; });
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(payload)); }
    catch (e) { console.warn('[VPI cloud] Không lưu được bộ nhớ đệm (đầy bộ nhớ).'); }
  }
  function clearCache() { try { localStorage.removeItem(CACHE_KEY); } catch (e) {} }

  // Gộp 3 chiều cho mảng có id: giữ thay đổi của cả máy này và máy khác
  function merge3(base, local, remote) {
    const isIdArray = (a) => Array.isArray(a) && a.every(o => o && typeof o === 'object' && o.id !== undefined && o.id !== null);
    if (!(isIdArray(local) && isIdArray(remote) && (base === null || base === undefined || isIdArray(base)))) return local;
    const B = new Map((base || []).map(o => [String(o.id), JSON.stringify(o)]));
    const L = new Map(local.map(o => [String(o.id), o]));
    const result = remote.slice();
    const idxOf = (id) => result.findIndex(o => String(o.id) === id);
    // Xóa ở máy này
    for (const [id, bj] of B) {
      if (!L.has(id)) {
        const ri = idxOf(id);
        if (ri !== -1 && JSON.stringify(result[ri]) === bj) result.splice(ri, 1);
      }
    }
    // Thêm / sửa ở máy này
    local.forEach((o, li) => {
      const id = String(o.id);
      const bj = B.get(id);
      const lj = JSON.stringify(o);
      const ri = idxOf(id);
      if (bj === undefined) {
        if (ri === -1) { if (li < local.length / 2) result.unshift(o); else result.push(o); }
        else result[ri] = o;
      } else if (bj !== lj && ri !== -1) {
        result[ri] = o;
      }
    });
    return result;
  }

  function isAdminRole(role) { return ADMIN_ROLES.includes(role); }
  function isOfflineError(e) {
    const m = String((e && (e.message || e.details)) || e || '');
    return !navigator.onLine || /fetch|network|Load failed|NetworkError/i.test(m);
  }
  function cleanErr(e) {
    return String((e && e.message) || e || 'Lỗi không xác định').replace(/^[A-Z_]+:\s*/, '');
  }

  // ---------------------------------------------------------------------------
  // TRẠNG THÁI ĐỒNG BỘ (thanh trên cùng)
  // ---------------------------------------------------------------------------
  function setStatus(app, state, msg) {
    app.cloud.status = state;
    const el = document.getElementById('cloud-status');
    if (!el) return;
    const map = {
      ok: ['☁️ Đã đồng bộ', 'bg-emerald-900/60 text-emerald-300 border-emerald-700/60'],
      saving: ['⏳ Đang lưu…', 'bg-blue-900/60 text-blue-300 border-blue-700/60'],
      offline: ['📴 Ngoại tuyến – sẽ tự đồng bộ', 'bg-amber-900/60 text-amber-300 border-amber-700/60'],
      error: ['⚠️ Lỗi đồng bộ', 'bg-red-900/60 text-red-300 border-red-700/60'],
      idle: ['☁️ Máy chủ', 'bg-slate-800 text-slate-300 border-slate-700']
    };
    const [text, cls] = map[state] || map.idle;
    el.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap truncate max-w-[45vw] ' + cls;
    el.textContent = text;
    el.title = msg || '';
    el.classList.remove('hidden');
  }

  function toast(msg, kind) {
    let box = document.getElementById('vpi-toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'vpi-toast';
      box.style.cssText = 'position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:9999;max-width:92vw;';
      document.body.appendChild(box);
    }
    const item = document.createElement('div');
    item.className = 'mb-2 px-3 py-2 rounded-xl shadow-lg text-xs font-semibold ' +
      (kind === 'error' ? 'bg-red-600 text-white' : kind === 'warn' ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-white');
    item.textContent = msg;
    box.appendChild(item);
    setTimeout(() => item.remove(), 5000);
  }

  // ---------------------------------------------------------------------------
  // KHỞI TẠO / NẠP DỮ LIỆU
  // ---------------------------------------------------------------------------
  P.loadData = function () {
    this.cloud = { ready: false, booting: false, account: null, uid: null, base: {}, status: 'idle',
                   pushing: false, again: false, timer: null, pendingRender: false, channel: null };
    const d = skeleton();
    V5.refreshDerived(d);
    return d;
  };

  function applyServerAndCache(app, rows, cache) {
    const next = skeleton();
    next.settings = app.data.settings || next.settings;
    const base = {};
    let dirty = false;
    rows.forEach(r => {
      if (!SYNC_KEYS.includes(r.key)) return;
      next[r.key] = r.data;
      base[r.key] = { v: r.version, json: canonJson(r.key, r.data) };
    });
    // Thay đổi làm khi mất mạng (còn trong bộ nhớ đệm) → gộp vào bản máy chủ
    if (cache && cache.uid === app.cloud.uid && cache.base && cache.data) {
      SYNC_KEYS.forEach(k => {
        const cb = cache.base[k];
        if (!cb || cache.data[k] === undefined) return;
        const localJson = canonJson(k, cache.data[k]);
        if (localJson === cb.json) return;
        const remote = next[k];
        next[k] = merge3(JSON.parse(cb.json), canon(k, cache.data[k]), canon(k, remote));
        dirty = true;
      });
    }
    V5.stripSecrets(next);
    S.sanitizeDeep(next);
    next.auth.currentUserId = app.cloud.account ? app.cloud.account.staff_id : null;
    V5.refreshDerived(next);
    app.data = next;
    app.cloud.base = base;
    return dirty;
  }

  P.cloudBoot = async function () {
    const c = this.cloud;
    if (c.booting) return;
    c.booting = true;
    try {
      const { data } = await sb.auth.getSession();
      if (data && data.session) await this.cloudAfterAuth(data.session);
    } catch (e) {
      console.error('[VPI cloud] boot', e);
    }
    c.ready = true;
    c.booting = false;
    this.render();
  };

  P.cloudAfterAuth = async function (session) {
    const c = this.cloud;
    c.uid = session.user.id;
    const cache = readCache();
    try {
      const { data, error } = await sb.rpc('my_account');
      if (error) throw error;
      const acc = Array.isArray(data) ? data[0] : data;
      if (!acc) {
        await sb.auth.signOut();
        c.account = null; c.uid = null;
        c.loginError = 'Tài khoản đăng nhập chưa được gắn với nhân sự nào. Liên hệ quản trị viên.';
        return;
      }
      c.account = acc;
      if (acc.disabled) return;
      if (acc.must_change) return;
      await this.cloudFetchAll(cache);
      if (acc.is_admin) this.cloudCheckResetRequests();
    } catch (e) {
      if (isOfflineError(e) && cache && cache.uid === c.uid && cache.account) {
        // Mất mạng: dùng dữ liệu đệm gần nhất
        c.account = cache.account;
        applyServerAndCache(this, Object.keys(cache.base || {}).map(k => ({ key: k, version: cache.base[k].v, data: JSON.parse(cache.base[k].json) })), cache);
        setStatus(this, 'offline');
        this.cloudSchedulePush();
        return;
      }
      throw e;
    }
  };

  P.cloudFetchAll = async function (cache) {
    const c = this.cloud;
    const { data: rows, error } = await sb.from('app_sections').select('key,data,version');
    if (error) throw error;
    c.needsSeed = !rows || rows.length === 0;
    if (c.needsSeed) return;
    const dirty = applyServerAndCache(this, rows, cache);
    writeCache(this);
    setStatus(this, 'ok');
    this.cloudSubscribe();
    if (dirty) { toast('Đang đồng bộ các thay đổi làm khi mất mạng…'); this.cloudSchedulePush(); }
  };

  // ---------------------------------------------------------------------------
  // CẬP NHẬT TỨC THỜI TỪ MÁY KHÁC
  // ---------------------------------------------------------------------------
  P.cloudSubscribe = function () {
    const c = this.cloud;
    if (c.channel) return;
    c.remoteTimers = {};
    c.channel = sb.channel('vpi-app-sections')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_sections' }, (payload) => {
        const key = (payload.new && payload.new.key) || (payload.old && payload.old.key);
        if (!key) return;
        clearTimeout(c.remoteTimers[key]);
        c.remoteTimers[key] = setTimeout(() => this.cloudPullKey(key), 400);
      })
      .subscribe();
    if (!c.listeners) {
      c.listeners = true;
      window.addEventListener('online', () => { setStatus(this, 'saving'); this.cloudPullChanged().then(() => this.cloudSchedulePush()); });
      window.addEventListener('offline', () => setStatus(this, 'offline'));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.cloudPullChanged(); });
      setInterval(() => { if (this.cloudIsDirty()) this.cloudSchedulePush(); }, 30000);
    }
  };

  P.cloudIsDirty = function () {
    return SYNC_KEYS.some(k => this.cloud.base[k] && canonJson(k, this.data[k]) !== this.cloud.base[k].json);
  };

  P.cloudPullChanged = async function () {
    if (!this.cloud.account || this.cloud.needsSeed) return;
    try {
      const { data, error } = await sb.from('app_sections').select('key,version');
      if (error) throw error;
      for (const r of data) {
        const b = this.cloud.base[r.key];
        if (!b || r.version > b.v) await this.cloudPullKey(r.key);
      }
    } catch (e) { if (isOfflineError(e)) setStatus(this, 'offline'); }
  };

  P.cloudPullKey = async function (key) {
    if (!SYNC_KEYS.includes(key) || !this.cloud.account) return;
    try {
      const { data: row, error } = await sb.from('app_sections').select('key,data,version').eq('key', key).maybeSingle();
      if (error || !row) return;
      const b = this.cloud.base[key];
      if (b && row.version <= b.v) return;
      const localJson = canonJson(key, this.data[key]);
      let value = row.data;
      const localDirty = b && localJson !== b.json;
      if (localDirty) value = merge3(JSON.parse(b.json), canon(key, this.data[key]), canon(key, row.data));
      this.data[key] = S.sanitizeDeep(clone(value));
      this.cloud.base[key] = { v: row.version, json: canonJson(key, row.data) };
      V5.refreshDerived(this.data);
      writeCache(this);
      if (localDirty) this.cloudSchedulePush();
      this.cloudSoftRender();
    } catch (e) { console.warn('[VPI cloud] pull', key, e); }
  };

  // Không vẽ lại khi người dùng đang mở hộp thoại (tránh mất nội dung đang nhập)
  P.cloudSoftRender = function () {
    const modal = document.getElementById('modal-container');
    if (modal && modal.innerHTML.trim()) { this.cloud.pendingRender = true; return; }
    this.render();
  };
  const origClose = P.closeModal;
  P.closeModal = function () {
    const r = origClose.apply(this, arguments);
    if (this.cloud && this.cloud.pendingRender) { this.cloud.pendingRender = false; setTimeout(() => this.render(), 0); }
    return r;
  };

  // ---------------------------------------------------------------------------
  // LƯU LÊN MÁY CHỦ
  // ---------------------------------------------------------------------------
  P.saveData = function () {
    if (!this.data) return;
    V5.stripSecrets(this.data);
    S.sanitizeDeep(this.data);
    if (!this.cloud || !this.cloud.account) return;
    writeCache(this);
    this.cloudSchedulePush();
  };

  P.cloudSchedulePush = function () {
    clearTimeout(this.cloud.timer);
    this.cloud.timer = setTimeout(() => this.cloudPush(), 700);
  };

  P.cloudCanWrite = function (key) {
    const a = this.cloud.account;
    if (!a || a.disabled || a.must_change || a.role_key === 'auditor') return false;
    if (isAdminRole(a.role_key)) return true;
    return !ADMIN_KEYS.includes(key);
  };

  P.cloudRevertKey = function (key) {
    const b = this.cloud.base[key];
    if (b) this.data[key] = JSON.parse(b.json);
    V5.refreshDerived(this.data);
  };

  P.cloudPush = async function () {
    const c = this.cloud;
    if (!c.account || c.needsSeed) return;
    if (c.pushing) { c.again = true; return; }
    c.pushing = true;
    let reverted = false;
    try {
      for (const key of SYNC_KEYS) {
        const json = canonJson(key, this.data[key]);
        const b = c.base[key];
        if (b && b.json === json) continue;
        if (!b && !isAdminRole(c.account.role_key)) continue;
        if (!this.cloudCanWrite(key)) {
          this.cloudRevertKey(key);
          reverted = true;
          toast('Bạn không có quyền sửa “' + (KEY_LABEL[key] || key) + '”. Thay đổi không được lưu.', 'warn');
          continue;
        }
        setStatus(this, 'saving');
        const r = await this.cloudSaveKey(key, json, 0);
        if (r === 'reverted') reverted = true;
      }
      setStatus(this, 'ok');
    } catch (e) {
      if (isOfflineError(e)) setStatus(this, 'offline');
      else { setStatus(this, 'error', cleanErr(e)); toast('Lỗi lưu máy chủ: ' + cleanErr(e), 'error'); }
    } finally {
      c.pushing = false;
      writeCache(this);
      if (reverted) this.cloudSoftRender();
      if (c.again) { c.again = false; this.cloudSchedulePush(); }
    }
  };

  P.cloudSaveKey = async function (key, json, attempt) {
    const c = this.cloud;
    const b = c.base[key];
    const { data: newV, error } = await sb.rpc('save_section', { p_key: key, p_data: JSON.parse(json), p_expected: b ? b.v : 0 });
    if (!error) { c.base[key] = { v: Number(newV), json }; return 'ok'; }
    const msg = String(error.message || '');
    if (msg.indexOf('CONFLICT') === 0 && attempt < 3) {
      // Máy khác vừa lưu: tải bản mới, gộp thay đổi của mình rồi lưu lại
      const { data: row, error: e2 } = await sb.from('app_sections').select('key,data,version').eq('key', key).single();
      if (e2) throw e2;
      const merged = merge3(b ? JSON.parse(b.json) : null, JSON.parse(json), canon(key, row.data));
      c.base[key] = { v: row.version, json: canonJson(key, row.data) };
      this.data[key] = S.sanitizeDeep(clone(merged));
      V5.refreshDerived(this.data);
      const mj = canonJson(key, this.data[key]);
      if (mj === c.base[key].json) { this.cloudSoftRender(); return 'ok'; }
      const r = await this.cloudSaveKey(key, mj, attempt + 1);
      this.cloudSoftRender();
      return r;
    }
    if (msg.indexOf('FORBIDDEN') === 0) {
      this.cloudRevertKey(key);
      toast(cleanErr(error), 'warn');
      return 'reverted';
    }
    throw error;
  };

  // ---------------------------------------------------------------------------
  // NGƯỜI DÙNG HIỆN TẠI & QUYỀN (lấy từ máy chủ, không tin dữ liệu trên máy)
  // ---------------------------------------------------------------------------
  P.getCurrentUser = function () {
    const a = this.cloud && this.cloud.account;
    if (!a || a.disabled) return null;
    const m = (this.data.staff || []).find(s => s.id === a.staff_id);
    if (m) return m;
    if (!this.cloud._placeholder || this.cloud._placeholder.id !== a.staff_id) {
      const role = this.data.auth.roles[a.role_key] || {};
      this.cloud._placeholder = { id: a.staff_id, code: a.staff_id, name: a.display_name || a.username, role: role.title || a.role_key,
        roleKey: a.role_key, username: a.username, documents: [], assignedRooms: [] };
    }
    return this.cloud._placeholder;
  };

  P.getCurrentUserRole = function () {
    const roles = this.data.auth.roles;
    const a = this.cloud && this.cloud.account;
    if (!a) return roles.technician;
    return roles[a.role_key] || roles.technician;
  };

  // ---------------------------------------------------------------------------
  // GIAO DIỆN: đăng nhập, đổi mật khẩu bắt buộc, khởi tạo dữ liệu
  // ---------------------------------------------------------------------------
  const INPUT = 'w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500';
  const wrap = (inner) => `<div class="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-50 dark:bg-slate-900"><div class="max-w-md mx-auto space-y-4">${inner}</div></div><div id="modal-container"></div>`;
  const brand = (sub) => `
    <div class="bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 text-white p-5 rounded-3xl text-center space-y-1">
      <img src="logo-vpi.png" alt="Logo" class="w-14 h-14 mx-auto rounded-2xl bg-white p-1.5">
      <div class="text-[10px] uppercase font-bold tracking-widest text-blue-200 mt-2">Bệnh viện Vĩnh Phúc VPI</div>
      <h1 class="text-base font-extrabold">Khoa Chẩn đoán hình ảnh</h1>
      <p class="text-xs text-blue-200">${sub}</p>
    </div>`;

  const origRenderAny = P.render;
  P.render = function () {
    const appEl = document.getElementById('app-container');
    if (!appEl) return;
    const c = this.cloud;
    const paint = (html) => { appEl.innerHTML = html; if (window.lucide) window.lucide.createIcons(); };

    if (!c.ready) {
      if (!c.booting) this.cloudBoot();
      return paint(`<div class="flex items-center justify-center h-full"><div class="text-center space-y-2 text-slate-400"><div class="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div><p class="text-xs font-semibold">Đang kết nối máy chủ CĐHA VPI…</p></div></div>`);
    }
    if (!c.account) return paint(this.renderCloudLogin());
    if (c.account.disabled) return paint(wrap(brand('Tài khoản đã bị khóa') + `<button onclick="radOpsApp.cloudLogout(true)" class="w-full bg-slate-800 text-white font-bold py-3 rounded-xl text-sm">Đăng xuất</button>`));
    if (c.account.must_change) return paint(this.renderCloudForcedChange());
    if (c.needsSeed) return paint(this.renderSeedScreen());
    try { V5.refreshDerived(this.data); } catch (e) {}
    const r = V5.baseRender.call(this);
    if (c.status) setStatus(this, c.status);
    return r;
  };

  P.renderCloudLogin = function () {
    const err = this.cloud.loginError || '';
    return wrap(brand('Hệ thống Quản lý Thiết bị & An toàn bức xạ') + `
      <form onsubmit="event.preventDefault(); radOpsApp.handleCloudLogin();" class="bg-white dark:bg-slate-800 rounded-3xl p-5 border border-slate-200 dark:border-slate-700 shadow-md space-y-3 text-xs">
        <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">🔐 Đăng nhập</h3>
        <div>
          <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Tên đăng nhập</label>
          <input id="cl-user" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required class="${INPUT} font-mono">
        </div>
        <div>
          <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Mật khẩu</label>
          <input id="cl-pass" type="password" autocomplete="current-password" required class="${INPUT}">
        </div>
        <div id="cl-err" class="${err ? '' : 'hidden'} bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 p-2.5 rounded-xl font-semibold">${esc(err)}</div>
        <button id="cl-btn" type="submit" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-3 rounded-xl text-sm">Đăng nhập</button>
        <div class="flex items-center justify-between gap-2">
          <button type="button" onclick="radOpsApp.toggleForgotPassword(true)" class="text-[12px] font-bold text-blue-600 dark:text-blue-400 hover:underline">Quên mật khẩu?</button>
          <span class="text-[10.5px] text-slate-400 text-right">Chưa có tài khoản? Liên hệ KTV Trưởng</span>
        </div>
      </form>
      <form id="forgot-box" onsubmit="event.preventDefault(); radOpsApp.submitForgotPassword();" class="${this.cloud.forgotOpen ? '' : 'hidden'} bg-white dark:bg-slate-800 rounded-3xl p-5 border border-amber-200 dark:border-amber-900 shadow-md space-y-3 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">🔑 Quên mật khẩu</h3>
          <button type="button" onclick="radOpsApp.toggleForgotPassword(false)" class="text-slate-400 hover:text-slate-600 text-base leading-none">✕</button>
        </div>
        <p class="text-[11px] text-slate-600 dark:text-slate-300">Gửi yêu cầu cấp lại mật khẩu tới KTV Trưởng / Lãnh đạo Khoa. Quản trị sẽ cấp <strong>mật khẩu tạm</strong> và trao trực tiếp cho bạn; đăng nhập xong bạn đặt mật khẩu mới.</p>
        <div>
          <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Tên đăng nhập</label>
          <input id="fg-user" type="text" autocapitalize="none" spellcheck="false" required class="${INPUT} font-mono">
        </div>
        <div>
          <label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Lời nhắn <span class="font-normal text-slate-400">(không bắt buộc: ca trực, nơi nhận…)</span></label>
          <input id="fg-note" type="text" maxlength="200" class="${INPUT}">
        </div>
        <div id="fg-msg" class="hidden p-2.5 rounded-xl font-semibold"></div>
        <button id="fg-btn" type="submit" class="w-full bg-amber-500 hover:bg-amber-600 text-white font-extrabold py-2.5 rounded-xl text-sm">Gửi yêu cầu cấp lại</button>
        <p class="text-[10.5px] text-slate-400">Không ai (kể cả quản trị) xem được mật khẩu cũ của bạn. Không gửi mật khẩu qua tin nhắn.</p>
      </form>
      <div class="text-center text-[10px] text-slate-400">Dữ liệu lưu trên máy chủ bảo mật • Kết nối mã hóa HTTPS</div>`);
  };

  P.handleCloudLogin = async function () {
    const user = (document.getElementById('cl-user')?.value || '').trim().toLowerCase();
    const pass = document.getElementById('cl-pass')?.value || '';
    const errEl = document.getElementById('cl-err');
    const btn = document.getElementById('cl-btn');
    const show = (m) => { if (errEl) { errEl.textContent = m; errEl.classList.remove('hidden'); } };
    if (!/^[a-z0-9._-]{3,40}$/.test(user)) return show('Tên đăng nhập không hợp lệ.');
    if (btn) { btn.disabled = true; btn.textContent = 'Đang đăng nhập…'; }
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email: user + EMAIL_DOMAIN, password: pass });
      if (error) {
        const m = String(error.message || '');
        show(/invalid/i.test(m) ? '❌ Sai tên đăng nhập hoặc mật khẩu.' : /banned/i.test(m) ? '⛔ Tài khoản đã bị khóa.' : /rate|too many/i.test(m) ? '⛔ Thử quá nhiều lần. Vui lòng đợi vài phút.' : isOfflineError(error) ? '📴 Không kết nối được máy chủ. Kiểm tra mạng hoặc cấu hình config.js.' : 'Lỗi đăng nhập: ' + m);
        return;
      }
      this.cloud.loginError = '';
      this.cloud._tmpPw = pass; // chỉ giữ trong bộ nhớ để đổi mật khẩu tạm, xóa ngay sau đó
      await this.cloudAfterAuth(data.session);
      if (this.cloud.account && !this.cloud.account.must_change) this.cloud._tmpPw = null;
      this.cloudLog('Đăng nhập thành công');
      this.isSessionLocked = false;
      this.lastUserActivity = Date.now();
      this.render();
    } catch (e) {
      show(isOfflineError(e) ? '📴 Không kết nối được máy chủ. Kiểm tra mạng.' : 'Lỗi: ' + cleanErr(e));
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Đăng nhập'; }
    }
  };

  // ---------------------------------------------------------------------------
  // QUÊN MẬT KHẨU: gửi yêu cầu cấp lại → quản trị cấp mật khẩu tạm
  // (cần chạy supabase/04-quen-mat-khau.sql)
  // ---------------------------------------------------------------------------
  P.toggleForgotPassword = function (open) {
    this.cloud.forgotOpen = !!open;
    const box = document.getElementById('forgot-box');
    if (box) box.classList.toggle('hidden', !open);
    if (open) {
      const u = document.getElementById('cl-user')?.value || '';
      const f = document.getElementById('fg-user');
      if (f) { if (u && !f.value) f.value = u; f.focus(); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    }
  };
  P.submitForgotPassword = async function () {
    const user = (document.getElementById('fg-user')?.value || '').trim().toLowerCase();
    const note = (document.getElementById('fg-note')?.value || '').trim().slice(0, 200);
    const msg = document.getElementById('fg-msg');
    const btn = document.getElementById('fg-btn');
    const show = (t, ok) => { if (!msg) return; msg.textContent = t; msg.className = 'p-2.5 rounded-xl font-semibold ' + (ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900' : 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900'); };
    if (!/^[a-z0-9._-]{3,40}$/.test(user)) return show('Tên đăng nhập không hợp lệ (chữ thường không dấu, số, . _ -).');
    if (btn) { btn.disabled = true; btn.textContent = 'Đang gửi…'; }
    try {
      const { data, error } = await sb.rpc('request_password_reset', { p_username: user, p_note: note || null });
      if (error) throw error;
      if (data === 'BUSY') return show('Hệ thống đang nhận quá nhiều yêu cầu. Thử lại sau ít phút hoặc gặp trực tiếp KTV Trưởng.');
      show('✅ Đã gửi yêu cầu. KTV Trưởng / Lãnh đạo Khoa sẽ cấp mật khẩu tạm và trao trực tiếp cho bạn. Nếu cần gấp, gọi trực tiếp cho KTV Trưởng.', true);
      if (btn) btn.classList.add('hidden');
    } catch (e) {
      if (isOfflineError(e)) show('📴 Không kết nối được máy chủ. Kiểm tra mạng.');
      else if (/request_password_reset|function|schema cache/i.test(String(e.message || ''))) show('Chức năng chưa được bật trên máy chủ. Vui lòng liên hệ trực tiếp KTV Trưởng / Lãnh đạo Khoa để được cấp mật khẩu tạm.');
      else show('Lỗi: ' + cleanErr(e));
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Gửi yêu cầu cấp lại'; }
    }
  };
  P.cloudFetchResetRequests = async function () {
    try {
      const { data, error } = await sb.rpc('admin_list_reset_requests');
      if (error) return null;
      return data || [];
    } catch (e) { return null; }
  };
  P.cloudCheckResetRequests = async function () {
    const list = await this.cloudFetchResetRequests();
    this.cloud.resetRequests = list || [];
    if (list && list.length) toast('🔑 Có ' + list.length + ' yêu cầu cấp lại mật khẩu — xem ở Nhân sự → Quản lý tài khoản', 'warn');
  };
  P.closeResetRequest = async function (id, status, silent) {
    const { error } = await sb.rpc('admin_close_reset_request', { p_id: Number(id), p_status: status });
    if (error && !silent) { alert('❌ ' + cleanErr(error)); return; }
    if (!silent) this.openAccountListModal();
  };

  P.cloudLog = function (action, detail) {
    const a = this.cloud.account;
    if (!a) return;
    sb.from('audit_logs').insert({ username: a.username, action: String(action).slice(0, 500),
      detail: detail ? String(detail).slice(0, 2000) : null, user_agent: navigator.userAgent.slice(0, 300) })
      .then(() => {}, () => {});
  };
  V5.onAudit = (entry) => {
    const app = window.radOpsApp;
    if (app && app.cloud && app.cloud.account && entry && !/Đăng nhập thành công/.test(entry.action)) app.cloudLog(entry.action);
  };

  P.cloudLogout = async function (skipConfirm) {
    if (!skipConfirm && !confirm('Đăng xuất khỏi hệ thống?')) return;
    if (this.cloud.account) this.cloudLog('Đăng xuất');
    try { if (this.cloudIsDirty()) await this.cloudPush(); } catch (e) {}
    try { if (this.cloud.channel) await sb.removeChannel(this.cloud.channel); } catch (e) {}
    try { await sb.auth.signOut(); } catch (e) {}
    clearCache();
    const settings = this.data.settings;
    this.data = skeleton();
    this.data.settings = settings;
    Object.assign(this.cloud, { account: null, uid: null, base: {}, channel: null, needsSeed: false, _tmpPw: null, _placeholder: null });
    this.isSessionLocked = false;
    this.closeModal();
    this.render();
  };
  P.logout = function () { return this.cloudLogout(false); };
  P.forceLogout = function () { return this.cloudLogout(true); };

  P.openPinLoginModal = function () {
    alert('Ở chế độ máy chủ, mỗi người dùng tài khoản riêng. Hãy đăng xuất rồi đăng nhập bằng tài khoản khác.');
  };
  P.switchUser = function () { this.openPinLoginModal(); return false; };

  P.unlockSession = async function (secret) {
    try {
      const { data, error } = await sb.rpc('verify_my_secret', { p_secret: String(secret || '') });
      if (error) {
        if (/LOCKED/.test(error.message)) { alert('⛔ ' + cleanErr(error) + '. Đăng xuất để bảo vệ tài khoản.'); return this.cloudLogout(true); }
        throw error;
      }
      if (data === true) { this.isSessionLocked = false; this.lastUserActivity = Date.now(); this.render(); }
      else alert('❌ Mã PIN / mật khẩu không đúng.');
    } catch (e) {
      alert(isOfflineError(e) ? 'Không kết nối được máy chủ để xác thực.' : 'Lỗi: ' + cleanErr(e));
    }
  };

  function pwForm(prefix, needCurrent, pinRequired) {
    return `
      ${needCurrent ? `<div><label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Mật khẩu hiện tại</label><input type="password" id="${prefix}-cur" autocomplete="current-password" class="${INPUT}"></div>` : ''}
      <div><label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Mật khẩu mới <span class="text-red-500">*</span></label><input type="password" id="${prefix}-new" autocomplete="new-password" placeholder="Ít nhất 8 ký tự, có chữ và số" class="${INPUT}"></div>
      <div><label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Nhập lại mật khẩu mới <span class="text-red-500">*</span></label><input type="password" id="${prefix}-new2" autocomplete="new-password" class="${INPUT}"></div>
      <div><label class="block font-bold mb-1 text-slate-700 dark:text-slate-300">Mã PIN mở khóa nhanh (4–6 số) ${pinRequired ? '<span class="text-red-500">*</span>' : '<span class="font-normal text-slate-400">(để trống nếu giữ nguyên)</span>'}</label><input type="password" id="${prefix}-pin" inputmode="numeric" maxlength="6" autocomplete="off" class="${INPUT} font-mono tracking-widest"></div>
      <div id="${prefix}-err" class="hidden bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 p-2.5 rounded-xl font-semibold"></div>`;
  }
  function readForm(prefix, pinRequired) {
    const v = (id) => document.getElementById(prefix + '-' + id)?.value || '';
    const f = { cur: v('cur'), pw: v('new'), pw2: v('new2'), pin: v('pin').trim() };
    f.error = S.passwordProblem(f.pw) || (f.pw !== f.pw2 ? 'Hai lần nhập mật khẩu mới không khớp.' : '') ||
      ((pinRequired || f.pin) ? S.pinProblem(f.pin) : '');
    return f;
  }
  function formErr(prefix, msg) {
    const el = document.getElementById(prefix + '-err');
    if (el) { el.textContent = msg; el.classList.remove('hidden'); } else alert(msg);
  }

  P.renderCloudForcedChange = function () {
    const a = this.cloud.account;
    const needCur = !this.cloud._tmpPw;
    return wrap(brand('Đặt mật khẩu riêng') + `
      <div class="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 rounded-2xl text-xs text-amber-900 dark:text-amber-200">
        Xin chào <strong>${esc(a.display_name || a.username)}</strong>. Bạn đang dùng mật khẩu tạm — hãy đặt mật khẩu và mã PIN riêng.
      </div>
      <form onsubmit="event.preventDefault(); radOpsApp.submitChangePassword(true);" class="bg-white dark:bg-slate-800 rounded-3xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm space-y-3 text-xs">
        ${pwForm('cp', needCur, true)}
        <button type="submit" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-3 rounded-xl text-sm">Lưu & tiếp tục</button>
        <button type="button" onclick="radOpsApp.cloudLogout(true)" class="w-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 rounded-xl">Đăng xuất</button>
      </form>`);
  };

  P.openChangePasswordModal = function () {
    this.showModal(`
      <form onsubmit="event.preventDefault(); radOpsApp.submitChangePassword(false);" class="p-5 space-y-3 text-xs">
        <div class="flex items-start justify-between">
          <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Đổi mật khẩu & mã PIN</h3>
          <button type="button" onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        ${pwForm('cp', true, false)}
        <button type="submit" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-3 rounded-xl">Lưu thay đổi</button>
      </form>`);
  };

  P.submitChangePassword = async function (forced) {
    const f = readForm('cp', !!forced);
    if (f.error) return formErr('cp', f.error);
    const cur = (forced && this.cloud._tmpPw) ? this.cloud._tmpPw : f.cur;
    if (!cur) return formErr('cp', 'Vui lòng nhập mật khẩu hiện tại.');
    try {
      const { data, error } = await sb.rpc('change_my_password', { p_old: cur, p_new: f.pw, p_pin: f.pin || null });
      if (error) return formErr('cp', cleanErr(error));
      if (data === 'WRONG_PASSWORD') return formErr('cp', 'Mật khẩu hiện tại không đúng.');
      this.cloud._tmpPw = null;
      this.closeModal();
      if (forced) {
        this.cloud.account.must_change = false;
        setStatus(this, 'saving');
        await this.cloudFetchAll(readCache());
        this.render();
      }
      alert('✅ Đã đổi mật khẩu' + (f.pin ? ' và mã PIN' : '') + ' thành công.');
    } catch (e) {
      formErr('cp', isOfflineError(e) ? 'Không kết nối được máy chủ.' : cleanErr(e));
    }
  };

  // ---------------------------------------------------------------------------
  // KHỞI TẠO DỮ LIỆU MÁY CHỦ LẦN ĐẦU (chỉ quản trị viên)
  // ---------------------------------------------------------------------------
  function legacyLocalData() {
    try {
      const raw = localStorage.getItem('radops_vpi_data_v4_rbac');
      if (!raw) return null;
      const d = JSON.parse(raw);
      return d && Array.isArray(d.staff) && d.staff.length ? d : null;
    } catch (e) { return null; }
  }
  function summarize(d) {
    return (d.devices || []).length + ' thiết bị • ' + (d.staff || []).length + ' nhân sự • ' + (d.deviceLogs || []).length + ' nhật ký vận hành';
  }

  P.renderSeedScreen = function () {
    const a = this.cloud.account;
    if (!a.is_admin) {
      return wrap(brand('Máy chủ chưa có dữ liệu') + `
        <div class="bg-white dark:bg-slate-800 rounded-2xl p-4 text-xs text-slate-600 dark:text-slate-300">Quản trị viên chưa khởi tạo dữ liệu trên máy chủ. Vui lòng quay lại sau.</div>
        <button onclick="radOpsApp.cloudLogout(true)" class="w-full bg-slate-800 text-white font-bold py-3 rounded-xl text-sm">Đăng xuất</button>`);
    }
    const legacy = legacyLocalData();
    const fullSeed = (defaultData.staff || []).length > 0;
    const opt = (id, title, desc, enabled) => `
      <button ${enabled ? '' : 'disabled'} onclick="radOpsApp.seedFrom('${id}')" class="w-full text-left p-3 rounded-2xl border ${enabled ? 'border-blue-300 bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700' : 'border-slate-200 bg-slate-100 dark:bg-slate-900 opacity-50'}">
        <div class="font-extrabold text-slate-900 dark:text-white text-xs">${title}</div>
        <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${desc}</div>
      </button>`;
    return wrap(brand('Khởi tạo dữ liệu máy chủ') + `
      <div class="text-xs text-slate-600 dark:text-slate-300">Máy chủ đang trống. Chọn nguồn dữ liệu để tải lên <strong>một lần</strong>:</div>
      ${opt('legacy', '1. Dữ liệu App cũ trên trình duyệt này', legacy ? esc(summarize(legacy)) : 'Không tìm thấy (hãy mở bằng đúng trình duyệt đã dùng App cũ)', !!legacy)}
      ${opt('file', '2. Tệp sao lưu JSON', 'Tệp xuất từ App cũ: Cài đặt → Sao lưu / Xuất dữ liệu', true)}
      ${opt('full', '3. Dữ liệu gốc đầy đủ', fullSeed ? esc(summarize(defaultData)) : 'Chỉ có khi chạy trang khởi tạo trên máy (_khoi-tao)', fullSeed)}
      ${opt('empty', '4. Bắt đầu trống', 'Tự nhập thiết bị và nhân sự từ đầu', true)}
      <input type="file" id="seed-file" accept=".json,application/json" class="hidden" onchange="radOpsApp.seedFromFile(event)">
      <div id="seed-msg" class="text-xs font-semibold text-blue-700 dark:text-blue-300"></div>
      <button onclick="radOpsApp.cloudLogout(true)" class="w-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 rounded-xl text-xs">Đăng xuất</button>`);
  };

  P.seedFrom = function (src) {
    if (src === 'file') { document.getElementById('seed-file').click(); return; }
    let d = null;
    if (src === 'legacy') d = legacyLocalData();
    if (src === 'full') d = clone(defaultData);
    if (src === 'empty') d = skeleton();
    if (!d) return alert('Không có dữ liệu ở nguồn này.');
    this.seedUpload(d);
  };

  P.seedFromFile = function (event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        let d = JSON.parse(e.target.result);
        if (d && d.format === 'VPI-SECURE-BACKUP' && d.database) d = d.database;
        if (!d || !Array.isArray(d.devices)) throw new Error('Tệp không đúng định dạng dữ liệu CĐHA VPI.');
        this.seedUpload(d);
      } catch (err) { alert('❌ ' + err.message); }
    };
    reader.readAsText(file);
  };

  P.seedUpload = async function (src) {
    const a = this.cloud.account;
    const d = clone(src);
    V5.stripSecrets(d);
    S.sanitizeDeep(d);
    const staffIds = (d.staff || []).map(s => s.id);
    if (staffIds.length && !staffIds.includes(a.staff_id)) {
      if (!confirm('Cảnh báo: mã nhân sự của tài khoản bạn (' + a.staff_id + ') không có trong dữ liệu này. Vẫn tiếp tục?')) return;
    }
    if (!confirm('Tải lên máy chủ: ' + summarize(d) + '.\nTiếp tục?')) return;
    const msg = document.getElementById('seed-msg');
    const sk = skeleton();
    try {
      for (const key of SYNC_KEYS) {
        if (msg) msg.textContent = '⏳ Đang tải lên: ' + (KEY_LABEL[key] || key) + '…';
        const value = d[key] !== undefined ? d[key] : sk[key];
        const { error } = await sb.rpc('save_section', { p_key: key, p_data: canon(key, value), p_expected: 0 });
        if (error && String(error.message).indexOf('CONFLICT') !== 0) throw error;
      }
      this.cloudLog('Khởi tạo dữ liệu máy chủ', summarize(d));
      this.cloud.needsSeed = false;
      await this.cloudFetchAll(null);
      this.render();
      alert('✅ Đã khởi tạo dữ liệu máy chủ. Mọi thiết bị đăng nhập sẽ dùng chung dữ liệu này.');
    } catch (e) {
      if (msg) msg.textContent = '';
      alert('❌ Lỗi tải lên: ' + cleanErr(e));
    }
  };

  // ---------------------------------------------------------------------------
  // QUẢN LÝ TÀI KHOẢN TRÊN MÁY CHỦ
  // ---------------------------------------------------------------------------
  P.openAccountListModal = async function () {
    if (!this.cloud.account || !this.cloud.account.is_admin) { alert('⛔ Chỉ KTV Trưởng / Lãnh đạo Khoa được quản lý tài khoản.'); return; }
    let accounts = [];
    try {
      const { data, error } = await sb.rpc('admin_list_accounts');
      if (error) throw error;
      accounts = data || [];
    } catch (e) { alert('Không tải được danh sách tài khoản: ' + cleanErr(e)); return; }
    const requests = await this.cloudFetchResetRequests();
    this.cloud.resetRequests = requests || [];
    const reqHtml = (requests && requests.length) ? `
        <div class="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2">
          <div class="font-extrabold text-amber-900 dark:text-amber-200">🔑 Yêu cầu cấp lại mật khẩu (${requests.length})</div>
          ${requests.map(r => `
            <div class="flex items-center justify-between gap-2 bg-white dark:bg-slate-800 rounded-xl p-2 border border-amber-200 dark:border-amber-900">
              <div class="min-w-0">
                <div class="font-bold text-slate-900 dark:text-white truncate">${esc(r.display_name || r.username)} <span class="font-mono text-blue-700 dark:text-blue-300">(${esc(r.username)})</span>${r.disabled ? ' <span class="text-red-600">• tài khoản đang khóa</span>' : ''}</div>
                <div class="text-[10.5px] text-slate-500">${esc(new Date(r.created_at).toLocaleString('vi-VN'))}${r.note ? ' • “' + esc(r.note) + '”' : ''}</div>
              </div>
              <div class="flex gap-1.5 shrink-0">
                ${r.staff_id ? `<button onclick="radOpsApp.issueTempCredentials('${esc(r.staff_id)}', ${Number(r.id)})" class="px-2 py-1 rounded-lg bg-blue-600 text-white text-[10px] font-bold">Cấp MK tạm</button>` : ''}
                <button onclick="radOpsApp.closeResetRequest(${Number(r.id)}, 'dismissed')" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold">Bỏ qua</button>
              </div>
            </div>`).join('')}
          <div class="text-[10.5px] text-amber-800/80 dark:text-amber-300/80">Xác minh đúng người (gặp trực tiếp / gọi điện) trước khi trao mật khẩu tạm.</div>
        </div>` : '';
    const byStaff = new Map(accounts.map(x => [x.staff_id, x]));
    const roles = this.data.auth.roles;
    const me = this.cloud.account;
    const fmt = (t) => t ? new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '—';
    const rows = (this.data.staff || []).map((m, i) => {
      const acc = byStaff.get(m.id);
      const st = !acc ? ['Chưa có tài khoản', 'bg-red-100 text-red-700'] :
        acc.disabled ? ['Đã khóa', 'bg-slate-200 text-slate-600'] :
        acc.must_change ? ['Chờ đổi MK tạm', 'bg-amber-100 text-amber-800'] : ['Hoạt động', 'bg-emerald-100 text-emerald-700'];
      const roleKey = acc ? acc.role_key : m.roleKey;
      return `<tr class="border-b border-slate-100 dark:border-slate-800">
        <td class="p-2 text-center text-slate-400">${i + 1}</td>
        <td class="p-2"><div class="font-bold text-slate-900 dark:text-white">${esc(m.name)}</div><div class="text-[10px] text-slate-400 font-mono">${esc(m.id)} • ${esc(m.code)}</div></td>
        <td class="p-2 text-slate-600 dark:text-slate-300">${esc((roles[roleKey] || {}).title || roleKey)}</td>
        <td class="p-2 font-mono font-bold text-blue-700 dark:text-blue-300">${esc(acc ? acc.username : (m.username || ''))}</td>
        <td class="p-2"><span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${st[1]}">${st[0]}</span></td>
        <td class="p-2 text-[10px] text-slate-500">${fmt(acc && acc.last_sign_in_at)}</td>
        <td class="p-2 text-center whitespace-nowrap">
          <button onclick="radOpsApp.issueTempCredentials('${esc(m.id)}')" class="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold">${acc ? 'Đặt lại MK' : 'Tạo tài khoản'}</button>
          ${acc && m.id !== me.staff_id ? `<button onclick="radOpsApp.toggleAccountDisabled('${esc(m.id)}', ${acc.disabled ? 'false' : 'true'})" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold">${acc.disabled ? 'Mở khóa' : 'Khóa'}</button>` : ''}
        </td></tr>`;
    }).join('');
    this.showModal(`
      <div class="p-5 space-y-4 max-h-[90vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between">
          <div>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Quản lý tài khoản (máy chủ)</h3>
            <div class="text-slate-500">Mật khẩu được mã hóa trên máy chủ — không ai xem lại được, chỉ có thể cấp lại.</div>
          </div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        ${reqHtml}
        <input type="text" oninput="radOpsApp.filterAccountList(this.value)" placeholder="Tìm theo tên, mã NV, tên đăng nhập..." class="${INPUT}">
        <div class="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-2xl">
          <table class="w-full text-left">
            <thead><tr class="bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200">
              <th class="p-2">#</th><th class="p-2">Nhân sự</th><th class="p-2">Vai trò</th><th class="p-2">Tên đăng nhập</th><th class="p-2">Trạng thái</th><th class="p-2">Đăng nhập gần nhất</th><th class="p-2 text-center">Thao tác</th>
            </tr></thead>
            <tbody id="acc-table-body" class="bg-white dark:bg-slate-900">${rows}</tbody>
          </table>
        </div>
        <div class="flex flex-wrap gap-2">
          <button onclick="radOpsApp.openServerAuditModal()" class="px-3 py-2 rounded-xl bg-slate-800 text-white font-bold">Nhật ký truy cập máy chủ</button>
          <button onclick="radOpsApp.openHistoryModal()" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">Lịch sử phiên bản dữ liệu</button>
        </div>
        <p class="text-[11px] text-slate-500">Vai trò của tài khoản lấy theo vai trò trong hồ sơ nhân sự khi tạo / đặt lại mật khẩu. Đổi vai trò trong hồ sơ nhân sự sẽ tự cập nhật lên máy chủ.</p>
      </div>`, 'max-w-4xl');
  };

  P.issueTempCredentials = async function (staffId, resetRequestId, isNewStaff, presetCreds) {
    const m = (this.data.staff || []).find(s => s.id === staffId);
    if (!m) return;
    let username = (m.username || String(m.code || m.id).toLowerCase()).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (username.length < 3) username = ('nv' + String(m.id).toLowerCase()).replace(/[^a-z0-9._-]/g, '');
    if (!isNewStaff && !confirm('Cấp mật khẩu tạm cho ' + m.name + ' (tên đăng nhập: ' + username + ')?\nMật khẩu cũ sẽ không dùng được nữa.')) return;
    const pw = (presetCreds && presetCreds.pw) || S.randomTempPassword();
    const pin = (presetCreds && presetCreds.pin) || S.randomPin(6);
    const roleKey = this.data.auth.roles[m.roleKey] ? m.roleKey : 'technician';
    // Tên đăng nhập trùng trên máy chủ (vd. người cũ đã nghỉ) → thử thêm số phía sau
    let lastErr = null;
    for (let k = 0; k < 4; k++) {
      const u = k === 0 ? username : username + (k + 1);
      try {
        const { error } = await sb.rpc('admin_issue_temp', { p_staff_id: m.id, p_username: u, p_display_name: m.name || '', p_role_key: roleKey, p_password: pw, p_pin: pin });
        if (error) throw error;
        username = u; lastErr = null; break;
      } catch (e) {
        lastErr = e;
        if (!/đã được dùng|already/i.test(String(e.message || ''))) break;
      }
    }
    if (lastErr) {
      alert('❌ ' + (isNewStaff ? 'Đã lưu hồ sơ nhưng CHƯA tạo được tài khoản: ' : '') + cleanErr(lastErr) + (isNewStaff ? '\nVào Quản lý tài khoản → Tạo tài khoản để thử lại.' : ''));
      return;
    }
    if (resetRequestId) await this.closeResetRequest(resetRequestId, 'done', true);
    if (m.username !== username) { m.username = username; this.saveData(); }
    this._lastIssued = 'Tài khoản CĐHA VPI\nĐịa chỉ: ' + location.origin + '\nTên đăng nhập: ' + username + '\nMật khẩu tạm: ' + pw + '\nMã PIN tạm: ' + pin + '\n(Bắt buộc đổi ở lần đăng nhập đầu tiên)';
    this.showModal(`
      <div class="p-5 space-y-3 text-xs">
        ${isNewStaff ? '<div class="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 p-2.5 rounded-xl font-semibold">✅ Đã thêm nhân sự và tạo tài khoản đăng nhập.</div>' : ''}
        <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Mật khẩu tạm cho ${esc(m.name)}</h3>
        <div class="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 rounded-xl text-amber-900 dark:text-amber-200">Chỉ hiển thị <strong>một lần</strong>. Trao trực tiếp cho nhân viên, không gửi vào nhóm chat chung.</div>
        <div class="grid grid-cols-3 gap-2 font-mono text-center">
          <div class="bg-slate-50 dark:bg-slate-900 p-2 rounded-xl"><div class="text-[10px] text-slate-400 font-sans">Tên đăng nhập</div><div class="font-bold text-blue-700 dark:text-blue-300 break-all">${esc(username)}</div></div>
          <div class="bg-slate-50 dark:bg-slate-900 p-2 rounded-xl"><div class="text-[10px] text-slate-400 font-sans">Mật khẩu tạm</div><div class="font-bold text-emerald-700 dark:text-emerald-300">${esc(pw)}</div></div>
          <div class="bg-slate-50 dark:bg-slate-900 p-2 rounded-xl"><div class="text-[10px] text-slate-400 font-sans">PIN tạm</div><div class="font-bold text-amber-700 dark:text-amber-300">${esc(pin)}</div></div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button onclick="radOpsApp.copyIssuedCredential()" class="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 rounded-xl">Sao chép</button>
          <button onclick="radOpsApp._lastIssued = null; radOpsApp.openAccountListModal()" class="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 rounded-xl">Xong</button>
        </div>
      </div>`);
  };

  P.toggleAccountDisabled = async function (staffId, disabled) {
    if (!confirm((disabled ? 'Khóa' : 'Mở khóa') + ' tài khoản này?')) return;
    const { error } = await sb.rpc('admin_set_disabled', { p_staff_id: staffId, p_disabled: !!disabled });
    if (error) { alert('❌ ' + cleanErr(error)); return; }
    this.openAccountListModal();
  };

  // Đồng bộ vai trò khi quản trị viên sửa hồ sơ nhân sự
  const origSaveStaff = P.saveStaffForm;
  P.saveStaffForm = function (staffId, staffCode) {
    this._lastNewStaffId = null;
    // v5.6: đọc ô Mật khẩu tạm / PIN trong form TRƯỚC khi lưu (form đóng sau khi lưu)
    const createEl = document.getElementById('sf-acc-create');
    let creds = null;
    if (createEl && createEl.checked) {
      creds = { pw: (document.getElementById('sf-acc-pw')?.value || '').trim(), pin: (document.getElementById('sf-acc-pin')?.value || '').trim() };
      const problem = S.passwordProblem(creds.pw) || S.pinProblem(creds.pin);
      if (problem) { alert('⚠️ ' + problem + '\nBấm “↻ Tạo mới” để app tạo mật khẩu / PIN hợp lệ.'); return; }
    }
    const r = origSaveStaff.apply(this, arguments);
    const a = this.cloud.account;
    if (a && a.is_admin) {
      // v5.4: thêm nhân sự mới → cấp ngay tài khoản + mật khẩu tạm + PIN
      if (this._lastNewStaffId) {
        const newId = this._lastNewStaffId;
        this._lastNewStaffId = null;
        if (creds || !createEl) setTimeout(() => this.issueTempCredentials(newId, null, true, creds), 50);
        else alert('✅ Đã lưu nhân sự. Chưa cấp tài khoản — cấp sau tại Quản lý tài khoản.');
        return r;
      }
      const m = this.findStaff(staffId, staffCode);
      if (m && m.roleKey) sb.rpc('admin_set_role', { p_staff_id: m.id, p_role_key: m.roleKey }).then(() => {}, () => {});
    }
    return r;
  };

  P.openServerAuditModal = async function () {
    const { data, error } = await sb.from('audit_logs').select('at,username,action,detail,user_agent').order('at', { ascending: false }).limit(300);
    if (error) { alert('❌ ' + cleanErr(error)); return; }
    const rows = (data || []).map(l => `<tr class="border-b border-slate-100 dark:border-slate-800">
      <td class="p-2 whitespace-nowrap text-slate-500">${esc(new Date(l.at).toLocaleString('vi-VN'))}</td>
      <td class="p-2 font-mono font-bold">${esc(l.username || '')}</td>
      <td class="p-2">${esc(l.action)}${l.detail ? `<div class="text-[10px] text-slate-400">${esc(l.detail)}</div>` : ''}</td>
      <td class="p-2 text-[10px] text-slate-400">${esc(/mobile|android|iphone/i.test(l.user_agent || '') ? 'Điện thoại' : 'Máy tính')}</td></tr>`).join('');
    this.showModal(`
      <div class="p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between"><h3 class="text-base font-extrabold text-slate-900 dark:text-white">Nhật ký truy cập (300 mục gần nhất)</h3>
        <button onclick="radOpsApp.openAccountListModal()" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 font-bold">← Quay lại</button></div>
        <div class="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-2xl"><table class="w-full text-left"><tbody class="bg-white dark:bg-slate-900">${rows || '<tr><td class="p-3 text-slate-400">Chưa có nhật ký</td></tr>'}</tbody></table></div>
      </div>`, 'max-w-4xl');
  };
  P.openAuditLogModal = function () {
    if (this.cloud.account && this.cloud.account.is_admin) return this.openServerAuditModal();
    alert('⛔ Chỉ quản trị viên được xem nhật ký truy cập.');
  };

  P.openHistoryModal = async function () {
    const { data, error } = await sb.from('section_history').select('id,key,version,changed_at').order('id', { ascending: false }).limit(200);
    if (error) { alert('❌ ' + cleanErr(error)); return; }
    const rows = (data || []).map(h => `<tr class="border-b border-slate-100 dark:border-slate-800">
      <td class="p-2 whitespace-nowrap text-slate-500">${esc(new Date(h.changed_at).toLocaleString('vi-VN'))}</td>
      <td class="p-2 font-bold">${esc(KEY_LABEL[h.key] || h.key)}</td>
      <td class="p-2 text-center font-mono">v${esc(h.version)}</td>
      <td class="p-2 text-center"><button onclick="radOpsApp.restoreHistory(${Number(h.id)}, '${esc(KEY_LABEL[h.key] || h.key)}', ${Number(h.version)})" class="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-bold">Khôi phục</button></td></tr>`).join('');
    this.showModal(`
      <div class="p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between"><h3 class="text-base font-extrabold text-slate-900 dark:text-white">Lịch sử phiên bản dữ liệu</h3>
        <button onclick="radOpsApp.openAccountListModal()" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 font-bold">← Quay lại</button></div>
        <p class="text-slate-500">Mỗi lần lưu, bản trước đó được giữ lại (40 bản gần nhất mỗi mục). Khôi phục sẽ tạo phiên bản mới, không xóa lịch sử.</p>
        <div class="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-2xl"><table class="w-full text-left"><tbody class="bg-white dark:bg-slate-900">${rows || '<tr><td class="p-3 text-slate-400">Chưa có lịch sử</td></tr>'}</tbody></table></div>
      </div>`, 'max-w-3xl');
  };

  P.restoreHistory = async function (id, label, version) {
    if (!confirm('Khôi phục “' + label + '” về phiên bản v' + version + '?\nMọi người sẽ thấy dữ liệu này ngay.')) return;
    const { error } = await sb.rpc('admin_restore_section', { p_history_id: id });
    if (error) { alert('❌ ' + cleanErr(error)); return; }
    await this.cloudPullChanged();
    this.closeModal();
    this.render();
    alert('✅ Đã khôi phục.');
  };

  // ---------------------------------------------------------------------------
  // CHỨC NĂNG CỤC BỘ KHÔNG PHÙ HỢP KHI DÙNG MÁY CHỦ
  // ---------------------------------------------------------------------------
  P.resetData = function () {
    alert('Ở chế độ máy chủ, dùng “Lịch sử phiên bản dữ liệu” (Nhân sự → Quản lý tài khoản) để khôi phục.');
  };
  P.refreshRadiationCertificates = P.resetData;
  P.openCloudSyncModal = function () {
    alert('Dữ liệu đã tự đồng bộ qua máy chủ cho mọi thiết bị — không cần mã đồng bộ.');
  };

  console.info('[VPI cloud] Đã bật đồng bộ máy chủ Supabase.');
})();
