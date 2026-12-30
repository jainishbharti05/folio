import { MAIN_DRAWING } from '@folio/document';
import type { OpenDocument, Page } from '@folio/sync-client';
import { useCallback, useRef } from 'react';
import { DrawingBoard } from '../../drawing/DrawingBoard';
import { useOpenDrawing } from '../../drawing/useDrawingEditor';
import styles from './DrawingBody.module.css';
import { useUndoKeys } from './history';
import { TitleField } from './TitleField';
import { useTitleHistory } from './useTitleHistory';

/** A page that is one drawing. */
export default function DrawingBody({ page, document }: { page: Page; document: OpenDocument }) {
  const drawing = useOpenDrawing(document, MAIN_DRAWING);
  const board = useRef<HTMLDivElement>(null);
  const titleHistory = useTitleHistory(document.doc);
  const undo = useCallback(() => drawing?.editor.undo(), [drawing]);
  const redo = useCallback(() => drawing?.editor.redo(), [drawing]);
  useUndoKeys({ undo, redo });
  return (
    <div className={styles.body}>
      <div className={styles.title}>
        <TitleField
          document={document}
          history={titleHistory}
          isNew={page.title === '' && page.preview === ''}
          onLeave={() => board.current?.querySelector<HTMLElement>('[role="application"]')?.focus()}
          isSmall
        />
      </div>
      <div ref={board} className={styles.board}>
        {drawing && <DrawingBoard document={document} drawing={drawing} />}
      </div>
    </div>
  );
}
