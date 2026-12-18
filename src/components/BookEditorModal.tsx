import { useEffect, useState } from 'react';
import { addOrganizationCollection, saveBookDetails } from '../cloud/organizationLocal';
import type { BookRecord, CollectionRecord } from '../types';
import { BookCover } from './BookCover';
import { Icon } from './Icon';
import { Modal } from './Modal';
import {extractEpubMetadata} from '../utils/epub';

interface BookEditorModalProps {
  book?: BookRecord;
  collections: CollectionRecord[];
  open: boolean;
  onClose: () => void;
  genres?: string[];
  onSaved: (message: string) => void;
}

export function BookEditorModal({ book, collections, open, onClose, onSaved, genres = [] }: BookEditorModalProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [subjects,setSubjects]=useState<string[]>([]);
  const [description,setDescription]=useState<string>();
  const [metadataBusy,setMetadataBusy]=useState(false);
  const [genre,setGenre] = useState('');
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
    setGenre(book.genre??'');setSubjects(book.subjects??[]);setDescription(book.description);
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

  const readSubjects=async()=>{if(!book.fileBlob.size||metadataBusy)return;setMetadataBusy(true);setError('');try{const metadata=await extractEpubMetadata(await book.fileBlob.arrayBuffer(),book.title);setSubjects(metadata.subjects??[]);setDescription(metadata.description);if(!metadata.subjects?.length)setError('Aquest EPUB no conté temes suggerits. Pots escriure el gènere manualment.');}catch{setError('No s’han pogut llegir les metadades de l’EPUB.');}finally{setMetadataBusy(false);}};

  const save = async () => {
    const cleanTitle = title.trim();
    const cleanAuthor = author.trim();
    if (!cleanTitle || !cleanAuthor) return;
    setSaving(true);
    try {
      setError('');
      const nextTags = Array.from(new Set(tags.split(',').map(tag => tag.trim()).filter(Boolean)));
      // An untouched field in an open editor must not overwrite remote changes.
      const cleanGenre=genres.find(g=>g.toLocaleLowerCase('ca')===genre.trim().toLocaleLowerCase('ca'))??genre.trim();
      await saveBookDetails(book.id, {
        ...(cleanGenre!==(book.genre??'')?{genre:cleanGenre||undefined}:{}),
        ...(description!==book.description?{description}:{}),
        ...(JSON.stringify(subjects)!==JSON.stringify(book.subjects??[])?{subjects}:{}),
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
            <span>Gènere literari</span>
            <input list="archive-genre-options" maxLength={120} value={genre} onChange={event=>setGenre(event.target.value)} placeholder="Sense classificar"/>
            <datalist id="archive-genre-options">{genres.map(g=><option key={g} value={g}/>)}</datalist>
          </label>
          {subjects.length>0?<div className="genre-suggestions"><span>Temes de l’EPUB (suggeriments)</span><div className="chip-list">{subjects.map(subject=><button type="button" className="check-chip" key={subject} onClick={()=>setGenre(subject)}>{subject}</button>)}</div></div>:book.fileBlob.size>0&&<button className="text-button" type="button" disabled={metadataBusy} onClick={()=>void readSubjects()}>{metadataBusy?'Llegint metadades…':'Consulta els temes de l’EPUB'}</button>}
          <label className="field">
            <span>Etiquetes separades per comes</span>
            <input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="novel·la, pendent, història" />
          </label>
          <fieldset className="field-group">
            <legend>Estanteries personals</legend>
            <div className="chip-list">
              {collections.length === 0 ? <p className="muted">Encara no hi ha cap estanteria.</p> : null}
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
                placeholder="Nom de l’estanteria"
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
