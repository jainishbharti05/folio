import { wrappingInputRule } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TASK_ID } from '../tasks/task-block';

export { TaskList };

/**
 * Tiptap's task, except that the block stores only an id. Whether it is done, and when it is
 * due, is in the page's tasks map (docs/adr/0004).
 */
export const Task = TaskItem.extend({
  addAttributes() {
    return {
      [TASK_ID]: {
        default: null,
        // Pressing Enter in a task starts another one, which needs its own id.
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-task-id'),
        renderHTML: ({ [TASK_ID]: id }: { [TASK_ID]?: string | null }) =>
          id ? { 'data-task-id': id } : {},
      },
    };
  },

  renderHTML({ HTMLAttributes }) {
    return ['li', { ...HTMLAttributes, 'data-type': this.name }, 0];
  },

  addInputRules() {
    return [wrappingInputRule({ find: /^\s*\[ ?\]\s$/, type: this.type })];
  },
});
