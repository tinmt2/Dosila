-- ============================================================
-- DOSILA — TikTok Live Comment & Deposit Tracking Schema
-- Chạy toàn bộ file này trong Supabase Dashboard -> SQL Editor
-- ============================================================

-- 1. Danh sách các nick TikTok của shop (chọn nhanh 1 chạm khi đổi nick live)
create table if not exists public.live_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  username text not null,                    -- VD: "dosila.official" (không có @)
  label text default '',                     -- VD: "Nick chính", "Nick phụ"
  created_at timestamptz not null default now(),
  unique (user_id, username)
);

-- 2. Trạng thái cọc của khách xem live (định danh theo unique_id của khách trên TikTok)
create table if not exists public.live_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  unique_id text not null,                   -- @username của khách (viết thường, không có @)
  nickname text default '',                  -- Tên hiển thị gần nhất
  is_deposited boolean not null default false,
  deposit_status text not null default 'none'
    check (deposit_status in ('none', 'pending', 'deposited')), -- none: đang cmt | pending: chờ cọc | deposited: đã cọc
  deposit_amount bigint not null default 0,  -- Số tiền cọc (VNĐ, tùy chọn)
  note text default '',                      -- Ghi chú nhanh (SĐT, mã áo...)
  last_host_username text default '',        -- Nick shop mà khách vừa xem live
  updated_at timestamptz not null default now(),
  unique (user_id, unique_id)
);

-- Bổ sung cột deposit_status, order_items và customer_tag nếu bảng đã được tạo từ trước
alter table public.live_deposits
  add column if not exists deposit_status text not null default 'none'
  check (deposit_status in ('none', 'pending', 'deposited'));

alter table public.live_deposits
  add column if not exists order_items jsonb not null default '[]'::jsonb;

alter table public.live_deposits
  add column if not exists customer_tag text not null default 'normal'
  check (customer_tag in ('normal', 'vip', 'no_deposit'));

update public.live_deposits
set deposit_status = 'deposited'
where is_deposited = true and deposit_status = 'none';

-- Cấp quyền cho vai trò authenticated (bảo vệ bởi RLS)
grant usage on schema public to anon, authenticated;
grant all on table public.live_accounts, public.live_deposits to authenticated;

-- Bật Row Level Security
alter table public.live_accounts enable row level security;
alter table public.live_deposits enable row level security;

drop policy if exists "Owner full access live_accounts" on public.live_accounts;
create policy "Owner full access live_accounts" on public.live_accounts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Owner full access live_deposits" on public.live_deposits;
create policy "Owner full access live_deposits" on public.live_deposits
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
