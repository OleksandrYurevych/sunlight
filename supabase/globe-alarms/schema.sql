-- Additive schema. No scheduler is enabled by this migration.
create schema if not exists sun_globe_alarm_private;
revoke all on schema sun_globe_alarm_private from public, anon, authenticated;
create table public.sl_globe_alarms (
 id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check (length(trim(title)) between 1 and 240),
 due_at timestamptz not null,
 time_zone text not null check (length(time_zone) between 1 and 100 and time_zone ~ '^[A-Za-z0-9_+:/-]+$'),
 locale text not null check (locale ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
 deliver_push boolean not null default false,
 status text not null default 'scheduled' check (status in ('scheduled','cancelled','dispatching','due','notified','failed')),
 created_at timestamptz not null default now(), dispatched_at timestamptz
);
alter table public.sl_globe_alarms enable row level security;
revoke all on public.sl_globe_alarms from public,anon,authenticated;
grant select on public.sl_globe_alarms to authenticated;
grant insert(id,user_id,title,due_at,time_zone,locale,deliver_push) on public.sl_globe_alarms to authenticated;
grant update(status) on public.sl_globe_alarms to authenticated;
grant all on public.sl_globe_alarms to service_role;
create policy sun_alarm_own_select on public.sl_globe_alarms for select to authenticated
 using ((select auth.uid())=user_id);
create policy sun_alarm_own_insert on public.sl_globe_alarms for insert to authenticated
 with check ((select auth.uid())=user_id and coalesce((select auth.jwt())->>'is_anonymous','false')='false' and status='scheduled' and due_at >= now()+interval '15 seconds' and due_at <= now()+interval '366 days' and exists(select 1 from pg_catalog.pg_timezone_names z where z.name=time_zone));
create policy sun_alarm_own_cancel on public.sl_globe_alarms for update to authenticated
 using ((select auth.uid())=user_id and status='scheduled' and due_at>now())
 with check ((select auth.uid())=user_id and status='cancelled');
create index sun_alarm_owner_due on public.sl_globe_alarms(user_id,due_at desc);
create index sun_alarm_dispatch_due on public.sl_globe_alarms(due_at) where status='scheduled';
create index sun_alarm_dispatching on public.sl_globe_alarms(dispatched_at) where status='dispatching';
create unique index sun_alarm_no_duplicate_active on public.sl_globe_alarms(user_id,due_at,title) where status='scheduled';
create table public.sl_globe_push_devices (
 endpoint text primary key check (length(endpoint)<=2048 and endpoint ~ '^https://(fcm[.]googleapis[.]com/fcm/send/|updates[.]push[.]services[.]mozilla[.]com/wpush/v[12]/|web[.]push[.]apple[.]com/)[A-Za-z0-9_~!$&()*+,;=:@.%/?-]+$'),
 user_id uuid not null references auth.users(id) on delete cascade,
 p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
 auth_key text not null check (auth_key ~ '^[A-Za-z0-9_-]{22}$'),
 created_at timestamptz default now() not null
);
alter table public.sl_globe_push_devices enable row level security;
revoke all on public.sl_globe_push_devices from public,anon,authenticated;
grant select(endpoint,user_id,created_at) on public.sl_globe_push_devices to authenticated;
grant insert(endpoint,user_id,p256dh,auth_key),delete on public.sl_globe_push_devices to authenticated;
grant all on public.sl_globe_push_devices to service_role;
create policy sun_device_own_select on public.sl_globe_push_devices for select to authenticated using ((select auth.uid())=user_id);
create policy sun_device_own_insert on public.sl_globe_push_devices for insert to authenticated with check ((select auth.uid())=user_id and coalesce((select auth.jwt())->>'is_anonymous','false')='false');
create policy sun_device_own_delete on public.sl_globe_push_devices for delete to authenticated using ((select auth.uid())=user_id);
create index sun_device_owner on public.sl_globe_push_devices(user_id);
-- DB-enforced quotas, locked per account and checked under RLS. No SECURITY DEFINER.
create function sun_globe_alarm_private.limit_alarms() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,17031));
 if (select count(*) from public.sl_globe_alarms where user_id=new.user_id and created_at>now()-interval '24 hours')>=100
 or (select count(*) from public.sl_globe_alarms where user_id=new.user_id and status='scheduled' and due_at>now())>=50 then raise exception 'Reminder limit reached' using errcode='P0001'; end if;
 return new;
end$$;
create trigger sun_alarm_limit before insert on public.sl_globe_alarms for each row execute function sun_globe_alarm_private.limit_alarms();
create function sun_globe_alarm_private.limit_devices() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,17032));
 if (select count(*) from public.sl_globe_push_devices where user_id=new.user_id)>=5 then raise exception 'Device limit reached' using errcode='P0001'; end if;
 return new;
end$$;
create trigger sun_device_limit before insert on public.sl_globe_push_devices for each row execute function sun_globe_alarm_private.limit_devices();
create table sun_globe_alarm_private.vapid (
 singleton boolean primary key default true check(singleton),
 public_key text not null check(public_key ~ '^[A-Za-z0-9_-]{87}$'),
 secret_id uuid not null
);
create table sun_globe_alarm_private.tickets (
 token_hash bytea primary key, expires_at timestamptz not null
);
create index sun_globe_alarm_ticket_expiry on sun_globe_alarm_private.tickets(expires_at);
alter table sun_globe_alarm_private.vapid enable row level security;
alter table sun_globe_alarm_private.tickets enable row level security;
revoke all on all tables in schema sun_globe_alarm_private from public,anon,authenticated,service_role;
-- Private implementations execute as migration owner; only the service role can call the narrow public wrappers.
create function sun_globe_alarm_private.get_vapid() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('publicKey',v.public_key,'privateKey',s.decrypted_secret)
 from sun_globe_alarm_private.vapid v join vault.decrypted_secrets s on s.id=v.secret_id where v.singleton
$$;
create function sun_globe_alarm_private.init_vapid(pub text,priv text) returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(1703021);
 if not exists(select 1 from sun_globe_alarm_private.vapid) then
  if pub !~ '^[A-Za-z0-9_-]{87}$' or priv !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'Invalid key format'; end if;
  sid:=vault.create_secret(priv,'sun_globe_webpush_v1','Globe VAPID private key');
  insert into sun_globe_alarm_private.vapid(public_key,secret_id) values(pub,sid);
 end if;
 return sun_globe_alarm_private.get_vapid();
end$$;
create function sun_globe_alarm_private.take_ticket(ticket text) returns boolean language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if ticket is null or ticket !~ '^[0-9a-f]{64}$' then return false; end if;
 delete from sun_globe_alarm_private.tickets where token_hash=extensions.digest(ticket,'sha256') and expires_at>now();
 get diagnostics n=row_count; return n=1;
end$$;
create function public.sl_globe_alarm_vapid_get() returns jsonb language sql security invoker set search_path='' as $$select sun_globe_alarm_private.get_vapid()$$;
create function public.sl_globe_alarm_vapid_init(pub text,priv text) returns jsonb language sql security invoker set search_path='' as $$select sun_globe_alarm_private.init_vapid(pub,priv)$$;
create function public.sl_globe_alarm_take_ticket(ticket text) returns boolean language sql security invoker set search_path='' as $$select sun_globe_alarm_private.take_ticket(ticket)$$;
revoke all on function sun_globe_alarm_private.get_vapid(),sun_globe_alarm_private.init_vapid(text,text),sun_globe_alarm_private.take_ticket(text),sun_globe_alarm_private.limit_alarms(),sun_globe_alarm_private.limit_devices() from public,anon,authenticated;
grant usage on schema sun_globe_alarm_private to service_role;
grant execute on function sun_globe_alarm_private.get_vapid(),sun_globe_alarm_private.init_vapid(text,text),sun_globe_alarm_private.take_ticket(text) to service_role;
revoke all on function public.sl_globe_alarm_vapid_get(),public.sl_globe_alarm_vapid_init(text,text),public.sl_globe_alarm_take_ticket(text) from public,anon,authenticated;
grant execute on function public.sl_globe_alarm_vapid_get(),public.sl_globe_alarm_vapid_init(text,text),public.sl_globe_alarm_take_ticket(text) to service_role;
-- Claim due reminders exactly once. No retry on unknown delivery outcome: prevents duplicate alarms.
create function public.sl_globe_alarm_claim() returns table(id uuid,user_id uuid,locale text) language sql security invoker set search_path='' as $$
 with picked as (select a.id from public.sl_globe_alarms a where a.status='scheduled' and a.deliver_push
  and a.due_at between now()-interval '5 minutes' and now()
  and exists(select 1 from public.sl_globe_push_devices d where d.user_id=a.user_id)
  order by a.due_at for update skip locked limit 15)
 update public.sl_globe_alarms a set status='dispatching',dispatched_at=now() from picked p where a.id=p.id
 returning a.id,a.user_id,a.locale
$$;
revoke all on function public.sl_globe_alarm_claim() from public,anon,authenticated;
grant execute on function public.sl_globe_alarm_claim() to service_role;
-- Not enabled by migration. Job checks indexed due time once/minute and invokes edge only if needed.
-- Ticket is random, single-use, expiring: no persistent signing or service-role credential in readable pg_net queue.
create function sun_globe_alarm_private.tick() returns void language plpgsql security definer set search_path='' as $$
declare t text;
begin
 delete from sun_globe_alarm_private.tickets where expires_at<=now();
 update public.sl_globe_alarms a set status='failed' where a.id in(select id from public.sl_globe_alarms where status='dispatching' and dispatched_at<now()-interval '5 minutes' limit 100);
 update public.sl_globe_alarms a set status='due' where a.id in (select x.id from public.sl_globe_alarms x where x.status='scheduled' and x.due_at<=now() and
 (not x.deliver_push or x.due_at<now()-interval '5 minutes' or not exists(select 1 from public.sl_globe_push_devices d where d.user_id=x.user_id)) order by x.due_at limit 100);
 if exists(select 1 from public.sl_globe_alarms x where x.status='scheduled' and x.deliver_push and x.due_at between now()-interval '5 minutes' and now() and exists(select 1 from public.sl_globe_push_devices d where d.user_id=x.user_id)) then
  t:=encode(extensions.gen_random_bytes(32),'hex');
  insert into sun_globe_alarm_private.tickets(token_hash,expires_at) values(extensions.digest(t,'sha256'),now()+interval '90 seconds');
  perform net.http_post(url:='https://dodueoapkduhgwtuanrq.supabase.co/functions/v1/sl-globe-alarm-dispatch',
    headers:=jsonb_build_object('Content-Type','application/json'),body:=jsonb_build_object('action','dispatch','ticket',t),timeout_milliseconds:=50000);
 end if;
end$$;
revoke all on function sun_globe_alarm_private.tick() from public,anon,authenticated,service_role;