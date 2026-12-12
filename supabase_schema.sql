-- ============================================================
-- DOSILA — Supabase Database Schema (Shop Đồ Si 1 Chủ Shop)
-- Chạy toàn bộ file này trong Supabase Dashboard -> SQL Editor
-- ============================================================

-- 1. Bảng Kiện hàng / Nguồn hàng (batches)
create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,                        -- VD: "Kiện áo thun Mỹ #01"
  supplier text default '',                  -- Tên đầu mối / nguồn hàng
  import_date date not null default current_date,
  total_cost bigint not null default 0,      -- Tổng tiền vốn kiện (VNĐ)
  estimated_qty int not null default 1,      -- Số cái dự kiến để tính vốn bình quân
  note text default '',
  created_at timestamptz not null default now()
);

-- 2. Bảng Kho áo — mỗi chiếc đồ si 1 dòng (products)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  code text not null,                        -- VD: "DS-0001"
  batch_id uuid references public.batches(id) on delete set null,
  image_url text default '',
  image_path text default '',
  length_cm text default '',
  width_cm text default '',
  note text default '',                      -- Size / tình trạng / ghi chú
  cost_price bigint not null default 0,      -- Giá vốn (VNĐ)
  sell_price bigint not null default 0,      -- Giá niêm yết (VNĐ)
  status text not null default 'available'
    check (status in ('available', 'reserved', 'sold', 'cancelled')),
  created_at timestamptz not null default now(),
  sold_at timestamptz
);

-- 3. Bảng Đơn hàng (orders)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  product_id uuid references public.products(id) on delete set null,
  product_code text default '',
  customer_name text default '',
  customer_contact text default '',          -- SĐT / Zalo / FB
  channel text default 'Zalo',               -- Zalo | Facebook | TikTok | Tại shop
  sold_price bigint not null default 0,      -- Giá bán thực tế (VNĐ)
  cost_price bigint not null default 0,      -- Giá vốn tại thời điểm bán (VNĐ)
  shipping_fee bigint not null default 0,
  status text not null default 'completed'
    check (status in ('pending', 'shipping', 'completed', 'returned')),
  note text default '',
  created_at timestamptz not null default now()
);

-- 4. Bảng Chi phí phát sinh (expenses) — sẵn sàng cho báo cáo lãi ròng
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null,
  amount bigint not null default 0,
  expense_date date not null default current_date,
  note text default '',
  created_at timestamptz not null default now()
);

-- ============================================================
-- Cấp quyền cho vai trò authenticated (bắt buộc trên Postgres mới)
-- Bảo mật vẫn được siết chặt bởi RLS (chỉ chủ sở hữu auth.uid() = user_id)
-- ============================================================
grant usage on schema public to anon, authenticated;
grant all on table public.batches, public.products, public.orders, public.expenses to authenticated;

-- ============================================================
-- Bật bảo mật Row Level Security (Chỉ chủ tài khoản mới xem/sửa được)
-- ============================================================
alter table public.batches enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.expenses enable row level security;

drop policy if exists "Owner full access batches" on public.batches;
create policy "Owner full access batches" on public.batches
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Owner full access products" on public.products;
create policy "Owner full access products" on public.products
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Owner full access orders" on public.orders;
create policy "Owner full access orders" on public.orders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Owner full access expenses" on public.expenses;
create policy "Owner full access expenses" on public.expenses
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================
-- Storage Bucket lưu ảnh áo (shirt-photos)
-- ============================================================
insert into storage.buckets (id, name, public)
values ('shirt-photos', 'shirt-photos', true)
on conflict (id) do nothing;

drop policy if exists "Public read shirt-photos" on storage.objects;
create policy "Public read shirt-photos" on storage.objects
  for select using (bucket_id = 'shirt-photos');

drop policy if exists "Authenticated upload shirt-photos" on storage.objects;
create policy "Authenticated upload shirt-photos" on storage.objects
  for insert with check (bucket_id = 'shirt-photos' and auth.role() = 'authenticated');

drop policy if exists "Authenticated delete shirt-photos" on storage.objects;
create policy "Authenticated delete shirt-photos" on storage.objects
  for delete using (bucket_id = 'shirt-photos' and auth.role() = 'authenticated');
