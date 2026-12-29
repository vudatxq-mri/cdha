/* ============================================================================
   CÔNG CỤ TÍNH TOÁN & CẤP CỨU CĐHA (CLINICAL TOOLS & CALCULATORS)
   SỔ TAY ĐIỆN TỬ CĐHA — VŨ ĐẠT CĐHA
   ============================================================================ */

window.SOTAY_CONGCU = {
  /* 1. MÁY TÍNH LIỀU THUỐC CẢN QUANG CT THƯỜNG QUY */
  lieuCanQuang: {
    loaiKhaoSat: [
      { ten: "Thường quy (Đa số vùng)", mlKgMin: 1.5, mlKgMax: 2.0, tocDo: "3.0 – 4.0 ml/s" },
      { ten: "Liều thấp hơn (Một số protocol)", mlKgMin: 1.0, mlKgMax: 1.5, tocDo: "2.0 – 3.0 ml/s" },
      { ten: "Gan mật đa pha (Liver 3-4 phase)", mlKgMin: 1.8, mlKgMax: 2.0, tocDo: "3.5 – 4.5 ml/s" },
      { ten: "Động mạch phổi (CTPA)", mlKgMin: 1.0, mlKgMax: 1.2, tocDo: "4.5 – 5.0 ml/s" },
      { ten: "CTA Mạch não / Đa giác Willis", mlKgMin: 1.0, mlKgMax: 1.2, tocDo: "4.5 – 5.0 ml/s" }
    ],
    congThucMacDinh: 1.5,
    nongDo: [300, 320, 350, 370, 400],
    nongDoMacDinh: 350,
    nguongEGFR: {
      canTrong: 45,
      chongChiDinh: 30
    },
    luuY: [
      "Liều cản quang tính theo cân nặng lý tưởng (nếu bệnh nhân béo phì tính theo lean body mass).",
      "Luôn bơm đuổi 30 - 50 ml nước muối sinh lý NaCl 0.9% sau thuốc với cùng tốc độ tiêm để tận dụng lượng thuốc trong dây nối và lòng tĩnh mạch.",
      "Đối chiếu eGFR trước tiêm: eGFR < 45 ml/phút cần bù dịch dự phòng; eGFR < 30 ml/phút chống chỉ định tương đối."
    ]
  },

  /* 2. MÁY TÍNH LIỀU CCTA (ĐỘNG MẠCH VÀNH) THEO WB-IDR */
  lieuCCTA: {
    nguon: "CT Coronary Radiant – doc.ktv3mien.com/ccta (WB-IDR) & Hướng dẫn SCCT",
    canNang: { min: 20, max: 150, macDinh: 65 },
    idr: { min: 0.010, max: 0.030, macDinh: 0.021, buoc: 0.0005 }, // gI/kg/s
    nongDo: [300, 320, 350, 370],
    nongDoMacDinh: 350,
    nongDoKhoang: { min: 270, max: 400, buoc: 10 }, // mgI/ml
    thoiGian: { min: 10, max: 15, macDinh: 13, buoc: 0.5 }, // giây
    // Gợi ý tự động theo cân nặng (ngưỡng theo công cụ CT Coronary của ktv3mien)
    goiYKV: [ { duoiKg: 65, kv: 80 }, { duoiKg: 85, kv: 100 }, { duoiKg: 9999, kv: 120 } ],
    goiYIDR: [
      { duoiKg: 60, idr: 0.015, nhan: "Nhẹ cân" },
      { duoiKg: 90, idr: 0.021, nhan: "Trung bình" },
      { duoiKg: 9999, idr: 0.026, nhan: "Nặng cân" }
    ],
    bangThamChieu: [
      { can: "< 60 kg", bmi: "< 22.5", kvp: "70 - 80 kVp", idr: "0.014 - 0.018 gI/kg/s" },
      { can: "60 – 75 kg", bmi: "22.5 - 25", kvp: "100 kVp", idr: "0.022 - 0.025 gI/kg/s" },
      { can: "76 – 90 kg", bmi: "25 - 30", kvp: "100 - 120 kVp", idr: "0.025 - 0.028 gI/kg/s" },
      { can: "> 90 kg", bmi: "> 30", kvp: "120 kVp", idr: "0.028 - 0.030 gI/kg/s" }
    ],
    luuY: [
      "Công thức: Tốc độ tiêm (Flow rate ml/s) = (Cân nặng x IDR) / (Nồng độ i-ốt / 1000).",
      "Tổng thể tích thuốc (ml) = Tốc độ tiêm x Thời gian tiêm (giây).",
      "Bơm đuổi bằng nước muối sinh lý NaCl 0.9% ít nhất 40-50 ml ở cùng tốc độ tiêm."
    ]
  },

  /* 3. MÁY TÍNH LIỀU ADRENALIN CẤP CỨU PHẢN VỆ THEO CÂN NẶNG */
  tinhLieuAdrenalin: function(canNangKg) {
    var w = parseFloat(canNangKg) || 60;
    if (w < 5) w = 5;
    if (w > 150) w = 150;

    var lieuBapMg = 0.5;
    var lieuBapMl = 0.5;
    var moTa = "";

    // Liều tiêm bắp theo Thông tư 51/2017/TT-BYT, Phụ lục III, mục IV.1 (ống 1 mg = 1 ml).
    // Thông tư ghi mốc: <10 kg, khoảng 10 kg, khoảng 20 kg, >30 kg. Cân nặng nằm giữa hai mốc lấy theo mốc dưới.
    if (w < 10) {
      lieuBapMg = 0.2;
      lieuBapMl = 0.2;
      moTa = "0.2 ml (1/5 ống 1mg/1ml) tiêm bắp mặt trước ngoài đùi bằng bơm tiêm 1ml. Nhắc lại mỗi 3-5 phút đến khi huyết áp và mạch ổn định";
    } else if (w < 20) {
      lieuBapMg = 0.25;
      lieuBapMl = 0.25;
      moTa = "0.25 ml (1/4 ống) tiêm bắp mặt trước ngoài đùi bằng bơm tiêm 1ml. Nhắc lại mỗi 3-5 phút đến khi huyết áp và mạch ổn định";
    } else if (w <= 30) {
      lieuBapMg = 0.3;
      lieuBapMl = 0.3;
      moTa = "0.3 ml (1/3 ống) tiêm bắp mặt trước ngoài đùi bằng bơm tiêm 1ml. Nhắc lại mỗi 3-5 phút đến khi huyết áp và mạch ổn định";
    } else {
      lieuBapMg = 0.5;
      lieuBapMl = 0.5;
      moTa = "0.5 ml (1/2 ống = 0.5 mg) tiêm bắp sâu mặt trước ngoài đùi; người lớn 0.5 - 1 ml (1/2 - 1 ống). Nhắc lại mỗi 3-5 phút đến khi huyết áp và mạch ổn định";
    }

    // Liều truyền tĩnh mạch duy trì: 0.1 ug/kg/phút
    // Pha 1 ống 1mg Adrenalin vào 50ml NaCl 0.9% -> nồng độ 20 ug/ml
    // Tốc độ truyền (ml/h) = (w * 0.1 * 60) / 20 = w * 0.3 ml/h
    var tocDoTruyenMlH = (w * 0.3).toFixed(1);

    return {
      canNang: w,
      lieuBapMg: lieuBapMg,
      lieuBapMl: lieuBapMl,
      moTaBap: moTa,
      phaTruyen: "Pha 1 ống Adrenalin 1mg/1ml vào 50ml NaCl 0.9% (bơm tiêm điện nồng độ 20 µg/ml)",
      tocDoKhoiDau: tocDoTruyenMlH + " ml/giờ (tương đương 0.1 µg/kg/phút)",
      buDich: "Truyền nhanh NaCl 0.9% " + (w >= 40 ? "1000 – 2000 ml" : (w * 20) + " ml") + " trong giờ đầu chống sốc giãn mạch"
    };
  }
};
