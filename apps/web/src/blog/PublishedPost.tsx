import { useEffect, useState, type ReactNode } from 'react';
import { blogApi } from '../data/api';

interface PublishedPostProps {
  pageId: string;
  /** What to show if there is no published post, or no connection. */
  otherwise: ReactNode;
}

/**
 * For the address of a post in the app, opened by someone who can't edit it. They want to read it,
 * so they go on to the published page.
 */
export function PublishedPost({ pageId, otherwise }: PublishedPostProps) {
  const [isMissing, setIsMissing] = useState(false);
  useEffect(() => {
    let left = false;
    blogApi.findPublished(pageId).then(
      (path) => {
        if (left) return;
        if (path) window.location.replace(path);
        else setIsMissing(true);
      },
      () => !left && setIsMissing(true),
    );
    return () => {
      left = true;
    };
  }, [pageId]);
  return isMissing ? otherwise : null;
}
