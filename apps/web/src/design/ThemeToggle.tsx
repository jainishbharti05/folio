import { Moon, Sun } from 'lucide-react';
import { IconButton } from './Button';
import { saveTheme, useIsDark } from './theme';

/** Changes between light and dark. Settings also has a way back to the system's theme. */
export function ThemeToggle() {
  const isDark = useIsDark();
  const [Icon, next] = isDark ? ([Sun, 'light'] as const) : ([Moon, 'dark'] as const);
  return (
    <IconButton label={`Switch to ${next} theme`} onPress={() => saveTheme(next)}>
      <Icon size={18} aria-hidden />
    </IconButton>
  );
}
