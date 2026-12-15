# Matriu de compliment dels requisits

Aquesta matriu relaciona el plec funcional amb la implementació inclosa al projecte. «Implementat» vol dir que la funció està disponible a la interfície i persisteix localment quan correspon.

## 1. Biblioteca

| Requisit | Estat | Implementació |
|---|---|---|
| Importar EPUB | Implementat | Selector de fitxers amb validació de l’extensió i lectura de metadades. |
| Importar diversos EPUB alhora | Implementat | El selector admet selecció múltiple i processament per lot. |
| Arrossegar i deixar anar | Implementat | Zona de biblioteca amb esdeveniments de drag-and-drop. |
| Graella o llista | Implementat | Selector persistent de vista. |
| Portada, títol, autor, percentatge i estat | Implementat | Targetes i files amb totes les dades. |
| Obrir un llibre | Implementat | Clic a la portada o a l’acció de lectura. |
| Eliminar llibres | Implementat | Elimina també preferències específiques i sessions associades. |
| Cercar per títol o autor | Implementat | Filtre reactiu a la biblioteca. |
| Ordenar per títol, autor, importació, última lectura o progrés | Implementat | Menú d’ordenació amb tots cinc criteris. |
| Estat no començat, en lectura o acabat | Implementat | Càlcul automàtic a partir del progrés, amb protecció contra finals transitoris d’EPUB.js. |
| Favorits | Implementat | Marca persistent per llibre. |
| Col·leccions o etiquetes | Implementat | Gestor de col·leccions i etiquetes lliures per llibre. |
| Detectar duplicats | Implementat | Empremta SHA-256 del fitxer EPUB. |
| Editar títol, autor o portada | Implementat | Modal d’edició amb pujada d’una portada pròpia. |

## 2. Lector EPUB

| Requisit | Estat | Implementació |
|---|---|---|
| EPUB 2 i EPUB 3 | Implementat | Motor EPUB.js; el paquet incorpora un exemple original de cada versió. |
| Pàgina anterior i següent | Implementat | Botons laterals i dreceres. |
| Navegació entre capítols | Implementat | Accions de capítol anterior i següent. |
| Índex | Implementat | Panell lateral jeràrquic, inclòs NCX d’EPUB 2. |
| Vista paginada o vertical contínua | Implementat | Preferència persistent global o per llibre. |
| Progrés i percentatge | Implementat | Barra, percentatge numèric i actualització en canviar de localització. |
| Anar a un percentatge | Implementat | Control lliscant i camp numèric. |
| Tornar a l’última posició | Implementat | CFI desat a IndexedDB. |
| Record automàtic de posició | Implementat | Persistència temporitzada durant la lectura i al tancament. |
| Pantalla completa | Implementat | Fullscreen API. |
| Mode de concentració | Implementat | Oculta els controls i deixa una acció mínima de sortida. |

## 3. Punt de llibre únic

| Requisit | Estat | Implementació |
|---|---|---|
| Un únic punt per llibre | Implementat | Camp `bookmarkCfi` únic. |
| Afegir a la posició actual | Implementat | Botó i drecera B. |
| Substituir l’anterior | Implementat | Una marca nova sobreescriu l’anterior. |
| Indicar la posició marcada | Implementat | Icona plena quan el CFI actual coincideix. |
| Tornar al punt | Implementat | Acció «Ves al punt». |
| Eliminar-lo | Implementat | Tornar a prémer a la posició marcada l’elimina. |
| Independència de l’última posició automàtica | Implementat | `currentCfi` i `bookmarkCfi` són camps separats. |

## 4. Personalització

| Requisit | Estat | Implementació |
|---|---|---|
| Mida i tipografia | Implementat | Controls de rang i selector de famílies. |
| Interlineat i marges | Implementat | Controls de rang. |
| Alineació | Implementat | Esquerra, justificada, centrada o dreta. |
| Clar, fosc i sèpia | Implementat | Temes aplicats dins el contingut de l’EPUB i a la carcassa del lector. |
| Guardar preferències | Implementat | IndexedDB. |
| Aplicar globalment o al llibre actual | Implementat | Selector d’abast i restauració de valors globals. |

## 5. Lectura en veu alta

| Requisit | Estat | Implementació |
|---|---|---|
| Play, pausa, continuació i aturada | Implementat | Web Speech API i controls al lector. |
| Llegir el capítol actual | Implementat | Extracció de blocs textuals del document visible. |
| Continuar al fragment o capítol següent | Implementat | Cua de blocs i canvi automàtic de secció. |
| Seleccionar veu | Implementat | Llista de veus exposades pel navegador. |
| Velocitat, volum i to | Implementat | Controls persistents. |
| Progrés de narració | Implementat | Barra calculada per bloc i caràcter. |
| Guardar posició de veu | Implementat | Secció, bloc i caràcter desats al llibre. |
| Cursor activable | Implementat | Interruptor persistent. |
| Paraula, frase o paràgraf | Implementat | Tres granularitats. |
| Desplaçament automàtic i fragment visible | Implementat | `scrollIntoView` sobre el ressaltat actiu. |
| Veu sense modificar visualment el text | Implementat | El cursor es pot desactivar. |

La precisió del cursor per paraula depèn dels esdeveniments `boundary` que ofereixi la veu concreta. Quan el navegador no els ofereix, l’aplicació manté un ressaltat de bloc com a alternativa.

## 6. Cerca i consulta

| Requisit | Estat | Implementació |
|---|---|---|
| Cercar paraules o frases | Implementat | Cerca per totes les seccions lineals de l’EPUB. |
| Veure coincidències | Implementat | Llista amb capítol i context. |
| Saltar entre resultats | Implementat | Anterior, següent i selecció directa. |
| Seleccionar i copiar | Implementat | Barra contextual i alternativa quan Clipboard API no està disponible. |
| Diccionari | Implementat | Obre una consulta al Viccionari català. |
| Traducció | Implementat | Obre Google Translate amb idioma de destinació configurable. |
| Sense Viquipèdia | Complert | No hi ha cap integració amb la Viquipèdia. |

Diccionari i traducció són consultes externes i requereixen connexió; la biblioteca i la lectura de l’EPUB continuen sent locals.

## 7. Teclat

Totes les dreceres demanades estan implementades: dreta/Espai, esquerra, amunt/avall, B, F, P, S, C, M, I, Esc, `+`, `-` i D. El modal «Dreceres» permet reassignar cada acció i restaurar els valors inicials.

## 8. Estadístiques

| Requisit | Estat | Implementació |
|---|---|---|
| Temps total i del dia | Implementat | Agregació de sessions tancades i en curs. |
| Avanç per sessió | Implementat | Progrés inicial i final. |
| Historial | Implementat | Taula cronològica de sessions. |
| Data d’inici i finalització | Implementat | Camps persistents per llibre. |
| Nombre de llibres acabats | Implementat | Resum global. |
| Ratxa de dies | Implementat | Dies consecutius amb temps de lectura. |
| Temps de veu | Implementat | Comptador separat dins les sessions. |

## 9. Emmagatzematge, còpies i instal·lació

| Requisit | Estat | Implementació |
|---|---|---|
| EPUB, progrés, punt, preferències i estadístiques locals | Implementat | IndexedDB mitjançant Dexie. |
| Exportar còpia | Implementat | ZIP amb manifest, EPUB, portades i dades JSON. |
| Importar còpia | Implementat | Restauració combinada i idempotent. |
| Funcionar sense connexió | Implementat | Service worker i precàrrega de la carcassa construïda. Cal una primera càrrega correcta. |
| Instal·lar com a aplicació | Implementat | Manifest PWA, icones i service worker. La presentació exacta de la instal·lació depèn del navegador. |

## Límits explícits

- No s’admeten EPUB amb DRM o xifrat propietari.
- No hi ha sincronització entre dispositius ni servidor remot; no era un requisit i preserva el model local.
- Les veus disponibles, la seva capacitat offline i els límits del cursor depenen del navegador i del sistema operatiu.
- IndexedDB queda aïllat per origen. Canviar domini, protocol o port crea una biblioteca diferent.
