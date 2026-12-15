import { useState } from 'react';
import { db } from '../db';
import type { CollectionRecord } from '../types';
import { createId } from '../utils/id';
import { Icon } from './Icon';
import { Modal } from './Modal';

interface CollectionManagerModalProps {
  open: boolean;
  collections: CollectionRecord[];
  onClose: () => void;
  onMessage: (message: string) => void;
}

export function CollectionManagerModal({ open, collections, onClose, onMessage }: CollectionManagerModalProps) {
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string>();
  const [editingName, setEditingName] = useState('');

  const addCollection = async () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const duplicate = collections.some(
      (collection) => collection.name.toLocaleLowerCase('ca') === cleanName.toLocaleLowerCase('ca')
    );
    if (duplicate) {
      onMessage('Ja existeix una col·lecció amb aquest nom.');
      return;
    }
    await db.collections.add({ id: createId('collection'), name: cleanName, createdAt: Date.now() });
    setName('');
    onMessage('S’ha creat la col·lecció.');
  };

  const renameCollection = async (id: string) => {
    const cleanName = editingName.trim();
    if (!cleanName) return;
    await db.collections.update(id, { name: cleanName });
    setEditingId(undefined);
    onMessage('S’ha reanomenat la col·lecció.');
  };

  const removeCollection = async (id: string) => {
    await db.transaction('rw', [db.collections, db.books], async () => {
      await db.collections.delete(id);
      const books = await db.books.where('collectionIds').equals(id).toArray();
      await Promise.all(
        books.map((book) =>
          db.books.update(book.id, {
            collectionIds: book.collectionIds.filter((collectionId) => collectionId !== id)
          })
        )
      );
    });
    onMessage('S’ha eliminat la col·lecció; els llibres es conserven.');
  };

  return (
    <Modal open={open} title="Col·leccions" onClose={onClose}>
      <div className="inline-form">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Nom de la col·lecció"
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void addCollection();
            }
          }}
        />
        <button className="button button--primary" type="button" onClick={() => void addCollection()} disabled={!name.trim()}>
          <Icon name="plus" size={18} /> Afegeix
        </button>
      </div>
      <div className="collection-list">
        {collections.length === 0 ? (
          <div className="empty-compact">
            <Icon name="folder" size={28} />
            <p>Encara no has creat cap col·lecció.</p>
          </div>
        ) : null}
        {collections.map((collection) => (
          <div className="collection-row" key={collection.id}>
            {editingId === collection.id ? (
              <input
                autoFocus
                value={editingName}
                onChange={(event) => setEditingName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void renameCollection(collection.id);
                  if (event.key === 'Escape') setEditingId(undefined);
                }}
              />
            ) : (
              <span><Icon name="folder" size={18} /> {collection.name}</span>
            )}
            <div className="row-actions">
              {editingId === collection.id ? (
                <button className="icon-button" type="button" onClick={() => void renameCollection(collection.id)} aria-label="Desa el nom">
                  <Icon name="check" size={18} />
                </button>
              ) : (
                <button
                  className="icon-button"
                  type="button"
                  onClick={() => {
                    setEditingId(collection.id);
                    setEditingName(collection.name);
                  }}
                  aria-label="Reanomena"
                >
                  <Icon name="edit" size={18} />
                </button>
              )}
              <button className="icon-button danger" type="button" onClick={() => void removeCollection(collection.id)} aria-label="Elimina">
                <Icon name="trash" size={18} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
