import { createContext, use, useCallback, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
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

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setNotice(null);
  }, []);
  const show = useCallback<ShowNotice>((next) => {
    clearTimeout(timer.current);
    setNotice(next);
    timer.current = setTimeout(() => setNotice(null), VISIBLE_FOR_MS);
  }, []);
  // Reading or reaching for the button takes as long as it takes.
  const keepOpen = () => clearTimeout(timer.current);

  const action = notice?.action;
  return (
    <NoticeContext value={show}>
      {children}
      <div role="status" className={styles.region} onFocus={keepOpen} onPointerEnter={keepOpen}>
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
