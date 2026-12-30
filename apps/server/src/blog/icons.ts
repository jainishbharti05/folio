import type { NoteIcon } from '@folio/document';
import type { CalloutIcon } from '@folio/document/content';
import * as lucide from 'lucide';
import { html, type Html } from './html';

const ICONS: Record<NoteIcon | CalloutIcon | 'square' | 'square-check', lucide.IconNode> = {
  globe: lucide.Globe,
  map: lucide.Map,
  plane: lucide.Plane,
  house: lucide.House,
  hammer: lucide.Hammer,
  briefcase: lucide.Briefcase,
  calendar: lucide.Calendar,
  'book-open': lucide.BookOpen,
  'graduation-cap': lucide.GraduationCap,
  'pen-tool': lucide.PenTool,
  palette: lucide.Palette,
  music: lucide.Music,
  camera: lucide.Camera,
  heart: lucide.Heart,
  star: lucide.Star,
  leaf: lucide.Leaf,
  sun: lucide.Sun,
  coffee: lucide.Coffee,
  utensils: lucide.Utensils,
  dumbbell: lucide.Dumbbell,
  wallet: lucide.Wallet,
  code: lucide.Code,
  lightbulb: lucide.Lightbulb,
  info: lucide.Info,
  'triangle-alert': lucide.TriangleAlert,
  pin: lucide.Pin,
  square: lucide.Square,
  'square-check': lucide.SquareCheck,
};

/** The same icons as in the app. Without a label it is decoration. */
export function renderIcon(name: keyof typeof ICONS, size: number, label?: string): Html {
  return html(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      ...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' }),
    },
    ...ICONS[name].map(([tag, attributes]) => html(tag, attributes)),
  );
}
