import type { OpenDocument, Page } from '@folio/sync-client';
import { EditorContent } from '@tiptap/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { peopleWithAccess } from '../../../data/access';
import { useWorkspaceOf } from '../../../data/workspaces';
import { Cover } from '../../../design/Cover';
import { LookMenu } from '../look/LookMenu';
import { NoteIconBadge } from '../look/NoteIconBadge';
import { useNoteLook } from '../look/useNoteLook';
import screen from '../NoteScreen.module.css';
import { NoteUnavailable } from '../NoteUnavailable';
import { BlockHandle } from './BlockHandle';
import { ImagePageContext } from './ImageView';
import { LinkDialog } from './LinkDialog';
import '@folio/document/styles/content.css';
import './note-text.css';
import { SelectionMenu } from './SelectionMenu';
import { SlashMenu } from './SlashMenu';
import { moveCursorTo } from './move-cursor';
import { goToTask } from './tasks';
import { NoteDrawingsContext } from './DrawingView';
import { TaskEditorContext, TaskPeopleContext } from './TaskView';
import { useUndoKeys } from '../history';
import { TitleField } from '../TitleField';
import { Toolbar } from './Toolbar';
import { useNoteEditor } from './useNoteEditor';
import { useNoteHistory } from './useNoteHistory';

interface NoteBodyProps {
  page: Page;
  document: OpenDocument;
  /** The task to start at, if a link asked for one. */
  taskId: string | undefined;
}

/** The toolbar and the note itself. Loaded on its own, because the editor is most of the code. */
export default function NoteBody({ page, document, taskId }: NoteBodyProps) {
  const [look, change] = useNoteLook(document.doc);
  const [linking, setLinking] = useState(false);
  const toolbar = useRef<HTMLDivElement>(null);
  const openLink = useCallback(() => setLinking(true), []);
  const focusToolbar = useCallback(() => toolbar.current?.querySelector('button')?.focus(), []);
  const { editor, slashMenu, tasks, drawings } = useNoteEditor(document, {
    onLink: openLink,
    onToolbar: focusToolbar,
  });

  const history = useNoteHistory(editor, document.doc);
  useUndoKeys(history);

  const workspace = useWorkspaceOf(page);
  const people = useMemo(() => peopleWithAccess(page, workspace), [page, workspace]);

  const canWrite = !document.isReadOnly;
  const noteDrawings = useMemo(() => ({ document, drawings }), [document, drawings]);

  useEffect(() => {
    if (editor && taskId) goToTask(editor, taskId);
  }, [editor, taskId]);

  if (!editor) return <NoteUnavailable reason="newer-version" />;
  return (
    <div className={screen.body} data-read-only={!canWrite}>
      {canWrite && (
        <Toolbar editor={editor} toolbarRef={toolbar} onLink={openLink}>
          <LookMenu look={look} onChange={change} />
        </Toolbar>
      )}
      <div className={screen.scroll}>
        <Cover cover={look.cover} shape="wide" className={screen.cover} />
        <article
          className={screen.page}
          data-font={look.font}
          data-text-size={look.textSize}
          data-width={look.width}
        >
          {look.icon && <NoteIconBadge icon={look.icon} />}
          <TitleField
            document={document}
            history={history}
            isNew={page.title === '' && page.preview === ''}
            onLeave={() => moveCursorTo(editor, 0)}
          />
          <TaskEditorContext value={tasks}>
            <TaskPeopleContext value={people}>
              <NoteDrawingsContext value={noteDrawings}>
                <ImagePageContext value={document.pageId}>
                  <EditorContent editor={editor} />
                </ImagePageContext>
              </NoteDrawingsContext>
            </TaskPeopleContext>
          </TaskEditorContext>
          {canWrite && <BlockHandle editor={editor} />}
        </article>
      </div>
      {canWrite && (
        <>
          <SelectionMenu editor={editor} onLink={openLink} />
          <SlashMenu editor={editor} store={slashMenu} />
        </>
      )}
      {linking && <LinkDialog editor={editor} onClose={() => setLinking(false)} />}
    </div>
  );
}
