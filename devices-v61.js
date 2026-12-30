// =============================================================================
// CĐHA VPI v6.1 — HỒ SƠ THIẾT BỊ LỚN & DANH MỤC PHÒNG/TÀI SẢN (devices-v61.js)
//  1. Danh sách phòng + tài sản theo "Biên bản kiểm kê kiêm bàn giao TSCĐ, CCDC – Bộ phận X-Quang"
//  2. Cấu hình thiết bị lớn theo hồ sơ: bộ phận (bóng, gantry, bàn ĐK…) / đầu dò siêu âm,
//     kV/mA, nước SX, năm SX, giấy phép (ngày cấp – hạn), ngày mua, tình trạng bảo hành
//  3. Form "CẬP NHẬT THIẾT BỊ" mới: sửa mọi trường, thêm – xóa bộ phận/đầu dò ngay trong form
//  Việc nạp danh sách chỉ làm khi quản trị bấm "Đồng bộ hồ sơ bàn giao" (có xác nhận + bản chụp sao lưu)
// Nạp SAU reports-v60.js, TRƯỚC update-v55.js
// =============================================================================
(function () {
  'use strict';
  if (typeof RadOpsApp === 'undefined' || !window.VpiSec) return;
  const P = RadOpsApp.prototype;
  const S = window.VpiSec;
  const esc = (v) => S.esc(v === undefined || v === null ? '' : String(v));

  // ---------------------------------------------------------------------------
  // 1. DỮ LIỆU BIÊN BẢN BÀN GIAO (Bộ phận X-Quang – CĐHA)
  // ---------------------------------------------------------------------------
  const ROOMS = [
    { code: '107', label: 'Cộng hưởng từ (MRI)' },
    { code: '108', label: 'X-quang tổng hợp' },
    { code: '109', label: 'Chuẩn bị & cấp cứu' },
    { code: '110', label: 'CT-Scanner & điều khiển' },
    { code: '208', label: 'Đo loãng xương' },
    { code: '209', label: 'Chụp vú (Mammography)' },
    { code: '210', label: '' },
    { code: 'PTĐ', label: 'Phòng thay đồ' },
    // Khu siêu âm (v6.2)
    { code: 'SA-110', label: 'Siêu âm' }, { code: 'SA-215', label: 'Siêu âm' }, { code: 'SA-216', label: 'Siêu âm' },
    { code: 'SA-217', label: 'Siêu âm' }, { code: 'SA-218', label: 'Siêu âm' }, { code: 'SA-309T', label: 'Siêu âm' },
    { code: 'SA-309N', label: 'Siêu âm' }
  ];
  const roomId = (code) => 'P-' + (code === 'PTĐ' ? 'PTD' : code);
  const roomName = (code) => {
    const r = ROOMS.find(x => x.code === code);
    if (code === 'PTĐ') return 'Phòng thay đồ (PTĐ)';
    if (/^SA-/.test(code)) return 'Phòng Siêu âm ' + code.slice(3);
    return 'Phòng ' + code + (r && r.label ? ' – ' + r.label : '');
  };
  const roomFloor = (code) => { const n = String(code).replace(/^SA-/, ''); return /^1/.test(n) ? 'Tầng 1' : /^2/.test(n) ? 'Tầng 2' : /^3/.test(n) ? 'Tầng 3' : ''; };

  // [phòng, tên tài sản, ĐVT, mã TSCĐ-CCDC, số lượng]
  const ASSETS = [
    ['107', 'Bộ lưu điện UPS 3KVA', 'Bộ', 'CCDC00022 -107', 1],
    ['107', 'Máy tính bảng Samsung Galaxy Tab S6 Lite 2022 xanh SM-P619, seri: 352294625912343 (Sử dụng cho hệ thống chụp cộng hưởng từ)', 'Cái', 'CCDC00275-107', 1],
    ['107', 'Ghế điều dưỡng - Ghế tựa gập màu đen', 'Chiếc', 'CCDC.GTGĐ: XQ-107', 1],
    ['107', 'Bàn làm việc gỗ 1mx70', 'Cái', 'CC.QX.BLV-107', 1],
    ['107', 'Bộ máy tính Samsung (màn hình + chuột + bàn phím + cây)', 'Bộ', 'CC.QX.BMT-107', 1],
    ['107', 'Đôn để đồ bằng gỗ (Hộc cá nhân)', 'Cái', 'CC.QX.ĐCN-107', 1],
    ['107', 'Điều hòa Casper 9000', 'Cái', 'CC.QX.ĐH-107', 1],
    ['107', 'Giá để giày dép 3 tầng', 'Cái', 'CC.QX.GĐD-107', 1],
    ['107', 'Ghế đen cứng không gập, chân quỳ', 'Cái', 'CC.QX.GTQ-107', 1],
    ['107', 'Ghế xoay có tựa 5 chân, màu xanh (Bác sỹ)', 'Cái', 'CC.QX.GXT-107', 2],
    ['107', 'Hộp chống sốc nhựa', 'Cái', 'CC.QX.HCS-107', 1],
    ['107', 'Khay quả đậu', 'Cái', 'CC.QX.KQĐ-107', 1],
    ['107', 'Pank có mấu', 'Cái', 'CC.QX.PCM-107', 1],
    ['107', 'Pank không mấu', 'Cái', 'CC.QX.PKM-107', 1],
    ['107', 'Xe tiêm 3 tầng', 'Cái', 'CC.QX.XT3-107', 1],
    ['107', 'Giường gấp', 'Chiếc', 'CC.XQ.GG-107', 1],
    ['107', 'Kéo y tế', 'Chiếc', 'CC.XQ.KYT-107', 1],
    ['107', 'Rèm cửa sổ', 'Cái', 'CC.XQ.RCS-107', 1],
    ['107', 'Hệ thống máy chụp cộng hưởng từ 1.5 Tesla. Model máy chính: Signa Creator. Hãng sản xuất máy chính: GE Healthcare - Mỹ. Sản xuất tại nhà máy: GE Healthcare (Tianjin) Company Limited / Trung Quốc. Xuất xứ: Trung Quốc. Theo hợp đồng số: 24/2023/MDRPKDKQTVP', 'Hệ thống', 'TSCĐ00032-107', 1],
    ['108', 'Bậc sắt lên xuống bệnh nhân', 'Cái', 'CC.QX.BLX-108', 1],
    ['108', 'Điều hòa Casper 9000', 'Cái', 'CC.QX.ĐH-108', 1],
    ['108', 'Ghế inox không tựa 4 chân', 'Cái', 'CC.QX.GIT-108', 1],
    ['108', 'Giá treo quần áo', 'Cái', 'CC.QX.GT-108', 1],
    ['108', 'Ghế tròn xoay inox 3 chân', 'Cái', 'CC.QX.GTX-108', 1],
    ['108', 'Máy hút ẩm Electrolux EDH16SDAW', 'Cái', 'CC.QX.HAE-108', 1],
    ['108', 'Máy hút bụi HC 30 Hiclean', 'Cái', 'CC.QX.MHB-108', 1],
    ['108', 'Áo chì', 'Cái', 'CC.XQ.AC-108', 1],
    ['108', 'Đèn gù', 'Chiếc', 'CC.XQ.ĐG-108', 1],
    ['108', 'Hệ thống chụp X-quang Vikomed EVA HF525 Plus', 'Hệ thống', 'TS.QX.VEH-108', 1],
    ['108', 'Tấm nhận ảnh X-quang kỹ thuật số, model: Venu 1717X, hãng SX iRay Korea Limited, xuất xứ Hàn Quốc', 'Tấm', 'TSCD00020-108', 1],
    ['109', 'Bóp bóng oxy người lớn', 'Cái', 'CC.QX.BBL-109', 1],
    ['109', 'Cọc truyền inox 5 chân', 'Cái', 'CC.QX.CT5-109', 1],
    ['109', 'Điều hòa Casper 9000', 'Cái', 'CC.QX.ĐH-109', 1],
    ['109', 'Huyết áp đồng hồ ALPK2 + tai nghe', 'Cái', 'CC.QX.ĐHA-109', 1],
    ['109', 'Giá 2 tầng để giày dép inox', 'Cái', 'CC.QX.GĐD-109', 1],
    ['109', 'Móc treo đồ', 'Cái', 'CC.QX.GT-109', 1],
    ['109', 'Hộp chống sốc nhựa', 'Cái', 'CC.QX.HCS-109', 1],
    ['109', 'Hộp đựng bông cồn inox', 'Cái', 'CC.QX.HĐB-109', 2],
    ['109', 'Khay quả đậu', 'Cái', 'CC.QX.KQĐ-109', 1],
    ['109', 'Kéo sắt y tế', 'Cái', 'CC.QX.KSC-109', 1],
    ['109', 'Máy hút ẩm Electrolux EDH16SDAW', 'Cái', 'CC.QX.MHA-109', 1],
    ['109', 'Bộ đặt đèn nội khí quản 3 lưỡi TE+NL', 'Bộ', 'CC.QX.NKQ-109', 1],
    ['109', 'Pank cong không mấu', 'Cái', 'CC.QX.PKM-109', 1],
    ['109', 'Tủ để thuốc AB sàn nghiêng inox', 'Cái', 'CC.QX.TAB-109', 1],
    ['109', 'Túi chườm đá bằng vải', 'Cái', 'CC.QX.TC-109', 1],
    ['109', 'Trụ cắm pank', 'Cái', 'CC.QX.TCP-109', 1],
    ['109', 'Tủ nhôm kính KT 1,5m x 70 x 1,2m', 'Cái', 'CC.QX.TNK-109', 1],
    ['109', 'Thùng rác đen 15L', 'Cái', 'CC.QX.TRĐ-109', 1],
    ['109', 'Thùng rác trắng 15L', 'Cái', 'CC.QX.TRT-109', 1],
    ['109', 'Thùng rác vàng 15L', 'Cái', 'CC.QX.TRV-109', 1],
    ['109', 'Thùng rác xanh 15L', 'Cái', 'CC.QX.TRX-109', 1],
    ['109', 'Xe tiêm 3 tầng inox', 'Cái', 'CC.QX.XT3-109', 1],
    ['109', 'Áo chì', 'Cái', 'CC.XQ.AC-109', 1],
    ['109', 'Monitor Philips G30E01', 'Cái', 'CC.XQ.MTR-109', 1],
    ['109', 'Bình oxy', 'Chiếc', 'CC.XQ.OXY-109', 2],
    ['109', 'Rèm phòng màu xanh đậm', 'Cái', 'CC.XQ.RP-109', 1],
    ['109', 'Van bình oxy', 'Chiếc', 'CC.XQ.VAN-109', 1],
    ['110', 'Bàn làm việc 1,2m', 'Cái', 'CC.QX.BLV-110', 3],
    ['110', 'Bộ máy tính AOC (màn hình + chuột + bàn phím + cây)', 'Bộ', 'CC.QX.BMT.AOC-110', 1],
    ['110', 'Bộ máy tính ASUS (màn hình + chuột + bàn phím + cây)', 'Bộ', 'CC.QX.BMT.ASUS-110', 1],
    ['110', 'Bàn máy tính chân sắt', 'Cái', 'CC.QX.BTL-110', 1],
    ['110', 'Chân đế cây máy tính có bánh xe KT 25x40cm', 'Cái', 'CC.QX.ĐC-110', 1],
    ['110', 'Đèn đọc phim X-quang 1 cửa LED', 'Cái', 'CC.QX.ĐĐP-110', 1],
    ['110', 'Điều hòa Casper 9000', 'Cái', 'CC.QX.ĐH-110', 1],
    ['110', 'Giường gấp', 'Chiếc', 'CC.QX.GG-110', 1],
    ['110', 'Ghế đen gập Xuân Hòa', 'Cái', 'CC.QX.GGĐ-110', 3],
    ['110', 'Ghế tựa lưng màu đen không gập', 'Cái', 'CC.QX.GTQ-110', 1],
    ['110', 'Ghế tựa xoay 5 chân', 'Cái', 'CC.QX.GTX-110', 2],
    ['110', 'Máy hút ẩm Kangaroo KGDH20-2024.01.14.00gd10', 'Chiếc', 'CC.QX.HAK-110', 1],
    ['110', 'Máy in Canon 2900', 'Cái', 'CC.QX.MI-110', 1],
    ['110', 'Quạt treo tường Vinawind', 'Cái', 'CC.QX.QT-110', 1],
    ['110', 'Điện thoại bàn Yealink', 'Bộ', 'CC.XQ.ĐTYealink -110', 1],
    ['110', 'Tủ locker 9 ngăn', 'Chiếc', 'CC.XQ.T9N-110', 1],
    ['110', 'Tủ tài liệu 2 cánh kính', 'Chiếc', 'CC.XQTTL-110', 1],
    ['110', 'Máy chụp CT Siemens (Máy của PK Nam Long mua cho VPI mượn sử dụng theo hợp đồng liên kết)', 'Máy', 'TSCĐ.XQ.CT-110', 1],
    ['110', 'Máy in phim X-quang khô Drypix Lite', 'Chiếc', 'TSCD00002-110', 1],
    ['208', 'Ghế bệnh nhân - Ghế chân quỳ không gập được', 'Chiếc', 'CC.GCQ: XQ-208', 1],
    ['208', 'Điều hòa Casper 12000', 'Cái', 'CC.QX.ĐH-208', 1],
    ['208', 'Kệ sắt tự đóng 1,6m x 80', 'Cái', 'CC.QX.KS-208', 1],
    ['208', 'Quạt treo tường Vinawind', 'Cái', 'CC.QX.QT-208', 1],
    ['208', 'Máy đo loãng xương toàn thân', 'Hệ thống', 'TSCD00022-208', 1],
    ['209', 'Máy in màu Epson L8050', 'Cái', 'CCDC00262-209', 1],
    ['209', 'Ghế điều dưỡng - Ghế gập tựa đen chân quỳ', 'Chiếc', 'CCDC.GTGĐ1-209', 4],
    ['209', 'Bàn làm việc màu trắng KT 80x60cm', 'Cái', 'CC.QX.BLV0,8-209', 1],
    ['209', 'Bàn làm việc màu trắng KT 1,2m x 70cm', 'Cái', 'CC.QX.BLV1,2-209', 1],
    ['209', 'Bộ máy tính VSP (màn hình + chuột + bàn phím + cây) – sử dụng cho hệ thống chụp vú và đo loãng xương', 'Bộ', 'CC.QX.BMT.VSP-209', 2],
    ['209', 'Máy in phim Drystar 5302', 'Cái', 'CC.QX.D5302-209', 1],
    ['209', 'Chân đế cây máy tính có bánh xe KT 25x40cm', 'Cái', 'CC.QX.ĐC-209', 1],
    ['209', 'Điều hòa Casper 9000', 'Cái', 'CC.QX.ĐH-209', 2],
    ['209', 'Giá treo quần áo 3 chân inox', 'Cái', 'CC.QX.GT-209', 1],
    ['209', 'Máy in Canon 2900', 'Cái', 'CC.QX.MI-209', 1],
    ['209', 'Thùng rác xanh 15L', 'Cái', 'CC.QX.TR-209', 1],
    ['209', 'Thùng rác vàng 15L', 'Cái', 'CC.QX.TRV-209', 1],
    ['209', 'Thùng rác xanh 15L', 'Cái', 'CC.QX.TRX-209', 1],
    ['209', 'Tấm nhận ảnh bản phẳng dùng cho hệ thống X-quang chụp vú', 'Tấm', 'TSCĐ00028-209', 1],
    ['209', 'Hệ thống X-quang chụp vú', 'Hệ thống', 'TSCĐ00029-209', 1],
    ['210', 'Máy hút ẩm hiệu Sumikura, công suất 20L/ngày, model SK-220LA', 'Chiếc', 'CC.QX.HAS-210', 1],
    ['210', 'Rèm phòng màu xanh đậm', 'Cái', 'CC.XQ.RP-210', 1],
    ['PTĐ', 'Tủ để đồ cá nhân (dành cho bệnh nhân chụp MRI)', 'Cái', 'CC.TH.TĐCN-PTĐ', 1]
  ];

  function assetCategory(name, code) {
    const n = name.toLowerCase();
    if (/áo chì|kính chì|yếm chì/.test(n)) return 'Bảo hộ / Chì';
    if (/^(hệ thống|máy chụp|máy đo loãng)/.test(n)) return 'Máy chính';
    if (/máy tính|máy in|điện thoại|ups|lưu điện|chân đế cây/.test(n)) return 'CNTT / In ấn';
    if (/bóp bóng|huyết áp|nội khí quản|bình oxy|van bình|monitor|pank|kéo|khay|xe tiêm|cọc truyền|bông cồn|chống sốc|tủ để thuốc|túi chườm/.test(n)) return 'Đo lường / Cấp cứu';
    if (/điều hòa|hút ẩm|hút bụi|quạt|đèn|bậc|tấm nhận ảnh/.test(n)) return 'Thiết bị phụ trợ';
    return 'Nội thất / CSVC';
  }

  // ---------------------------------------------------------------------------
  // 2. HỒ SƠ THIẾT BỊ LỚN (theo bảng "Thông tin các thiết bị bức xạ CĐHA" và "Hồ sơ máy siêu âm")
  // ---------------------------------------------------------------------------
  const LIC = (from, to) => ({ licenseDate: from, licenseExpiry: to, licenseAuthority: 'Cục An toàn bức xạ và hạt nhân' });
  const part = (name, model, serial, manufacturer, extra) => Object.assign({ name, model: model || '', serial: serial || '', manufacturer: manufacturer || '' }, extra || {});
  const probe = (name, model, serial, application) => ({ name, model: model || '', serial: serial || '', application: application || '', quantity: 1 });

  const PROFILES = [
    {
      key: 'CT', code: 'CT-01', room: '110',
      match: { serial: ['141462'], model: ['11061618'], re: /(ct|cắt lớp)/i },
      set: Object.assign({
        name: 'Máy chụp cắt lớp vi tính CT-Scanner 32 lát cắt', category: 'Bức xạ', subCategory: 'Cắt lớp vi tính',
        model: '11061618', serialNumber: '141462', kvMa: '140 kV / 240 mA', country: 'Trung Quốc', yearManufacture: 2024,
        licenseNumber: 'Giấy phép tiến hành công việc bức xạ – máy CT-Scanner 32',
        origin: 'Máy của PK Nam Long cho VPI mượn sử dụng theo hợp đồng liên kết (mã TSCĐ.XQ.CT-110)'
      }, LIC('2025-01-08', '2028-01-08')),
      components: [
        part('Đầu bóng phát tia X', '11020240', '179462482', 'Siemens'),
        part('Bộ phận Gantry', '11101881', '141462', 'Siemens'),
        part('Bàn điều khiển', '11061357', '24154', 'Siemens')
      ]
    },
    {
      key: 'MAMMO', code: 'MAMMO-01', room: '209',
      match: { serial: ['GMA-A11001-50323'], model: ['MX-600'], re: /(nhũ ảnh|chụp vú|mammo|mamo)/i },
      set: Object.assign({
        name: 'Thiết bị X-quang chụp vú (Mammography)', category: 'Bức xạ', subCategory: 'X-quang chụp vú',
        model: 'MX-600', serialNumber: 'GMA-A11001-50323', kvMa: '39 kV / 100 mA', country: 'Hàn Quốc', yearManufacture: 2023,
        licenseNumber: 'Giấy phép tiến hành công việc bức xạ – thiết bị X-quang vú'
      }, LIC('2024-03-21', '2027-03-20')),
      components: [
        part('Đầu bóng phát tia X', 'XM15', '65A15D', 'IAE'),
        part('Bàn điều khiển', 'RC-600', 'M01JB001B23JI011', 'GENORAY')
      ]
    },
    {
      key: 'DEXA', code: 'DEXA-01', room: '208',
      match: { serial: ['DTQ2300388'], model: ['DEXXUM'], re: /(loãng xương|dexa|mật độ xương)/i },
      set: Object.assign({
        name: 'Thiết bị đo mật độ xương (DEXA)', category: 'Bức xạ', subCategory: 'Đo loãng xương',
        model: 'DEXXUM T Quantum', serialNumber: 'DTQ2300388', kvMa: '83 kV / 3,0 mA', country: 'Hàn Quốc', yearManufacture: 2023,
        licenseNumber: 'Giấy phép tiến hành công việc bức xạ – thiết bị đo mật độ xương'
      }, LIC('2024-03-21', '2027-03-20')),
      components: [
        part('Đầu bóng phát tia X', 'DF-151SBR', '41244', 'Toshiba'),
        part('Bàn điều khiển', 'H2AY-002A', 'DTQ2300388', 'Osteosys')
      ]
    },
    {
      key: 'XQ', code: 'XQ-01', room: '108',
      match: { serial: ['VKM10243070114'], model: ['EVA-HF525', 'HF525'], re: /(vikomed|x-?quang tổng hợp)/i },
      set: Object.assign({
        name: 'Thiết bị X-quang tổng hợp Vikomed EVA-HF525 Plus', category: 'Bức xạ', subCategory: 'X-quang kỹ thuật số',
        model: 'EVA-HF525PLUS', serialNumber: 'VKM10243070114', kvMa: '125 kV / 500 mA', country: 'Việt Nam', yearManufacture: 2021,
        manufacturer: 'Vikomed', licenseNumber: 'Giấy phép tiến hành công việc bức xạ – thiết bị X-quang tổng hợp'
      }, LIC('2024-03-21', '2027-03-20')),
      components: [
        part('Đầu bóng phát tia X', 'E7239X', '21D1959', 'Canon'),
        part('Bàn điều khiển', 'XGR-04-3P-OP', '2334062', 'Vikomed')
      ]
    },
    {
      key: 'MRI', code: 'MRI-01', room: '107',
      match: { serial: [], model: ['Signa'], re: /(mri|cộng hưởng từ)/i },
      set: {
        name: 'Hệ thống máy chụp cộng hưởng từ 1.5 Tesla GE Signa Creator', category: 'Từ trường', subCategory: 'Cộng hưởng từ 1.5T',
        model: 'Signa Creator', manufacturer: 'GE Healthcare (Mỹ)', country: 'Trung Quốc',
        origin: 'Sản xuất tại GE Healthcare (Tianjin) Company Limited. Hợp đồng số 24/2023/MDRPKDKQTVP (mã TSCĐ00032-107)'
      },
      components: null
    },
    {
      key: 'US-Z50', code: 'SA-Z50',
      match: { serial: ['HH6-4B006369'], model: ['Z50'], re: /z50/i },
      set: {
        name: 'Máy siêu âm xách tay màu tổng quát 3 đầu dò Mindray Z50', category: 'Không bức xạ', subCategory: 'Siêu âm',
        model: 'Z50', serialNumber: 'HH6-4B006369', modelDisplay: '1117B-PA00043Z50 Hệ thống siêu âm chẩn đoán (Z50)',
        manufacturer: 'Mindray', country: 'Trung Quốc', purchaseDate: '2024-12-23', yearManufacture: 2024,
        warrantyStatus: 'Còn bảo hành của Nhà sản xuất'
      },
      probes: [
        probe('Đầu dò Convex đa tần số', '35C50EA', 'AGB4A173035'),
        probe('Đầu dò Linear đa tần số', '75L38EA', 'AGC49160708'),
        probe('Đầu dò phụ khoa đa tần số', '65EC10EA', 'CY4V48146065')
      ]
    },
    {
      key: 'US-I9', code: 'SA-I9',
      match: { serial: ['KF8-4A004866'], model: ['Resona'], re: /resona/i },
      set: {
        name: 'Máy siêu âm Doppler màu tổng quát Mindray Resona I9', category: 'Không bức xạ', subCategory: 'Siêu âm',
        model: 'Resona I9', serialNumber: 'KF8-4A004866', modelDisplay: '2142B-CTO-S01 Resona I9 Hệ thống siêu âm chẩn đoán',
        manufacturer: 'Mindray', country: 'Trung Quốc', purchaseDate: '2024-11-21', yearManufacture: 2024,
        warrantyStatus: 'Còn bảo hành của Nhà sản xuất'
      },
      probes: [
        probe('Đầu dò Convex đơn tinh thể đa tần', 'SC6-1s', 'JK9U48127854'),
        probe('Đầu dò Linear đa tần số', 'L14-3Ws', 'KJ6U48025484'),
        probe('Đầu dò Tim đơn tinh thể đa tần số', 'SP5-1s', 'HX5U47127555')
      ]
    },
    {
      key: 'US-F6', code: 'SA-F6',
      match: { serial: ['665800WX9', '6004130WX0'], model: ['LOGIQ', 'F6'], re: /(\bf6\b|logiq)/i },
      set: {
        name: 'Máy siêu âm Doppler F6 (GE Healthcare)', category: 'Không bức xạ', subCategory: 'Siêu âm',
        model: 'F6', serialNumber: '', manufacturer: 'GE Healthcare', country: 'Trung Quốc',
        purchaseDate: '2022-12-01', yearManufacture: '05/2018',
        warrantyStatus: 'Hết bảo hành, chưa có đơn vị bảo dưỡng bảo trì'
      },
      probes: [
        probe('Đầu dò bụng Convex đa tần số 4C-RS', '4C-RS PROBE', '665800WX9', 'Khám bụng, sản phụ khoa, niệu'),
        probe('Đầu dò Linear L6-12-RS', 'L6-12-RS PROBE', '667244WX8', 'Mạch máu, các bộ phận nhỏ, nhi'),
        probe('Đầu dò Linear đa tần L6-12-RS', 'RAB2-6-RS PROBE', '666733WX1', 'Thăm khám mạch máu, tuyến giáp, các phần nông, nhi và sơ sinh, cơ xương khớp'),
        probe('Đầu dò phụ khoa góc rộng E8CS-RS', 'E8Cs-RS PROBE', '662521WX4', 'Thăm khám sản phụ khoa, niệu khoa, âm đạo, trực tràng'),
        probe('Đầu dò Sector 3Sc-RS', 'LOGIQ F8 EXPERT', '6004130WX0', 'Thăm khám tim, ổ bụng, Doppler xuyên sọ, phần mềm Doppler liên tục')
      ]
    },
    {
      key: 'US-P6', code: 'SA-P6',
      match: { serial: ['VP6803298'], model: ['Voluson P6'], re: /voluson\s*p6|siêu âm p6/i },
      set: {
        name: 'Máy siêu âm 4 chiều Voluson P6', category: 'Không bức xạ', subCategory: 'Siêu âm',
        model: 'Voluson P6', serialNumber: 'VP6803298', modelDisplay: 'Hệ thống siêu âm 4 chiều VOLUSON P6',
        manufacturer: 'GE Ultrasound Korea, Ltd.', country: 'Hàn Quốc', purchaseDate: '2023-02-27', yearManufacture: 2023,
        warrantyStatus: 'Hết bảo hành, chưa có đơn vị bảo dưỡng bảo trì'
      },
      probes: []
    },
    {
      key: 'US-P8', code: 'SA-P8',
      match: { serial: ['VP8200136'], model: ['Voluson P8'], re: /voluson\s*p8|siêu âm p8/i },
      set: {
        name: 'Máy siêu âm 4 chiều Voluson P8', category: 'Không bức xạ', subCategory: 'Siêu âm',
        model: 'Voluson P8', serialNumber: 'VP8200136', modelDisplay: 'Hệ thống siêu âm 4 chiều VOLUSON P8',
        manufacturer: 'GE Ultrasound Korea, Ltd.', country: 'Hàn Quốc', purchaseDate: '2022-06-16', yearManufacture: 2022,
        warrantyStatus: 'Hết bảo hành, chưa có đơn vị bảo dưỡng bảo trì'
      },
      probes: [
        probe('Đầu dò khối băng tần rộng Convex (4D) RAB2-6-RS, đầu gọn thế hệ mới, giảm 40% khối lượng', 'RAB2-6-RS', '1067259WX0', 'Khám ổ bụng, sản khoa, phụ khoa, nhi khoa'),
        probe('Đầu dò băng tần rộng Convex 4C-RS', '4C-RS', '1071650WX4', 'Khám ổ bụng, sản khoa, phụ khoa, nhi khoa'),
        probe('Đầu dò băng tần rộng Linear 12L-RS', '12L-RS', '1082593WX3', 'Phần nông, tuyến giáp, tuyến vú'),
        probe('Đầu dò băng tần rộng Sector 3Sc-RS', '3Sc-RS', '1083414WX1', 'Khám tim, bụng, nhi'),
        probe('Đầu dò băng tần rộng MicroConvex IC9-RS', 'IC9-RS', '1078163WX1', 'Khám bụng, phụ khoa, niệu khoa')
      ]
    }
  ];

  // ---------------------------------------------------------------------------
  // TIỆN ÍCH
  // ---------------------------------------------------------------------------
  const isUltrasound = (d) => /siêu âm/i.test([d && d.subCategory, d && d.name].join(' '));
  const isRadiation = (d) => d && d.category === 'Bức xạ';
  function partsOf(dev) {
    if (!dev) return [];
    const comps = dev.components && typeof dev.components === 'object'
      ? Object.values(dev.components).filter(c => c && typeof c === 'object').map(c => Object.assign({ kind: 'component' }, c)) : [];
    const probes = Array.isArray(dev.probes) ? dev.probes.filter(Boolean).map(p => Object.assign({ kind: 'probe' }, p)) : [];
    return comps.concat(probes);
  }
  function licenseState(dev) {
    if (!dev || !dev.licenseExpiry) return null;
    const n = S.daysUntil(dev.licenseExpiry);
    if (n === null) return null;
    if (n < 0) return { text: 'Hết hạn', cls: 'bg-red-100 text-red-700 border-red-200' };
    if (n <= 90) return { text: 'Sắp hết hạn', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
    return { text: 'Còn hạn', cls: 'bg-sky-100 text-sky-800 border-sky-200' };
  }
  function isAdmin(app) {
    if (app.cloud && app.cloud.account && app.cloudCanWrite) return app.cloudCanWrite('hospital');
    const r = app.getCurrentUserRole ? app.getCurrentUserRole() : null;
    return !!(r && r.canManagePermissions);
  }
  function canEditDevices(app) {
    const r = app.getCurrentUserRole ? app.getCurrentUserRole() : null;
    return !!(r && (r.canManageDevices || r.canManagePermissions));
  }
  function nextDeviceId(app) {
    const n = (app.data.devices || []).reduce((m, d) => { const k = parseInt(String(d.id || '').replace(/\D/g, ''), 10); return isNaN(k) ? m : Math.max(m, k); }, 0);
    return 'TB-' + String(n + 1).padStart(2, '0');
  }
  const fmtVN = (iso) => iso ? S.formatDateVN(String(iso).slice(0, 10)) : '';

  // ---------------------------------------------------------------------------
  // 3. ĐỒNG BỘ HỒ SƠ BÀN GIAO (quản trị)
  // ---------------------------------------------------------------------------
  function findProfileDevice(devices, prof, used) {
    const free = devices.filter(d => !used.has(d.id));
    const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, '');
    let d = free.find(x => prof.match.serial.some(s => norm(x.serialNumber) === norm(s)));
    if (!d) d = free.find(x => prof.match.model.some(m => norm(x.model).includes(norm(m)) || norm(x.modelDisplay).includes(norm(m))));
    if (!d && prof.match.re) {
      const cands = free.filter(x => prof.match.re.test(x.name || ''));
      if (prof.key === 'CT') d = cands.find(x => /siemens/i.test([x.name, x.manufacturer].join(' '))) || cands.find(x => x.category === 'Bức xạ');
      else if (/^US/.test(prof.key)) d = cands.find(x => isUltrasound(x));
      else d = cands[0];
    }
    return d || null;
  }

  function planSync(app) {
    const devices = app.data.devices || [];
    const used = new Set();
    const plan = PROFILES.map(p => { const d = findProfileDevice(devices, p, used); if (d) used.add(d.id); return { prof: p, dev: d }; });
    const others = devices.filter(d => !used.has(d.id));
    return { plan, others };
  }

  P.openHandoverSyncModal = function () {
    if (!isAdmin(this)) { alert('Chỉ tài khoản quản trị mới được đồng bộ hồ sơ bàn giao.'); return; }
    const { plan, others } = planSync(this);
    const nAssets = ASSETS.length, nQty = ASSETS.reduce((s, a) => s + a[4], 0);
    const curAssets = (this.data.roomAssets || []).length;
    const synced = (this.data.rooms || []).some(r => r.roomCode);
    this.showModal(`
      <div class="p-5 space-y-4 max-h-[88vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between">
          <div>
            <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">Hồ sơ bàn giao</span>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white mt-1">Đồng bộ phòng, tài sản & thiết bị lớn</h3>
            <div class="text-slate-500">Theo biên bản kiểm kê kiêm bàn giao TSCĐ, CCDC – Bộ phận X-Quang và hồ sơ thiết bị bức xạ, siêu âm.</div>
          </div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>

        <label class="flex items-start gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
          <input type="checkbox" id="hs-rooms" checked class="mt-0.5 w-4 h-4">
          <span><b class="text-slate-900 dark:text-white">Danh sách phòng:</b> thêm các phòng còn thiếu – X-quang ${ROOMS.filter(r => !/^SA-/.test(r.code)).map(r => r.code).join(', ')}; Siêu âm ${ROOMS.filter(r => /^SA-/.test(r.code)).map(r => r.code.slice(3)).join(', ')}.
          <span class="block text-slate-500 mt-0.5">Phòng đã có giữ nguyên tên bạn đã sửa và giữ nguyên tài sản.</span></span>
        </label>

        <label class="flex items-start gap-2 p-3 rounded-xl border ${synced ? 'border-slate-200 dark:border-slate-700' : 'border-amber-300'} cursor-pointer">
          <input type="checkbox" id="hs-assets" ${synced ? '' : 'checked'} class="mt-0.5 w-4 h-4">
          <span><b class="text-slate-900 dark:text-white">Nạp lại tài sản theo biên bản:</b> ${nAssets} dòng tài sản (${nQty} đơn vị) Bộ phận X-quang.
          <span class="block text-amber-700 mt-0.5">Thay toàn bộ ${curAssets} tài sản hiện có (kể cả tài sản bạn đã thêm, ảnh đã chụp). Phòng cũ không còn tài sản và không còn máy sẽ bị gỡ.${synced ? ' Chỉ chọn khi muốn làm lại từ đầu.' : ''}</span></span>
        </label>

        <label class="flex items-start gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
          <input type="checkbox" id="hs-devices" checked class="mt-0.5 w-4 h-4">
          <span class="flex-1"><b class="text-slate-900 dark:text-white">Cấu hình ${PROFILES.length} thiết bị lớn</b> (bộ phận, đầu dò, kV/mA, giấy phép, bảo hành):
            <span class="block mt-1 space-y-0.5">${plan.map(x => `<span class="block">• ${esc(x.prof.set.name)} → ${x.dev ? `cập nhật máy hiện có <b>${esc(x.dev.code || x.dev.id)}</b> (${esc(x.dev.name)})` : '<b class="text-emerald-700">thêm máy mới</b>'}</span>`).join('')}</span>
          </span>
        </label>

        ${others.length ? `<div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700">
          <b>${others.length} máy khác không có trong hồ sơ</b> (giữ nguyên, bạn tự xem và xóa nếu là dữ liệu mẫu):
          <span class="block mt-1 text-slate-600 dark:text-slate-300">${others.map(d => esc(d.name)).join(' • ')}</span>
        </div>` : ''}

        <div class="text-slate-500">Trước khi đồng bộ, app tự tạo bản chụp sao lưu (khôi phục được trong Cài đặt → Trung tâm phục hồi). Nhật ký vận hành của máy giữ nguyên.</div>
        <div class="flex gap-2">
          <button onclick="radOpsApp.applyHandoverSync()" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl">Đồng bộ ngay</button>
          <button onclick="radOpsApp.closeModal()" class="bg-slate-100 dark:bg-slate-700 font-bold py-2.5 px-4 rounded-xl">Hủy</button>
        </div>
      </div>`, 'max-w-2xl');
  };

  P.applyHandoverSync = function () {
    if (!isAdmin(this)) return;
    const doAssets = !!(document.getElementById('hs-assets') || {}).checked;
    const doRooms = doAssets || !!(document.getElementById('hs-rooms') || {}).checked;
    const doDevices = !!(document.getElementById('hs-devices') || {}).checked;
    if (!doRooms && !doDevices) { alert('Chưa chọn nội dung cần đồng bộ.'); return; }
    if (doAssets && (this.data.roomAssets || []).length && !confirm('Nạp lại tài sản sẽ THAY TOÀN BỘ danh mục tài sản hiện có. Tiếp tục?')) return;
    if (typeof this.createSnapshot === 'function') this.createSnapshot('Tự động sao lưu trước khi đồng bộ hồ sơ bàn giao', false);
    const d = this.data;
    const today = new Date().toISOString().slice(0, 10);
    const msg = [];
    const roomNameOf = (code) => roomName(code);

    // Phòng: thêm/cập nhật 8 phòng theo biên bản
    if (!Array.isArray(d.rooms)) d.rooms = [];
    const touchedRooms = new Set();
    const upsertRoom = (code) => {
      const id = roomId(code);
      let r = d.rooms.find(x => x.id === id);
      if (!r) {
        r = { id, name: roomNameOf(code), floor: roomFloor(code), shieldingPb: '', backgroundDose: '', tcvnStatus: '', temperature: '', humidity: '', inCharge: '' };
        d.rooms.push(r); addedRooms++;
      }
      r.roomCode = code; // giữ nguyên tên phòng người dùng đã sửa
      touchedRooms.add(id);
      return r;
    };
    let addedRooms = 0;

    if (doRooms) {
      ROOMS.forEach(r => upsertRoom(r.code));
      msg.push(addedRooms ? `thêm ${addedRooms} phòng` : 'danh sách phòng đã đủ');
    }
    if (doAssets) {
      d.roomAssets = ASSETS.map((a, i) => ({
        id: 'TS-' + String(i + 1).padStart(3, '0'),
        roomId: roomId(a[0]), roomName: roomNameOf(a[0]),
        assetCode: a[3].trim(), name: a[1], unit: a[2], quantity: a[4],
        category: assetCategory(a[1], a[3]),
        model: '', serial: '', manufacturer: '', yearInUse: '', originalValue: 0,
        status: 'active', origin: 'Biên bản kiểm kê kiêm bàn giao TSCĐ, CCDC 2025',
        inChargeStaff: '', lastInventoryDate: today, inventoryStatus: 'Theo biên bản bàn giao', notes: ''
      }));
      msg.push(`${ASSETS.length} tài sản`);
    }

    if (doDevices) {
      if (!Array.isArray(d.devices)) d.devices = [];
      const { plan } = planSync(this);
      const before = d.devices.map(x => ({ name: x.name || '', room: x.room || '' }));
      let created = 0, updated = 0;
      const remap = {}; // phòng cũ của máy → phòng mới theo biên bản (máy khác cùng phòng cũ chuyển theo)
      plan.forEach(({ prof, dev }) => {
        if (dev && prof.room && dev.room && !/^Phòng (\d{3}|thay đồ)/.test(dev.room)) remap[dev.room] = roomNameOf(prof.room);
        let target = dev;
        if (!target) {
          target = { id: nextDeviceId(this), code: prof.code, status: 'active', statusText: 'Đang hoạt động', personInCharge: '', phone: '', specifications: '', notes: '' };
          d.devices.push(target); created++;
        } else updated++;
        Object.keys(prof.set).forEach(k => { target[k] = prof.set[k]; });
        if (!target.code) target.code = prof.code;
        if (prof.room) {
          const r = upsertRoom(prof.room);
          target.room = r.name; target.roomLocation = r.floor + ' – Khoa CĐHA';
        } else if (!target.room) {
          // Máy mới tách từ bản ghi gộp cũ (ví dụ "Voluson P6 & Voluson P8") → cùng phòng với bản ghi đó
          const src = before.find(x => x.room && prof.set.model && x.name.toLowerCase().includes(String(prof.set.model).toLowerCase()));
          target.room = src ? src.room : '';
        }
        if (prof.components) {
          target.components = {};
          prof.components.forEach((c, i) => { target.components['comp_' + (i + 1)] = Object.assign({}, c); });
          target.tubeSeconds = '';
        }
        if (prof.probes) target.probes = prof.probes.map(p => Object.assign({}, p));
      });
      d.devices.forEach(x => {
        if (remap[x.room]) {
          const r = d.rooms.find(y => y.name === remap[x.room]);
          x.room = remap[x.room]; if (r) x.roomLocation = r.floor + ' – Khoa CĐHA';
        }
      });
      msg.push(`${updated} máy cập nhật, ${created} máy thêm mới`);
    }

    // Gỡ phòng cũ rỗng (không còn tài sản, không còn máy)
    if (doAssets) {
      const before = d.rooms.length;
      const sameRoom = (a, b) => !!a && !!b && (a === b || a.startsWith(b) || b.startsWith(a));
      d.rooms = d.rooms.filter(r => touchedRooms.has(r.id)
        || (d.roomAssets || []).some(a => a.roomId === r.id || a.roomName === r.name)
        || (d.devices || []).some(x => sameRoom(x.room, r.name)));
      // Máy đang ghi tên phòng rút gọn → đổi về đúng tên phòng trong danh mục
      (d.devices || []).forEach(x => { const r = d.rooms.find(y => y.name !== x.room && sameRoom(x.room, y.name)); if (r) x.room = r.name; });
      if (before !== d.rooms.length) msg.push(`gỡ ${before - d.rooms.length} phòng cũ không còn dùng`);
    }
    d.rooms.forEach(r => { r.deviceCount = (d.devices || []).filter(x => x.room === r.name).length; });
    // Phòng theo biên bản bàn giao đứng trước, đúng thứ tự 107 → PTĐ
    const order = (r) => { const i = ROOMS.findIndex(x => roomId(x.code) === r.id); return i < 0 ? 100 : i; };
    d.rooms.sort((a, b) => order(a) - order(b));

    if (window.VpiV5 && VpiV5.refreshDerived) VpiV5.refreshDerived(d);
    this.saveData();
    this.closeModal();
    this.render();
    alert('Đã đồng bộ hồ sơ bàn giao: ' + msg.join('; ') + '.');
  };

  // ---------------------------------------------------------------------------
  // 4. FORM "CẬP NHẬT THIẾT BỊ" MỚI
  // ---------------------------------------------------------------------------
  const inCls = 'w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2 text-slate-900 dark:text-white';
  const lbl = (t, req) => `<label class="block text-slate-600 dark:text-slate-300 font-bold mb-1">${t}${req ? ' <span class="text-red-500">*</span>' : ''}</label>`;
  const field = (id, label, value, opts) => {
    opts = opts || {};
    return `<div class="${opts.span || ''}">${lbl(label, opts.req)}<input type="${opts.type || 'text'}" id="${id}" value="${esc(value)}" ${opts.req ? 'required' : ''} placeholder="${esc(opts.ph || '')}" ${opts.list ? `list="${opts.list}"` : ''} class="${inCls} ${opts.mono ? 'font-mono' : ''}"></div>`;
  };

  function partRowHtml(p, i) {
    p = p || {};
    const probe = p.kind === 'probe';
    return `
      <div class="df-part p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 space-y-1.5" data-kind="${probe ? 'probe' : 'component'}">
        <div class="flex items-center gap-2">
          <span class="df-part-no text-[10px] font-bold text-slate-400 w-5">${i + 1}.</span>
          <input type="text" class="dfp-name ${inCls} font-bold" value="${esc(p.name)}" placeholder="${probe ? 'Đầu dò Convex đa tần số…' : 'Đầu bóng phát tia X, Gantry, Bàn điều khiển…'}">
          <button type="button" onclick="radOpsApp.dfRemovePart(this)" title="Xóa dòng này" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_64px] gap-1.5 pl-7">
          <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">Model</span><input type="text" class="dfp-model ${inCls} font-mono" value="${esc(p.model)}"></label>
          <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">Số seri</span><input type="text" class="dfp-serial ${inCls} font-mono" value="${esc(p.serial)}"></label>
          <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">Hãng SX</span><input type="text" class="dfp-mfr ${inCls}" value="${esc(p.manufacturer)}"></label>
          <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">SL</span><input type="number" min="1" class="dfp-qty ${inCls}" value="${esc(p.quantity || 1)}"></label>
        </div>
        <label class="block pl-7"><span class="block text-[10px] text-slate-500 mb-0.5">${probe ? 'Ứng dụng' : 'Ghi chú'}</span><input type="text" class="dfp-note ${inCls}" value="${esc(p.application || p.notes)}"></label>
      </div>`;
  }

  P.dfAddPart = function () {
    const box = document.getElementById('df-parts');
    if (!box) return;
    const kind = (document.getElementById('df-parts-kind') || {}).value === 'probe' ? 'probe' : 'component';
    box.insertAdjacentHTML('beforeend', partRowHtml({ kind }, box.querySelectorAll('.df-part').length));
    const empty = document.getElementById('df-parts-empty'); if (empty) empty.remove();
    if (window.lucide) window.lucide.createIcons();
    const last = box.lastElementChild && box.lastElementChild.querySelector('.dfp-name'); if (last) last.focus();
  };
  P.dfRemovePart = function (btn) {
    const row = btn && btn.closest('.df-part');
    if (!row) return;
    const name = (row.querySelector('.dfp-name') || {}).value || 'dòng này';
    if (!confirm('Xóa "' + name + '" khỏi danh sách bộ phận/đầu dò?')) return;
    row.remove();
    document.querySelectorAll('#df-parts .df-part-no').forEach((el, i) => { el.textContent = (i + 1) + '.'; });
  };
  P.dfToggleSections = function () {
    const cat = (document.getElementById('df-category') || {}).value;
    const sub = (document.getElementById('df-sub') || {}).value || '';
    const name = (document.getElementById('df-name') || {}).value || '';
    const us = /siêu âm/i.test(sub + ' ' + name);
    const rad = document.getElementById('df-rad'); if (rad) rad.style.display = cat === 'Bức xạ' ? '' : 'none';
    const kv = document.getElementById('df-kv-wrap'); if (kv) kv.style.display = cat === 'Bức xạ' ? '' : 'none';
    const kind = document.getElementById('df-parts-kind'); if (kind) kind.value = us ? 'probe' : 'component';
    const title = document.getElementById('df-parts-title'); if (title) title.textContent = us ? 'Danh sách đầu dò' : 'Cấu hình bộ phận chính';
  };
  P.dfLicenseHint = function () {
    const exp = (document.getElementById('df-licExp') || {}).value;
    const el = document.getElementById('df-lic-state');
    if (!el) return;
    const st = licenseState({ licenseExpiry: exp });
    el.className = 'inline-block px-2 py-0.5 rounded-full border text-[11px] font-bold ' + (st ? st.cls : 'bg-slate-100 text-slate-500 border-slate-200');
    el.textContent = st ? st.text : 'Chưa nhập hạn';
  };

  P.openDeviceFormModal = function (deviceId) {
    if (!canEditDevices(this)) { alert('Bạn không có quyền sửa thông tin thiết bị.'); return; }
    const isEdit = !!deviceId;
    const dev = isEdit ? (this.data.devices || []).find(d => d.id === deviceId) : {
      code: '', name: '', category: 'Bức xạ', subCategory: '', model: '', manufacturer: '', country: '', serialNumber: '',
      yearManufacture: '', yearUsage: '', room: '', personInCharge: '', phone: '', status: 'active'
    };
    if (isEdit && !dev) return;
    const parts = partsOf(dev);
    const st = licenseState(dev);
    const rooms = this.data.rooms || [];
    const staff = this.data.staff || [];
    const subOpts = ['Cắt lớp vi tính', 'X-quang kỹ thuật số', 'X-quang chụp vú', 'Đo loãng xương', 'C-arm', 'Cộng hưởng từ 1.5T', 'Siêu âm', 'Máy in phim', 'PACS / máy trạm'];

    this.showModal(`
      <div class="p-5 space-y-3 max-h-[88vh] overflow-y-auto text-xs">
        <div class="flex items-start justify-between">
          <div>
            <span class="text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50 dark:bg-blue-900/40 px-2 py-0.5 rounded-full">${isEdit ? 'CẬP NHẬT THIẾT BỊ' : 'THÊM MỚI THIẾT BỊ'}</span>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white mt-1">${isEdit ? esc(dev.name) : 'Thêm thiết bị'}</h3>
          </div>
          <button onclick="radOpsApp.closeModal()" class="p-1 rounded-lg text-slate-400 hover:text-slate-600"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>

        <form onsubmit="event.preventDefault(); radOpsApp.saveDeviceForm('${esc(deviceId || '')}');" class="space-y-3">
          <datalist id="df-sub-list">${subOpts.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
          <datalist id="df-room-list">${rooms.map(r => `<option value="${esc(r.name)}">`).join('')}</datalist>

          <div class="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div class="font-extrabold text-slate-800 dark:text-slate-100">Thông tin chung</div>
            ${field('df-name', 'Tên thiết bị', dev.name, { req: true, ph: 'Ví dụ: Thiết bị X-quang tổng hợp' })}
            <div class="grid grid-cols-2 gap-2">
              ${field('df-code', 'Mã thiết bị', dev.code, { req: true, mono: true, ph: 'CT-01, XQ-01, SA-P8…' })}
              <div>${lbl('Nhóm thiết bị', true)}
                <select id="df-category" onchange="radOpsApp.dfToggleSections()" class="${inCls} font-semibold">
                  ${[['Bức xạ', 'Phát bức xạ (CT, X-quang, vú, DEXA)'], ['Từ trường', 'Từ trường (MRI)'], ['Không bức xạ', 'Không bức xạ (siêu âm, máy in…)'], ['Đo lường', 'Đo lường / bơm tiêm']]
                    .map(([v, t]) => `<option value="${v}" ${dev.category === v ? 'selected' : ''}>${t}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              ${field('df-sub', 'Loại máy', dev.subCategory, { list: 'df-sub-list', ph: 'Siêu âm, Cắt lớp vi tính…' })}
              ${field('df-room', 'Phòng đặt máy', dev.room, { req: true, list: 'df-room-list', ph: 'Chọn hoặc nhập phòng' })}
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>${lbl('Cán bộ phụ trách')}
                <select id="df-person" class="${inCls}">
                  <option value="">— Chưa phân công —</option>
                  ${dev.personInCharge && !staff.some(s => s.name === dev.personInCharge) ? `<option value="${esc(dev.personInCharge)}" selected>${esc(dev.personInCharge)}</option>` : ''}
                  ${staff.map(s => `<option value="${esc(s.name)}" ${s.name === dev.personInCharge ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
                </select>
              </div>
              <div>${lbl('Trạng thái hoạt động')}
                <select id="df-status" class="${inCls} font-semibold">
                  <option value="active" ${dev.status === 'active' ? 'selected' : ''}>Đang hoạt động bình thường</option>
                  <option value="warning" ${dev.status === 'warning' ? 'selected' : ''}>Cảnh báo / sắp đến hạn</option>
                  <option value="repair" ${dev.status === 'repair' ? 'selected' : ''}>Đang sửa chữa / chờ kiểm định</option>
                </select>
              </div>
            </div>
          </div>

          <div class="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div class="font-extrabold text-slate-800 dark:text-slate-100">Thông số máy</div>
            <div class="grid grid-cols-2 gap-2">
              ${field('df-model', 'Model', dev.model, { mono: true })}
              ${field('df-serial', 'Số seri', dev.serialNumber, { mono: true })}
            </div>
            ${field('df-modelDisplay', 'Tên hệ thống / mô tả model (nếu có)', dev.modelDisplay, { ph: 'Ví dụ: Hệ thống siêu âm 4 chiều VOLUSON P8' })}
            <div class="grid grid-cols-2 gap-2">
              ${field('df-manufacturer', 'Hãng sản xuất', dev.manufacturer)}
              ${field('df-country', 'Nước SX / Xuất xứ', dev.country)}
            </div>
            <div class="grid grid-cols-3 gap-2">
              ${field('df-yearMfg', 'Năm SX', dev.yearManufacture, { ph: '2024 hoặc 05/2018' })}
              ${field('df-year', 'Năm sử dụng', dev.yearUsage)}
              ${field('df-purchase', 'Ngày mua', dev.purchaseDate ? String(dev.purchaseDate).slice(0, 10) : '', { type: 'date' })}
            </div>
            <div id="df-kv-wrap" class="grid grid-cols-2 gap-2" style="${dev.category === 'Bức xạ' ? '' : 'display:none'}">
              ${field('df-kv', 'kV / mA', dev.kvMa, { mono: true, ph: '125 kV / 500 mA' })}
              <div></div>
            </div>
            <div>${lbl('Thông số kỹ thuật chính')}<textarea id="df-specs" rows="2" class="${inCls}">${esc(dev.specifications)}</textarea></div>
          </div>

          <div id="df-rad" class="p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 space-y-2" style="${dev.category === 'Bức xạ' ? '' : 'display:none'}">
            <div class="flex items-center justify-between">
              <div class="font-extrabold text-amber-900 dark:text-amber-300">Giấy phép tiến hành công việc bức xạ</div>
              <span id="df-lic-state" class="inline-block px-2 py-0.5 rounded-full border text-[11px] font-bold ${st ? st.cls : 'bg-slate-100 text-slate-500 border-slate-200'}">${st ? st.text : 'Chưa nhập hạn'}</span>
            </div>
            ${field('df-licNum', 'Số / tên giấy phép', dev.licenseNumber)}
            <div class="grid grid-cols-2 gap-2">
              <div>${lbl('Thời gian cấp')}<input type="date" id="df-licDate" value="${esc(dev.licenseDate || '')}" class="${inCls} font-mono"></div>
              <div>${lbl('Thời hạn hết')}<input type="date" id="df-licExp" value="${esc(dev.licenseExpiry || '')}" oninput="radOpsApp.dfLicenseHint()" class="${inCls} font-mono"></div>
            </div>
            <div class="grid grid-cols-3 gap-2">
              ${field('df-insNum', 'Số GCN kiểm định', dev.inspectionNumber)}
              <div>${lbl('Ngày kiểm định')}<input type="date" id="df-insDate" value="${esc(dev.inspectionDate || '')}" class="${inCls} font-mono"></div>
              <div>${lbl('Hạn kiểm định')}<input type="date" id="df-insExp" value="${esc(dev.inspectionExpiry || '')}" class="${inCls} font-mono"></div>
            </div>
          </div>

          <div class="p-3 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 space-y-2">
            <div class="font-extrabold text-emerald-900 dark:text-emerald-300">Bảo hành, bảo dưỡng</div>
            <div>${lbl('Tình trạng bảo hành, bảo dưỡng')}
              <input type="text" id="df-warranty" list="df-warranty-list" value="${esc(dev.warrantyStatus)}" class="${inCls}" placeholder="Còn bảo hành của Nhà sản xuất…">
              <datalist id="df-warranty-list">
                <option value="Còn bảo hành của Nhà sản xuất"><option value="Hết bảo hành, chưa có đơn vị bảo dưỡng bảo trì"><option value="Hết bảo hành, đã có hợp đồng bảo trì">
              </datalist>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>${lbl('Hạn bảo hành')}<input type="date" id="df-warrantyExp" value="${esc(dev.warrantyExpiry || '')}" class="${inCls} font-mono"></div>
              ${field('df-partner', 'Đơn vị bảo trì / số HĐ', dev.maintenancePartner)}
            </div>
          </div>

          <div class="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div class="flex items-center justify-between">
              <div id="df-parts-title" class="font-extrabold text-slate-800 dark:text-slate-100">${isUltrasound(dev) ? 'Danh sách đầu dò' : 'Cấu hình bộ phận chính'}</div>
              <input type="hidden" id="df-parts-kind" value="${isUltrasound(dev) ? 'probe' : 'component'}">
              <button type="button" onclick="radOpsApp.dfAddPart()" class="bg-blue-600 hover:bg-blue-700 text-white font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1"><i data-lucide="plus" class="w-3.5 h-3.5"></i>Thêm dòng</button>
            </div>
            <div id="df-parts" class="space-y-2">
              ${parts.length ? parts.map((p, i) => partRowHtml(p, i)).join('') : '<div id="df-parts-empty" class="text-slate-400 py-2 text-center">Chưa có bộ phận/đầu dò. Bấm "Thêm dòng".</div>'}
            </div>
          </div>

          <div>${lbl('Ghi chú / nguồn gốc')}<textarea id="df-notes" rows="2" class="${inCls}">${esc([dev.origin, dev.notes].filter(Boolean).join('\n'))}</textarea></div>

          <div class="flex items-center gap-2 pt-1">
            <button type="submit" class="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5"><i data-lucide="check" class="w-4 h-4"></i>${isEdit ? 'Lưu thông tin máy' : 'Tạo thiết bị'}</button>
            ${isEdit ? `<button type="button" onclick="radOpsApp.closeModal(); radOpsApp.deleteDevice('${esc(dev.id)}')" class="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold py-2.5 px-3 rounded-xl">Xóa máy</button>` : ''}
            <button type="button" onclick="radOpsApp.closeModal()" class="bg-slate-100 dark:bg-slate-700 font-bold py-2.5 px-3 rounded-xl">Hủy</button>
          </div>
        </form>
      </div>`, 'max-w-2xl');
  };

  P.saveDeviceForm = function (deviceId) {
    if (!canEditDevices(this)) return;
    const g = (id) => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
    const name = g('df-name'), code = g('df-code'), room = g('df-room');
    if (!name || !code || !room) { alert('Vui lòng nhập Tên thiết bị, Mã thiết bị và Phòng đặt máy.'); return; }
    const devices = this.data.devices || (this.data.devices = []);
    if (devices.some(d => d.code === code && d.id !== deviceId)) { alert('Mã thiết bị "' + code + '" đã có. Hãy dùng mã khác.'); return; }

    let dev = deviceId ? devices.find(d => d.id === deviceId) : null;
    const isNew = !dev;
    if (isNew) { dev = { id: nextDeviceId(this), notes: '' }; devices.push(dev); }
    const num = (v) => { const n = parseInt(v, 10); return String(n) === v ? n : v; };
    const status = g('df-status') || 'active';
    Object.assign(dev, {
      name, code, room,
      category: g('df-category'), subCategory: g('df-sub'),
      personInCharge: g('df-person'), status,
      statusText: status === 'active' ? 'Đang hoạt động' : status === 'warning' ? 'Cảnh báo / sắp đến hạn' : 'Đang sửa chữa / chờ kiểm định',
      model: g('df-model'), serialNumber: g('df-serial'), modelDisplay: g('df-modelDisplay'),
      manufacturer: g('df-manufacturer'), country: g('df-country'),
      yearManufacture: num(g('df-yearMfg')), yearUsage: num(g('df-year')), purchaseDate: g('df-purchase'),
      kvMa: g('df-kv'), specifications: g('df-specs'),
      licenseNumber: g('df-licNum'), licenseDate: g('df-licDate'), licenseExpiry: g('df-licExp'),
      inspectionNumber: g('df-insNum'), inspectionDate: g('df-insDate'), inspectionExpiry: g('df-insExp'),
      warrantyStatus: g('df-warranty'), warrantyExpiry: g('df-warrantyExp'), maintenancePartner: g('df-partner'),
      notes: g('df-notes'), origin: ''
    });
    const r = (this.data.rooms || []).find(x => x.name === room);
    if (r && r.floor) dev.roomLocation = r.floor + ' – Khoa CĐHA';

    // Bộ phận / đầu dò
    const comps = {}, probes = [];
    document.querySelectorAll('#df-parts .df-part').forEach((row, i) => {
      const v = (c) => String((row.querySelector(c) || {}).value || '').trim();
      const item = { name: v('.dfp-name'), model: v('.dfp-model'), serial: v('.dfp-serial'), manufacturer: v('.dfp-mfr') };
      if (!item.name && !item.model && !item.serial) return;
      if (!item.name) item.name = 'Bộ phận ' + (i + 1);
      const qty = parseInt(v('.dfp-qty'), 10) || 1;
      if (row.getAttribute('data-kind') === 'probe') probes.push(Object.assign(item, { application: v('.dfp-note'), quantity: qty }));
      else comps['comp_' + (Object.keys(comps).length + 1)] = Object.assign(item, { notes: v('.dfp-note'), quantity: qty });
    });
    dev.components = comps;
    dev.probes = probes;

    (this.data.rooms || []).forEach(x => { x.deviceCount = devices.filter(d => d.room === x.name).length; });
    if (window.VpiV5 && VpiV5.refreshDerived) VpiV5.refreshDerived(this.data);
    this.saveData();
    this.closeModal();
    this.render();
    alert(isNew ? 'Đã thêm thiết bị ' + name + '.' : 'Đã lưu thông tin ' + name + '.');
  };

  // ---------------------------------------------------------------------------
  // 5. HỒ SƠ MÁY: thêm bảng cấu hình kiểu biểu mẫu + mua sắm/bảo hành + trạng thái GP
  // ---------------------------------------------------------------------------
  const prevDetail = P.openDeviceDetailModal;
  P.openDeviceDetailModal = function (deviceId) {
    const r = prevDetail.apply(this, arguments);
    const dev = (this.data.devices || []).find(d => d.id === deviceId);
    const box = document.getElementById('modal-container');
    if (!dev || !box) return r;
    try {
      const title = Array.from(box.querySelectorAll('div')).find(x => /^Thông số kỹ thuật & Pháp lý/.test((x.textContent || '').trim()) && x.children.length === 0);
      const table = title && title.nextElementSibling;
      if (table) {
        const row = (l, v) => `<div class="p-2 grid grid-cols-[42%_58%] gap-2"><span class="text-slate-500">${l}</span><span class="font-semibold text-slate-800 dark:text-slate-200 text-right">${v}</span></div>`;
        const st = licenseState(dev);
        const extra = [
          `<div class="px-2 py-1.5 bg-slate-50 dark:bg-slate-900/60 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">Mua sắm & bảo hành</div>`,
          row('Ngày mua', esc(fmtVN(dev.purchaseDate)) || '—'),
          row('Tình trạng bảo hành, bảo dưỡng', esc(dev.warrantyStatus) || '—'),
          dev.warrantyExpiry ? row('Hạn bảo hành', esc(fmtVN(dev.warrantyExpiry))) : '',
          dev.origin ? row('Nguồn gốc', esc(dev.origin)) : '',
          isRadiation(dev) ? row('Trạng thái giấy phép', st ? `<span class="inline-block px-2 py-0.5 rounded-full border text-[11px] ${st.cls}">${st.text}</span>` : '—') : ''
        ].join('');
        table.insertAdjacentHTML('beforeend', extra);
      }
      // Danh sách bộ phận / đầu dò: hộp thoại gốc đã hiển thị kèm nút sửa / xóa → không vẽ lại
    } catch (e) { console.warn('[VPI v6.1] hồ sơ máy', e); }
    return r;
  };

  // ---------------------------------------------------------------------------
  // 6. NÚT "ĐỒNG BỘ HỒ SƠ BÀN GIAO" (chỉ quản trị) trên tab Thiết bị và Tài sản phòng
  // ---------------------------------------------------------------------------
  function syncBar(app) {
    if (!isAdmin(app)) return '';
    const synced = (app.data.rooms || []).some(r => r.roomCode);
    return `
      <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border ${synced ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800' : 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30'} text-xs">
        <span class="text-slate-700 dark:text-slate-200">${synced ? 'Danh mục đã theo hồ sơ bàn giao. Có thể đồng bộ lại khi có biên bản mới.' : `<b>Hồ sơ bàn giao:</b> nạp ${ROOMS.length} phòng (X-quang + Siêu âm), ${ASSETS.length} tài sản và cấu hình ${PROFILES.length} thiết bị lớn.`}</span>
        <button onclick="radOpsApp.openHandoverSyncModal()" class="shrink-0 ${synced ? 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200' : 'bg-emerald-600 text-white'} font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1"><i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>Đồng bộ hồ sơ bàn giao</button>
      </div>`;
  }
  ['renderMainDevicesSubTab', 'renderRoomAssetsSubTab', 'renderRoomsTab'].forEach(fn => {
    const orig = P[fn];
    if (typeof orig !== 'function') return;
    P[fn] = function () {
      const html = orig.apply(this, arguments);
      const bar = syncBar(this);
      if (!bar || typeof html !== 'string') return html;
      return html.replace(/(<div class="space-y-[0-9.]+ animate-fadeIn[^"]*">)/, '$1' + bar);
    };
  });

  window.VpiDevices61 = { PROFILES, ASSETS, ROOMS, partsOf, licenseState, syncBar };
})();
