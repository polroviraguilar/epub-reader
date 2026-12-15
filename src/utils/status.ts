import type { ReadingStatus } from '../types';

export function deriveReadingStatus(progress: number): ReadingStatus {
  if (progress >= 0.995) return 'finished';
  if (progress > 0.001) return 'reading';
  return 'not-started';
}

export function statusLabel(status: ReadingStatus): string {
  switch (status) {
    case 'finished':
      return 'Acabat';
    case 'reading':
      return 'En lectura';
    default:
      return 'No començat';
  }
}
