-- Démontage décidé par FLORE (13/12) : samedi 17/04 entre 22h et minuit, au feu vert une fois le dernier visiteur sorti ; jamais le dimanche.
-- La question 40 posée à Ainterexpo n'a pas encore de réponse : on la reformule pour demander une confirmation, plus une possibilité le 18/04.
do $$
begin
  perform set_config('flore.qui', 'claude', true);
  update public.questions_site
     set question = 'Démontage des exposants le 17/04 entre 22h et minuit, après la sortie du dernier visiteur (aucun démontage le 18/04) : c''est bon pour vous, et le hall est-il fermé à minuit ?',
         ce_qu_on_sait = 'Décidé par FLORE : démontage le samedi soir de 22h à minuit, au feu vert une fois le hall vidé du public. Pas de dimanche, donc pas de « majoration dimanche » (35 € au devis du 29/07). Permanence technique jusqu''à 1h le 17/04.'
   where num = 40 and reponse is null;
end $$;
