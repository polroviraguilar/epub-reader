import ePub from 'epubjs';

export interface ExtractedEpubMetadata {
  title: string;
  author: string;
  coverBlob?: Blob;
}

function textValue(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((entry) => textValue(entry))
      .filter(Boolean)
      .join(', ');
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return textValue(record.name ?? record.value ?? record.text);
  }
  return '';
}

export async function extractEpubMetadata(
  buffer: ArrayBuffer,
  fallbackTitle: string
): Promise<ExtractedEpubMetadata> {
  const book = ePub(buffer.slice(0));
  try {
    await book.ready;
    const metadata = (await book.loaded.metadata) as unknown as Record<string, unknown>;
    const title = textValue(metadata.title) || fallbackTitle;
    const author = textValue(metadata.creator) || 'Autor desconegut';
    let coverBlob: Blob | undefined;
    const coverUrl = await book.coverUrl();
    if (coverUrl) {
      const response = await fetch(coverUrl);
      if (response.ok) coverBlob = await response.blob();
    }
    return { title, author, coverBlob };
  } finally {
    book.destroy();
  }
}
