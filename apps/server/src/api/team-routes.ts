import {
  createTeam,
  deleteTeam,
  listPeopleAround,
  listWorkspacesWithPeople,
  movePageToWorkspace,
  renameTeam,
  type Database,
} from '@folio/db';
import {
  newTeamSchema,
  teamChangeSchema,
  teamDeletionSchema,
  workspaceMoveSchema,
} from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requirePageRole, requireTeamRole, requireUser } from './access';

interface TeamRoutesOptions {
  db: Database;
  announceTo: (userIds: string[]) => Promise<void>;
}

const idSchema = z.object({ id: z.guid().toLowerCase() });
const config = { access: 'signed-in' } as const;
const NO_SUCH_TEAM = { error: 'There is no such team.' };
const NAME_IT = { error: 'A team needs a name of at most 80 letters.' };

/** Making, renaming and deleting teams, and moving a note between them. All need a connection. */
export function registerTeamRoutes(
  app: FastifyInstance,
  { db, announceTo }: TeamRoutesOptions,
): void {
  app.post('/api/teams', { config }, async (request, reply) => {
    const body = newTeamSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send(NAME_IT);
    const { id: createdBy } = requireUser(request);
    const id = await createTeam(db, { ...body.data, createdBy });
    await announceTo([createdBy]);
    return { id };
  });

  app.post('/api/teams/:id', { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = teamChangeSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NO_SUCH_TEAM);
    const { id } = params.data;
    if (!(await requireTeamRole(db, request, reply, id, 'owner'))) return reply;
    if (!body.success) return reply.code(400).send(NAME_IT);
    await renameTeam(db, id, body.data.name);
    await announceTo(await listPeopleAround(db, id));
    return {};
  });

  app.post('/api/teams/:id/delete', { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = teamDeletionSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NO_SUCH_TEAM);
    const { id } = params.data;
    if (!(await requireTeamRole(db, request, reply, id, 'owner'))) return reply;
    const teams = await listWorkspacesWithPeople(db, requireUser(request).id);
    const name = teams.find((team) => team.id === id)?.name;
    if (!body.success || body.data.name !== name) {
      return reply.code(409).send({ error: 'That is not the name of the team.' });
    }
    await deleteTeam(db, id);
    await announceTo(await listPeopleAround(db, id));
    return {};
  });

  app.post('/api/pages/:id/workspace', { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = workspaceMoveSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send({ error: 'There is no such note.' });
    const { id: pageId } = params.data;
    if (!(await requirePageRole(db, request, reply, pageId, 'owner'))) return reply;
    if (!body.success) return reply.code(400).send({ error: 'This move is not readable.' });
    const { id: userId } = requireUser(request);
    if (!(await movePageToWorkspace(db, userId, { pageId, ...body.data }))) {
      return reply.code(409).send({ error: "You can't move this note there." });
    }
    // The members of both workspaces, and the guests that the note took along.
    const workspaces = await listWorkspacesWithPeople(db, userId);
    const members = workspaces.flatMap(({ people }) => people.map(({ id }) => id));
    const guests = await listPeopleAround(db, body.data.workspaceId);
    await announceTo([...new Set([...members, ...guests])]);
    return {};
  });
}
