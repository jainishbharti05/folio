import { useState, type ComponentProps } from 'react';

interface TextAreaProps extends Omit<ComponentProps<'textarea'>, 'value' | 'defaultValue'> {
  /** What is in it at first. After that the browser keeps the text. */
  start: string;
}

/**
 * A text field whose undo takes back words. With `value`, React writes to the field after each key,
 * and the browser then undoes one letter at a time, or nothing.
 */
export function TextArea({ start, ...props }: TextAreaProps) {
  const [first] = useState(start);
  return <textarea {...props} defaultValue={first} />;
}
