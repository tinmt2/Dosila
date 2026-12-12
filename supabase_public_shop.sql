-- ============================================================
-- DOSILA — Public Catalog Function (Chỉ trưng bày hình ảnh áo & số đo)
-- Chạy file này trong Supabase Dashboard -> SQL Editor
-- Bảo mật: Khách KHÔNG cần đăng nhập, KHÔNG đặt hàng trên web,
-- KHÔNG xem được giá vốn / kiện hàng / doanh thu.
-- ============================================================

-- Xóa hàm đặt hàng công khai nếu trước đó đã tạo
drop function if exists public.place_public_order(uuid, text, text, text, text);

-- Hàm lấy danh sách áo Đang có sẵn (chỉ trả về các cột công khai an toàn)
create or replace function public.get_public_catalog()
returns table (
  id uuid,
  code text,
  image_url text,
  length_cm text,
  width_cm text,
  note text,
  sell_price bigint,
  status text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    p.id,
    p.code,
    p.image_url,
    p.length_cm,
    p.width_cm,
    p.note,
    p.sell_price,
    p.status,
    p.created_at
  from public.products p
  where p.status = 'available'
  order by p.created_at desc;
$$;

grant execute on function public.get_public_catalog() to anon, authenticated;
