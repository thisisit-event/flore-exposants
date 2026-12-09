#!/bin/sh
# Assemble les migrations en un seul fichier à coller dans le SQL Editor de Supabase.
cd "$(dirname "$0")/.." || exit 1
{
  echo "-- FLORE 2027 · Espace exposant · Installation complète de la base"
  echo "-- Fichier généré par scripts/assembler-installation.sh à partir de supabase/migrations/. Ne pas modifier à la main."
  echo "-- À coller en entier dans Supabase > SQL Editor, puis « Run ». À exécuter une seule fois, sur un projet vide."
  echo
  for f in supabase/migrations/*.sql; do
    echo "-- ======================================================================"
    echo "-- $(basename "$f")"
    echo "-- ======================================================================"
    cat "$f"
    echo
  done
} > supabase/installation.sql
echo "supabase/installation.sql : $(wc -l < supabase/installation.sql) lignes"
