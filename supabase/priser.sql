-- Prices: the supermarkets' products and their prices, linked to recipe ingredients.
-- Safe to re-run. vare and vare_pris need nothing else. The link to the recipe tables
-- (vare.kategori_id -> indkoebskategori, ingrediens_vare, ingrediens_pris) is made only once
-- those tables exist: run this file again after supabase/opskrifter.sql.
-- Same Supabase project as MyMoney: access through public.is_household_member().
--
-- vare            one product of one chain (as the chain sells it)
-- vare_pris       its price over time: one row each time the price (or offer) changes
-- ingrediens_vare which product(s) an ingredient is bought as, and how much of the
--                 ingredient's basisenhed (g/ml/stk) one package holds
-- ingrediens_pris view: current kr per basisenhed per ingredient (preferred product,
--                 else the cheapest), so a summed amount on the shopping list is priced directly

create table if not exists public.vare (
  id            bigint generated always as identity primary key,
  kaede         text not null,                 -- 'rema', later 'netto', 'foetex', ...
  kaede_vare_id text not null,                 -- the chain's own product id
  ean           text,
  navn          text not null,
  maerke        text,
  kaede_kategori text,                         -- the chain's own category text
  kategori_id   text,                          -- -> indkoebskategori(id), added below
  maengde       numeric,                       -- package size, e.g. 500
  enhed         text check (enhed in ('g', 'ml', 'stk')), -- of maengde, normalised
  url           text,
  billede_url   text,
  aktiv         boolean not null default true, -- false when no longer in the chain's range
  sidst_set     timestamptz not null default now(),
  unique (kaede, kaede_vare_id)
);

create table if not exists public.vare_pris (
  id          bigint generated always as identity primary key,
  vare_id     bigint not null references public.vare(id) on delete cascade,
  hentet      timestamptz not null default now(),
  normalpris  numeric(10,2) not null,          -- kr per package
  tilbudspris numeric(10,2),                   -- kr per package while on offer
  tilbud_fra  date,
  tilbud_til  date
);
create index if not exists vare_pris_vare_hentet on public.vare_pris (vare_id, hentet desc);

-- Latest saved price row per product, as fetched (the fetch job compares against it).
create or replace view public.vare_seneste_pris as
select distinct on (p.vare_id)
  p.vare_id, v.kaede, v.kaede_vare_id,
  p.normalpris, p.tilbudspris, p.tilbud_fra, p.tilbud_til, p.hentet
from public.vare_pris p
join public.vare v on v.id = p.vare_id
order by p.vare_id, p.hentet desc;

-- Current price per product, with the offer only while it is valid.
create or replace view public.vare_aktuel_pris as
select
  s.vare_id,
  s.normalpris,
  case when s.tilbudspris is not null
        and (s.tilbud_fra is null or s.tilbud_fra <= current_date)
        and (s.tilbud_til is null or s.tilbud_til >= current_date)
       then s.tilbudspris end as tilbudspris,
  s.tilbud_til,
  s.hentet
from public.vare_seneste_pris s;

alter view public.vare_seneste_pris set (security_invoker = true);
alter view public.vare_aktuel_pris set (security_invoker = true);

alter table public.vare enable row level security;
alter table public.vare_pris enable row level security;

do $$
declare t text;
begin
  foreach t in array array['vare', 'vare_pris'] loop
    execute format('drop policy if exists %I on public.%I', t || '_household', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (public.is_household_member()) with check (public.is_household_member())',
      t || '_household', t);
  end loop;
end $$;

-- The link to the recipe tables, once they exist.
do $$
begin
  if to_regclass('public.indkoebskategori') is not null
     and not exists (select 1 from pg_constraint where conname = 'vare_kategori_id_fkey') then
    alter table public.vare add constraint vare_kategori_id_fkey
      foreign key (kategori_id) references public.indkoebskategori(id);
  end if;

  if to_regclass('public.ingrediens') is not null then
    execute $sql$
create table if not exists public.ingrediens_vare (
  ingrediens_id text not null references public.ingrediens(id) on delete cascade,
  vare_id       bigint not null references public.vare(id) on delete cascade,
  -- how much of the ingredient's basisenhed one package holds; null = take vare.maengde
  -- (when vare.enhed equals the basisenhed), e.g. a 3-pack of peberfrugter = 3 stk
  basis_pr_pakke numeric,
  foretrukken   boolean not null default false,
  primary key (ingrediens_id, vare_id)
);
    $sql$;
    execute $sql$
-- kr per basisenhed per ingredient: the preferred product, else the cheapest.
create or replace view public.ingrediens_pris as
select distinct on (iv.ingrediens_id)
  iv.ingrediens_id,
  v.id as vare_id,
  v.kaede,
  v.navn as vare_navn,
  coalesce(iv.basis_pr_pakke, v.maengde) as basis_pr_pakke,
  a.normalpris,
  a.tilbudspris,
  coalesce(a.tilbudspris, a.normalpris) / nullif(coalesce(iv.basis_pr_pakke, v.maengde), 0) as kr_pr_basis,
  a.normalpris / nullif(coalesce(iv.basis_pr_pakke, v.maengde), 0) as normal_kr_pr_basis
from public.ingrediens_vare iv
join public.vare v on v.id = iv.vare_id and v.aktiv
join public.vare_aktuel_pris a on a.vare_id = v.id
order by iv.ingrediens_id, iv.foretrukken desc,
  coalesce(a.tilbudspris, a.normalpris) / nullif(coalesce(iv.basis_pr_pakke, v.maengde), 0) asc nulls last
    $sql$;
    alter view public.ingrediens_pris set (security_invoker = true);
    alter table public.ingrediens_vare enable row level security;
    drop policy if exists ingrediens_vare_household on public.ingrediens_vare;
    create policy ingrediens_vare_household on public.ingrediens_vare for all to authenticated
      using (public.is_household_member()) with check (public.is_household_member());
  end if;
end $$;
