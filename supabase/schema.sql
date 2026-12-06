-- Digital Heroes starter schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text,
 role text not null default 'customer' check (role in ('customer','admin')),
 created_at timestamptz not null default now()
);
create table if not exists public.orders (
 id uuid primary key default gen_random_uuid(),
 customer_id uuid not null references public.profiles(id) on delete cascade,
 product_slug text not null,
 product_name text not null,
 configuration jsonb not null default '{}'::jsonb,
 artwork_path text,
 quantity integer not null check (quantity > 0),
 unit_price numeric(12,3) not null,
 subtotal numeric(12,2) not null,
 tax numeric(12,2) not null default 0,
 total numeric(12,2) not null,
 status text not null default 'order' check(status in ('quote','order','artwork','proof','production','completed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

-- Payment fields used by Razorpay. Prices in the application are stored in GBP.
alter table public.orders
 add column if not exists payment_status text not null default 'pending',
 add column if not exists razorpay_order_id text,
 add column if not exists razorpay_payment_id text,
 add column if not exists paid_at timestamptz;

create table if not exists public.proofs (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 version integer not null,
 file_path text,
 status text not null default 'pending' check(status in ('pending','approved','changes_requested')),
 customer_note text,
 approved_by uuid references public.profiles(id),
 approved_at timestamptz,
 created_at timestamptz not null default now(),
 unique(order_id,version)
);
create table if not exists public.saved_designs (
 id uuid primary key default gen_random_uuid(),
 customer_id uuid not null references public.profiles(id) on delete cascade,
 product_slug text not null,
 name text not null,
 design jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create table if not exists public.order_events (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 actor_id uuid references public.profiles(id),
 event_type text not null,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into public.profiles(id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name','')); return new; end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin'); $$;
alter table public.profiles enable row level security;
alter table public.orders enable row level security;
alter table public.proofs enable row level security;
alter table public.saved_designs enable row level security;
alter table public.order_events enable row level security;
drop policy if exists "profiles self or admin read" on public.profiles;
create policy "profiles self or admin read" on public.profiles for select using(id=auth.uid() or public.is_admin());
drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update" on public.profiles for update using(id=auth.uid()) with check(id=auth.uid() and role='customer');
drop policy if exists "orders own or admin read" on public.orders;
create policy "orders own or admin read" on public.orders for select using(customer_id=auth.uid() or public.is_admin());
drop policy if exists "customer create own orders" on public.orders;
drop policy if exists "admin update orders" on public.orders;
create policy "admin update orders" on public.orders for update using(public.is_admin()) with check(public.is_admin());
drop policy if exists "proof own or admin read" on public.proofs;
create policy "proof own or admin read" on public.proofs for select using(public.is_admin() or exists(select 1 from public.orders o where o.id=order_id and o.customer_id=auth.uid()));
drop policy if exists "admin manage proofs" on public.proofs;
create policy "admin manage proofs" on public.proofs for all using(public.is_admin()) with check(public.is_admin());
drop policy if exists "saved designs owner" on public.saved_designs;
create policy "saved designs owner" on public.saved_designs for all using(customer_id=auth.uid() or public.is_admin()) with check(customer_id=auth.uid() or public.is_admin());
drop policy if exists "events own or admin" on public.order_events;
create policy "events own or admin" on public.order_events for select using(public.is_admin() or exists(select 1 from public.orders o where o.id=order_id and o.customer_id=auth.uid()));
drop policy if exists "admin add events" on public.order_events;
create policy "admin add events" on public.order_events for insert with check(public.is_admin());
-- Storage bucket: create a private bucket named artwork in Storage UI. Restrict object access to authenticated owners.

-- Private artwork bucket and owner-scoped object policies.
insert into storage.buckets(id,name,public) values ('artwork','artwork',false)
on conflict (id) do nothing;
drop policy if exists "artwork owner upload" on storage.objects;
create policy "artwork owner upload" on storage.objects for insert to authenticated
with check (bucket_id='artwork' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "artwork owner read" on storage.objects;
create policy "artwork owner read" on storage.objects for select to authenticated
using (bucket_id='artwork' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin()));
drop policy if exists "artwork owner delete" on storage.objects;
create policy "artwork owner delete" on storage.objects for delete to authenticated
using (bucket_id='artwork' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin()));

-- Customer proof review is performed through this security-definer function.
create or replace function public.customer_review_proof(
 p_proof_id uuid,
 p_status text,
 p_customer_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
 v_order_id uuid;
begin
 if auth.uid() is null then
  raise exception 'Authentication required';
 end if;
 if p_status not in ('approved', 'changes_requested') then
  raise exception 'Invalid proof status';
 end if;
 select p.order_id
 into v_order_id
 from public.proofs p
 join public.orders o on o.id = p.order_id
 where p.id = p_proof_id
  and p.status = 'pending'
  and o.customer_id = auth.uid()
 for update of p;
 if v_order_id is null then
  raise exception 'Proof not found or not available for review';
 end if;
 update public.proofs
 set status = p_status,
  customer_note = p_customer_note,
  approved_by = auth.uid(),
  approved_at = case when p_status = 'approved' then now() else null end
 where id = p_proof_id;
end;
$$;
revoke all on function public.customer_review_proof(uuid, text, text) from public;
grant execute on function public.customer_review_proof(uuid, text, text) to authenticated;

-- Record order status changes for the customer activity timeline.
create or replace function public.log_order_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
 if old.status is distinct from new.status then
  insert into public.order_events(order_id, actor_id, event_type, details)
  values (
   new.id,
   auth.uid(),
   'status_changed',
   jsonb_build_object('old_status', old.status, 'new_status', new.status)
  );
 end if;
 return new;
end;
$$;
drop trigger if exists order_status_history_trigger on public.orders;
create trigger order_status_history_trigger
after update of status on public.orders
for each row execute function public.log_order_status_change();

-- Server-side order creation uses the Supabase service role.
grant select, insert, update on table public.orders to service_role;

-- Product catalogue: one configurable product per product family/range.
create table if not exists public.products_catalogue (
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 name text not null,
 category text not null check (category in ('Labels & Stickers','Race & Event Numbers','MTB Boards','Stamps','Trophies','Laser-cut Work')),
 description text not null default '',
 from numeric(12,2) not null check (from >= 0),
 unit text not null default 'piece',
 accent text not null default 'lime',
 specs text[] not null default '{}',
 config jsonb not null default '{"materials":["standard","premium"],"min_width":1,"min_height":1,"max_width":100,"max_height":100,"bleed_mm":3,"dpi":300}'::jsonb,
 is_published boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.products_catalogue enable row level security;
drop policy if exists "published products are public" on public.products_catalogue;
create policy "published products are public" on public.products_catalogue for select using (is_published = true);
drop policy if exists "admins manage product catalogue" on public.products_catalogue;
create policy "admins manage product catalogue" on public.products_catalogue for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.products_catalogue to anon, authenticated;
grant insert, update, delete on public.products_catalogue to authenticated;
insert into public.products_catalogue(slug,name,category,description,"from",unit,accent,specs,is_published)
values
('labels-stickers','Labels & Stickers','Labels & Stickers','Precision-cut labels, product stickers and durable decals for brands that stand out.',0.18,'piece','lime',array['Matte / gloss / transparent','Kiss-cut or die-cut','Custom dimensions'],true),
('race-numbers','Race & Event Numbers','Race & Event Numbers','Race bibs and event numbers with optional variable-data personalisation.',0.35,'piece','orange',array['Water-resistant stock','Sequential numbering','CSV participant merge'],true),
('mtb-boards','MTB Boards','MTB Boards','Lightweight custom number plates built for the trail and race day.',2.40,'board','blue',array['Flexible sizing','Drill-hole options','Weather-ready finish'],true),
('stamps','Stamps','Stamps','Custom business and address stamps with crisp, repeatable impressions.',6.50,'stamp','pink',array['Multiple stamp sizes','Self-inking options','Custom text and logo'],true),
('trophies','Trophies','Trophies','Personalised awards and trophies for events, teams and milestones.',12.00,'piece','gold',array['Acrylic / wood / metal','Engraved names','Multiple shapes'],true),
('laser-cut-work','Laser-cut Work','Laser-cut Work','Custom laser-cut acrylic and wood parts, signage and creative objects.',8.00,'job','violet',array['Acrylic / plywood','Custom dimensions','Vector artwork support'],true)
on conflict (slug) do nothing;

-- Digital Heroes hardening: allow administrators to upload proofs into a
-- customer's private folder while preserving owner-only customer uploads.
drop policy if exists "artwork owner upload" on storage.objects;
create policy "artwork owner or admin upload" on storage.objects for insert to authenticated
with check (bucket_id = 'artwork' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Immutable proof decision history. The current proof row stores its current
-- state; this append-only table preserves who acted, what they decided and when.
create table if not exists public.proof_approval_logs (
 id uuid primary key default gen_random_uuid(),
 proof_id uuid not null references public.proofs(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,
 actor_id uuid references public.profiles(id),
 action text not null check (action in ('uploaded','approved','changes_requested')),
 note text,
 created_at timestamptz not null default now()
);
alter table public.proof_approval_logs enable row level security;
drop policy if exists "proof log customer or admin read" on public.proof_approval_logs;
create policy "proof log customer or admin read" on public.proof_approval_logs for select to authenticated
using (public.is_admin() or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid()));
drop policy if exists "proof log admin insert" on public.proof_approval_logs;
create policy "proof log admin insert" on public.proof_approval_logs for insert to authenticated
with check (public.is_admin());
grant select on public.proof_approval_logs to authenticated;
grant insert on public.proof_approval_logs to authenticated;

create or replace function public.log_proof_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
 if tg_op = 'INSERT' then
  insert into public.proof_approval_logs(proof_id, order_id, actor_id, action, note)
  values (new.id, new.order_id, auth.uid(), 'uploaded', new.customer_note);
 elsif old.status is distinct from new.status then
  insert into public.proof_approval_logs(proof_id, order_id, actor_id, action, note)
  values (new.id, new.order_id, auth.uid(), new.status, new.customer_note);
 end if;
 return new;
end;
$$;
drop trigger if exists proof_activity_log_trigger on public.proofs;
create trigger proof_activity_log_trigger after insert or update of status on public.proofs
for each row execute function public.log_proof_activity();

-- Ensure only the latest pending proof can be approved or sent back for changes.
create or replace function public.customer_review_proof(
 p_proof_id uuid,
 p_status text,
 p_customer_note text default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
 v_order_id uuid;
 v_latest_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_status not in ('approved', 'changes_requested') then raise exception 'Invalid proof status'; end if;
 select p.order_id into v_order_id
 from public.proofs p join public.orders o on o.id = p.order_id
 where p.id = p_proof_id and p.status = 'pending' and o.customer_id = auth.uid()
 for update of p;
 if v_order_id is null then raise exception 'Proof not found or not available for review'; end if;
 select id into v_latest_id from public.proofs where order_id = v_order_id order by version desc limit 1;
 if v_latest_id is distinct from p_proof_id then raise exception 'Only the latest proof version can be reviewed'; end if;
 update public.proofs set status = p_status, customer_note = left(coalesce(p_customer_note, ''), 2000),
  approved_by = auth.uid(), approved_at = case when p_status = 'approved' then now() else null end
 where id = p_proof_id;
end;
$$;
revoke all on function public.customer_review_proof(uuid, text, text) from public;
grant execute on function public.customer_review_proof(uuid, text, text) to authenticated;

-- Operational reporting view for administrators (RLS remains enforced on base tables).
create or replace view public.admin_order_summary as
select status, product_slug, count(*)::bigint as order_count,
 coalesce(sum(total), 0)::numeric(12,2) as gross_revenue,
 coalesce(sum(quantity), 0)::bigint as units_ordered
from public.orders group by status, product_slug;
