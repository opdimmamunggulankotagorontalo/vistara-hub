-- Targeted PWA Web Push notifications for Komisi 4 admins when a new aspirasi arrives.

alter table public.tara_push_subscriptions
  add column if not exists admin_account_id text references public.admin_accounts(id) on delete set null;

alter table public.tara_push_subscriptions
  add column if not exists admin_role text;

create index if not exists tara_push_subscriptions_role_active_idx
  on public.tara_push_subscriptions (admin_role, is_active);

alter table public.tara_push_outbox
  add column if not exists target_role text;

drop function if exists public.tara_claim_push_jobs(integer);

create function public.tara_claim_push_jobs(p_limit integer default 20)
returns table (
  id uuid,
  dedupe_key text,
  title text,
  body text,
  target_path text,
  tag text,
  target_role text,
  attempts integer,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.tara_push_outbox
     set status = 'pending',
         updated_at = now()
   where status = 'processing'
     and updated_at < now() - interval '10 minutes';

  return query
  with picked as (
    select o.id
      from public.tara_push_outbox o
     where o.status = 'pending'
       and o.available_at <= now()
     order by o.created_at asc
     for update skip locked
     limit greatest(1, least(coalesce(p_limit, 20), 100))
  )
  update public.tara_push_outbox o
     set status = 'processing',
         attempts = o.attempts + 1,
         updated_at = now()
    from picked
   where o.id = picked.id
  returning o.id, o.dedupe_key, o.title, o.body, o.target_path, o.tag, o.target_role, o.attempts, o.created_at;
end;
$$;

revoke all on function public.tara_claim_push_jobs(integer) from public, anon, authenticated;
grant execute on function public.tara_claim_push_jobs(integer) to service_role;

create or replace function public.tara_enqueue_aspirasi_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_url text;
  v_key text;
  v_secret text;
begin
  insert into public.tara_push_outbox (dedupe_key, title, body, target_path, tag, target_role)
  values (
    'aspirasi:' || new.id,
    'Aspirasi Baru Masuk (' || left(coalesce(nullif(new.jenis, ''), 'Aspirasi'), 24) || ')',
    left(
      '[' || coalesce(nullif(new.kategori, ''), 'Umum') || '] ' ||
      coalesce(new.judul, '') ||
      case when coalesce(new.kode_lacak, '') <> '' then ' · ' || new.kode_lacak else '' end,
      220
    ),
    '/admin?module=aspirasi',
    'tara-aspirasi-' || left(new.id, 40),
    'komisi4'
  )
  on conflict (dedupe_key) do nothing;

  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'tara_supabase_project_url';
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'tara_supabase_publishable_key';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'tara_push_internal_secret';

    if v_url is not null and v_key is not null and v_secret is not null then
      perform net.http_post(
        url := v_url || '/functions/v1/tara-push',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', v_key,
          'Authorization', 'Bearer ' || v_key,
          'x-tara-internal-secret', v_secret
        ),
        body := '{"action":"dispatch"}'::jsonb,
        timeout_milliseconds := 5000
      );
    end if;
  exception
    when others then null;
  end;

  return new;
end;
$$;

drop trigger if exists tara_aspirasi_push_after_insert on public.aspirasi;
create trigger tara_aspirasi_push_after_insert
after insert on public.aspirasi
for each row execute function public.tara_enqueue_aspirasi_push();

revoke all on function public.tara_enqueue_aspirasi_push() from public, anon, authenticated;

create or replace function public.tara_sync_admin_push_role()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not new.is_active then
    update public.tara_push_subscriptions
       set admin_account_id = null,
           admin_role = null,
           updated_at = now()
     where admin_account_id = new.id;
  elsif new.role is distinct from old.role then
    update public.tara_push_subscriptions
       set admin_role = new.role,
           updated_at = now()
     where admin_account_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists tara_admin_accounts_sync_push on public.admin_accounts;
create trigger tara_admin_accounts_sync_push
after update on public.admin_accounts
for each row execute function public.tara_sync_admin_push_role();

revoke all on function public.tara_sync_admin_push_role() from public, anon, authenticated;
