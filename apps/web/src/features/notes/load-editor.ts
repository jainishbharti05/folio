import { lazy } from 'react';

const load = () => import('./editor/NoteBody');

export const NoteBody = lazy(load);
export const DrawingBody = lazy(() => import('./DrawingBody'));

/** Gets the editor while nothing else is going on, so the first note opens without waiting. */
export function preloadEditor(): void {
  // If this fails, opening a note tries again and shows what went wrong.
  load().catch(() => undefined);
}
