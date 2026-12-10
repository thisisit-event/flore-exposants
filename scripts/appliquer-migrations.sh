#!/bin/zsh
# Applique les nouvelles migrations sur le projet Supabase FLORE (pgynroiarvigymgteoch).
#   ./scripts/appliquer-migrations.sh             : tests, puis liste de ce qui serait appliqué (rien n'est modifié)
#   ./scripts/appliquer-migrations.sh --appliquer : tests, application, installation.sql, contrôle des droits anonymes
# Le mot de passe de la base est lu dans le Trousseau (service « FLORE Supabase base », compte « flore ») :
# jamais affiché, jamais écrit dans un fichier.
set -euo pipefail
cd "${0:A:h}/.."
REF=pgynroiarvigymgteoch

if [[ "$(cat supabase/.temp/project-ref 2>/dev/null)" != "$REF" ]]; then
  echo "Ce dossier n'est pas lié au projet $REF (supabase link)."; exit 1
fi

echo "1. Tests de la base"
resultat=$(cd tests && npm test 2>&1 | grep "Résultat" || true)
echo "   $resultat"
if [[ "$resultat" != *" 0 échec"* ]]; then echo "Tests en échec : rien n'est appliqué."; exit 1; fi

if ! SUPABASE_DB_PASSWORD=$(security find-generic-password -s "FLORE Supabase base" -a flore -w 2>/dev/null); then
  echo "Mot de passe absent du Trousseau (service « FLORE Supabase base », compte « flore »)."; exit 1
fi
export SUPABASE_DB_PASSWORD

echo "2. Migrations à appliquer"
supabase db push --remote --dry-run < /dev/null

if [[ "${1:-}" != "--appliquer" ]]; then
  echo "Simulation seulement. Pour appliquer : ./scripts/appliquer-migrations.sh --appliquer"; exit 0
fi

echo "3. Application"
supabase db push --remote --yes < /dev/null
./scripts/assembler-installation.sh

echo "4. Accès des visiteurs anonymes (attendu : aucun)"
sortie=$(supabase db query --remote --read-only -o json -f scripts/verifier-anon.sql < /dev/null)
echo "$sortie"
if echo "$sortie" | grep -q '"objet"'; then echo "ATTENTION : quelque chose est ouvert aux visiteurs anonymes."; exit 2; fi
echo "Rien n'est ouvert aux visiteurs anonymes."
