import { randomCover } from '@folio/document';
import { useNavigate } from '@tanstack/react-router';
import { teamApi } from '../data/api';
import { useNotes } from '../data/NotesProvider';
import { TeamNameDialog } from './TeamNameDialog';

export function NewTeamDialog({ onClose }: { onClose: () => void }) {
  const { sync } = useNotes();
  const navigate = useNavigate();
  const create = async (name: string) => {
    const teamId = await teamApi.create(name, randomCover(Math.random));
    sync.retryNow();
    await navigate({ to: '/teams/$teamId', params: { teamId } });
  };
  return (
    <TeamNameDialog
      title="New team"
      label="Name"
      submit="Create team"
      hint="Everyone in a team can open all of its notes. You can invite people next."
      onSubmit={create}
      onClose={onClose}
    />
  );
}
