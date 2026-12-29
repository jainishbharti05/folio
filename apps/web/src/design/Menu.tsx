import { useRef, type ReactNode, type RefObject } from 'react';
import {
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  Header,
  MenuSection as AriaMenuSection,
  MenuTrigger,
  Popover,
  SubmenuTrigger,
  type MenuItemProps as AriaMenuItemProps,
} from 'react-aria-components';
import { Check, ChevronRight } from 'lucide-react';
import styles from './Menu.module.css';

interface MenuProps {
  /** The button that opens the menu. */
  trigger: ReactNode;
  label: string;
  children: ReactNode;
  /** Where the focus goes after a choice. The button gets it back otherwise. */
  focusAfterChoice?: RefObject<HTMLElement | null>;
}

export function Menu({ trigger, label, children, focusAfterChoice }: MenuProps) {
  const hasChosen = useRef(false);
  return (
    <MenuTrigger>
      {trigger}
      <MenuPopover
        label={label}
        onAction={() => (hasChosen.current = true)}
        restoreFocus={() => {
          const target = hasChosen.current ? focusAfterChoice?.current : null;
          hasChosen.current = false;
          return target ?? null;
        }}
      >
        {children}
      </MenuPopover>
    </MenuTrigger>
  );
}

interface MenuAtProps extends Pick<MenuProps, 'label' | 'children'> {
  /** The menu opens next to this element. */
  anchor: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onClose: () => void;
}

/** A menu for something that isn't a button, such as the handle for dragging a block. */
export function MenuAt({ anchor, isOpen, onClose, label, children }: MenuAtProps) {
  return (
    <Popover
      triggerRef={anchor}
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      className={styles.popover ?? ''}
    >
      <AriaMenu
        aria-label={label}
        className={styles.menu ?? ''}
        autoFocus="first"
        onClose={onClose}
      >
        {children}
      </AriaMenu>
    </Popover>
  );
}

interface MenuPopoverProps extends Pick<MenuProps, 'label' | 'children'> {
  onAction?: () => void;
  /** Null means the button that opened it. */
  restoreFocus?: () => HTMLElement | null;
}

function MenuPopover({ label, children, restoreFocus, ...props }: MenuPopoverProps) {
  return (
    <Popover className={styles.popover ?? ''} {...(restoreFocus && { restoreFocus })}>
      <AriaMenu {...props} aria-label={label} className={styles.menu ?? ''}>
        {children}
      </AriaMenu>
    </Popover>
  );
}

interface SubmenuProps {
  icon: ReactNode;
  label: string;
  children: ReactNode;
  /** A choice was made. A menu opened with MenuAt has to close itself then. */
  onAction?: () => void;
}

export function Submenu({ icon, label, children, ...props }: SubmenuProps) {
  return (
    <SubmenuTrigger>
      <AriaMenuItem textValue={label} className={styles.item ?? ''}>
        {icon}
        <span className={styles.name}>{label}</span>
        <ChevronRight size={16} aria-hidden />
      </AriaMenuItem>
      <MenuPopover {...props} label={label}>
        {children}
      </MenuPopover>
    </SubmenuTrigger>
  );
}

export function MenuSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <AriaMenuSection className={styles.section ?? ''}>
      <Header className={styles.heading ?? ''}>{title}</Header>
      {children}
    </AriaMenuSection>
  );
}

interface MenuItemProps extends Omit<AriaMenuItemProps, 'className' | 'children' | 'textValue'> {
  icon: ReactNode;
  children: string;
  danger?: boolean;
  /** Marks the choice that is in use now. */
  current?: boolean;
}

export function MenuItem({
  icon,
  children,
  danger = false,
  current = false,
  ...props
}: MenuItemProps) {
  return (
    <AriaMenuItem
      {...props}
      textValue={children}
      aria-label={current ? `${children}, in use` : children}
      className={`${styles.item} ${danger ? styles.danger : ''}`}
    >
      {icon}
      <span className={styles.name}>{children}</span>
      {current && <Check size={16} aria-hidden />}
    </AriaMenuItem>
  );
}
