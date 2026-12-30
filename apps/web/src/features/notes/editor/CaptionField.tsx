import { useState } from 'react';

interface CaptionFieldProps {
  caption: string;
  onChange: (caption: string) => void;
  /** Enter goes on below the image. */
  onLeave: () => void;
}

export function CaptionField({ caption, onChange, onLeave }: CaptionFieldProps) {
  // The note answers a moment after each key. Without a copy here the cursor would jump.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="image-caption"
      aria-label="Caption"
      placeholder="Add a caption"
      autoComplete="off"
      value={draft ?? caption}
      onChange={({ target }) => {
        setDraft(target.value);
        onChange(target.value);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        onLeave();
      }}
    />
  );
}
