# The Archive V4.0.2 — Fase 12, revisió 03

**Candidat local, no publicat.** Base: revisió 02. La revisió respon al feedback sobre identitat, ambient de castell, foc i estadístiques.

## Prova de la versió correcta

1. Si tens dades valuoses a la prova anterior, exporta una còpia completa de la biblioteca.
2. Tanca totes les pestanyes i finestres PWA de l'antiga prova i el servidor anterior (Ctrl+C).
3. Extreu el ZIP complet a una carpeta nova i executa `INICIAR-THE-ARCHIVE-PROVA.bat`. El build compilat ja està a `dist`.
4. Obre http://127.0.0.1:4174/?rev=4.0.2 al MATEIX navegador i perfil. El servidor i el peu de la biblioteca han de mostrar V4.0.2.
5. Si veus el nom antic, prem Ctrl+Shift+R (o Ctrl+F5), espera que s'actualitzi i torna a obrir. No esborris IndexedDB ni les dades del lloc. Els EPUB i les estadístiques del mateix origen es conserven.

S'ha identificat un mecanisme pel qual un service worker de la prova anterior podia servir la seva pàgina en memòria cau: aquest era el comportament intencionat en producció per evitar barrejar versions. Només en el port local de prova, el nou worker activa la revisió un cop instal·lats els recursos i prefereix el shell nou del servidor, amb fallback offline. La producció conserva l'estratègia anterior. Codi de compatibilitat de sessió i dades no modificat. No s'ha comprovat el navegador concret de l'usuari.

En cas d'una PWA antiga ja instal·lada a Windows o del lloc publicat a GitHub Pages, el seu nom no canviarà fins a l'actualització d'aquella instal·lació o la futura publicació. No confongueu aquell origen amb la prova local.

## Direcció artística

- Biblioteca: l'interior del gran saló d'un castell, arcs gòtics, prestatges de noguera, llum lunar i una llar de foc. Fons d'alta qualitat original i local. La llum del foc varia amb capes CSS d'opacitat lenta i reflexos irregulars; unes brases discretes ascendeixen en la zona del foc. Les estanteries mantenen una llum càlida animada. No és un vídeo.
- Identitat: The Archive en el nom de l'aplicació, manifest, icona, pantalla d'inici, portada de substitució, peu de pàgina, compte, càrrega i launcher. Estils i components de presentació reanomenats; els identificadors tècnics imprescindibles dels protocols antics (OAuth, D1, Drive, esdeveniments i IndexedDB) es mantenen. La carpeta Drive es crea amb el nom nou quan és nova; no s'ha reanomenat cap carpeta de producció.
- El mode de biblioteca inicia en nocturn per donar la sensació de castell; es pot canviar a clar. Les preferències prèvies de paper, lletra, veu i lectura no es modifiquen.
- Lector: mateixa sala com a ambient de fons, llum a l'entorn i reflex molt discret a les vores del paper. No s'apliquen efectes al text ni es modifica la rendició EPUB, el flux paginat/continu o els CFI. L'animació respecta el mode de moviment reduït i es pot aturar amb la icona de flama. En mòbil aquesta icona és dins Eines de la biblioteca si no hi ha espai a la barra.
- No hi ha so nou, ni vídeo, ni serveis externs.

## Crònica de lectura

- Capçalera amb un escriptori amb un manuscrit antic i una espelma; resum de temps i quatre medallons amb valors reals.
- Ritme de lectura: gràfic de línies/àrea en 7, 14 i 30 dies amb punts lluminosos, selecció de cada dia amb botó accessible i valor exacte; la línia de veu és un subconjunt del total.
- Anell de col·lecció, estats pendents, acabats i en lectura. 
- Registre de lectures: pergamí amb entrades agrupades pel dia local d'inici; segell, hora, llibre i portada, durada, progrés inicial/final i narració. Les entrades es mostren de més recent a més antiga. Filtre per llibre i ampliació de 12 sessions més. Els totals dels dies del registre amb entrades limitades són explícitament de les entrades visibles.
- Constel·lació de 12 setmanes amb intensitat en funció del temps del dia, consultable en seleccionar un punt. Anell de veu, gèneres més llegits i progrés per llibre.
- Res inventat: s'utilitzen les sessions existents; no es calculen pàgines fictícies, objectius o fites inexistents. En blanc quan no hi ha activitat.

## Validació

- Compilació TypeScript/Vite, 55 tests automatitzats (inclòs nou test de registre i actualització local del service worker).
- Integració local amb Fake IndexedDB verificada per gèneres, estanteries, progrés, sincronització del model i importació/exportació.
- Build i recursos HTTP, manifest i precaché comprovats byte per byte.
- Pendent de provar el disseny i les animacions en el navegador de l'usuari: l'entorn de construcció no disposa d'un executable Chromium o Firefox. No s'ha desplegat Cloudflare o GitHub Pages.

Checklist: verifica V4.0.2; comprova foc a biblioteca/lector, llegeix i torna a estadístiques, selecciona dies, filtra el registre per llibre i amplia entrades, canvia el tema de biblioteca i el tema de paper del lector de forma independent, verifica la lectura offline i la cinta física de punt de llibre.
