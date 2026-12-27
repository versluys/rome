import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIGURES } from '../../style/troops/roster';
import { fitRoster } from './fit';
import { SIGNS } from './signs';
import { doing, shape, whoOf } from './who';

const html = readFileSync('src/render/page/battle.html', 'utf8'), css = readFileSync('src/render/hud/desk/desk.css', 'utf8');
const unit = (o: object = {}) => ({ name: 'Legion I', T: { label: 'Heavy Infantry', cls: 'inf', mor: 100 }, n: 80, start: 80, state: 'ready', mlabel: 'Eager', morale: 100, engaged: false, moving: false, runToggle: false, files: 20, curFiles: 20, kills: 0, inspired: false, ...o }) as never;
const who = (...us: never[]) => whoOf(us, (u: never) => (u as { mlabel: string }).mlabel)!;

describe('the roster on a large screen (#63)', () => {
  it('shows every unit without scrolling, on a small laptop too', () => {
    for (const h of [720, 800, 900, 1080, 1440]) for (let n = 1; n <= 20; n++) { const r = fitRoster(n, h); expect(n * (r.row + 3) + 76 + 14, `${n} units at ${h}`).toBeLessThanOrEqual(h); }
  });
  it('has pictures and a second line for ten units at 1440 x 900, with room for the messages over it', () => {
    expect(fitRoster(10, 900)).toEqual({ row: 54, tall: true, beside: false });
    expect(fitRoster(20, 900)).toMatchObject({ tall: false, beside: true });
  });
  it('keeps the rows high enough for a finger and scrolls instead', () => { expect(fitRoster(20, 720, true).row).toBe(40); });
});

describe('the panel of the selection', () => {
  it('names one unit, what it does and how it stands', () => {
    expect(who(unit({ n: 76, engaged: true, kills: 9 }))).toMatchObject({ title: 'Legion I', kind: 'Heavy Infantry', men: 76, start: 80, state: 'Eager. Fighting', facts: '20 wide, 4 deep. 9 kills', bad: false });
    expect(who(unit({ state: 'routing', mlabel: 'Routing' }))).toMatchObject({ state: 'Running away', bad: true, spirit: 0 });
  });
  it('counts several units by kind and by what they do', () => {
    const w = who(unit({ engaged: true }), unit({ mlabel: 'Wavering', morale: 20 }), unit({ T: { label: 'Archers', cls: 'archer', mor: 80 }, n: 40, start: 60 }));
    expect(w).toMatchObject({ title: '3 units', kind: 'Foot 2, archers 1', men: 200, start: 220, state: '1 wavers, 1 fights', bad: true });
    expect(who(unit(), unit())).toMatchObject({ kind: 'Heavy Infantry', state: 'All stand', bad: false });
  });
  it('says how a unit moves and how deep it stands', () => {
    expect(doing(unit({ moving: true }))).toBe('Marching'); expect(doing(unit({ moving: true, runToggle: true }))).toBe('Running');
    expect(shape(unit({ n: 7 }))).toBe('7 wide, 1 deep');
  });
  it('is empty when nothing is selected', () => { expect(whoOf([], () => '')).toBeNull(); });
});

it('every order has a sign, and its own place in the panel', () => {
  const orders = [...html.slice(html.indexOf('id="orders"'), html.indexOf('id="fmenu"')).matchAll(/<button id="(o\w+)"/g)].map(m => m[1]!);
  expect(orders.length).toBeGreaterThan(15);
  for (const id of orders) expect(SIGNS[id], id).toBeTruthy();
  for (const id of orders.filter(i => !['oTest', 'oWall', 'oPhx'].includes(i))) expect(css, id).toMatch(new RegExp(`#${id}\\{grid-(area|column):`)); // the three close formations share one place
  for (const m of html.matchAll(/data-pre="(\w+)"/g)) expect(SIGNS[m[1]!], m[1]).toBeTruthy();
});

it('every figure of the field has its picture', () => { for (const f of FIGURES) if (f !== 'heavyT') expect(existsSync(`src/render/hud/portraits/${f}.webp`), f).toBe(true); });

it('touches nothing on a smaller screen, and writes nothing below 13 px', () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^}]*\{[\s\S]*?\}\s*\}/g, '');
  for (const m of rules.matchAll(/(?:^|[{}])\s*([^@{}]+)\{/g)) for (const s of m[1]!.split(/,(?![^(]*\))/)) expect(s.trim(), s).toMatch(/^body\.wide/);
  for (const m of css.matchAll(/font(?:-size)?:[^;}]*?([\d.]+)px/g)) expect(Number(m[1]), m[0]).toBeGreaterThanOrEqual(13);
});
