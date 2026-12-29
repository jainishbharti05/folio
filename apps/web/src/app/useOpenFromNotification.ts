import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';

/** A click on a reminder goes to its task in the tab that is already open. */
export function useOpenFromNotification(): void {
  const router = useRouter();
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const open = ({ data }: MessageEvent<{ type?: string; path?: string } | null>) => {
      if (data?.type === 'open' && data.path) router.history.push(data.path);
    };
    navigator.serviceWorker.addEventListener('message', open);
    return () => navigator.serviceWorker.removeEventListener('message', open);
  }, [router]);
}
