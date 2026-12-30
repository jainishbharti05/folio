import { ExternalLink } from 'lucide-react';
import styles from './ReadLink.module.css';

interface ReadLinkProps {
  path: string;
  /** Said by screen readers, where there are several of these. */
  title?: string;
}

/** Opens a post as its readers see it. It is a page of its own, outside the app. */
export function ReadLink({ path, title }: ReadLinkProps) {
  return (
    <a
      href={path}
      target="_blank"
      rel="noopener"
      className={styles.link}
      {...(title && { 'aria-label': `Read "${title}"` })}
    >
      Read
      <ExternalLink size={15} aria-hidden />
    </a>
  );
}
