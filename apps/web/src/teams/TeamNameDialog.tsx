import { useId, useState, type SubmitEvent } from 'react';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import styles from './TeamNameDialog.module.css';

const LONGEST_NAME = 80;

interface TeamNameDialogProps {
  title: string;
  label: string;
  submit: string;
  look?: 'main' | 'danger';
  /** What to know before going on. */
  hint?: string;
  startsWith?: string;
  /** Only this name is accepted. */
  mustBe?: string;
  /** Rejecting keeps the dialog open. */
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}

/** One field for the name of a team. The server decides, so this needs a connection. */
export function TeamNameDialog({
  title,
  label,
  submit,
  look = 'main',
  hint,
  startsWith = '',
  mustBe,
  onSubmit,
  onClose,
}: TeamNameDialogProps) {
  const id = useId();
  const [name, setName] = useState(startsWith);
  const [state, setState] = useState<'asking' | 'busy' | 'failed'>('asking');
  const trimmed = name.trim();
  const isReady =
    state !== 'busy' &&
    trimmed !== '' &&
    trimmed !== startsWith &&
    (mustBe === undefined || trimmed === mustBe);

  const send = async (event: SubmitEvent) => {
    event.preventDefault();
    if (!isReady) return;
    setState('busy');
    try {
      await onSubmit(trimmed);
      onClose();
    } catch {
      setState('failed');
    }
  };

  return (
    <Dialog
      title={title}
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look={look} type="submit" form={`${id}-form`} isDisabled={!isReady}>
            {submit}
          </Button>
        </>
      }
    >
      {hint && <p>{hint}</p>}
      <form id={`${id}-form`} className={styles.form} onSubmit={(event) => void send(event)}>
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          autoFocus
          autoComplete="off"
          maxLength={LONGEST_NAME}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </form>
      {state === 'failed' && (
        <p role="alert">The server didn&apos;t answer, so nothing changed. Try again.</p>
      )}
    </Dialog>
  );
}
