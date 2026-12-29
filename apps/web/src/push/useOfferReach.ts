import { useRouter } from '@tanstack/react-router';
import { useCallback } from 'react';
import { useNotice } from '../design/Notice';
import { usePush } from './PushProvider';

/** Once per start is enough. The Reminders screen always says how it stands. */
let wasOffered = false;

/** After a reminder is set, says so if this device would miss it while the app is closed. */
export function useOfferReach(): () => void {
  const { reach, turnOn } = usePush();
  const showNotice = useNotice();
  const router = useRouter();

  return useCallback(() => {
    if (wasOffered || reach === 'on' || reach === 'not-supported' || reach === 'not-set-up') return;
    wasOffered = true;
    const showHow = () => void router.navigate({ to: '/reminders' });
    showNotice({
      text: "This device won't get the reminder while Folio is closed.",
      action:
        reach === 'off'
          ? { label: 'Turn on notifications', run: () => void turnOn().catch(showHow) }
          : { label: 'Show how', run: showHow },
    });
  }, [reach, turnOn, showNotice, router]);
}
