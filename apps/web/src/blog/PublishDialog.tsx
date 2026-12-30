import { postPath, toSlug, type PostCheck } from '@folio/protocol';
import type { Page } from '@folio/sync-client';
import { useId, useState } from 'react';
import { blogApi } from '../data/api';
import { pageTitle } from '../data/page-title';
import { useWorkspaceOf } from '../data/workspaces';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import { PostAddress } from './PostAddress';
import styles from './PublishDialog.module.css';
import { usePublishing, type PublishingState } from './usePublishing';

interface PublishDialogProps {
  page: Page;
  onClose: () => void;
}

/** Shows what readers will get, and makes it public. */
export function PublishDialog({ page, onClose }: PublishDialogProps) {
  const { post } = page;
  const { state, check, publish, saveDraft } = usePublishing(page, onClose);
  const [typed, setTyped] = useState<string | null>(null);
  const slug = typed ?? post?.slug ?? check?.slug ?? '';
  const isPublic = post?.status === 'published';
  const isUnchanged = isPublic && !post.hasNewerChanges && toSlug(slug) === post.slug;

  if (state === 'published') {
    return <Published page={page} onClose={onClose} />;
  }

  const canPublish = check !== null && (state === 'ready' || state === 'failed');
  return (
    <Dialog
      title={`${isPublic ? 'Republish' : 'Publish'} "${pageTitle(page)}"`}
      isOpen
      isWide
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          {/* What was started in the blog is a draft from its first letter on. */}
          {!post && page.kind !== 'post' && (
            <Button isDisabled={!canPublish} onPress={() => saveDraft(toSlug(slug))}>
              Save as draft
            </Button>
          )}
          <Button
            look="main"
            isDisabled={!canPublish || isUnchanged}
            onPress={() => publish(toSlug(slug))}
          >
            {isPublic ? 'Republish' : 'Publish'}
          </Button>
        </>
      }
    >
      <Explanation page={page} />
      <AddressField
        slug={slug}
        ending={post ? `-${post.publicId}` : ''}
        isDisabled={!canPublish}
        onChange={setTyped}
      />
      {check && <Checks check={check} />}
      <p role="status" className={styles.state}>
        {isUnchanged && state === 'ready'
          ? 'Readers have the newest version.'
          : describeState(state)}
      </p>
      {state === 'failed' && (
        <p role="alert" className={styles.problem}>
          Couldn&apos;t publish. {isPublic ? 'The old version is still up.' : 'Nothing is public.'}{' '}
          Try again.
        </p>
      )}
      {check && state !== 'offline' && state !== 'waiting' && (
        <iframe
          className={styles.preview}
          title="Preview of the post"
          src={blogApi.previewPath(page.id)}
          // No scripts. It keeps its origin only so that it can load the images of the note.
          sandbox="allow-same-origin"
        />
      )}
    </Dialog>
  );
}

function Explanation({ page }: { page: Page }) {
  const team = useWorkspaceOf(page);
  if (page.post?.status === 'published') {
    return <p>Readers keep the version that is up until you republish.</p>;
  }
  return (
    <p>
      Anyone with the address can read it, without signing in. Later edits stay private until you
      republish.
      {team?.kind === 'team' && ` The other owners of ${team.name} can change and unpublish it.`}
    </p>
  );
}

function describeState(state: PublishingState): string {
  switch (state) {
    case 'offline':
      return 'Publishing needs a connection.';
    case 'waiting':
      return 'Waiting for your last edits to sync.';
    case 'checking':
      return 'Making the preview.';
    case 'busy':
      return 'Publishing.';
    default:
      return '';
  }
}

interface AddressFieldProps {
  slug: string;
  /** The part that finds the post. A note gets it with its first post or draft. */
  ending: string;
  isDisabled: boolean;
  onChange: (slug: string) => void;
}

function AddressField({ slug, ending, isDisabled, onChange }: AddressFieldProps) {
  const id = useId();
  return (
    <div className={styles.address}>
      <label htmlFor={id}>Address</label>
      <div className={styles.field}>
        <span aria-hidden>/p/</span>
        <input
          id={id}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={80}
          disabled={isDisabled}
          value={slug}
          onChange={(event) => onChange(event.target.value)}
          onBlur={(event) => event.target.value && onChange(toSlug(event.target.value))}
        />
        <span aria-hidden className={styles.ending}>
          {ending}
        </span>
      </div>
    </div>
  );
}

/** What the author may want to change first. Nothing here stops them. */
function Checks({ check }: { check: PostCheck }) {
  const { hasTitle, imagesWithoutAlt, missingImages } = check;
  const images = (count: number) => (count === 1 ? '1 image' : `${count} images`);
  const found = [
    ...(hasTitle ? [] : ['It has no title. Readers will see "Untitled".']),
    ...(imagesWithoutAlt > 0
      ? [`${images(imagesWithoutAlt)} without alt text, for people who can't see them.`]
      : []),
    ...(missingImages > 0
      ? [`${images(missingImages)} not uploaded yet. The post leaves them out.`]
      : []),
  ];
  if (found.length === 0) return null;
  return (
    <ul className={styles.checks} aria-label="Worth a look first">
      {found.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function Published({ page, onClose }: PublishDialogProps) {
  return (
    <Dialog
      title="Published"
      isOpen
      isWide
      onClose={onClose}
      actions={
        <Button look="main" onPress={onClose}>
          Done
        </Button>
      }
    >
      <p>Anyone with this address can read it now.</p>
      {/* The address comes with the next page list, a moment later. */}
      {page.post && <PostAddress path={postPath(page.post)} />}
    </Dialog>
  );
}
