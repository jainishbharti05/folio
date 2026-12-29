import type { DrawingElement } from '@folio/document';
import styles from './Canvas.module.css';
import { boundsOf } from './geometry';
import type { EditorState } from './editor-state';
import { frameOf, handlesOf } from './handles';

interface SelectionFrameProps {
  /** As they are shown now, also halfway through a gesture. */
  selected: readonly DrawingElement[];
  state: EditorState;
}

/** The line around what is selected, and the dots to resize it. Always the same size on screen. */
export function SelectionFrame({
  selected,
  state: { camera, area, writing },
}: SelectionFrameProps) {
  const bounds = boundsOf(selected.map(({ box }) => box));
  const isArrow = selected.length === 1 && selected[0]?.type === 'arrow';
  const box = bounds && !isArrow && frameOf(bounds, camera);
  const areaBox = area && {
    x: (area.x - camera.x) * camera.zoom,
    y: (area.y - camera.y) * camera.zoom,
    w: area.w * camera.zoom,
    h: area.h * camera.zoom,
  };
  return (
    <>
      {selected.length > 1 &&
        selected.map((element) => {
          const { x, y, w, h } = frameOf(element.box, camera);
          return (
            <rect key={element.id} x={x} y={y} width={w} height={h} className={styles.member} />
          );
        })}
      {box && (
        <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={3} className={styles.frame} />
      )}
      {writing === null &&
        handlesOf(selected, camera).map(({ id, at }) => (
          <circle key={id} cx={at.x} cy={at.y} r={5} className={styles.handle} data-handle={id} />
        ))}
      {areaBox && (
        <rect
          x={areaBox.x}
          y={areaBox.y}
          width={areaBox.w}
          height={areaBox.h}
          className={styles.area}
        />
      )}
    </>
  );
}
