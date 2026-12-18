# Folio · Fase 04 — Autenticació amb Google

## Què conté aquesta actualització

Aquest paquet és incremental respecte de Folio V3.1. Copia els fitxers complets als mateixos camins de l'arrel del repositori que ja tens a GitHub (`package.json`). No és un projecte independent. Conserva `.git`, les dependències i la resta de fitxers existents. No canvia IndexedDB, els EPUB, el motor de lectura, les estadístiques ni les preferències. No importis encara la còpia personal.

S'ha afegit un botó de compte discret a la capçalera de la biblioteca. Permet iniciar sessió amb Google i tancar-la. Sense compte pots seguir llegint en local. La sincronització de dades, la renovació efectiva dels tokens per fer peticions a Drive i la migració definitiva pertanyen a les fases posteriors.

La configuració del paquet assumeix:

- Frontend: `https://polroviraguilar.github.io/epub-reader/`.
- API: `https://epub-reader-api.proviraguilar.workers.dev`.
- Worker: `epub-reader-api`.
- D1: `epub-reader-db`, vinculació `DB`.
- OAuth: client web existent, redirecció `https://epub-reader-api.proviraguilar.workers.dev/auth/google/callback`.

Si l'adreça real de GitHub Pages difereix, cal canviar `FRONTEND_URLS` a `worker/wrangler.jsonc` abans de desplegar. L'API es defineix a `src/cloud/auth.ts`. No cal afegir un client secret a GitHub, ni un fitxer `.env` al frontend.

## 1. Copiar els fitxers i validar el projecte

Descomprimeix el ZIP d'aquesta fase **fora** del repositori. Copia les carpetes `src`, `worker` i els fitxers `.gitignore`, `FASE-04.md` a l'arrel del teu repositori Folio existent. Accepta la substitució dels fitxers coincidents. No substitueixis tota la carpeta del projecte ni eliminis la carpeta `.git`.

Obre PowerShell a l'arrel on hi ha `package.json`. Amb Node.js 22:

```powershell
npm run check
node --test worker/tests/auth.test.mjs
```

Si falta alguna dependència frontend, fes `npm ci` abans. El test de backend utilitza SQLite local i simula les respostes de Google; no consulta el teu compte ni desplega res. Node 22 pot mostrar un avís experimental de `node:sqlite`.

## 2. Crear el secret de xifrat

Genera una clau aleatòria de 32 bytes al teu PC:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

A Cloudflare > Compute > Workers & Pages > **epub-reader-api** > Settings > Variables and secrets, afegeix en Production:

- Key: `TOKEN_ENCRYPTION_KEY`
- Value: el resultat de la comanda anterior, 43 caràcters.
- Secret: marcat.

Desa i desplega la variable. Guarda la clau en un gestor de contrasenyes o còpia segura. No l'enviïs al xat, no la pugis a GitHub i no la regeneris en cada desplegament: el token de renovació xifrat a D1 dependrà d'aquesta clau. Les quatre variables prèvies (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `ALLOWED_EMAIL`) es mantenen.

## 3. Aplicar la migració D1 i desplegar el Worker

A PowerShell, des de l'arrel del repositori, executa una comanda cada vegada:

```powershell
npx --yes wrangler@4 login
npx --yes wrangler@4 whoami
npx --yes wrangler@4 d1 migrations apply epub-reader-db --remote --config worker/wrangler.jsonc
npx --yes wrangler@4 deploy --config worker/wrangler.jsonc --keep-vars
```

Wrangler obrirà el navegador per autoritzar el teu compte de Cloudflare. Comprova que el compte i l'aplicació són els correctes. La migració només crea les quatre taules `auth_users`, `auth_flows`, `auth_grants` i `auth_sessions` i els seus índexs. Confirma la migració de **epub-reader-db** quan t'ho pregunti. La configuració de Wrangler només apunta al Worker `epub-reader-api` i a la seva D1 existent. `--keep-vars` preserva les variables configurades al tauler; els secrets es mantenen. No acceptis cap actualització a un pla de pagament.

Obre `https://epub-reader-api.proviraguilar.workers.dev/health`. Resultat esperat:

```json
{"ok":true}
```

Això comprova que el codi nou és al Worker, les variables necessàries hi són i es pot consultar la taula d'autenticació. No és encara una prova real de Google OAuth o de Drive.

## 4. Publicar l'actualització del frontend

Des de l'arrel del repositori:

```powershell
git add .gitignore FASE-04.md src worker
git status
```

Comprova que no hi apareguin credencials, llibres personals ni còpies de seguretat. Després:

```powershell
git commit -m "Phase 04 - Private Google authentication"
git push
```

El workflow de GitHub Pages existent compilarà i publicarà l'actualització. En acabar, obre Folio. Si no apareix el nou botó de compte, tanca totes les pestanyes i finestres PWA de Folio i reobre'l amb connexió. El Service Worker anterior no s'activa immediatament si hi ha finestres que encara l'utilitzen. No esborris les dades del lloc ni IndexedDB.

## 5. Validar l'autenticació

1. Obre Folio a `https://polroviraguilar.github.io/epub-reader/` en una pestanya normal de Chrome, amb connexió.
2. Prem el botó circular de compte/núvol de la capçalera i **Continua amb Google**.
3. Selecciona l'únic compte autoritzat. En mode de proves, pot aparèixer un avís de Google sobre l'aplicació; comprova que el nom i els permisos corresponen al nostre projecte. Si l'has creat tu i és el teu projecte, segueix la pantalla d'autorització. Concedeix l'accés als fitxers gestionats per Folio (`drive.file`), no a tota la unitat.
4. En tornar a Folio, obre el botó de compte. Ha de mostrar el teu nom, correu i `Sessió verificada amb Google`.
5. Recarrega la pàgina. El compte ha de continuar connectat. Tanca sessió i comprova que el botó deixa de mostrar el compte. Torna a iniciar sessió.
6. Si vols provar amb un altre compte, el mode de proves de Google o el nostre backend han de denegar-lo. No afegeixis altres usuaris de prova.
7. Fes la mateixa prova al navegador del mòbil. La PWA instal·lada a iOS pot necessitar una adaptació si el retorn de Google obre una pestanya amb emmagatzematge de sessió diferent. Ho validarem abans de tancar l'autenticació multidispositiu.

En mode de proves, Google pot fer caducar els refresh tokens després de 7 dies quan es demanen permisos de Drive. Mantenim el mode actual durant les proves; revisarem el pas a producció abans de la sincronització definitiva.

## Seguretat i límits

- El flux de Google és server-side, amb `state` d'un sol ús i PKCE. La verificació de l'usuari es fa directament amb Google, i el backend compara l'email verificat amb `ALLOWED_EMAIL`.
- El token de renovació de Google queda xifrat amb AES-GCM a D1. Ni el token de Google ni les claus privades s'envien al navegador.
- El navegador rep un identificador de sessió aleatori, amb caducitat de 30 dies i revocació al servidor. D1 només conserva el hash de la sessió. El navegador desa aquest identificador a `localStorage` per no dependre de cookies de tercers, que poden estar bloquejades entre GitHub Pages i Cloudflare. La redirecció conté només un codi temporal, d'un sol ús i lligat al verificador de la pestanya.
- Els projectes GitHub Pages que comparteixin exactament `https://polroviraguilar.github.io` comparteixen origen de navegador. Els scripts d'altres projectes en aquest mateix origen poden tenir accés al seu emmagatzematge local. Mantén només codi de confiança en aquest origen; una separació amb un origen web exclusiu seria preferible si mai hi publiques codi no fiable.
- Tancar sessió revoca la sessió Folio actual, però no elimina dades locals ni revoca el permís de Google Drive del projecte. La pantalla de compte distingeix autenticació i sincronització. Les preferències continuen locals.
- Aquesta actualització no utilitza R2 ni activa serveis de pagament. Continua subjecta a les quotes dels plans gratuïts.

## Validacions d'aquesta entrega

- TypeScript del frontend: superat.
- Sintaxi del Worker: superada.
- Proves locals d'integració amb SQLite i respostes Google simulades: superades. Inclouen restricció CORS i de retorn, compte denegat, `state` i codi d'un sol ús, PKCE, permís Drive necessari, xifrat del token, caducitat i revocació de sessió.
- Compilació real de Vite en aquest entorn: no validada, per les dependències natives de Windows del projecte original. Cal fer `npm run check` al teu PC i comprovar GitHub Actions.
- Autenticació real contra Google/Cloudflare, funcionament visual i PWA iOS: pendents de prova amb el teu entorn. El backend encara no s'ha desplegat per aquesta actualització.
