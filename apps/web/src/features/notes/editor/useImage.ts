import type { ImageKey } from '@folio/sync-client';
import { useEffect, useState } from 'react';
import { useNotes } from '../../../data/NotesProvider';

/** An address that shows the image, or why there is none yet. */
export type ShownImage =
  { state: 'ready'; address: string } | { state: 'loading' | 'waiting' | 'unreachable' };

/** Shows the file from this device, and keeps looking for one that isn't here yet. */
export function useImage({ pageId, id }: ImageKey): ShownImage {
  const { images, store } = useNotes();
  const [shown, setShown] = useState<ShownImage>({ state: 'loading' });

  useEffect(() => {
    let left = false;
    let address: string | undefined;
    const look = async () => {
      const image = await images.open({ pageId, id }).catch(() => 'unreachable' as const);
      if (left || address) return;
      if (typeof image === 'string') {
        setShown({ state: image });
        return;
      }
      address = URL.createObjectURL(new Blob([image.data], { type: image.type }));
      setShown({ state: 'ready', address });
    };
    void look();
    const stopListening = store.subscribe((event) => {
      const isNews =
        event.type === 'images-arrived' ||
        (event.type === 'image-added' && event.pageId === pageId);
      if (isNews && !address) void look();
    });
    return () => {
      left = true;
      stopListening();
      if (address) URL.revokeObjectURL(address);
    };
  }, [images, store, pageId, id]);

  return shown;
}
