-- Avis de Claude sur les pièces reçues des exposants (15/12/2026, demande de Morgan).
-- Quand un exposant dépose une pièce (assurance, hygiène, logo…), Claude la lit et donne un avis :
-- « conforme », « a_refaire » ou « doute », avec une phrase d'explication. Le comité ou l'admin décide
-- toujours d'un clic (Valider / À refaire) : l'avis n'écrit jamais l'état du document.
-- Table à part : l'exposant ne la lit jamais (sa fiche renvoie to_jsonb(documents), on n'y ajoute rien).
create table if not exists public.documents_avis (
  document_id uuid primary key references public.documents (id) on delete cascade,
  verdict     text not null check (verdict in ('conforme', 'a_refaire', 'doute')),
  avis        text not null check (char_length(avis) between 1 and 400),
  cree_le     timestamptz not null default now()
);
alter table public.documents_avis enable row level security;
-- Lecture : l'équipe qui voit l'onglet Exposants (admins et comité) ; écriture : admins (Claude passe par la clé serveur)
create policy documents_avis_lecture on public.documents_avis for select to authenticated using (public.est_admin());
create policy documents_avis_gestion on public.documents_avis for all to authenticated using (public.est_admin_complet()) with check (public.est_admin_complet());
grant select, insert, update, delete on public.documents_avis to authenticated;
grant all on public.documents_avis to service_role;
