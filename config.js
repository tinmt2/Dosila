// Cấu hình kết nối Supabase, Zalo & Ngân hàng VietQR cho Dosila
// Publishable key là khóa công khai an toàn cho trình duyệt (đã bảo vệ bằng Supabase Auth + RLS).
window.DOSILA_CONFIG = {
  SUPABASE_URL: "https://idcxyjdvxwbzzifxacfv.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_kZwo0tHIbE__jQYw9iGgBw_FX6TJvXX",
  SHOP_NAME: "Dosila — Shop Đồ Si Tuyển",
  SHOP_TAGLINE: "Mỗi mẫu chỉ có 1 chiếc duy nhất • Cập nhật theo kho thực tế",
  ZALO_PHONE: "0347931974",
  BANK: {
    CODE: "VIB",
    NAME: "VIB (Ngân hàng Quốc Tế)",
    ACCOUNT_NO: "904061996",
    ACCOUNT_NAME: "MAI TRONG TIN",
  },
};
