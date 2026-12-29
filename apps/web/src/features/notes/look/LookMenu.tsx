import {
  COVER_PALETTES,
  COVER_PATTERNS,
  NOTE_ICONS,
  randomCover,
  type NoteLook,
} from '@folio/document';
import { Ban, Shuffle } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Button as AriaButton,
  Dialog,
  DialogTrigger,
  Label,
  Popover,
  RadioButton,
  RadioField,
  RadioGroup,
} from 'react-aria-components';
import { Button } from '../../../design/Button';
import { Cover } from '../../../design/Cover';
import styles from './LookMenu.module.css';
import { NOTE_ICON_DRAWINGS } from './note-icons';

interface LookMenuProps {
  look: NoteLook;
  onChange: (change: Partial<NoteLook>) => void;
}

const PATTERN_NAMES = {
  wave: 'Waves',
  scallop: 'Scallops',
  leaf: 'Leaves',
  tile: 'Tiles',
} as const;
const PALETTE_NAMES = ['Forest', 'Sea', 'Brick', 'Plum', 'Violet', 'Mustard'];
const NO_ICON = 'none';

/** Cover, icon, font, size and width of one note. Every choice shows at once behind it. */
export function LookMenu({ look, onChange }: LookMenuProps) {
  const { cover } = look;
  return (
    <DialogTrigger>
      <AriaButton className={styles.trigger ?? ''} aria-label="Look of this note">
        Aa
      </AriaButton>
      <Popover className={styles.popover ?? ''}>
        <Dialog aria-label="Look of this note" className={styles.dialog ?? ''}>
          <Choice
            label="Cover"
            value={cover.pattern}
            onChange={(pattern) => onChange({ cover: { ...cover, pattern } })}
            className={styles.patterns}
          >
            {COVER_PATTERNS.map((pattern) => (
              <Option key={pattern} value={pattern} name={PATTERN_NAMES[pattern]}>
                <Cover cover={{ ...cover, pattern }} className={styles.pattern} />
              </Option>
            ))}
          </Choice>
          <div className={styles.row}>
            <Choice
              label="Cover colours"
              value={String(cover.palette)}
              onChange={(palette) => onChange({ cover: { ...cover, palette: Number(palette) } })}
              className={styles.swatches}
            >
              {COVER_PALETTES.map(([ground, main, , accent], index) => (
                <Option key={ground} value={String(index)} name={PALETTE_NAMES[index] ?? ground}>
                  <span
                    className={styles.swatch}
                    style={{ background: `linear-gradient(135deg, ${main} 50%, ${accent} 50%)` }}
                  />
                </Option>
              ))}
            </Choice>
            <Button
              onPress={() =>
                onChange({ cover: { ...cover, seed: randomCover(() => Math.random()).seed } })
              }
            >
              <Shuffle size={16} aria-hidden />
              Redraw
            </Button>
          </div>
          <Choice
            label="Icon"
            value={look.icon ?? NO_ICON}
            onChange={(icon) => onChange({ icon: icon === NO_ICON ? null : icon })}
            className={styles.icons}
          >
            <Option value={NO_ICON} name="No icon">
              <Ban size={19} />
            </Option>
            {NOTE_ICONS.map((icon) => {
              const { name, Icon } = NOTE_ICON_DRAWINGS[icon];
              return (
                <Option key={icon} value={icon} name={name}>
                  <Icon size={19} />
                </Option>
              );
            })}
          </Choice>
          <Choice
            label="Font"
            value={look.font}
            onChange={(font) => onChange({ font })}
            className={styles.words}
          >
            <Option value="sans">Sans</Option>
            <Option value="serif">
              <span className={styles.serif}>Serif</span>
            </Option>
            <Option value="mono">
              <span className={styles.mono}>Mono</span>
            </Option>
          </Choice>
          <Choice
            label="Text size"
            value={look.textSize}
            onChange={(textSize) => onChange({ textSize })}
            className={styles.words}
          >
            <Option value="normal">Normal</Option>
            <Option value="small">Small</Option>
          </Choice>
          <Choice
            label="Width"
            value={look.width}
            onChange={(width) => onChange({ width })}
            className={styles.words}
          >
            <Option value="normal">Normal</Option>
            <Option value="wide">Wide</Option>
          </Choice>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

interface ChoiceProps<Value extends string> {
  label: string;
  value: Value;
  onChange: (value: Value) => void;
  className: string | undefined;
  children: ReactNode;
}

function Choice<Value extends string>(props: ChoiceProps<Value>) {
  return (
    <RadioGroup
      value={props.value}
      onChange={(value) => props.onChange(value as Value)}
      orientation="horizontal"
      className={styles.choice ?? ''}
    >
      <Label>{props.label}</Label>
      <div className={props.className}>{props.children}</div>
    </RadioGroup>
  );
}

/** `name` is for options that show a picture instead of a word. */
function Option(props: { value: string; name?: string; children: ReactNode }) {
  return (
    <RadioField value={props.value} {...(props.name && { 'aria-label': props.name })}>
      <RadioButton className={styles.option ?? ''}>{props.children}</RadioButton>
    </RadioField>
  );
}
