export type System = 'iPhone' | 'iPad' | 'Mac' | 'Windows' | 'Android' | 'Linux';
export type BrowserName = 'Chrome' | 'Edge' | 'Firefox' | 'Safari';

export interface Device {
  system: System | null;
  browser: BrowserName | null;
  /** Such as "Chrome on Mac", for people. */
  label: string;
}

/** The order matters: Edge also says Chrome, Chrome also says Safari, Android also says Linux. */
const BROWSERS: [RegExp, BrowserName][] = [
  [/Edg/, 'Edge'],
  [/Firefox|FxiOS/, 'Firefox'],
  [/Chrome|CriOS/, 'Chrome'],
  [/Safari/, 'Safari'],
];
const SYSTEMS: [RegExp, System][] = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'Mac'],
  [/Linux/, 'Linux'],
];

/** Only for words on the screen. What the browser can do is always checked directly. */
export function describeDevice({
  userAgent,
  maxTouchPoints,
}: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): Device {
  const find = <T>(names: [RegExp, T][]) =>
    names.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;
  const named = find(SYSTEMS);
  // An iPad says that it is a Mac, but no Mac has a touch screen.
  const system = named === 'Mac' && maxTouchPoints > 1 ? 'iPad' : named;
  const browser = find(BROWSERS);
  return {
    system,
    browser,
    label: `${browser ?? 'Browser'}${system ? ` on ${system}` : ''}`,
  };
}
