import type { Page } from '@folio/sync-client';
import { Button } from '../design/Button';
import { useBlogDialogs } from './BlogDialogs';

/** In the header of a post that nobody can read yet. Later, `PostBadge` takes its place. */
export function PublishButton({ page: { id, post } }: { page: Page }) {
  const { publish } = useBlogDialogs();
  if (post?.status === 'published') return null;
  return (
    <Button look="main" onPress={() => publish(id)}>
      Publish
    </Button>
  );
}
