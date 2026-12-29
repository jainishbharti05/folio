import { X } from 'lucide-react';
import { createContext, use, useCallback, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from './Button';
import styles from './Notice.module.css';

interface Notice {
  text: string;
  action?: { label: string; run: () => void };
}

type ShowNotice = (notice: Notice) => void;

const VISIBLE_FOR_MS = 8_000;

const NoticeContext = createContext<ShowNotice | null>(null);

/** Shows one short message at a time at the bottom of the screen, such as "Deleted" with Undo. */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const keepOpen = useCallback(() => clearTimeout(timer.current), []);
  const hide = useCallback(() => {
    keepOpen();
    setNotice(null);
  }, [keepOpen]);
  const hideSoon = useCallback(() => {
    keepOpen();
    timer.current = setTimeout(hide, VISIBLE_FOR_MS);
  }, [keepOpen, hide]);
  const show = useCallback<ShowNotice>(
    (next) => {
      setNotice(next);
      hideSoon();
    },
    [hideSoon],
  );

  const action = notice?.action;
  return (
    <NoticeContext value={show}>
      {children}
      {/* It waits while someone is on it, and counts again from the start when they leave. */}
      <div
        role="status"
        className={styles.region}
        onFocus={keepOpen}
        onBlur={hideSoon}
        onPointerEnter={keepOpen}
        onPointerLeave={hideSoon}
      >
        {notice && (
          <div className={styles.notice}>
            <span>{notice.text}</span>
            {action && (
              <Button
                onPress={() => {
                  action.run();
                  hide();
                }}
              >
                {action.label}
              </Button>
            )}
            <IconButton label="Close this message" onPress={hide}>
              <X size={16} aria-hidden />
            </IconButton>
          </div>
        )}
      </div>
    </NoticeContext>
  );
}

export function useNotice(): ShowNotice {
  const show = use(NoticeContext);
  if (!show) throw new Error('useNotice needs a NoticeProvider above it.');
  return show;
}
