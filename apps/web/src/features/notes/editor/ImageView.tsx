import type { ImageAttributes } from '@folio/document/content';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { ImageIcon } from 'lucide-react';
import { createContext, use, useState } from 'react';
import { Button } from 'react-aria-components';
import { useNotes } from '../../../data/NotesProvider';
import { AltTextDialog } from './AltTextDialog';
import { CaptionField } from './CaptionField';
import { ImageSizeHandle } from './ImageSizeHandle';
import { goOnBelow } from './move-cursor';
import { useImage, type ShownImage } from './useImage';

/** The id of the open note, where its image files are found. */
export const ImagePageContext = createContext<string | null>(null);

/** An image with its caption. The controls show when it is selected or pointed at. */
export function ImageView({ node, editor, getPos, selected, updateAttributes }: NodeViewProps) {
  const pageId = use(ImagePageContext);
  if (!pageId) throw new Error('ImageView needs an ImagePageContext above it.');
  const attributes = node.attrs as ImageAttributes;
  const { imageId, width, height, alt, caption, addedBy } = attributes;
  const image = useImage({ pageId, id: imageId ?? '' });
  /** While the edge is dragged. Others see the size once it is let go. */
  const [draggedSize, setDraggedSize] = useState<number | null>(null);
  const [isDescribing, setIsDescribing] = useState(false);
  const size = draggedSize ?? attributes.size;

  const leave = () => {
    const position = getPos();
    if (position !== undefined) goOnBelow(editor, position + node.nodeSize);
  };

  return (
    <NodeViewWrapper
      className="image"
      data-selected={selected || undefined}
      contentEditable={false}
      style={{ width: `calc(min(100%, ${width}px) * ${size / 100})` }}
    >
      <div
        className="image-frame"
        data-state={image.state}
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        {image.state === 'ready' ? (
          <img src={image.address} alt={alt} draggable={false} />
        ) : (
          <NoImage state={image.state} addedBy={addedBy} />
        )}
        {editor.isEditable && (
          <ImageSizeHandle
            size={size}
            onDrag={setDraggedSize}
            onChange={(next) => {
              setDraggedSize(null);
              if (next !== attributes.size) updateAttributes({ size: next });
            }}
          />
        )}
      </div>
      {!editor.isEditable && caption && <p className="image-caption">{caption}</p>}
      {editor.isEditable && (
        <div className="image-words">
          <CaptionField
            caption={caption}
            onChange={(next) => updateAttributes({ caption: next })}
            onLeave={leave}
          />
          <Button
            className="image-alt"
            data-missing={alt === '' || undefined}
            onPress={() => setIsDescribing(true)}
          >
            {alt === '' ? 'Add alt text' : 'Alt text'}
          </Button>
        </div>
      )}
      {isDescribing && (
        <AltTextDialog
          alt={alt}
          address={image.state === 'ready' ? image.address : null}
          onSave={(next) => updateAttributes({ alt: next })}
          onClose={() => setIsDescribing(false)}
        />
      )}
    </NodeViewWrapper>
  );
}

interface NoImageProps {
  state: Exclude<ShownImage['state'], 'ready'>;
  addedBy: string;
}

function NoImage({ state, addedBy }: NoImageProps) {
  const { account } = useNotes();
  if (state === 'loading') return null;
  const [firstName = ''] = addedBy.split(' ');
  const owner = addedBy === account.user.name || !firstName ? 'your other' : `${firstName}’s`;
  return (
    <p className="image-missing">
      <ImageIcon size={20} aria-hidden />
      {state === 'waiting'
        ? `Waiting for ${owner} device to upload this image`
        : 'This image is not on this device yet. It comes when you are connected.'}
    </p>
  );
}
