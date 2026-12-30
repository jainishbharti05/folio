import type { Page } from '@folio/sync-client';
import { Button } from 'react-aria-components';
import { useBlogDialogs } from './BlogDialogs';
import styles from './PostBadge.module.css';

/** In the header of a note that is public, so nobody forgets who may read it. */
export function PostBadge({ page: { id, post } }: { page: Page }) {
  const { publish } = useBlogDialogs();
  if (post?.status !== 'published') return null;
  return (
    <Button
      className={styles.badge ?? ''}
      data-changed={post.hasNewerChanges || undefined}
      onPress={() => publish(id)}
    >
      {post.hasNewerChanges ? 'Published, with newer changes' : 'Published'}
    </Button>
  );
}
