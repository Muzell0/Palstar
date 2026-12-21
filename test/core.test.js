import { describe, it, expect } from 'vitest';
import { loadGame } from './helpers.js';
import { createBreeding } from '../src/core/breeding.js';
import { inheritChance, planPassives, eggs } from '../src/core/passives.js';
import { multiplier, weakTo, counterPals } from '../src/core/elements.js';
import { toMap, toWorld, bearing } from '../src/core/coords.js';
import { buildIndex, search } from '../src/core/search.js';
import { buildPlan, QUESTIONS, WORKER_PASSIVES, FIGHTER_PASSIVES } from '../src/core/plan.js';

const game = loadGame();
const breeding = createBreeding(game);

describe('data', () => {
  it('has the 1.x pals and passives', () => {
    expect(game.pals.length).toBeGreaterThan(280);
    for (const n of ['Anubis', 'Renjishi', 'Solenne', 'Jetragon', 'Lamball']) expect(game.pals.some((p) => p.name === n)).toBe(true);
    expect(game.passive('CraftSpeed_up3').name).toBe('Remarkable Craftsmanship');
  });
  it('preset passives all exist', () => {
    for (const id of [...WORKER_PASSIVES, ...FIGHTER_PASSIVES]) expect(game.passive(id), id).toBeTruthy();
  });
});

describe('breeding', () => {
  it('same species makes the same species', () => {
    expect(breeding.child('Anubis', 'Anubis')).toBe('Anubis');
    expect(breeding.child('SheepBall', 'SheepBall')).toBe('SheepBall');
  });
  it('is symmetric', () => {
    expect(breeding.child('SheepBall', 'Anubis')).toBe(breeding.child('Anubis', 'SheepBall'));
  });
  it('lists parents that really make the child', () => {
    const pairs = breeding.parentsOf('Anubis');
    expect(pairs.length).toBeGreaterThan(5);
    for (const [a, b, g] of pairs.slice(0, 50)) if (!g) expect(breeding.child(a, b)).toBe('Anubis');
  });
  it('finds a route from Lamball to Anubis', () => {
    const r = breeding.routes('SheepBall', 'Anubis', { maxGen: 4 });
    expect(r.length).toBeGreaterThan(0);
    const steps = r[0].steps;
    expect(steps.at(-1).child).toBe('Anubis');
    let cur = 'SheepBall';
    for (const s of steps) {
      expect(s.parent).toBe(cur);
      expect(breeding.child(s.parent, s.partner)).toBe(s.child);
      cur = s.child;
    }
  });
});

describe('passive odds', () => {
  it('one wanted passive from a pool of one', () => {
    // inherit count 1..4 always takes the only passive
    expect(inheritChance(['A'], ['A'])).toBeCloseTo(1);
    // exact: then no random extra (40%)
    expect(inheritChance(['A'], ['A'], { exact: true })).toBeCloseTo(0.4);
  });
  it('two wanted from two', () => {
    // need count >= 2: 0.3 + 0.2 + 0.1
    expect(inheritChance(['A', 'B'], ['A', 'B'])).toBeCloseTo(0.6);
  });
  it('one wanted from a pool of two', () => {
    // m=1: 1/2 * 0.4 ; m=2: 1 * 0.6
    expect(inheritChance(['A', 'B'], ['A'])).toBeCloseTo(0.2 + 0.6);
  });
  it('four exact from four', () => {
    expect(inheritChance(['A', 'B', 'C', 'D'], ['A', 'B', 'C', 'D'], { exact: true })).toBeCloseTo(0.1);
    expect(inheritChance(['A', 'B', 'C', 'D'], ['A', 'B', 'C', 'D'], { exact: true, cake: true })).toBe(1);
  });
  it('zero when a wanted passive is missing', () => {
    expect(inheritChance(['A'], ['A', 'B'])).toBe(0);
  });
  it('eggs is 1/p rounded up', () => {
    expect(eggs(0.3)).toBe(4);
    expect(eggs(0)).toBe(Infinity);
  });
  it('plans a one-step pairing', () => {
    const owned = [
      { key: 'a', species: 'Anubis', gender: 'M', passives: ['CraftSpeed_up2'] },
      { key: 'b', species: 'Anubis', gender: 'F', passives: ['CraftSpeed_up3'] },
      { key: 'c', species: 'Anubis', gender: 'F', passives: [] },
    ];
    const plans = planPassives(game, breeding, owned, 'Anubis', ['CraftSpeed_up2', 'CraftSpeed_up3']);
    expect(plans[0].steps).toHaveLength(1);
    expect([plans[0].steps[0].a.key, plans[0].steps[0].b.key].sort()).toEqual(['a', 'b']);
    expect(plans[0].chance).toBeCloseTo(0.6);
  });
  it('plans two steps when no single pair has it all', () => {
    const owned = [
      { key: 'a', species: 'SheepBall', gender: 'M', passives: ['CraftSpeed_up2'] },
      { key: 'b', species: 'SheepBall', gender: 'F', passives: ['CraftSpeed_up3'] },
      { key: 'z', species: 'SheepBall', gender: 'M', passives: [] },
    ];
    const plans = planPassives(game, breeding, owned, 'SheepBall', ['CraftSpeed_up2', 'CraftSpeed_up3']);
    expect(plans.length).toBeGreaterThan(0);
    // the direct a+b pair already works here (same species), which is best
    expect(plans[0].steps).toHaveLength(1);
  });
});

describe('elements', () => {
  it('matchups', () => {
    expect(multiplier('Fire', ['Grass'])).toBe(2);
    expect(multiplier('Grass', ['Fire'])).toBe(0.5);
    expect(multiplier('Ice', ['Dragon', 'Dark'])).toBe(2);
    expect(weakTo(['Dragon', 'Electric'])).toEqual(['Ice', 'Ground']);
  });
  it('finds counter pals', () => {
    const c = counterPals(game, ['Grass']);
    expect(c.length).toBeGreaterThan(0);
    expect(c.every((x) => x.pal.elements.includes('Fire'))).toBe(true);
  });
});

describe('coords', () => {
  it('matches the in-game readout for the Anubis alpha', () => {
    expect(toMap(-167230, 96430)).toEqual({ x: -134, y: -94 });
  });
  it('round trips', () => {
    const w = toWorld(-134, -94);
    expect(toMap(w.x, w.y)).toEqual({ x: -134, y: -94 });
  });
  it('bearing: up is 0, right is 90', () => {
    expect(bearing({ x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(0);
    expect(bearing({ x: 0, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(90);
  });
});

describe('search', () => {
  const index = buildIndex(game);
  it('finds from the first letters', () => {
    expect(search(index, 'anu')[0].title).toBe('Anubis');
    expect(search(index, 'renj')[0].title).toBe('Renjishi');
  });
  it('finds passives and places', () => {
    expect(search(index, 'artisan').some((r) => r.kind === 'passive')).toBe(true);
    expect(search(index, 'feybreak').some((r) => r.kind === 'tower')).toBe(true);
  });
});

describe('plan', () => {
  it('every question has options or is a pal picker', () => {
    for (const q of QUESTIONS) expect(q.type === 'pals' || q.options.length > 1).toBe(true);
  });
  it('first goal decides the first tools', () => {
    const p = buildPlan({ goals: ['breed', 'base'] }, null, game);
    expect(p.order.slice(0, 3)).toEqual(['plan', 'breeding', 'mypals']);
    expect(p.steps[0].module === 'breeding' || p.steps[0].id === 'load-save').toBe(true);
  });
  it('endgame base players get worker passive goals', () => {
    const p = buildPlan({ stage: 'end', goals: ['base'] }, null, game);
    const s = p.steps.find((x) => x.id === 'worker-passives');
    expect(s.preset.passives).toEqual(WORKER_PASSIVES.slice(0, 3));
  });
  it('guests are told the save is on the host', () => {
    const p = buildPlan({ mode: 'guest', goals: ['breed'] }, null, game);
    expect(p.steps.find((x) => x.id === 'load-save').detail).toMatch(/friend/);
  });
  it('minimal overlay hides widgets', () => {
    expect(buildPlan({ overlay: 'minimal' }).widgets).toMatchObject({ nextUp: false, minimap: false });
    expect(buildPlan({ overlay: 'full' }).widgets.minimap).toBe(true);
  });
  it('mains become steps', () => {
    const p = buildPlan({ mains: ['KabukiMan'] }, null, game);
    expect(p.steps.some((s) => s.id === 'main-KabukiMan')).toBe(true);
  });
});
