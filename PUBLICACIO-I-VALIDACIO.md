# The Archive V4.0.4 — publicació i verificació real

Versió validada visualment (fase 12, revisió 05). Les úniques modificacions respecte a la prova són la documentació i el workflow de GitHub Pages: executa `npm test` abans de construir i publicar. No és una publicació ja efectuada.

## Infraestructura que cal conservar

- Web existent: `https://polroviraguilar.github.io/epub-reader/`.
- Worker existent: `epub-reader-api`, `https://epub-reader-api.proviraguilar.workers.dev`.
- D1 existent: `epub-reader-db`, vinculació `DB`.
- Mateix compte Google, carpeta Drive, permisos i secrets. No cal crear una base nova, un projecte OAuth nou ni una carpeta Drive nova.
- Mateix origen web per conservar les dades IndexedDB i la clau de sessió local. Els ports de les proves locals (4173/4174/5174) són orígens diferents de producció.

## 1. Protegeix les dades abans de publicar

1. Al lector actual en producció obre Eines > Còpies de seguretat i exporta una còpia completa amb connexió. Espera que finalitzi i comprova que el ZIP existeix. Conserva-la fora del repositori Git.
2. Si has fet lectures o canvis de biblioteca durant la prova local de V4, exporta també una còpia allí. No importis cap còpia automàticament a producció. Només cal importar-la si hi ha dades de prova que vols recuperar i no apareixen al núvol; revisa els conflictes abans de confirmar.
3. Anota el nombre de llibres i sessions, el temps acumulat i dos o tres progressos representatius. Tanca les finestres del lector quan hagis acabat les còpies. No esborris les dades del navegador.
4. A PowerShell, entra a l'arrel del repositori que ja vas fer servir per V3:

```powershell
git rev-parse --show-toplevel
git remote -v
git branch --show-current
git status --short
node -v
```

Comprova que el remote correspon a `polroviraguilar/epub-reader`, la branca és `main`, `git status --short` no retorna res i Node és 22 (22.13+ recomanat, o 24). Si hi ha canvis locals o el remote no concorda, atura't. No comparteixis tokens ni secrets en cap sortida.

```powershell
git pull --ff-only origin main
git branch ("backup-pre-archive-" + (Get-Date -Format yyyyMMdd-HHmmss))
git rev-parse HEAD
```

Guarda l'identificador del commit anterior. Si el pull falla, no continuïs. La branca de còpia només conserva el codi, no IndexedDB ni D1.

## 2. Copia el codi validat

Aquest ZIP conté el codi font complet, sense `dist` ni `node_modules`. Extreu-lo en una carpeta temporal **fora** de l'arrel del repositori. No substitueixis la carpeta del repositori sencera ni la seva `.git`. Mantingues la configuració de producció real, especialment `worker/wrangler.jsonc`.

A PowerShell, **des de l'arrel del repositori existent**:

```powershell
$repo = (git rev-parse --show-toplevel).Trim()
$release = Read-Host 'Ruta completa de la carpeta extreta del ZIP (on hi ha package.json)'
$release = (Resolve-Path -LiteralPath $release).Path
if (-not (Test-Path -LiteralPath (Join-Path $release 'src/App.tsx'))) { throw 'No és la carpeta del paquet' }
if ((Get-Content -Raw (Join-Path $release 'package.json') | ConvertFrom-Json).version -ne '4.0.4') { throw 'Versió incorrecta' }
if ($release.StartsWith($repo, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Extreu el paquet fora del repositori' }
if (-not (Test-Path -LiteralPath (Join-Path $repo 'worker/wrangler.jsonc'))) { throw 'Falta la configuració de producció' }
robocopy $release $repo /E /XD .git node_modules dist .wrangler /XF .env .env.* .dev.vars* wrangler.jsonc *.tsbuildinfo *.log *client_secret*.json
if ($LASTEXITCODE -ge 8) { throw 'Robocopy ha fallat. Atura el desplegament.' }
Set-Location -LiteralPath $repo
```

S'han de conservar els fitxers ocults del paquet, especialment `.github/workflows/pages.yml` i `.gitignore`. No facis `robocopy /MIR`. La configuració de Wrangler que ja tens no es sobreescriu.

Per detectar fitxers de codi antics que ja no formen part de la versió:

```powershell
$antics = @(git ls-files -- src public scripts | Where-Object { -not (Test-Path -LiteralPath (Join-Path $release $_)) })
$antics
```

Revisa la llista. Només si són fitxers obsolets del lector i no fitxers teus, elimina'ls amb `foreach ($fitxer in $antics) { git rm -- $fitxer }`. Si no estàs segur, atura't i demana revisió. No cal eliminar documents històrics ni arxius de configuració.

## 3. Valida el codi i la configuració

```powershell
npm ci
npm run typecheck
npm test
npx vite build --base /epub-reader/
node scripts/precache.mjs
```

No continuïs si hi ha cap error. Resultat de referència: 64 proves passades i precache de 23 recursos. El workflow repetirà les proves abans de publicar. No afegeixis `dist` ni `node_modules` a Git. Aquest build és per a la ruta `/epub-reader/`; si vols tornar a la previsualització local, executa `npm run build` (base `/`) abans del BAT.

## 4. Actualitza primer Cloudflare

Des de l'arrel del mateix repositori i autenticat al compte Cloudflare existent:

```powershell
npx --yes wrangler@4 d1 migrations list epub-reader-db --remote --config worker/wrangler.jsonc
```

La V4 no introdueix una sisena migració. Les cinc migracions existents (auth, library, progress, stats i organization) han d'estar aplicades. Si hi ha una pendent coneguda, identifica-la; si el resultat no coincideix amb el projecte anterior, atura't. Fes una còpia D1 des del panell o exporta-la a una carpeta privada fora del repositori abans d'aplicar migracions pendents o actualitzar el Worker. El fitxer D1 conté dades d'usuari i registres d'autenticació: no el pugis a GitHub ni el comparteixis.

Per fer la còpia privada mitjançant Wrangler, per exemple:

```powershell
$backupDir = Join-Path $env:USERPROFILE 'The-Archive-Backups'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$d1Backup = Join-Path $backupDir ("d1-abans-v4-" + (Get-Date -Format yyyyMMdd-HHmmss) + ".sql")
npx --yes wrangler@4 d1 export epub-reader-db --remote --output $d1Backup --config worker/wrangler.jsonc
Get-Item -LiteralPath $d1Backup | Select-Object Name, Length
```

Comprova que l'exportació ha finalitzat correctament i que el fitxer existeix i no és buit; no en comparteixis el contingut. Mantingues-lo en una localització privada (preferiblement xifrada).

Si la llista mostra exclusivament migracions conegudes pendents i la còpia està feta:

```powershell
npx --yes wrangler@4 d1 migrations apply epub-reader-db --remote --config worker/wrangler.jsonc
```

Quan totes les migracions estiguin aplicades:

```powershell
npx --yes wrangler@4 deploy --config worker/wrangler.jsonc --keep-vars
Invoke-RestMethod 'https://epub-reader-api.proviraguilar.workers.dev/health'
```

El resultat de health ha de ser `ok : True`. Guarda l'identificador de la versió del Worker que acabes de publicar i conserva el desplegament anterior al panell de Cloudflare. No canviïs `GOOGLE_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `ALLOWED_EMAIL`, `FRONTEND_URLS` ni altres secrets/variables. El Worker nou afegeix el contracte de gèneres `schema=2` mantenint l'endpoint compatible amb V3. El health comprova la configuració i D1, però no acredita que la sincronització real funcioni.

## 5. Publica el frontend al GitHub Pages existent

A GitHub > repositori existent > Settings > Pages, comprova que Source és **GitHub Actions**. Ja existeix el workflow `.github/workflows/pages.yml`. No creïs un altre repositori ni una altra web.

```powershell
git status --short
git add -- .github .gitignore src public scripts worker docs samples index.html package.json package-lock.json tsconfig.app.json tsconfig.json tsconfig.node.json vite.config.ts README.md LICENSE FASE-12-REV05.md PUBLICACIO-I-VALIDACIO.md INICIAR-THE-ARCHIVE-PROVA.bat
git diff --cached --stat
git diff --cached --name-status
```

Revisa que només hi hagi codi, assets i documentació. No hi ha d'haver còpies, llibres personals, `.env`, `.dev.vars`, tokens, bases de dades, `node_modules` ni `dist`. No continuïs si veus fitxers inesperats.

```powershell
git commit -m "Release The Archive V4.0.4"
git push origin main
```

Entra a Actions i espera que **Publish The Archive** finalitzi en verd, tant build com deploy. Obre la mateixa web de producció. Comprova al peu `The Archive · V4.0.4`. Si encara veus V3, tanca totes les pestanyes i PWA d'aquesta web, obre-la de nou i espera que el Service Worker actualitzi la versió. No facis «Clear site data» ni desinstal·lis l'app com a primera opció. En cas d'error al workflow, atura les proves de sincronització fins a corregir-lo.

## 6. Validació real entre dispositius

Fes servir PC A i mòbil B, amb la mateixa adreça de producció i el mateix compte Google. Hora automàtica als dos dispositius. Mantén les aplicacions visibles durant la sincronització. Evita editar la mateixa lectura simultàniament excepte a la prova de conflicte. Per validar que la informació surt realment del núvol, B pot ser un perfil normal nou o un dispositiu que no hagi importat còpies; no esborris les dades del perfil habitual. No importis la mateixa còpia als dos dispositius.

A cada canvi: torna a la biblioteca, Eines > Sincronitza ara a A, espera que acabi i faci constar l'estat correcte, després Eines > Sincronitza ara a B i verifica. Si hi ha molts llibres o sessions, deixa temps a les passades successives. No forcis clics repetits. Si el llibre era obert en B, tanca'l i reobre'l (no forcem un canvi de pàgina durant una lectura activa).

| Prova | Acció | Resultat esperat |
|---|---|---|
| 1. Catàleg | Obre al PC i mòbil. Utilitza un EPUB de prova que ja estigui al núvol o importa únicament al PC un dels exemples inclosos (si el vols conservar; esborrat global no disponible). | Mateix llibre amb portada/metadades inicials i sense duplicats. |
| 2. Fitxer | Obre el llibre al mòbil per primera vegada amb connexió. | El descarrega i el pot llegir; queda disponible localment. |
| 3. Lectura | Llegeix unes pàgines al PC i torna a la biblioteca. Sincronitza; reobre al mòbil. | Mateixa posició (el text de referència és més fiable que el número de pàgina, que depèn de mida i pantalla). |
| 4. Narració | Al mòbil, comença la narració, avança algunes frases, fes pausa o atura-la i torna a la biblioteca. Sincronitza i reobre al PC. | Reprèn des de la posició de narració desada. No cal que sigui la mateixa veu. |
| 5. Punt de llibre | Posa'l al PC, sincronitza, salta al punt al mòbil. Mou-lo o elimina'l al mòbil i sincronitza a la inversa. | El marcador visual correspon a la posició i reflecteix la modificació o eliminació. |
| 6. Organització | Al PC, assigna gènere, favorit, etiqueta i una estanteria personalitzada. | Al mòbil hi ha els mateixos valors. Reanomena i elimina l'estanteria de prova des del mòbil: desaparició al PC sense eliminar cap EPUB. |
| 7. Estat | Amb un llibre de prova encara pendent, comença a llegir-lo; després avança fins al final per comprovar l’estat Acabat. | Estat corresponent als dos dispositius després de sincronitzar. |
| 8. Estadístiques | Fes una sessió nova de 2–3 minuts i una mica de narració al mòbil; torna a la biblioteca i sincronitza. | Mateixa sessió al registre, mateixa durada registrada. No es duplica amb sincronitzacions repetides. |
| 9. Offline | Al mòbil amb EPUB descarregat, talla la connexió. Reobre l'app, llegeix i posa un marcador. Reconnecta i sincronitza. | Lectura i canvis locals persisteixen; el PC els rep. |
| 10. Conflicte | Amb un llibre de prova, desconnecta A i fes un canvi de posició; fes un canvi posterior a B, sincronitza B; reconnecta A. | Preval el darrer canvi real, no el progrés més alt ni el dispositiu que es connecta últim. |
| 11. Preferències locals | Canvia tema, lletra o veu al mòbil. | El PC conserva les seves preferències. |
| 12. Persistència | Tanca completament els dos navegadors, torna'ls a obrir i comprova dades i lectura. Si vols una prova especialment forta, entra amb un tercer perfil net normal. | Els canvis persisteixen i el perfil nou recupera el catàleg i els registres del núvol. |

## Què és compartit i què és local

Compartit: catàleg EPUB i fitxers elegibles fins a 20 MiB, posició/estat/progrés, posició de narració, un punt de llibre per EPUB, favorits, etiquetes, gènere, estanteries i sessions. El fitxer EPUB s'emmagatzema a Drive i es recupera sota demanda. La resta de dades compartides són a D1. La disponibilitat offline és per dispositiu. Les preferències de veu, tema, lletra, dreceres i configuració són locals. Els canvis manuals de títol/autor/portada/descripció d'un EPUB no es repliquen encara. L'eliminació global de llibres sincronitzats està protegida; no esborris un EPUB de Drive manualment per fer proves. Les llistes de tags i assignacions es resolen per última edició, no es fusionen automàticament quan hi ha conflicte.

## Acceptació i retorn a una versió anterior

V4.0.4 només es considera validada en producció quan A i B han completat les proves, no hi ha avisos de sincronització pendents inesperats, els totals inicials es conserven i la PWA es pot obrir offline després de preparar-la. Les proves automatitzades locals no utilitzen el compte real de Google i no poden substituir aquestes comprovacions. Si hi ha un problema visual greu, conserva el codi antic i consulta el desplegament anterior de GitHub. Si cal, es pot revertir el commit de release (`git revert`) després de revisar l'estat i tornar a fer push. No facis rollback destructiu de D1 ni restauris una còpia de biblioteca sense analitzar què s'ha sincronitzat després; podries perdre canvis nous. El Worker nou és compatible amb V3 per al catàleg d'organització antic.
