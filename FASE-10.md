# Folio V3.1 — Fase 10: migració controlada de V2

Paquet incremental sobre la fase 09 validada. Copia `src/`, `worker/tests/` i aquest document sobre l'arrel V3. No inclou dades personals, EPUB, cap còpia real de la biblioteca, credencials, `wrangler.jsonc`, dist ni node_modules. No cal modificar Cloudflare, D1, Google OAuth ni l'esquema IndexedDB. No hi ha dependències noves.

## Què s'ha implementat

- Importació en dues etapes: analitzar sense escriure la base de dades, previsualitzar i confirmar explícitament.
- Compatible amb el manifest `lector-epub-local-backup`, versió 1, de V2 i de Folio. Comprova l'estructura del manifest, les referències entre llibres i sessions, la mida i SHA-256 de cada EPUB i que sigui un ZIP amb `META-INF/container.xml`. Si hi ha una còpia incompleta o corrupta, no s'importa res. No es verifica que totes les pàgines es representin visualment amb EPUB.js.
- Informa de llibres nous i duplicats per hash, fitxers del núvol recuperables, fitxers locals que cal reparar, col·leccions, sessions, temps de lectura, espai addicional estimat, conflictes de posicions i casos que no es podran sincronitzar.
- Una coincidència de hash no duplica el llibre. Si el fitxer ja existeix i és vàlid, es conserva; si falta o s'ha detectat corrupció, es restaura amb els bytes verificats de la còpia.
- No sobreescriu títol, autor ni portada existents en un duplicat (només completa portada absent). Manté el mapa de posicions i la velocitat de lectura existents o completa els que falten.
- El progrés i la narració es comparen independentment per les marques temporals originals. En igualtat preval el registre V3 existent. No s'inventa una nova data d'acció durant la importació.
- Els favorits, les etiquetes, les col·leccions i els punts de llibre antics inicialitzen els camps sense registre; una acció explícita de V3 preval sobre una dada V2 sense marca temporal. Es preserven tombstones i col·leccions reanomenades. Les dades modernes també poden recuperar esdeveniments d'organització amb marca temporal.
- Les sessions antigues es relacionen amb el llibre correcte per hash, sense duplicar-les. Un checkpoint més complet d'una sessió existent l'actualitza. Si un identificador està ocupat per una sessió diferent, el nou identificador derivat és estable en reimportacions.
- Les preferències V3 del dispositiu es mantenen per defecte. Marca explícitament «Restaura també les preferències de la còpia» si vols recuperar la configuració V2 d'aquest dispositiu; la config no se sincronitza entre dispositius.
- Pausa el coordinador de sincronització en analitzar la còpia, espera que acabi una passada anterior abans de confirmar i manté la pausa fins que es tanqui la finestra. Això és local a aquesta instància; tanca les altres instàncies. Recomanem fer la importació de producció sense connexió per revisar-la abans de pujar-la.
- La importació completa és una transacció d'IndexedDB, incloent organització, llibres, sessions i preferències opcionals. Si hi ha un error durant l'escriptura, no es deixa una migració parcial.
- Els EPUB de més de 20 MiB es conserven localment. La biblioteca informa de la quantitat exclosa sense retardar la sincronització dels altres llibres per errors repetits. No s'ha ampliat el límit del servidor.
- Generar una còpia nova també valida mida i SHA-256 dels EPUB per evitar una còpia incorrecta.

## Abans de començar

1. Obre la V2 original al navegador i origen habituals. Si has continuat llegint després de la còpia que tens, exporta una còpia V2 actualitzada. Guarda les dues còpies en carpetes privades i verifica que existeixen. **No les posis dins el repositori Git**.
2. A V3, sincronitza els dispositius, espera que acabi, torna a la biblioteca i exporta una còpia de seguretat de V3 des d'Eines > Còpia de seguretat. Aquesta còpia pot requerir descarregar EPUB encara només al núvol.
3. No desinstal·lis V2, no esborris IndexedDB, ni esborris les carpetes de Drive. Conserva també una còpia del projecte de codi. La còpia ZIP de dades no està xifrada.
4. Si hi ha altres dispositius llegint, torna a la biblioteca, sincronitza i tanca les instàncies abans de migrar.

## Instal·lació del codi i prova aïllada

Descomprimeix el paquet incremental a l'arrel de V3, acceptant substituir fitxers. Des de PowerShell:

```powershell
npm run check
node --test worker/tests/auth.test.mjs worker/tests/library.test.mjs worker/tests/progress.test.mjs worker/tests/progress-model.test.mjs worker/tests/stats.test.mjs worker/tests/organization.test.mjs worker/tests/organization-model.test.mjs worker/tests/offline-sync.test.mjs worker/tests/migration-model.test.mjs
```

45 proves automàtiques superades, TypeScript, Vite i PWA compilats. Addicionalment s'ha executat una prova temporal del codi real amb Dexie, una implementació simulada d'IndexedDB i els dos EPUB reals de mostra, incloent còpia V2 simulada, previsualització sense escriptura, corrompuda/referències absents, reimportació, duplicats i preferències, recuperació i reparació de bytes, conflictes posteriors a la previsualització, rollback de transacció i exportació/restauració V3. No s'han afegit dependències per a la prova temporal.

1. Inicia en un origen local diferent de la V2 i de la producció:

```powershell
npm run preview -- --host 127.0.0.1 --port 4187 --strictPort
```

2. Obre `http://127.0.0.1:4187/`. Assegura't que és una biblioteca de prova buida. Si el port ja conté dades d'una prova anterior, utilitza un altre port lliure; no esborris dades.
3. **No iniciïs sessió amb Google** en aquesta prova. Cap dada ha d'anar al núvol.
4. Eines > Còpia de seguretat > Selecciona una còpia. Tria el ZIP real de V2. Espera la previsualització. Comprova els recomptes i el temps de lectura amb la V2. Si hi ha un error, no continuïs; copia el missatge per diagnosticar-lo. No cal compartir els EPUB privats.
5. Prem Confirma la importació. Revisa el resultat. Comprova dos o tres llibres amb lectura en curs, els marcadors, col·leccions i estadístiques. Si vols les preferències V2, marca la casella abans de confirmar.
6. Importa una segona vegada la mateixa còpia. Ha d'indicar 0 llibres nous i 0 sessions noves si no has introduït noves dades. La biblioteca de prova conserva el que hagis fet posteriorment a la primera importació.
7. Atura el servidor amb Ctrl+C.

## Publicació del frontend

La fase no necessita migracions o desplegaments del Worker.

```powershell
git add src worker/tests/offline-sync.test.mjs worker/tests/migration-model.test.mjs FASE-10.md
git status
git commit -m "Phase 10 - Verified V2 library migration"
git push
```

Comprova especialment que cap ZIP de dades, EPUB personal ni secrets aparegui a `git status`. Espera GitHub Pages. Tanca totes les pestanyes i finestres PWA de Folio i obre la versió nova amb connexió.

## Migració definitiva

1. En un únic dispositiu principal, obre [Folio publicat](https://polroviraguilar.github.io/epub-reader/), verifica que la sessió és la correcta, sincronitza i deixa que acabi. Conserva una còpia V3 completa abans de migrar.
2. Desconnecta la xarxa del dispositiu principal, amb Folio ja carregat. La importació de ZIP és local i funciona sense connexió.
3. Eines > Còpia de seguretat > Selecciona una còpia. Selecciona la V2 original (no el ZIP de codi). Revisa la previsualització: llibres nous, coincidències per hash, possibles conflictes, sessions, espai i EPUB només locals. Si tot és correcte, confirma.
4. En el resum, comprova els llibres i sessions nous. Si V3 ja tenia llibres/sessions, el total final serà la combinació, no necessàriament el total V2. Tanca la finestra. Encara offline, comprova lectura, progrés, portades, col·leccions, punts de llibre i estadístiques. Evita modificar el progrés dels llibres que utilitzes per comparar si no vols que esdevingui la nova acció més recent.
5. Recupera la connexió. Prem Sincronitza ara i deixa Folio obert, visible i amb xarxa. Es pugen fins a 5 EPUB per passada i fins a 30 sessions per passada; un volum gran pot requerir diverses passades. No cal fer clic repetidament.
6. A l'altre dispositiu, obre Folio amb el mateix compte i prem Sincronitza ara. **No importis la còpia V2 també allí**. Els llibres elegibles i les dades compartides es recuperen del núvol; els EPUB es descarreguen en obrir-los o manualment.
7. Comprova la quantitat de llibres, dos o tres posicions de lectura/narració, favorits, col·leccions i estadístiques (inclòs el temps acumulat). Les preferències són locals. Si hi ha EPUB >20 MiB, sessions no vàlides per al servidor o organització fora del contracte, revisa l'avís abans de validar la migració.
8. Una vegada tot verificat, exporta una còpia V3 completa nova i conserva les còpies prèvies. No eliminis V2 encara.

## Decisions i límits

- L'origen local i la producció tenen bases de dades independents. Una prova local no altera ni acredita una sincronització real al núvol.
- El programa conserva les dades existents i combina la còpia: no disposa d'una operació per substituir/desfer globalment la biblioteca al núvol. Les còpies de seguretat no són un mecanisme automàtic de rollback de canvis ja sincronitzats. Per això es revisa offline abans de reconnectar.
- Còpies antigues amb referències trencades, format desconegut o EPUB hash incorrecte es rebutgen abans de modificar la biblioteca. Sense la còpia real no es pot garantir que el manifest concret sigui correcte; si falla, comparteix només el missatge o, si és necessari, el manifest redactat/no els llibres.
- Els registres d'organització antics fora dels límits del núvol no es trunquen. Si són d'un llibre nou es conserven localment; en un duplicat es respecta l'organització V3 existent si el camp antic no és validable. Les dates impossibles de sessions es conserven localment si són estructuralment vàlides, però poden generar avisos de sincronització. Comprova l'hora automàtica del dispositiu.
- Les dades s'analitzen a la memòria del navegador. Arxius molt grans poden requerir memòria i espai suficients. L'espai disponible del navegador és una estimació, no una garantia.
- La importació valida integritat dels EPUB comparant el hash amb el manifest (no autenticitat criptogràfica del ZIP). Utilitza només les teves còpies de confiança.
- No s'ha provat amb el ZIP real de V2, el teu navegador connectat ni el compte real de Google. No s'ha publicat res directament. Després de la validació real, queda la fase 11: verificació integral.
