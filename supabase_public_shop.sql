-- ============================================================
-- DOSILA — Public Storefront Functions (Trang cho khách xem & đặt hàng)
-- Chạy file này trong Supabase Dashboard -> SQL Editor
-- Bảo mật: Khách KHÔNG cần đăng nhập, KHÔNG xem được giá vốn/doanh thu/đơn khác.
-- ============================================================

-- 1. Hàm lấy danh sách áo Đang bán (chỉ trả về các cột công khai an toàn)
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

-- 2. Hàm đặt hàng công khai (tự khóa áo sang 'reserved' để tránh 2 người đặt trùng 1 chiếc)
create or replace function public.place_public_order(
  p_product_id uuid,
  p_customer_name text,
  p_customer_contact text,
  p_address text default '',
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prod public.products%rowtype;
  v_order_id uuid;
  v_full_note text;
begin
  if coalesce(trim(p_customer_name), '') = '' or coalesce(trim(p_customer_contact), '') = '' then
    raise exception 'Vui lòng nhập tên và số điện thoại/Zalo.';
  end if;

  -- Khóa dòng sản phẩm để tránh 2 khách chốt cùng 1 chiếc đồ si
  select * into v_prod
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'Không tìm thấy sản phẩm này.';
  end if;

  if v_prod.status <> 'available' then
    raise exception 'Rất tiếc, chiếc áo này vừa có khách đặt trước rồi!';
  end if;

  v_full_note := trim(
    concat_ws(' • ',
      case when coalesce(trim(p_address), '') <> '' then 'ĐC: ' || trim(p_address) end,
      case when coalesce(trim(p_note), '') <> '' then trim(p_note) end
    )
  );

  insert into public.orders (
    user_id,
    product_id,
    product_code,
    customer_name,
    customer_contact,
    channel,
    sold_price,
    cost_price,
    shipping_fee,
    status,
    note
  ) values (
    v_prod.user_id,
    v_prod.id,
    v_prod.code,
    trim(p_customer_name),
    trim(p_customer_contact),
    'Website',
    v_prod.sell_price,
    v_prod.cost_price,
    0,
    'pending',
    v_full_note
  )
  returning id into v_order_id;

  -- Tự động chuyển áo sang Đã giữ để người khác không đặt trùng
  update public.products
  set status = 'reserved'
  where id = v_prod.id;

  return jsonb_build_object(
    'order_id', v_order_id,
    'product_code', v_prod.code,
    'sell_price', v_prod.sell_price
  );
end;
$$;

grant execute on function public.get_public_catalog() to anon, authenticated;
grant execute on function public.place_public_order(uuid, text, text, text, text) to anon, authenticated;
