import { db } from '../db';
import type { BookRecord, ImportSummary } from '../types';
import { extractEpubMetadata } from './epub';
import { sha256 } from './hash';
import { createId } from './id';

function isEpub(file: File): boolean {
  return file.name.toLowerCase().endsWith('.epub') || file.type === 'application/epub+zip';
}

function fallbackTitle(fileName: string): string {
  return fileName.replace(/\.epub$/i, '').replace(/[_-]+/g, ' ').trim() || 'Llibre sense títol';
}

export async function importEpubFiles(
  files: File[],
  onProgress?: (completed: number, total: number, fileName: string) => void
): Promise<ImportSummary> {
  const summary: ImportSummary = { imported: 0, duplicates: [], invalid: [] };
  const candidates = files.filter((file) => {
    if (isEpub(file)) return true;
    summary.invalid.push(file.name);
    return false;
  });

  for (let index = 0; index < candidates.length; index += 1) {
    const file = candidates[index]!;
    onProgress?.(index, candidates.length, file.name);
    try {
      const buffer = await file.arrayBuffer();
      const hash = await sha256(buffer);
      const duplicate = await db.books.where('hash').equals(hash).first();
      if (duplicate) {
        if (duplicate.fileBlob.size === 0) {
          await db.books.update(duplicate.id, {fileBlob: new Blob([buffer], {type: 'application/epub+zip'}), fileSize: file.size});
          summary.imported += 1;
          continue;
        }
        summary.duplicates.push(file.name);
        continue;
      }

      const metadata = await extractEpubMetadata(buffer, fallbackTitle(file.name));
      const record: BookRecord = {
        id: createId('book'),
        hash,
        fileName: file.name,
        fileBlob: new Blob([buffer], { type: 'application/epub+zip' }),
        fileSize: file.size,
        coverBlob: metadata.coverBlob,
        title: metadata.title,
        author: metadata.author,
        subjects:metadata.subjects,description:metadata.description,
        importedAt: Date.now(),
        progress: 0,
        status: 'not-started',
        favorite: false,
        collectionIds: [],
        tags: []
      };

      await db.books.add(record);
      summary.imported += 1;
    } catch (error) {
      console.error(`No s'ha pogut importar ${file.name}`, error);
      summary.invalid.push(file.name);
    } finally {
      onProgress?.(index + 1, candidates.length, file.name);
    }
  }

  return summary;
}
