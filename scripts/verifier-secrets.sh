#!/bin/sh
# FLORE · garde-fou commun aux trois dépôts PUBLICS (site, Dashboard, espaces). Refuse un enregistrement qui contient une clé,
# un IBAN valide, une liste de contacts ou un fichier qui ne doit jamais partir. Ne montre jamais la valeur trouvée : fichier, ligne et type seulement.
# Remplace .git/hooks/pre-commit (site) et scripts/verifier-secrets.sh (Dashboard, espaces). Lit aussi les noms avec espace ou accent.
# Publier exprès un fichier de la liste JAMAIS, une fois : FLORE_PUBLIER="nos-exposants/nom/index.html" git commit … (clés et IBAN restent contrôlés).
# À poser deux fois : pre-commit et pre-merge-commit (une fusion ne passe pas par pre-commit). S'il ne peut pas lire le dépôt, il refuse.
exec /usr/bin/python3 -I - <<'PY'
import os, re, sys, json, base64, subprocess
def git(*a):
    r = subprocess.run(['git', *a], capture_output=True)
    if r.returncode: print("Enregistrement refusé : le contrôle n'a pas pu lire le dépôt (git %s)." % a[0]); sys.exit(1)
    return r.stdout
def liste(*a): return [n for n in git(*a).split(b'\0') if n]
CHANGES = ('diff', '--cached', '--name-only', '--no-renames', '-z')
noms = liste(*CHANGES, '--diff-filter=d'); nouveaux = set(liste(*CHANGES, '--diff-filter=A')); connus = set(liste('ls-files', '-z'))
# Fusion après un « git pull » : ce qui est déjà en ligne au même contenu n'a plus rien à protéger, et ne doit pas bloquer un robot.
if not subprocess.run(['git', 'rev-parse', '-q', '--verify', 'origin/main'], capture_output=True).returncode:
    neuf = set(liste(*CHANGES, 'origin/main')); noms = [n for n in noms if n in neuf]
CLES = [(n, re.compile(r)) for n, r in (
    ('clé secrète Supabase', rb'sb_secret_[A-Za-z0-9_\-]{10,}'), ('jeton de compte Supabase', rb'\bsbp_[A-Za-z0-9]{20,}'),
    ('jeton Meta', rb'(?<![A-Za-z0-9+/])EAA[A-Za-z0-9]{50,}(?![A-Za-z0-9+/=])'), ('jeton GitHub', rb'\bgh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}'),
    ('clé Brevo', rb'\b(?:xkeysib|xsmtpsib)-[A-Za-z0-9\-]{30,}'), ('clé privée', rb'-----BEGIN (?:[A-Z]+ )*PRIVATE KEY'),
    ('compte de service Google', rb'"private_key"\s*:\s*"'), ('secret Google', rb'GOCSPX-[A-Za-z0-9_\-]{20,}'),
    ('jeton Sentry', rb'\bsntr[yu][su]?_[A-Za-z0-9_=+/\-]{20,}'), ('clé Anthropic', rb'\bsk-ant-[A-Za-z0-9_\-]{20,}'),
    ('clé Stripe', rb'\b[sr]k_live_[A-Za-z0-9]{10,}'), ('clé ElevenLabs', rb'\bsk_[a-f0-9]{40,}'), ('clé Resend', rb'\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}'),
    ('jeton de robot Telegram', rb'\b\d{8,10}:AA[A-Za-z0-9_\-]{30,}'),
    ('adresse avec mot de passe', rb'(?i)\b(?:postgres(?:ql)?|smtps?|imaps?|ftp|mysql)://[^\s:/@"\'<>$]+:(?![\[{<$])[^\s@/"\'<>$]{4,}@'))]
JWT = re.compile(rb'eyJ[A-Za-z0-9_\-]{10,}\.(eyJ[A-Za-z0-9_\-]{10,})\.[A-Za-z0-9_\-]{10,}')
IBAN = re.compile(r'(?<![A-Za-z0-9])FR\d{2}(?:[ \u00a0\u202f]?[A-Z0-9]{4}){5}[ \u00a0\u202f]?[A-Z0-9]{3}(?![A-Za-z0-9])')
EXEMPLES = {'FR7630006000011234567890189', 'FR1420041010050500013M02606'}      # IBAN d'exemple publics, sans titulaire
JAMAIS = re.compile(r'(^|/)\.env(\.|$)|(^|/)\.dev\.vars$|^nos-exposants/(?!exemple-exposant/index\.html$)|^scripts/exposants/|^assets/data/exposants\.json$|^ain-maquette/')
# La fiche d'exemple (inventée, déjà en ligne) reste modifiable : elle change avec le menu et le pied de page.
# Refusés seulement s'ils sont nouveaux : ce qui est déjà en ligne peut être corrigé.
NOUVEAU = re.compile(r'(^|/)[^/]*maquette[^/]*/|(^|/)[^/]*maquette[^/]*\.html$|(^|/)(apercu|aperçu)[^/]*\.html$|( \d{1,2}| \(\d{1,2}\))\.(html|js|css|xml|json|py|sql|md|txt)$', re.I)
COPIE = re.compile(rb'^(.*?)(?: \d{1,2}| \(\d{1,2}\))(\.[^./]+)?$', re.S)   # « affiche 2.png » alors que « affiche.png » existe
def prive(n, nom):
    if JAMAIS.search(nom): return True
    if n not in nouveaux: return False
    c = COPIE.match(n)
    return bool(NOUVEAU.search(nom)) or bool(c and c.group(1) + (c.group(2) or b'') in connus)
# La leçon du fichier de 519 contacts resté public de mai à décembre 2026 : 5 adresses ou 5 téléphones de personnes dans un même fichier, il ne part pas.
MAIL = re.compile(r'(?<![\w.+-])[A-Za-z0-9][\w.+-]{0,63}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}')
TEL = re.compile(r'(?<![\w.+/-])(?:(?:\+|00)33[ .\u00a0]?(?:\(0\) ?)?|0)[1-9](?:[ .\-\u00a0\u202f]?\d\d){4}(?![\w-])')
NOUS = re.compile(r'@(?:[\w-]+\.)*(?:flore-festival\.fr|noreply\.github\.com|ex[ae]mple\.(?:com|org|fr)|w3\.org|sentry\.io)$|\.(?:test|invalid|example|png|jpe?g|svg|webp|js|css)$', re.I)
TABLEAU = re.compile(r'\.(xlsx?|csv|tsv|ods|numbers|vcf|sqlite3?|db|dump|eml|mbox)$', re.I)      # tableurs, carnets d'adresses, bases, mails
TEL_PUBLICS = {'assets/data/sejour.json'}      # téléphones d'hôtels et de restaurants, publiés avec leur accord par le robot du séjour
def contacts(t, nom):
    tel = 0 if nom in TEL_PUBLICS else len({re.sub(r'\D', '', x)[-9:] for x in TEL.findall(t)})
    return max(tel, len({x.lower() for x in MAIL.findall(t) if not NOUS.search(x)}))
def valide(v): return int(''.join(str(int(c, 36)) for c in v[4:] + v[:4])) % 97 == 1
refus = []; VOULUS = {x.strip() for x in os.environ.get('FLORE_PUBLIER', '').split(',')}
for n in noms:
    nom = n.decode('utf8', 'replace'); b = git('show', b':' + n)
    if prive(n, nom) and nom not in VOULUS: refus.append(nom + ' : fichier qui reste sur le Mac (fiche exposant, maquette, aperçu, copie « 2 » ou réglage secret)')
    if nom == 'assets/data/exposants.json' and re.search(rb'"test"\s*:\s*true', b): refus.append(nom + ' : fiches d\'essai')
    if n in nouveaux and TABLEAU.search(nom) and nom not in VOULUS: refus.append(nom + ' : tableur, carnet ou base, qui peut contenir des personnes')
    if not nom.startswith('tests/') and nom not in VOULUS and b'\0' not in b[:4000] and not b.startswith(b'%PDF'):      # un PDF ou une image ne se lit pas ici : à regarder à l'œil
        k = contacts(b.decode('utf8', 'ignore'), nom)
        if k >= 5: refus.append('%s : liste de contacts (%d adresses ou téléphones)' % (nom, k))
    for t, r in CLES:
        m = r.search(b)
        if m: refus.append('%s, ligne %d : %s' % (nom, b.count(b'\n', 0, m.start()) + 1, t))
    for p in JWT.findall(b):
        try: role = json.loads(base64.urlsafe_b64decode(p + b'=' * (-len(p) % 4))).get('role')
        except Exception: continue
        if role and role != 'anon': refus.append('%s : jeton Supabase de rôle « %s »' % (nom, role))
    if not nom.startswith('tests/'):
        for m in IBAN.finditer(b.decode('utf8', 'ignore')):
            v = re.sub(r'\s', '', m.group())
            if v not in EXEMPLES and valide(v): refus.append('%s : IBAN' % nom); break
if refus:
    print("Enregistrement refusé, ce dépôt est PUBLIC :\n  " + '\n  '.join(sorted(set(refus))))
    print("Un fichier voulu et validé par Morgan : FLORE_PUBLIER=\"chemin\" git commit … Une clé ou un IBAN : le retirer, ne jamais forcer."); sys.exit(1)
PY
