-- FLORE 2027 · Espace exposant · 5/5 · Catalogue initial des options
-- Coûts Ainterexpo en cours de confirmation. Les prix exposant (prix_ht) restent vides tant que
-- Morgan ne les a pas fixés : l'option est alors masquée côté exposant.

insert into public.options_catalogue (code, libelle, categorie, prix_ht, cout_ht, unite, quantite_max, ordre) values
  ('elec_1kw',     'Électricité 1 kW (bloc partagé)',                              'electricite', null,  40, 'forfait', 1,  10),
  ('elec_4kw',     'Électricité 4 kW',                                             'electricite', null, 162, 'forfait', 1,  20),
  ('elec_8_15kw',  'Électricité de 8 à 15 kW',                                     'electricite', null, 223, 'forfait', 1,  30),
  ('eau_froide',   'Point d''eau froide (évier et raccordement)',                  'eau',         null, 140, 'forfait', 1,  40),
  ('eau_chaude',   'Point d''eau chaude et froide (évier, cumulus, raccordement)', 'eau',         null, 217, 'forfait', 1,  50),
  ('froid_vitrine','Vitrine ou armoire réfrigérée',                                'froid',       null, 108, 'jour',    2,  60),
  ('paravent',     'Paravent autoportant',                                         'separation',  null, null,'piece',   4,  70),
  ('table',        'Table 1,80 × 0,80 m',                                          'mobilier',    null,  10, 'piece',   4,  80),
  ('chaise',       'Chaise',                                                       'mobilier',    null,   2, 'piece',   6,  90),
  ('mange_debout', 'Mange-debout',                                                 'mobilier',    null,  37, 'piece',   4, 100),
  ('tabouret',     'Tabouret haut',                                                'mobilier',    null,  28, 'piece',   6, 110),
  ('comptoir',     'Comptoir 1 m',                                                 'mobilier',    null,  85, 'piece',   3, 120)
on conflict (code) do nothing;
