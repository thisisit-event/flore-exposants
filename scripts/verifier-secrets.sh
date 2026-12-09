#!/bin/sh
# Bloque tout commit qui contiendrait une clé secrète Supabase ou un mot de passe.
# Seules l'URL du projet et la clé publique (anon ou publishable) sont autorisées.
fichiers=$(git diff --cached --name-only --diff-filter=ACM)
[ -z "$fichiers" ] && exit 0
echo "$fichiers" | grep -E '(^|/)\.env' && { echo "Refusé : fichier .env dans le commit."; exit 1; }
python3 - $fichiers <<'PY'
import sys, re, base64, json, subprocess
bloque = []
for f in sys.argv[1:]:
    try:
        texte = subprocess.run(['git', 'show', ':' + f], capture_output=True).stdout.decode('utf-8', 'ignore')
    except Exception:
        continue
    if re.search(r'sb_secret_[A-Za-z0-9_-]{10,}', texte):
        bloque.append(f + ' : clé secrète Supabase (sb_secret_)')
    for jeton in re.findall(r'eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}', texte):
        try:
            charge = json.loads(base64.urlsafe_b64decode(jeton + '=' * (-len(jeton) % 4)))
            if charge.get('role') not in ('anon',):
                bloque.append(f + ' : jeton Supabase de rôle « %s »' % charge.get('role'))
        except Exception:
            pass
    if re.search(r'(?i)(smtp|mot_de_passe|password)\s*[:=]\s*["\'][^"\']{6,}["\']', texte):
        bloque.append(f + ' : mot de passe en clair ?')
if bloque:
    print('Commit refusé :\n  ' + '\n  '.join(bloque))
    sys.exit(1)
PY
