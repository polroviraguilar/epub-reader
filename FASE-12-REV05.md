# The Archive V4.0.4 — Fase 12, revisió 05

Dues correccions exclusives a la fitxa del llibre, sobre la revisió 04 validada.
La biblioteca, el lector, les estadístiques i la transició cap al lector
conserven el disseny i les funcionalitats anteriors.

## Animació de la fitxa

- Una sola línia temporal de 1.280 ms. La coberta acaba d'obrir-se i queda
  oculta abans que giri el primer full. La imatge de portada de la fitxa
  només es revela després de l'últim full. No es canvien les dades exposades.
- En tancar amb X, Escape o clic al fons, la mateixa línia temporal es
  reprodueix a la inversa (aproximadament 0,95 s des de l'obertura completa):
  desapareix el contingut, es pleguen els fulls, es tanca la coberta i el
  volum retorna cap al fons. Si es tanca durant l'obertura, es reverteix
  des de l'instant actual, sense salt al final de l'obertura.
- Regla de moviment reduït: obertura i tancament immediats. Durant el
  tancament s'inhabiliten les opcions de la fitxa; es manté el bloqueig del
  fons i es recupera el focus quan acaba. Doble tancament no duplica accions.
- Fallback de tancament si les animacions no estan disponibles.

## Prova manual

1. Obre http://127.0.0.1:4174/?rev=4.0.4 (mateix navegador i perfil).
2. Selecciona un llibre amb portada. Observa que primer gira la coberta,
   després es giren els dos fulls de paper i finalment es revela la fitxa.
3. Tanca amb X, amb Escape i clicant al fons. Observa el moviment invers.
4. Durant l'obertura prem Escape o clica el fons, i prova dos clics seguits.
5. Torna a obrir el llibre i comprova les accions. Fes-ho també en mòbil.
6. Amb moviment reduït, comprova que la fitxa obre i tanca immediatament.
7. Si la versió antiga és visible, actualitza amb Ctrl+Maj+R. No esborris
   les dades del lloc. El servidor de prova continua al port 4174.

Candidat local complet precompilat, no publicat. Cap migració de dades.
