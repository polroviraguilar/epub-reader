# The Archive V4.0.3 — Fase 12, revisió 04

Candidat local complet, no publicat. Basat en la revisió 03, sense canvis
a IndexedDB, sincronització, autenticació, estadístiques, còpies de seguretat
ni interpretació dels EPUB.

## Identitat

- El títol HTML, el títol en temps d'execució, el nom complet i abreujat del
  manifest, el títol iOS i el nom de l'aplicació són exactament **The Archive**.
- Un únic emblema original: arc gòtic, llibre obert i estrella daurada. Mateixa
  imatge a biblioteca, estadístiques, fitxa, entrada, lector, càrrega, favicon
  i PWA. El master és a public/icons/archive-emblem.svg i els PNG deriven
  d'aquest master. Els noms nous eviten recuperar la icona Folio antiga.
- Una instal·lació anterior de la PWA pot retenir la icona del sistema
  fins que el navegador actualitzi la instal·lació. No cal esborrar dades.

## Biblioteca i fitxa

- Llum ambiental irregular de les espelmes en tota l'àrea visible, també
  quan es baixa per les estanteries o s'activa algun filtre.
- Bany de llum independent a les prestatgeries i sobre les portades.
- Fitxa com un volum físic sobre dues pàgines, amb llom, vores, paper i
  portades reals: el volum apareix tancat, gira la coberta en 3D i dos fulls
  s'obren. El contingut és l'anterior; les accions segueixen essent funcionals.
- En mòbil les dues pàgines queden en vertical i es poden desplaçar.
  Escape, clic al fons i botó de tancar continuen actius.
- La fitxa conserva preferits, estat, progrés, dates, descàrrega offline,
  descripció, estanteries, etiquetes, edició, format, punt i eliminació.

## Entrada i lectura

- Des de la fitxa i les accions de continuar llegint, l'emblema i el títol
  s'integren en una transició amb coberta real, fulls, aproximació de càmera
  cap al paper i fos a l'escriptori. Durada aproximada 1,7 segons.
- Només un canvi de ruta; cancel·lable abans del traspàs amb Escape o
  Cancel·la. En cas de cancel·lació es torna a l'acció que l'ha iniciada.
- La transició no llegeix ni modifica el fitxer EPUB; l'obertura normal
  de BookAccess conserva descàrrega, restauració de progrés i errors.
- Escriptori de noguera fosca, relleu del bloc de pàgines i enquadernació.
  Reflexos d'espelmes al voltant del paper i sobre la fusta; el text no
  s'anima. Es mantenen els temes, paginació, scroll i mode de concentració.
- La flama del menú desactiva el moviment ambiental; es respecta
  prefers-reduced-motion, que suprimeix les transicions d'obertura i entrada.

## Validació manual recomanada

1. Obre http://127.0.0.1:4174/?rev=4.0.3 i comprova títol, icona i versió.
2. Desplaça't fins a les prestatgeries, activa/desactiva la flama.
3. Obre un llibre amb portada i un sense. Comprova l'obertura i totes les
   dades i accions de la fitxa; prova tancar, Escape i fons.
4. Prem Continua llegint, comprova el canvi a l'escriptori i la posició.
   Repeteix des de Reprèn, i prova cancel·lar abans d'entrar.
5. Canvia entre paginat i scroll, ajusta tema, posa/retira un punt de llibre,
   prova narració i torna a la biblioteca. Comprova estat i sessions.
6. Prova una finestra estreta; la fitxa ha de permetre veure les dades i
   totes les accions per scroll. Activa moviment reduït al sistema.
7. Si la icona del sistema encara és antiga, actualitza la PWA; no esborris
   les dades de l'origen (conserven els EPUB).
