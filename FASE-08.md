# Folio V3.1 — Fase 08: organització sincronitzada

Paquet incremental sobre la fase 07 validada. Copia `src/`, `worker/` i aquest document sobre l'arrel del projecte V3. No inclou credencials, `wrangler.jsonc`, dades personals, EPUB, node_modules ni dist.

## Què s'ha implementat

- Favorits (afegir i treure), etiquetes, pertinença a col·leccions i punt de llibre existent (un per EPUB).
- Creació, canvi de nom i eliminació de col·leccions entre dispositius. Eliminar una col·lecció mai elimina els llibres.
- Cerca per etiquetes a la biblioteca, a més de títol i autor.
- Registre local persistent d'esdeveniments a IndexedDB, actualització automàtica de l'esquema Dexie 1 a 2. Els llibres existents es conserven.
- D1: migració additiva `0005_organization.sql` i ruta autenticada `/library/organization`.
- Registre per hash EPUB i camp, independent de lectura, narració i estadístiques. Guanya l'última acció segons marca temporal i identificador; les eliminacions de col·lecció són definitives per a aquell ID (crear-ne una nova genera un altre ID).
- Valors buits explícits i eliminacions es mantenen per evitar que una còpia antiga restauri un favorit, punt de llibre o col·lecció ja eliminats. Els valors anteriors sense marca temporal es poden inicialitzar, però no sobreescriuen accions explícites.
- Reintents automàtics amb connexió i sincronització manual des de la biblioteca. Preferències, velocitat, veu, tema, fitxers i progrés no formen part d'aquest nou flux.
- Les noves còpies de seguretat conserven el registre d'organització; les còpies antigues continuen admetent-se. No cal importar encara la còpia V2.

## Límits i decisions

- Es conserva el marcador únic existent per EPUB; no s'ha creat un sistema de múltiples anotacions.
- Etiquetes (fins a 64, cadascuna de fins a 128 caràcters), assignacions de col·leccions (fins a 128 per llibre) i nom de col·lecció (fins a 150 caràcters).
- Dues col·leccions creades independentment amb el mateix nom mentre els dispositius estan desconnectats poden conservar IDs diferents. El programa impedeix crear o reanomenar amb un nom repetit que ja coneix localment. La pertinença es conserva; no es fusionen automàticament les col·leccions.
- Les llistes d'etiquetes i de pertinença es resolen com un camp cadascuna; si dos dispositius editen la mateixa llista, preval l'acció més recent, no una fusió de totes les entrades. Els rellotges dels dispositius han de ser correctes.
- L'ordre de dades preexistents sense marca temporal no es pot reconstruir. Si dos dispositius tenen valors antics contradictoris, els valors explícits guanyen sempre; entre dos valors antics equivalents en marca i ID, preval el primer valor acceptat pel servidor.
- No s'inclou la sincronització de canvis manuals de títol/autor/portada ni l'eliminació global d'un EPUB. L'arquitectura i preferències existents es mantenen.
- El mode offline integral, les proves de conflictes més àmplies i la migració V2 són fases posteriors.

## Desplegament (PowerShell a V3)

1. Fes una còpia de seguretat del projecte i conserva la còpia V2. No esborris IndexedDB ni dades del navegador.
2. Descomprimeix i sobreescriu els fitxers del paquet a l'arrel del repositori V3.
3. Valida:

```powershell
npm run check
node --test worker/tests/auth.test.mjs worker/tests/library.test.mjs worker/tests/progress.test.mjs worker/tests/progress-model.test.mjs worker/tests/stats.test.mjs worker/tests/organization.test.mjs worker/tests/organization-model.test.mjs
```

S'han verificat TypeScript, la compilació Vite/PWA i les 33 proves automatitzades. També s'han realitzat proves temporals amb Dexie i una implementació simulada d'IndexedDB, incloent dos dispositius simulats contra el Worker i SQLite, i importació/exportació ZIP amb comprovació de còpies antigues i tombstones. No s'ha desplegat res ni s'ha provat amb el compte real de Google.

4. Si les proves són correctes, aplica la nova migració i desplega el Worker mantenint variables i secrets:

```powershell
npx --yes wrangler@4 d1 migrations apply epub-reader-db --remote --config worker/wrangler.jsonc
npx --yes wrangler@4 deploy --config worker/wrangler.jsonc --keep-vars
```

5. Puja el frontend:

```powershell
git add src worker FASE-08.md
git status
git commit -m "Phase 08 - Shared library organization"
git push
```

## Validació real

Espera que GitHub Pages acabi de desplegar; reobre el lector als dos dispositius. Si hi ha una versió antiga del PWA, tanca les instàncies i torna-les a obrir (no esborris les dades del navegador).

1. Dispositiu A: afegeix un favorit, crea una col·lecció de prova, assigna-hi el llibre, afegeix una etiqueta i marca un punt de llibre.
2. Prem «Sincronitza ara» a la biblioteca. Dispositiu B: inicia sessió i prem «Sincronitza ara». Comprova els cinc elements.
3. A B: treu el favorit, canvia l'etiqueta, reanomena la col·lecció i elimina el punt de llibre (salta-hi i torna a prémer el botó de marcador). Torna a sincronitzar els dos dispositius.
4. A B: elimina la col·lecció de prova. A A: sincronitza. La col·lecció ha desaparegut però el llibre i les estadístiques es conserven.
5. Sense connexió, marca un favorit o canvia una etiqueta, recupera connexió i comprova la sincronització. Comprova també que una veu o mida de lletra diferent no es transmet.

No importis la còpia antiga V2 fins a la fase de migració.
