import { useState } from 'react';
import { addOrganizationCollection, renameOrganizationCollection, deleteOrganizationCollection } from '../cloud/organizationLocal';
import type { CollectionRecord } from '../types';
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
    try {
      const result = await addOrganizationCollection(cleanName);
      if (result.existing) { onMessage('Ja existeix una estanteria amb aquest nom.'); return; }
      setName('');
      onMessage('S’ha creat la estanteria.');
    } catch (e) { onMessage(e instanceof Error ? e.message : 'No s’ha pogut crear la estanteria.'); }
  };

  const renameCollection = async (id: string) => {
    const cleanName = editingName.trim();
    if (!cleanName) return;
    try {
      await renameOrganizationCollection(id, cleanName);
      setEditingId(undefined);
      onMessage('S’ha reanomenat la estanteria.');
    } catch (e) { onMessage(e instanceof Error ? e.message : 'No s’ha pogut reanomenar la estanteria.'); }
  };

  const removeCollection = async (id: string) => {
    try {
      await deleteOrganizationCollection(id);
      onMessage('S’ha eliminat la estanteria; els llibres es conserven.');
    } catch (e) { onMessage(e instanceof Error ? e.message : 'No s’ha pogut eliminar la estanteria.'); }
  };

  return (
    <Modal open={open} title="Estanteries personals" onClose={onClose}>
      <div className="inline-form">
        <input
          value={name}
          maxLength={150}
          onChange={(event) => setName(event.target.value)}
          placeholder="Nom de l’estanteria"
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
            <p>Encara no has creat cap estanteria.</p>
          </div>
        ) : null}
        {collections.map((collection) => (
          <div className="collection-row" key={collection.id}>
            {editingId === collection.id ? (
              <input
                autoFocus
                value={editingName}
                maxLength={150}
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
