import type { Workspace } from '@folio/sync-client';
import { useNavigate } from '@tanstack/react-router';
import { Ellipsis, LogOut, PenLine, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { teamApi } from '../../data/api';
import { useNotes } from '../../data/NotesProvider';
import { Button, IconButton } from '../../design/Button';
import { Dialog } from '../../design/Dialog';
import { Menu, MenuItem } from '../../design/Menu';
import { useNotice } from '../../design/Notice';
import { LeaveDialog } from '../../sharing/LeaveDialog';
import { TeamNameDialog } from '../../teams/TeamNameDialog';

type OpenDialog = 'rename' | 'leave' | 'delete' | null;

export function TeamMenu({ team }: { team: Workspace }) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const label = `Actions for ${team.name}`;
  const isOwner = team.role === 'owner';
  const close = () => setDialog(null);
  return (
    <>
      <Menu
        label={label}
        trigger={
          <IconButton label={label}>
            <Ellipsis size={18} aria-hidden />
          </IconButton>
        }
      >
        {isOwner && (
          <MenuItem icon={<PenLine size={18} />} onAction={() => setDialog('rename')}>
            Rename
          </MenuItem>
        )}
        <MenuItem icon={<LogOut size={18} />} danger onAction={() => setDialog('leave')}>
          Leave team
        </MenuItem>
        {isOwner && (
          <MenuItem icon={<Trash2 size={18} />} danger onAction={() => setDialog('delete')}>
            Delete team
          </MenuItem>
        )}
      </Menu>
      {dialog === 'rename' && <RenameTeam team={team} onClose={close} />}
      {dialog === 'leave' && <LeaveTeam team={team} onClose={close} />}
      {dialog === 'delete' && <DeleteTeam team={team} onClose={close} />}
    </>
  );
}

interface TeamDialogProps {
  team: Workspace;
  onClose: () => void;
}

function RenameTeam({ team, onClose }: TeamDialogProps) {
  const { sync } = useNotes();
  const rename = async (name: string) => {
    await teamApi.rename(team.id, name);
    sync.retryNow();
  };
  return (
    <TeamNameDialog
      title="Rename the team"
      label="Name"
      submit="Rename"
      startsWith={team.name}
      onSubmit={rename}
      onClose={onClose}
    />
  );
}

/** A team always has an owner, so the last one has to choose another first. */
function LeaveTeam({ team, onClose }: TeamDialogProps) {
  const owners = team.people.filter(({ role }) => role === 'owner');
  if (team.role === 'owner' && owners.length === 1) {
    return (
      <Dialog
        title="A team needs an owner"
        isOpen
        onClose={onClose}
        actions={<Button onPress={onClose}>Close</Button>}
      >
        <p>
          You&apos;re the only owner of {team.name}. Make someone else an owner first, or delete the
          team.
        </p>
      </Dialog>
    );
  }
  return (
    <LeaveDialog place={{ type: 'team', id: team.id }} name={team.name} onClose={onClose}>
      Its notes go from this device, and the ones you wrote stay with the team. An owner can invite
      you again.
    </LeaveDialog>
  );
}

function DeleteTeam({ team, onClose }: TeamDialogProps) {
  const { sync } = useNotes();
  const navigate = useNavigate();
  const showNotice = useNotice();
  const remove = async (name: string) => {
    await teamApi.delete(team.id, name);
    sync.retryNow();
    showNotice({ text: `Deleted the team "${name}".` });
    await navigate({ to: '/notes' });
  };
  return (
    <TeamNameDialog
      title={`Delete "${team.name}"?`}
      hint="All of its notes and tasks go, for everyone in it. This can't be undone in Folio."
      label={`Type "${team.name}" to delete it`}
      submit="Delete team"
      look="danger"
      mustBe={team.name}
      onSubmit={remove}
      onClose={onClose}
    />
  );
}
