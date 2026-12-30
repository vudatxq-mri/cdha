// =============================================================================
// CẤU HÌNH MÁY CHỦ SUPABASE — điền 2 giá trị lấy từ
// Supabase Dashboard → Project Settings → API (hoặc Data API):
//   supabaseUrl     = "Project URL"      (dạng https://xxxx.supabase.co)
//   supabaseAnonKey = "anon public" key  (hoặc "Publishable key")
// Khóa anon được phép công khai: dữ liệu được bảo vệ bởi phân quyền RLS trên máy chủ.
// TUYỆT ĐỐI KHÔNG dán khóa "service_role" / "secret" vào đây.
// Để trống cả hai → App chạy chế độ cục bộ (lưu trên trình duyệt như v5.0).
// =============================================================================
window.VPI_CONFIG = {
  supabaseUrl: 'https://yctsolorlafyvzygwyqt.supabase.co',
  supabaseAnonKey: 'sb_publishable_UwnMmg6nnn1-vN64-JdZSw_LOwX756Q'
};
