-- ============================================================
-- DOSILA — Customers & Orders CRM Schema
-- Chạy toàn bộ file này trong Supabase Dashboard -> SQL Editor
-- Giúp đồng bộ Hồ sơ khách hàng & Chi tiết báo đơn đa thiết bị
-- ============================================================

-- 1. Bảng Khách hàng (customers)
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  customer_key text not null,                 -- Khóa chuẩn hóa (VD: tiktok_username hoặc sđt hoặc tên viết thường)
  name text not null default '',
  tiktok_id text default '',                  -- @username TikTok (không gồm @)
  phone text default '',                      -- SĐT / Zalo
  address text default '',                    -- Địa chỉ giao hàng
  channel text default 'TikTok Live',         -- TikTok Live | Zalo | Facebook | Tại shop
  note text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, customer_key)
);

-- 2. Mở rộng bảng Đơn hàng (orders) để lưu đầy đủ chi tiết báo đơn & cọc
alter table public.orders
  add column if not exists customer_key text default '';

alter table public.orders
  add column if not exists customer_address text default '';

alter table public.orders
  add column if not exists deposit_amount bigint not null default 0;

alter table public.orders
  add column if not exists total_qty int not null default 1;

alter table public.orders
  add column if not exists bill_details jsonb not null default '{}'::jsonb;

-- Cấp quyền & bật Row Level Security cho bảng customers
grant usage on schema public to anon, authenticated;
grant all on table public.customers to authenticated;

alter table public.customers enable row level security;

drop policy if exists "Owner full access customers" on public.customers;
create policy "Owner full access customers" on public.customers
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
