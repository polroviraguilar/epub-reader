# Folio V3.1 — Fase 09: lectura offline i conflictes

Paquet incremental sobre la fase 08 validada. Copia `src/`, `scripts/`, `worker/tests/` i aquest document sobre l'arrel V3. No inclou credencials, `wrangler.jsonc`, fitxers EPUB, dades personals, `node_modules` ni `dist`. No hi ha canvis al Worker de producció ni a l'esquema D1 o Dexie.

## Què canvia

- Nova secció **Sense connexió** a la biblioteca: filtra els EPUB que ja es troben al dispositiu. Cada llibre indica «Disponible offline», «Al núvol» o «Descarregant…». Es conserva el mecanisme de descàrrega en obrir un EPUB.
- Descàrrega explícita des del menú del llibre (graella) o la icona de descàrrega (llista). Es comproven la mida i SHA-256 abans de desar; una descàrrega interrompuda, corrupta o amb sessió canviada no reemplaça la còpia local. Les peticions simultànies del mateix llibre comparteixen descàrrega.
- No s'esborren còpies locals automàticament ni s'introdueix cap mecanisme d'eliminació global. Les descàrregues queden a IndexedDB, no a la memòria cau del service worker.
- Coordinador compartit de biblioteca, progrés, narració, organització i estadístiques: una passada integral a la vegada, nova passada quan hi ha canvis mentre una altra està en curs, reintents en reconnectar i en tornar a l'app. Els canvis pendents són les dades locals persistides, no una cua volàtil.
- Si una passada acaba amb errors, els reintents automàtics de la passada integral esperen 10, 20, 40, 80, 160 i fins a 300 segons. Si encara queden lots vàlids, s'intenta una altra passada als 3 segons. La sincronització manual i els canvis de connexió o compte poden anticipar-la. En repòs es comprova cada 60 segons; la passada integral no s'inicia en segon pla si la pestanya està oculta.
- Progrés del llibre obert: sincronització ràpida independent de la passada integral amb reintents i nova passada si hi ha accions durant una petició. L'obertura d'un EPUB local no espera més d'1,5 segons la consulta de progrés al núvol; si la resposta arriba després, no canvia la pàgina en directe.
- Quan hi ha una posició de lectura o narració més recent en un altre dispositiu, s'avisa al lector sense reposicionar-lo. Torna a la biblioteca, sincronitza i reobre el llibre per reprendre la posició remota. Si continues llegint, una nova acció real de lectura/narració té la seva pròpia marca temporal, posterior a la marca remota observada. Les dues posicions es resolen independentment.
- Estadístiques: persisteix el checkpoint en ocultar la pestanya o sortir de la pàgina, a més del desament periòdic i de la sortida normal. Els IDs de sessió continuen sent idempotents, i una sessió antiga no substitueix una sessió amb més durada o una sessió tancada igual de llarga. Màxim 30 sessions pujades per passada.
- Respostes de l'API: temporitzador actiu fins que es rep el cos complet; 8 segons per al progrés, 20 segons per a catàlegs i metadades i 120 segons per a transferències EPUB. Validació addicional de catàlegs, sessions i sessió OAuth capturada.
- La versió de precache també es calcula a partir del codi del service worker, de manera que una futura modificació del mateix worker invalida la memòria cau del build correctament.

## Conflictes i límits

- L'última acció real de cada camp preval segons la marca temporal i l'identificador; no preval el dispositiu que s'ha connectat en darrer lloc ni el percentatge més alt. Una acció de retrocedir és vàlida si és l'última.
- El lector no força un salt de pàgina mentre llegeixes. L'avís pot requerir la següent consulta periòdica (15 segons habitualment) per detectar un canvi remot. Si s'ha obert en mode concentració, l'avís és visible en sortir d'aquest mode.
- Com a la fase 08, les etiquetes i assignacions es resolen per llista completa; no es fusionen automàticament edicions contradictòries de la mateixa llista ni col·leccions homònimes creades independentment. Els tombstones continuen impedint restaurar col·leccions eliminades.
- Mantén els dispositius amb hora automàtica. No es pot reconstruir l'ordre real de lectures completament desconnectades amb rellotges discrepants. Recomanem una sola instància activa per navegador/dispositiu.
- Cal haver obert la versió publicada de Folio com a mínim una vegada amb connexió perquè el service worker instal·li la memòria cau. El primer desplegament o actualització pot requerir tancar totes les pestanyes i reobrir. Un llibre només al núvol no es pot llegir offline fins que s'ha descarregat. Instal·lar el PWA és opcional si el navegador suporta service workers.
- No es garanteix una sincronització amb l'app completament tancada, ni un darrer checkpoint si el sistema finalitza el procés abans que IndexedDB el pugui escriure. Les dades locals pendents es recuperen en reobrir amb connexió. L'emmagatzematge persistent depèn del navegador i de l'espai disponible; no esborris dades del lloc. Les veus TTS que depenen del proveïdor o de la xarxa poden fallar offline, però la lectura visual local continua disponible.
- Es manté el límit provisional de 20 MiB per EPUB sincronitzat, un únic compte privat, marcadors existents i preferències locals. Els títols/autors/portades editats manualment continuen locals, igual que a la fase 08. No s'importa encara la còpia V2.

## Desplegament (PowerShell)

1. Conserva una còpia del projecte i de la biblioteca antiga. No eliminis dades del navegador.
2. Descomprimeix el ZIP sobre l'arrel de V3 i accepta substituir els fitxers que coincideixin. Comprova que els fitxers quedin a `V3/src`, `V3/scripts` i `V3/worker/tests`, no dins una subcarpeta addicional.
3. Des de l'arrel:

```powershell
npm run check
node --test worker/tests/auth.test.mjs worker/tests/library.test.mjs worker/tests/progress.test.mjs worker/tests/progress-model.test.mjs worker/tests/stats.test.mjs worker/tests/organization.test.mjs worker/tests/organization-model.test.mjs worker/tests/offline-sync.test.mjs
```

S'han superat la compilació TypeScript/Vite, generació de la precache PWA i 40 proves Node. Addicionalment, una prova temporal del codi client real amb Dexie + fake IndexedDB i HTTP simulat ha comprovat integritat, interrupció i canvi de sessió en descàrrega, desduplicació, lectura offline de l'EPUB guardat, protecció de la posició activa, resposta tardana, marca posterior a un conflicte i estadístiques idempotents. La prova del service worker usa un entorn simulat. No s'ha provat amb el compte real de Google ni s'ha desplegat.

4. No cal executar Wrangler, aplicar migracions ni desplegar el backend. Els endpoints i contractes de producció no canvien.
5. Publica el frontend:

```powershell
git add src scripts/precache.mjs worker/tests/offline-sync.test.mjs FASE-09.md
git status
git commit -m "Phase 09 - Offline reading and sync resilience"
git push
```

Espera que GitHub Pages acabi. Tanca totes les pestanyes/finestres de Folio de cada dispositiu i torna a obrir el lector. Comprova el menú nou.

## Validació real

Usa un llibre de prova existent, no la biblioteca V2 sencera.

1. **Descàrrega prèvia.** A B, tria un llibre que apareix «Al núvol» i obre les seves opcions > «Descarrega per llegir offline». Ha d'aparèixer «Disponible offline» i a la secció Sense connexió, sense haver d'obrir-lo abans.
2. **Offline real.** Amb la versió nova ja carregada, activa el mode avió o desconnecta la xarxa. Tanca i torna a obrir Folio. Obre el llibre descarregat, avança unes pàgines, marca un favorit o punt de llibre i llegeix durant almenys 30 segons. Torna a la biblioteca. Comprova que el progrés, la selecció i les estadístiques queden localment.
3. **Llibre només al núvol.** Sense connexió, prova un EPUB no descarregat. Ha de mostrar un error recuperable, no perdre el llibre. Torna a la biblioteca.
4. **Reconnexió.** Recupera la connexió i espera la sincronització o prem «Sincronitza ara». A A sincronitza i comprova el progrés, favorits/marcador i sessió de lectura de B. El temps no s'ha de duplicar en tornar a sincronitzar.
5. **Conflicte amb lector actiu.** A obre un llibre i deixa'l quiet. A B obre el mateix llibre i avança; torna a la biblioteca i sincronitza. A ha de mantenir la pàgina i mostrar l'avís en detectar la posició remota. Torna a la biblioteca d'A, sincronitza i reobre: ha de recuperar la posició de B. Repeteix la prova avançant voluntàriament a A després de l'avís, i comprova que aquesta nova acció posterior és la que queda al núvol.
6. **Conflicte offline.** Desconnecta A, avança al llibre i torna a la biblioteca. Després, amb B connectat, avança o retrocedeix voluntàriament més tard i sincronitza. Reconnecta A i sincronitza. Ha de prevaldre l'acció més recent, encara que B hagi retrocedit.
7. **Regressió.** Canvia la velocitat o la veu en un dispositiu: no s'ha de transmetre a l'altre. Comprova l'organització i estadístiques de les fases 07 i 08.

Quan aquestes proves siguin correctes, valida la fase 09. La fase 10 serà la migració controlada de la biblioteca V2.
