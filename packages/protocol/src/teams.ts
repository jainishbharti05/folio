import { z } from 'zod';
import { sortKeySchema } from './http';

export const teamNameSchema = z.string().trim().min(1).max(80);

/** The cover is checked where it is drawn. */
export const newTeamSchema = z.object({ name: teamNameSchema, cover: z.unknown() });
export const createdTeamSchema = z.object({ id: z.uuid() });

export const teamChangeSchema = z.object({ name: teamNameSchema });
/** The name has to be typed, because a team takes everyone's notes with it. */
export const teamDeletionSchema = teamChangeSchema;

/** To the top level of another workspace, with everything inside the note. */
export const workspaceMoveSchema = z.object({ workspaceId: z.uuid(), sortKey: sortKeySchema });
