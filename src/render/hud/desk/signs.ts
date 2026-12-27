// The signs on the command buttons of a large screen (#63): one drawing for each order, in a 32 by 32 box, in the line
// of the class icons on the unit cards (../icons.ts). A dot is a man, a bar is a rank.
const dots = (...at: readonly (readonly [number, number])[]): string => at.map(([x, y]) => `M${x} ${y}h.01`).join('');

export const SIGNS: Readonly<Record<string, string>> = {
  oHalt: 'M16 28V17M9 17V9.5M13.5 14V5.5M18 14V5.5M22.5 15V8.5M9 17c0 7 2.5 11 7.5 11s7-4 7-9v-4',
  oRun: 'M5 10h10M3 16h10M5 22h10M17 7l9 9-9 9',
  oGuard: 'M16 4l10 3.5V15c0 6.5-4 10.5-10 13C10 25.5 6 21.5 6 15V7.5z',
  oFire: 'M6 26L25 7M16 6.5h9.5V16M6 20v6h6',
  oSkirm: 'M27 9H12c-5 0-7 3-7 7s2 7 7 7h4M10.5 17.5L16 23l-5.5 5.5',
  oLoose: dots([6, 8], [16, 8], [26, 8], [6, 16], [16, 16], [26, 16], [6, 24], [16, 24], [26, 24]),
  oTest: 'M4 13L10 6h12l6 7v13H4zM4 13h24M12 13v13M20 13v13M4 19.5h24',
  oWall: 'M5 8c0 10 1.5 14 4 17 2.5-3 4-7 4-17zM12.5 8c0 10 1.5 14 4 17 2.5-3 4-7 4-17zM20 8c0 10 1.5 14 4 17 2.5-3 4-7 4-17z',
  oPhx: 'M7 28V6M13 28V4M19 28V4M25 28V6M4 20h24M4.5 9L7 5l2.5 4M10.5 7L13 3l2.5 4M16.5 7L19 3l2.5 4M22.5 9L25 5l2.5 4',
  oWide: 'M3 16h26M8 11l-5 5 5 5M24 11l5 5-5 5M12 9v14M20 9v14',
  oDeep: 'M16 3v26M11 8l5-5 5 5M11 24l5 5 5-5M8 13h16M8 19h16',
  oTL: 'M8 13a10 10 0 1 1-1 8M7 5v8.5h8.5',
  oTR: 'M24 13a10 10 0 1 0 1 8M25 5v8.5h-8.5',
  line: 'M3 13h7M12.5 13h7M22 13h7M10 20h12',
  double: 'M4 10h7M12.5 10h7M21 10h7M4 21h7M12.5 21h7M21 21h7',
  missiles: 'M16 14V4M12 8l4-4 4 4M6 14V7M26 14V7M4 20h7M12.5 20h7M21 20h7M9 27h14',
  oForm: 'M4 9h10M18 9h10M9 16h14M4 23h10M18 23h10',
  oGroup: 'M13 19l6-6M14 9.5l3-3a6 6 0 0 1 8.5 8.5l-3 3M18 22.5l-3 3A6 6 0 0 1 6.5 17l3-3',
  oRally: 'M8 29V4M8 5c5-3 8 3 13 1 2-1 4-1 5-1v12c-5 1-6 1-8 1-4 0-6-3-10-1',
  oAll: 'M4 4h6M4 4v6M28 4h-6M28 4v6M4 28h6M4 28v-6M28 28h-6M28 28v-6M10 13h12M10 19h12',
  oNone: 'M8 8l16 16M24 8L8 24',
  oFocus: 'M16 3v6M16 23v6M3 16h6M23 16h6M16 10a6 6 0 1 0 .01 0',
  oFpv: 'M3 16c4-7 8-9 13-9s9 2 13 9c-4 7-8 9-13 9S7 23 3 16zM16 12.5a3.5 3.5 0 1 0 .01 0',
  oAuto: 'M16 4a12 12 0 1 0 .01 0M16 9v7l5 3',
};
