import type { Editor } from '@tiptap/core';
import { useId, useState, type SubmitEvent } from 'react';
import { Button } from '../../../design/Button';
import { Dialog } from '../../../design/Dialog';
import styles from './LinkDialog.module.css';
import { toWebAddress } from './web-address';

interface LinkDialogProps {
  editor: Editor;
  onClose: () => void;
}

/** Rendered only while open, so it starts from the link at the cursor each time. */
export function LinkDialog({ editor, onClose }: LinkDialogProps) {
  const current = editor.getAttributes('link')['href'] as string | undefined;
  const [address, setAddress] = useState(current ?? '');
  const [refused, setRefused] = useState(false);
  const field = useId();

  const save = (event: SubmitEvent) => {
    event.preventDefault();
    const href = toWebAddress(address);
    const chain = editor.chain().focus().extendMarkRange('link');
    const nothingSelected = editor.state.selection.empty && !current;
    const done = nothingSelected
      ? editor.can().setLink({ href }) &&
        chain.insertContent({ type: 'text', text: address.trim(), marks: [linkMark(href)] }).run()
      : chain.setLink({ href }).run();
    if (done) onClose();
    else setRefused(true);
  };

  const remove = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onClose();
  };

  return (
    <Dialog
      title={current ? 'Edit link' : 'Add a link'}
      isOpen
      onClose={onClose}
      actions={
        <>
          {current && <Button onPress={remove}>Remove link</Button>}
          <Button onPress={onClose}>Cancel</Button>
          <Button look="main" type="submit" form={`${field}-form`} isDisabled={!address.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form id={`${field}-form`} onSubmit={save} className={styles.form}>
        <label htmlFor={field}>Address</label>
        <input
          id={field}
          autoFocus
          inputMode="url"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="example.com"
          value={address}
          aria-invalid={refused}
          aria-describedby={refused ? `${field}-problem` : undefined}
          onChange={(event) => {
            setAddress(event.target.value);
            setRefused(false);
          }}
        />
        {refused && (
          <p id={`${field}-problem`} role="alert">
            This address can&apos;t be used as a link. Try one that starts with https.
          </p>
        )}
      </form>
    </Dialog>
  );
}

function linkMark(href: string) {
  return { type: 'link', attrs: { href } };
}
