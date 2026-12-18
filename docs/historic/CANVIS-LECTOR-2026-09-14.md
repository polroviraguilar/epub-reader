# Canvis del lector EPUB - 14/09/2026

- Execució local estable a `http://127.0.0.1:4173` amb port estricte per conservar sempre el mateix origen d'IndexedDB.
- Petició automàtica d'emmagatzematge persistent al navegador quan la plataforma ho permet.
- Nou `INICIAR-LECTOR.bat` per compilar i obrir la versió local sense publicar-la.
- El contingut del llibre es renderitza abans de generar el mapa global de posicions.
- Si un llibre encara no té mapa de posicions, aquest es genera i desa en segon pla.
- El percentatge conserva el darrer valor fiable fins que el mapa està disponible i després es recalcula des del CFI actual.
- La barra de salt percentual queda temporalment desactivada mentre es genera el mapa, evitant salts incorrectes.
- La barra inferior mostra el temps estimat que falta per acabar el capítol.
- El temps restant es personalitza segons la velocitat real observada quan l'usuari avança pàgina a pàgina.
- La velocitat de lectura apresa es desa a IndexedDB amb el llibre i també queda inclosa a les còpies de seguretat existents.
