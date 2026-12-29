import * as Y from 'yjs';
import { z } from 'zod';
import { coverSchema, DEFAULT_COVER, type Cover } from './cover/cover';

/** Lucide icon names. Apps map each one to a drawing. */
export const NOTE_ICONS = [
  'globe',
  'map',
  'plane',
  'house',
  'hammer',
  'briefcase',
  'calendar',
  'book-open',
  'graduation-cap',
  'pen-tool',
  'palette',
  'music',
  'camera',
  'heart',
  'star',
  'leaf',
  'sun',
  'coffee',
  'utensils',
  'dumbbell',
  'wallet',
  'code',
  'lightbulb',
] as const;
export type NoteIcon = (typeof NOTE_ICONS)[number];

/** How a note looks. It is part of the note, so everyone sees the same. */
export interface NoteLook {
  cover: Cover;
  icon: NoteIcon | null;
  font: 'sans' | 'serif' | 'mono';
  textSize: 'normal' | 'small';
  width: 'normal' | 'wide';
}

const LOOK = 'look';

const choices = {
  cover: coverSchema.catch(DEFAULT_COVER),
  icon: z.enum(NOTE_ICONS).nullable().catch(null),
  font: z.enum(['sans', 'serif', 'mono']).catch('sans'),
  textSize: z.enum(['normal', 'small']).catch('normal'),
  width: z.enum(['normal', 'wide']).catch('normal'),
};
const lookSchema: z.ZodType<NoteLook> = z.object(choices);

export function getLook(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(LOOK);
}

/** A missing or damaged choice falls back to its default and leaves the others alone. */
export function readLook(doc: Y.Doc): NoteLook {
  return lookSchema.parse(getLook(doc).toJSON());
}

/** Each choice is stored on its own, so two people changing different ones both succeed. */
export function changeLook(doc: Y.Doc, change: Partial<NoteLook>): void {
  doc.transact(() => {
    for (const [choice, value] of Object.entries(change)) getLook(doc).set(choice, value);
  });
}
