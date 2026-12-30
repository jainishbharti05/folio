import {
  CALLOUT_ICONS,
  CALLOUT_TONES,
  type CalloutAttributes,
  type CalloutIcon,
  type CalloutTone,
} from '@folio/document/content';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Info, Lightbulb, Pin, Star, TriangleAlert, type LucideIcon } from 'lucide-react';
import { Button } from 'react-aria-components';
import { Menu, MenuItem, MenuSection } from '../../../design/Menu';

const ICONS: Record<CalloutIcon, { name: string; Icon: LucideIcon }> = {
  lightbulb: { name: 'Idea', Icon: Lightbulb },
  info: { name: 'Information', Icon: Info },
  'triangle-alert': { name: 'Warning', Icon: TriangleAlert },
  star: { name: 'Star', Icon: Star },
  pin: { name: 'Pin', Icon: Pin },
};

const TONES: Record<CalloutTone, string> = {
  green: 'Green',
  yellow: 'Yellow',
  pink: 'Pink',
  violet: 'Violet',
  plain: 'Grey',
};

export function CalloutView({ node, editor, updateAttributes }: NodeViewProps) {
  const { tone, icon } = node.attrs as CalloutAttributes;
  const { name, Icon } = ICONS[icon];
  return (
    <NodeViewWrapper as="aside" data-callout="" data-tone={tone}>
      <div contentEditable={false}>
        {!editor.isEditable ? (
          <span className="callout-icon">
            <Icon size={20} aria-label={name} />
          </span>
        ) : (
          <Menu
            label="Callout"
            trigger={
              <Button className="callout-icon" aria-label={`${name}. Change icon or colour`}>
                <Icon size={20} aria-hidden />
              </Button>
            }
          >
            <MenuSection title="Icon">
              {CALLOUT_ICONS.map((choice) => {
                const { name: iconName, Icon: ChoiceIcon } = ICONS[choice];
                return (
                  <MenuItem
                    key={choice}
                    icon={<ChoiceIcon size={18} />}
                    current={choice === icon}
                    onAction={() => updateAttributes({ icon: choice })}
                  >
                    {iconName}
                  </MenuItem>
                );
              })}
            </MenuSection>
            <MenuSection title="Colour">
              {CALLOUT_TONES.map((choice) => (
                <MenuItem
                  key={choice}
                  icon={<span className="callout-swatch" data-tone={choice} />}
                  current={choice === tone}
                  onAction={() => updateAttributes({ tone: choice })}
                >
                  {TONES[choice]}
                </MenuItem>
              ))}
            </MenuSection>
          </Menu>
        )}
      </div>
      <NodeViewContent className="callout-text" />
    </NodeViewWrapper>
  );
}
