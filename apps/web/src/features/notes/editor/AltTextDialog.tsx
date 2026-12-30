import { useId, useState, type SubmitEvent } from 'react';
import { Button } from '../../../design/Button';
import { Dialog } from '../../../design/Dialog';
import { TextArea } from '../../../design/TextArea';
import styles from './LinkDialog.module.css';

interface AltTextDialogProps {
  alt: string;
  /** Null while the image itself isn't here. */
  address: string | null;
  onSave: (alt: string) => void;
  onClose: () => void;
}

/** Rendered only while open, so it starts from the stored words each time. */
export function AltTextDialog({ alt, address, onSave, onClose }: AltTextDialogProps) {
  const [words, setWords] = useState(alt);
  const field = useId();
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    onSave(words.trim());
    onClose();
  };
  return (
    <Dialog
      title="Alt text"
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button look="main" type="submit" form={`${field}-form`}>
            Save
          </Button>
        </>
      }
    >
      <form id={`${field}-form`} onSubmit={save} className={styles.form}>
        {address && <img src={address} alt="" className={styles.preview} />}
        <label htmlFor={field}>What does the image show?</label>
        <TextArea
          id={field}
          autoFocus
          rows={3}
          start={words}
          aria-describedby={`${field}-help`}
          onChange={(event) => setWords(event.target.value)}
        />
        <small id={`${field}-help`}>
          Screen readers read this to people who can&apos;t see it.
        </small>
      </form>
    </Dialog>
  );
}
