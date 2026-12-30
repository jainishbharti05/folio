import { getTasks, readTask, type TaskFields } from '@folio/document';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { createContext, use, useCallback, useMemo, useSyncExternalStore } from 'react';
import type * as Y from 'yjs';
import { DueButton } from '../../../tasks/DueButton';
import { TaskCheckbox } from '../../../tasks/TaskCheckbox';
import type { TaskEditor } from './tasks';

export const TaskEditorContext = createContext<TaskEditor | null>(null);

export function TaskView({ node, editor }: NodeViewProps) {
  const tasks = use(TaskEditorContext);
  if (!tasks) throw new Error('TaskView needs a TaskEditorContext above it.');
  const taskId = (node.attrs['taskId'] as string | null) ?? '';
  const task = useTask(tasks.doc, taskId);
  const text = node.firstChild?.textContent ?? '';
  return (
    <NodeViewWrapper className="task" data-done={task.done || undefined}>
      <div contentEditable={false} className="task-check">
        <TaskCheckbox
          text={text}
          done={task.done}
          isReadOnly={!editor.isEditable}
          onChange={(done) => tasks.setDone(editor, taskId, done)}
        />
      </div>
      <NodeViewContent className="task-text" />
      <div contentEditable={false} className="task-due">
        <DueButton
          task={task}
          text={text}
          isReadOnly={!editor.isEditable}
          onChange={(change) => tasks.setDue(editor, taskId, change)}
        />
      </div>
    </NodeViewWrapper>
  );
}

function useTask(doc: Y.Doc, taskId: string): TaskFields {
  // React compares snapshots by identity, and equal text is the same value.
  const stored = useSyncExternalStore(
    useCallback(
      (listener) => {
        const tasks = getTasks(doc);
        tasks.observe(listener);
        return () => tasks.unobserve(listener);
      },
      [doc],
    ),
    () => JSON.stringify(readTask(doc, taskId)),
  );
  return useMemo(() => JSON.parse(stored) as TaskFields, [stored]);
}
