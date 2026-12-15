# Folio · EPUB Reader V3.1

## Estat d'aquesta entrega

Fase 02: base V3 i redisseny editorial Folio V3.1. Fase 03: configuracio de publicacio preparada; publicacio real pendent del propietari del compte GitHub. No s'ha implementat autenticacio ni sincronitzacio al nuvol. L'aplicacio es local, i ho indica a la navegacio i al peu de pagina. La fase 04 afegira OAuth. El Worker existent al compte Cloudflare no s'ha modificat: `worker/` nomes es un esquelet opcional per a una futura prova de connectivitat D1 (`GET /health`). No executar-ne el desplegament ara.

## 0. Protegir les dades V2

1. Obre la V2 habitual, al mateix navegador i adreca que utilitzes sempre.
2. A la capcalera, prem **Còpia** i exporta una copia completa. Guarda el ZIP de dades en un lloc privat. No el pugis a GitHub.
3. No eliminis V2, no esborris IndexedDB ni les dades del navegador. La base de dades continua tenint el mateix nom i esquema a V3.
4. No confonguis el ZIP de projecte amb el ZIP de copia de biblioteca. Els EPUB personals, progres i sessions son al navegador, no al codi font.

## 1. Prova local independent (Windows)

Extreu el paquet en una carpeta nova. Requereix Node.js 22 i connexio per instal·lar dependencies. Obre `INICIAR-V3-PROVA.bat` o executa des de l'arrel del projecte:

```powershell
npm ci
npm run dev -- --open
```

URL: `http://127.0.0.1:5173`. Si la V2 viu a 4173, aquesta prova te una base IndexedDB separada per origen. Importa els EPUB de prova de `samples/`. Si vols comprovar la migracio, al menu **Eines > Còpia de seguretat** restaura una copia de V2 en aquest origen de prova. Aquesta restauracio inclou preferencies locals, igual que V2; aixo NO vol dir que es sincronitzin al nuvol.

Per verificar la compilacio de produccio: `npm run check`. Per executar la PWA de produccio, sense reutilitzar l'origen V2, fes `npm run build` i `npm run preview -- --port 4174 --open`. La V2 i V3 poden compartir IndexedDB si obres exactament el mateix origen; per aixo recomanem la prova separada i la copia previa.

## 2. Publicar a GitHub Pages

1. Crea un repositori nou anomenat `epub-reader` (public si utilitzes GitHub Free i Pages no esta disponible per a repositoris privats al teu pla).
2. Puja el contingut de la carpeta `EPUB-Reader-V3` a l'arrel del repositori, inclosa `.github/workflows/pages.yml`. No pugis `node_modules`, `dist`, fitxers secrets ni llibres personals. Els dos EPUB sintetitzats de `samples` son fitxers de prova originals de la V2; son opcionals i no s'inclouen al build.
3. A Settings > Pages, tria GitHub Actions com a Source. A Actions, executa el workflow **Publish EPUB Reader** si no s'ha disparat automaticament (Run workflow, branca main).
4. Quan els jobs build i deploy acabin correctament, obre l'URL indicada per GitHub Pages. L'adreca prevista si el repositori es `epub-reader` i el propietari es `polroviraguilar` es `https://polroviraguilar.github.io/epub-reader/`. No es dona per existent encara.
5. Prova importacio EPUB, obrir llibre, progres, estadistiques, favorits, col·leccions i restauracio de copia. Entra a la web una primera vegada amb connexio; per provar offline, deixa que el service worker s'instal·li i comprova que el llibre ja sigui local.

El workflow calcula el base path real de Pages. El build genera un manifest de precache amb els chunks i recursos i una versio basada en el contingut. El service worker no neteja caches d'altres aplicacions ni guarda respostes de l'API privada. En una actualitzacio, tanca les pestanyes anteriors per permetre que s'activi el nou service worker.

## 3. Fases futures

- OAuth Google: autoritzar l'origen definitiu si cal, implementar intercanvi de codi al Worker, estat/PKCE, sessions i restriccio al compte autoritzat. No posar el secret al frontend; ja esta al Worker.
- Biblioteca privada: Google Drive API amb `drive.file`, descàrrega sota demanda; D1 per metadades i sessions.
- Sincronitzacio de progres CFI, estat, favorits, col·leccions, etiquetes i marcadors; resolucio de conflictes i estadistiques acumulatives sense duplicats.
- Preferencies visuals, veu i velocitat queden locals.
- Provar l'autenticacio i sincronitzacio entre dispositius abans d'utilitzar la V3 com a lector principal. Revisar el mode de proves OAuth (tokens de renovacio de curta durada) abans de produccio.

## 4. Validacio d'aquesta entrega

TypeScript: `tsc -b --pretty false` superat amb les dependencies originals. La compilacio Vite no s'ha pogut executar en l'entorn de generacio: les dependencies natives del ZIP eren de Windows i no hi havia acces al registre npm per instal·lar les de Linux. La prova visual automatica amb Chromium tambe ha quedat bloquejada per la politica de navegacio de l'entorn. Cal validar build, UI i PWA en el teu ordinador i/o GitHub Actions; no s'han verificat encara ni OAuth ni desplegament real.

La documentacio original `README.md` i les captures de `docs/screenshots` descriuen V2; es conserven com a referencia historica i no son captures de V3.
