-- Journal : un membre du comité (admin non complet) ne lit que l'historique des dossiers exposants.
-- Avant, la lecture reposait sur une liste noire de sections : tout ce qui n'y figurait pas (profils des
-- bénévoles, actions avec montants, raccourcis réservés, presse, paramètres) restait lisible. Audit du 15/12.
create policy journal_comite_exposants_seul on public.journal as restrictive for select to authenticated
  using (
    (select public.est_admin_complet())
    or exposant_id is not null
    or coalesce(section, '') in ('exposants', 'emplacements', 'documents', 'produits', 'demandes', 'identite',
                                 'communication', 'options', 'dossier', 'relances', 'document_ajouter',
                                 'paiements', 'echanges', 'logistique')
  );
