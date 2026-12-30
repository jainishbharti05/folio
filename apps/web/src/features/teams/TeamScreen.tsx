import type { Workspace } from '@folio/sync-client';
import { useState } from 'react';
import { canEdit, useNotePages } from '../../data/access';
import { useNotes } from '../../data/NotesProvider';
import { useCreateNote } from '../../data/useCreateNote';
import { useWorkspace } from '../../data/workspaces';
import { Button } from '../../design/Button';
import { Cover } from '../../design/Cover';
import { NewItemRow } from '../../design/NewItemRow';
import { NoteCards } from '../../note-cards/NoteCards';
import { PeopleList } from '../../sharing/PeopleList';
import { useIsBackFromGoogle } from '../../sharing/sharing-return';
import { SharingDialog } from '../../sharing/SharingDialog';
import { SyncStatus } from '../../sync/SyncStatus';
import { TeamMenu } from './TeamMenu';
import styles from './TeamScreen.module.css';
import { TeamTasks } from './TeamTasks';

const FIRST_NOTES = 8;

/** Everything about one team: who is in it, its notes, and what is open. Works offline. */
export function TeamScreen({ teamId }: { teamId: string }) {
  const team = useWorkspace(teamId);
  if (team?.kind !== 'team') return <NoTeam />;
  return (
    <div className={styles.screen}>
      <div className={styles.status}>
        <SyncStatus />
      </div>
      <Cover cover={team.cover} shape="wide" className={styles.cover} />
      <div className={styles.content}>
        <header className={styles.header}>
          <h1>{team.name}</h1>
          <TeamMenu team={team} />
        </header>
        <div className={styles.columns}>
          <div>
            <Notes team={team} />
            <TeamTasks team={team} />
          </div>
          <People team={team} />
        </div>
      </div>
    </div>
  );
}

function NoTeam() {
  return (
    <div className={styles.missing}>
      <h1>This team isn&apos;t here</h1>
      <p>It was deleted, or you&apos;re no longer in it.</p>
    </div>
  );
}

function People({ team }: { team: Workspace }) {
  const { account } = useNotes();
  const isBackFromGoogle = useIsBackFromGoogle(team.id);
  const [isInviting, setIsInviting] = useState(isBackFromGoogle);
  const isOwner = team.role === 'owner';
  return (
    <section aria-labelledby="team-people" className={styles.people}>
      <div className={styles.heading}>
        <h2 id="team-people">People</h2>
        {isOwner && <Button onPress={() => setIsInviting(true)}>Invite and change roles</Button>}
      </div>
      <PeopleList people={team.people} myId={account.user.id} />
      {isInviting && (
        <SharingDialog
          title={`People in ${team.name}`}
          place={{ type: 'team', id: team.id }}
          known={team.people}
          isBackFromGoogle={isBackFromGoogle}
          describe={(people) =>
            people.length === 1 && <p className={styles.hint}>Only you are here.</p>
          }
          onClose={() => setIsInviting(false)}
        />
      )}
    </section>
  );
}

function Notes({ team }: { team: Workspace }) {
  const createNote = useCreateNote();
  const [showsAll, setShowsAll] = useState(false);
  const pages = useNotePages()
    .filter(({ workspaceId }) => workspaceId === team.id)
    .toSorted((a, b) => b.updatedAt - a.updatedAt);
  return (
    <section aria-labelledby="team-notes">
      <h2 id="team-notes">Notes</h2>
      {canEdit(team) && (
        <NewItemRow label="New note" onPress={() => void createNote({ workspaceId: team.id })} />
      )}
      {pages.length === 0 ? (
        <p className={styles.hint}>
          No notes yet. Everyone in the team can open the notes that are written here.
        </p>
      ) : (
        <NoteCards pages={showsAll ? pages : pages.slice(0, FIRST_NOTES)} />
      )}
      {!showsAll && pages.length > FIRST_NOTES && (
        <div className={styles.more}>
          <Button onPress={() => setShowsAll(true)}>Show all {pages.length} notes</Button>
        </div>
      )}
    </section>
  );
}
