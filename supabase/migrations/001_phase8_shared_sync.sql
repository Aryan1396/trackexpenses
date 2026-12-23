-- TrackExpenses Phase 8: Shared Groups, Friend Connections & Idempotent Sync Outbox
-- Run this in Supabase Dashboard -> SQL Editor.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  friend_code text unique not null,
  display_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.friend_connections (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid references auth.users(id) on delete cascade,
  invite_token text unique not null,
  status text not null check (status in ('pending', 'accepted', 'rejected', 'blocked', 'revoked')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.shared_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  group_type text not null default 'friends',
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.shared_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.shared_expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.shared_groups(id) on delete cascade,
  paid_by uuid not null references auth.users(id) on delete cascade,
  title text not null,
  total_paise bigint not null check (total_paise > 0),
  version integer not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists public.split_allocations (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.shared_expenses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  share_paise bigint not null check (share_paise >= 0)
);

create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.shared_groups(id) on delete cascade,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  amount_paise bigint not null check (amount_paise > 0),
  status text not null check (status in ('marked_sent', 'confirmed', 'disputed')),
  created_at timestamptz not null default now()
);

create table if not exists public.sync_operations (
  operation_id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entity_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.friend_connections enable row level security;
alter table public.shared_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.shared_expenses enable row level security;
alter table public.split_allocations enable row level security;
alter table public.settlements enable row level security;
alter table public.sync_operations enable row level security;

create policy "Users can manage own profile"
  on public.profiles for all
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Users can access own friend connections"
  on public.friend_connections for all
  using (auth.uid() = requester_id or auth.uid() = recipient_id)
  with check (auth.uid() = requester_id or auth.uid() = recipient_id);

create policy "Members can view shared groups"
  on public.shared_groups for select
  using (
    created_by = auth.uid()
    or exists (
      select 1 from public.group_members gm
      where gm.group_id = shared_groups.id and gm.user_id = auth.uid()
    )
  );

create policy "Authenticated users can create shared groups"
  on public.shared_groups for insert
  with check (created_by = auth.uid());

create policy "Members can view group membership"
  on public.group_members for select
  using (
    exists (
      select 1 from public.group_members gm
      where gm.group_id = group_members.group_id and gm.user_id = auth.uid()
    )
  );

create policy "Members can access group expenses"
  on public.shared_expenses for all
  using (
    paid_by = auth.uid()
    or exists (
      select 1 from public.group_members gm
      where gm.group_id = shared_expenses.group_id and gm.user_id = auth.uid()
    )
  );

create policy "Members can access split allocations"
  on public.split_allocations for select
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.shared_expenses se
      join public.group_members gm on gm.group_id = se.group_id
      where se.id = split_allocations.expense_id and gm.user_id = auth.uid()
    )
  );

create policy "Participants can view settlements"
  on public.settlements for select
  using (from_user = auth.uid() or to_user = auth.uid());

create policy "Only recipient can confirm settlement"
  on public.settlements for update
  using (to_user = auth.uid() or from_user = auth.uid())
  with check (
    (status = 'confirmed' and to_user = auth.uid())
    or (status in ('marked_sent', 'disputed') and (from_user = auth.uid() or to_user = auth.uid()))
  );

create policy "Users manage own sync operations"
  on public.sync_operations for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
