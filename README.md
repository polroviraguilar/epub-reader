# The Archive V4.0.4

**Fase 12 · Revisió 05. Versió validada visualment, preparada per a publicar.**

Consulta [PUBLICACIO-I-VALIDACIO.md](PUBLICACIO-I-VALIDACIO.md) abans de desplegar.

## Prova immediata

1. Si tens dades valuoses a la prova anterior, exporta una còpia completa.
2. Tanca totes les pestanyes i les finestres del lector anterior. Atura el servidor anterior (Ctrl+C o tanca'n la finestra).
3. Extreu tot el ZIP a una carpeta nova.
4. Executa `INICIAR-THE-ARCHIVE-PROVA.bat`. Aquest paquet de publicació és de codi font: si vols repetir la prova local, executa primer `npm ci` i `npm run build` per generar `dist`.
5. Obre http://127.0.0.1:4174/?rev=4.0.4 al mateix navegador i perfil. Ha d'aparèixer **The Archive · V4.0.4** al peu.
6. Si veus el nom antic, fes Ctrl+Shift+R (Firefox i Chrome/Edge) o Ctrl+F5, espera que s'actualitzi i torna a obrir. No esborris les dades del lloc. IndexedDB és al mateix origen.
7. Si no pots veure V4.0.4, comprova la finestra del servidor: ha de dir The Archive V4.0.4, no la versió anterior. Si diu que el port 4174 és ocupat, atura el servidor antic i torna a iniciar la nova prova.

Llegiu [FASE-12-REV05.md](FASE-12-REV05.md) per les novetats i la checklist de validació. Els documents de versions anteriors es conserven com a historial dins `docs/historic`.

## Desenvolupament

```powershell
npm ci
npm run dev:v4
npm run build
npm test
npm run preview:v4
```

La prova de desenvolupament té port 5174; la precompilada utilitza 4174. Per conservar les dades locals de prova, utilitza el mateix origen, port i perfil del navegador. Per a la publicació en producció, segueix la guia de desplegament.

## Persistència i compatibilitat

La base IndexedDB, els noms de camps, els identificadors de sessió i els contractes de sincronització no canvien. No cal importar de nou els EPUB si ja s'havien importat al mateix origen. El servei de Google de producció no es modifica. La denominació de l'antiga carpeta del núvol i les credencials/protocols antics poden conservar identificadors tècnics per compatibilitat.

L'entorn del castell és local (artwork WebP original), la llum és CSS, i el mode nocturn és el punt de partida d'aquesta nova revisió. El tema de paper del lector es conserva independentment. Es pot aturar l'animació del foc amb el botó de flama i es respecta la preferència de moviment reduït.

La revisió 04 afegeix emblema unificat, il·luminació de les estanteries,
fitxa animada en forma de llibre obert i una transició cancel·lable cap a
l'escriptori de noguera. El botó amb l'emblema al lector torna a la biblioteca.
