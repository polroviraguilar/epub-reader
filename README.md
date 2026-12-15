> **V3 — Private Library:** consulta [V3-LLEGEIX-ME.md](V3-LLEGEIX-ME.md) per a les instruccions de prova, GitHub Pages i estat real de la sincronització. La documentació següent correspon a la V2 original.

# Lector EPUB local

Aplicació web instal·lable per importar, organitzar i llegir EPUB sense servidor propi ni compte d’usuari. Els llibres, el progrés, els punts de llibre, les preferències i les estadístiques es desen a l’IndexedDB del navegador.

![Biblioteca del lector EPUB](docs/screenshots/biblioteca.png)

## Què inclou

La correspondència detallada amb cada punt del plec és a [`docs/COMPLIMENT-REQUISITS.md`](docs/COMPLIMENT-REQUISITS.md).


### Biblioteca

- Importació individual o múltiple d’EPUB.
- Importació mitjançant selector de fitxers o arrossegant i deixant anar.
- Visualització en graella o llista.
- Portada, títol, autor, percentatge i estat de lectura.
- Cerca per títol o autor.
- Ordenació per títol, autor, importació, última lectura o progrés.
- Classificació automàtica: no començat, en lectura o acabat.
- Favorits, etiquetes i col·leccions.
- Detecció de duplicats amb SHA-256.
- Edició manual de títol, autor, etiquetes, col·leccions i portada.
- Eliminació completa del llibre, les preferències específiques i les sessions associades.

### Lector

- EPUB 2 i EPUB 3 mitjançant EPUB.js.
- Vista paginada o desplaçament vertical continu.
- Pàgina anterior i següent.
- Navegació entre capítols i índex EPUB.
- Percentatge, barra de progrés i salt a un percentatge concret.
- Obertura ràpida del capítol: el mapa global de posicions es calcula en segon pla quan encara no existeix.
- Temps estimat per acabar el capítol, ajustat progressivament a la velocitat real de lectura de l'usuari.
- Restauració automàtica de l’última posició.
- Pantalla completa i mode de concentració.
- Un punt de llibre manual per llibre, independent de l’última posició automàtica.
- Cerca interna, llista de coincidències i navegació entre resultats.
- Selecció i còpia de text.
- Consulta al Viccionari i traducció del text seleccionat.

### Personalització

- Mida i família tipogràfica.
- Interlineat i marges laterals.
- Alineació esquerra, justificada, centrada o dreta.
- Tema clar, fosc o sèpia.
- Idioma de destinació de la traducció.
- Preferències globals o específiques per llibre.

### Lectura en veu alta

- Reproducció, pausa, continuació i aturada.
- Lectura del capítol actual i continuació automàtica al següent.
- Veu, velocitat, volum i to.
- Progrés de narració i posició desada.
- Cursor opcional per paraula, frase o paràgraf.
- Desplaçament automàtic per mantenir visible el fragment narrat.

### Estadístiques i dades

- Temps total i temps del dia.
- Historial de sessions i avanç de cada sessió.
- Data d’inici i finalització per llibre.
- Llibres acabats i ratxa de lectura.
- Temps escoltat amb la veu.
- Còpia ZIP amb llibres, portades, progrés, punts de llibre, preferències, col·leccions i estadístiques.
- Restauració idempotent: un EPUB existent recupera l’estat de la còpia sense duplicar el fitxer ni repetir sessions.
- Sol·licitud opcional d’emmagatzematge persistent al navegador.
- PWA amb memòria cau del JavaScript, CSS, manifest i icones per funcionar sense connexió.

## Requisits

- Node.js 20.19 o superior. Es recomana Node.js 22 LTS.
- npm, inclòs amb Node.js.
- Un navegador modern. Chromium, Edge, Firefox i Safari poden executar la part principal; la veu, les veus disponibles, el ressaltat exacte per paraula i la instal·lació PWA varien segons el navegador i el sistema operatiu.

## Posada en marxa, de zero a funcionant

### 1. Descomprimeix el projecte

Descomprimeix `lector-epub-pwa.zip` en una carpeta del teu ordinador.

### 2. Obre un terminal dins la carpeta

La carpeta correcta és la que conté `package.json`.

```bash
cd lector-epub-pwa
```

### 3. Instal·la exactament les dependències bloquejades

```bash
npm ci
```

`npm ci` utilitza `package-lock.json` i reprodueix les versions provades.

### Ús diari al teu PC, sense publicar res

Per llegir normalment no cal publicar l'aplicació. A Windows, fes doble clic a:

```text
INICIAR-LECTOR.bat
```

L'aplicació compila els canvis locals i s'obre sempre a `http://127.0.0.1:4173`. El port és estricte expressament: així el navegador reutilitza sempre el mateix origen d'IndexedDB i no apareix una biblioteca buida perquè Vite hagi saltat silenciosament a un altre port. En iniciar-se, l'aplicació també demana al navegador emmagatzematge persistent quan està disponible.

No es publica res a Internet: el servidor només escolta a `127.0.0.1`, és a dir, al mateix ordinador.

### 4. Arrenca el mode de desenvolupament

```bash
npm run dev
```

Obre al navegador l’adreça que mostra Vite, habitualment:

```text
http://127.0.0.1:5173
```

En desenvolupament, el service worker està desactivat expressament per evitar que una memòria cau antiga interfereixi amb els canvis de codi.

### 5. Prova la versió de producció i la PWA

Atura el servidor de desenvolupament amb `Ctrl+C` i executa:

```bash
npm run build
npm run preview
```

Obre l’adreça indicada, habitualment:

```text
http://127.0.0.1:4173
```

Aquesta és la modalitat correcta per comprovar instal·lació, memòria cau i ús sense connexió.

### 6. Instal·la-la com a aplicació

En navegadors basats en Chromium apareix el botó **Instal·la** quan el navegador considera que la PWA compleix els requisits. També es pot utilitzar l’opció d’instal·lació de la barra d’adreces.

A Safari d’iPhone o iPad, la instal·lació es fa des del menú de compartir amb **Afegeix a la pantalla d’inici**.

### 7. Importa un llibre de prova

A la carpeta `samples` hi ha dos fitxers originals preparats per validar les dues versions del format:

- `samples/el-far-de-les-paraules.epub`: EPUB 3.
- `samples/camins-de-paper-epub2.epub`: EPUB 2 amb índex NCX.

Prem **Importa EPUB**, selecciona tots dos fitxers alhora i obre qualsevol portada.

## Una advertència important sobre l’emmagatzematge

IndexedDB separa les dades per origen. Això vol dir que aquestes dues adreces tenen biblioteques independents:

```text
http://127.0.0.1:5173
http://127.0.0.1:4173
```

També són diferents `localhost`, `127.0.0.1`, un domini públic o un port diferent. Per a l’ús diari, mantén sempre la mateixa adreça i exporta còpies de seguretat periòdiques.

Esborrar les dades del lloc des de la configuració del navegador també elimina els EPUB locals. La còpia ZIP és la protecció principal davant aquest cas.

## Dreceres predeterminades

| Acció | Tecla |
|---|---|
| Pàgina següent | Fletxa dreta o Espai |
| Pàgina anterior | Fletxa esquerra |
| Desplaçament vertical | Fletxa amunt o avall |
| Afegeix, substitueix o elimina el punt de llibre | B |
| Cerca dins del llibre | F |
| Reprodueix o pausa la veu | P |
| Atura la veu | S |
| Activa o desactiva el cursor de lectura | C |
| Obre la personalització | M |
| Obre l’índex | I |
| Tanca un panell, el focus o la pantalla completa | Esc |
| Augmenta o redueix la lletra | + o - |
| Alterna clar, fosc i sèpia | D |

Totes aquestes accions es poden reassignar des de **Dreceres** a la biblioteca.

## Còpies de seguretat

### Exportar

1. Obre **Còpia**.
2. Prem **Exporta el fitxer ZIP**.
3. Desa el ZIP fora de la carpeta temporal de descàrregues.

El ZIP no està xifrat. Conté els EPUB i les dades de lectura; tracta’l com un arxiu privat.

### Restaurar

1. Obre **Còpia**.
2. Prem **Selecciona una còpia**.
3. Tria el ZIP exportat anteriorment.

Quan el hash d’un EPUB ja existeix, l’aplicació reutilitza el fitxer local i restaura el seu estat. Les sessions iguals no es tornen a inserir, de manera que repetir una importació no infla les estadístiques.

## Comprovacions del projecte

Executa la comprovació de tipus i la compilació de producció:

```bash
npm run check
```

També es poden executar separadament:

```bash
npm run typecheck
npm run build
```

Durant la preparació d’aquesta versió s’han comprovat:

- compilació TypeScript sense errors;
- construcció Vite de producció;
- auditoria npm amb 0 vulnerabilitats detectades;
- importació múltiple EPUB 2 i EPUB 3;
- extracció de portada, títol i autor;
- detecció de duplicats;
- edició de metadades, portada i col·lecció;
- índex EPUB 2 NCX i índex EPUB 3;
- vista paginada i vertical;
- fletxes de desplaçament vertical;
- cerca interna;
- punt de llibre separat de la posició automàtica;
- canvi de tema;
- exportació i restauració idempotent de còpies;
- restauració de posició, tema i punt de llibre;
- memòria cau PWA i recàrrega completa sense xarxa;
- disseny d’escriptori i mòbil.

## Estructura principal

```text
lector-epub-pwa/
├── public/
│   ├── icons/
│   ├── manifest.webmanifest
│   └── sw.js
├── samples/
│   ├── camins-de-paper-epub2.epub
│   └── el-far-de-les-paraules.epub
├── src/
│   ├── components/
│   ├── utils/
│   ├── App.tsx
│   ├── db.ts
│   ├── defaultSettings.ts
│   ├── main.tsx
│   ├── styles.css
│   └── types.ts
├── dist/
├── package.json
├── package-lock.json
└── vite.config.ts
```

## Desplegament

La carpeta `dist` és estàtica i es pot publicar en qualsevol allotjament HTTPS que serveixi l’aplicació des de l’arrel del domini.

La configuració actual utilitza rutes absolutes com `/sw.js`, `/manifest.webmanifest` i `/assets/...`. Per desplegar-la dins una subcarpeta, cal ajustar conjuntament:

- `base` a `vite.config.ts`;
- `start_url` i `scope` al manifest;
- les rutes de registre i precàrrega del service worker.

No publiquis només els fitxers de `src`: primer executa `npm run build` i publica el contingut de `dist`.

## Privadesa i limitacions conegudes

- L’aplicació no té backend i no envia la biblioteca a cap servidor.
- **Diccionari** obre el Viccionari en una pestanya externa.
- **Tradueix** obre Google Translate i inclou el text seleccionat a la consulta. Aquesta acció sí que abandona l’aplicació i requereix connexió.
- Les veus depenen de la Web Speech API del navegador i del sistema. Algunes veus funcionen sense xarxa i d’altres no.
- El ressaltat per paraula depèn dels esdeveniments `boundary` de la veu. Quan el navegador no els proporciona, s’utilitza un ressaltat de bloc com a alternativa.
- Els EPUB amb DRM o xifrat propietari no són compatibles.
- EPUB és un format molt ampli. S’han validat EPUB 2 i EPUB 3 estàndard, però un llibre mal format o amb extensions específiques pot no renderitzar-se perfectament.
- El funcionament PWA exigeix HTTPS o una adreça local com `localhost` o `127.0.0.1`.

## Captures

### Biblioteca en mòbil

![Biblioteca en mòbil](docs/screenshots/biblioteca-mobil.png)

### Lector en escriptori

![Lector en escriptori](docs/screenshots/lector.png)

### Lector en mòbil

![Lector en mòbil](docs/screenshots/lector-mobil.png)
