import { useEffect, useState } from 'react';

const KEY = 'folio.sharing-return';

/** Notes what is being shared, before the browser leaves for Google. */
export function rememberSharing(placeId: string): void {
  sessionStorage.setItem(KEY, placeId);
}

/** True if this person was sharing the note or team, went to Google, and is back now. */
export function useIsBackFromGoogle(placeId: string): boolean {
  const [isBack] = useState(() => sessionStorage.getItem(KEY) === placeId);
  useEffect(() => {
    if (isBack) sessionStorage.removeItem(KEY);
  }, [isBack]);
  return isBack;
}
