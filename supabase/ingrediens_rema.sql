-- REMA 1000 products for the app's ingredients: which product each ingredient is bought as.
-- Safe to re-run. Needs supabase/opskrifter.sql (ingrediens) and supabase/priser.sql
-- (run again after opskrifter.sql, so ingrediens_vare exists), and the REMA products saved
-- by the weekly job (vare).
--
-- The ingredients are the app's own (src/eksempel.js); an ingredient that already exists is
-- left as it is. Products are named by REMA's product id; one whose id is not in vare is
-- skipped. Several products per ingredient: ingrediens_pris takes the cheapest per g/ml/stk.
-- basis_pr_pakke: how much of the ingredient's basisenhed one package holds, where the
-- package is not already in that unit (1 kg løg = 8 stk at 125 g, 1 dåse = 1 stk, ...).

insert into public.ingrediens (id, navn, kategori_id, basisenhed, g_pr_stk, g_pr_ml, basisvare) values
  ('agurk', 'Agurk', 'frugt-groent', 'stk', null, null, false),
  ('citron', 'Citron', 'frugt-groent', 'stk', null, null, false),
  ('loeg', 'Løg', 'frugt-groent', 'stk', 125, null, false),
  ('roedloeg', 'Rødløg', 'frugt-groent', 'stk', null, null, false),
  ('hvidloeg', 'Hvidløg', 'frugt-groent', 'stk', null, null, false),
  ('gulerod', 'Gulerødder', 'frugt-groent', 'g', 100, null, false),
  ('kartofler', 'Kartofler', 'frugt-groent', 'g', null, null, false),
  ('dild', 'Dild', 'frugt-groent', 'stk', null, null, false),
  ('persille', 'Persille', 'frugt-groent', 'stk', null, null, false),
  ('basilikum', 'Basilikum', 'frugt-groent', 'stk', null, null, false),
  ('aeble', 'Æble', 'frugt-groent', 'stk', null, null, false),
  ('tomat', 'Tomater', 'frugt-groent', 'stk', null, null, false),
  ('peberfrugt', 'Peberfrugt', 'frugt-groent', 'stk', null, null, false),
  ('spidskaal', 'Spidskål', 'frugt-groent', 'stk', null, null, false),
  ('ingefaer', 'Ingefær', 'frugt-groent', 'g', null, null, false),
  ('pita', 'Pitabrød', 'broed', 'stk', null, null, false),
  ('tortilla', 'Tortillas', 'broed', 'stk', null, null, false),
  ('kylling', 'Kyllingebryst', 'koed-fisk', 'g', null, null, false),
  ('hakket-svin', 'Hakket svinekød', 'koed-fisk', 'g', null, null, false),
  ('hakket-okse', 'Hakket oksekød', 'koed-fisk', 'g', null, null, false),
  ('laks', 'Laksefilet', 'koed-fisk', 'g', null, null, false),
  ('torsk', 'Torskefilet', 'koed-fisk', 'g', null, null, false),
  ('bacon', 'Bacon i tern', 'koed-fisk', 'g', null, null, false),
  ('feta', 'Feta', 'mejeri', 'g', null, null, false),
  ('yoghurt', 'Græsk yoghurt', 'mejeri', 'g', null, 1, false),
  ('creme-fraiche', 'Creme fraiche 18 %', 'mejeri', 'ml', null, 1, false),
  ('mozzarella', 'Mozzarella', 'mejeri', 'stk', null, null, false),
  ('parmesan', 'Parmesan', 'mejeri', 'g', null, null, false),
  ('smoer', 'Smør', 'mejeri', 'g', null, null, true),
  ('aeg', 'Æg', 'mejeri', 'stk', null, null, false),
  ('maelk', 'Mælk', 'mejeri', 'ml', null, null, false),
  ('revet-ost', 'Revet ost', 'mejeri', 'g', null, null, false),
  ('gaer', 'Gær', 'koel', 'stk', null, null, false),
  ('aerter', 'Ærter', 'frost', 'g', null, null, false),
  ('bulgur', 'Bulgur', 'kolonial', 'g', null, null, false),
  ('linser', 'Røde linser', 'kolonial', 'g', null, null, false),
  ('kokosmaelk', 'Kokosmælk', 'kolonial', 'ml', null, null, false),
  ('ris', 'Ris', 'kolonial', 'g', null, null, false),
  ('pasta', 'Pasta', 'kolonial', 'g', null, null, false),
  ('hakkede-tomater', 'Hakkede tomater', 'kolonial', 'stk', null, null, false),
  ('kikaerter', 'Kikærter', 'kolonial', 'stk', null, null, false),
  ('bouillon', 'Bouillonterning', 'kolonial', 'stk', null, null, true),
  ('hvedemel', 'Hvedemel', 'krydderier', 'g', null, 0.6, true),
  ('karry', 'Karry', 'krydderier', 'g', null, 0.5, true),
  ('spidskommen', 'Spidskommen', 'krydderier', 'g', null, 0.5, true),
  ('salt', 'Salt', 'krydderier', 'g', null, 1.2, true),
  ('peber', 'Peber', 'krydderier', 'g', null, 0.5, true),
  ('olivenolie', 'Olivenolie', 'olie-saucer', 'ml', null, null, true),
  ('sojasauce', 'Sojasauce', 'olie-saucer', 'ml', null, null, true)
on conflict (id) do nothing;

with link (ingrediens_id, kaede_vare_id, basis_pr_pakke) as (values
  ('agurk',           '306008', null::numeric), -- AGURK 1 stk
  ('citron',          '304566', null),          -- CITRON 1 stk
  ('loeg',            '306960', 8),             -- LØG 1 kg, 125 g per løg
  ('roedloeg',        '306958', 5),             -- RØDLØG 500 g, ~100 g per løg
  ('hvidloeg',        '306950', 10),            -- ØKO. HVIDLØG 1 stk, ~10 fed
  ('gulerod',         '306520', null),          -- GULERØDDER 1 kg
  ('kartofler',       '306988', null),          -- SAMSØ KARTOFLER 1 kg
  ('kartofler',       '306903', null),          -- SKRÆLLE KARTOFLER 2 kg
  ('dild',            '306706', null),          -- DILD 1 bundt
  ('persille',        '306712', null),          -- PERSILLE 1 bundt
  ('basilikum',       '306783', null),          -- ØKO. BASILIKUM 1 stk
  ('aeble',           '304070', null),          -- ROYAL GALA ÆBLER 1 stk
  ('tomat',           '306175', 5),             -- ØKO. TOMATER 400 g, ~80 g each
  ('peberfrugt',      '306345', null),          -- RØD PEBER 1 stk
  ('spidskaal',       '306650', null),          -- SPIDSKÅL 1 stk
  ('ingefaer',        '306880', null),          -- ØKO. INGEFÆR 200 g
  ('pita',            '46340',  6),             -- PITABRØD 375 g, 6 stk
  ('tortilla',        '102802', 8),             -- TORTILLAS HVEDE 370 g, 8 stk
  ('kylling',         '404995', null),          -- KYLLINGEBRYSTFILET 450 g
  ('kylling',         '405005', null),          -- KYLLINGEBRYSTFILET 650 g
  ('hakket-svin',     '400546', null),          -- HK. GRISEKØD 8-12% 500 g
  ('hakket-okse',     '400171', null),          -- HK. OKSEKØD 8-12% 400 g
  ('hakket-okse',     '400172', null),          -- HK. OKSEKØD 8-12% 800 g
  ('laks',            '440047', null),          -- LAKSEFILET 400 g
  ('laks',            '440065', null),          -- LAKSEFILETER 225 g
  ('torsk',           '440059', null),          -- TORSKEFILETER 225 g
  ('bacon',           '410875', null),          -- BACON I TERN 200 g
  ('feta',            '450013', null),          -- GRÆSK FETAOST 200 g
  ('yoghurt',         '413282', null),          -- GRÆSK YOGHURT 10% 1 kg
  ('creme-fraiche',   '23420',  500),           -- CREME FRAICHE 18% 500 g = 500 ml
  ('mozzarella',      '452016', 1),             -- MOZZARELLA 125 g = 1 stk
  ('parmesan',        '455418', null),          -- GRANA PADANO 200 g
  ('parmesan',        '455411', null),          -- PARMIGIANO REGGIANO 200 g
  ('smoer',           '25751',  null),          -- SMØR 200 g
  ('aeg',             '224242', null),          -- FRILANDSÆG 6 stk
  ('aeg',             '220017', null),          -- ØKOLOGISKE ÆG 8 stk
  ('maelk',           '20494',  null),          -- LETMÆLK 1 l
  ('revet-ost',       '455522', null),          -- MOZZARELLA REVET 200 g
  ('revet-ost',       '455528', null),          -- MOZZARELLA REVET 400 g
  ('gaer',            '24155',  1),             -- GÆR 50 g = 1 pakke
  ('aerter',          '40804',  null),          -- ÆRTER frost 400 g
  ('bulgur',          '92350',  null),          -- BULGUR 400 g
  ('linser',          '91398',  null),          -- RØDE SPLITLINSER 400 g
  ('kokosmaelk',      '120171', null),          -- KOKOSMÆLK 400 ml
  ('ris',             '98164',  null),          -- JASMIN RIS 1 kg
  ('ris',             '98158',  null),          -- BASMATI RIS 1 kg
  ('pasta',           '90352',  null),          -- SPAGHETTI 1 kg
  ('pasta',           '90346',  null),          -- PENNE RIGATE 500 g
  ('pasta',           '90312',  null),          -- PASTA SKRUER 500 g
  ('hakkede-tomater', '108341', 1),             -- HAKKEDE TOMATER 400 g = 1 dåse
  ('kikaerter',       '100042', 1),             -- KIKÆRTER 240 g = 1 dåse
  ('bouillon',        '100353', 10),            -- HØNSEBOUILLON 100 g, 10 terninger
  ('bouillon',        '100369', 10),            -- GRØNTSAGSBOUILLON 100 g, 10 terninger
  ('hvedemel',        '90166',  null),          -- HVEDEMEL 2 kg
  ('karry',           '91646',  null),          -- MADRAS KARRY 80 g
  ('spidskommen',     '91665',  null),          -- STØDT SPIDSKOMMEN 55 g
  ('salt',            '93605',  null),          -- SALT 1 kg
  ('peber',           '90929',  null),          -- SORT PEBER 50 g
  ('olivenolie',      '110155', null),          -- EKS. JOMFRU OLIVENOLIE 750 ml
  ('sojasauce',       '120053', null)           -- SOJASAUCE 250 ml
)
insert into public.ingrediens_vare (ingrediens_id, vare_id, basis_pr_pakke)
select l.ingrediens_id, v.id, l.basis_pr_pakke
from link l
join public.vare v on v.kaede = 'rema' and v.kaede_vare_id = l.kaede_vare_id
join public.ingrediens i on i.id = l.ingrediens_id
on conflict (ingrediens_id, vare_id) do update set basis_pr_pakke = excluded.basis_pr_pakke;
