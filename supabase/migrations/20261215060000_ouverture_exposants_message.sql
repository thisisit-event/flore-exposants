-- FLORE 2027 · Message du verrou d'ouverture des espaces exposants (15/12/2026)
-- Le message nommait « Morgan » alors que tout administrateur complet peut ouvrir (ouverture_exposants_regler).
-- Seul le texte change ; la règle du verrou est identique à 20261212020000.

create or replace function prive.exposants_ouverture_verrou()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- a. Fiche de test : marquée ou démarquée par l'admin complet (ou la clé secrète) seulement, à toute date
  if ((tg_op = 'INSERT' and new.fiche_test) or (tg_op = 'UPDATE' and new.fiche_test is distinct from old.fiche_test))
     and not prive.admin_complet_ou_cle() then
    raise exception 'Seul l''admin complet marque ou démarque une fiche de test.' using errcode = '42501';
  end if;

  if coalesce((select p.ouverture_exposants from public.parametres p where p.id), false) then
    return new;
  end if;

  -- b. Avant le feu vert, aucune vraie fiche ne s'ouvre : création ouverte, fermé vers ouvert,
  --    ou fiche de test ouverte qui redevient une vraie fiche
  if new.acces_ouvert
     and not new.fiche_test
     and (tg_op = 'INSERT' or not old.acces_ouvert or old.fiche_test) then
    raise exception 'Les espaces exposants ne sont pas encore ouverts. Un administrateur complet les ouvre dans Demandes d''accès.'
      using errcode = '42501',
            hint = 'Seules les fiches de test s''ouvrent avant l''ouverture. Les accès déjà ouverts restent ouverts.';
  end if;

  -- c. Avant le feu vert, une fiche de test (ouverte ou non) ne reçoit pas de vraie adresse sans l'admin complet.
  --    emails_acces est déjà normalisé (exposants_normaliser passe avant, ordre alphabétique).
  if tg_op = 'UPDATE'
     and new.fiche_test
     and not prive.admin_complet_ou_cle()
     and exists (select 1 from unnest(new.emails_acces) as x(email)
                  where not (x.email = any (coalesce(old.emails_acces, '{}'))) and not prive.email_fictif_ou_flore(x.email)) then
    raise exception 'Les espaces exposants ne sont pas encore ouverts. Sur une fiche de test, seul l''admin complet ajoute une adresse de connexion (une adresse fictive ou @flore-festival.fr reste possible).'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function prive.exposants_ouverture_verrou() from public, anon, authenticated;
