import { createContext, use, useState, type ReactNode } from 'react';
import { TaskDialog, type TaskForm } from './TaskDialog';

type OpenTaskDialog = (form: TaskForm) => void;

const TaskDialogContext = createContext<OpenTaskDialog | null>(null);

/** One dialog for the whole app, so every screen and the sidebar can open it. */
export function TaskDialogProvider({ children }: { children: ReactNode }) {
  const [form, setForm] = useState<TaskForm | null>(null);
  return (
    <TaskDialogContext value={setForm}>
      {children}
      {form && (
        <TaskDialog
          key={form.type === 'edit' ? form.task.id : form.type}
          form={form}
          onClose={() => setForm(null)}
        />
      )}
    </TaskDialogContext>
  );
}

export function useTaskDialog(): OpenTaskDialog {
  const open = use(TaskDialogContext);
  if (!open) throw new Error('useTaskDialog needs a TaskDialogProvider above it.');
  return open;
}
