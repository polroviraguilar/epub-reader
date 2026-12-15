import type { ToastMessage } from '../types';
import { Icon } from './Icon';

interface ToastHostProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast--${toast.kind}`}>
          <Icon name={toast.kind === 'error' || toast.kind === 'warning' ? 'warning' : 'check'} />
          <span>{toast.text}</span>
          <button type="button" className="icon-button" onClick={() => onDismiss(toast.id)} aria-label="Descarta">
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
