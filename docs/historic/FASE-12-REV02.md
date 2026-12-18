# The Archive — V4.0.1 / Fase 12, revisió 02

Estat: nova versió candidata local, pendent de validació visual. No publicada.

## Prova sense perdre dades

1. Si tens una biblioteca real a la prova anterior, és recomanable exportar-ne una còpia completa (Eines → Còpies de seguretat).
2. Atura el servidor anterior (Ctrl+C o tanca'n la finestra). Tanca també les pestanyes i les finestres PWA de la prova del port 4174.
3. Extreu tot el ZIP a una carpeta nova. No substitueixis els fitxers de la V3.1 ni el repositori publicat.
4. Executa `INICIAR-THE-ARCHIVE-PROVA.bat`. Cal Node.js, com a la versió anterior; el build ja està inclòs. No cal npm ci ni compilar.
5. Obre http://127.0.0.1:4174/ amb el mateix navegador i perfil que la prova anterior. Es manté el mateix origen, esquema IndexedDB i identificadors: no cal tornar a importar els llibres.
6. Si encara veus la primera versió, espera que es descarregui el nou service worker, tanca totes les pestanyes/PWA d'aquest origen i reobre. No esborris les dades del lloc ni IndexedDB.
7. Si havies provat la versió anterior en un altre host, port o perfil, la biblioteca és un altre origen i caldrà restaurar una còpia.
8. No autoritzis el port de prova al núvol de producció ni despleguis el Worker mentre estiguis validant l'estètica.

## Art i composició

- Nom visible, manifest, icona, pantalla de càrrega i compte: The Archive. El nom tècnic antic dels identificadors locals, cachés, carpetes OAuth i protocol continua per compatibilitat.
- Biblioteca nocturna per defecte amb verd bosc, noguera, llautó i ivori. Si ja havies seleccionat el mode clar, es respecta la teva preferència; el botó de tema permet canviar-la.
- Imatge original de l'interior d'un arxiu de fantasia subtil, incorporada localment com a WebP. No és una interfície copiada. Tipografia Cormorant Garamond (subset WOFF, llicència OFL inclosa), Inter i Lora (OFL), textures de fusta i paper locals.
- Capçalera immersiva compacta, resum real de col·lecció, botó d'importació o creació d'estanteria, continuació del llibre més recent. No hi ha llibres ni estadístiques ficticis.
- Cabinets de noguera amb fons i laterals en profunditat, il·luminació ambiental, pla superior, motllura de llautó, contacte físic dels llibres i animacions de moviment; les estanteries petites poden compartir fila en ordinador. Les col·leccions grans o expandides ocupen una fila sencera.
- Lector, preferències, sincronització, fitxes, EPUB, filtres, importació, còpies, favorits, gèneres, modalitats de lectura i cinta de punt de llibre preservats. Per canviar el flux: obre un llibre, prem Aa (o M), vés a Desplaçament i selecciona Vertical continu.

## Diari de lectura

- Resum total i del dia, ratxa, llibres acabats, narració: dades reals de les sessions desades.
- Gràfic diari de 7/14/30 dies amb selecció individual i separació de temps amb veu/sense veu; el gràfic escala segons el valor màxim.
- Anell de col·lecció: acabats, en lectura, pendents; percentatge d'acabats.
- Calendari de 12 setmanes alineat de dilluns a diumenge, amb intensitat relativa al dia més actiu i lectura del valor clicant cada dia.
- Repartiment de lectura/veu i fins a 6 gèneres amb més temps registrat.
- Progrés individual i historial en format visual, ampliable per consultar tots els llibres i totes les sessions.
- No s'inventen pàgines llegides ni objectius. La narració és part del temps total, no un sumand extra. Com en la V4 anterior, una sessió s'atribueix al dia local en què comença.

## Verificació

- Compilació TypeScript/Vite i 53 tests automatitzats, inclosos 3 del nou model estadístic.
- Textures, fonts, icones i JavaScript formen part del build i de la precaché offline.
- La validació visual en un navegador real queda pendent de la teva prova. En l'entorn de construcció no hi ha executable de Chromium disponible.
- La sincronització amb Google/Cloudflare real i la veu concreta del navegador no es revaliden en una prova local aïllada. Les proves dels protocols i models existents es mantenen.

## Checklist manual ràpida

- Biblioteca: obre-la amb 0, 1 i diversos llibres; filtra per gènere, autor i estat; crea i edita una estanteria personal.
- Comprova portada, botons, ombres i desplaçament horitzontal de les estanteries, inclòs mòbil.
- Diari: compara els temps amb les sessions reals, selecciona 7/14/30 dies i un dia del calendari; obre un llibre des del progrés, amplia l'historial.
- Lector: comprova lectura contínua i paginada, cinta a la posició real, veu i dreceres; fes una sessió i torna al diari.
- Tema clar/fosc: canvia el de biblioteca i verifica que el tema del lector segueix independent.
