import { useEffect, useState } from 'react';
import { addOrganizationCollection, saveBookDetails } from '../cloud/organizationLocal';
import type { BookRecord, CollectionRecord } from '../types';
import { BookCover } from './BookCover';
import { Icon } from './Icon';
import { Modal } from './Modal';

interface BookEditorModalProps {
  book?: BookRecord;
  collections: CollectionRecord[];
  open: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function BookEditorModal({ book, collections, open, onClose, onSaved }: BookEditorModalProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [tags, setTags] = useState('');
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [coverBlob, setCoverBlob] = useState<Blob>();
  const [newCollection, setNewCollection] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!book) return;
    setTitle(book.title);
    setAuthor(book.author);
    setTags(book.tags.join(', '));
    setCollectionIds(book.collectionIds);
    setCoverBlob(book.coverBlob);
    setNewCollection('');
    setError('');
  }, [book, open]);

  if (!book) return null;

  const toggleCollection = (id: string) => {
    setCollectionIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]
    );
  };

  const createCollection = async () => {
    const name = newCollection.trim();
    if (!name) return;
    try {
      setError('');
      const result = await addOrganizationCollection(name);
      setCollectionIds(current => Array.from(new Set([...current, result.id])));
      setNewCollection('');
    } catch (e) { setError(e instanceof Error ? e.message : 'No s’ha pogut crear la col·lecció.'); }
  };

  const save = async () => {
    const cleanTitle = title.trim();
    const cleanAuthor = author.trim();
    if (!cleanTitle || !cleanAuthor) return;
    setSaving(true);
    try {
      setError('');
      const nextTags = Array.from(new Set(tags.split(',').map(tag => tag.trim()).filter(Boolean)));
      // An untouched field in an open editor must not overwrite remote changes.
      await saveBookDetails(book.id, {
        ...(cleanTitle !== book.title ? {title: cleanTitle} : {}),
        ...(cleanAuthor !== book.author ? {author: cleanAuthor} : {}),
        ...(coverBlob !== book.coverBlob ? {coverBlob} : {}),
        ...(JSON.stringify(nextTags) !== JSON.stringify(book.tags) ? {tags: nextTags} : {}),
        ...(JSON.stringify(collectionIds) !== JSON.stringify(book.collectionIds) ? {collectionIds} : {})
      });
      onSaved('S’han desat les dades del llibre.');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No s’ha pogut desar el llibre.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Edita el llibre"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="button button--ghost" type="button" onClick={onClose}>Cancel·la</button>
          <button className="button button--primary" type="button" onClick={save} disabled={saving || !title.trim() || !author.trim()}>
            {saving ? 'Desant…' : 'Desa els canvis'}
          </button>
        </>
      }
    >
      <div className="editor-layout">
        <div className="cover-editor">
          <BookCover blob={coverBlob} title={title || book.title} />
          <label className="button button--secondary file-button">
            <Icon name="upload" size={18} /> Canvia la portada
            <input
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) setCoverBlob(file);
              }}
            />
          </label>
          {coverBlob ? (
            <button className="text-button danger" type="button" onClick={() => setCoverBlob(undefined)}>
              Elimina la portada
            </button>
          ) : null}
        </div>
        <div className="form-stack">
          {error && <p role="alert" className="help-text">{error}</p>}
          <label className="field">
            <span>Títol</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className="field">
            <span>Autor</span>
            <input value={author} onChange={(event) => setAuthor(event.target.value)} />
          </label>
          <label className="field">
            <span>Etiquetes separades per comes</span>
            <input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="novel·la, pendent, història" />
          </label>
          <fieldset className="field-group">
            <legend>Col·leccions</legend>
            <div className="chip-list">
              {collections.length === 0 ? <p className="muted">Encara no hi ha cap col·lecció.</p> : null}
              {collections.map((collection) => (
                <label key={collection.id} className={`check-chip${collectionIds.includes(collection.id) ? ' is-selected' : ''}`}>
                  <input
                    type="checkbox"
                    checked={collectionIds.includes(collection.id)}
                    onChange={() => toggleCollection(collection.id)}
                  />
                  {collection.name}
                </label>
              ))}
            </div>
            <div className="inline-form">
              <input
                value={newCollection}
                maxLength={150}
                onChange={(event) => setNewCollection(event.target.value)}
                placeholder="Nom de la col·lecció"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void createCollection();
                  }
                }}
              />
              <button className="button button--secondary" type="button" onClick={() => void createCollection()}>
                <Icon name="plus" size={17} /> Crea
              </button>
            </div>
          </fieldset>
        </div>
      </div>
    </Modal>
  );
}
