import ePub from 'epubjs';

export interface ExtractedEpubMetadata {
  title: string;
  author: string;
  coverBlob?: Blob;
  subjects?: string[];
  description?: string;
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
    const description=textValue(metadata.description).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,3000)||undefined;
    let subjects:string[]|undefined;
    // The package metadata is already inside the opened archive. Subjects
    // are suggestions only; not all publishers use them for literary genres.
    try{
      const path=book.path.toString();
      const raw=await book.archive.getText(path.startsWith('/')?path:'/'+path);
      if(typeof raw==='string'&&raw.length<=2_000_000){
        const xml=new DOMParser().parseFromString(raw,'application/xml');
        const values=Array.from(xml.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/','subject')).map(n=>(n.textContent??'').replace(/[\x00-\x1f\x7f]/g,' ').trim()).filter(v=>v.length>0&&v.length<=120);
        subjects=[...new Set(values)].slice(0,16);
      }
    }catch{/* No package subjects: importing must still succeed. */}
    let coverBlob: Blob | undefined;
    const coverUrl = await book.coverUrl();
    if (coverUrl) {
      const response = await fetch(coverUrl);
      if (response.ok) coverBlob = await response.blob();
    }
    return { title, author, coverBlob,subjects,description };
  } finally {
    book.destroy();
  }
}
