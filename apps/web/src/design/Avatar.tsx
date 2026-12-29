import styles from './Avatar.module.css';

interface AvatarProps {
  name: string;
  /** One of the colours that tell people apart. Without one it is the app's green. */
  color?: string;
}

/** The initials of a person. Decoration only: whoever uses it says the name. */
export function Avatar({ name, color }: AvatarProps) {
  return (
    <span className={styles.avatar} data-person={color} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return [words[0], words.length > 1 ? words.at(-1) : undefined]
    .map((word) => word?.charAt(0) ?? '')
    .join('')
    .toUpperCase();
}
