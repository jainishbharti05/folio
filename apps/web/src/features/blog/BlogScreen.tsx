import { postPath } from '@folio/protocol';
import type { Page } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { useBlogDialogs } from '../../blog/BlogDialogs';
import { useRemoveDraft } from '../../blog/useRemoveDraft';
import { ReadLink } from '../../blog/ReadLink';
import { formatEdited } from '../../data/format-date';
import { usePages } from '../../data/NotesProvider';
import { useCreateNote } from '../../data/useCreateNote';
import { useRemovePage } from '../../data/useRemovePage';
import { pageTitle } from '../../data/page-title';
import { useNow } from '../../data/useNow';
import { useSyncStatus } from '../../data/useSyncStatus';
import { useWorkspaceOf } from '../../data/workspaces';
import { Button } from '../../design/Button';
import { Cover } from '../../design/Cover';
import { NewItemRow } from '../../design/NewItemRow';
import { SyncStatus } from '../../sync/SyncStatus';
import styles from './BlogScreen.module.css';
import { groupPosts, type PostGroup } from './group-posts';

const GROUP_NAMES: Record<PostGroup, string> = {
  changed: 'Published, with newer changes',
  draft: 'Drafts',
  published: 'Published',
  unpublished: 'Unpublished',
};

/** The posts of this person and their teams. The list is on this device, publishing isn't. */
export function BlogScreen() {
  const groups = groupPosts(usePages());
  const createNote = useCreateNote();
  const { chooseNote } = useBlogDialogs();
  const writePost = () => void createNote({ kind: 'post' });
  const isOffline = useSyncStatus().connection === 'offline';
  return (
    <div className={styles.screen}>
      <header className={styles.header}>
        <h1>Blog</h1>
        <div className={styles.status}>
          <SyncStatus />
        </div>
      </header>
      {isOffline && (
        <p role="status" className={styles.hint}>
          Publishing needs a connection.
        </p>
      )}
      {groups.length === 0 ? (
        <div className={styles.empty}>
          <p>Write a post here, or publish a note you already have.</p>
          <div className={styles.start}>
            <Button look="main" onPress={writePost}>
              Write a post
            </Button>
            <Button onPress={chooseNote}>Publish a note</Button>
          </div>
        </div>
      ) : (
        <div className={styles.more}>
          <NewItemRow label="New post" onPress={writePost} />
          <Button onPress={chooseNote}>Publish a note</Button>
        </div>
      )}
      {groups.map(({ group, pages }) => (
        <section key={group} aria-labelledby={`posts-${group}`}>
          <h2 id={`posts-${group}`}>{GROUP_NAMES[group]}</h2>
          <ul className={styles.posts}>
            {pages.map((page) => (
              <PostRow key={page.id} page={page} group={group} isOffline={isOffline} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface PostRowProps {
  page: Page;
  group: PostGroup;
  isOffline: boolean;
}

function PostRow({ page, group, isOffline }: PostRowProps) {
  const { publish, unpublish } = useBlogDialogs();
  const removeDraft = useRemoveDraft();
  const removePage = useRemovePage();
  const isWrittenHere = page.kind === 'post';
  const team = useWorkspaceOf(page);
  const now = useNow();
  const title = pageTitle(page);
  const { post } = page;
  const isPublic = post?.status === 'published';
  const when = post?.publishedAt
    ? `Published ${formatEdited(Date.parse(post.publishedAt), now)}`
    : `Edited ${formatEdited(page.updatedAt, now)}`;
  return (
    <li className={styles.post}>
      <Cover cover={page.cover} className={styles.cover} />
      <div className={styles.text}>
        <Link
          to={isWrittenHere ? '/blog/$pageId' : '/notes/$pageId'}
          params={{ pageId: page.id }}
          className={styles.title}
        >
          {title}
        </Link>
        <p>{team?.kind === 'team' ? `${team.name}. ${when}` : when}</p>
      </div>
      <div className={styles.actions}>
        {isPublic && <ReadLink path={postPath(post)} title={title} />}
        {group !== 'published' && (
          <Button
            look={group === 'changed' ? 'main' : 'plain'}
            isDisabled={isOffline}
            aria-label={`${isPublic ? 'Republish' : 'Publish'} "${title}"`}
            onPress={() => publish(page.id)}
          >
            {isPublic ? 'Republish' : 'Publish'}
          </Button>
        )}
        {group === 'draft' && !isWrittenHere && (
          <Button
            isDisabled={isOffline}
            aria-label={`Remove "${title}" from drafts`}
            onPress={() => void removeDraft(page.id)}
          >
            Remove
          </Button>
        )}
        {!isPublic && isWrittenHere && (
          <Button aria-label={`Delete "${title}"`} onPress={() => void removePage(page)}>
            Delete
          </Button>
        )}
        {isPublic && (
          <Button
            isDisabled={isOffline}
            aria-label={`Unpublish "${title}"`}
            onPress={() => unpublish(page.id)}
          >
            Unpublish
          </Button>
        )}
      </div>
    </li>
  );
}
