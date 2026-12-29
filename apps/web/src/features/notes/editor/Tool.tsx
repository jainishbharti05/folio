import type { LucideIcon } from 'lucide-react';
import { Button, ToggleButton } from 'react-aria-components';
import styles from './Tool.module.css';

interface ToolProps {
  name: string;
  Icon: LucideIcon;
  isDisabled?: boolean;
  onPress: () => void;
}

/** A tool that is on or off for the text at the cursor. */
export function Tool({
  name,
  Icon,
  isOn,
  onPress,
  isDisabled = false,
}: ToolProps & { isOn: boolean }) {
  return (
    <ToggleButton
      aria-label={name}
      isSelected={isOn}
      isDisabled={isDisabled}
      onChange={onPress}
      className={styles.tool ?? ''}
    >
      <Icon size={18} aria-hidden />
    </ToggleButton>
  );
}

export function PlainTool({ name, Icon, onPress, isDisabled = false }: ToolProps) {
  return (
    <Button
      aria-label={name}
      isDisabled={isDisabled}
      onPress={onPress}
      className={styles.tool ?? ''}
    >
      <Icon size={18} aria-hidden />
    </Button>
  );
}

export function MenuTool({ name, Icon, isDisabled = false }: Omit<ToolProps, 'onPress'>) {
  return (
    <Button aria-label={name} isDisabled={isDisabled} className={styles.tool ?? ''}>
      <Icon size={18} aria-hidden />
    </Button>
  );
}
