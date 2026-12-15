# Folio — EPUB Reader V3.1

Nova interfície editorial amb navegació lateral, portades protagonistes, lectura destacada, portades tipogràfiques de substitució, menús contextuals i un lector amb pàgina centrada, controls de lectura separats de la narració, panells renovats i tres paletes de lectura. Adaptació a mòbil i preferència de moviment reduït. El nom Folio és una proposta d'identitat visual; el projecte continua sent el lector EPUB V3.

## Provar-lo

1. Fes una còpia de seguretat de la biblioteca actual (Eines > Còpia de seguretat).
2. Extreu el projecte en una carpeta nova. No substitueixis ni esborris la V2/V3 anterior.
3. Executa `INICIAR-V3-PROVA.bat` (Node.js 22 recomanat). Alternativament: `npm ci` i `npm run dev -- --open`.
4. Obre exactament `http://127.0.0.1:5173`. Si ja tens la V3 anterior oberta en aquest port, atura el seu servidor abans. El mateix origen de navegador conserva la mateixa IndexedDB. Si vols una prova separada de les dades de la V3, executa `npm run dev -- --port 5175 --open` (origen separat; no hi haurà biblioteca fins que hi importis llibres o restauris una còpia).
5. Importa un EPUB dels fitxers `samples/` o un llibre propi. Prova biblioteca, favorits, col·leccions, menús, lectura, pas de pàgina, cerca, veu, marcadors, els tres temes i el mode de concentració.
6. Executa `npm run build` per validar la compilació final. Les instruccions de publicació de GitHub Pages són a `V3-LLEGEIX-ME.md`.

## Decisions tècniques

- La base de dades, l'esquema, els mecanismes de progrés CFI i les estadístiques són els mateixos que a V3. No hi ha cap migració destructiva. Les preferències guardades no es reescriuen.
- Per a instal·lacions noves, la lectura predeterminada té mida 115%, interlineat 1.72, alineació esquerra i marge de 44px. Els marges s'adapten a l'amplada disponible del visor. Es poden modificar des d'Aa.
- `src/folio.css` conté el nou sistema visual; `src/styles.css` manté els estils estructurals i de compatibilitat de la V3.
- El lector no força una tipografia remota; continua disponible offline. L'aspecte del contingut concret també depèn dels estils interns de cada EPUB.
- No s'ha afegit cap dependència ni servei de pagament. El Worker, Google OAuth i Drive no s'han modificat. Encara no hi ha autenticació ni sincronització al núvol.

## Validacions

- TypeScript: `tsc -b --pretty false` superat amb les dependències de V3.
- No s'ha pogut completar el build de Vite en aquest entorn perquè no hi ha els binaris natius de Rollup i esbuild per a Linux. Les dependències Windows de l'original no s'inclouen a l'arxiu; s'han de restaurar amb `npm ci`.
- La prova automatitzada amb Chromium ha estat bloquejada per la política de navegació de l'entorn (`ERR_BLOCKED_BY_ADMINISTRATOR`). La nova interfície s'ha revisat a nivell de codi però no s'ha pogut validar visualment ni provar funcionalment amb EPUB reals aquí. Cal comprovar-la al navegador de l'usuari.
- La documentació i les captures originals de `README.md` i `docs/screenshots` són històriques.
