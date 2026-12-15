import { useEffect, useState } from 'react';

interface BookCoverProps {
  blob?: Blob;
  title: string;
  className?: string;
}

export function BookCover({ blob, title, className = '' }: BookCoverProps) {
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    if (!blob) {
      setUrl(undefined);
      return;
    }
    const nextUrl = URL.createObjectURL(blob);
    setUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [blob]);

  if (url) {
    return <img className={`book-cover ${className}`} src={url} alt={`Portada de ${title}`} />;
  }

  const palette = Array.from(title).reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 4;
  return (
    <div className={`book-cover book-cover--placeholder cover-palette-${palette} ${className}`} aria-label={`Sense portada: ${title}`}>
      <span className="cover-rule"/><span className="cover-edition">FOLIO / EPUB</span><strong>{title}</strong><span className="cover-ornament" aria-hidden="true"/>
    </div>
  );
}
