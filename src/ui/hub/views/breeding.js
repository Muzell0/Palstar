// Breeding: the passive planner (uses your save), routes from a pal you
// have to the one you want, and the plain two-parent calculator.
import { h, clear, avatar, chips, passiveTag } from '../../shared/ui.js';
import { palPicker, passivePicker, seg, palMini } from '../widgets.js';
import { planPassives, missingPassives, inheritChance, eggs } from '../../../core/passives.js';

export function render(state, root, preset, { go }) {
  let tab = preset?.tab || 'planner';
  const body = h('div');
  root.append(
    h('h1', {}, 'Breeding'),
    h('p', { class: 'lead' }, 'Get the pal you want, with the passives you want, in as few eggs as possible.'),
    h('div', { class: 'toolbar' }, seg([['planner', 'Passive planner'], ['routes', 'Routes'], ['calc', 'Calculator']], tab, (t) => { tab = t; draw(); })),
    body,
  );
  const draw = () => {
    clear(body);
    if (tab === 'planner') planner(state, body, preset, go);
    else if (tab === 'routes') routes(state, body, preset);
    else calc(state, body, preset);
  };
  draw();
}

// ---------------------------------------------------------------- planner
function planner(state, root, preset, go) {
  const s = { target: preset?.target || null, want: [...(preset?.passives || [])], exact: false, cake: false };
  const out = h('div');
  const tags = h('div', { class: 'tags' });
  const code = h('input', { type: 'text', placeholder: 'Paste a plan code', style: { width: '220px' } });

  root.append(
    h('div', { class: 'panel' },
      h('div', { class: 'row' },
        h('div', { style: { width: '260px' } }, h('div', { class: 'muted small' }, 'Pal you want'),
          palPicker(state, { value: s.target ? state.game.palName(s.target) : '', onPick: (p) => { s.target = p.id; run(); } })),
        h('div', { style: { width: '260px' } }, h('div', { class: 'muted small' }, 'Passives you want (up to 4)'),
          passivePicker(state, { onPick: (sk) => { if (!s.want.includes(sk.id) && s.want.length < 4) s.want.push(sk.id); run(); } })),
        h('div', {}, h('div', { class: 'muted small' }, 'Extra passives'), seg([['any', 'Fine'], ['exact', 'Not allowed']], s.exact ? 'exact' : 'any', (v) => { s.exact = v === 'exact'; run(); })),
        h('label', { class: 'row', style: { gap: '6px', marginTop: '16px' } }, h('input', { type: 'checkbox', onchange: (e) => { s.cake = e.target.checked; run(); } }), 'Using Special Cake')),
      tags,
      h('div', { class: 'row', style: { marginTop: '10px' } },
        h('button', { onclick: () => { s.want = ['CraftSpeed_up3', 'CraftSpeed_up2', 'PAL_Sanity_Down_2']; run(); } }, 'Preset: worker'),
        h('button', { onclick: () => { s.want = ['PAL_ALLAttack_up3', 'PAL_ALLAttack_up2', 'Noukin', 'Legend']; run(); } }, 'Preset: fighter'),
        h('button', { onclick: () => { s.want = ['MoveSpeed_up_3', 'MoveSpeed_up_2', 'Stamina_Up_1']; run(); } }, 'Preset: mount'),
        h('span', { class: 'grow' }),
        h('button', { onclick: () => {
          const c = `PS1:${btoa(JSON.stringify({ t: s.target, w: s.want, e: s.exact ? 1 : 0, c: s.cake ? 1 : 0 }))}`;
          navigator.clipboard.writeText(c).then(() => state.toast('Plan code copied. Send it to a friend.'), () => state.toast(c, 8000));
        } }, 'Copy plan code'),
        code,
        h('button', { onclick: () => {
          try {
            const v = JSON.parse(atob(code.value.trim().replace(/^PS1:/, '')));
            Object.assign(s, { target: v.t, want: v.w || [], exact: !!v.e, cake: !!v.c });
            state.go('breeding', { tab: 'planner', target: s.target, passives: s.want });
          } catch { state.toast('That is not a plan code.'); }
        } }, 'Load'))),
    out,
  );

  function run() {
    clear(tags);
    for (const id of s.want) tags.append(h('span', { class: 'tag-x' }, passiveTag(state.game, id), h('button', { onclick: () => { s.want = s.want.filter((x) => x !== id); run(); } }, '×')));
    clear(out);
    if (!s.target || !s.want.length) {
      out.append(h('p', { class: 'muted' }, 'Pick a pal and at least one passive.'));
      return;
    }
    const target = state.game.pal(s.target);
    // what the odds look like in the best case: two parents with exactly these
    const ideal = inheritChance(s.want, s.want, { exact: s.exact, cake: s.cake });
    out.append(h('div', { class: 'callout good', style: { marginTop: '14px' } },
      `Best case: two ${target.name} parents that only carry these ${s.want.length} passives give a match ${Math.round(ideal * 100)}% of the time (about ${eggs(ideal)} eggs). Extra passives on the parents lower the odds.`));

    if (!state.world) {
      out.append(h('div', { class: 'callout', style: { marginTop: '10px' } }, 'Load your save in My pals and this plans with the pals you actually have. ', h('button', { onclick: () => go('mypals') }, 'Load save')));
      return;
    }
    const owned = state.owned();
    const missing = missingPassives(owned, s.want);
    if (missing.length) {
      out.append(h('div', { class: 'callout', style: { marginTop: '10px' } },
        'None of your pals have ', missing.map((id) => passiveTag(state.game, id)),
        '. Catch or buy a pal that has it (search it with the overlay), or use a passive implant. Planning with what you do have:'));
    }
    const t0 = performance.now();
    const plans = planPassives(state.game, state.breeding, owned, s.target, s.want.filter((w) => !missing.includes(w)), { exact: s.exact, cake: s.cake, limit: 6 });
    const ms = Math.round(performance.now() - t0);
    if (!plans.length) {
      const parents = state.breeding.parentsOf(s.target);
      const selfOnly = parents.length > 0 && parents.every(([x, y]) => x === s.target && y === s.target);
      const have = owned.filter((p) => p.species === s.target).length;
      out.append(h('p', { class: 'muted' }, selfOnly
        ? `${target.name} only hatches from two ${target.name}s (one male, one female). You have ${have}. Catch ${have ? 'another' : 'a pair'}, then come back: the planner will stack passives from there.`
        : `No pairing of your pals makes a ${target.name} with these passives in one or two steps. Try Routes to get a ${target.name} first, or fewer passives.`));
      return;
    }
    out.append(h('h2', {}, `Best plans `, h('span', { class: 'muted small' }, `(${ms} ms)`)));
    plans.forEach((p, i) => out.append(h('div', { class: 'plan-card' },
      h('div', { class: 'row' }, h('b', {}, `Plan ${i + 1}`), h('span', { class: 'muted' }, `${p.steps.length} step${p.steps.length > 1 ? 's' : ''}`), h('span', { class: 'grow' }), h('span', { class: 'big-num' }, `~${p.eggs}`), h('span', { class: 'muted' }, 'eggs')),
      p.steps.map((st) => h('div', { class: 'pstep' },
        st.a.bred ? h('div', {}, h('i', { class: 'muted' }, `The child from the step above (${state.game.palName(st.a.species)})`)) : palMini(state, st.a),
        h('span', { class: 'arrow' }, '+'),
        palMini(state, st.b),
        h('div', { style: { textAlign: 'right' } }, h('div', {}, '→ ', h('b', {}, state.game.palName(st.child))), h('div', { class: 'muted small' }, `${(st.chance * 100).toFixed(1)}% per egg · keep `, st.goal.map((g) => passiveTag(state.game, g)))))),
    )));
  }
  run();
}

// ---------------------------------------------------------------- routes
function routes(state, root, preset) {
  const s = { start: preset?.start || null, target: preset?.target || null };
  const out = h('div', { style: { marginTop: '14px' } });
  const ownedOnly = h('input', { type: 'checkbox', onchange: run });
  root.append(
    h('div', { class: 'panel' }, h('div', { class: 'row' },
      h('div', { style: { width: '260px' } }, h('div', { class: 'muted small' }, 'Start from'), palPicker(state, { value: s.start ? state.game.palName(s.start) : '', onPick: (p) => { s.start = p.id; run(); } })),
      h('span', { class: 'arrow', style: { marginTop: '16px' } }, '→'),
      h('div', { style: { width: '260px' } }, h('div', { class: 'muted small' }, 'Get to'), palPicker(state, { value: s.target ? state.game.palName(s.target) : '', onPick: (p) => { s.target = p.id; run(); } })),
      state.world ? h('label', { class: 'row', style: { gap: '6px', marginTop: '16px' } }, ownedOnly, 'Only partners I have') : null)),
    out,
  );
  function run() {
    clear(out);
    if (!s.target) return;
    if (!s.start) {
      // no start: show the direct parent pairs instead
      out.append(h('p', { class: 'muted' }, 'Pick a start pal to see routes. Meanwhile, the pairs that make it directly are in the Calculator tab.'));
      return;
    }
    const owned = state.world ? state.ownedSpecies() : null;
    const partners = ownedOnly.checked && owned ? [...owned] : null;
    const r = state.breeding.routes(s.start, s.target, { owned, partners, maxGen: 5, limit: 8 });
    if (!r.length) { out.append(h('p', { class: 'muted' }, partners ? 'No route with only your pals. Untick "Only partners I have".' : 'No route found within 5 generations.')); return; }
    out.append(h('p', {}, h('b', {}, `${r[0].steps.length} generation${r[0].steps.length > 1 ? 's' : ''}`), h('span', { class: 'muted' }, ` · ${owned ? 'partners you have are marked ✓' : 'easiest partners first'}`)));
    for (const route of r) {
      out.append(h('div', { class: 'route' }, route.steps.map((st, i) => [
        i === 0 ? h('span', { class: 'pal-mini' }, avatar(state.game.pal(st.parent), 24), h('b', {}, state.game.palName(st.parent))) : null,
        h('span', { class: 'plus' }, '+'),
        h('span', { class: `mini${owned?.has(st.partner) ? ' have' : ''}` }, state.game.palName(st.partner), owned?.has(st.partner) ? ' ✓' : ''),
        h('span', { class: 'arrow' }, '→'),
        h('span', { class: 'pal-mini' }, avatar(state.game.pal(st.child), 24), h('b', {}, state.game.palName(st.child))),
      ])));
    }
  }
  run();
}

// ---------------------------------------------------------------- calculator
function calc(state, root, preset) {
  const s = { a: null, b: null, child: preset?.child || null };
  const result = h('div', { class: 'panel', style: { minHeight: '64px' } });
  const parents = h('div', { style: { marginTop: '14px' } });
  root.append(
    h('h2', {}, 'What do two pals make?'),
    h('div', { class: 'row' },
      h('div', { style: { width: '240px' } }, palPicker(state, { placeholder: 'Parent 1', onPick: (p) => { s.a = p.id; two(); } })),
      h('span', { class: 'arrow' }, '+'),
      h('div', { style: { width: '240px' } }, palPicker(state, { placeholder: 'Parent 2', onPick: (p) => { s.b = p.id; two(); } }))),
    h('div', { style: { marginTop: '10px' } }, result),
    h('h2', {}, 'Which parents make a pal?'),
    h('div', { style: { width: '240px' } }, palPicker(state, { placeholder: 'Child', value: s.child ? state.game.palName(s.child) : '', onPick: (p) => { s.child = p.id; rev(); } })),
    parents,
  );
  function two() {
    clear(result);
    if (!s.a || !s.b) { result.append(h('span', { class: 'muted' }, 'Pick two parents.')); return; }
    const c = state.breeding.child(s.a, s.b);
    const cm = state.breeding.child(s.a, s.b, 'M', 'F'), cf = state.breeding.child(s.a, s.b, 'F', 'M');
    const p = state.game.pal(c);
    result.append(p ? h('div', { class: 'pal-mini' }, avatar(p, 44), h('div', {}, h('div', { class: 'card-title' }, p.name), chips(p.elements))) : h('span', { class: 'muted' }, 'These two cannot breed.'));
    if (cm !== cf) result.append(h('div', { class: 'callout', style: { marginTop: '8px' } }, `This pair depends on gender: ${state.game.palName(s.a)} ♂ makes ${state.game.palName(cm)}, ${state.game.palName(s.a)} ♀ makes ${state.game.palName(cf)}.`));
  }
  function rev() {
    clear(parents);
    if (!s.child) return;
    const owned = state.world ? state.ownedSpecies() : null;
    let pairs = state.breeding.parentsOf(s.child).filter(([a, b]) => a !== s.child || b !== s.child);
    if (owned) pairs.sort((x, y) => (owned.has(y[0]) + owned.has(y[1])) - (owned.has(x[0]) + owned.has(x[1])));
    parents.append(h('p', { class: 'muted' }, `${pairs.length} pairs${owned ? ', the ones you can make now first' : ''}.`),
      h('table', {}, h('tr', {}, h('th', {}, 'Parent 1'), h('th', {}, 'Parent 2'), h('th', {}, '')),
        pairs.slice(0, 200).map(([a, b, g]) => h('tr', {},
          h('td', {}, state.game.palName(a), owned?.has(a) ? ' ✓' : ''), h('td', {}, state.game.palName(b), owned?.has(b) ? ' ✓' : ''),
          h('td', { class: 'muted small' }, g ? `only ${g[0] === 'M' ? '♂' : '♀'} + ${g[1] === 'M' ? '♂' : '♀'}` : '')))));
  }
  two();
  rev();
}
