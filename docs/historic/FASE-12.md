# Folio V4.0 — Fase 12, versió candidata

**Estat:** codi complet de la fase, preparat per a la prova local. No publicat.
**Base:** Folio V3.1, fase 10 validada i fase 11 tancada per decisió de l'usuari.

## 1. Com provar-la sense tocar la V3.1

1. A la V3.1 actual, obre Eines > Còpies de seguretat i exporta una còpia completa si vols provar la biblioteca real. No esborres ni modifiquis la V3.1.
2. Descomprimeix aquest ZIP en una carpeta NOVA, per exemple `E:\\Projectes\\Webs i WebApps\\Project - Lector EPUB\\V4-PROVA`. No copiïs els fitxers sobre la V3.
3. Executa `INICIAR-V4-PROVA.bat`. El paquet conté el build `dist` i un servidor estàtic Node local; no necessita npm ni instal·lació de dependències per a la primera prova. Utilitza Node.js (recomanat 22 o superior).
4. Si el navegador no s'obre automàticament, visita `http://127.0.0.1:4174/`. Mantén oberta la finestra del servidor.
5. A la nova biblioteca, tria Importa EPUB (pots començar amb els dos EPUB originals de `samples/`) o Restaura una còpia. Si restaures la teva biblioteca, decideix si també vols restaurar les preferències. La prova desa les dades a l'IndexedDB d'aquest origen diferent, no al de GitHub Pages o al dels ports V3.
6. No iniciïs sessió amb Google durant la prova aïllada: el port de prova no necessita estar autoritzat al Worker de producció i no volem barrejar dades de prova amb les de producció.
7. Per aturar el servidor, Ctrl+C o tanca'n la finestra. Els llibres locals de prova es conserven.

Si la prova s'obre buida és normal: l'origen és nou. Si ja hi havia una prova anterior al port 4174, es conservarà la seva pròpia biblioteca.

### PowerShell (alternativa al BAT)

```powershell
cd "E:\\Projectes\\Webs i WebApps\\Project - Lector EPUB\\V4-PROVA"
node .\scripts\preview-v4.mjs
```

Obre manualment http://127.0.0.1:4174/.

### Desenvolupament des del codi font

```powershell
npm ci
npm run dev:v4
```

El desenvolupament utilitza el port 5174 (un altre origen local). Per generar i provar un build nou:

```powershell
npm run build
npm run preview:v4
npm test
```

## 2. Implementació de la fase

- **Biblioteca:** una navegació superior i una landing page centrada en estanteries materials per gènere, amb tapes, llom, vores de pàgines, profunditat i moviment al focus/hover. Carrusel dels llibres que s'estan llegint; conserva el progrés real. No hi ha dades de biblioteca fictícies.
- **Filtres:** combinables per estat de lectura, favorits, fitxer local/offline, gènere, estanteria, autor, cerca i ordenació. Vista de llista també disponible.
- **Organització:** gènere primari independent del registre de col·leccions. Un llibre pot aparèixer a Fantasia i Cosmere sense duplicar EPUB, progrés ni estadístiques. Les col·leccions existents es mostren com estanteries personals. Es poden seleccionar diversos llibres en crear/editar una estanteria o en classificar-los. No s'inventen gèneres: els llibres antics sense camp apareixen a Sense classificar.
- **Fitxa:** detalls, portada, gènere, autor, progrés, estat, favorits, offline, edició, etiquetes i estanteries. Descripció real si consta a les metadades EPUB. En importar, els dc:subject de l'EPUB es tracten com suggeriments editables i no com una classificació automàtica. Per llibres antics locals, es poden consultar des de l'editor.
- **Lector:** pàgina amb textura de paper, escriptori ambientat, capçalera i peu editorials, vores de fulls superposats, acoblament discret de controls, subtil transició de llum al canvi de pàgina. Es preserva EPUB.js i es manté el flux paginat existent; el vertical continu manté el desplaçament i el paper sense talls inventats entre frases. No es força una paginació artificial perquè el text adaptable i els CFI continuïn funcionant.
- **Marcador físic:** una imatge original de cinta de roba granat amb trama, vores daurades i animació de col·locació. El botó del lector desa la posició actual; selecciona text i prem Marca aquí per ancorar el marcador a l'inici de la selecció. Es resol la CFI del text i es calcula la coordenada visible de l'iframe: la cinta apareix quan el punt és visible i desapareix quan queda fora de la pantalla. Clica la cinta per retirar-la; el botó Punt torna a la posició desada. Es manté un punt de llibre per EPUB, compatible amb la V3.
- **Veu i eines:** s'ha preservat el motor existent (Speech Synthesis del navegador, no s'ha contractat una nova IA ni un servei de veu), selecció, diccionari, traducció, dreceres, cerca, índex, aparença, mode concentració/pantalla completa, importació, còpies completes, estadístiques, compte Google, descàrrega offline i instal·lació PWA. 
- **Identitat:** Lora i Inter incloses amb llicències OFL; textures i marcador originals generats localment; paleta ivori/fusta/granat, biblioteca clar/nocturn i lector clar/sèpia/fosc independent. Les animacions respecten prefers-reduced-motion. No es descarreguen tipografies ni textures de tercers a temps d'execució.
- **Estadístiques:** mateixa base de sessions, amb nova presentació, gràfic, portades i taula.
- **Responsive:** punts de ruptura per ordinador, tauleta i telèfon; integració de controls i navegació a una o dues files segons l'amplada. No hi ha rail lateral permanent a la biblioteca.

## 3. Proves de validació recomanades

| Àmbit | Prova manual |
|---|---|
| Importació | Importa dos EPUB, torna a importar un duplicat, revisa la portada i el gènere inicial. |
| Classificació | Classifica dos llibres a Fantasia; comprova que els filtres els mostren. |
| Estanteries | Crea Cosmere seleccionant els dos llibres, mou-ne un a una altra estanteria i elimina Cosmere. Els llibres originals han de continuar a Fantasia. |
| Filtres | Combina Favorits + Offline + autor + gènere. Prova sense resultats i neteja filtres. |
| Fitxa | Obre un llibre, marca'l favorit, edita gènere/portada/etiquetes, comprova accions. |
| Lectura | Llegeix en paginat i continu, canvia lletra, marges i tema. Prova EPUB2 i EPUB3. |
| Punt físic | Posa un punt des de la barra; selecciona text i usa Marca aquí; desplaça't, torna-hi i retira'l. Prova canvis de font, mida de finestra i mode continu. |
| Narració | Reprodueix, pausa, atura i reprèn; prova cursor i veu local. |
| Dreceres | Prova fletxes, B, P, S, F, M, I i focus. |
| Estadístiques | Tanca lectura i revisa temps, llista i historial. |
| Backup | Exporta còpia de prova, verifica que conté gèneres/estanteries/bookmarks i restaura-la al mateix origen: no ha de duplicar llibres ni sessions. |
| Responsive | Prova desktop, tauleta i mòbil; en Chrome/Edge devtools també pots emular amplada 390 o 768 px. |
| Offline | Amb una còpia local dels EPUB, instal·la o espera l'activació del service worker; prova desconnexió i reobertura. |

## 4. Compatibilitat de dades i publicació posterior

La base IndexedDB segueix amb el mateix esquema v2: el gènere és una propietat opcional. No s'esborren dades ni es recategoritza automàticament.
La sincronització del gènere usa un flux independent d'events d'organització (LWW amb marca temporal i tombstone), sense nous fitxers Drive ni nova taula D1. La API admet `schema=2` a l'endpoint d'organització. Les versions V3 no reben els nous events des del Worker V4. Si el Worker encara és V3, la V4 sincronitza els camps antics i conserva els gèneres pendents localment fins que el Worker V4 estigui disponible.
La còpia de seguretat V4 conserva gènere i metadades opcionals; restaura còpies V2/V3. Les còpies V4 amb events de gènere són per restaurar a V4, no per fer downgrade a V3. Guarda una còpia V3 abans de l'actualització.

**NO executis cap desplegament encara.** Quan la prova estigui validada: exportar còpia V3 de seguretat, actualitzar el Worker amb el codi nou primer, fer proves d'organització, i només llavors publicar la dist del frontend V4. No cal una migració D1 addicional. El fitxer `.github/workflows/pages.yml` existent continua publicant a main: no facis push a main durant la fase de prova.

## 5. Validació efectuada

- Compilació TypeScript i build Vite de producció correctes.
- 50 proves automàtiques Node: 45 de les fases anteriors + 5 noves. Inclouen models de gènere/backup, compatibilitat de Worker V3/V4 i geometria de marcador.
- Integració amb el client real i Fake IndexedDB: classificació primària, estanteries sense duplicació, antic Worker amb gèneres pendents, Worker nou amb gèneres sincronitzats, tombstone remot i export/restauració completa. També s'ha repetit la prova de migració V2/V3 de la fase 10.
- Servidor de prova independent verificat per HTTP; tots els 19 recursos enumerats pel service worker s'han servit correctament.
- **Pendent de validació visual i funcional real:** el navegador d'aquest entorn no ha pogut connectar amb el servidor local; no s'han verificat captures de pantalla de la V4 ni el funcionament real del motor EPUB/veu en navegadors físics. Tampoc s'ha accedit a Google/Cloudflare de producció. Aquesta és una candidata a prova, no una versió publicada o aprovada.

## 6. Arxius del lliurament

El ZIP inclou codi font complet, Worker, migracions V3 existents, proves, dependències declarades, build estàtic ja generat i mostres EPUB. No inclou node_modules, secrets, bases de dades personals ni el .git de la V3. Els documents i captures de la carpeta docs corresponen a l'històric de versions anteriors, no a la V4.
