-- Questions à Ainterexpo qui manquaient (13/12/2026), venues de la FAQ exposant « Vos questions » :
-- gardiennage la nuit du 16 au 17/04, arrivée tardive d'un exposant, huiles de friture usagées.
-- Les autres doutes de la FAQ (cuisson, gaz, extincteur, M1, démontage, Wi-Fi, parking) y sont déjà : 18 à 54.
-- Aucun envoi : la ligne apparaît seulement dans l'onglet Questions de l'espace Ainterexpo. Rejouable sans doublon.
do $$
begin
perform set_config('flore.qui', 'claude', true);
insert into public.questions_site (num, theme, question, ce_qu_on_sait, source, ordre) values
  (55, 'Montage et services',
   'Gardiennage : les halls sont-ils surveillés la nuit du 16 au 17/04 ? Les exposants qui s''installent la veille peuvent-ils laisser leur matériel et leur marchandise sur le stand ?',
   null, 'FAQ exposants, 13/12/2026', 405),
  (56, 'Montage et services',
   'Un exposant en retard le 17/04 : jusqu''à quelle heure peut-il encore décharger et s''installer, sachant que le public entre à 11h ?',
   'Permanence technique dès 7h le 17/04.', 'devis du 29/07/2026', 395),
  (57, 'Montage et services',
   'Huiles de friture usagées : y a-t-il un point de collecte sur le site, ou l''exposant les remporte ?',
   null, 'FAQ exposants, 13/12/2026', 415)
on conflict (num) do nothing;
end;
$$;
