# Folio V3.1 · Fase 06 — Progrés de lectura al núvol

Actualització incremental sobre la fase 05. No és un projecte independent.
No inclou credencials, llibres personals, bases de dades ni dependències.

## Abast

- Punt de lectura EPUB CFI, percentatge (0–1), estat, inici/finalització i última lectura.
- Posició de narració per capítol, bloc i caràcter, independent del punt visual.
- Identitat dels llibres basada en SHA-256, independent de l'identificador local.
- Persistència local a IndexedDB i sincronització automàtica amb D1. No es fan còpies
  de l'EPUB a D1 ni s'envia el progrés a Google Drive.
- Pujada aproximadament 1,8 s després de desar un canvi mentre el llibre està obert;
  reintents cada 15 s, en recuperar connexió, en tornar al primer pla i en tornar
  a la biblioteca. L'enviament en tancar la pestanya és de millor esforç.
- En obrir un llibre sincronitzat, consulta del progrés abans d'inicialitzar EPUB.js.
  Si la consulta falla, es pot continuar amb la còpia local descarregada.
- Sense canvis al disseny principal, preferències, estadístiques, favorits,
  col·leccions, etiquetes o marcadors. Aquestes dades es mantenen locals en aquesta fase.
- El bloqueig d'eliminació global de la fase 05 continua vigent.

## Model de conflictes

Cada canvi de lectura i narració té una marca temporal de l'acció i un ID únic.
D1 aplica el canvi si és més recent que el desat, amb desempat determinista per ID.
La comparació no es basa en el percentatge: tornar enrere de manera intencionada
és una acció vàlida. Un reintent conserva el temps original. Un llibre buit no
sobreposa una lectura existent. La posició de narració s'ordena separadament.
La restauració del CFI o els recalculs de disseny no s'han de considerar una nova
lectura. Les esmenes de percentatge/confirmació de final mantenen el temps de
l'acció original. La navegació real queda registrada localment de seguida.

Si un altre dispositiu avança mentre el llibre està obert, no es mou la pàgina
sota el lector. Es mostra un avís; cal tornar a la biblioteca i reobrir-lo per
reprendre el punt remot. Si es continua navegant, els canvis reals posteriors
poden convertir-se en el nou punt compartit. Les hores dels dispositius han
 d'estar sincronitzades automàticament; no es resolen automàticament tots els
conflictes simultanis quan els rellotges són incorrectes. D1 rebutja dates
excessivament futures (més de 5 minuts). La resolució de conflictes més avançada
correspon a la fase 09. La posició visual a la pàgina pot variar una mica amb
la mida del text o de la pantalla; el CFI és la referència de contingut.

La còpia de seguretat antiga es pot importar; en llibres duplicats es protegeixen
les posicions que tenen marques de canvi més recents. Els altres camps i les
sessions mantenen el comportament existent de l'importador. No importis encara
la biblioteca original: cal completar estadístiques i metadades compartides.

## Pas 6.1 — Actualitzar el projecte

Descomprimeix l'arxiu en una carpeta temporal i copia el contingut a l'arrel
existent de V3 (on són package.json i .git). Accepta les substitucions. No eliminis
la carpeta .git, els fitxers no inclosos, ni la biblioteca local del navegador.

## Pas 6.2 — Validar

A PowerShell, dins de V3:

```powershell
npm run check
node --test worker/tests/auth.test.mjs worker/tests/library.test.mjs worker/tests/progress.test.mjs worker/tests/progress-model.test.mjs
```

Resultat de referència: 24 proves, 24 pass, 0 fail. TypeScript ha passat a
l'entorn de desenvolupament; la compilació Vite no s'ha pogut completar allà
per manca de la dependència nativa @rollup/rollup-linux-x64-gnu. Les proves de
fase 06 inclouen el Worker real amb SQLite i el model TypeScript del frontend;
no substitueixen una prova real del lector EPUB.js amb dos dispositius.

## Pas 6.3 — Migrar D1

```powershell
npx --yes wrangler@4 d1 migrations apply epub-reader-db --remote --config worker/wrangler.jsonc
```

Confirma només si la base de dades és epub-reader-db. S'aplicarà
`0003_progress.sql`, que crea `library_progress`. No modifica ni elimina cap de
les taules o llibres existents. No cal crear taules manualment.

## Pas 6.4 — Actualitzar el Worker

```powershell
npx --yes wrangler@4 deploy --config worker/wrangler.jsonc --keep-vars
```

Comprova https://epub-reader-api.proviraguilar.workers.dev/health (ha de retornar
`{"ok":true}`). Això és una comprovació bàsica del backend, no una prova de
sincronització del progrés. No cal canviar secrets ni l'OAuth.

## Pas 6.5 — Publicar el frontend

```powershell
git add src worker FASE-06.md
git status
git commit -m "Phase 06 - Cross-device reading progress"
git push
```

No afegeixis còpies de seguretat, EPUB personals ni credencials. Verifica que
GitHub Actions finalitza correctament. Obre Folio de nou a tots els dispositius
perquè la PWA carregui la nova versió. No esborris IndexedDB.

## Pas 6.6 — Proves reals

Utilitza el llibre de mostra ja sincronitzat de la fase 05.

1. Dispositiu A: obre'l, passa diverses pàgines (o ves al 35% amb el control de
   progrés quan estigui disponible), torna a biblioteca i prem Sincronitza ara.
   Comprova l'estat «Biblioteca i progrés al núvol».
2. Dispositiu B (un altre perfil/navegador o el mòbil): inicia sessió, sincronitza,
   comprova el percentatge a la biblioteca i obre el llibre. Ha de reprendre
   el mateix fragment, encara que la paginació variï per mida de pantalla.
3. Dispositiu B: avança i torna a la biblioteca, sincronitza; al dispositiu A
   tanca el llibre si estava obert i torna'l a obrir. Ha de reprendre el punt nou.
4. Torna a una pàgina anterior intencionadament al dispositiu B i sincronitza.
   Comprova que A torna també a aquest punt anterior; no s'ha d'imposar el
   percentatge més gran.
5. Amb un llibre descarregat, prova de llegir sense Internet, reconnectar i
   sincronitzar. La posició es conserva localment fins que pot sincronitzar-se.
   Prova també un canvi offline antic seguit d'una lectura més recent en línia
   en un altre dispositiu: ha de prevaldre la lectura més recent si els rellotges
   són correctes.
6. Opcional: prova la narració (pausa després d'un fragment), sincronitza i comprova
   el punt de represa a l'altre dispositiu. La veu i velocitat són locals; la
   disponibilitat de veu depèn del navegador.

Encara no s'ha validat la fase 06 en el servidor real ni a l'iPhone. Si apareix
un error, copia el missatge de Folio o el resultat de les proves. No enviïs
cap capçalera Authorization ni cap token. Mantén la còpia original intacta.
