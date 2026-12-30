import { Button } from '../design/Button';
import { CopyAddress } from './CopyAddress';
import styles from './Sharing.module.css';

interface PublicLinkProps {
  /** Null while the link is off. */
  path: string | null;
  isDisabled: boolean;
  onChange: (isOn: boolean) => void;
}

/** One address for a note that opens without an account. It can always be looked up here again. */
export function PublicLink({ path, isDisabled, onChange }: PublicLinkProps) {
  return (
    <section className={styles.section}>
      <h3>Anyone with the link</h3>
      <div className={styles.blog}>
        <p className={styles.hint}>
          {path
            ? 'Whoever has this link can read the note without signing in. They see your newest version and can’t change it.'
            : 'Make a link that opens this note for anyone, without signing in. They can read it, not change it.'}
        </p>
        <Button isDisabled={isDisabled} onPress={() => onChange(path === null)}>
          {path ? 'Turn off' : 'Create link'}
        </Button>
      </div>
      {path && <CopyAddress key={path} label="Link for anyone" path={path} />}
    </section>
  );
}
