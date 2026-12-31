# Script de déploiement en production (build local, puis tout le reste par SSH).
#
# Usage :
#   npm run deploy
#   npm run deploy -- -GitRemoteBranch hotfix/1.14.7
#   npm run deploy -- -DryRun -SkipBuild      (affiche les commandes distantes, n'en lance aucune)
#
# Ordre : préalables -> build -> dist.next -> nginx -> fin des générations en cours -> sauvegarde
#         -> réglages du serveur -> git -> pip -> générations lancées entre-temps -> redémarrage
#         -> /health à la bonne version -> bascule de dist -> contrôle public -> données de Notion.
# Le premier échec arrête tout avec le code 1 ; ce que les visiteurs voient ne change qu'à la bascule.
# Seule la dernière étape avertit sans rien arrêter : la version est déjà en ligne.
#
# Fichier UTF-8 sans BOM : PowerShell 5.1 le lit en Windows-1252. D'où des messages affichés et des
# scripts distants en ASCII, et ni guillemet typographique, ni tiret long, ni flèche nulle part :
# leurs octets 0x91-0x94 y deviennent des délimiteurs de chaîne.

param(
    [switch]$SkipBuild = $false,
    [switch]$SkipRestart = $false,
    [switch]$SkipNginx = $false,
    [switch]$SkipGitPull = $false,
    [switch]$SkipPipInstall = $false,
    [switch]$SkipPreflight = $false,
    [switch]$GitUseAutostash = $false,
    [switch]$DryRun = $false,
    [string]$ServerHost = "137.74.115.203",
    [string]$ServerUser = "ubuntu",
    # Les motifs protègent les scripts distants, où ces valeurs sont recopiées entre quotes.
    [ValidatePattern('^/[\w.-]+(/[\w.-]+)*$')]
    [string]$ServerPath = "/opt/DialogueGeneratorV2",
    [string]$HealthCheckHost = "demo.auto-diffusion.net",
    [ValidatePattern('^[\w][\w./-]*$')]
    [string]$GitRemoteBranch = "main",
    [switch]$SkipDistPermissions = $false,
    [int]$HealthTimeoutSeconds = 90,
    # En tout. Au-delà, le redémarrage coupe ce qui tourne encore : une opération bloquée ne retient pas une mise à jour.
    [int]$GenerationWaitSeconds = 600
)

$ErrorActionPreference = "Stop"

# Définir l'encodage de sortie en UTF-8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# Couleurs pour la sortie
function Write-Info { Write-Host "[INFO] $args" -ForegroundColor Cyan }
function Write-Success { Write-Host "[SUCCESS] $args" -ForegroundColor Green }
function Write-Warning { Write-Host "[WARNING] $args" -ForegroundColor Yellow }
function Write-Error { Write-Host "[ERROR] $args" -ForegroundColor Red }
function Write-Step { Write-Host "`n=== $args ===" -ForegroundColor Cyan }

function Stop-Deploy {
    param([Parameter(Mandatory)][string]$Message)
    Write-Error $Message
    Write-Host "`n=== Deploiement ARRETE ===" -ForegroundColor Red
    exit 1
}

$serviceName = "dialogue-generator"
$apiPort = 4242
$sshTarget = "${ServerUser}@${ServerHost}"
$projectRoot = Split-Path -Parent $PSScriptRoot
$frontendPath = Join-Path $projectRoot "frontend"
$distPath = Join-Path $frontendPath "dist"

# Prologue commun aux scripts distants.
$remotePrologue = @'
set -euo pipefail
echec() { echo "ECHEC: $1" >&2; exit 1; }
'@

# Exécute un script bash sur le serveur, ou l'affiche en -DryRun ; tout code non nul arrête le déploiement.
# Le script voyage en base64 : aucun guillemet à échapper, ni pour PowerShell 5.1 ni pour le shell distant.
# Les accolades obligent bash à lire le script entier avant d'en exécuter la première ligne.
function Invoke-Remote {
    param(
        [Parameter(Mandatory)][string]$Script,
        [Parameter(Mandatory)][string]$FailureMessage,
        [string[]]$Variables = @()
    )
    $body = (@($remotePrologue) + $Variables + @("{", $Script, "} </dev/null", "")) -join "`n"
    $body = $body.Replace("`r`n", "`n")

    if ($DryRun) {
        Write-Host "--- [DRY-RUN] ssh $sshTarget bash ---" -ForegroundColor DarkGray
        Write-Host $body
        Write-Host "--- [DRY-RUN] fin ---" -ForegroundColor DarkGray
        return
    }

    $encoded = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($body))
    # Sous Stop, une ligne de git sur stderr peut devenir une erreur PowerShell : on ne juge que le code retour.
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $global:LASTEXITCODE = 255
    & ssh -n -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15 $sshTarget "echo $encoded | base64 -d | bash" | Out-Host
    $exitCode = $LASTEXITCODE
    $ErrorActionPreference = $previousPreference

    if ($exitCode -ne 0) {
        Stop-Deploy "$FailureMessage (code $exitCode)"
    }
}

function Invoke-LocalGit {
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & git -C $projectRoot @args
    $ErrorActionPreference = $previousPreference
}

# Refus d'un préalable ; en -DryRun, rien ne part : on se contente de le dire.
function Deny-Preflight {
    param([Parameter(Mandatory)][string]$Message)
    if ($DryRun) {
        Write-Warning "$Message (serait refuse sans -DryRun)"
    } else {
        Stop-Deploy "$Message Rien n'a ete envoye. (-SkipPreflight pour passer outre)"
    }
}

Set-Location $projectRoot
$expectedVersion = (Get-Content -Path (Join-Path $projectRoot "package.json") -Raw | ConvertFrom-Json).version
$pythonVersion = (Get-Content -Path (Join-Path $projectRoot ".python-version") -Raw).Trim()

Write-Host "`n=== Deploiement en production ===" -ForegroundColor Cyan
if ($DryRun) { Write-Warning "-DryRun : aucune commande n'est lancee, ni sur le serveur ni pour le build" }
Write-Info "Serveur : ${sshTarget}:${ServerPath}"
Write-Info "Projet local : $projectRoot"
Write-Info "Version : $expectedVersion | branche : origin/$GitRemoteBranch"

# --- Préalables ---------------------------------------------------------------------------------
$expectedCommit = ""
if ($SkipPreflight) {
    Write-Warning "Prealables ignores (-SkipPreflight) : rien ne garantit que le build local correspond au code du serveur"
} else {
    Write-Step "Prealables"

    # Les données GDD bougent à chaque synchro et n'entrent pas dans ce qui est envoyé (voir git_commit.md).
    $dirty = @(Invoke-LocalGit status --porcelain . ':(exclude)data/GDD_categories' ':(exclude)data/Vision.json')
    if ($LASTEXITCODE -ne 0) { Stop-Deploy "git status a echoue dans $projectRoot" }
    if ($dirty.Count -gt 0) {
        $dirty | Select-Object -First 20 | ForEach-Object { Write-Host "  $_" }
        Deny-Preflight "$($dirty.Count) fichier(s) non commite(s) dans le depot local."
    }

    if ($DryRun) {
        Write-Info "git fetch origin $GitRemoteBranch non lance (-DryRun) : comparaison avec la derniere valeur connue"
    } else {
        Invoke-LocalGit fetch origin "+refs/heads/${GitRemoteBranch}:refs/remotes/origin/${GitRemoteBranch}"
        if ($LASTEXITCODE -ne 0) { Deny-Preflight "git fetch de origin/$GitRemoteBranch a echoue." }
    }
    $localCommit = "$(Invoke-LocalGit rev-parse HEAD)".Trim()
    $remoteCommit = "$(Invoke-LocalGit rev-parse --verify --quiet "refs/remotes/origin/$GitRemoteBranch")".Trim()
    if ($localCommit -ne $remoteCommit) {
        Deny-Preflight "HEAD local ($localCommit) differe de origin/$GitRemoteBranch ($remoteCommit) : le site et l'API viendraient de deux codes differents."
    }
    $expectedCommit = $localCommit

    # /health rend api/app_version.py : un écart avec package.json ferait échouer l'attente APRES le redémarrage.
    & node (Join-Path $projectRoot "scripts/verify-app-version.js")
    if ($LASTEXITCODE -ne 0) { Deny-Preflight "Versions desalignees (npm run version:sync)." }

    if (-not $DryRun) { Write-Success "Depot propre, a jour avec origin/$GitRemoteBranch ($localCommit)" }
}

if (-not $DryRun) {
    foreach ($tool in @("ssh", "scp")) {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
            Stop-Deploy "$tool n'est pas disponible. Installez OpenSSH Client (Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0)"
        }
    }
}

Write-Step "Controle du serveur"
$enforcePython = if ($SkipPreflight) { "0" } else { "1" }
Invoke-Remote -Variables "REPO='$ServerPath'", "PYTHON_ATTENDU='$pythonVersion'", "PYTHON_EXIGE=$enforcePython" -FailureMessage "Serveur injoignable par cle SSH (ssh-copy-id $sshTarget) ou incomplet. Rien n'a change." -Script @'
git -C "$REPO" rev-parse --git-dir >/dev/null || echec "$REPO n'est pas un depot git utilisable"
[ -x "$REPO/.venv/bin/python" ] || echec "venv introuvable dans $REPO/.venv"
PYTHON_LU="$("$REPO/.venv/bin/python" -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
if [ "$PYTHON_LU" != "$PYTHON_ATTENDU" ]; then
    ECART="Python $PYTHON_LU dans le venv du serveur, $PYTHON_ATTENDU dans .python-version, que la CI teste"
    [ "$PYTHON_EXIGE" = 0 ] || echec "$ECART : aligner l'un sur l'autre"
    echo "ATTENTION: $ECART"
fi
command -v curl >/dev/null || echec "curl absent du serveur"
sudo -n true || echec "sudo demande un mot de passe"
echo "Serveur pret"
'@

# --- Build --------------------------------------------------------------------------------------
if ($SkipBuild) {
    Write-Warning "Build ignore (-SkipBuild) : c'est le dossier frontend/dist existant qui part"
} elseif ($DryRun) {
    Write-Step "Build du frontend"
    Write-Host "[DRY-RUN] (local) npm install --silent ; npm run build"
} else {
    Write-Step "Build du frontend"
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        Stop-Deploy "Node.js n'est pas installe ou pas dans le PATH"
    }
    Set-Location $frontendPath
    npm install --silent
    if ($LASTEXITCODE -ne 0) { Stop-Deploy "Echec de l'installation des dependances. Rien n'a ete envoye." }
    npm run build
    if ($LASTEXITCODE -ne 0) { Stop-Deploy "Echec du build. Rien n'a ete envoye." }
    Set-Location $projectRoot
    Write-Success "Build termine"
}

$distIndex = Join-Path $distPath "index.html"
$uploadItems = @()
$fileCount = 0
if (Test-Path $distIndex) {
    # Liste explicite plutôt qu'un joker : lancé depuis Git Bash, le PATH donne le scp de Git,
    # qui ne développe pas "*" passé par PowerShell (stat local "...\*": No such file).
    $uploadItems = @(Get-ChildItem -Path $distPath -Force | ForEach-Object { $_.FullName })
    $fileCount = @(Get-ChildItem -Path $distPath -Recurse -File -Force).Count
    Write-Info "frontend/dist : $fileCount fichiers, construit le $((Get-Item $distIndex).LastWriteTime)"
} elseif ($DryRun) {
    Write-Warning "frontend/dist/index.html absent (serait refuse sans -DryRun)"
} else {
    Stop-Deploy "frontend/dist/index.html n'existe pas. Lancez le build d'abord."
}

# --- Téléversement à côté -----------------------------------------------------------------------
Write-Step "Televersement dans frontend/dist.next (le site en ligne ne bouge pas)"
Invoke-Remote -Variables "REPO='$ServerPath'" -FailureMessage "Preparation de dist.next impossible. Rien n'a change." -Script @'
rm -rf "$REPO/frontend/dist.next"
mkdir -p "$REPO/frontend/dist.next"
'@

if ($DryRun) {
    Write-Host "[DRY-RUN] scp -r frontend/dist/(contenu) ${sshTarget}:${ServerPath}/frontend/dist.next/"
} else {
    & scp -r -q -o BatchMode=yes @uploadItems "${sshTarget}:${ServerPath}/frontend/dist.next/"
    if ($LASTEXITCODE -ne 0) { Stop-Deploy "Echec de l'upload (code $LASTEXITCODE). Le site en ligne n'a pas change." }
}

# SCP depuis Windows peut laisser des fichiers sans lecture pour www-data -> 403 sur /assets/*
$fixPermissions = if ($SkipDistPermissions) { "0" } else { "1" }
Invoke-Remote -Variables "REPO='$ServerPath'", "ATTENDUS=$fileCount", "PERMISSIONS=$fixPermissions" -FailureMessage "dist.next incomplet ou illisible. Le site en ligne n'a pas change." -Script @'
cd "$REPO/frontend"
RECUS="$(find dist.next -type f | wc -l)"
[ "$RECUS" -eq "$ATTENDUS" ] || echec "$RECUS fichiers recus dans dist.next, $ATTENDUS attendus"
if [ "$PERMISSIONS" = 1 ]; then
    mkdir -p dist
    sudo chown -R "$(id -un):$(id -gn)" dist dist.next
    sudo find dist dist.next -type d -exec chmod 755 {} +
    sudo find dist dist.next -type f -exec chmod 644 {} +
fi
echo "dist.next : $RECUS fichiers recus"
'@

# --- Nginx --------------------------------------------------------------------------------------
if ($SkipNginx) {
    Write-Warning "Config nginx non verifiee (-SkipNginx)"
} else {
    Write-Step "Config nginx (flux SSE)"
    Invoke-Remote -FailureMessage "Config nginx a corriger (-SkipNginx pour passer outre). Le code du serveur n'a pas change." -Script @'
CONF="$(readlink -f /etc/nginx/sites-enabled/dialogue-generator)"
grep -Fq 'proxy_buffering off' "$CONF" || echec "$CONF garde les flux SSE en tampon : reprendre la section /api de docs/deployment/nginx.conf.example"
echo "Config nginx : flux SSE sans tampon"
'@
}

# --- Générations en cours -----------------------------------------------------------------------
$waited = New-Object System.Diagnostics.Stopwatch
$waitForGenerations = @'
# Generations payees et ecritures vivent dans la memoire du worker : un redemarrage les couperait.
FIN=$((SECONDS + ATTENTE))
ANNONCE=""
while :; do
    CODE=0
    REPONSE="$(curl -s -m 5 "http://127.0.0.1:$PORT/health")" || CODE=$?
    # 7 : connexion refusee. Un delai depasse vient d'une API qui tourne, peut-etre occupee par une generation.
    if [ "$CODE" -eq 7 ]; then echo "API arretee : rien a attendre"; break; fi
    ETAT="L'API en place ne repond pas"
    if [ "$CODE" -eq 0 ]; then
        EN_COURS="$(printf '%s' "$REPONSE" | sed -n 's/.*"active_operations"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p')"
        if [ -z "$EN_COURS" ]; then echo "L'API en place ne dit pas ce qu'elle a en cours : rien a attendre"; break; fi
        if [ "$EN_COURS" -eq 0 ]; then echo "Aucune generation en cours"; break; fi
        ETAT="$EN_COURS operation(s) en cours"
    fi
    if [ "$SECONDS" -ge "$FIN" ]; then echo "ATTENTION: $ETAT, delai epuise : la mise a jour continue, le redemarrage coupera ce qui tourne"; break; fi
    if [ "$ANNONCE" != "$ETAT" ]; then echo "$ETAT : attente, $ATTENTE s au plus"; ANNONCE="$ETAT"; fi
    sleep 2
done
'@

# --- Sauvegarde ---------------------------------------------------------------------------------
$syncGit = if ($SkipGitPull) { "0" } else { "1" }
$gitVariables = @("REPO='$ServerPath'", "BRANCHE='$GitRemoteBranch'", "ATTENDU='$expectedCommit'")

if (-not $SkipGitPull) {
    Write-Step "Recuperation de origin/$GitRemoteBranch sur le serveur (fetch seul)"
    Invoke-Remote -Variables $gitVariables -FailureMessage "git fetch refuse sur le serveur. Le code du serveur n'a pas change." -Script @'
cd "$REPO"
git fetch origin "+refs/heads/$BRANCHE:refs/remotes/origin/$BRANCHE"
CIBLE="$(git rev-parse "refs/remotes/origin/$BRANCHE")"
if [ -n "$ATTENDU" ] && [ "$CIBLE" != "$ATTENDU" ]; then
    echec "origin/$BRANCHE vaut $CIBLE, le build local vient de $ATTENDU"
fi
echo "Cible : $CIBLE"
'@

    # Avant le code : l'ancienne API charge encore des modules, elle ne doit pas en trouver de nouveaux.
    Write-Step "Fin des generations en cours"
    $waited.Start()
    Invoke-Remote -Variables "PORT=$apiPort", "ATTENTE=$GenerationWaitSeconds" -FailureMessage "Attente des generations interrompue. Le code du serveur n'a pas change." -Script $waitForGenerations
    $waited.Stop()
}

Write-Step "Sauvegarde sur le serveur (${ServerPath}-backups)"
Invoke-Remote -Variables ($gitVariables + "SYNC_GIT=$syncGit") -FailureMessage "Sauvegarde impossible. Le code du serveur n'a pas change." -Script @'
cd "$REPO"
umask 077
RACINE="$REPO-backups"
DEST="$RACINE/$(date +%Y%m%d-%H%M%S)"
sudo mkdir -p "$RACINE"
sudo chown "$(id -un):$(id -gn)" "$RACINE"
chmod 700 "$RACINE"
mkdir "$DEST" "$DEST/fichiers"
git rev-parse HEAD > "$DEST/commit.txt"

if [ ! -f data/app.db ]; then
    echo "ATTENTION: data/app.db absent, aucune base sauvegardee"
elif command -v sqlite3 >/dev/null; then
    (cd "$DEST" && sqlite3 -cmd '.timeout 10000' "$REPO/data/app.db" '.backup app.db')
    [ -s "$DEST/app.db" ] && [ "$(sqlite3 "$DEST/app.db" 'PRAGMA quick_check;')" = ok ] || echec "copie de data/app.db illisible"
else
    .venv/bin/python - data/app.db "$DEST/app.db" <<'PY' || echec "copie de data/app.db impossible"
import sqlite3
import sys

source = sqlite3.connect(sys.argv[1], timeout=10)
copie = sqlite3.connect(sys.argv[2])
source.backup(copie)
etat = copie.execute("PRAGMA quick_check").fetchone()[0]
copie.close()
source.close()
sys.exit(0 if etat == "ok" else 1)
PY
fi

# Jamais de .env, et jamais le contenu d'un fichier a l'ecran : des noms seulement.
copier() {
    case "$1" in .env|*/.env) return 0 ;; esac
    cp -a --parents -- "$1" "$DEST/fichiers/"
    printf '%s\n' "$1" >> "$DEST/fichiers.txt"
}
: > "$DEST/fichiers.txt"
git diff --name-only --no-renames --diff-filter=d -z HEAD > "$DEST/.liste"
while IFS= read -r -d '' FICHIER; do copier "$FICHIER"; done < "$DEST/.liste"
if [ "$SYNC_GIT" = 1 ]; then
    # reset --hard ecrase aussi un fichier non suivi que la cible apporte.
    git diff --name-only --no-renames --diff-filter=A -z HEAD "refs/remotes/origin/$BRANCHE" > "$DEST/.liste"
    while IFS= read -r -d '' FICHIER; do
        if [ -e "$FICHIER" ]; then copier "$FICHIER"; fi
    done < "$DEST/.liste"
fi
git diff --name-only --no-renames --diff-filter=D -z HEAD | tr '\0' '\n' > "$DEST/supprimes.txt"
rm -f "$DEST/.liste"

echo "Sauvegarde : $DEST"
echo "Commit en place : $(cat "$DEST/commit.txt")"
if [ -f "$DEST/app.db" ]; then echo "Base : app.db, $(wc -c < "$DEST/app.db") octets"; fi
echo "Fichiers modifies copies : $(wc -l < "$DEST/fichiers.txt")"
sed 's/^/  /' "$DEST/fichiers.txt"
echo "Fichiers suivis absents du serveur, que git remettra : $(wc -l < "$DEST/supprimes.txt")"
sed 's/^/  /' "$DEST/supprimes.txt"

# Les 10 dernieres seulement, et rien d'autre que des dossiers horodates.
find "$RACINE" -mindepth 1 -maxdepth 1 -type d -name '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]' \
    | sort -r | tail -n +11 | while IFS= read -r ANCIENNE; do rm -rf -- "$ANCIENNE"; done
'@

# --- Réglages du serveur ------------------------------------------------------------------------
if (-not $SkipGitPull) {
    Write-Step "Reglages faits sur le serveur"
    Invoke-Remote -Variables $gitVariables -FailureMessage "Les reglages du serveur n'ont pas pu etre gardes. Le code du serveur n'a pas change." -Script @'
cd "$REPO"
# Avant git reset, qui remet les fichiers versionnes : coupe entre les deux, le deploiement se relance sans rien perdre.
# L'outil vient de la cible : la version en place peut ne pas l'avoir.
OUTIL="$(mktemp -d)"
trap 'rm -rf -- "$OUTIL"' EXIT
git archive "refs/remotes/origin/$BRANCHE" scripts services | tar -x -C "$OUTIL"
.venv/bin/python "$OUTIL/scripts/keep_server_config.py" "$REPO"
'@
}

# --- Code ---------------------------------------------------------------------------------------
$rollbackHint = "Retour arriere : docs/deployment/PRODUCTION.md, section Sauvegardes et retour arriere (git reset, reglages gardes dans fichiers/, pip, redemarrage)."
if ($SkipGitPull) {
    Write-Warning "Synchronisation git du serveur ignoree (-SkipGitPull)"
} elseif ($GitUseAutostash) {
    Write-Step "Code : git pull --autostash"
    Invoke-Remote -Variables $gitVariables -FailureMessage "git pull --autostash a echoue. Le service n'a pas ete redemarre. $rollbackHint" -Script @'
cd "$REPO"
git pull --autostash origin "$BRANCHE"
[ -z "$(git diff --name-only --diff-filter=U)" ] || echec "conflit autostash : relancer sans -GitUseAutostash ou reparer en SSH"
if [ -n "$ATTENDU" ] && [ "$(git rev-parse HEAD)" != "$ATTENDU" ]; then
    echec "HEAD du serveur ne vaut pas $ATTENDU"
fi
git log -1 --format='Code : %h %s'
'@
} else {
    Write-Step "Code : git reset --hard origin/$GitRemoteBranch"
    Invoke-Remote -Variables $gitVariables -FailureMessage "git reset a echoue. Le service n'a pas ete redemarre. $rollbackHint" -Script @'
cd "$REPO"
# Suivi par git jusqu'a la 1.15 : sorti de l'index, l'etat de la synchro GDD reste sur le disque.
git rm --cached --quiet --ignore-unmatch data/gdd_notion_sync/status.json
git reset --hard --quiet "refs/remotes/origin/$BRANCHE"
git log -1 --format='Code : %h %s'
'@
}

# --- Dépendances Python -------------------------------------------------------------------------
if ($SkipGitPull -or $SkipPipInstall) {
    Write-Warning "pip install ignore"
} else {
    Write-Step "Dependances Python (venv du serveur)"
    Invoke-Remote -Variables "REPO='$ServerPath'" -FailureMessage "pip install a echoue. Le service n'a pas ete redemarre. $rollbackHint" -Script @'
cd "$REPO"
.venv/bin/pip install -r requirements.lock -q
echo "Dependances Python a jour"
'@
}

# --- Redémarrage --------------------------------------------------------------------------------
if ($SkipRestart) {
    Write-Warning "Redemarrage ignore (-SkipRestart) : l'ancienne API tourne toujours. A faire : ssh $sshTarget sudo systemctl restart $serviceName"
} else {
    Write-Step "Redemarrage du service"
    # Dans le même script que le redémarrage : le moins de temps possible entre le zéro lu et la coupure.
    $remainingWait = [Math]::Max(0, $GenerationWaitSeconds - [int]$waited.Elapsed.TotalSeconds)
    Invoke-Remote -Variables "SERVICE='$serviceName'", "PORT=$apiPort", "ATTENTE=$remainingWait" -FailureMessage "Le service n'a pas redemarre. Le site en ligne garde l'ancien frontend. $rollbackHint" -Script ($waitForGenerations + "`n" + @'
AVANT="$(systemctl show -p ActiveEnterTimestamp --value "$SERVICE")"
if ! sudo systemctl restart "$SERVICE"; then
    sudo systemctl status "$SERVICE" --no-pager -l | head -n 25 || true
    echec "systemctl restart a echoue"
fi
APRES="$(systemctl show -p ActiveEnterTimestamp --value "$SERVICE")"
[ -n "$APRES" ] && [ "$APRES" != "$AVANT" ] || echec "le service tourne depuis '$AVANT' : il n'a pas redemarre"
echo "Service actif depuis : $APRES (avant : $AVANT)"
'@)

    Write-Step "Attente de /health en version $expectedVersion ($HealthTimeoutSeconds s au plus)"
    Invoke-Remote -Variables "SERVICE='$serviceName'", "PORT=$apiPort", "VERSION='$expectedVersion'", "DELAI=$HealthTimeoutSeconds" -FailureMessage "L'API ne repond pas dans la bonne version. Le site en ligne garde l'ancien frontend. $rollbackHint" -Script @'
FIN=$((SECONDS + DELAI))
while :; do
    # -f : un 503 (unhealthy) compte comme une absence de reponse.
    REPONSE="$(curl -sf -m 5 "http://127.0.0.1:$PORT/health" || true)"
    LUE="$(printf '%s' "$REPONSE" | sed -n 's/.*"app_version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
    if [ "$LUE" = "$VERSION" ]; then break; fi
    if [ "$SECONDS" -ge "$FIN" ]; then
        sudo systemctl status "$SERVICE" --no-pager -l | head -n 25 || true
        echec "version lue : '${LUE:-aucune}', attendue : '$VERSION'"
    fi
    sleep 2
done
echo "API en version $LUE"
case "$REPONSE" in *degraded*) echo "ATTENTION: l'API sert, mais il lui manque quelque chose : $REPONSE" ;; esac
'@
}

# --- Bascule du frontend ------------------------------------------------------------------------
Write-Step "Bascule de frontend/dist"
Invoke-Remote -Variables "REPO='$ServerPath'" -FailureMessage "Bascule du frontend interrompue : relancer le deploiement (l'API, elle, est a jour)." -Script @'
cd "$REPO/frontend"
[ -s dist.next/index.html ] || echec "dist.next/index.html absent"
mkdir -p dist
# Les anciens assets restent : un onglet ouvert les demande encore.
# Les fichiers d'entree passent en dernier, et sw.js apres index.html : un nouveau service worker
# met index.html en cache des son installation, il ne doit pas y trouver l'ancien.
ENTREES="manifest.webmanifest registerSW.js index.html sw.js"
find dist.next -mindepth 1 -maxdepth 1 | while IFS= read -r ELEMENT; do
    case " $ENTREES " in *" ${ELEMENT##*/} "*) continue ;; esac
    cp -a -- "$ELEMENT" dist/
done
for ENTREE in $ENTREES; do
    [ -f "dist.next/$ENTREE" ] || continue
    cp -a -- "dist.next/$ENTREE" "dist/.$ENTREE.next"
    mv -f -- "dist/.$ENTREE.next" "dist/$ENTREE"
done
rm -rf dist.next
echo "Nouveau frontend en ligne"
'@

# --- Contrôle public ----------------------------------------------------------------------------
Write-Step "Controle par nginx"
# Sans redémarrage, l'API garde son ancienne version : seule sa réponse compte.
$requiredVersion = if ($SkipRestart) { "" } else { $expectedVersion }
if ($DryRun) {
    Write-Host "[DRY-RUN] GET http://${ServerHost}/health (Host: $HealthCheckHost)"
} else {
    $healthVerified = $false
    foreach ($path in @("/health", "/api/v1/healthcheck")) {
        foreach ($hostHeader in @($HealthCheckHost, "") | Select-Object -Unique) {
            $request = @{ Uri = "http://${ServerHost}${path}"; TimeoutSec = 10; UseBasicParsing = $true; ErrorAction = "Stop" }
            if ($hostHeader) { $request["Headers"] = @{ Host = $hostHeader } }
            try {
                $health = (Invoke-WebRequest @request).Content | ConvertFrom-Json
                if (-not $requiredVersion -or $health.app_version -eq $requiredVersion) {
                    Write-Success "Health check: OK (Host: $hostHeader | $path | status: $($health.status) | version: $($health.app_version))"
                    $healthVerified = $true
                    break
                }
                Write-Warning "$path (Host: $hostHeader) : version '$($health.app_version)', attendue '$requiredVersion'"
            } catch {
                Write-Warning "$path (Host: $hostHeader) : $($_.Exception.Message)"
            }
        }
        if ($healthVerified) { break }
    }
    if (-not $healthVerified) {
        Stop-Deploy "L'API est en place mais ne repond pas a travers nginx (essayez -HealthCheckHost, puis sudo nginx -t sur le serveur)."
    }
}

# --- Données de Notion --------------------------------------------------------------------------
# Hors de git, et le serveur n'a pas de jeton Notion : scripts/send_notion_data.py décide quoi envoyer.
Write-Step "Images des fiches, vocabulaire et guides"
$sendNotionData = @("scripts/getPythonPath.js", "scripts/send_notion_data.py", "envoyer", $sshTarget, $ServerPath)
$notionDataFailed = $false
if ($DryRun) {
    Write-Host "[DRY-RUN] (local) node $sendNotionData"
} else {
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $global:LASTEXITCODE = 255
    & node @sendNotionData | Out-Host
    $notionDataFailed = $LASTEXITCODE -ne 0
    $ErrorActionPreference = $previousPreference
}

if ($DryRun) {
    Write-Host "`n=== -DryRun termine : rien n'a ete lance ===" -ForegroundColor Green
} else {
    Write-Host "`n=== Deploiement termine : $expectedVersion ===" -ForegroundColor Green
    Write-Info "Site : https://$HealthCheckHost"
}
if ($notionDataFailed) {
    Write-Warning "Images des fiches, vocabulaire et guides NON mis a jour sur le serveur (raison plus haut). La version, elle, est en ligne."
    Write-Warning "Relancer cette seule etape : node $sendNotionData"
}
