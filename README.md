

<div align="center">



<img src="./public/icons/archive-emblem-192.png" alt="The Archive" width="112">



\# The Archive



\*Every book, a world. Every page, a journey.\*



An immersive personal digital library inspired by the timeless atmosphere of ancient libraries, bringing the magic of physical books into a modern, connected reading experience.



\[\*\*Open The Archive\*\*](https://polroviraguilar.github.io/the-archive/)



!\[Version](https://img.shields.io/badge/version-4.0.4-344b40)

!\[PWA](https://img.shields.io/badge/PWA-installable-344b40)

!\[Offline](https://img.shields.io/badge/offline-reading-344b40)



</div>



\---



\## Overview



The Archive is a personal EPUB library and progressive web application designed to make digital reading feel more natural, atmospheric and meaningful.



Inspired by ancient libraries, wooden bookshelves and candlelit reading rooms, it combines an immersive reading experience with modern library management, offline accessibility and cloud synchronisation.



Your library, your stories, your world.



\## Features



| Feature | Description |

| --- | --- |

| Personal library | Import and organise your EPUB collection. |

| Digital bookshelves | Explore books by genre and create custom collections. |

| Immersive reading | Paper-inspired pages, atmospheric lighting and animated book transitions. |

| Flexible reading modes | Switch between paginated reading and continuous vertical scrolling. |

| Reading customisation | Adjust typography, appearance and reading preferences. |

| Bookmarks | Save and revisit specific positions within your books. |

| Read aloud | Listen to books using integrated text-to-speech narration. |

| Reading chronicle | Explore reading sessions, statistics, streaks and activity. |

| Cross-device synchronisation | Keep your library and reading journey connected across devices. |

| Offline reading | Access downloaded books without an internet connection. |

| Installable PWA | Use The Archive as a standalone application on supported devices. |

| Backup and recovery | Export and restore your personal library and reading data. |



\## The reading experience



The Archive is designed around three complementary spaces:



\### The Library



A personal collection presented through digital bookshelves, with genres, favourites, reading status, custom collections and search.



\### The Reading Room



An atmospheric reading environment inspired by physical books resting on a dark wooden desk, with customisable typography, subtle lighting and flexible navigation.



\### The Chronicle



A visual record of your reading journey, including reading sessions, accumulated reading time, narration activity and reading streaks.



\## Cross-device synchronisation



The Archive uses an offline-first architecture combined with private cloud synchronisation.



| Data | Synchronised |

| --- | --- |

| EPUB library and eligible book files | Yes |

| Reading position and progress | Yes |

| Reading status | Yes |

| Narration position | Yes |

| Bookmarks | Yes |

| Favourites and tags | Yes |

| Genres and custom bookshelves | Yes |

| Reading sessions and statistics | Yes |

| Appearance and typography | Local |

| Narration voice and speed | Local |

| Offline book availability | Local |



Eligible EPUB files are stored in Google Drive and downloaded on demand. Reading activity and library organisation are synchronised through Cloudflare D1.



\## Architecture



```mermaid

flowchart TD

&#x20;   A\["The Archive · PWA"] <--> B\["IndexedDB · Local storage"]

&#x20;   A <-->|HTTPS| C\["Cloudflare Worker"]

&#x20;   C <--> D\["Cloudflare D1"]

&#x20;   C <--> E\["Google Drive"]

&#x20;   C <--> F\["Google OAuth"]

```



| Layer | Technology |

| --- | --- |

| Frontend | React, TypeScript, Vite |

| EPUB rendering | EPUB.js |

| Local persistence | IndexedDB, Dexie.js |

| Offline functionality | Service Worker |

| Backend | Cloudflare Workers |

| Cloud database | Cloudflare D1 |

| File storage | Google Drive |

| Authentication | Google OAuth 2.0 |

| Hosting | GitHub Pages |

| Deployment | GitHub Actions |



\## Privacy



The Archive is designed as a personal reading environment.



\- Reading data is stored locally and synchronised through an authenticated backend.

\- EPUB files are stored in private Google Drive storage.

\- Reading preferences remain specific to each device.

\- Authentication credentials and private configuration are excluded from the repository.

\- Personal data can be exported through the integrated backup functionality.



Cloud synchronisation requires a configured backend and an authorised Google account.



\## Getting started



\### Requirements



\- Node.js 22.13+ or 24 LTS

\- npm

\- A modern web browser



\### Installation



```bash

git clone https://github.com/polroviraguilar/the-archive.git

cd the-archive

npm ci

npm run dev

```



\### Production build



```bash

npm run build

```



\### Testing



```bash

npm test

npm run typecheck

```



The project includes automated tests covering authentication, library management, reading progress, synchronisation, backups, statistics and reading interactions.



\## Roadmap



\- Synchronised book deletion

\- Synchronised metadata editing

\- Multiple bookmarks per book

\- Highlights and personal annotations

\- Reading goals and challenges

\- Enhanced narration options



\## License



See the \[LICENSE](./LICENSE) file for details.



\---



<div align="center">



\*\*The Archive\*\*



\*Your library. Your stories. Your world.\*



</div>



