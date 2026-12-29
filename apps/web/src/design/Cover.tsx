import { renderCover, type Cover as CoverValue } from '@folio/document';
import { useMemo } from 'react';
import styles from './Cover.module.css';

interface CoverProps {
  cover: CoverValue;
  shape?: 'card' | 'wide';
  className?: string | undefined;
}

/** Decoration only. The title next to it says which note it belongs to. */
export function Cover({ cover, shape = 'card', className }: CoverProps) {
  const source = useMemo(
    () => `data:image/svg+xml,${encodeURIComponent(renderCover(cover, shape))}`,
    [cover, shape],
  );
  return <img src={source} alt="" className={`${styles.cover} ${className ?? ''}`} />;
}
