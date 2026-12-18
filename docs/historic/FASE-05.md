# Folio V3.1 — Fase 05: biblioteca privada al núvol

Actualització incremental sobre la fase 04, inclosa la correcció real de Cloudflare
(`redirect: 'manual'` als dos accessos a Google d'OAuth). No esborra la V2, no
modifica Idearium i no requereix cap servei nou, targeta ni secret addicional.

## Abast i límits

- Els EPUB s'emmagatzemen en una carpeta privada `Folio - Biblioteca EPUB` del
  Google Drive del compte autoritzat. Es crea quan es puja el primer fitxer.
- D1 conté només el catàleg (hash, títol, autor, nom, mida, data d'importació,
  referència interna de Drive) i una miniatura JPEG de fins a 24 KiB en base64.
  La portada original segueix a IndexedDB si ja hi era i el mateix EPUB conserva
  les seves imatges. Cap fitxer o secret es puja al repositori GitHub.
- La identitat del llibre és el SHA-256 del fitxer. Es comprova abans d'enviar-lo
  a Drive i després de descarregar-lo. Una reserva persistent i un ID de Drive
  preassignat permeten repetir intents sense crear duplicats.
- Els llibres remots apareixen com a registres locals de catàleg amb un Blob
  buit fins a obrir-los. Després es conserva el Blob complet a IndexedDB.
  Les dades locals no s'eliminen si cau Internet o si s'esgota l'espai de Drive.
- La biblioteca se sincronitza quan s'obre, en importar EPUB, en recuperar la
  connexió, en tornar al primer pla i cada minut mentre la biblioteca és visible.
  Eines > Sincronitza ara i el botó d'estat inferior permeten forçar una passada.
  Només cinc pujades per passada; la resta es conserva localment fins a la següent.
- Límit provisional: 20 MiB per EPUB sincronitzat. Els més grans es poden seguir
  important i llegint localment, però l'estat avisa que no estan sincronitzats.
- El progrés, l'estat de lectura, les sessions, les col·leccions, els favorits,
  les etiquetes, els marcadors i les edicions posteriors de metadades encara NO
  es comparteixen. Les preferències continuen sent locals, també a les fases futures.
- L'eliminació de llibres està protegida quan hi ha una sessió al núvol o el
  llibre ja forma part del catàleg. No hi ha ruta d'eliminació remota en aquesta
  fase. Es recuperarà amb les tombstones i la resolució de conflictes després
  de sincronitzar el progrés i les estadístiques. No esborreu els fitxers a Drive.
- En tancar la sessió, els llibres i les metadades ja desats en aquest dispositiu
  es conserven: el login protegeix l'accés al núvol, no és un bloqueig local.
- L'exportació ZIP descarrega els llibres remots abans de crear una còpia
  completa. No genera EPUB de zero bytes ni canvia el format de la V2.
- OAuth segueix en mode proves: quan caduqui l'autorització de Drive, cal tornar
  a autenticar-se. Abans de migrar la biblioteca real, validarem OAuth de producció.

## Instal·lació (PowerShell a l'arrel del repositori V3)

1. Descomprimeix el ZIP incremental fora del projecte. Copia els seus directoris
   `src`, `worker` i `FASE-05.md` a l'arrel del V3. Accepta la substitució dels
   fitxers, però no eliminis la carpeta `.git` ni fitxers que no surtin al ZIP.
2. Executa `npm run check`.
3. Executa `node --test worker/tests/auth.test.mjs worker/tests/library.test.mjs`.
   Les dues suites han de passar. Les proves utilitzen SQLite i Google simulat.
4. Aplica la migració additiva a D1:

   ```powershell
   npx --yes wrangler@4 d1 migrations apply epub-reader-db --remote --config worker/wrangler.jsonc
   ```

   Comprova que l'única migració nova sigui `0002_library.sql`. Crea
   `library_storage` i `library_books`; no elimina ni modifica les taules d'OAuth.
5. Desplega el Worker mantenint variables i secrets:

   ```powershell
   npx --yes wrangler@4 deploy --config worker/wrangler.jsonc --keep-vars
   ```

   Comprova https://epub-reader-api.proviraguilar.workers.dev/health (`{"ok":true}`).
   Això és només una comprovació inicial, no una prova real de Drive.
6. Publica el frontend:

   ```powershell
   git add src worker FASE-05.md
   git status
   git commit -m "Phase 05 - Private cloud EPUB library"
   git push
   ```

   No pugis cap EPUB personal, backup ni credencial. Espera que GitHub Actions
   acabi correctament i tanca i reobre totes les finestres de Folio si la PWA
   encara mostra l'antiga versió. No esborris les dades de Chrome.

## Prova d'acceptació (abans de la migració real)

1. Entra a https://polroviraguilar.github.io/epub-reader/ i verifica la sessió Google.
2. Importa **un sol EPUB de mostra**, `samples/el-far-de-les-paraules.epub` del
   projecte. Si ja el tenies, pots fer servir `samples/camins-de-paper-epub2.epub`.
3. Prem Eines > Sincronitza ara, o comprova l'estat de la biblioteca al peu.
   Hauries de veure `Biblioteca al núvol · 1 llibre` si era inicialment buida.
4. Al teu Drive, comprova que existeix la carpeta `Folio - Biblioteca EPUB` i
   que hi ha el fitxer. No comparteixis públicament la carpeta.
5. Obre Folio en una altra sessió de navegador o dispositiu amb el mateix Gmail.
   El llibre ha d'aparèixer amb una icona de descàrrega. Obre'l i comprova que
   es pot llegir; en tornar a la biblioteca, la icona ha de desaparèixer.
6. En el segon dispositiu, sense connexió i després d'haver carregat la PWA,
   comprova que el llibre descarregat continua obrint-se.
7. Torna a importar el mateix EPUB a l'altre dispositiu i verifica que no es
   duplica ni a Folio ni a Drive. Elimina la connexió i recupera-la per comprovar
   els reintents, sense esborrar dades locals.

No importis la còpia original fins que també validem les fases 06–09.
El progrés de prova encara serà independent a cada dispositiu.

## Validacions

- TypeScript: correcte.
- Node.js: 11 proves informades pel runner, totes correctes (inclou les dues
  proves pare). OAuth anterior, privacitat de rutes, reserva, validació SHA-256,
  deduplicació, reintents, descàrrega, autorització caducada i paginació.
- Vite: no ha pogut executar-se en l'entorn de generació per manca del binari
  natiu Rollup per a Linux. Cal executar `npm run check` a Windows.
- No s'ha executat el Worker en el runtime real ni la sincronització amb Drive;
  el pas d'acceptació és imprescindible. No s'ha accedit al compte personal.
