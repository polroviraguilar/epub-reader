<div align="center">
  <img src="./public/icons/archive-emblem-192.png" alt="The Archive emblem" width="112" />
  <h1>The Archive</h1>
  <p><em>Every book, a world. Every page, a journey.</em></p>
  <p>An immersive personal digital library inspired by the timeless atmosphere of ancient libraries.</p>
  <p><a href="https://polroviraguilar.github.io/the-archive/"><strong>Open The Archive</strong></a></p>
  <p>
    <img src="https://img.shields.io/badge/version-4.0.4-344b40?style=flat-square" alt="Version 4.0.4" />
    <img src="https://img.shields.io/badge/PWA-installable-344b40?style=flat-square" alt="Installable PWA" />
    <img src="https://img.shields.io/badge/offline-reading-344b40?style=flat-square" alt="Offline reading" />
  </p>
</div>

---

## Overview

The Archive is a personal EPUB library and progressive web application that brings the atmosphere of physical books into a modern, connected reading experience.

Inspired by ancient libraries, wooden bookshelves and candlelit reading rooms, it combines immersive reading, personal library management, offline accessibility and private cloud synchronisation.

## The experience

| Space | Description |
| --- | --- |
| **The Library** | Explore your collection through digital bookshelves, genres, favourites, custom collections and search. |
| **The Reading Room** | Read on paper-inspired pages with atmospheric lighting, animated book transitions and customisable typography. |
| **The Chronicle** | Revisit your reading journey through visual statistics, reading sessions, narration activity and streaks. |

## Features

- **Personal library** — Import EPUB files and organise books by genre, tags, favourites and custom bookshelves.
- **Immersive reading** — Choose between paginated reading and continuous vertical scrolling.
- **Personalisation** — Adjust typography, appearance and reading preferences.
- **Bookmarks** — Save and revisit specific reading positions.
- **Read aloud** — Listen to books with integrated text-to-speech narration.
- **Reading chronicle** — Track reading time, sessions, streaks and activity.
- **Cloud synchronisation** — Keep your library and reading journey connected across devices.
- **Offline reading** — Access downloaded books without an internet connection.
- **Installable PWA** — Use The Archive as a standalone application on supported devices.
- **Backup and recovery** — Export and restore your library and reading data.

## Cross-device synchronisation

The Archive combines local persistence with authenticated cloud synchronisation.

| Synchronised across devices | Stored locally on each device |
| --- | --- |
| Library and eligible EPUB files | Downloaded book availability |
| Reading position, progress and status | Appearance and typography |
| Narration position | Narration voice and speed |
| Bookmarks, favourites and tags | Device-specific preferences |
| Genres and custom bookshelves | |
| Reading sessions and statistics | |

Eligible EPUB files are stored in Google Drive and downloaded on demand. Reading activity and library organisation are synchronised through Cloudflare D1.

## Architecture

```mermaid
flowchart TD
    A["The Archive · PWA"] <--> B["IndexedDB · Local storage"]
    A <-->|HTTPS| C["Cloudflare Worker"]
    C <--> D["Cloudflare D1"]
    C <--> E["Google Drive"]
    C <--> F["Google OAuth"]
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
| Hosting and deployment | GitHub Pages, GitHub Actions |

## Privacy

The Archive is designed as a personal reading environment. Reading data is stored locally and synchronised through an authenticated backend. Cloud book files are stored in private Google Drive storage, while device-specific reading preferences remain local.

Personal data can be exported through the integrated backup functionality. Cloud synchronisation requires a configured backend and an authorised Google account.

## Getting started

### Requirements

- Node.js 22.13+ (22.x) or 24 LTS
- npm
- A modern web browser

### Local development

```bash
git clone https://github.com/polroviraguilar/the-archive.git
cd the-archive
npm ci
npm run dev
```

### Production build

```bash
npm run build
```

### Testing

```bash
npm test
npm run typecheck
```

Automated tests cover authentication, library management, reading progress, synchronisation, backups, statistics and reading interactions.

## Roadmap

- Synchronised book deletion and metadata editing
- Multiple bookmarks per book
- Highlights and personal annotations
- Reading goals and challenges
- Enhanced narration options

## License

See the [LICENSE](./LICENSE) file for details.

---

<div align="center">
  <strong>The Archive</strong>
  <p><em>Your library. Your stories. Your world.</em></p>
</div>
