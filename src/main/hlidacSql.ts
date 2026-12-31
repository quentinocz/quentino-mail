/**
 * Tabulky, spoušť a plánovač hlídače v Supabase.
 *
 * Bez závislostí, ať se dá skript spustit ve zkoušce proti skutečné databázi.
 *
 * Bezpečnost: tabulky mají zapnuté RLS bez jediného pravidla a rolím `anon`
 * a `authenticated` se odebírají práva. Anon klíč je veřejný (je ve widgetu na
 * e-shopu), takže se k nim s ním nesmí dostat nikdo. Totéž funkce: Supabase
 * jinak každou funkci ve schématu `public` nabízí přes API.
 */
export function hlidacSql(url: string, klicCron: string): string {
  const q = (s: string) => s.replace(/'/g, "''");
  return `-- Hlídač pošty a chatu pro Quentino App.
-- Opakované spuštění nic nerozbije a žádná data chatu nemaže ani nemění.

create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.hlidac_nastaveni (
  id text primary key,
  hodnota jsonb not null default '{}'::jsonb
);
create table if not exists public.hlidac_ucty (
  email text primary key,
  sifra text not null,
  uid_validity bigint,
  posledni_uid bigint not null default 0,
  kontrola timestamptz,
  chyba text not null default '',
  chyb int not null default 0,
  prihlaseni_odmitnuto boolean not null default false,
  bezi_do timestamptz
);
create table if not exists public.hlidac_zarizeni (
  token text primary key,
  prostredi text not null default 'ostre',
  nazev text not null default '',
  videno timestamptz not null default now()
);
create table if not exists public.hlidac_odeslano (
  klic text primary key,
  kdy timestamptz not null default now(),
  hotovo boolean not null default false
);

alter table public.hlidac_nastaveni enable row level security;
alter table public.hlidac_ucty enable row level security;
alter table public.hlidac_zarizeni enable row level security;
alter table public.hlidac_odeslano enable row level security;
revoke all on public.hlidac_nastaveni, public.hlidac_ucty, public.hlidac_zarizeni, public.hlidac_odeslano
  from anon, authenticated;
grant all on public.hlidac_nastaveni, public.hlidac_ucty, public.hlidac_zarizeni, public.hlidac_odeslano
  to service_role;

insert into public.hlidac_nastaveni (id, hodnota)
values ('cron', jsonb_build_object('url', '${q(url)}', 'klic', '${q(klicCron)}'))
on conflict (id) do update set hodnota = excluded.hodnota;

create or replace function public.hlidac_zavolej(telo jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare c jsonb;
begin
  select hodnota into c from public.hlidac_nastaveni where id = 'cron';
  if c is null then return; end if;
  perform net.http_post(
    url := c->>'url',
    body := telo,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hlidac', c->>'klic'),
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function public.hlidac_zavolej(jsonb) from public, anon, authenticated;

-- Schránku kontroluje vždycky jen jeden běh; zámek sám vyprší
create or replace function public.hlidac_zamkni(ktery text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.hlidac_ucty set bezi_do = now() + interval '90 seconds'
   where email = ktery and (bezi_do is null or bezi_do < now());
  return found;
end;
$$;

-- Každá událost se ohlásí jednou. Nedokončenou (funkce spadla uprostřed)
-- smí po třech minutách převzít další běh.
create or replace function public.hlidac_zaber(ktery text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  insert into public.hlidac_odeslano as o (klic) values (ktery)
  on conflict (klic) do update set kdy = now()
    where not o.hotovo and o.kdy < now() - interval '3 minutes';
  if found then return 'moje'; end if;
  return case when (select hotovo from public.hlidac_odeslano where klic = ktery) then 'hotovo' else 'ceka' end;
end;
$$;
revoke all on function public.hlidac_zamkni(text), public.hlidac_zaber(text) from public, anon, authenticated;
grant execute on function public.hlidac_zamkni(text), public.hlidac_zaber(text) to service_role;

create or replace function public.hlidac_chat()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.sender is distinct from 'customer' then return new; end if;
  perform public.hlidac_zavolej(jsonb_build_object(
    'akce', 'chat', 'id', new.id, 'konverzace', new.conversation_id, 'text', left(new.content, 200)));
  return new;
exception when others then
  -- Zpráva zákazníka se musí uložit, i kdyby upozornění nešlo poslat
  return new;
end;
$$;
revoke all on function public.hlidac_chat() from public, anon, authenticated;

-- Nahradí dřívější upozornění na chat, které šlo rovnou na ntfy
do $$ begin
  if to_regclass('public.messages') is not null then
    drop trigger if exists chat_message_notify on public.messages;
    create trigger chat_message_notify after insert on public.messages
      for each row execute function public.hlidac_chat();
  end if;
end $$;

-- Kontrola každou minutu a denní úklid záznamů plánovače
select cron.schedule('hlidac', '* * * * *', $$select public.hlidac_zavolej('{"akce":"kontrola"}'::jsonb)$$);
select cron.schedule('hlidac-uklid', '17 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);
`;
}

/** Vypnutí: zastaví plánovač a vrátí databázi do stavu bez hlídače. */
export const HLIDAC_SQL_PRYC = `select cron.unschedule(jobname) from cron.job where jobname in ('hlidac', 'hlidac-uklid');
do $$ begin
  if to_regclass('public.messages') is not null then
    drop trigger if exists chat_message_notify on public.messages;
  end if;
end $$;
drop function if exists public.hlidac_chat();
drop function if exists public.hlidac_zavolej(jsonb);
drop function if exists public.hlidac_zamkni(text);
drop function if exists public.hlidac_zaber(text);
drop table if exists public.hlidac_nastaveni, public.hlidac_ucty, public.hlidac_zarizeni, public.hlidac_odeslano;
`;
