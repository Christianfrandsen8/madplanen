-- Madplanen: recipes, ingredients, units, supermarket aisles and the week plan.
-- Facts only: the shopping list is calculated (view indkoebsliste), never stored.
-- Every amount in opskrift_ingrediens is for the recipe's own `portioner`, so a dish for
-- `personer` needs maengde / portioner * personer, converted to the ingrediens' basisenhed
-- (g, ml or stk) before amounts from several recipes are added up.
--
-- Shared with the prices thread: indkoebskategori (owned here), ingrediens and enhed.
-- Prices hang on ingrediens.id (tables vare, vare_pris, ingrediens_vare, in their own script).
--
-- Run in the MyMoney Supabase project after its supabase/schema.sql
-- (needs public.is_household_member()). Safe to run again.

-- Supermarket aisles, in walking order.
create table if not exists public.indkoebskategori (
  id         text primary key check (id ~ '^[a-z0-9-]+$'),
  navn       text not null,
  sortering  int  not null
);

insert into public.indkoebskategori (id, navn, sortering) values
  ('frugt-groent',  'Frugt og grønt',          1),
  ('broed',         'Brød og bageri',          2),
  ('koed-fisk',     'Kød og fisk',             3),
  ('paalaeg',       'Pålæg',                   4),
  ('mejeri',        'Mejeri og æg',            5),
  ('koel',          'Køl (øvrigt)',            6),
  ('frost',         'Frost',                   7),
  ('kolonial',      'Kolonial (pasta, ris, dåser)', 8),
  ('krydderier',    'Krydderier og bagning',   9),
  ('olie-saucer',   'Olie, eddike og saucer', 10),
  ('drikkevarer',   'Drikkevarer',            11),
  ('snacks',        'Snacks og slik',         12),
  ('husholdning',   'Husholdning',            13),
  ('ikke-placeret', 'Ikke placeret',          99)
on conflict (id) do nothing;

-- Units. faktor converts to g (vaegt), ml (volumen) or stk (antal).
create table if not exists public.enhed (
  kode    text primary key,
  navn    text not null,
  type    text not null check (type in ('vaegt', 'volumen', 'antal')),
  faktor  numeric not null check (faktor > 0)
);

insert into public.enhed (kode, navn, type, faktor) values
  ('g',     'gram',        'vaegt',   1),
  ('kg',    'kilo',        'vaegt',   1000),
  ('ml',    'milliliter',  'volumen', 1),
  ('cl',    'centiliter',  'volumen', 10),
  ('dl',    'deciliter',   'volumen', 100),
  ('l',     'liter',       'volumen', 1000),
  ('spsk',  'spiseske',    'volumen', 15),
  ('tsk',   'teske',       'volumen', 5),
  ('knsp',  'knivspids',   'volumen', 0.5),
  ('stk',   'stk',         'antal',   1),
  ('fed',   'fed',         'antal',   1),
  ('bundt', 'bundt',       'antal',   1),
  ('daase', 'dåse',        'antal',   1),
  ('pakke', 'pakke',       'antal',   1),
  ('skive', 'skive',       'antal',   1),
  ('staengel',  'stængel',  'antal',   1),
  ('haandfuld', 'håndfuld', 'antal',   1),
  ('ark',       'ark',      'antal',   1),
  ('draabe',    'dråbe',    'volumen', 0.05)
on conflict (kode) do nothing;

-- One row per thing you buy or cook with; the id is a slug ('agurk', 'hakket-oksekoed').
create table if not exists public.ingrediens (
  id          text primary key check (id ~ '^[a-z0-9-]+$'),
  navn        text not null,
  flertal     text,
  kategori_id text not null default 'ikke-placeret' references public.indkoebskategori (id),
  basisenhed  text not null default 'g' check (basisenhed in ('g', 'ml', 'stk')),
  g_pr_stk    numeric check (g_pr_stk > 0),
  g_pr_ml     numeric check (g_pr_ml > 0),
  synonymer   text[] not null default '{}',
  basisvare   boolean not null default false,  -- salt, peber, olie: off the list unless chosen
  oprettet    timestamptz not null default now()
);

create table if not exists public.opskrift (
  id              uuid primary key default gen_random_uuid(),
  titel           text not null check (length(trim(titel)) > 0),
  kilde           text not null default 'egen',  -- 'valdemarsro', 'egen' or another site's host
  kilde_url       text unique,
  portioner       numeric not null default 4 check (portioner > 0),
  tid_min         int check (tid_min > 0),
  maaltid         text not null default 'aftensmad',
  kategorier      text[] not null default '{}',  -- the site's own categories
  tags            text[] not null default '{}',
  billede_url     text,                          -- a link only, the image is not copied
  fremgangsmaade  text,                          -- own recipes only; others link to kilde_url
  hentet          timestamptz,
  oprettet        timestamptz not null default now()
);

create table if not exists public.opskrift_ingrediens (
  id             uuid primary key default gen_random_uuid(),
  opskrift_id    uuid not null references public.opskrift (id) on delete cascade,
  ingrediens_id  text references public.ingrediens (id),  -- null until matched
  maengde        numeric check (maengde >= 0),             -- for opskrift.portioner; null = "efter smag"
  enhed          text references public.enhed (kode),
  tekst          text not null,                            -- the line as written
  note           text,                                     -- e.g. 'i tern'
  gruppe         text,                                     -- e.g. 'Til dressingen'
  valgfri        boolean not null default false,
  sortering      int not null default 0
);
create index if not exists opskrift_ingrediens_opskrift on public.opskrift_ingrediens (opskrift_id);

-- The week plan: one row per dish on a day.
create table if not exists public.madplan (
  id                 uuid primary key default gen_random_uuid(),
  dato               date not null,
  opskrift_id        uuid not null references public.opskrift (id),
  personer           numeric not null default 2 check (personer > 0),
  til_indkoebsliste  boolean not null default true,
  oprettet           timestamptz not null default now()
);
create index if not exists madplan_dato on public.madplan (dato);

-- An ingredient of one planned dish left off the list (e.g. already at home).
create table if not exists public.madplan_udeladt (
  madplan_id     uuid not null references public.madplan (id) on delete cascade,
  ingrediens_id  text not null references public.ingrediens (id),
  primary key (madplan_id, ingrediens_id)
);

-- Items put on a week's list by hand.
create table if not exists public.indkoebsliste_ekstra (
  id             uuid primary key default gen_random_uuid(),
  uge            date not null,                  -- the week's Monday
  ingrediens_id  text references public.ingrediens (id),
  tekst          text,
  maengde        numeric,
  enhed          text references public.enhed (kode),
  check (ingrediens_id is not null or tekst is not null)
);

-- The shopping list: per week (Monday) and ingrediens, scaled and summed in its basisenhed.
-- Lines that cannot be converted (no ingrediens, or e.g. dl of something without g_pr_ml)
-- come out with ingrediens_id or maengde null, for the app to show under "Ikke placeret".
create or replace view public.indkoebsliste with (security_invoker = true) as
with linjer as (
  select date_trunc('week', m.dato)::date as uge,
         oi.ingrediens_id,
         oi.tekst,
         oi.maengde / o.portioner * m.personer as maengde,
         e.type as enhedstype,
         e.faktor
  from public.madplan m
  join public.opskrift o on o.id = m.opskrift_id
  join public.opskrift_ingrediens oi on oi.opskrift_id = o.id
  left join public.enhed e on e.kode = oi.enhed
  where m.til_indkoebsliste
    and not oi.valgfri
    and not exists (select 1 from public.madplan_udeladt u
                    where u.madplan_id = m.id and u.ingrediens_id = oi.ingrediens_id)
  union all
  select x.uge, x.ingrediens_id, x.tekst, x.maengde, e.type, e.faktor
  from public.indkoebsliste_ekstra x
  left join public.enhed e on e.kode = x.enhed
),
omregnet as (
  select l.uge, l.ingrediens_id, l.tekst, i.basisenhed, i.kategori_id, i.basisvare,
         case
           when l.maengde is null or l.enhedstype is null then null
           when i.basisenhed = 'g' and l.enhedstype = 'vaegt'   then l.maengde * l.faktor
           when i.basisenhed = 'g' and l.enhedstype = 'volumen' then l.maengde * l.faktor * i.g_pr_ml
           when i.basisenhed = 'g' and l.enhedstype = 'antal'   then l.maengde * i.g_pr_stk
           when i.basisenhed = 'ml' and l.enhedstype = 'volumen' then l.maengde * l.faktor
           when i.basisenhed = 'ml' and l.enhedstype = 'vaegt'   then l.maengde * l.faktor / i.g_pr_ml
           when i.basisenhed = 'stk' and l.enhedstype = 'antal'  then l.maengde
           when i.basisenhed = 'stk' and l.enhedstype = 'vaegt'  then l.maengde * l.faktor / i.g_pr_stk
         end as maengde
  from linjer l
  left join public.ingrediens i on i.id = l.ingrediens_id
)
select uge, ingrediens_id, basisenhed, coalesce(kategori_id, 'ikke-placeret') as kategori_id,
       coalesce(basisvare, false) as basisvare,
       sum(maengde) as maengde,
       count(*) filter (where maengde is null) as uomregnede,
       array_agg(tekst) filter (where maengde is null) as uomregnede_tekster
from omregnet
group by uge, ingrediens_id, basisenhed, kategori_id, basisvare;

do $$
declare t text;
begin
  foreach t in array array['indkoebskategori', 'enhed', 'ingrediens', 'opskrift',
                           'opskrift_ingrediens', 'madplan', 'madplan_udeladt', 'indkoebsliste_ekstra']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "members only" on public.%I', t);
    execute format('create policy "members only" on public.%I for all to authenticated
                    using (public.is_household_member()) with check (public.is_household_member())', t);
  end loop;
end $$;
